const Database = require("better-sqlite3");

async function sauvegarder() {
  const db = new Database("kjvpn.db");

  const date = new Date()
    .toISOString()
    .replace(/[:.]/g, "-");

  const destination = `kjvpn-avant-v503-${date}.db`;

  await db.backup(destination);

  db.close();

  console.log("");
  console.log("SAUVEGARDE SQLITE V5.0.3 REUSSIE !");
  console.log("Fichier :", destination);
}

sauvegarder().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});
