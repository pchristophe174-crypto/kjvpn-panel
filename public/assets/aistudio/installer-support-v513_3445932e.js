// KJVPN V5.1.3 - Installation du support dans server.js
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const fichierServeur = path.join(__dirname, "server.js");
const fichierModule = path.join(__dirname, "support-tickets.js");

function arreter(message) {
  console.log("\n[ARRET] " + message);
  console.log("Aucun fichier n'a été modifié.");
  process.exit(1);
}

function occurrences(contenu, texte) {
  return contenu.split(texte).length - 1;
}

function nbLignes(contenu) {
  return contenu.split("\n").length;
}

if (!fs.existsSync(fichierServeur)) arreter("server.js introuvable : " + fichierServeur);
if (!fs.existsSync(fichierModule)) arreter("support-tickets.js introuvable : " + fichierModule);

try {
  execFileSync(process.execPath, ["--check", fichierModule], { stdio: "pipe" });
} catch (e) {
  arreter("support-tickets.js contient une erreur de syntaxe : " + (e.stderr ? e.stderr.toString() : e.message));
}

const original = fs.readFileSync(fichierServeur, "utf8");

if (original.includes("KJVPN_SUPPORT_V513")) {
  console.log("Le support est déjà installé dans server.js. Rien à faire.");
  process.exit(0);
}

const eol = original.includes("\r\n") ? "\r\n" : "\n";

const repere1 =
  'app.use("/api/revendeur/services-clients", require("./services-clients-revendeur")(db, authentification));';
const repere2 = 'app.use("/api/services-vpn", servicesVpn.superAdmin);';

const n1 = occurrences(original, repere1);
const n2 = occurrences(original, repere2);
if (n1 !== 1) arreter("Repère revendeur trouvé " + n1 + " fois (1 attendu).");
if (n2 !== 1) arreter("Repère Super Admin trouvé " + n2 + " fois (1 attendu).");

let nouveau = original
  .split(repere1)
  .join(
    repere1 +
      eol +
      "// KJVPN_SUPPORT_V513" +
      eol +
      'const supportTickets = require("./support-tickets")(db, authentification);' +
      eol +
      'app.use("/api/revendeur/support", supportTickets.revendeur);'
  );

nouveau = nouveau
  .split(repere2)
  .join(
    repere2 +
      eol +
      "// KJVPN_SUPPORT_SUPER_ADMIN_V513" +
      eol +
      'app.use("/api/support", supportTickets.superAdmin);'
  );

const croissance = nbLignes(nouveau) - nbLignes(original);
if (croissance !== 5) arreter("Croissance inattendue : " + croissance + " lignes (5 attendues).");

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const temporaire = path.join(os.tmpdir(), "kjvpn-verif-server-support-" + stamp + ".js");
fs.writeFileSync(temporaire, nouveau, "utf8");
try {
  execFileSync(process.execPath, ["--check", temporaire], { stdio: "pipe" });
} catch (e) {
  try { fs.unlinkSync(temporaire); } catch {}
  arreter("La nouvelle version de server.js a une erreur de syntaxe : " + (e.stderr ? e.stderr.toString() : e.message));
}
fs.unlinkSync(temporaire);

const sauvegarde = path.join(__dirname, "server-avant-support-v513-" + stamp + ".js.txt");
fs.copyFileSync(fichierServeur, sauvegarde);
console.log("Sauvegarde : " + sauvegarde);

fs.writeFileSync(fichierServeur, nouveau, "utf8");

const apres = fs.readFileSync(fichierServeur, "utf8");
if (
  !apres.includes("KJVPN_SUPPORT_V513") ||
  !apres.includes("KJVPN_SUPPORT_SUPER_ADMIN_V513") ||
  nbLignes(apres) - nbLignes(original) !== 5
) {
  fs.copyFileSync(sauvegarde, fichierServeur);
  console.log("\n[ERREUR] Vérification échouée : server.js restauré depuis la sauvegarde.");
  process.exit(1);
}

console.log("server.js : syntaxe valide, +5 lignes.");
console.log("\nInstallation réussie.");
console.log("Il reste à redémarrer le backend (Ctrl + C puis node server.js).");