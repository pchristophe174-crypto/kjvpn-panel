// ============================================================
// KJVPN V5.1.2 - Installateur des routes Services VPN dans server.js
// Emplacement : dossier backend, à côté de server.js
// ============================================================
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");

const dossier = __dirname;
const fichierServer = path.join(dossier, "server.js");
const fichierModule = path.join(dossier, "services-vpn.js");

const MARQUEUR_REVENDEUR = "// KJVPN_SERVICES_VPN_V512";
const MARQUEUR_ADMIN = "// KJVPN_SERVICES_VPN_SUPER_ADMIN_V512";
const REPERE_PROTECTION = "// KJVPN_PROTECTION_API_V48";
const REPERE_VOUCHERS = "// ROUTES VOUCHERS";
const REPERE_AUTH = "const authentification = creerAuthentification(db)";

function arreter(message) {
  console.log("");
  console.log("ARRET : " + message);
  console.log("Aucun fichier n'a été modifié.");
  process.exit(1);
}

function compter(texte, motif) {
  return texte.split(motif).length - 1;
}

function insererAvantLigne(contenu, repere, lignes, fin) {
  const position = contenu.indexOf(repere);
  const debutLigne = contenu.lastIndexOf("\n", position) + 1;
  return contenu.slice(0, debutLigne) + lignes.join(fin) + fin + contenu.slice(debutLigne);
}

function verifierSyntaxe(texte) {
  const temporaire = path.join(os.tmpdir(), "kjvpn-verif-server-" + Date.now() + ".js");
  fs.writeFileSync(temporaire, texte, "utf8");
  const resultat = spawnSync(process.execPath, ["--check", temporaire], { encoding: "utf8" });
  try { fs.unlinkSync(temporaire); } catch (e) { /* ignoré */ }
  return resultat;
}

function principal() {
  if (!fs.existsSync(fichierServer)) arreter("server.js introuvable dans " + dossier);
  if (!fs.existsSync(fichierModule)) arreter("services-vpn.js introuvable dans " + dossier);

  const original = fs.readFileSync(fichierServer, "utf8");
  const fin = original.includes("\r\n") ? "\r\n" : "\n";

  if (original.includes(MARQUEUR_REVENDEUR) || original.includes(MARQUEUR_ADMIN)) {
    arreter("Les routes Services VPN sont déjà installées dans server.js.");
  }
  if (compter(original, REPERE_PROTECTION) !== 1) {
    arreter("Le repère « " + REPERE_PROTECTION + " » doit apparaître exactement 1 fois (trouvé : " + compter(original, REPERE_PROTECTION) + ").");
  }
  if (compter(original, REPERE_VOUCHERS) !== 1) {
    arreter("Le repère « " + REPERE_VOUCHERS + " » doit apparaître exactement 1 fois (trouvé : " + compter(original, REPERE_VOUCHERS) + ").");
  }
  if (compter(original, REPERE_AUTH) < 1) {
    arreter("La ligne « " + REPERE_AUTH + " » est introuvable dans server.js.");
  }

  const posAuth = original.indexOf(REPERE_AUTH);
  const posProtection = original.indexOf(REPERE_PROTECTION);
  const posVouchers = original.indexOf(REPERE_VOUCHERS);
  if (!(posAuth < posProtection)) arreter("L'ordre du fichier est inattendu : la protection V4.8 est avant l'authentification.");
  if (!(posProtection < posVouchers)) arreter("L'ordre du fichier est inattendu : « ROUTES VOUCHERS » est avant la protection V4.8.");

  const blocRevendeur = [
    MARQUEUR_REVENDEUR,
    "const fabriqueServicesVpn = require(\"./services-vpn\");",
    "const servicesVpn = (typeof fabriqueServicesVpn === \"function\" ? fabriqueServicesVpn : fabriqueServicesVpn.creerServicesVpn)(db, authentification);",
    "app.use(\"/api/revendeur/services\", servicesVpn.revendeur);",
    "",
  ];
  const blocAdmin = [
    MARQUEUR_ADMIN,
    "app.use(\"/api/services-vpn\", servicesVpn.superAdmin);",
    "",
  ];

  let nouveau = insererAvantLigne(original, REPERE_PROTECTION, blocRevendeur, fin);
  nouveau = insererAvantLigne(nouveau, REPERE_VOUCHERS, blocAdmin, fin);

  const verification = verifierSyntaxe(nouveau);
  if (verification.status !== 0) {
    console.log(verification.stderr || verification.stdout);
    arreter("Le nouveau server.js aurait une erreur de syntaxe.");
  }

  const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const sauvegarde = path.join(dossier, "server-avant-services-vpn-v512-" + horodatage + ".js.txt");
  fs.writeFileSync(sauvegarde, original, "utf8");
  fs.writeFileSync(fichierServer, nouveau, "utf8");

  const lignesAvant = original.split(/\r?\n/).length;
  const lignesApres = nouveau.split(/\r?\n/).length;

  console.log("");
  console.log("Installation réussie.");
  console.log("Sauvegarde : " + sauvegarde);
  console.log("Lignes de server.js : " + lignesAvant + " -> " + lignesApres);
  console.log("");
  console.log("Prochaine étape : arrêter le backend (Ctrl + C) puis le relancer avec : node server.js");
}

principal();