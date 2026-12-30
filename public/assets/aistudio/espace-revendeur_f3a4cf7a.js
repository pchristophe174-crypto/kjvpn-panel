const express = require("express");

function creerEspaceRevendeur(db, authentification) {
  const router = express.Router();

  // Toutes les routes de ce module nécessitent une connexion.
  router.use(authentification.exigerConnexion);

  // Seuls les revendeurs peuvent accéder à cet espace.
  router.use((req, res, next) => {
    if (req.utilisateur.role !== "revendeur") {
      return res.status(403).json({
        erreur: "Accès réservé aux revendeurs."
      });
    }

    next();
  });

  // GET /api/revendeur/moi
  router.get("/moi", (req, res) => {
    try {
      // L'identifiant provient de la session validée,
      // jamais d'un paramètre envoyé par le navigateur.
      const revendeurId = req.utilisateur.id;

      const revendeur = db.prepare(`
        SELECT
          u.id,
          u.identifiant,
          u.statut,
          u.date_creation,
          COALESCE(s.stock_go, 0) AS stock_go
        FROM utilisateurs u
        LEFT JOIN stocks_revendeurs s
          ON s.utilisateur_id = u.id
        WHERE u.id = ?
          AND u.role = 'revendeur'
          AND u.statut = 'actif'
      `).get(revendeurId);

      if (!revendeur) {
        return res.status(403).json({
          erreur: "Compte revendeur indisponible."
        });
      }

      res.json(revendeur);
    } catch (erreur) {
      console.error("Erreur espace revendeur :", erreur);

      res.status(500).json({
        erreur: "Impossible de charger le profil revendeur."
      });
    }
  });

  return router;
}

module.exports = creerEspaceRevendeur;