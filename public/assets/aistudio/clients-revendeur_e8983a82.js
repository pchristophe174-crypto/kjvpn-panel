const express = require("express");
const crypto = require("crypto");

function creerRoutesClientsRevendeur(db, authentification) {
  const router = express.Router();

  // Authentification obligatoire.
  router.use(authentification.exigerConnexion);

  // Accès réservé aux revendeurs.
  router.use((req, res, next) => {
    if (req.utilisateur.role !== "revendeur") {
      return res.status(403).json({
        erreur: "Accès réservé aux revendeurs."
      });
    }

    next();
  });

  function nettoyerNom(valeur) {
    return String(valeur || "").trim();
  }

  function nettoyerTelephone(valeur) {
    return String(valeur || "").trim();
  }

  function recupererClient(id, revendeurId) {
    return db.prepare(`
      SELECT
        id,
        nom,
        telephone,
        statut,
        date_creation
      FROM clients
      WHERE id = ?
        AND revendeur_id = ?
    `).get(id, revendeurId);
  }

  // =====================================
  // LISTE DES CLIENTS
  // =====================================

  router.get("/", (req, res) => {
    try {
      const clients = db.prepare(`
        SELECT
          id,
          nom,
          telephone,
          statut,
          date_creation
        FROM clients
        WHERE revendeur_id = ?
        ORDER BY date_creation DESC, rowid DESC
      `).all(req.utilisateur.id);

      res.json(clients);
    } catch (erreur) {
      console.error(erreur);

      res.status(500).json({
        erreur: "Impossible de charger les clients."
      });
    }
  });

  // =====================================
  // CREATION CLIENT
  // =====================================

  router.post("/", (req, res) => {
    try {
      const nom = nettoyerNom(req.body?.nom);
      const telephone = nettoyerTelephone(
        req.body?.telephone
      );

      if (nom.length < 2 || nom.length > 100) {
        return res.status(400).json({
          erreur: "Nom : entre 2 et 100 caractères."
        });
      }

      if (telephone.length > 30) {
        return res.status(400).json({
          erreur: "Numéro de téléphone trop long."
        });
      }

      const id = crypto.randomUUID();

      db.prepare(`
        INSERT INTO clients (
          id,
          nom,
          telephone,
          statut,
          revendeur_id
        )
        VALUES (?, ?, ?, 'actif', ?)
      `).run(
        id,
        nom,
        telephone,
        req.utilisateur.id
      );

      res.status(201).json(
        recupererClient(id, req.utilisateur.id)
      );
    } catch (erreur) {
      console.error(erreur);

      res.status(500).json({
        erreur: "Impossible de créer le client."
      });
    }
  });

  // =====================================
  // DETAILS CLIENT
  // =====================================

  router.get("/:id", (req, res) => {
    try {
      const client = recupererClient(
        req.params.id,
        req.utilisateur.id
      );

      if (!client) {
        return res.status(404).json({
          erreur: "Client introuvable."
        });
      }

      res.json(client);
    } catch (erreur) {
      console.error(erreur);

      res.status(500).json({
        erreur: "Impossible de charger le client."
      });
    }
  });

  // =====================================
  // MODIFICATION CLIENT
  // =====================================

  router.put("/:id", (req, res) => {
    try {
      const client = recupererClient(
        req.params.id,
        req.utilisateur.id
      );

      if (!client) {
        return res.status(404).json({
          erreur: "Client introuvable."
        });
      }

      const nom = nettoyerNom(req.body?.nom ?? client.nom);

      const telephone = nettoyerTelephone(
        req.body?.telephone ?? client.telephone
      );

      const statut = req.body?.statut ?? client.statut;

      if (nom.length < 2 || nom.length > 100) {
        return res.status(400).json({
          erreur: "Nom invalide."
        });
      }

      if (telephone.length > 30) {
        return res.status(400).json({
          erreur: "Téléphone invalide."
        });
      }

      if (!["actif", "suspendu"].includes(statut)) {
        return res.status(400).json({
          erreur: "Statut invalide."
        });
      }

      db.prepare(`
        UPDATE clients
        SET nom = ?,
            telephone = ?,
            statut = ?
        WHERE id = ?
          AND revendeur_id = ?
      `).run(
        nom,
        telephone,
        statut,
        req.params.id,
        req.utilisateur.id
      );

      res.json(
        recupererClient(req.params.id, req.utilisateur.id)
      );
    } catch (erreur) {
      console.error(erreur);

      res.status(500).json({
        erreur: "Impossible de modifier le client."
      });
    }
  });

  // =====================================
  // SUPPRESSION CLIENT
  // =====================================

  router.delete("/:id", (req, res) => {
    try {
      const transaction = db.transaction(() => {
        const client = recupererClient(
          req.params.id,
          req.utilisateur.id
        );

        if (!client) {
          return {
            statut: 404,
            erreur: "Client introuvable."
          };
        }

        const abonnements = db.prepare(`
          SELECT COUNT(*) AS total
          FROM abonnements
          WHERE client_id = ?
        `).get(req.params.id).total;

        const appareils = db.prepare(`
          SELECT COUNT(*) AS total
          FROM appareils
          WHERE client_id = ?
        `).get(req.params.id).total;

        if (abonnements > 0 || appareils > 0) {
          return {
            statut: 409,
            erreur:
              "Suppression impossible : ce client possède des abonnements ou des appareils."
          };
        }

        const resultat = db.prepare(`
          DELETE FROM clients
          WHERE id = ?
            AND revendeur_id = ?
        `).run(
          req.params.id,
          req.utilisateur.id
        );

        if (resultat.changes !== 1) {
          return {
            statut: 404,
            erreur: "Client introuvable."
          };
        }

        return {
          succes: true,
          message: "Client supprimé."
        };
      });

      const resultat = transaction();

      if (resultat.erreur) {
        return res.status(resultat.statut).json({
          erreur: resultat.erreur
        });
      }

      res.json(resultat);
    } catch (erreur) {
      console.error(erreur);

      res.status(500).json({
        erreur: "Impossible de supprimer le client."
      });
    }
  });

  return router;
}

module.exports = creerRoutesClientsRevendeur;