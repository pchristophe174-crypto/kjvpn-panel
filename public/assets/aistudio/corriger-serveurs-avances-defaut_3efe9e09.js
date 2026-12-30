"use strict";

// Remplace le domaine par defaut de serveurs-avances.js par kjfbtech.xyz.
// Sauvegarde avant, verification de syntaxe, restauration auto si echec.

const fs = require("fs");
const path = require("path");
const cp = require("child_process");

const dossier = __dirname;
const chemin = path.join(dossier, "serveurs-avances.js");

function horodatage() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" +
    p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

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

function principal() {
  if (!fs.existsSync(chemin)) {
    console.log("serveurs-avances.js introuvable dans " + dossier);
    process.exit(1);
  }
  const original = fs.readFileSync(chemin, "utf8");
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const lignes = original.split(/\r?\n/);

  const indices = [];
  lignes.forEach((l, i) => {
    if (/^const DOMAINES_PAR_DEFAUT\s*=\s*\[.*\];\s*$/.test(l.trim())) indices.push(i);
  });
  if (indices.length !== 1) {
    console.log("ERREUR : " + indices.length + " ligne(s) DOMAINES_PAR_DEFAUT trouvée(s), 1 attendue.");
    console.log("Rien n'a été modifié.");
    process.exit(1);
  }

  const sauvegarde = chemin + ".sauvegarde-" + horodatage();
  fs.writeFileSync(sauvegarde, original, "utf8");
  console.log("Sauvegarde : " + path.basename(sauvegarde));

  console.log("Avant : " + lignes[indices[0]].trim());
  const nouveau = lignes.slice();
  nouveau[indices[0]] = 'const DOMAINES_PAR_DEFAUT = ["kjfbtech.xyz"];';
  for (let i = 0; i < nouveau.length; i++) {
    if (/^\s*\/\/ - Liste des domaines autorises \(par defaut :/.test(nouveau[i])) {
      nouveau[i] = "// - Liste des domaines autorises (par defaut : kjfbtech.xyz)";
    }
  }
  const texte = nouveau.join(eol);

  const verif = verifierSyntaxe(texte);
  if (!verif.ok) {
    console.log(verif.message);
    console.log("ERREUR : syntaxe invalide, fichier non modifié.");
    process.exit(1);
  }
  fs.writeFileSync(chemin, texte, "utf8");

  const relu = fs.readFileSync(chemin, "utf8").split(/\r?\n/);
  if (relu.length !== lignes.length) {
    fs.writeFileSync(chemin, original, "utf8");
    console.log("ERREUR : nombre de lignes changé, fichier restauré.");
    process.exit(1);
  }
  console.log("Après : " + relu[indices[0]].trim());
  console.log("Domaine par défaut corrigé.");

  console.log("");
  console.log("Lignes contenant « dans les domaines » (absentes de ma version) :");
  let trouve = false;
  relu.forEach((l, i) => {
    if (/dans les domaines/.test(l)) {
      trouve = true;
      console.log("--- autour de la ligne " + (i + 1) + " ---");
      for (let k = Math.max(0, i - 6); k <= Math.min(relu.length - 1, i + 4); k++) {
        console.log((k + 1) + " : " + relu[k]);
      }
    }
  });
  if (!trouve) console.log("(aucune)");
}

principal();