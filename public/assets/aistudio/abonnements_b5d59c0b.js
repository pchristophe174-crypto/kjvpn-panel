const express = require("express");
const crypto = require("node:crypto");

function creerRoutesAbonnements(db) {
  const router = express.Router();
  const JOUR = 86400000;

  function arrondirGo(nombre) {
    return Math.round(nombre * 1000) / 1000;
  }

  function enregistrerHistorique(clientId, operation, description) {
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

  function obtenirAbonnement(id) {
    return db.prepare(`
      SELECT
        a.*,
        c.nom AS client_nom,
        f.nom AS forfait_nom
      FROM abonnements a
      JOIN clients c ON c.id = a.client_id
      LEFT JOIN forfaits f ON f.id = a.forfait_id
      WHERE a.id = ?
    `).get(id);
  }

  // =====================================
  // PROTECTION CONTRE LES DOUBLONS
  // =====================================

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS
    idx_abonnement_client_unique
    ON abonnements(client_id);
  `);

  // =====================================
  // LISTE ABONNEMENTS
  // =====================================

  router.get("/", (req, res) => {
    try {
      res.json(
        db.prepare(`
          SELECT
            a.*,
            c.nom AS client_nom,
            f.nom AS forfait_nom
          FROM abonnements a
          JOIN clients c ON c.id = a.client_id
          LEFT JOIN forfaits f ON f.id = a.forfait_id
          ORDER BY a.expiration DESC
        `).all()
      );
    } catch (error) {
      console.error(error);
      res.status(500).json({
        erreur: "Impossible de charger les abonnements"
      });
    }
  });

  // =====================================
  // ATTRIBUTION / RECHARGE
  // =====================================

  router.post("/attribuer", (req, res) => {
    try {
      const { client_id, forfait_id } = req.body;

      if (
        typeof client_id !== "string" ||
        typeof forfait_id !== "string"
      ) {
        return res.status(400).json({
          erreur: "Client et forfait obligatoires"
        });
      }

      const client = db.prepare(
        "SELECT * FROM clients WHERE id = ?"
      ).get(client_id);

      const forfait = db.prepare(
        "SELECT * FROM forfaits WHERE id = ?"
      ).get(forfait_id);

      if (!client || !forfait) {
        return res.status(404).json({
          erreur: "Client ou forfait introuvable"
        });
      }

      if (client.statut !== "actif") {
        return res.status(400).json({
          erreur: "Ce client est suspendu"
        });
      }

      const resultat = db.transaction(() => {
        const maintenant = Date.now();

        const actuel = db.prepare(`
          SELECT * FROM abonnements
          WHERE client_id = ?
        `).get(client_id);

        const ancienneExpiration = actuel
          ? new Date(actuel.expiration).getTime()
          : 0;

        const encoreValide =
          actuel &&
          Number.isFinite(ancienneExpiration) &&
          ancienneExpiration > maintenant;

        const ancienQuota = encoreValide
          ? Math.max(0, Number(actuel.quota_restant) || 0)
          : 0;

        const nouveauQuota = arrondirGo(
          ancienQuota + Number(forfait.volume)
        );

        const baseExpiration = encoreValide
          ? ancienneExpiration
          : maintenant;

        const nouvelleExpiration = new Date(
          baseExpiration + Number(forfait.duree) * JOUR
        ).toISOString();

        let id;

        if (actuel) {
          id = actuel.id;

          db.prepare(`
            UPDATE abonnements
            SET forfait_id = ?,
                quota_restant = ?,
                expiration = ?,
                statut = ?
            WHERE id = ?
          `).run(
            forfait.id,
            nouveauQuota,
            nouvelleExpiration,
            actuel.statut === "suspendu" ? "suspendu" : "actif",
            id
          );
        } else {
          id = crypto.randomUUID();

          db.prepare(`
            INSERT INTO abonnements (
              id,
              client_id,
              forfait_id,
              quota_restant,
              expiration,
              statut
            )
            VALUES (?, ?, ?, ?, ?, 'actif')
          `).run(
            id,
            client_id,
            forfait.id,
            nouveauQuota,
            nouvelleExpiration
          );
        }

        enregistrerHistorique(
          client_id,
          "attribution_forfait",
          `${forfait.nom} | +${forfait.volume} Go | ` +
          `+${forfait.duree} jours | ${forfait.prix} FCFA`
        );

        return obtenirAbonnement(id);
      })();

      res.json({
        message: "Forfait attribué avec succès",
        abonnement: resultat
      });

    } catch (error) {
      console.error(error);
      res.status(500).json({
        erreur: "Impossible d'attribuer le forfait"
      });
    }
  });

  // =====================================
  // MODIFICATION COMPLÈTE
  // =====================================

  router.put("/:id", (req, res) => {
    try {
      const actuel = db.prepare(
        "SELECT * FROM abonnements WHERE id = ?"
      ).get(req.params.id);

      if (!actuel) {
        return res.status(404).json({
          erreur: "Abonnement introuvable"
        });
      }

      const {
        ajouter_go = 0,
        ajouter_jours = 0,
        quota_restant,
        expiration,
        statut,
        forfait_id
      } = req.body;

      const go = Number(ajouter_go);
      const jours = Number(ajouter_jours);

      if (
        !Number.isFinite(go) ||
        go < 0 ||
        !Number.isInteger(jours) ||
        jours < 0
      ) {
        return res.status(400).json({
          erreur: "Go ou jours invalides"
        });
      }

      let nouveauQuota = quota_restant !== undefined
        ? Number(quota_restant)
        : Number(actuel.quota_restant);

      nouveauQuota = arrondirGo(nouveauQuota + go);

      if (
        !Number.isFinite(nouveauQuota) ||
        nouveauQuota < 0
      ) {
        return res.status(400).json({
          erreur: "Quota invalide"
        });
      }

      let nouvelleExpiration =
        expiration !== undefined
          ? new Date(expiration)
          : new Date(actuel.expiration);

      if (Number.isNaN(nouvelleExpiration.getTime())) {
        return res.status(400).json({
          erreur: "Date invalide"
        });
      }

      if (jours > 0) {
        const base = Math.max(
          Date.now(),
          nouvelleExpiration.getTime()
        );

        nouvelleExpiration = new Date(
          base + jours * JOUR
        );
      }

      const nouveauStatut = statut ?? actuel.statut;

      if (!["actif", "suspendu"].includes(nouveauStatut)) {
        return res.status(400).json({
          erreur: "Statut invalide"
        });
      }

      const nouveauForfait =
        forfait_id === undefined
          ? actuel.forfait_id
          : forfait_id;

      if (nouveauForfait !== null) {
        const forfait = db.prepare(
          "SELECT id FROM forfaits WHERE id = ?"
        ).get(nouveauForfait);

        if (!forfait) {
          return res.status(404).json({
            erreur: "Forfait introuvable"
          });
        }
      }

      const resultat = db.transaction(() => {
        db.prepare(`
          UPDATE abonnements
          SET forfait_id = ?,
              quota_restant = ?,
              expiration = ?,
              statut = ?
          WHERE id = ?
        `).run(
          nouveauForfait,
          nouveauQuota,
          nouvelleExpiration.toISOString(),
          nouveauStatut,
          req.params.id
        );

        enregistrerHistorique(
          actuel.client_id,
          "modification_abonnement",
          `Quota : ${nouveauQuota} Go | ` +
          `+${jours} jours | Statut : ${nouveauStatut}`
        );

        return obtenirAbonnement(req.params.id);
      })();

      res.json({
        message: "Abonnement modifié",
        abonnement: resultat
      });

    } catch (error) {
      console.error(error);
      res.status(500).json({
        erreur: "Impossible de modifier l'abonnement"
      });
    }
  });

  // =====================================
  // SUPPRESSION
  // =====================================

  router.delete("/:id", (req, res) => {
    try {
      const abonnement = obtenirAbonnement(req.params.id);

      if (!abonnement) {
        return res.status(404).json({
          erreur: "Abonnement introuvable"
        });
      }

      db.transaction(() => {
        db.prepare(
          "DELETE FROM abonnements WHERE id = ?"
        ).run(req.params.id);

        enregistrerHistorique(
          abonnement.client_id,
          "suppression_abonnement",
          `Abonnement supprimé pour ${abonnement.client_nom}`
        );
      })();

      res.json({
        message: "Abonnement supprimé. Client conservé."
      });

    } catch (error) {
      console.error(error);
      res.status(500).json({
        erreur: "Impossible de supprimer l'abonnement"
      });
    }
  });

  return router;
}

module.exports = creerRoutesAbonnements;