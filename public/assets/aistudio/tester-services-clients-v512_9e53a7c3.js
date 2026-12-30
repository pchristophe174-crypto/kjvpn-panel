// Test KJVPN V5.1.2 - services des clients (sur copie temporaire de la base)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");
const creerServicesClientsRevendeur = require("./services-clients-revendeur");

const base = path.join(__dirname, "kjvpn.db");
const copie = path.join(__dirname, "kjvpn-test-services-clients.db");

let reussis = 0;
let echecs = 0;

function section(titre) {
  console.log("\n=== " + titre + " ===");
}
function verifier(nom, condition, detail) {
  if (condition) {
    reussis++;
    console.log("  [OK]     " + nom);
  } else {
    echecs++;
    console.log("  [ECHEC]  " + nom + (detail ? "  -> " + detail : ""));
  }
}

function supprimerCopie() {
  for (const suffixe of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(copie + suffixe);
    } catch {
      // rien
    }
  }
}

let db;

try {
  supprimerCopie();
  fs.copyFileSync(base, copie);
  db = new Database(copie);

  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((t) => t.name);
  if (!tables.includes("abonnements_services") || !tables.includes("services_vpn")) {
    console.log("Les tables des services n'existent pas encore : démarre d'abord le backend une fois.");
    process.exit(1);
  }

  function idEstTexte(table) {
    const col = db.prepare(`PRAGMA table_info(${table})`).all().find((c) => c.name === "id");
    return !(col && /int/i.test(col.type || ""));
  }

  function inserer(table, valeurs) {
    const texte = idEstTexte(table);
    const v = { ...valeurs };
    if (texte) v.id = crypto.randomUUID();
    const cols = Object.keys(v);
    const info = db
      .prepare(
        `INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`
      )
      .run(...Object.values(v));
    return texte ? v.id : info.lastInsertRowid;
  }

  const maintenant = new Date().toISOString();
  const futur = new Date(Date.now() + 30 * 86400000).toISOString();

  const fausseAuth = { exigerConnexion: (q, r, n) => n(), exigerSuperAdmin: (q, r, n) => n() };
  const module_ = creerServicesClientsRevendeur(db, fausseAuth);
  const { calculer } = module_.outils;

  // Données de test
  function creerRevendeur(nom) {
    return inserer("utilisateurs", {
      identifiant: nom,
      mot_de_passe: "x",
      role: "revendeur",
      statut: "actif",
      date_creation: maintenant
    });
  }
  function creerService(nom, statut) {
    return inserer("services_vpn", {
      nom,
      protocole: "VLESS",
      reseau_vise: "Tous réseaux",
      description: "",
      statut,
      par_defaut: 0,
      date_creation: maintenant,
      date_modification: maintenant
    });
  }
  function creerClientAbo(revendeurId, nom) {
    const client = inserer("clients", {
      nom,
      telephone: "",
      statut: "Actif",
      date_creation: maintenant,
      revendeur_id: revendeurId
    });
    const abo = inserer("abonnements", {
      client_id: client,
      forfait_id: null,
      quota_restant: 5,
      expiration: futur,
      statut: "actif"
    });
    return { client, abo };
  }
  function lier(abo, service) {
    db.prepare(
      "INSERT INTO abonnements_services (abonnement_id, service_id, date_creation) VALUES (?, ?, ?)"
    ).run(abo, service, maintenant);
  }

  const revA = creerRevendeur("test-sc-rev-a-v512");
  const revB = creerRevendeur("test-sc-rev-b-v512");
  const revVide = creerRevendeur("test-sc-rev-vide-v512");

  const alpha = creerService("Test SC Alpha", "actif");
  const beta = creerService("Test SC Beta", "maintenance");

  const c1 = creerClientAbo(revA, "Client SC 1");
  const c2 = creerClientAbo(revA, "Client SC 2");
  const c3 = creerClientAbo(revB, "Client SC 3");

  lier(c1.abo, alpha);
  lier(c1.abo, beta);
  lier(c2.abo, alpha);
  lier(c3.abo, alpha);

  section("1. Services par abonnement et par client");
  const a = calculer(revA);
  const noms = (liste) => (liste || []).map((s) => s.nom).sort();
  verifier(
    "abonnement du client 1 : 2 services",
    JSON.stringify(noms(a.par_abonnement[c1.abo])) === JSON.stringify(["Test SC Alpha", "Test SC Beta"]),
    JSON.stringify(noms(a.par_abonnement[c1.abo]))
  );
  verifier(
    "abonnement du client 2 : 1 service",
    JSON.stringify(noms(a.par_abonnement[c2.abo])) === JSON.stringify(["Test SC Alpha"])
  );
  verifier(
    "même résultat par client",
    JSON.stringify(noms(a.par_client[c1.client])) === JSON.stringify(["Test SC Alpha", "Test SC Beta"])
  );
  verifier(
    "le statut du service est renvoyé",
    (a.par_abonnement[c1.abo] || []).some((s) => s.nom === "Test SC Beta" && s.statut === "maintenance")
  );

  section("2. Nombre de clients par service");
  verifier("Alpha : 2 clients", a.nb_clients_par_service[String(alpha)] === 2, JSON.stringify(a.nb_clients_par_service));
  verifier("Beta : 1 client", a.nb_clients_par_service[String(beta)] === 1);

  section("3. Isolation entre revendeurs");
  verifier("A ne voit pas l'abonnement de B", a.par_abonnement[c3.abo] === undefined);
  const b = calculer(revB);
  verifier("B ne voit pas les abonnements de A", b.par_abonnement[c1.abo] === undefined && b.par_abonnement[c2.abo] === undefined);
  verifier("B : Alpha = 1 client", b.nb_clients_par_service[String(alpha)] === 1);
  verifier("B : Beta absent", b.nb_clients_par_service[String(beta)] === undefined);

  section("4. Revendeur sans client");
  const v = calculer(revVide);
  verifier("aucun abonnement", Object.keys(v.par_abonnement).length === 0);
  verifier("aucun compteur", Object.keys(v.nb_clients_par_service).length === 0);

  section("5. Après retrait d'un service");
  db.prepare("DELETE FROM abonnements_services WHERE abonnement_id = ? AND service_id = ?").run(c1.abo, beta);
  const a2 = calculer(revA);
  verifier(
    "client 1 n'a plus que Alpha",
    JSON.stringify(noms(a2.par_abonnement[c1.abo])) === JSON.stringify(["Test SC Alpha"])
  );
  verifier("Beta : plus aucun client", a2.nb_clients_par_service[String(beta)] === undefined);
  verifier("Alpha : toujours 2 clients", a2.nb_clients_par_service[String(alpha)] === 2);
} catch (erreur) {
  echecs++;
  console.log("\n[ERREUR INATTENDUE] " + erreur.message);
} finally {
  try {
    if (db) db.close();
  } catch {
    // rien
  }
  supprimerCopie();
  console.log("\nCopie temporaire supprimée.");
}

console.log("\n==================================");
console.log("Réussis : " + reussis + "   Échecs : " + echecs);
console.log(echecs === 0 ? "TOUT EST OK" : "Certains tests ont échoué : copiez-moi le résultat.");