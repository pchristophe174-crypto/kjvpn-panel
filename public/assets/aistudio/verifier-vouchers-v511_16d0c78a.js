const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

function afficherLignes(titre, fichier, motif) {
  console.log("");
  console.log("=== " + titre + " ===");
  if (!fs.existsSync(fichier)) {
    console.log("(fichier introuvable : " + fichier + ")");
    return;
  }
  const lignes = fs.readFileSync(fichier, "utf8").split(/\r?\n/);
  let nombre = 0;
  lignes.forEach((ligne, index) => {
    if (motif.test(ligne)) {
      console.log((index + 1) + ": " + ligne.trim().slice(0, 180));
      nombre += 1;
    }
  });
  if (nombre === 0) console.log("(aucune ligne trouvée)");
}

afficherLignes(
  "server.js : lignes liees aux jetons, appareils, vouchers et auth",
  path.join(__dirname, "server.js"),
  /jetons|appareils-revendeur|voucher|creerAuthentification|require\(.*(express|cors)|app\.use\(express\.json/i
);

afficherLignes(
  "jetons-activation-revendeur.js : export et imports",
  path.join(__dirname, "jetons-activation-revendeur.js"),
  /module\.exports|require\(|express\.Router|function creer|exigerConnexion|db\.transaction/
);

console.log("");
console.log("=== Table vouchers (ancienne, Super Admin) ===");
const db = new Database(path.join(__dirname, "kjvpn.db"), { readonly: true });
const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'vouchers'").get();
console.log(table ? table.sql : "(table absente)");
if (table) {
  console.log("Nombre de vouchers : " + db.prepare("SELECT COUNT(*) AS n FROM vouchers").get().n);
}

console.log("");
console.log("=== Tables contenant 'voucher' ===");
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%voucher%'")
  .all();
console.log(tables.map((t) => t.name).join(", ") || "(aucune)");
db.close();