const express = require("express");

function creerStatsRevendeur(db, authentification) {
  const router = express.Router();

  // Connexion obligatoire.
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

  // =====================================
  // GET /api/revendeur/stats
  // =====================================

  router.get("/", (req, res) => {
    try {
      const revendeurId = req.utilisateur.id;
      const maintenant = new Date().toISOString();

      // Stock disponible.
      const stock = db.prepare(`
        SELECT COALESCE(stock_go, 0) AS total
        FROM stocks_revendeurs
        WHERE utilisateur_id = ?
      `).get(revendeurId);

      // Nombre de clients.
      const clients = db.prepare(`
        SELECT COUNT(*) AS total
        FROM clients
        WHERE revendeur_id = ?
      `).get(revendeurId);

      // Clients actifs.
      const clientsActifs = db.prepare(`
        SELECT COUNT(*) AS total
        FROM clients
        WHERE revendeur_id = ?
          AND LOWER(statut) = 'actif'
      `).get(revendeurId);

      // Total des distributions.
      const distributions = db.prepare(`
        SELECT
          COUNT(*) AS operations,
          COALESCE(SUM(quantite_go), 0) AS total_go
        FROM distributions_revendeurs
        WHERE revendeur_id = ?
      `).get(revendeurId);

      // Total des recharges reçues du Super Admin.
      const recharges = db.prepare(`
        SELECT
          COALESCE(SUM(
            CASE
              WHEN type IN ('recharge', 'attribution_initiale')
              THEN quantite_go
              ELSE 0
            END
          ), 0) AS go_ajoutes,

          COALESCE(SUM(
            CASE
              WHEN type = 'retrait'
              THEN quantite_go
              ELSE 0
            END
          ), 0) AS go_retires

        FROM mouvements_stocks
        WHERE revendeur_id = ?
      `).get(revendeurId);

      // Abonnements actifs.
      const abonnementsActifs = db.prepare(`
        SELECT COUNT(*) AS total
        FROM abonnements a
        INNER JOIN clients c
          ON c.id = a.client_id
        WHERE c.revendeur_id = ?
          AND LOWER(a.statut) = 'actif'
          AND a.expiration > ?
          AND a.quota_restant > 0
      `).get(revendeurId, maintenant);

      // Abonnements expirés.
      const abonnementsExpires = db.prepare(`
        SELECT COUNT(*) AS total
        FROM abonnements a
        INNER JOIN clients c
          ON c.id = a.client_id
        WHERE c.revendeur_id = ?
          AND a.expiration <= ?
      `).get(revendeurId, maintenant);

      // Clients ayant peu de Go.
      const alertesQuota = db.prepare(`
        SELECT
          c.id,
          c.nom,
          a.quota_restant,
          a.expiration
        FROM abonnements a
        INNER JOIN clients c
          ON c.id = a.client_id
        WHERE c.revendeur_id = ?
          AND LOWER(a.statut) = 'actif'
          AND a.expiration > ?
          AND a.quota_restant <= 1
        ORDER BY a.quota_restant ASC
        LIMIT 10
      `).all(revendeurId, maintenant);

      // Distributions des 7 derniers jours.
      const graphique = db.prepare(`
        SELECT
          DATE(date_creation) AS jour,
          COUNT(*) AS operations,
          COALESCE(SUM(quantite_go), 0) AS go
        FROM distributions_revendeurs
        WHERE revendeur_id = ?
          AND DATE(date_creation) >= DATE('now', '-6 days')
        GROUP BY DATE(date_creation)
        ORDER BY jour ASC
      `).all(revendeurId);

      const goAjoutes = Number(recharges.go_ajoutes || 0);
      const goRetires = Number(recharges.go_retires || 0);
      const goDistribues = Number(distributions.total_go || 0);
      const stockDisponible = Number(stock?.total || 0);

      res.json({
        stock_disponible: stockDisponible,

        quota_total_attribue: goAjoutes - goRetires,

        go_distribues: goDistribues,

        clients_total: clients.total,
        clients_actifs: clientsActifs.total,

        abonnements_actifs: abonnementsActifs.total,
        abonnements_expires: abonnementsExpires.total,

        operations_total: distributions.operations,

        alertes_quota: alertesQuota,

        graphique_7_jours: graphique
      });

    } catch (erreur) {
      console.error("Erreur stats revendeur :", erreur);

      res.status(500).json({
        erreur: "Impossible de charger les statistiques."
      });
    }
  });

  return router;
}

module.exports = creerStatsRevendeur;