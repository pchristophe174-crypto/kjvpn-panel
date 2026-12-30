const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const fichier = path.join(__dirname, "server.js");

if (!fs.existsSync(path.join(__dirname, "vouchers-essai.js"))) {
  console.log("ERREUR : vouchers-essai.js est introuvable dans le dossier backend.");
  process.exit(1);
}

const code = fs.readFileSync(fichier, "utf8");

if (code.includes("KJVPN_VOUCHERS_ESSAI_V511")) {
  console.log("Déjà installé : les routes des vouchers d'essai sont déjà dans server.js.");
  process.exit(0);
}

if (code.includes("vouchersEssai") || code.includes("creerVouchersEssai")) {
  console.log("ERREUR : un nom du même type existe déjà dans server.js. Rien n'a été modifié.");
  process.exit(1);
}

const marqueProtection = "// KJVPN_PROTECTION_API_V48";
const marqueVouchers = "// ROUTES VOUCHERS";

function compter(texte, motif) {
  return texte.split(motif).length - 1;
}

const nbProtection = compter(code, marqueProtection);
const nbVouchers = compter(code, marqueVouchers);

if (nbProtection !== 1) {
  console.log("ERREUR : le repère de protection a été trouvé " + nbProtection + " fois (1 attendu). Rien n'a été modifié.");
  process.exit(1);
}
if (nbVouchers !== 1) {
  console.log("ERREUR : le repère « " + marqueVouchers + " » a été trouvé " + nbVouchers + " fois (1 attendu). Rien n'a été modifié.");
  process.exit(1);
}
if (code.indexOf(marqueProtection) > code.indexOf(marqueVouchers)) {
  console.log("ERREUR : l'ordre des repères est inattendu. Rien n'a été modifié.");
  process.exit(1);
}

const eol = code.includes("\r\n") ? "\r\n" : "\n";

const bloc1 = [
  "// KJVPN_VOUCHERS_ESSAI_V511",
  'const creerVouchersEssai = require("./vouchers-essai");',
  "const vouchersEssai = creerVouchersEssai(db, authentification);",
  'app.use("/api/revendeur/vouchers", vouchersEssai.revendeur);',
  "",
  "",
].join(eol);

const bloc2 = [
  "// KJVPN_VOUCHERS_ESSAI_SUPER_ADMIN_V511",
  'app.use("/api/vouchers-essai", vouchersEssai.superAdmin);',
  "",
  "",
].join(eol);

let nouveau = code.replace(marqueProtection, () => bloc1 + marqueProtection);
nouveau = nouveau.replace(marqueVouchers, () => bloc2 + marqueVouchers);

const temporaire = path.join(__dirname, "server-verification-v511.js");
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
const sauvegarde = path.join(__dirname, "server-avant-vouchers-essai-v511-" + horodatage + ".txt");
fs.copyFileSync(fichier, sauvegarde);
fs.writeFileSync(fichier, nouveau, "utf8");

console.log("Sauvegarde créée : " + sauvegarde);
console.log("OK : routes des vouchers d'essai ajoutées dans server.js.");