// KJVPN V5.1.3 - Le test WhatsApp part d'un numéro vide dans la copie temporaire
// Place dans : backend\corriger-test-support-v513.js
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const fichier = path.join(__dirname, "tester-support-v513.js");
const fichierTemp = path.join(__dirname, "_verif_test_tmp.js");

function arreter(message) {
  console.log("");
  console.log("ECHEC : " + message);
  process.exit(1);
}

if (!fs.existsSync(fichier)) {
  arreter("tester-support-v513.js est introuvable dans le dossier backend.");
}

const original = fs.readFileSync(fichier, "utf8");

if (original.includes("KJVPN_TEST_WHATSAPP_VIDE")) {
  console.log("La correction est déjà installée. Rien à faire.");
  process.exit(0);
}

const motif = /^([ \t]*)verifier\("aucun num.ro au d.part"[^\r\n]*(\r?\n)/m;
const motifGlobal = new RegExp(motif.source, "gm");
const trouves = original.match(motifGlobal) || [];

if (trouves.length !== 1) {
  arreter("repère trouvé " + trouves.length + " fois (1 attendu). Aucun fichier modifié.");
}

const nouveau = original.replace(motif, (m, indentation, saut) => {
  return indentation + "o.definirNumeroWhatsapp(\"\"); // KJVPN_TEST_WHATSAPP_VIDE : la copie temporaire part d'un num\u00e9ro vide" + saut + m;
});

const horodatage = new Date().toISOString().replace(/[:.]/g, "-");
const sauvegarde = fichier + ".sauvegarde-" + horodatage;
fs.copyFileSync(fichier, sauvegarde);
console.log("Sauvegarde : " + sauvegarde);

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
const avant = original.split("\n").length;
const apres = relu.split("\n").length;

if (apres !== avant + 1) {
  fs.copyFileSync(sauvegarde, fichier);
  arreter("croissance inattendue (" + avant + " -> " + apres + " lignes, +1 attendu). Fichier d'origine restauré.");
}

console.log("tester-support-v513.js : " + avant + " -> " + apres + " lignes (+1).");
console.log("Le test vide maintenant le numéro dans la copie temporaire avant la section 12.");