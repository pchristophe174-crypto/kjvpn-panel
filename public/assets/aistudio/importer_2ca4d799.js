const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const Database = require("better-sqlite3");

const dossier = __dirname;

const fichierJSON = path.join(
  dossier,
  "kjvpn-sauvegarde-donnees.json"
);

const fichierDB = path.join(
  dossier,
  "kjvpn.db"
);

if (!fs.existsSync(fichierJSON)) {
  console.error("❌ Sauvegarde JSON introuvable.");
  process.exit(1);
}

if (!fs.existsSync(fichierDB)) {
  console.error("❌ Base SQLite introuvable.");
  process.exit(1);
}

const sauvegarde = JSON.parse(
  fs.readFileSync(fichierJSON, "utf8")
);

const db = new Database(fichierDB);

db.pragma("foreign_keys = ON");

// =====================================
// TABLE D'IMPORTATION
// =====================================

db.exec(`
  CREATE TABLE IF NOT EXISTS importations_kjvpn (
    ancien_id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    date_import TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

function dejaImporte(id) {
  return db.prepare(`
    SELECT ancien_id
    FROM importations_kjvpn
    WHERE ancien_id = ?
  `).get(id);
}

function marquerImporte(id, type) {
  db.prepare(`
    INSERT INTO importations_kjvpn (
      ancien_id,
      type
    )
    VALUES (?, ?)
  `).run(id, type);
}

// =====================================
// IMPORTATION
// =====================================

const importer = db.transaction(() => {

  // =====================================
  // CORRIGER LES IDENTIFIANTS NULL
  // =====================================

  const clientsSansId = db.prepare(`
    SELECT rowid, nom
    FROM clients
    WHERE id IS NULL
  `).all();

  for (const client of clientsSansId) {
    const nouvelId = crypto.randomUUID();

    db.prepare(`
      UPDATE clients
      SET id = ?
      WHERE rowid = ?
    `).run(nouvelId, client.rowid);

    console.log(
      `🔧 Identifiant corrigé : ${client.nom}`
    );
  }

  // =====================================
  // IMPORTER CLIENTS
  // =====================================

  for (const client of sauvegarde.clients || []) {

    if (dejaImporte(client.id)) continue;

    const existe = db.prepare(`
      SELECT id FROM clients WHERE id = ?
    `).get(client.id);

    if (!existe) {
      db.prepare(`
        INSERT INTO clients (
          id,
          nom,
          telephone,
          statut
        )
        VALUES (?, ?, ?, ?)
      `).run(
        client.id,
        client.nom,
        client.telephone || "",
        String(client.statut).toLowerCase() === "actif"
          ? "actif"
          : "suspendu"
      );
    }

    marquerImporte(client.id, "client");
  }

  // =====================================
  // IMPORTER FORFAITS
  // =====================================

  for (const forfait of sauvegarde.forfaits || []) {

    if (dejaImporte(forfait.id)) continue;

    const existe = db.prepare(`
      SELECT id FROM forfaits WHERE id = ?
    `).get(forfait.id);

    if (!existe) {
      db.prepare(`
        INSERT INTO forfaits (
          id,
          nom,
          volume,
          duree,
          prix
        )
        VALUES (?, ?, ?, ?, ?)
      `).run(
        forfait.id,
        forfait.nom,
        forfait.volume,
        forfait.duree,
        forfait.prix
      );
    }

    marquerImporte(forfait.id, "forfait");
  }

  // =====================================
  // IMPORTER ABONNEMENTS
  // =====================================

  for (const abonnement of sauvegarde.abonnements || []) {

    if (dejaImporte(abonnement.id)) continue;

    const forfait = (sauvegarde.forfaits || [])
      .find(f => f.nom === abonnement.dernierForfait);

    const existe = db.prepare(`
      SELECT id
      FROM abonnements
      WHERE id = ?
    `).get(abonnement.id);

    if (!existe) {
      db.prepare(`
        INSERT INTO abonnements (
          id,
          client_id,
          forfait_id,
          quota_restant,
          expiration,
          statut
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        abonnement.id,
        abonnement.clientId,
        forfait?.id || null,
        abonnement.quotaRestant,
        abonnement.expiration,
        "actif"
      );
    }

    marquerImporte(abonnement.id, "abonnement");
  }

  // =====================================
  // IMPORTER HISTORIQUE
  // =====================================

  for (const operation of sauvegarde.historique || []) {

    if (dejaImporte(operation.id)) continue;

    const description =
      `${operation.forfaitNom || "Opération"} | ` +
      `${operation.volume || 0} Go | ` +
      `${operation.prix || 0} FCFA`;

    const existe = db.prepare(`
      SELECT id FROM historique WHERE id = ?
    `).get(operation.id);

    if (!existe) {
      db.prepare(`
        INSERT INTO historique (
          id,
          client_id,
          operation,
          description,
          date_creation
        )
        VALUES (?, ?, ?, ?, ?)
      `).run(
        operation.id,
        operation.clientId,
        operation.type || "historique_importe",
        description,
        operation.date || new Date().toISOString()
      );
    }

    marquerImporte(operation.id, "historique");
  }

});

// =====================================
// EXÉCUTION
// =====================================

try {
  importer();

  console.log("=================================");
  console.log("✅ IMPORTATION KJVPN TERMINÉE");
  console.log("=================================");

  for (const table of [
    "clients",
    "forfaits",
    "abonnements",
    "historique"
  ]) {
    const resultat = db.prepare(
      `SELECT COUNT(*) AS total FROM ${table}`
    ).get();

    console.log(`${table} : ${resultat.total}`);
  }

  console.log("✅ Relations clients/abonnements conservées.");

} catch (error) {
  console.error(
    "❌ ERREUR IMPORTATION :",
    error.message
  );
} finally {
  db.close();
}