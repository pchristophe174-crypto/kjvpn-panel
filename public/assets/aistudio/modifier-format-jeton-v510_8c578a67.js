const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const fichier = path.join(__dirname, "jetons-activation-revendeur.js");
const code = fs.readFileSync(fichier, "utf8");

if (code.includes("genererSecretKJVPN")) {
  console.log("Déjà installé : le format KJVPN est déjà actif.");
  process.exit(0);
}

const motifSecret = /crypto\.randomBytes\(32\)\.toString\((["'])base64url\1\)/g;
const trouves = code.match(motifSecret) || [];
if (trouves.length !== 1) {
  console.log("ERREUR : la ligne du secret n'a pas été trouvée exactement une fois (trouvée " + trouves.length + " fois). Rien n'a été modifié.");
  process.exit(1);
}

const fonction = [
  "// KJVPN_FORMAT_JETON_V510",
  'const ALPHABET_JETON_KJVPN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";',
  "function genererSecretKJVPN() {",
  '  const octets = require("node:crypto").randomBytes(30);',
  '  let texte = "";',
  "  for (let i = 0; i < 30; i++) {",
  "    texte += ALPHABET_JETON_KJVPN[octets[i] & 31];",
  '    if (i % 5 === 4 && i < 29) texte += "-";',
  "  }",
  '  return "KJVPN-" + texte;',
  "}",
  "",
].join("\n");

const nouveau = fonction + code.replace(motifSecret, "genererSecretKJVPN()");

const temporaire = path.join(__dirname, "jetons-verification-format-v510.js");
fs.writeFileSync(temporaire, nouveau, "utf8");

try {
  execFileSync(process.execPath, ["--check", temporaire], { stdio: "pipe" });
} catch (erreur) {
  fs.unlinkSync(temporaire);
  console.log("ERREUR de syntaxe : rien n'a été modifié.");
  process.exit(1);
}
fs.unlinkSync(temporaire);

const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const sauvegarde = path.join(__dirname, "jetons-activation-revendeur-avant-format-v510-" + horodatage + ".js.txt");
fs.copyFileSync(fichier, sauvegarde);
fs.writeFileSync(fichier, nouveau, "utf8");

console.log("Sauvegarde créée : " + sauvegarde);
console.log("OK : les nouveaux jetons commenceront par KJVPN- et seront en majuscules.");