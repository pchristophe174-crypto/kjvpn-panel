const express = require("express");
const crypto = require("node:crypto");

function creerRoutesForfaits(db) {
  const router = express.Router();

  // ==================================
  // LISTE DES FORFAITS
  // ==================================

  router.get("/", (req, res) => {
    try {
      const forfaits = db.prepare(`
        SELECT * FROM forfaits
        ORDER BY prix ASC
      `).all();

      res.json(forfaits);
    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de charger les forfaits"
      });
    }
  });

  // ==================================
  // CRÉER UN FORFAIT
  // ==================================

  router.post("/", (req, res) => {
    try {
      const { nom, volume, duree, prix } = req.body;

      const v = Number(volume);
      const d = Number(duree);
      const p = Number(prix);

      if (
        typeof nom !== "string" ||
        !nom.trim() ||
        !Number.isFinite(v) ||
        v <= 0 ||
        !Number.isInteger(d) ||
        d <= 0 ||
        !Number.isInteger(p) ||
        p < 0
      ) {
        return res.status(400).json({
          erreur: "Informations du forfait invalides"
        });
      }

      const id = crypto.randomUUID();

      db.prepare(`
        INSERT INTO forfaits (
          id,
          nom,
          volume,
          duree,
          prix
        )
        VALUES (?, ?, ?, ?, ?)
      `).run(
        id,
        nom.trim(),
        v,
        d,
        p
      );

      const forfait = db.prepare(
        "SELECT * FROM forfaits WHERE id = ?"
      ).get(id);

      res.status(201).json({
        message: "Forfait créé avec succès",
        forfait
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de créer le forfait"
      });
    }
  });

  // ==================================
  // MODIFIER UN FORFAIT
  // ==================================

  router.put("/:id", (req, res) => {
    try {
      const { id } = req.params;

      const forfait = db.prepare(
        "SELECT * FROM forfaits WHERE id = ?"
      ).get(id);

      if (!forfait) {
        return res.status(404).json({
          erreur: "Forfait introuvable"
        });
      }

      const nom = req.body.nom ?? forfait.nom;
      const volume = req.body.volume ?? forfait.volume;
      const duree = req.body.duree ?? forfait.duree;
      const prix = req.body.prix ?? forfait.prix;

      const v = Number(volume);
      const d = Number(duree);
      const p = Number(prix);

      if (
        typeof nom !== "string" ||
        !nom.trim() ||
        !Number.isFinite(v) ||
        v <= 0 ||
        !Number.isInteger(d) ||
        d <= 0 ||
        !Number.isInteger(p) ||
        p < 0
      ) {
        return res.status(400).json({
          erreur: "Informations invalides"
        });
      }

      db.prepare(`
        UPDATE forfaits
        SET nom = ?,
            volume = ?,
            duree = ?,
            prix = ?
        WHERE id = ?
      `).run(
        nom.trim(),
        v,
        d,
        p,
        id
      );

      res.json({
        message: "Forfait modifié avec succès",
        forfait: db.prepare(
          "SELECT * FROM forfaits WHERE id = ?"
        ).get(id)
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de modifier le forfait"
      });
    }
  });

  // ==================================
  // SUPPRIMER UN FORFAIT
  // ==================================

  router.delete("/:id", (req, res) => {
    try {
      const { id } = req.params;

      const forfait = db.prepare(
        "SELECT * FROM forfaits WHERE id = ?"
      ).get(id);

      if (!forfait) {
        return res.status(404).json({
          erreur: "Forfait introuvable"
        });
      }

      const abonnement = db.prepare(`
        SELECT id FROM abonnements
        WHERE forfait_id = ?
        LIMIT 1
      `).get(id);

      if (abonnement) {
        return res.status(409).json({
          erreur: "Ce forfait est utilisé par un abonnement. Modifiez d'abord l'abonnement."
        });
      }

      db.prepare(
        "DELETE FROM forfaits WHERE id = ?"
      ).run(id);

      res.json({
        message: "Forfait supprimé avec succès"
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de supprimer le forfait"
      });
    }
  });

  return router;
}

module.exports = creerRoutesForfaits;