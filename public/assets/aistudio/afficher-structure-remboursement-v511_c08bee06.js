const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(path.join(__dirname, "kjvpn.db"), { readonly: true });

const tables = [
  "clients",
  "abonnements",
  "appareils",
  "stocks_revendeurs",
  "mouvements_stocks",
  "distributions_revendeurs",
  "historique",
];

tables.forEach((nom) => {
  const ligne = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name = ?").get(nom);
  console.log("");
  console.log("=== " + nom + " ===");
  console.log(ligne ? ligne.sql : "(table absente)");
  if (ligne) {
    try {
      const exemples = db.prepare("SELECT * FROM " + nom + " ORDER BY rowid DESC LIMIT 2").all();
      exemples.forEach((e) => console.log(JSON.stringify(e)));
    } catch (e) {
      console.log("(exemples indisponibles : " + e.message + ")");
    }
  }
});

console.log("");
console.log("=== triggers ===");
db.prepare("SELECT name FROM sqlite_master WHERE type='trigger'").all().forEach((t) => console.log(t.name));

db.close();