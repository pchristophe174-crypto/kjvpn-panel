const fs = require("fs");
const path = require("path");

const racine = path.join(__dirname, "..");
const dossierSrc = path.join(racine, "admin", "src");
const cheminApp = path.join(dossierSrc, "App.jsx");
const cheminComposant = path.join(dossierSrc, "CampagnesEssaiAdmin.jsx");

function arreter(message) {
  console.log("ARRÊT : " + message);
  console.log("Aucune modification n'a été faite dans App.jsx.");
  process.exit(1);
}

if (!fs.existsSync(cheminComposant)) {
  arreter("le fichier admin\\src\\CampagnesEssaiAdmin.jsx est introuvable. Enregistre-le d'abord.");
}
if (!fs.existsSync(cheminApp)) {
  arreter("admin\\src\\App.jsx est introuvable.");
}

const original = fs.readFileSync(cheminApp, "utf8");
if (original.includes("CampagnesEssaiAdmin")) {
  arreter("le menu « Campagnes d'essai » est déjà installé dans App.jsx.");
}

const fin = original.includes("\r\n") ? "\r\n" : "\n";
const lignes = original.split(/\r?\n/);
const tailleAvant = lignes.length;

function trouver(nom, condition) {
  const index = [];
  lignes.forEach((l, i) => {
    if (condition(l)) index.push(i);
  });
  if (index.length !== 1) {
    arreter("repère « " + nom + " » trouvé " + index.length + " fois (attendu : 1).");
  }
  return index[0];
}

const iImport = trouver("import", (l) => /^\s*import\s+VouchersEssaiAdmin\b/.test(l));
const iMenu = trouver("menu", (l) => l.includes("Vouchers d'essai") && l.includes("name:"));
const iAffichage = trouver("affichage", (l) => l.includes("VouchersEssaiAdmin") && l.includes("page ==="));
const iExclusion = trouver(
  "liste d'exclusion",
  (l) => l.includes('"Vouchers d\'essai"') && !l.includes("name:") && !l.includes("page ===")
);

const ligneImport = lignes[iImport].split("VouchersEssaiAdmin").join("CampagnesEssaiAdmin");
const ligneMenu = lignes[iMenu]
  .split("Vouchers d'essai").join("Campagnes d'essai")
  .split("\\u2726").join("\\u2736")
  .split("\u2726").join("\u2736");
const ligneAffichage = lignes[iAffichage]
  .split("Vouchers d'essai").join("Campagnes d'essai")
  .split("VouchersEssaiAdmin").join("CampagnesEssaiAdmin");
const ligneExclusion = lignes[iExclusion]
  .split('"Vouchers d\'essai"')
  .join('"Vouchers d\'essai","Campagnes d\'essai"');

lignes[iExclusion] = ligneExclusion;

// Insertions de bas en haut pour ne pas décaler les positions
const insertions = [
  [iAffichage, ligneAffichage],
  [iMenu, ligneMenu],
  [iImport, ligneImport],
].sort((a, b) => b[0] - a[0]);
insertions.forEach(([index, texte]) => lignes.splice(index + 1, 0, texte));

const croissance = lignes.length - tailleAvant;
if (croissance < 3 || croissance > 8) {
  arreter("croissance inattendue du fichier (" + croissance + " lignes).");
}

const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const sauvegarde = path.join(dossierSrc, "App-avant-campagnes-essai-v511-" + horodatage + ".jsx.txt");
fs.copyFileSync(cheminApp, sauvegarde);
fs.writeFileSync(cheminApp, lignes.join(fin), "utf8");

console.log("OK : menu « Campagnes d'essai » ajouté dans App.jsx (+" + croissance + " lignes).");
console.log("Sauvegarde : " + sauvegarde);