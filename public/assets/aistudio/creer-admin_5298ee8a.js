const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const readline = require("node:readline");

const db = new Database(
  path.join(__dirname, "kjvpn.db")
);

// =====================================
// TABLE UTILISATEURS
// =====================================

db.exec(`
  CREATE TABLE IF NOT EXISTS utilisateurs (
    id TEXT PRIMARY KEY,
    identifiant TEXT NOT NULL UNIQUE,
    mot_de_passe TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'revendeur',
    statut TEXT NOT NULL DEFAULT 'actif',
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// =====================================
// SAISIE SECURISEE
// =====================================

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(texte) {
  return new Promise(resolve => {
    rl.question(texte, resolve);
  });
}

// =====================================
// CREATION SUPER ADMIN
// =====================================

async function main() {
  try {
    const existe = db.prepare(`
      SELECT COUNT(*) AS total
      FROM utilisateurs
      WHERE role = 'super_admin'
    `).get();

    if (existe.total > 0) {
      console.log(
        "Un Super Admin existe déjà. Création annulée."
      );
      return;
    }

    console.log("==================================");
    console.log("KJVPN - CREATION SUPER ADMIN");
    console.log("==================================");

    const identifiant = (await question(
      "Identifiant administrateur : "
    )).trim();

    if (identifiant.length < 4) {
      throw new Error(
        "L'identifiant doit contenir au moins 4 caractères."
      );
    }

    const motDePasse = await question(
      "Mot de passe (10 caractères minimum) : "
    );

    if (motDePasse.length < 10) {
      throw new Error(
        "Le mot de passe doit contenir au moins 10 caractères."
      );
    }

    const confirmation = await question(
      "Confirmer le mot de passe : "
    );

    if (motDePasse !== confirmation) {
      throw new Error(
        "Les mots de passe ne correspondent pas."
      );
    }

    const hash = await bcrypt.hash(motDePasse, 12);

    db.prepare(`
      INSERT INTO utilisateurs (
        id,
        identifiant,
        mot_de_passe,
        role,
        statut
      )
      VALUES (?, ?, ?, 'super_admin', 'actif')
    `).run(
      randomUUID(),
      identifiant,
      hash
    );

    console.log("");
    console.log("SUPER ADMIN CREE AVEC SUCCES !");
    console.log("Identifiant :", identifiant);
    console.log("Role : super_admin");

  } catch (error) {
    console.error("ERREUR :", error.message);

  } finally {
    rl.close();
    db.close();
  }
}

main();