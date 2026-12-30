const express = require("express");
const crypto = require("node:crypto");

function creerRoutesAppareils(db) {
  const router = express.Router();

  // =====================================
  // TABLE APPAREILS
  // =====================================

  db.exec(`
    CREATE TABLE IF NOT EXISTS appareils (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      nom TEXT NOT NULL,
      identifiant TEXT NOT NULL,
      statut TEXT DEFAULT 'autorise',
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (client_id) REFERENCES clients(id)
    );
  `);

  // =====================================
  // HISTORIQUE
  // =====================================

  function historique(clientId, operation, description) {
    db.prepare(`
      INSERT INTO historique (
        id,
        client_id,
        operation,
        description
      )
      VALUES (?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      clientId,
      operation,
      description
    );
  }

  // =====================================
  // LISTE APPAREILS
  // =====================================

  router.get("/", (req, res) => {
    try {
      const appareils = db.prepare(`
        SELECT
          a.*,
          c.nom AS client_nom
        FROM appareils a
        JOIN clients c ON c.id = a.client_id
        ORDER BY a.date_creation DESC
      `).all();

      res.json(appareils);

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de charger les appareils"
      });
    }
  });

  // =====================================
  // AJOUTER APPAREIL
  // =====================================

  router.post("/", (req, res) => {
    try {
      const { client_id, nom, identifiant } = req.body;

      const client = db.prepare(
        "SELECT id FROM clients WHERE id = ?"
      ).get(client_id);

      if (!client) {
        return res.status(404).json({
          erreur: "Client introuvable"
        });
      }

      if (
        typeof nom !== "string" ||
        !nom.trim() ||
        typeof identifiant !== "string" ||
        !identifiant.trim()
      ) {
        return res.status(400).json({
          erreur: "Nom et identifiant obligatoires"
        });
      }

      const id = crypto.randomUUID();

      db.transaction(() => {
        db.prepare(`
          INSERT INTO appareils (
            id,
            client_id,
            nom,
            identifiant,
            statut
          )
          VALUES (?, ?, ?, ?, 'autorise')
        `).run(
          id,
          client_id,
          nom.trim(),
          identifiant.trim()
        );

        historique(
          client_id,
          "creation_appareil",
          `Ajout de l'appareil ${nom.trim()}`
        );
      })();

      res.status(201).json({
        message: "Appareil ajouté avec succès",
        appareil: db.prepare(
          "SELECT * FROM appareils WHERE id = ?"
        ).get(id)
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible d'ajouter l'appareil"
      });
    }
  });

  // =====================================
  // MODIFIER APPAREIL
  // =====================================

  router.put("/:id", (req, res) => {
    try {
      const appareil = db.prepare(
        "SELECT * FROM appareils WHERE id = ?"
      ).get(req.params.id);

      if (!appareil) {
        return res.status(404).json({
          erreur: "Appareil introuvable"
        });
      }

      const nom = req.body.nom ?? appareil.nom;
      const identifiant =
        req.body.identifiant ?? appareil.identifiant;
      const statut = req.body.statut ?? appareil.statut;

      if (
        typeof nom !== "string" ||
        !nom.trim() ||
        typeof identifiant !== "string" ||
        !identifiant.trim() ||
        !["autorise", "bloque"].includes(statut)
      ) {
        return res.status(400).json({
          erreur: "Informations invalides"
        });
      }

      db.transaction(() => {
        db.prepare(`
          UPDATE appareils
          SET nom = ?,
              identifiant = ?,
              statut = ?
          WHERE id = ?
        `).run(
          nom.trim(),
          identifiant.trim(),
          statut,
          req.params.id
        );

        historique(
          appareil.client_id,
          "modification_appareil",
          `${nom.trim()} | Statut : ${statut}`
        );
      })();

      res.json({
        message: "Appareil modifié avec succès"
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de modifier l'appareil"
      });
    }
  });

  // =====================================
  // SUPPRIMER APPAREIL
  // =====================================

  router.delete("/:id", (req, res) => {
    try {
      const appareil = db.prepare(
        "SELECT * FROM appareils WHERE id = ?"
      ).get(req.params.id);

      if (!appareil) {
        return res.status(404).json({
          erreur: "Appareil introuvable"
        });
      }

      db.transaction(() => {
        db.prepare(
          "DELETE FROM appareils WHERE id = ?"
        ).run(req.params.id);

        historique(
          appareil.client_id,
          "suppression_appareil",
          `Suppression de ${appareil.nom}`
        );
      })();

      res.json({
        message: "Appareil supprimé. Client conservé."
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de supprimer l'appareil"
      });
    }
  });

  return router;
}

module.exports = creerRoutesAppareils;