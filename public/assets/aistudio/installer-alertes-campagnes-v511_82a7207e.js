const fs = require("fs");
const path = require("path");

const racine = path.join(__dirname, "..");
const dossierSrc = path.join(racine, "admin", "src");
const cheminPanneau = path.join(dossierSrc, "PanneauRevendeur.jsx");

function arreter(message) {
  console.log("ARRÊT : " + message);
  console.log("Aucune modification n'a été faite.");
  process.exit(1);
}

["CampagnesRevendeur.jsx", "EspaceAlertesRevendeur.jsx", "AlertesRevendeur.jsx", "PanneauRevendeur.jsx"].forEach((nom) => {
  if (!fs.existsSync(path.join(dossierSrc, nom))) {
    arreter("le fichier admin\\src\\" + nom + " est introuvable.");
  }
});

const original = fs.readFileSync(cheminPanneau, "utf8");
if (original.includes("EspaceAlertesRevendeur")) {
  arreter("le bloc des campagnes est déjà installé dans PanneauRevendeur.jsx.");
}

const fin = original.includes("\r\n") ? "\r\n" : "\n";
const lignes = original.split(/\r?\n/);
const motif = /^\s*import\s+AlertesRevendeur\s+from\s+["']\.\/AlertesRevendeur(\.jsx)?["'];?\s*$/;
const index = [];
lignes.forEach((l, i) => {
  if (motif.test(l)) index.push(i);
});

if (index.length !== 1) {
  arreter("ligne d'import de AlertesRevendeur trouvée " + index.length + " fois (attendu : 1).");
}

lignes[index[0]] = 'import AlertesRevendeur from "./EspaceAlertesRevendeur.jsx";';

const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const sauvegarde = path.join(dossierSrc, "PanneauRevendeur-avant-campagnes-v511-" + horodatage + ".jsx.txt");
fs.copyFileSync(cheminPanneau, sauvegarde);
fs.writeFileSync(cheminPanneau, lignes.join(fin), "utf8");

console.log("OK : le Centre d'alertes affiche maintenant le bloc « Campagnes d'essai ».");
console.log("Sauvegarde : " + sauvegarde);