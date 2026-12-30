const fs = require("fs");
const path = require("path");

const fichier = path.join(__dirname, "..", "admin", "src", "App.jsx");

if (!fs.existsSync(fichier)) {
  console.log("Fichier introuvable : " + fichier);
  process.exit(1);
}

const lignes = fs.readFileSync(fichier, "utf8").split(/\r?\n/);
console.log("App.jsx : " + lignes.length + " lignes");

const motif = /Vouchers|useState\(\s*["']/;
const dejaAffichees = new Set();
let affichees = 0;

lignes.forEach((ligne, i) => {
  if (!motif.test(ligne) || affichees >= 14) return;
  affichees += 1;
  console.log("");
  console.log("--- autour de la ligne " + (i + 1) + " ---");
  for (let k = Math.max(0, i - 2); k <= Math.min(lignes.length - 1, i + 2); k++) {
    if (dejaAffichees.has(k)) continue;
    dejaAffichees.add(k);
    console.log((k + 1) + ": " + lignes[k].trim().slice(0, 160));
  }
});