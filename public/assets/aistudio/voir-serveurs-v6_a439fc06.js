// KJVPN - Lecture seule : structure des tables liées aux serveurs
const path = require("path");
const Database = require("better-sqlite3");

const db = new Database(path.join(__dirname, "kjvpn.db"), { readonly: true });

const tables = db
  .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND (name LIKE '%serveur%' OR name = 'services_vpn') ORDER BY name")
  .all();

if (tables.length === 0) {
  console.log("Aucune table liée aux serveurs trouvée.");
}

for (const t of tables) {
  const nb = db.prepare('SELECT COUNT(*) AS n FROM "' + t.name + '"').get().n;
  console.log("");
  console.log("=== " + t.name + " (" + nb + " ligne(s)) ===");
  console.log(t.sql);
}

db.close();