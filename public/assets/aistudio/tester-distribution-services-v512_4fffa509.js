// ============================================================
// KJVPN V5.1.2 - Test de la distribution avec services VPN
// Emplacement : dossier backend, à côté de server.js
// Travaille sur une COPIE temporaire de kjvpn.db (supprimée à la fin)
// ============================================================
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const dossier = __dirname;
const baseReelle = path.join(dossier, "kjvpn.db");
const baseTest = path.join(dossier, "kjvpn-test-distribution-v512.db");

let reussis = 0;
let echoues = 0;

function verifier(titre, condition, detail) {
  if (condition) {
    reussis++;
    console.log("  [OK]     " + titre);
  } else {
    echoues++;
    console.log("  [ECHEC]  " + titre + (detail ? "  -> " + detail : ""));
  }
}

function section(titre) {
  console.log("");
  console.log("=== " + titre + " ===");
}

function supprimerCopie() {
  for (const suffixe of ["", "-wal", "-shm", "-journal"]) {
    try {
      if (fs.existsSync(baseTest + suffixe)) fs.unlinkSync(baseTest + suffixe);
    } catch (e) {
      console.log("Impossible de supprimer " + baseTest + suffixe + " : " + e.message);
    }
  }
}

function proche(a, b) {
  return Math.abs(Number(a) - Number(b)) < 1e-9;
}

function principal() {
  for (const f of ["kjvpn.db", "services-vpn.js", "abonnements-services.js", "distribution-revendeur.js"]) {
    if (!fs.existsSync(path.join(dossier, f))) {
      console.log("Fichier introuvable dans le dossier backend : " + f);
      process.exitCode = 1;
      return;
    }
  }

  supprimerCopie();
  fs.copyFileSync(baseReelle, baseTest);

  const db = new Database(baseTest);
  db.pragma("foreign_keys = ON");

  try {
    const authFactice = {
      router: null,
      exigerConnexion: (req, res, next) => next(),
      exigerSuperAdmin: (req, res, next) => next(),
    };

    const fabriqueServices = require("./services-vpn");
    const creerServices = typeof fabriqueServices === "function" ? fabriqueServices : fabriqueServices.creerServicesVpn;
    const services = creerServices(db, authFactice);
    const outilsServices = services.outils;

    const creerDistribution = require("./distribution-revendeur");
    const routeur = creerDistribution(db, authFactice);
    const { effectuerDistribution, abonnementsServices } = routeur.outils;
    const { ErreurServices } = require("./abonnements-services");

    // ---------- Préparation ----------
    const maintenant = new Date().toISOString();
    const revA = "test-dist-rev-a-v512";
    const revB = "test-dist-rev-b-v512";
    const insererRev = db.prepare(
      "INSERT INTO utilisateurs (id, identifiant, mot_de_passe, role, statut, date_creation) VALUES (?, ?, 'x', 'revendeur', 'actif', ?)"
    );
    insererRev.run(revA, "test_dist_a_v512", maintenant);
    insererRev.run(revB, "test_dist_b_v512", maintenant);
    db.prepare("INSERT INTO stocks_revendeurs (utilisateur_id, stock_go) VALUES (?, ?)").run(revA, 100);
    db.prepare("INSERT INTO stocks_revendeurs (utilisateur_id, stock_go) VALUES (?, ?)").run(revB, 50);

    const insererClient = db.prepare(
      "INSERT INTO clients (id, nom, telephone, statut, date_creation, revendeur_id) VALUES (?, ?, '', 'actif', ?, ?)"
    );
    const c1 = "test-dist-client-1-v512";
    const c2 = "test-dist-client-2-v512";
    const c3 = "test-dist-client-3-v512";
    insererClient.run(c1, "Client Test Un", maintenant, revA);
    insererClient.run(c2, "Client Test Deux", maintenant, revA);
    insererClient.run(c3, "Client Test Trois", maintenant, revA);

    function serviceParNom(nom) {
      return db.prepare("SELECT * FROM services_vpn WHERE nom = ? COLLATE NOCASE").get(nom);
    }
    function modifierStatut(id, statut) {
      const s = db.prepare("SELECT * FROM services_vpn WHERE id = ?").get(id);
      outilsServices.modifierService(id, {
        nom: s.nom, protocole: s.protocole, reseau_vise: s.reseau_vise, description: s.description, statut,
      });
    }
    function stockDe(revId) {
      return Number(db.prepare("SELECT stock_go FROM stocks_revendeurs WHERE utilisateur_id = ?").get(revId).stock_go);
    }
    function abonnementDe(clientId) {
      return db.prepare("SELECT * FROM abonnements WHERE client_id = ?").get(clientId);
    }
    function nomsServices(clientId) {
      return db
        .prepare(`
          SELECT s.nom FROM abonnements_services x
          JOIN services_vpn s ON s.id = x.service_id
          JOIN abonnements a ON a.id = x.abonnement_id
          WHERE a.client_id = ?
          ORDER BY s.nom COLLATE NOCASE
        `)
        .all(clientId)
        .map((l) => l.nom);
    }
    function memeListe(a, b) {
      return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    }
    function nbDistributions(revId) {
      return db.prepare("SELECT COUNT(*) AS n FROM distributions_revendeurs WHERE revendeur_id = ?").get(revId).n;
    }
    // Imite la route : normalise la liste reçue puis lance la distribution.
    function distribuer(revId, clientId, go, jours, listeBrute) {
      const serviceIds = abonnementsServices.normaliserListe(listeBrute);
      return effectuerDistribution({
        revendeurId: revId,
        clientId,
        quantiteMilliemes: Math.round(go * 1000),
        dureeJours: jours,
        serviceIds,
      });
    }
    function attendreErreur(titre, fonction, codeAttendu) {
      try {
        fonction();
        verifier(titre, false, "aucune erreur levée");
      } catch (e) {
        if (e instanceof ErreurServices) {
          verifier(titre + " (" + codeAttendu + ")", e.statut === codeAttendu, "code reçu : " + e.statut);
        } else {
          verifier(titre, false, "erreur inattendue : " + e.message);
        }
      }
    }

    const defaut = serviceParNom("KJVPN Standard");
    verifier("service par défaut « KJVPN Standard » présent", !!defaut);

    // ---------- 1. Tables et rattachement ----------
    section("1. Table et rattachement automatique");
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((l) => l.name);
    verifier("table abonnements_services existe", tables.includes("abonnements_services"));
    const orphelins = db
      .prepare("SELECT COUNT(*) AS n FROM abonnements a WHERE NOT EXISTS (SELECT 1 FROM abonnements_services x WHERE x.abonnement_id = a.id)")
      .get().n;
    verifier("aucun abonnement existant sans service", orphelins === 0, "orphelins : " + orphelins);

    // ---------- 2. Distribution sans choix ----------
    section("2. Distribution sans choix de service (comme avant)");
    const r1 = distribuer(revA, c1, 10, 30, undefined);
    verifier("attribution réussie", r1.succes === true && r1.type === "attribution", JSON.stringify(r1));
    verifier("stock débité : 100 -> 90", proche(stockDe(revA), 90), "stock : " + stockDe(revA));
    verifier("quota du client = 10 Go", proche(abonnementDe(c1).quota_restant, 10));
    verifier("rattaché à KJVPN Standard", memeListe(nomsServices(c1), ["KJVPN Standard"]), JSON.stringify(nomsServices(c1)));

    // ---------- 3. Plusieurs services ----------
    section("3. Plusieurs services pour un même client");
    outilsServices.creerService({ nom: "Premium Test D", protocole: "WireGuard", reseau_vise: "Tous réseaux", description: "", statut: "actif" });
    outilsServices.creerService({ nom: "Interdit Test D", protocole: "VLESS", reseau_vise: "Tous réseaux", description: "", statut: "actif" });
    const premium = serviceParNom("Premium Test D");
    const interdit = serviceParNom("Interdit Test D");
    outilsServices.definirAutorisation(premium.id, revA, true);
    outilsServices.definirAutorisation(interdit.id, revA, false);

    const r2 = distribuer(revA, c1, 5, 10, [defaut.id, premium.id]);
    verifier("recharge avec 2 services réussie", r2.succes === true && r2.type === "recharge");
    verifier("stock : 90 -> 85", proche(stockDe(revA), 85));
    verifier("quota partagé : 15 Go", proche(abonnementDe(c1).quota_restant, 15));
    verifier("2 services rattachés", memeListe(nomsServices(c1), ["KJVPN Standard", "Premium Test D"]), JSON.stringify(nomsServices(c1)));

    // ---------- 4. Service non autorisé ----------
    section("4. Service non autorisé : rien ne bouge");
    const stockAvant = stockDe(revA);
    const quotaAvant = abonnementDe(c1).quota_restant;
    const nbAvant = nbDistributions(revA);
    attendreErreur("service non autorisé refusé", () => distribuer(revA, c1, 3, 5, [defaut.id, interdit.id]), 403);
    verifier("stock inchangé", proche(stockDe(revA), stockAvant), "stock : " + stockDe(revA));
    verifier("quota inchangé", proche(abonnementDe(c1).quota_restant, quotaAvant));
    verifier("aucune ligne d'historique ajoutée", nbDistributions(revA) === nbAvant);
    verifier("services du client inchangés", memeListe(nomsServices(c1), ["KJVPN Standard", "Premium Test D"]));

    // ---------- 5. Service en maintenance, nouveau client ----------
    section("5. Service en maintenance : nouveau client refusé sans trace");
    modifierStatut(premium.id, "maintenance");
    attendreErreur("service en maintenance refusé pour un nouveau client", () => distribuer(revA, c2, 2, 5, [premium.id]), 403);
    verifier("aucun abonnement créé pour le client 2", !abonnementDe(c2));
    verifier("stock inchangé", proche(stockDe(revA), stockAvant));

    // ---------- 6. Service déjà rattaché en maintenance ----------
    section("6. Un service déjà rattaché reste valable pendant la maintenance");
    const r3 = distribuer(revA, c1, 1, 5, [defaut.id, premium.id]);
    verifier("recharge acceptée", r3.succes === true);
    verifier("stock : 85 -> 84", proche(stockDe(revA), 84));
    verifier("le service Premium est toujours rattaché", memeListe(nomsServices(c1), ["KJVPN Standard", "Premium Test D"]));

    // ---------- 7. Un seul service, sans le défaut ----------
    section("7. Un client peut n'avoir qu'un service autre que le défaut");
    modifierStatut(premium.id, "actif");
    const r4 = distribuer(revA, c2, 2, 7, [premium.id]);
    verifier("attribution réussie", r4.succes === true && r4.type === "attribution");
    verifier("stock : 84 -> 82", proche(stockDe(revA), 82));
    verifier("seul Premium est rattaché au client 2", memeListe(nomsServices(c2), ["Premium Test D"]), JSON.stringify(nomsServices(c2)));

    // ---------- 8. Retirer un service ----------
    section("8. Retirer un service d'un client");
    const r5 = distribuer(revA, c1, 1, 5, [defaut.id]);
    verifier("recharge acceptée", r5.succes === true);
    verifier("Premium retiré du client 1", memeListe(nomsServices(c1), ["KJVPN Standard"]), JSON.stringify(nomsServices(c1)));

    // ---------- 9. Pas de choix : on garde l'existant ----------
    section("9. Sans choix, les services existants sont conservés");
    const r6 = distribuer(revA, c2, 1, 5, undefined);
    verifier("recharge acceptée", r6.succes === true);
    verifier("Premium toujours rattaché au client 2", memeListe(nomsServices(c2), ["Premium Test D"]));
    verifier("stock : 79", proche(stockDe(revA), 80), "stock : " + stockDe(revA));

    // ---------- 10. Désactivé / autorisation retirée ----------
    section("10. Désactivé ou autorisation retirée : ajout bloqué, existant conservé");
    modifierStatut(premium.id, "desactive");
    const s10 = stockDe(revA);
    attendreErreur("ajout d'un service désactivé refusé", () => distribuer(revA, c1, 1, 5, [defaut.id, premium.id]), 403);
    verifier("stock inchangé", proche(stockDe(revA), s10));
    modifierStatut(premium.id, "actif");
    outilsServices.definirAutorisation(premium.id, revA, false);
    attendreErreur("ajout après retrait d'autorisation refusé", () => distribuer(revA, c1, 1, 5, [defaut.id, premium.id]), 403);
    const r7 = distribuer(revA, c2, 1, 5, [premium.id]);
    verifier("le client 2 (déjà rattaché) peut être rechargé", r7.succes === true);
    verifier("stock : 78", proche(stockDe(revA), 79), "stock : " + stockDe(revA));

    // ---------- 11. Validations ----------
    section("11. Validations de la liste reçue");
    attendreErreur("liste vide refusée", () => abonnementsServices.normaliserListe([]), 400);
    attendreErreur("texte au lieu d'une liste refusé", () => abonnementsServices.normaliserListe("abc"), 400);
    attendreErreur("élément vide refusé", () => abonnementsServices.normaliserListe([""]), 400);
    attendreErreur("élément invalide refusé", () => abonnementsServices.normaliserListe([{ a: 1 }]), 400);
    attendreErreur("trop de services refusé", () => abonnementsServices.normaliserListe(Array.from({ length: 21 }, (_, i) => "s" + i)), 400);
    verifier("absence de choix = null", abonnementsServices.normaliserListe(undefined) === null);
    verifier("doublons supprimés", abonnementsServices.normaliserListe(["a", "a", " a "]).length === 1);
    const s11 = stockDe(revA);
    const nb11 = nbDistributions(revA);
    attendreErreur("service inconnu refusé", () => distribuer(revA, c1, 1, 5, ["service-inexistant"]), 404);
    verifier("stock inchangé après service inconnu", proche(stockDe(revA), s11));
    verifier("aucune ligne d'historique ajoutée", nbDistributions(revA) === nb11);

    // ---------- 12. Règles existantes ----------
    section("12. Les règles de stock et d'isolation n'ont pas changé");
    const rB = distribuer(revB, c1, 1, 5, undefined);
    verifier("un autre revendeur ne peut pas servir ce client (404)", rB.statut === 404, JSON.stringify(rB));
    verifier("stock du revendeur B inchangé", proche(stockDe(revB), 50));
    const rGros = distribuer(revA, c1, 1000, 5, undefined);
    verifier("stock insuffisant refusé (400)", rGros.statut === 400, JSON.stringify(rGros));
    verifier("stock inchangé après refus", proche(stockDe(revA), 79));

    // ---------- 13. Orphelins et suppression ----------
    section("13. Rattachement automatique et nettoyage");
    db.prepare("INSERT INTO abonnements (id, client_id, forfait_id, quota_restant, expiration, statut) VALUES (?, ?, NULL, 1, ?, 'actif')")
      .run("test-dist-abo-3-v512", c3, new Date(Date.now() + 86400000).toISOString());
    verifier("abonnement sans service au départ", nomsServices(c3).length === 0);
    abonnementsServices.rattacherOrphelins();
    verifier("rattaché automatiquement à KJVPN Standard", memeListe(nomsServices(c3), ["KJVPN Standard"]));

    const aboC3 = abonnementDe(c3).id;
    db.pragma("foreign_keys = OFF");
    db.prepare("DELETE FROM abonnements WHERE id = ?").run(aboC3);
    db.pragma("foreign_keys = ON");
    const restes = db.prepare("SELECT COUNT(*) AS n FROM abonnements_services WHERE abonnement_id = ?").get(aboC3).n;
    verifier("la suppression d'un abonnement supprime ses services", restes === 0, "restants : " + restes);
  } catch (erreur) {
    echoues++;
    console.log("");
    console.log("ERREUR INATTENDUE PENDANT LE TEST : " + erreur.message);
    console.log(erreur.stack);
  } finally {
    try { db.close(); } catch (e) { /* ignoré */ }
    supprimerCopie();
    console.log("");
    console.log("Copie temporaire supprimée.");
  }

  console.log("");
  console.log("==================================");
  console.log("Réussis : " + reussis + "   Échecs : " + echoues);
  console.log(echoues === 0 ? "TOUT EST OK" : "Certains tests ont échoué : copiez-moi le résultat.");
  console.log("==================================");
  if (echoues > 0) process.exitCode = 1;
}

principal();