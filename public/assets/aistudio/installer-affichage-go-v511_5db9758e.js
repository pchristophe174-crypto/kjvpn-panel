const fs = require("fs");
const path = require("path");

const dossier = path.join(__dirname, "..", "admin", "src");

if (!fs.existsSync(path.join(dossier, "formatGo.js"))) {
  console.log("ARRÊT : admin\\src\\formatGo.js est introuvable. Enregistre-le d'abord.");
  process.exit(1);
}

const cibles = [
  { fichier: "AbonnementsRevendeur.jsx", attendu: 1 },
  { fichier: "AlertesRevendeur.jsx", attendu: 1 },
  { fichier: "ClientsRevendeurPRO.jsx", attendu: 1 },
  { fichier: "HistoriqueRevendeur.jsx", attendu: 1 },
  { fichier: "DashboardRevendeur.jsx", attendu: 6 },
  { fichier: "DistributionRevendeur.jsx", attendu: 5 },
  { fichier: "Revendeurs.jsx", attendu: 3 },
];

const reLocale = /Number\(([^()]*)\)\.toLocaleString\("fr-FR",\s*\{([^{}]*)\}\)/g;
const reFixed3 = /(Number\([^()]*\)|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\.toFixed\(3\)/g;
const reJour = /\bjour\.go\.toFixed\(1\)/g;

function equilibre(texte) {
  const c = (re) => (texte.match(re) || []).length;
  return [c(/\(/g) - c(/\)/g), c(/\{/g) - c(/\}/g), c(/\[/g) - c(/\]/g)].join(",");
}

const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
let modifies = 0;
let ignores = 0;

cibles.forEach(({ fichier, attendu }) => {
  const chemin = path.join(dossier, fichier);
  if (!fs.existsSync(chemin)) {
    ignores++;
    console.log("IGNORÉ  " + fichier + " : fichier introuvable.");
    return;
  }

  const original = fs.readFileSync(chemin, "utf8");
  if (original.includes("nombreGo")) {
    ignores++;
    console.log("IGNORÉ  " + fichier + " : déjà modifié.");
    return;
  }

  let compte = 0;
  let nouveau = original.replace(reLocale, (m, argument, options) => {
    if (!/FractionDigits/.test(options)) return m;
    compte++;
    return "nombreGo(" + argument.trim() + ")";
  });
  nouveau = nouveau.replace(reFixed3, (m, expression) => {
    compte++;
    return "nombreGo(" + expression + ")";
  });
  nouveau = nouveau.replace(reJour, () => {
    compte++;
    return "nombreGo(jour.go)";
  });

  if (compte !== attendu) {
    ignores++;
    console.log("IGNORÉ  " + fichier + " : " + compte + " remplacement(s) trouvé(s), " + attendu + " attendu(s). Fichier non modifié.");
    return;
  }

  const fin = original.includes("\r\n") ? "\r\n" : "\n";
  const resultat = 'import { nombreGo } from "./formatGo.js";' + fin + nouveau;

  const avant = equilibre(original);
  const apres = equilibre(nouveau);
  if (avant !== apres) {
    ignores++;
    console.log("IGNORÉ  " + fichier + " : contrôle de parenthèses échoué. Fichier non modifié.");
    return;
  }

  const base = fichier.replace(/\.jsx$/, "");
  fs.copyFileSync(chemin, path.join(dossier, base + "-avant-formatgo-v511-" + horodatage + ".jsx.txt"));
  fs.writeFileSync(chemin, resultat, "utf8");
  modifies++;
  console.log("OK      " + fichier + " : " + compte + " affichage(s) corrigé(s).");
});

console.log("");
console.log(modifies + " fichier(s) modifié(s), " + ignores + " ignoré(s).");