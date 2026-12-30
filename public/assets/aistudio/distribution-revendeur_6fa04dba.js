const express = require("express");
const crypto = require("crypto");
const creerAbonnementsServices = require("./abonnements-services");

function creerDistributionRevendeur(db, authentification) {
  const router = express.Router();
  const abonnementsServices = creerAbonnementsServices(db);
  const ErreurServices = creerAbonnementsServices.ErreurServices;

  // =====================================
  // AUTHENTIFICATION
  // =====================================

  router.use(authentification.exigerConnexion);

  router.use((req, res, next) => {
    if (req.utilisateur.role !== "revendeur") {
      return res.status(403).json({
        erreur: "Accès réservé aux revendeurs."
      });
    }

    next();
  });

  // =====================================
  // HISTORIQUE DES DISTRIBUTIONS
  // =====================================

  db.exec(`
    CREATE TABLE IF NOT EXISTS distributions_revendeurs (
      id TEXT PRIMARY KEY,
      revendeur_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      abonnement_id TEXT NOT NULL,
      quantite_go REAL NOT NULL,
      duree_jours INTEGER NOT NULL,
      type TEXT NOT NULL,
      stock_avant REAL NOT NULL,
      stock_apres REAL NOT NULL,
      quota_avant REAL NOT NULL,
      quota_apres REAL NOT NULL,
      expiration_avant TEXT,
      expiration_apres TEXT NOT NULL,
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (revendeur_id)
        REFERENCES utilisateurs(id),

      FOREIGN KEY (client_id)
        REFERENCES clients(id),

      FOREIGN KEY (abonnement_id)
        REFERENCES abonnements(id)
    );

    CREATE INDEX IF NOT EXISTS
    idx_distributions_revendeur
    ON distributions_revendeurs(revendeur_id);
  `);

  // =====================================
  // VALIDATION DES GO
  // =====================================

  function convertirGo(valeur) {
    if (
      valeur === null ||
      valeur === undefined ||
      valeur === "" ||
      typeof valeur === "boolean"
    ) {
      return null;
    }

    const nombre = Number(valeur);

    if (
      !Number.isFinite(nombre) ||
      nombre <= 0 ||
      nombre > 1000000
    ) {
      return null;
    }

    const milliemes = Math.round(nombre * 1000);

    if (
      Math.abs(nombre * 1000 - milliemes) > 0.000001
    ) {
      return null;
    }

    return milliemes;
  }

  function convertirStockEnMilliemes(valeur) {
    const nombre = Number(valeur);

    if (!Number.isFinite(nombre) || nombre < 0) {
      throw new Error("Stock de Go invalide.");
    }

    return Math.round(nombre * 1000);
  }

  function convertirDuree(valeur) {
    const jours = Number(valeur);

    if (
      !Number.isInteger(jours) ||
      jours < 1 ||
      jours > 3650
    ) {
      return null;
    }

    return jours;
  }

  // =====================================
  // DISTRIBUTION ATOMIQUE
  // =====================================

  const effectuerDistribution = db.transaction((donnees) => {
    const {
      revendeurId,
      clientId,
      quantiteMilliemes,
      dureeJours,
      serviceIds
    } = donnees;

    // Vérification du compte revendeur.

    const revendeur = db.prepare(`
      SELECT id, statut
      FROM utilisateurs
      WHERE id = ?
        AND role = 'revendeur'
    `).get(revendeurId);

    if (!revendeur || revendeur.statut !== "actif") {
      return {
        statut: 403,
        erreur: "Compte revendeur non autorisé."
      };
    }

    // Vérification du propriétaire du client.

    const client = db.prepare(`
      SELECT id, nom, statut
      FROM clients
      WHERE id = ?
        AND revendeur_id = ?
    `).get(clientId, revendeurId);

    if (!client) {
      return {
        statut: 404,
        erreur: "Client introuvable."
      };
    }

    if (String(client.statut).toLowerCase() !== "actif") {
      return {
        statut: 403,
        erreur: "Impossible de distribuer des Go à un client suspendu."
      };
    }

    // Récupération du stock revendeur.

    const stock = db.prepare(`
      SELECT stock_go
      FROM stocks_revendeurs
      WHERE utilisateur_id = ?
    `).get(revendeurId);

    if (!stock) {
      return {
        statut: 409,
        erreur: "Stock revendeur introuvable."
      };
    }

    const stockAvantMilliemes =
      convertirStockEnMilliemes(stock.stock_go);

    if (stockAvantMilliemes < quantiteMilliemes) {
      return {
        statut: 400,
        erreur: "Stock de Go insuffisant."
      };
    }

    const stockApresMilliemes =
      stockAvantMilliemes - quantiteMilliemes;

    const quantiteGo = quantiteMilliemes / 1000;
    const stockAvant = stockAvantMilliemes / 1000;
    const stockApres = stockApresMilliemes / 1000;

    // Recherche de l'abonnement existant.

    const abonnement = db.prepare(`
      SELECT *
      FROM abonnements
      WHERE client_id = ?
    `).get(clientId);

    const maintenant = new Date();

    let abonnementId;
    let type;

    let quotaAvant = 0;
    let quotaApres = quantiteGo;

    let expirationAvant = null;
    let expirationApres;

    const dureeMillisecondes =
      dureeJours * 24 * 60 * 60 * 1000;

    if (abonnement) {
      // =====================================
      // RECHARGE EXISTANTE
      // =====================================

      abonnementId = abonnement.id;
      type = "recharge";

      quotaAvant = Number(abonnement.quota_restant || 0);

      if (
        !Number.isFinite(quotaAvant) ||
        quotaAvant < 0
      ) {
        throw new Error("Quota existant invalide.");
      }

      const quotaAvantMilliemes =
        Math.round(quotaAvant * 1000);

      const quotaApresMilliemes =
        quotaAvantMilliemes + quantiteMilliemes;

      if (quotaApresMilliemes > 1000000000000) {
        return {
          statut: 400,
          erreur: "Quota client supérieur à la limite autorisée."
        };
      }

      quotaApres = quotaApresMilliemes / 1000;

      expirationAvant = abonnement.expiration;

      const ancienneExpiration =
        expirationAvant
          ? new Date(expirationAvant)
          : null;

      const expirationValide =
        ancienneExpiration &&
        !Number.isNaN(ancienneExpiration.getTime()) &&
        ancienneExpiration > maintenant;

      const dateBase = expirationValide
        ? ancienneExpiration
        : maintenant;

      expirationApres = new Date(
        dateBase.getTime() + dureeMillisecondes
      ).toISOString();

      db.prepare(`
        UPDATE abonnements
        SET quota_restant = ?,
            expiration = ?,
            statut = 'actif'
        WHERE id = ?
          AND client_id = ?
      `).run(
        quotaApres,
        expirationApres,
        abonnementId,
        clientId
      );

    } else {
      // =====================================
      // NOUVEL ABONNEMENT
      // =====================================

      abonnementId = crypto.randomUUID();
      type = "attribution";

      expirationApres = new Date(
        maintenant.getTime() + dureeMillisecondes
      ).toISOString();

      db.prepare(`
        INSERT INTO abonnements (
          id,
          client_id,
          forfait_id,
          quota_restant,
          expiration,
          statut
        )
        VALUES (?, ?, NULL, ?, ?, 'actif')
      `).run(
        abonnementId,
        clientId,
        quotaApres,
        expirationApres
      );
    }

    // =====================================
    // SERVICES VPN DU CLIENT
    // (une erreur ici annule toute la distribution)
    // =====================================

    abonnementsServices.appliquerChoix(
      abonnementId,
      revendeurId,
      serviceIds
    );

    // =====================================
    // DÉDUCTION DU STOCK
    // =====================================

    const modificationStock = db.prepare(`
      UPDATE stocks_revendeurs
      SET stock_go = ?
      WHERE utilisateur_id = ?
    `).run(stockApres, revendeurId);

    if (modificationStock.changes !== 1) {
      throw new Error("Impossible de débiter le stock.");
    }

    // =====================================
    // HISTORIQUE DES MOUVEMENTS
    // =====================================

    db.prepare(`
      INSERT INTO mouvements_stocks (
        id,
        revendeur_id,
        type,
        quantite_go,
        stock_avant,
        stock_apres,
        description
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      revendeurId,
      "distribution",
      quantiteGo,
      stockAvant,
      stockApres,
      `${type} de ${quantiteGo} Go au client ${client.nom}`
    );

    // =====================================
    // HISTORIQUE DÉTAILLÉ
    // =====================================

    const distributionId = crypto.randomUUID();

    db.prepare(`
      INSERT INTO distributions_revendeurs (
        id,
        revendeur_id,
        client_id,
        abonnement_id,
        quantite_go,
        duree_jours,
        type,
        stock_avant,
        stock_apres,
        quota_avant,
        quota_apres,
        expiration_avant,
        expiration_apres
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      distributionId,
      revendeurId,
      clientId,
      abonnementId,
      quantiteGo,
      dureeJours,
      type,
      stockAvant,
      stockApres,
      quotaAvant,
      quotaApres,
      expirationAvant,
      expirationApres
    );

    return {
      succes: true,
      distribution_id: distributionId,
      type,
      client: {
        id: client.id,
        nom: client.nom
      },
      quantite_go: quantiteGo,
      duree_jours: dureeJours,
      stock_avant: stockAvant,
      stock_apres: stockApres,
      services: abonnementsServices
        .listerPourAbonnement(abonnementId)
        .map((x) => ({ id: x.id, nom: x.nom })),
      abonnement: {
        id: abonnementId,
        quota_restant: quotaApres,
        expiration: expirationApres,
        statut: "actif"
      }
    };
  });

  // =====================================
  // POST /api/revendeur/distribution
  // =====================================

  router.post("/", (req, res) => {
    try {
      const clientId = req.body?.client_id;

      const quantiteMilliemes = convertirGo(
        req.body?.quantite_go
      );

      const dureeJours = convertirDuree(
        req.body?.duree_jours
      );

      if (
        typeof clientId !== "string" ||
        !clientId.trim()
      ) {
        return res.status(400).json({
          erreur: "Sélectionne un client."
        });
      }

      if (quantiteMilliemes === null) {
        return res.status(400).json({
          erreur:
            "Quantité invalide. Utilise une valeur positive avec 3 décimales maximum."
        });
      }

      if (dureeJours === null) {
        return res.status(400).json({
          erreur: "Durée invalide : entre 1 et 3650 jours."
        });
      }

      const serviceIds = abonnementsServices.normaliserListe(
        req.body?.service_ids
      );

      const resultat = effectuerDistribution({
        revendeurId: req.utilisateur.id,
        clientId: clientId.trim(),
        quantiteMilliemes,
        dureeJours,
        serviceIds
      });

      if (resultat.erreur) {
        return res.status(resultat.statut).json({
          erreur: resultat.erreur
        });
      }

      res.status(201).json(resultat);

    } catch (erreur) {
      if (erreur instanceof ErreurServices) {
        return res.status(erreur.statut).json({
          erreur: erreur.message
        });
      }

      console.error("Erreur distribution :", erreur);

      res.status(500).json({
        erreur: "Impossible de distribuer les Go."
      });
    }
  });

  // =====================================
  // GET /api/revendeur/distribution/clients/:clientId/services
  // =====================================

  router.get("/clients/:clientId/services", (req, res) => {
    try {
      const client = db.prepare(`
        SELECT id
        FROM clients
        WHERE id = ?
          AND revendeur_id = ?
      `).get(req.params.clientId, req.utilisateur.id);

      if (!client) {
        return res.status(404).json({
          erreur: "Client introuvable."
        });
      }

      abonnementsServices.rattacherOrphelins();

      res.json({
        succes: true,
        services: abonnementsServices.listerPourClient(client.id)
      });

    } catch (erreur) {
      console.error("Erreur services du client :", erreur);

      res.status(500).json({
        erreur: "Impossible de charger les services du client."
      });
    }
  });

  // =====================================
  // GET /api/revendeur/distribution/historique
  // =====================================

  router.get("/historique", (req, res) => {
    try {
      const historique = db.prepare(`
        SELECT
          d.id,
          d.client_id,
          c.nom AS client_nom,
          d.quantite_go,
          d.duree_jours,
          d.type,
          d.stock_avant,
          d.stock_apres,
          d.quota_avant,
          d.quota_apres,
          d.expiration_avant,
          d.expiration_apres,
          d.date_creation
        FROM distributions_revendeurs d
        INNER JOIN clients c
          ON c.id = d.client_id
        WHERE d.revendeur_id = ?
        ORDER BY d.date_creation DESC, d.rowid DESC
        LIMIT 200
      `).all(req.utilisateur.id);

      res.json(historique);

    } catch (erreur) {
      console.error("Erreur historique :", erreur);

      res.status(500).json({
        erreur: "Impossible de charger l'historique."
      });
    }
  });

  // Exposé uniquement pour les tests automatiques.
  router.outils = { effectuerDistribution, abonnementsServices };

  return router;
}

module.exports = creerDistributionRevendeur;