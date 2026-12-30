const express = require("express");
const { randomUUID } = require("node:crypto");

function creerRoutesServeurs(db) {
  const router = express.Router();

  // =====================================
  // CREATION / MIGRATION SQLITE
  // =====================================

  db.exec(`
    CREATE TABLE IF NOT EXISTS serveurs (
      id TEXT PRIMARY KEY,
      nom TEXT NOT NULL,
      adresse TEXT NOT NULL,
      pays TEXT NOT NULL,
      protocole TEXT NOT NULL,
      transport TEXT DEFAULT 'TCP',
      securite TEXT DEFAULT 'aucune',
      port INTEGER NOT NULL,
      statut TEXT DEFAULT 'actif',
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const colonnes = db.prepare(
    "PRAGMA table_info(serveurs)"
  ).all().map(colonne => colonne.name);

  if (!colonnes.includes("transport")) {
    db.exec(`
      ALTER TABLE serveurs
      ADD COLUMN transport TEXT DEFAULT 'TCP'
    `);
  }

  if (!colonnes.includes("securite")) {
    db.exec(`
      ALTER TABLE serveurs
      ADD COLUMN securite TEXT DEFAULT 'aucune'
    `);
  }

  // =====================================
  // OPTIONS
  // =====================================

  const protocoles = [
    "VLESS",
    "VMess",
    "Trojan",
    "WireGuard",
    "OpenVPN"
  ];

  const transports = [
    "TCP",
    "UDP",
    "WebSocket",
    "HTTP"
  ];

  const securites = [
    "TLS",
    "aucune"
  ];

  // =====================================
  // HISTORIQUE
  // =====================================

  function ajouterHistorique(operation, description) {
    db.prepare(`
      INSERT INTO historique (
        id,
        client_id,
        operation,
        description
      )
      VALUES (?, NULL, ?, ?)
    `).run(
      randomUUID(),
      operation,
      description
    );
  }

  // =====================================
  // VALIDATION
  // =====================================

  function validerServeur(serveur) {
    if (
      typeof serveur.nom !== "string" ||
      !serveur.nom.trim() ||
      typeof serveur.adresse !== "string" ||
      !serveur.adresse.trim() ||
      typeof serveur.pays !== "string" ||
      !serveur.pays.trim()
    ) {
      return "Nom, adresse et pays obligatoires.";
    }

    if (!protocoles.includes(serveur.protocole)) {
      return "Protocole VPN invalide.";
    }

    if (!transports.includes(serveur.transport)) {
      return "Transport réseau invalide.";
    }

    if (!securites.includes(serveur.securite)) {
      return "Option de sécurité invalide.";
    }

    if (
      !Number.isInteger(serveur.port) ||
      serveur.port < 1 ||
      serveur.port > 65535
    ) {
      return "Le port doit être compris entre 1 et 65535.";
    }

    if (!["actif", "inactif"].includes(serveur.statut)) {
      return "Statut invalide.";
    }

    return null;
  }

  // =====================================
  // LISTE
  // =====================================

  router.get("/", (req, res) => {
    try {
      const serveurs = db.prepare(`
        SELECT *
        FROM serveurs
        ORDER BY date_creation DESC
      `).all();

      res.json(serveurs);

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de charger les serveurs."
      });
    }
  });

  // =====================================
  // AJOUT
  // =====================================

  router.post("/", (req, res) => {
    try {
      const serveur = {
        id: randomUUID(),
        nom: req.body.nom,
        adresse: req.body.adresse,
        pays: req.body.pays,
        protocole: req.body.protocole,
        transport: req.body.transport ?? "TCP",
        securite: req.body.securite ?? "aucune",
        port: Number(req.body.port),
        statut: "actif",
        date_creation: new Date().toISOString()
      };

      const erreur = validerServeur(serveur);

      if (erreur) {
        return res.status(400).json({ erreur });
      }

      serveur.nom = serveur.nom.trim();
      serveur.adresse = serveur.adresse.trim();
      serveur.pays = serveur.pays.trim();

      const transaction = db.transaction(() => {
        db.prepare(`
          INSERT INTO serveurs (
            id,
            nom,
            adresse,
            pays,
            protocole,
            transport,
            securite,
            port,
            statut,
            date_creation
          )
          VALUES (
            @id,
            @nom,
            @adresse,
            @pays,
            @protocole,
            @transport,
            @securite,
            @port,
            @statut,
            @date_creation
          )
        `).run(serveur);

        ajouterHistorique(
          "creation_serveur",
          `Création du serveur ${serveur.nom}`
        );
      });

      transaction();

      res.status(201).json({
        message: "Serveur enregistré avec succès.",
        serveur
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible d'ajouter le serveur."
      });
    }
  });

  // =====================================
  // MODIFICATION
  // =====================================

  router.put("/:id", (req, res) => {
    try {
      const ancien = db.prepare(`
        SELECT *
        FROM serveurs
        WHERE id = ?
      `).get(req.params.id);

      if (!ancien) {
        return res.status(404).json({
          erreur: "Serveur introuvable."
        });
      }

      const serveur = {
        nom: req.body.nom ?? ancien.nom,
        adresse: req.body.adresse ?? ancien.adresse,
        pays: req.body.pays ?? ancien.pays,
        protocole: req.body.protocole ?? ancien.protocole,
        transport: req.body.transport ?? ancien.transport,
        securite: req.body.securite ?? ancien.securite,
        port: Number(req.body.port ?? ancien.port),
        statut: req.body.statut ?? ancien.statut
      };

      const erreur = validerServeur(serveur);

      if (erreur) {
        return res.status(400).json({ erreur });
      }

      serveur.nom = serveur.nom.trim();
      serveur.adresse = serveur.adresse.trim();
      serveur.pays = serveur.pays.trim();

      const transaction = db.transaction(() => {
        db.prepare(`
          UPDATE serveurs
          SET
            nom = ?,
            adresse = ?,
            pays = ?,
            protocole = ?,
            transport = ?,
            securite = ?,
            port = ?,
            statut = ?
          WHERE id = ?
        `).run(
          serveur.nom,
          serveur.adresse,
          serveur.pays,
          serveur.protocole,
          serveur.transport,
          serveur.securite,
          serveur.port,
          serveur.statut,
          req.params.id
        );

        ajouterHistorique(
          "modification_serveur",
          `Modification du serveur ${serveur.nom}`
        );
      });

      transaction();

      res.json({
        message: "Serveur modifié avec succès.",
        serveur: db.prepare(`
          SELECT *
          FROM serveurs
          WHERE id = ?
        `).get(req.params.id)
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de modifier le serveur."
      });
    }
  });

  // =====================================
  // SUPPRESSION
  // =====================================

  router.delete("/:id", (req, res) => {
    try {
      const serveur = db.prepare(`
        SELECT *
        FROM serveurs
        WHERE id = ?
      `).get(req.params.id);

      if (!serveur) {
        return res.status(404).json({
          erreur: "Serveur introuvable."
        });
      }

      const transaction = db.transaction(() => {
        db.prepare(`
          DELETE FROM serveurs
          WHERE id = ?
        `).run(req.params.id);

        ajouterHistorique(
          "suppression_serveur",
          `Suppression du serveur ${serveur.nom}`
        );
      });

      transaction();

      res.json({
        message: "Serveur supprimé avec succès."
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de supprimer le serveur."
      });
    }
  });

  return router;
}

module.exports = creerRoutesServeurs;