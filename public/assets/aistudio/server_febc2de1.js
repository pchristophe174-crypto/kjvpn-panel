const express = require("express");
const cors = require("cors");
const session = require("express-session");
const Database = require("better-sqlite3");
const crypto = require("node:crypto");
const path = require("node:path");

const creerRoutesForfaits = require("./forfaits");
const creerRoutesAbonnements = require("./abonnements");
const creerRoutesAppareils = require("./appareils");
const creerRoutesServeurs = require("./serveurs");
const creerRoutesVouchers = require("./vouchers");
const creerAuthentification = require("./auth");
const creerEspaceRevendeur = require("./espace-revendeur");
const creerStatsRevendeur = require("./stats-revendeur");
const creerDistributionRevendeur = require("./distribution-revendeur");
const creerRoutesClientsRevendeur = require("./clients-revendeur");
const creerRoutesRevendeurs = require("./revendeurs");

const app = express();
const PORT = 3001;

// =====================================
// CONFIGURATION
// =====================================

app.use(cors({
  origin: "http://localhost:5173",
  credentials: true
}));

app.use(express.json());

app.use(session({
  name: "kjvpn.sid",
  secret: crypto.randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000
  }
}));

const db = new Database(
  path.join(__dirname, "kjvpn.db")
);

db.pragma("foreign_keys = ON");

// =====================================
// TABLES SQLITE
// =====================================

db.exec(`
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    telephone TEXT,
    statut TEXT DEFAULT 'actif',
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS forfaits (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    volume REAL NOT NULL,
    duree INTEGER NOT NULL,
    prix INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS abonnements (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    forfait_id TEXT,
    quota_restant REAL DEFAULT 0,
    expiration TEXT,
    statut TEXT DEFAULT 'actif',
    FOREIGN KEY (client_id) REFERENCES clients(id),
    FOREIGN KEY (forfait_id) REFERENCES forfaits(id)
  );

  CREATE TABLE IF NOT EXISTS historique (
    id TEXT PRIMARY KEY,
    client_id TEXT,
    operation TEXT NOT NULL,
    description TEXT,
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// =====================================
// HISTORIQUE
// =====================================

function ajouterHistorique(clientId, operation, description) {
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
// AUTHENTIFICATION V4.8
// =====================================

const authentification = creerAuthentification(db);

app.use(
  "/api/auth",
  authentification.router
);

// =====================================
// ACCUEIL
// =====================================

app.get("/", (req, res) => {
  res.json({
    application: "KJVPN",
    version: "4.8",
    statut: "Backend opérationnel",
    database: "SQLite",
    authentification: "Sessions activées"
  });
});

// =====================================
// =====================================
// =====================================
// KJVPN_ESPACE_REVENDEUR_V502
// =====================================

// Routes personnelles des revendeurs.
// Placees avant la protection generale Super Admin.
// Le module applique ses propres controles de session et de role.

app.use(
  "/api/revendeur",
  creerEspaceRevendeur(db, authentification)
);

// =====================================
// KJVPN_CLIENTS_REVENDEUR_V503
// =====================================

// Gestion des clients propres au revendeur.
// Route placee avant la protection generale Super Admin.
// Le module verifie lui-meme la session et le role.

app.use(
  "/api/revendeur/clients",
  creerRoutesClientsRevendeur(db, authentification)
);

// =====================================
// KJVPN_DISTRIBUTION_V504
// =====================================

// Distribution de Go reservee aux revendeurs.
// Route placee avant la protection generale Super Admin.
// Le module applique ses propres controles d'acces.

app.use(
  "/api/revendeur/distribution",
  creerDistributionRevendeur(db, authentification)
);

// =====================================
// KJVPN_STATS_REVENDEUR_V505
// =====================================

// Statistiques personnelles du revendeur.
// Route placee avant la protection generale Super Admin.

app.use(
  "/api/revendeur/stats",
  creerStatsRevendeur(db, authentification)
);

// KJVPN_ABONNEMENTS_REVENDEUR_V506
const creerAbonnementsRevendeur = require("./abonnements-revendeur");

app.use(
  "/api/revendeur/abonnements",
  creerAbonnementsRevendeur(db, authentification)
);

// KJVPN_APPAREILS_REVENDEUR_V510
const creerAppareilsRevendeur = require("./appareils-revendeur");

app.use(
  "/api/revendeur/appareils",
  creerAppareilsRevendeur(db, authentification)
);

// KJVPN_JETONS_ACTIVATION_V510
const creerJetonsActivationRevendeur = require("./jetons-activation-revendeur");

app.use(
  "/api/revendeur/jetons",
  creerJetonsActivationRevendeur(db, authentification)
);

// KJVPN_VOUCHERS_ESSAI_V511
const creerVouchersEssai = require("./vouchers-essai");
const vouchersEssai = creerVouchersEssai(db, authentification);
app.use("/api/revendeur/vouchers", vouchersEssai.revendeur);

// KJVPN_CAMPAGNES_ESSAI_V511
const creerCampagnesEssai = require("./campagnes-essai");
const campagnesEssai = creerCampagnesEssai(db, authentification);
app.use("/api/revendeur/campagnes", campagnesEssai.revendeur);
app.use("/api/public/essai", campagnesEssai.publique);

// KJVPN_GESTION_CLIENTS_V511
const creerGestionClientsRevendeur = require("./gestion-clients-revendeur");
const gestionClientsRevendeur = creerGestionClientsRevendeur(db, authentification);
app.use("/api/revendeur/gestion-clients", gestionClientsRevendeur.revendeur);

// KJVPN_SERVICES_VPN_V512
const fabriqueServicesVpn = require("./services-vpn");
const servicesVpn = (typeof fabriqueServicesVpn === "function" ? fabriqueServicesVpn : fabriqueServicesVpn.creerServicesVpn)(db, authentification);
app.use("/api/revendeur/services", servicesVpn.revendeur);
// KJVPN_SERVICES_CLIENTS_V512
app.use("/api/revendeur/services-clients", require("./services-clients-revendeur")(db, authentification));
// KJVPN_SUPPORT_V513
const supportTickets = require("./support-tickets")(db, authentification);
app.use("/api/revendeur/support", supportTickets.revendeur);

// KJVPN_PROTECTION_API_V48
// =====================================

// Vérification de l'origine des requêtes sensibles.
app.use("/api", (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }

  const origine = req.get("origin");

  if (origine !== "http://localhost:5173") {
    return res.status(403).json({
      erreur: "Origine de la requête non autorisée."
    });
  }

  next();
});

// Toutes les API métier sont réservées au Super Admin.
// Les routes /api/auth restent accessibles pour la connexion.
app.use("/api", (req, res, next) => {
  if (
    req.path === "/auth" ||
    req.path.startsWith("/auth/")
  ) {
    return next();
  }

  authentification.exigerSuperAdmin(req, res, next);
});

// =====================================

// =====================================
// KJVPN_REVENDEURS_V491
// =====================================

app.use(
  "/api/revendeurs",
  creerRoutesRevendeurs(db)
);

// STATISTIQUES
// =====================================

app.get("/api/stats", (req, res) => {
  try {
    const clients = db.prepare(
      "SELECT COUNT(*) AS total FROM clients"
    ).get().total;

    const forfaits = db.prepare(
      "SELECT COUNT(*) AS total FROM forfaits"
    ).get().total;

    const abonnements = db.prepare(
      "SELECT COUNT(*) AS total FROM abonnements WHERE statut = 'actif'"
    ).get().total;

    const appareils = db.prepare(
      "SELECT COUNT(*) AS total FROM appareils"
    ).get().total;

    const serveurs = db.prepare(
      "SELECT COUNT(*) AS total FROM serveurs"
    ).get().total;

    const serveursActifs = db.prepare(`
      SELECT COUNT(*) AS total
      FROM serveurs
      WHERE statut = 'actif'
    `).get().total;

    const vouchers = db.prepare(
      "SELECT COUNT(*) AS total FROM vouchers"
    ).get().total;

    res.json({
      clients,
      forfaits,
      abonnements_actifs: abonnements,
      appareils,
      serveurs,
      serveurs_actifs: serveursActifs,
      vouchers
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      erreur: "Erreur statistiques"
    });
  }
});

// =====================================
// LISTE DES CLIENTS
// =====================================

app.get("/api/clients", (req, res) => {
  try {
    res.json(
      db.prepare(`
        SELECT * FROM clients
        ORDER BY date_creation DESC
      `).all()
    );

  } catch (error) {
    console.error(error);

    res.status(500).json({
      erreur: "Impossible de charger les clients"
    });
  }
});

// =====================================
// AJOUTER UN CLIENT
// =====================================

app.post("/api/clients", (req, res) => {
  try {
    const { nom, telephone } = req.body;

    if (typeof nom !== "string" || !nom.trim()) {
      return res.status(400).json({
        erreur: "Nom du client obligatoire"
      });
    }

    if (
      telephone !== undefined &&
      typeof telephone !== "string"
    ) {
      return res.status(400).json({
        erreur: "Téléphone invalide"
      });
    }

    const id = crypto.randomUUID();

    const enregistrer = db.transaction(() => {
      db.prepare(`
        INSERT INTO clients (
          id,
          nom,
          telephone,
          statut
        )
        VALUES (?, ?, ?, 'actif')
      `).run(
        id,
        nom.trim(),
        telephone?.trim() || ""
      );

      ajouterHistorique(
        id,
        "creation_client",
        `Création du client ${nom.trim()}`
      );
    });

    enregistrer();

    res.status(201).json({
      message: "Client créé avec succès",
      client: db.prepare(
        "SELECT * FROM clients WHERE id = ?"
      ).get(id)
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      erreur: "Impossible de créer le client"
    });
  }
});

// =====================================
// MODIFIER UN CLIENT
// =====================================

app.put("/api/clients/:id", (req, res) => {
  try {
    const { id } = req.params;

    const client = db.prepare(
      "SELECT * FROM clients WHERE id = ?"
    ).get(id);

    if (!client) {
      return res.status(404).json({
        erreur: "Client introuvable"
      });
    }

    const nom = req.body.nom ?? client.nom;
    const telephone =
      req.body.telephone ?? client.telephone ?? "";
    const statut = req.body.statut ?? client.statut;

    if (
      typeof nom !== "string" ||
      !nom.trim() ||
      typeof telephone !== "string" ||
      !["actif", "suspendu"].includes(statut)
    ) {
      return res.status(400).json({
        erreur: "Informations invalides"
      });
    }

    const modifier = db.transaction(() => {
      db.prepare(`
        UPDATE clients
        SET nom = ?, telephone = ?, statut = ?
        WHERE id = ?
      `).run(
        nom.trim(),
        telephone.trim(),
        statut,
        id
      );

      ajouterHistorique(
        id,
        "modification_client",
        `Modification du client ${nom.trim()}`
      );
    });

    modifier();

    res.json({
      message: "Client modifié avec succès",
      client: db.prepare(
        "SELECT * FROM clients WHERE id = ?"
      ).get(id)
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      erreur: "Impossible de modifier le client"
    });
  }
});

// =====================================
// SUPPRIMER UN CLIENT
// =====================================

app.delete("/api/clients/:id", (req, res) => {
  try {
    const { id } = req.params;

    const client = db.prepare(
      "SELECT * FROM clients WHERE id = ?"
    ).get(id);

    if (!client) {
      return res.status(404).json({
        erreur: "Client introuvable"
      });
    }

    const abonnement = db.prepare(`
      SELECT id FROM abonnements
      WHERE client_id = ?
      LIMIT 1
    `).get(id);

    if (abonnement) {
      return res.status(409).json({
        erreur: "Supprimez d'abord les abonnements de ce client"
      });
    }

    const appareil = db.prepare(`
      SELECT id FROM appareils
      WHERE client_id = ?
      LIMIT 1
    `).get(id);

    if (appareil) {
      return res.status(409).json({
        erreur: "Supprimez d'abord les appareils de ce client"
      });
    }

    const supprimer = db.transaction(() => {
      db.prepare(
        "DELETE FROM clients WHERE id = ?"
      ).run(id);

      ajouterHistorique(
        null,
        "suppression_client",
        `Suppression du client ${client.nom}`
      );
    });

    supprimer();

    res.json({
      message: "Client supprimé avec succès"
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      erreur: "Impossible de supprimer le client"
    });
  }
});

// =====================================
// ROUTES FORFAITS
// =====================================

app.use(
  "/api/forfaits",
  creerRoutesForfaits(db)
);

// =====================================
// ROUTES ABONNEMENTS
// =====================================

app.use(
  "/api/abonnements",
  creerRoutesAbonnements(db)
);

// =====================================
// ROUTES APPAREILS
// =====================================

app.use(
  "/api/appareils",
  creerRoutesAppareils(db)
);

// =====================================
// ROUTES SERVEURS VPN
// =====================================

app.use(
  "/api/serveurs",
  creerRoutesServeurs(db)
);

// KJVPN_SERVEURS_AVANCES_V6
const serveursAvances = require("./serveurs-avances")(db, authentification);
app.use("/api/serveurs-avances", serveursAvances.router);

// =====================================
// KJVPN_VOUCHERS_ESSAI_SUPER_ADMIN_V511
app.use("/api/vouchers-essai", vouchersEssai.superAdmin);

// KJVPN_CAMPAGNES_ESSAI_SUPER_ADMIN_V511
app.use("/api/campagnes-essai", campagnesEssai.superAdmin);

// KJVPN_SERVICES_VPN_SUPER_ADMIN_V512
app.use("/api/services-vpn", servicesVpn.superAdmin);
// KJVPN_SUPPORT_SUPER_ADMIN_V513
app.use("/api/support", supportTickets.superAdmin);

// ROUTES VOUCHERS
// =====================================

app.use(
  "/api/vouchers",
  creerRoutesVouchers(db)
);

// =====================================
// HISTORIQUE
// =====================================

app.get("/api/historique", (req, res) => {
  try {
    res.json(
      db.prepare(`
        SELECT * FROM historique
        ORDER BY date_creation DESC
        LIMIT 100
      `).all()
    );

  } catch (error) {
    console.error(error);

    res.status(500).json({
      erreur: "Impossible de charger l'historique"
    });
  }
});

// =====================================
// DEMARRAGE
// =====================================

app.listen(PORT, "127.0.0.1", () => {
  console.log("=================================");
  console.log("KJVPN BACKEND V4.8 DEMARRE");
  console.log(`http://localhost:${PORT}`);
  console.log("SQLite connecté");
  console.log("Clients activés");
  console.log("Forfaits activés");
  console.log("Abonnements activés");
  console.log("Appareils activés");
  console.log("Serveurs VPN activés");
  console.log("Vouchers activés");
  console.log("Authentification activée");
  console.log("=================================");
});