// KJVPN V5.1.3 - Menu "Support" du Super Admin dans App.jsx (+3 lignes)
const fs = require("fs");
const path = require("path");

const dossierSrc = path.join(__dirname, "..", "admin", "src");
const fichierApp = path.join(dossierSrc, "App.jsx");
const fichierPage = path.join(dossierSrc, "SupportAdmin.jsx");

function arreter(message) {
  console.log("\n[ARRET] " + message);
  console.log("Aucun fichier n'a été modifié.");
  process.exit(1);
}

function compter(contenu, regex) {
  return (contenu.match(new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : regex.flags + "g")) || []).length;
}

function nbLignes(contenu) {
  return contenu.split("\n").length;
}

if (!fs.existsSync(fichierApp)) arreter("App.jsx introuvable : " + fichierApp);
if (!fs.existsSync(fichierPage)) arreter("SupportAdmin.jsx introuvable : " + fichierPage);

const original = fs.readFileSync(fichierApp, "utf8");

if (original.includes("SupportAdmin")) {
  console.log("Le menu Support est déjà installé dans App.jsx. Rien à faire.");
  process.exit(0);
}
if (/name:\s*"Support"/.test(original) || original.includes('page === "Support"')) {
  arreter('Une entrée "Support" existe déjà dans App.jsx : vérification manuelle nécessaire.');
}

const eol = original.includes("\r\n") ? "\r\n" : "\n";

const importRepere = 'import ServicesVpnAdmin from "./ServicesVpnAdmin.jsx";';
const regexMenu = /^([ \t]*)\{ icon: "\\u2736", name: "Services VPN" \},/m;
const regexAffichage = /^([ \t]*)\{page === "Services VPN" && <ServicesVpnAdmin \/>\}/m;
const exclusionRepere = ',"Vouchers d\'essai","Campagnes d\'essai","Services VPN"';

const nImport = original.split(importRepere).length - 1;
const nMenu = compter(original, regexMenu);
const nAffichage = compter(original, regexAffichage);
const nExclusion = original.split(exclusionRepere).length - 1;

if (nImport !== 1) arreter("Repère d'import trouvé " + nImport + " fois (1 attendu).");
if (nMenu !== 1) arreter("Repère du menu trouvé " + nMenu + " fois (1 attendu).");
if (nAffichage !== 1) arreter("Repère d'affichage trouvé " + nAffichage + " fois (1 attendu).");
if (nExclusion !== 1) arreter("Repère d'exclusion trouvé " + nExclusion + " fois (1 attendu).");

let nouveau = original;

nouveau = nouveau
  .split(importRepere)
  .join(importRepere + eol + 'import SupportAdmin from "./SupportAdmin.jsx";');

nouveau = nouveau.replace(
  regexMenu,
  (m, indentation) => m + eol + indentation + '{ icon: "\\u2736", name: "Support" },'
);

nouveau = nouveau.replace(
  regexAffichage,
  (m, indentation) => m + eol + indentation + '{page === "Support" && <SupportAdmin />}'
);

nouveau = nouveau.split(exclusionRepere).join(exclusionRepere + ',"Support"');

const croissance = nbLignes(nouveau) - nbLignes(original);
if (croissance !== 3) arreter("Croissance inattendue : " + croissance + " lignes (3 attendues).");

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const sauvegarde = path.join(dossierSrc, "App-avant-support-v513-" + stamp + ".jsx.txt");
fs.copyFileSync(fichierApp, sauvegarde);
console.log("Sauvegarde : " + sauvegarde);

fs.writeFileSync(fichierApp, nouveau, "utf8");

const apres = fs.readFileSync(fichierApp, "utf8");
const ok =
  apres.includes('import SupportAdmin from "./SupportAdmin.jsx";') &&
  /name:\s*"Support"/.test(apres) &&
  apres.includes('{page === "Support" && <SupportAdmin />}') &&
  apres.includes(exclusionRepere + ',"Support"') &&
  nbLignes(apres) - nbLignes(original) === 3;

if (!ok) {
  fs.copyFileSync(sauvegarde, fichierApp);
  console.log("\n[ERREUR] Vérification échouée : App.jsx restauré depuis la sauvegarde.");
  process.exit(1);
}

console.log("App.jsx : " + nbLignes(original) + " -> " + nbLignes(apres) + " lignes (+3).");
console.log("\nInstallation réussie.");
console.log("Rien à redémarrer : la page se recharge toute seule (sinon F5).");