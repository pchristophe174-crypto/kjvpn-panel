const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");
const crypto = require("node:crypto");

const cheminReel = path.join(__dirname, "kjvpn.db");
const cheminTest = path.join(__dirname, "kjvpn-test-gestion-clients.tmp.db");
let echecs = 0;

function verifier(nom, condition, detail) {
  if (condition) {
    console.log("OK : " + nom);
  } else {
    echecs++;
    console.log("ECHEC : " + nom + (detail ? " -> " + detail : ""));
  }
}

const id = () => crypto.randomUUID();

function supprimerFichiersTemporaires() {
  [cheminTest, cheminTest + "-wal", cheminTest + "-shm", cheminTest + "-journal"].forEach((f) => {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch (e) {}
  });
}

(async () => {
  let source = null;
  let db = null;
  try {
    supprimerFichiersTemporaires();
    source = new Database(cheminReel, { readonly: true });
    await source.backup(cheminTest);
    source.close();
    source = null;

    db = new Database(cheminTest);
    db.pragma("foreign_keys = ON");

    const creer = require("./gestion-clients-revendeur.js");
    const module_ = creer(db, { exigerConnexion: (req, res, next) => next() });
    const o = module_.outils;

    function creerRevendeur(nom, stock) {
      const rid = id();
      db.prepare("INSERT INTO utilisateurs (id, identifiant, mot_de_passe, role, statut) VALUES (?, ?, ?, ?, ?)").run(
        rid, nom + "-" + rid.slice(0, 6), "x", "revendeur", "actif"
      );
      db.prepare("INSERT INTO stocks_revendeurs (utilisateur_id, stock_go) VALUES (?, ?)").run(rid, stock);
      return rid;
    }

    function creerClient(rid, nom, quota, jours, distribue) {
      const cid = id();
      const aid = id();
      const expiration = new Date(Date.now() + jours * 86400000).toISOString();
      db.prepare("INSERT INTO clients (id, nom, telephone, statut, revendeur_id) VALUES (?, ?, ?, ?, ?)").run(cid, nom, "", "Actif", rid);
      db.prepare("INSERT INTO abonnements (id, client_id, quota_restant, expiration, statut) VALUES (?, ?, ?, ?, ?)").run(aid, cid, quota, expiration, "actif");
      if (distribue > 0) {
        db.prepare(
          "INSERT INTO distributions_revendeurs (id, revendeur_id, client_id, abonnement_id, quantite_go, duree_jours, type, stock_avant, stock_apres, quota_avant, quota_apres, expiration_avant, expiration_apres) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).run(id(), rid, cid, aid, distribue, 30, "attribution", 100, 100 - distribue, 0, distribue, null, expiration);
      }
      return { cid, aid };
    }

    const stock = (rid) => Number(db.prepare("SELECT stock_go FROM stocks_revendeurs WHERE utilisateur_id = ?").get(rid).stock_go);
    const existeClient = (cid) => !!db.prepare("SELECT 1 FROM clients WHERE id = ?").get(cid);
    const existeAbo = (cid) => !!db.prepare("SELECT 1 FROM abonnements WHERE client_id = ?").get(cid);

    const rid = creerRevendeur("rev-test", 100);
    const rid2 = creerRevendeur("autre-rev", 50);

    // 1 : retrait d'abonnement avec récupération complète
    const c1 = creerClient(rid, "Client A", 10, 10, 10);
    const a1 = o.apercu(c1.cid, rid);
    verifier("aperçu : 10 Go récupérables", a1.go_recuperables === 10, JSON.stringify(a1));
    const r1 = o.retirerAbonnement(c1.cid, rid, { recuperer_go: true, note: "Erreur de saisie" });
    verifier("retrait : 10 Go remis", r1.go_remis === 10);
    verifier("retrait : stock 110", stock(rid) === 110, "stock = " + stock(rid));
    verifier("retrait : abonnement supprimé", !existeAbo(c1.cid));
    verifier("retrait : client conservé", existeClient(c1.cid));
    const mv = db.prepare("SELECT * FROM mouvements_stocks WHERE revendeur_id = ? AND type = 'retour_go'").all(rid);
    verifier("mouvement de stock écrit avec la note", mv.length === 1 && mv[0].description.includes("Erreur de saisie"));
    const a1b = o.apercu(c1.cid, rid);
    verifier("après retrait : aucun abonnement", a1b.raison_code === "aucun_abonnement" && a1b.go_recuperables === 0);

    // 2 : retrait d'un abonnement déjà retiré
    let code2 = 0;
    try { o.retirerAbonnement(c1.cid, rid, { recuperer_go: true }); } catch (e) { code2 = e.statut; }
    verifier("deuxième retrait refusé (409)", code2 === 409, "statut = " + code2);

    // 3 : récupération partielle (reste 8 sur 20 distribués), suppression du client
    const c2 = creerClient(rid, "Client B", 8, 10, 20);
    verifier("aperçu : 8 Go récupérables", o.apercu(c2.cid, rid).go_recuperables === 8);
    const r2 = o.supprimerClient(c2.cid, rid, { recuperer_go: true });
    verifier("suppression : 8 Go remis, stock 118", r2.go_remis === 8 && stock(rid) === 118, "stock = " + stock(rid));
    verifier("suppression : client supprimé", !existeClient(c2.cid) && !existeAbo(c2.cid));
    const dist2 = db.prepare("SELECT COUNT(*) AS n FROM distributions_revendeurs WHERE client_id = ?").get(c2.cid).n;
    verifier("historique des distributions conservé", dist2 === 1);

    // 4 : essai gratuit (aucun Go débité du stock)
    const c3 = creerClient(rid, "Client Essai", 1, 1, 0);
    const a3 = o.apercu(c3.cid, rid);
    verifier("essai gratuit : 0 Go récupérable", a3.go_recuperables === 0 && a3.raison_code === "essai_gratuit", JSON.stringify(a3));
    o.supprimerClient(c3.cid, rid, { recuperer_go: true });
    verifier("essai gratuit supprimé : stock inchangé (118)", stock(rid) === 118, "stock = " + stock(rid));

    // 5 : abonnement expiré
    const c4 = creerClient(rid, "Client Expire", 5, -2, 5);
    const a4 = o.apercu(c4.cid, rid);
    verifier("expiré : 0 Go récupérable", a4.go_recuperables === 0 && a4.raison_code === "expire", JSON.stringify(a4));

    // 6 : on ne coche pas la case, puis essai gratuit ajouté : rien à récupérer
    const c5 = creerClient(rid, "Client Sans Retour", 10, 10, 10);
    const r5 = o.retirerAbonnement(c5.cid, rid, { recuperer_go: false });
    verifier("sans case cochée : aucun Go remis", r5.go_remis === 0 && stock(rid) === 118);
    db.prepare("INSERT INTO abonnements (id, client_id, quota_restant, expiration, statut) VALUES (?, ?, ?, ?, ?)").run(
      id(), c5.cid, 1, new Date(Date.now() + 86400000).toISOString(), "actif"
    );
    const a5 = o.apercu(c5.cid, rid);
    verifier("anti-abus : l'essai gratuit ajouté ensuite ne rapporte rien", a5.go_recuperables === 0, JSON.stringify(a5));

    // 7 : option absente = aucune récupération
    const c7 = creerClient(rid, "Client Defaut", 3, 10, 3);
    const r7 = o.supprimerClient(c7.cid, rid, {});
    verifier("option absente : aucun Go remis", r7.go_remis === 0 && stock(rid) === 118);

    // 8 : suppression avec appareil et jeton
    const c6 = creerClient(rid, "Client Appareil", 6, 10, 6);
    const appId = id();
    db.prepare("INSERT INTO appareils (id, client_id, nom, identifiant, statut) VALUES (?, ?, ?, ?, ?)").run(appId, c6.cid, "Tel test", "TEST-" + appId.slice(0, 8), "autorise");
    let jetonCree = false;
    try {
      db.prepare(
        "INSERT INTO jetons_activation (id, appareil_id, revendeur_id, empreinte, statut, date_creation, date_expiration) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(id(), appId, rid, id() + id(), "disponible", new Date().toISOString(), new Date(Date.now() + 86400000).toISOString());
      jetonCree = true;
    } catch (e) {
      console.log("(jeton de test non créé : " + e.message + ")");
    }
    const r6 = o.supprimerClient(c6.cid, rid, { recuperer_go: true });
    verifier("suppression complète : 6 Go remis, stock 124", r6.go_remis === 6 && stock(rid) === 124, "stock = " + stock(rid));
    verifier("appareil supprimé", !db.prepare("SELECT 1 FROM appareils WHERE id = ?").get(appId));
    if (jetonCree) {
      verifier("jeton supprimé avec l'appareil", !db.prepare("SELECT 1 FROM jetons_activation WHERE appareil_id = ?").get(appId));
    }
    verifier("client supprimé", !existeClient(c6.cid));

    // 9 : isolation entre revendeurs
    const cAutre = creerClient(rid2, "Client Autre Revendeur", 7, 10, 7);
    let code9 = 0;
    try { o.apercu(cAutre.cid, rid); } catch (e) { code9 = e.statut; }
    verifier("aperçu d'un client d'un autre revendeur refusé (404)", code9 === 404, "statut = " + code9);
    let code9b = 0;
    try { o.supprimerClient(cAutre.cid, rid, { recuperer_go: true }); } catch (e) { code9b = e.statut; }
    verifier("suppression d'un client d'un autre revendeur refusée (404)", code9b === 404);
    verifier("ce client existe toujours et le stock de l'autre revendeur est intact", existeClient(cAutre.cid) && stock(rid2) === 50);

    // 10 : la vérification des clés étrangères est bien rétablie
    verifier("clés étrangères rétablies", db.pragma("foreign_keys", { simple: true }) === 1);
  } catch (e) {
    echecs++;
    console.log("ECHEC : erreur inattendue -> " + e.message);
  } finally {
    try { if (db) db.close(); } catch (e) {}
    try { if (source) source.close(); } catch (e) {}
    supprimerFichiersTemporaires();
  }

  console.log("");
  console.log(echecs === 0 ? "TOUS LES TESTS SONT OK." : echecs + " TEST(S) EN ECHEC.");
  process.exit(echecs === 0 ? 0 : 1);
})();