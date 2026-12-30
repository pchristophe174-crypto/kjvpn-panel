const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const cheminServeur = path.join(__dirname, "server.js");
const repere = "// KJVPN_PROTECTION_API_V48";
const marqueur = "// KJVPN_GESTION_CLIENTS_V511";

function arreter(message) {
  console.log("ARRÊT : " + message);
  console.log("Aucune modification n'a été faite dans server.js.");
  process.exit(1);
}

if (!fs.existsSync(path.join(__dirname, "gestion-clients-revendeur.js"))) {
  arreter("gestion-clients-revendeur.js est introuvable dans le dossier backend.");
}

const original = fs.readFileSync(cheminServeur, "utf8");
if (original.includes("KJVPN_GESTION_CLIENTS_V511")) {
  arreter("la gestion des clients est déjà installée dans server.js.");
}

const fin = original.includes("\r\n") ? "\r\n" : "\n";
const lignes = original.split(/\r?\n/);
const index = [];
lignes.forEach((l, i) => {
  if (l.includes(repere)) index.push(i);
});
if (index.length !== 1) {
  arreter("repère « " + repere + " » trouvé " + index.length + " fois (attendu : 1).");
}

const ajout = [
  marqueur,
  'const creerGestionClientsRevendeur = require("./gestion-clients-revendeur");',
  "const gestionClientsRevendeur = creerGestionClientsRevendeur(db, authentification);",
  'app.use("/api/revendeur/gestion-clients", gestionClientsRevendeur.revendeur);',
  "",
];
lignes.splice(index[0], 0, ...ajout);
const nouveau = lignes.join(fin);

const temporaire = path.join(os.tmpdir(), "kjvpn-verif-server-" + Date.now() + ".js");
fs.writeFileSync(temporaire, nouveau, "utf8");
try {
  execFileSync(process.execPath, ["--check", temporaire], { stdio: "pipe" });
} catch (e) {
  try { fs.unlinkSync(temporaire); } catch (x) {}
  arreter("la vérification de syntaxe a échoué : " + String(e.stderr || e.message));
}
try { fs.unlinkSync(temporaire); } catch (x) {}

const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const sauvegarde = path.join(__dirname, "server-avant-gestion-clients-v511-" + horodatage + ".txt");
fs.copyFileSync(cheminServeur, sauvegarde);
fs.writeFileSync(cheminServeur, nouveau, "utf8");

console.log("OK : routes de gestion des clients ajoutées dans server.js.");
console.log("Sauvegarde : " + sauvegarde);