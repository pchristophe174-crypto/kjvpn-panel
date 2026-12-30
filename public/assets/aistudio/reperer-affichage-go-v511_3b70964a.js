const fs = require("fs");
const path = require("path");

const dossier = path.join(__dirname, "..", "admin", "src");
const motifs = [/toFixed\(/, /toLocaleString\(/, /Intl\.NumberFormat/, /\.toPrecision\(/];

let total = 0;
fs.readdirSync(dossier)
  .filter((f) => f.endsWith(".jsx") || f.endsWith(".js"))
  .sort()
  .forEach((fichier) => {
    const lignes = fs.readFileSync(path.join(dossier, fichier), "utf8").split(/\r?\n/);
    lignes.forEach((ligne, i) => {
      if (motifs.some((m) => m.test(ligne))) {
        total++;
        console.log(fichier + ":" + (i + 1) + ": " + ligne.trim().slice(0, 170));
      }
    });
  });

console.log("");
console.log("Total : " + total + " ligne(s) trouvée(s).");