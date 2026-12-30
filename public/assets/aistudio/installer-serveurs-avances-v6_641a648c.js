"use strict";

// Ajoute 4 lignes a server.js, APRES la fin de l'instruction
// app.use("/api/serveurs", creerRoutesServeurs(db)), pour monter
// /api/serveurs-avances. Sauvegarde, verification de syntaxe, restauration auto.

const fs = require("fs");
const path = require("path");
const cp = require("child_process");

const dossier = __dirname;
const cheminServer = path.join(dossier, "server.js");
const cheminModule = path.join(dossier, "serveurs-avances.js");
const MARQUEUR = "KJVPN_SERVEURS_AVANCES_V6";

function verifierSyntaxe(contenu) {
  const tmp = path.join(dossier, "_verif_syntaxe_tmp.js");
  fs.writeFileSync(tmp, contenu, "utf8");
  try {
    const r = cp.spawnSync(process.execPath, ["--check", tmp], { encoding: "utf8" });
    return { ok: r.status === 0, message: (r.stderr || "").trim() };
  } finally {
    try { fs.unlinkSync(tmp); } catch (e) { /* rien */ }
  }
}

function horodatage() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" +
    p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

// Variation de profondeur de parentheses sur une ligne (ignore chaines et commentaires //)
function variationParentheses(ligne) {
  let profondeur = 0;
  let guillemet = null;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (guillemet) {
      if (c === "\\") { i++; continue; }
      if (c === guillemet) guillemet = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { guillemet = c; continue; }
    if (c === "/" && ligne[i + 1] === "/") break;
    if (c === "(") profondeur++;
    else if (c === ")") profondeur--;
  }
  return profondeur;
}

function principal() {
  console.log("Installation de " + MARQUEUR);

  if (!fs.existsSync(cheminServer)) {
    console.log("ERREUR : server.js introuvable dans " + dossier);
    console.log("Lance ce script depuis le dossier backend, à côté de server.js.");
    process.exit(1);
  }
  if (!fs.existsSync(cheminModule)) {
    console.log("ERREUR : serveurs-avances.js introuvable dans " + dossier);
    process.exit(1);
  }

  const verifModule = verifierSyntaxe(fs.readFileSync(cheminModule, "utf8"));
  if (!verifModule.ok) {
    console.log("ERREUR : serveurs-avances.js contient une erreur de syntaxe.");
    console.log(verifModule.message);
    process.exit(1);
  }

  const original = fs.readFileSync(cheminServer, "utf8");
  if (original.includes(MARQUEUR)) {
    console.log("Déjà installé : le repère " + MARQUEUR + " existe dans server.js. Rien à faire.");
    process.exit(0);
  }

  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const lignes = original.split(/\r?\n/);

  const appels = [];
  lignes.forEach((ligne, i) => {
    if (/creerRoutesServeurs\s*\(\s*db\s*\)/.test(ligne) && !/require\s*\(/.test(ligne)) {
      appels.push(i);
    }
  });
  if (appels.length !== 1) {
    console.log("ERREUR : " + appels.length + " appel(s) de creerRoutesServeurs(db) trouvé(s), 1 attendu.");
    console.log("Rien n'a été modifié.");
    process.exit(1);
  }
  const appel = appels[0];

  // Debut de l'instruction : ligne "app.use(" la plus proche, a ou avant l'appel
  let debut = -1;
  for (let i = appel; i >= Math.max(0, appel - 6); i--) {
    if (/^\s*app\.use\s*\(/.test(lignes[i])) { debut = i; break; }
  }
  if (debut === -1) {
    console.log("ERREUR : début de l'instruction app.use( introuvable près de la ligne " + (appel + 1) + ".");
    console.log("Rien n'a été modifié.");
    process.exit(1);
  }

  // Fin de l'instruction : la ligne ou la profondeur de parentheses revient a 0
  let profondeur = 0;
  let fin = -1;
  for (let i = debut; i < Math.min(lignes.length, debut + 12); i++) {
    profondeur += variationParentheses(lignes[i]);
    if (profondeur === 0) { fin = i; break; }
    if (profondeur < 0) break;
  }
  if (fin === -1 || fin < appel) {
    console.log("ERREUR : fin de l'instruction introuvable. Rien n'a été modifié.");
    process.exit(1);
  }
  console.log("Instruction repérée : lignes " + (debut + 1) + " à " + (fin + 1));
  console.log("Insertion après la ligne " + (fin + 1) + " : " + lignes[fin].trim());

  const indiceAuth = lignes.findIndex((l) => /const\s+authentification\s*=/.test(l));
  if (indiceAuth === -1 || indiceAuth > fin) {
    console.log("ERREUR : « const authentification = ... » doit se trouver avant la ligne " + (fin + 1) + ".");
    console.log("Rien n'a été modifié.");
    process.exit(1);
  }

  const sauvegarde = cheminServer + ".sauvegarde-" + horodatage();
  fs.writeFileSync(sauvegarde, original, "utf8");
  console.log("Sauvegarde : " + path.basename(sauvegarde));

  const nouvelles = [
    "",
    "// " + MARQUEUR,
    'const serveursAvances = require("./serveurs-avances")(db, authentification);',
    'app.use("/api/serveurs-avances", serveursAvances.router);',
  ];
  const resultat = lignes.slice();
  resultat.splice(fin + 1, 0, ...nouvelles);
  const nouveau = resultat.join(eol);

  const restaurer = (raison) => {
    fs.writeFileSync(cheminServer, original, "utf8");
    console.log("ERREUR : " + raison);
    console.log("server.js a été restauré à l'identique. Rien n'a changé.");
    process.exit(1);
  };

  try {
    fs.writeFileSync(cheminServer, nouveau, "utf8");

    const relu = fs.readFileSync(cheminServer, "utf8");
    const nbAvant = original.split(/\r?\n/).length;
    const nbApres = relu.split(/\r?\n/).length;
    if (nbApres !== nbAvant + 4) {
      return restaurer("croissance inattendue (" + nbAvant + " -> " + nbApres + " lignes).");
    }
    if (relu.split(MARQUEUR).length - 1 !== 1) {
      return restaurer("le repère doit apparaître exactement une fois.");
    }
    const verif = verifierSyntaxe(relu);
    if (!verif.ok) {
      console.log(verif.message);
      return restaurer("erreur de syntaxe dans le nouveau server.js.");
    }

    console.log("server.js : " + nbAvant + " -> " + nbApres + " lignes (+4).");
    console.log("Syntaxe vérifiée : OK.");
    console.log("");
    console.log("INSTALLATION TERMINÉE.");
    console.log("Étape suivante : arrête le backend (Ctrl + C), relance « node server.js »,");
    console.log("reconnecte-toi en Super Admin, puis ouvre :");
    console.log("http://localhost:3001/api/serveurs-avances/options");
  } catch (e) {
    restaurer(e && e.message ? e.message : "erreur inconnue.");
  }
}

principal();