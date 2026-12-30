// KJVPN V5.1.3 - Ajout de la catégorie "Réabonnement" au support
// Place dans : backend\installer-categorie-reabonnement-v513.js
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const fichier = path.join(__dirname, "support-tickets.js");
const NOUVELLE = "R\u00e9abonnement";
const fichierTemp = path.join(__dirname, "_verif_categorie_tmp.js");

function nbLignes(texte) {
  return texte.split("\n").length;
}

function arreter(message) {
  console.log("");
  console.log("ECHEC : " + message);
  process.exit(1);
}

if (!fs.existsSync(fichier)) {
  arreter("support-tickets.js est introuvable dans le dossier backend.");
}

const original = fs.readFileSync(fichier, "utf8");

if (original.includes(NOUVELLE)) {
  console.log("La catégorie « " + NOUVELLE + " » est déjà installée. Rien à faire.");
  process.exit(0);
}

const motif = /^([ \t]*)"Paiement \/ Stock de Go",[ \t]*(\r?\n)/m;
const motifGlobal = new RegExp(motif.source, "gm");
const trouves = original.match(motifGlobal) || [];

if (trouves.length !== 1) {
  arreter("repère « Paiement / Stock de Go » trouvé " + trouves.length + " fois (1 attendu). Aucun fichier modifié.");
}

const posTableau = original.indexOf("const CATEGORIES = [");
const posRepere = original.search(motif);
if (posTableau === -1 || posRepere < posTableau || posRepere - posTableau > 300) {
  arreter("le repère n'est pas dans le tableau CATEGORIES. Aucun fichier modifié.");
}

const nouveau = original.replace(motif, (m, indentation, saut) => {
  return m + indentation + '"' + NOUVELLE + '",' + saut;
});

const horodatage = new Date().toISOString().replace(/[:.]/g, "-");
const sauvegarde = fichier + ".sauvegarde-" + horodatage;
fs.copyFileSync(fichier, sauvegarde);
console.log("Sauvegarde : " + sauvegarde);

function restaurer(raison) {
  fs.copyFileSync(sauvegarde, fichier);
  console.log("");
  console.log("ECHEC : " + raison);
  console.log("Le fichier d'origine a été restauré automatiquement.");
  process.exit(1);
}

try {
  fs.writeFileSync(fichierTemp, nouveau, "utf8");
  execFileSync(process.execPath, ["--check", fichierTemp], { stdio: "pipe" });
} catch (e) {
  try { fs.unlinkSync(fichierTemp); } catch (_) {}
  arreter("erreur de syntaxe détectée avant écriture, rien n'a été modifié. " + (e.message || ""));
}
try { fs.unlinkSync(fichierTemp); } catch (_) {}

fs.writeFileSync(fichier, nouveau, "utf8");

const relu = fs.readFileSync(fichier, "utf8");
const avant = nbLignes(original);
const apres = nbLignes(relu);

if (apres !== avant + 1) {
  restaurer("croissance inattendue (" + avant + " -> " + apres + " lignes, +1 attendu).");
}
if (relu.split(NOUVELLE).length - 1 !== 1) {
  restaurer("la catégorie n'apparaît pas exactement une fois.");
}

console.log("support-tickets.js : " + avant + " -> " + apres + " lignes (+1).");
console.log("Catégorie « " + NOUVELLE + " » ajoutée après « Paiement / Stock de Go ».");
console.log("");
console.log("Prochaine étape : lancer le test, puis redémarrer le backend.");