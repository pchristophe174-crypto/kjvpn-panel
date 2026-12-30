const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(path.join(__dirname, "kjvpn.db"));
db.pragma("foreign_keys = ON");

class Annulation extends Error {}

const tableJetons = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'jetons_activation'")
  .get();

if (!tableJetons) {
  console.log("ERREUR : la table jetons_activation n'existe pas. Démarre d'abord le backend une fois.");
  process.exit(1);
}

db.exec(`
  CREATE TRIGGER IF NOT EXISTS kjvpn_supprimer_jetons_avec_appareil
  BEFORE DELETE ON appareils
  FOR EACH ROW
  BEGIN
    DELETE FROM jetons_activation WHERE appareil_id = OLD.id;
  END;
`);

console.log("Règle de suppression installée.");

const client = db
  .prepare("SELECT id, revendeur_id FROM clients WHERE revendeur_id IS NOT NULL LIMIT 1")
  .get();

if (!client) {
  console.log("Aucun client revendeur trouvé : test ignoré (la règle est quand même installée).");
  db.close();
  process.exit(0);
}

let resultat = null;

try {
  db.transaction(() => {
    const idAppareil = "test-suppression-" + Date.now();
    const maintenant = new Date().toISOString();
    const expiration = new Date(Date.now() + 3600 * 1000).toISOString();

    db.prepare(
      "INSERT INTO appareils (id, client_id, nom, identifiant, statut, date_creation) VALUES (?, ?, ?, ?, 'autorise', ?)"
    ).run(idAppareil, client.id, "Appareil test suppression", "TEST-" + Date.now(), maintenant);

    db.prepare(
      "INSERT INTO jetons_activation (id, appareil_id, revendeur_id, empreinte, statut, date_creation, date_expiration) VALUES (?, ?, ?, ?, 'disponible', ?, ?)"
    ).run("jeton-" + idAppareil, idAppareil, client.revendeur_id, "empreinte-" + idAppareil, maintenant, expiration);

    db.prepare("DELETE FROM appareils WHERE id = ?").run(idAppareil);

    resultat = {
      appareils_restants: db.prepare("SELECT COUNT(*) AS n FROM appareils WHERE id = ?").get(idAppareil).n,
      jetons_restants: db.prepare("SELECT COUNT(*) AS n FROM jetons_activation WHERE appareil_id = ?").get(idAppareil).n,
    };

    throw new Annulation();
  })();
} catch (erreur) {
  if (!(erreur instanceof Annulation)) {
    console.log("ERREUR pendant le test :", erreur.message);
    db.close();
    process.exit(1);
  }
}

db.close();

if (resultat && resultat.appareils_restants === 0 && resultat.jetons_restants === 0) {
  console.log("TEST OK : l'appareil et ses jetons sont supprimés ensemble (test annulé, aucune donnée réelle touchée).");
} else {
  console.log("TEST ÉCHOUÉ :", JSON.stringify(resultat));
}