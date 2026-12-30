"use strict";

// Branche <ServeursAvances /> dans admin\src\Serveurs.jsx (+4 lignes).
// Sauvegarde, verification JSX (esbuild si disponible), restauration auto.

const fs = require("fs");
const path = require("path");

const racine = path.join(__dirname, "..");
const dossierSrc = path.join(racine, "admin", "src");
const cheminServeurs = path.join(dossierSrc, "Serveurs.jsx");
const cheminComposant = path.join(dossierSrc, "ServeursAvances.jsx");
const MARQUEUR = "KJVPN_SERVEURS_AVANCES_V6";

function horodatage() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" +
    p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

function chargerEsbuild() {
  const candidats = [
    path.join(racine, "admin", "node_modules", "esbuild"),
    path.join(racine, "node_modules", "esbuild"),
  ];
  for (const c of candidats) {
    try {
      return require(c);
    } catch (e) {
      // suivant
    }
  }
  return null;
}

function verifierJsx(esbuild, code) {
  try {
    esbuild.transformSync(code, { loader: "jsx" });
    return { ok: true, message: "" };
  } catch (e) {
    return { ok: false, message: (e && e.message) || "erreur JSX" };
  }
}

function compter(texte, motif) {
  return texte.split(motif).length - 1;
}

function principal() {
  console.log("Branchement de ServeursAvances dans Serveurs.jsx");

  if (!fs.existsSync(cheminServeurs)) {
    console.log("ERREUR : " + cheminServeurs + " introuvable.");
    process.exit(1);
  }
  if (!fs.existsSync(cheminComposant)) {
    console.log("ERREUR : admin\\src\\ServeursAvances.jsx introuvable. Crée-le d'abord.");
    process.exit(1);
  }

  const esbuild = chargerEsbuild();
  if (esbuild) {
    const verifComp = verifierJsx(esbuild, fs.readFileSync(cheminComposant, "utf8"));
    if (!verifComp.ok) {
      console.log("ERREUR : ServeursAvances.jsx contient une erreur de syntaxe.");
      console.log(verifComp.message);
      process.exit(1);
    }
    console.log("ServeursAvances.jsx : syntaxe JSX OK.");
  } else {
    console.log("Avertissement : esbuild introuvable, la vérification JSX sera ignorée.");
  }

  const original = fs.readFileSync(cheminServeurs, "utf8");
  if (original.includes(MARQUEUR)) {
    console.log("Déjà installé : le repère " + MARQUEUR + " existe. Rien à faire.");
    process.exit(0);
  }

  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const lignes = original.split(/\r?\n/);

  // 1) Ligne d'import : apres le dernier import des 10 premieres lignes
  let dernierImport = -1;
  for (let i = 0; i < Math.min(10, lignes.length); i++) {
    if (/^\uFEFF?\s*import\s/.test(lignes[i])) dernierImport = i;
  }
  if (dernierImport === -1) {
    console.log("ERREUR : aucune ligne import trouvée en haut du fichier. Rien n'a été modifié.");
    process.exit(1);
  }

  // 2) Repere de rendu : {/* STATISTIQUES */} exactement une fois
  const reperes = [];
  lignes.forEach((l, i) => {
    if (l.trim() === "{/* STATISTIQUES */}") reperes.push(i);
  });
  if (reperes.length !== 1) {
    console.log("ERREUR : " + reperes.length + " repère(s) {/* STATISTIQUES */} trouvé(s), 1 attendu.");
    console.log("Rien n'a été modifié.");
    process.exit(1);
  }
  const reperePos = reperes[0];
  const indentation = (lignes[reperePos].match(/^\s*/) || [""])[0];

  // 3) Fonction de rechargement : detection prudente
  let nomRechargement = null;
  const indexFetch = lignes.findIndex((l, i) => i < 80 && /fetch\s*\(\s*API\b/.test(l));
  if (indexFetch !== -1) {
    for (let i = indexFetch; i >= Math.max(0, indexFetch - 15); i--) {
      let m = lignes[i].match(/^ {2}async function (\w+)\s*\(\s*\)/);
      if (!m) m = lignes[i].match(/^ {2}const (\w+)\s*=\s*async\s*\(\s*\)\s*=>/);
      if (m) { nomRechargement = m[1]; break; }
    }
  }
  if (nomRechargement && compter(original, nomRechargement) < 2) nomRechargement = null;
  if (nomRechargement) {
    console.log("Fonction de rechargement détectée : " + nomRechargement);
  } else {
    console.log("Fonction de rechargement non détectée : la liste se rafraîchira avec F5.");
  }

  const sauvegarde = cheminServeurs + ".sauvegarde-" + horodatage();
  fs.writeFileSync(sauvegarde, original, "utf8");
  console.log("Sauvegarde : " + path.basename(sauvegarde));

  const propriete = nomRechargement ? " surChangement={" + nomRechargement + "}" : "";
  const resultat = lignes.slice();
  // On insere d'abord le rendu (plus bas dans le fichier), puis l'import
  resultat.splice(
    reperePos,
    0,
    indentation + "{/* " + MARQUEUR + " */}",
    indentation + "<ServeursAvances" + propriete + " />",
    ""
  );
  resultat.splice(
    dernierImport + 1,
    0,
    'import ServeursAvances from "./ServeursAvances"; // ' + MARQUEUR
  );
  const nouveau = resultat.join(eol);

  const restaurer = (raison) => {
    fs.writeFileSync(cheminServeurs, original, "utf8");
    console.log("ERREUR : " + raison);
    console.log("Serveurs.jsx a été restauré à l'identique. Rien n'a changé.");
    process.exit(1);
  };

  try {
    fs.writeFileSync(cheminServeurs, nouveau, "utf8");
    const relu = fs.readFileSync(cheminServeurs, "utf8");
    const nbAvant = original.split(/\r?\n/).length;
    const nbApres = relu.split(/\r?\n/).length;
    if (nbApres !== nbAvant + 4) {
      return restaurer("croissance inattendue (" + nbAvant + " -> " + nbApres + " lignes).");
    }
    if (compter(relu, MARQUEUR) !== 2) {
      return restaurer("le repère doit apparaître exactement 2 fois (import + rendu).");
    }
    if (esbuild) {
      const verif = verifierJsx(esbuild, relu);
      if (!verif.ok) {
        console.log(verif.message);
        return restaurer("erreur de syntaxe JSX dans le nouveau Serveurs.jsx.");
      }
      console.log("Serveurs.jsx : syntaxe JSX OK.");
    }
    console.log("Serveurs.jsx : " + nbAvant + " -> " + nbApres + " lignes (+4).");
    console.log("");
    console.log("INSTALLATION TERMINÉE.");
    console.log("Aucun redémarrage nécessaire : va sur Chrome, page « Serveurs VPN », puis F5.");
  } catch (e) {
    restaurer(e && e.message ? e.message : "erreur inconnue.");
  }
}

principal();