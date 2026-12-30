// KJVPN V5.1.2 - Services des clients d'un revendeur (lecture seule)
const express = require("express");

function creerServicesClientsRevendeur(db, authentification) {
  const router = express.Router();

  router.use(authentification.exigerConnexion);

  function calculer(revendeurId) {
    const lignes = db
      .prepare(
        `
        SELECT
          s.abonnement_id AS abonnement_id,
          a.client_id AS client_id,
          sv.id AS service_id,
          sv.nom AS nom,
          sv.statut AS statut,
          sv.par_defaut AS par_defaut
        FROM abonnements_services s
        INNER JOIN abonnements a ON a.id = s.abonnement_id
        INNER JOIN clients c ON c.id = a.client_id
        INNER JOIN services_vpn sv ON sv.id = s.service_id
        WHERE c.revendeur_id = ?
        ORDER BY sv.par_defaut DESC, sv.nom COLLATE NOCASE ASC
      `
      )
      .all(revendeurId);

    const parAbonnement = {};
    const parClient = {};
    const clientsParService = {};

    for (const l of lignes) {
      const service = {
        id: l.service_id,
        nom: l.nom,
        statut: l.statut,
        par_defaut: Number(l.par_defaut) === 1 ? 1 : 0
      };

      if (!parAbonnement[l.abonnement_id]) parAbonnement[l.abonnement_id] = [];
      parAbonnement[l.abonnement_id].push(service);

      if (!parClient[l.client_id]) parClient[l.client_id] = [];
      parClient[l.client_id].push(service);

      const cle = String(l.service_id);
      if (!clientsParService[cle]) clientsParService[cle] = new Set();
      clientsParService[cle].add(String(l.client_id));
    }

    const nbClientsParService = {};
    for (const cle of Object.keys(clientsParService)) {
      nbClientsParService[cle] = clientsParService[cle].size;
    }

    return {
      par_abonnement: parAbonnement,
      par_client: parClient,
      nb_clients_par_service: nbClientsParService
    };
  }

  router.get("/", (req, res) => {
    try {
      res.json({ succes: true, ...calculer(req.utilisateur.id) });
    } catch (erreur) {
      console.error("Erreur services des clients :", erreur.message);
      res.status(500).json({
        succes: false,
        erreur: "Impossible de charger les services des clients."
      });
    }
  });

  router.outils = { calculer };

  return router;
}

module.exports = creerServicesClientsRevendeur;