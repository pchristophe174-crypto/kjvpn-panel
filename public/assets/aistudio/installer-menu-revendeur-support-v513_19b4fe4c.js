// KJVPN V5.1.3 - Menu "Support" du panneau revendeur (+3 lignes dans PanneauRevendeur.jsx)
const fs = require("fs");
const path = require("path");

const dossierSrc = path.join(__dirname, "..", "admin", "src");
const fichierPanneau = path.join(dossierSrc, "PanneauRevendeur.jsx");
const fichierPage = path.join(dossierSrc, "SupportRevendeur.jsx");

function arreter(message) {
  console.log("\n[ARRET] " + message);
  console.log("Aucun fichier n'a été modifié.");
  process.exit(1);
}

function nbLignes(contenu) {
  return contenu.split("\n").length;
}

function compter(contenu, regex) {
  return (contenu.match(new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : regex.flags + "g")) || []).length;
}

if (!fs.existsSync(fichierPanneau)) arreter("PanneauRevendeur.jsx introuvable : " + fichierPanneau);
if (!fs.existsSync(fichierPage)) arreter("SupportRevendeur.jsx introuvable : " + fichierPage);

const original = fs.readFileSync(fichierPanneau, "utf8");

if (original.includes("SupportRevendeur")) {
  console.log("Le menu Support est déjà installé dans PanneauRevendeur.jsx. Rien à faire.");
  process.exit(0);
}
if (original.includes('"Support"') || original.includes('page === "Support"')) {
  arreter('Une entrée "Support" existe déjà dans PanneauRevendeur.jsx : vérification manuelle nécessaire.');
}

const eol = original.includes("\r\n") ? "\r\n" : "\n";

const importRepere = 'import ServicesVpnRevendeur from "./ServicesVpnRevendeur.jsx";';
const regexMenu = /^([ \t]*)"Services VPN"([ \t]*)(\r?)$/m;
const regexAffichage = /^([ \t]*)\{page === "Services VPN" && <ServicesVpnRevendeur \/>\}/m;
const exclusionRepere = '"Services VPN"].includes(page)';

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
  .join(importRepere + eol + 'import SupportRevendeur from "./SupportRevendeur.jsx";');

nouveau = nouveau.replace(
  regexMenu,
  (m, indentation, espaces, retour) =>
    indentation + '"Services VPN",' + retour + "\n" + indentation + '"Support"' + espaces
);

nouveau = nouveau.replace(
  regexAffichage,
  (m, indentation) => m + eol + indentation + '{page === "Support" && <SupportRevendeur />}'
);

nouveau = nouveau.split(exclusionRepere).join('"Services VPN", "Support"].includes(page)');

const croissance = nbLignes(nouveau) - nbLignes(original);
if (croissance !== 3) arreter("Croissance inattendue : " + croissance + " lignes (3 attendues).");

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const sauvegarde = path.join(dossierSrc, "PanneauRevendeur-avant-support-v513-" + stamp + ".jsx.txt");
fs.copyFileSync(fichierPanneau, sauvegarde);
console.log("Sauvegarde : " + sauvegarde);

fs.writeFileSync(fichierPanneau, nouveau, "utf8");

const apres = fs.readFileSync(fichierPanneau, "utf8");
const ok =
  apres.includes('import SupportRevendeur from "./SupportRevendeur.jsx";') &&
  apres.includes('"Services VPN",') &&
  apres.includes('{page === "Support" && <SupportRevendeur />}') &&
  apres.includes('"Services VPN", "Support"].includes(page)') &&
  nbLignes(apres) - nbLignes(original) === 3;

if (!ok) {
  fs.copyFileSync(sauvegarde, fichierPanneau);
  console.log("\n[ERREUR] Vérification échouée : PanneauRevendeur.jsx restauré depuis la sauvegarde.");
  process.exit(1);
}

console.log("PanneauRevendeur.jsx : " + nbLignes(original) + " -> " + nbLignes(apres) + " lignes (+3).");
console.log("\nInstallation réussie.");
console.log("Rien à redémarrer : la page se recharge toute seule (sinon F5).");