const fs = require("fs");
const path = require("path");

const dossierSrc = path.join(__dirname, "..", "admin", "src");
const fichier = path.join(dossierSrc, "App.jsx");

if (!fs.existsSync(path.join(dossierSrc, "VouchersEssaiAdmin.jsx"))) {
  console.log("ERREUR : VouchersEssaiAdmin.jsx est introuvable dans admin\\src. Rien n'a été modifié.");
  process.exit(1);
}
if (!fs.existsSync(fichier)) {
  console.log("ERREUR : App.jsx est introuvable. Rien n'a été modifié.");
  process.exit(1);
}

const code = fs.readFileSync(fichier, "utf8");

if (code.includes("VouchersEssaiAdmin")) {
  console.log("Déjà installé : App.jsx utilise déjà VouchersEssaiAdmin.");
  process.exit(0);
}

const eol = code.includes("\r\n") ? "\r\n" : "\n";

const modifications = [
  {
    nom: "import",
    motif: /import Revendeurs from ["']\.\/Revendeurs["'];?/g,
    remplacer: (m) => m + eol + 'import VouchersEssaiAdmin from "./VouchersEssaiAdmin.jsx";',
  },
  {
    nom: "menu",
    motif: /name:\s*"Vouchers"\s*\},/g,
    remplacer: (m) => m + eol + '{ icon: "\\u2726", name: "Vouchers d\'essai" },',
  },
  {
    nom: "affichage",
    motif: /\{page === "Revendeurs" && <Revendeurs \/>\}/g,
    remplacer: (m) => m + eol + '{page === "Vouchers d\'essai" && <VouchersEssaiAdmin />}',
  },
  {
    nom: "liste des pages exclues",
    motif: /,\s*"Revendeurs"\s*\]\.includes\(page\)/g,
    remplacer: () => ',"Revendeurs"' + eol + ',"Vouchers d\'essai"' + eol + "].includes(page)",
  },
];

for (const m of modifications) {
  const trouves = code.match(m.motif) || [];
  if (trouves.length !== 1) {
    console.log(
      "ERREUR : repère « " + m.nom + " » trouvé " + trouves.length + " fois (1 attendu). Rien n'a été modifié."
    );
    process.exit(1);
  }
}

let nouveau = code;
for (const m of modifications) {
  nouveau = nouveau.replace(m.motif, (trouve) => m.remplacer(trouve));
}

const lignesAvant = code.split(/\r?\n/).length;
const lignesApres = nouveau.split(/\r?\n/).length;
const difference = lignesApres - lignesAvant;

if (difference < 3 || difference > 8) {
  console.log("ERREUR : le fichier changerait de " + difference + " lignes (3 à 8 attendues). Rien n'a été modifié.");
  process.exit(1);
}

const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const sauvegarde = path.join(dossierSrc, "App-avant-vouchers-essai-v511-" + horodatage + ".jsx.txt");
fs.copyFileSync(fichier, sauvegarde);
fs.writeFileSync(fichier, nouveau, "utf8");

console.log("Sauvegarde créée : " + sauvegarde);
console.log("App.jsx : " + lignesAvant + " lignes -> " + lignesApres + " lignes");
console.log("OK : « Vouchers d'essai » ajouté au menu Super Admin.");