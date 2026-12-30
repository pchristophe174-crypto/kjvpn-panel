const express = require("express");
const crypto = require("node:crypto");

function creerAppareilsRevendeur(db, authentification) {
  const router = express.Router();

  // ==========================================
  // AUTHENTIFICATION ET ROLE
  // ==========================================

  router.use(authentification.exigerConnexion);

  router.use((req, res, next) => {
    if (req.utilisateur.role !== "revendeur") {
      return res.status(403).json({
        erreur: "Accès réservé aux revendeurs."
      });
    }

    next();
  });

  // ==========================================
  // VERIFICATION DU PROPRIETAIRE
  // ==========================================

  function recupererClient(clientId, revendeurId) {
    return db.prepare(`
      SELECT id, nom, statut
      FROM clients
      WHERE id = ?
        AND revendeur_id = ?
    `).get(clientId, revendeurId);
  }

  function recupererAppareil(appareilId, revendeurId) {
    return db.prepare(`
      SELECT
        a.id,
        a.client_id,
        a.nom,
        a.identifiant,
        a.statut,
        a.date_creation,
        c.nom AS client_nom

      FROM appareils a

      INNER JOIN clients c
        ON c.id = a.client_id

      WHERE a.id = ?
        AND c.revendeur_id = ?
    `).get(appareilId, revendeurId);
  }

  function enregistrerHistorique(
    clientId,
    operation,
    description
  ) {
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

  function validerTexte(valeur, maximum = 150) {
    return (
      typeof valeur === "string" &&
      valeur.trim().length > 0 &&
      valeur.trim().length <= maximum
    );
  }

  // ==========================================
  // GET /api/revendeur/appareils
  // ==========================================

  router.get("/", (req, res) => {
    try {
      const appareils = db.prepare(`
        SELECT
          a.id,
          a.client_id,
          a.nom,
          a.identifiant,
          a.statut,
          a.date_creation,
          c.nom AS client_nom

        FROM appareils a

        INNER JOIN clients c
          ON c.id = a.client_id

        WHERE c.revendeur_id = ?

        ORDER BY
          a.date_creation DESC,
          a.rowid DESC
      `).all(req.utilisateur.id);

      res.json(appareils);

    } catch (erreur) {
      console.error("Liste appareils revendeur :", erreur);

      res.status(500).json({
        erreur: "Impossible de charger les appareils."
      });
    }
  });

  // ==========================================
  // POST /api/revendeur/appareils
  // ==========================================

  router.post("/", (req, res) => {
    try {
      const {
        client_id,
        nom,
        identifiant
      } = req.body || {};

      if (
        typeof client_id !== "string" ||
        !validerTexte(nom, 100) ||
        !validerTexte(identifiant, 150)
      ) {
        return res.status(400).json({
          erreur: "Informations de l'appareil invalides."
        });
      }

      const client = recupererClient(
        client_id,
        req.utilisateur.id
      );

      if (!client) {
        return res.status(404).json({
          erreur: "Client introuvable."
        });
      }

      if (String(client.statut).toLowerCase() !== "actif") {
        return res.status(403).json({
          erreur: "Ce client est suspendu."
        });
      }

      const id = crypto.randomUUID();

      const creer = db.transaction(() => {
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

        enregistrerHistorique(
          client_id,
          "creation_appareil_revendeur",
          `Ajout de l'appareil ${nom.trim()}`
        );
      });

      creer();

      res.status(201).json({
        message: "Appareil ajouté avec succès.",
        appareil: recupererAppareil(
          id,
          req.utilisateur.id
        )
      });

    } catch (erreur) {
      console.error("Création appareil :", erreur);

      res.status(500).json({
        erreur: "Impossible de créer l'appareil."
      });
    }
  });

  // ==========================================
  // GET /api/revendeur/appareils/:id
  // ==========================================

  router.get("/:id", (req, res) => {
    try {
      const appareil = recupererAppareil(
        req.params.id,
        req.utilisateur.id
      );

      if (!appareil) {
        return res.status(404).json({
          erreur: "Appareil introuvable."
        });
      }

      res.json(appareil);

    } catch (erreur) {
      console.error("Détail appareil :", erreur);

      res.status(500).json({
        erreur: "Impossible de charger l'appareil."
      });
    }
  });

  // ==========================================
  // PUT /api/revendeur/appareils/:id
  // ==========================================

  router.put("/:id", (req, res) => {
    try {
      const appareil = recupererAppareil(
        req.params.id,
        req.utilisateur.id
      );

      if (!appareil) {
        return res.status(404).json({
          erreur: "Appareil introuvable."
        });
      }

      const nom = req.body?.nom ?? appareil.nom;

      const identifiant =
        req.body?.identifiant ?? appareil.identifiant;

      const statut =
        req.body?.statut ?? appareil.statut;

      if (
        !validerTexte(nom, 100) ||
        !validerTexte(identifiant, 150) ||
        !["autorise", "bloque"].includes(statut)
      ) {
        return res.status(400).json({
          erreur: "Informations invalides."
        });
      }

      const modifier = db.transaction(() => {
        db.prepare(`
          UPDATE appareils
          SET nom = ?,
              identifiant = ?,
              statut = ?
          WHERE id = ?
            AND client_id IN (
              SELECT id
              FROM clients
              WHERE revendeur_id = ?
            )
        `).run(
          nom.trim(),
          identifiant.trim(),
          statut,
          appareil.id,
          req.utilisateur.id
        );

        enregistrerHistorique(
          appareil.client_id,
          "modification_appareil_revendeur",
          `${nom.trim()} | Statut : ${statut}`
        );
      });

      modifier();

      res.json({
        message: "Appareil modifié avec succès.",
        appareil: recupererAppareil(
          appareil.id,
          req.utilisateur.id
        )
      });

    } catch (erreur) {
      console.error("Modification appareil :", erreur);

      res.status(500).json({
        erreur: "Impossible de modifier l'appareil."
      });
    }
  });

  // ==========================================
  // DELETE /api/revendeur/appareils/:id
  // ==========================================

  router.delete("/:id", (req, res) => {
    try {
      const appareil = recupererAppareil(
        req.params.id,
        req.utilisateur.id
      );

      if (!appareil) {
        return res.status(404).json({
          erreur: "Appareil introuvable."
        });
      }

      const supprimer = db.transaction(() => {
        db.prepare(`
          DELETE FROM appareils
          WHERE id = ?
            AND client_id IN (
              SELECT id
              FROM clients
              WHERE revendeur_id = ?
            )
        `).run(
          appareil.id,
          req.utilisateur.id
        );

        enregistrerHistorique(
          appareil.client_id,
          "suppression_appareil_revendeur",
          `Suppression de l'appareil ${appareil.nom}`
        );
      });

      supprimer();

      res.json({
        message: "Appareil supprimé avec succès."
      });

    } catch (erreur) {
      console.error("Suppression appareil :", erreur);

      res.status(500).json({
        erreur: "Impossible de supprimer l'appareil."
      });
    }
  });

  return router;
}

module.exports = creerAppareilsRevendeur;