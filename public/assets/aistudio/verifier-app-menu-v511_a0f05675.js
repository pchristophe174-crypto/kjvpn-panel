const fs = require("fs");
const path = require("path");

const fichier = path.join(__dirname, "..", "admin", "src", "App.jsx");
const lignes = fs.readFileSync(fichier, "utf8").split(/\r?\n/);

const motif = /<Vouchers|<Revendeurs|<Serveurs|["'`]Vouchers["'`]|["'`]Revendeurs["'`]|["'`]Serveurs["'`]|setPage\(|page\s*===\s*["'`](Vouchers|Revendeurs|Serveurs)/;

console.log("App.jsx : " + lignes.length + " lignes");
console.log("");

const dejaAffichees = new Set();
let affichees = 0;

lignes.forEach((ligne, i) => {
  if (!motif.test(ligne) || affichees >= 25) return;
  affichees += 1;
  console.log("--- ligne " + (i + 1) + " ---");
  for (let k = Math.max(0, i - 3); k <= Math.min(lignes.length - 1, i + 3); k++) {
    if (dejaAffichees.has(k)) continue;
    dejaAffichees.add(k);
    console.log((k + 1) + ": " + lignes[k].trim().slice(0, 150));
  }
});

if (affichees === 0) console.log("Aucune correspondance trouvée.");