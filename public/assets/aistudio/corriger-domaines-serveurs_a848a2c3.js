"use strict";

// Affiche la liste des domaines autorises enregistree dans la vraie base
// et, si besoin, la remet a ["kjfbtech.xyz"] (sauvegarde de la base avant).

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const cheminBase = path.join(__dirname, "kjvpn.db");

function horodatage() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" +
    p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

async function principal() {
  if (!fs.existsSync(cheminBase)) {
    console.log("kjvpn.db introuvable dans " + __dirname);
    console.log("Lance ce script depuis le dossier backend, à côté de server.js.");
    process.exit(1);
  }

  const db = new Database(cheminBase, { fileMustExist: true });
  try {
    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'serveurs_parametres'")
      .get();
    if (!table) {
      console.log("La table serveurs_parametres n'existe pas dans la vraie base.");
      console.log("Le problème ne vient donc pas de la base. Envoie-moi ce message.");
      return;
    }

    const ligne = db
      .prepare("SELECT valeur FROM serveurs_parametres WHERE cle = 'domaines_autorises'")
      .get();
    console.log("Valeur actuelle en base : " + (ligne ? ligne.valeur : "(aucune ligne)"));

    let liste = null;
    if (ligne) {
      try { liste = JSON.parse(ligne.valeur); } catch (e) { liste = null; }
    }
    const dejaBon = Array.isArray(liste) && liste.length === 1 && liste[0] === "kjfbtech.xyz";
    if (dejaBon) {
      console.log("La liste est déjà [\"kjfbtech.xyz\"]. Rien à corriger.");
      console.log("Le problème est ailleurs : envoie-moi la sortie complète du test.");
      return;
    }

    const sauvegarde = cheminBase + ".sauvegarde-" + horodatage();
    await db.backup(sauvegarde);
    console.log("Sauvegarde de la base : " + path.basename(sauvegarde));

    db.prepare(
      "INSERT INTO serveurs_parametres (cle, valeur, date_modification) VALUES ('domaines_autorises', ?, ?) " +
        "ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur, date_modification = excluded.date_modification"
    ).run(JSON.stringify(["kjfbtech.xyz"]), new Date().toISOString());

    const apres = db
      .prepare("SELECT valeur FROM serveurs_parametres WHERE cle = 'domaines_autorises'")
      .get();
    console.log("Nouvelle valeur en base : " + apres.valeur);
    console.log("CORRIGÉ. Relance maintenant le test.");
  } finally {
    db.close();
  }
}

principal().catch((e) => {
  console.log("Erreur : " + (e && e.message));
  process.exit(1);
});