const Database = require("better-sqlite3");

const db = new Database("kjvpn.db");

try {
  console.log("");
  console.log("KJVPN V5.0.3 - MIGRATION CLIENTS");

  const colonnes = db.prepare(
    "PRAGMA table_info(clients)"
  ).all();

  const existe = colonnes.some(
    (colonne) => colonne.name === "revendeur_id"
  );

  if (existe) {
    console.log(
      "La colonne revendeur_id existe deja."
    );
  } else {
    db.exec(`
      ALTER TABLE clients
      ADD COLUMN revendeur_id TEXT
      REFERENCES utilisateurs(id)
    `);

    console.log(
      "Colonne revendeur_id ajoutee avec succes."
    );
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS
    idx_clients_revendeur
    ON clients(revendeur_id)
  `);

  const clients = db.prepare(`
    SELECT COUNT(*) AS total
    FROM clients
  `).get();

  console.log("");
  console.log("MIGRATION V5.0.3 REUSSIE !");
  console.log("Clients conserves :", clients.total);

} catch (erreur) {
  console.error(
    "ERREUR MIGRATION :", erreur.message
  );

  process.exitCode = 1;

} finally {
  db.close();
}