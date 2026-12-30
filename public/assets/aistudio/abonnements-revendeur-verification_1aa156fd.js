const express = require("express");

function creerAbonnementsRevendeur(db, authentification) {
  const router = express.Router();

  // Authentification obligatoire.
  router.use(authentification.exigerConnexion);

  // Acces reserve aux revendeurs.
  router.use((req, res, next) => {
    if (req.utilisateur.role !== "revendeur") {
      return res.status(403).json({
        erreur: "Acces reserve aux revendeurs."
      });
    }

    next();
  });

  // ==========================================
  // GET /api/revendeur/abonnements
  // ==========================================

  router.get("/", (req, res) => {
    try {
      const revendeurId = req.utilisateur.id;
      const maintenant = Date.now();
      const limiteExpiration = 3 * 24 * 60 * 60 * 1000;

      const lignes = db.prepare(`
        SELECT
          a.id,
          a.client_id,
          c.nom AS client_nom,
          c.telephone AS client_telephone,
          c.statut AS client_statut,
          a.quota_restant,
          a.expiration,
          a.statut

        FROM abonnements a

        INNER JOIN clients c
          ON c.id = a.client_id

        WHERE c.revendeur_id = ?

        ORDER BY
          a.expiration ASC,
          c.nom COLLATE NOCASE ASC
      `).all(revendeurId);

      const abonnements = lignes.map((a) => {
        const quota = Number(a.quota_restant) || 0;

        const expirationMs = a.expiration
          ? Date.parse(a.expiration)
          : NaN;

        const expirationValide =
          Number.isFinite(expirationMs);

        const joursRestants = expirationValide
          ? Math.max(
              0,
              Math.ceil(
                (expirationMs - maintenant) /
                (24 * 60 * 60 * 1000)
              )
            )
          : null;

        const abonnementSuspendu =
          String(a.statut || "").toLowerCase() ===
          "suspendu";

        const clientSuspendu =
          String(a.client_statut || "").toLowerCase() ===
          "suspendu";

        let statut = "actif";

        if (abonnementSuspendu || clientSuspendu) {
          statut = "suspendu";
        } else if (
          expirationValide &&
          expirationMs <= maintenant
        ) {
          statut = "expire";
        } else if (quota <= 0) {
          statut = "epuise";
        } else if (!expirationValide) {
          statut = "indetermine";
        } else if (
          String(a.statut || "").toLowerCase() !== "actif"
        ) {
          statut = "indetermine";
        }

        const alerteQuota =
          statut === "actif" &&
          quota <= 1;

        const alerteExpiration =
          statut === "actif" &&
          expirationValide &&
          expirationMs > maintenant &&
          expirationMs - maintenant <= limiteExpiration;

        return {
          id: a.id,
          client_id: a.client_id,
          client_nom: a.client_nom,
          client_telephone: a.client_telephone,
          client_statut: a.client_statut,

          quota_restant: quota,
          expiration: a.expiration,

          statut,
          statut_enregistre: a.statut,

          jours_restants: joursRestants,

          alerte_quota: alerteQuota,
          alerte_expiration: alerteExpiration
        };
      });

      const statistiques = {
        total: abonnements.length,

        actifs: abonnements.filter(
          (a) => a.statut === "actif"
        ).length,

        expires: abonnements.filter(
          (a) => a.statut === "expire"
        ).length,

        epuises: abonnements.filter(
          (a) => a.statut === "epuise"
        ).length,

        suspendus: abonnements.filter(
          (a) => a.statut === "suspendu"
        ).length,

        indetermines: abonnements.filter(
          (a) => a.statut === "indetermine"
        ).length,

        alertes_quota: abonnements.filter(
          (a) => a.alerte_quota
        ).length,

        alertes_expiration: abonnements.filter(
          (a) => a.alerte_expiration
        ).length
      };

      res.json({
        succes: true,
        statistiques,
        abonnements
      });

    } catch (erreur) {
      console.error(
        "Erreur abonnements revendeur:",
        erreur
      );

      res.status(500).json({
        erreur: "Impossible de charger les abonnements."
      });
    }
  });

  return router;
}

module.exports = creerAbonnementsRevendeur;