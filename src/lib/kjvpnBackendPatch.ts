import JSZip from 'jszip';

export interface BackendPatchFile {
  id: string;
  filename: string;
  description: string;
  content: string;
}

const SERVER_JS = `const express = require("express");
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
const creerApiMobile = require("./api-mobile");

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const IS_PROD = process.env.NODE_ENV === "production";
const HOST = process.env.HOST || "127.0.0.1";

// Liste d'origines autorisees (separees par des virgules dans .env)
// Exemple prod : CORS_ORIGIN=https://admin.kjfbtech.xyz,https://kjfbtech.xyz
const ORIGINES_AUTORISEES = (process.env.CORS_ORIGIN || "http://localhost:5173,http://localhost:3000")
  .split(",")
  .map((o) => o.trim().replace(/\\/+$/, ""))
  .filter(Boolean);

if (IS_PROD) {
  app.set("trust proxy", 1);
}

// Secret de session persistant via .env (fallback aleatoire en memoire si absent)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString("hex");

if (!process.env.SESSION_SECRET) {
  console.warn(
    "[KJVPN] SESSION_SECRET absent : les sessions seront reinitialisees au redemarrage. Definissez-le dans .env."
  );
}

// =====================================
// CONFIGURATION CORS & SESSIONS
// =====================================

app.use(
  cors({
    origin(origin, callback) {
      // Requetes sans en-tete Origin (app Android, curl, reverse-proxy meme origine)
      if (!origin) return callback(null, true);
      if (ORIGINES_AUTORISEES.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true
  })
);

app.use(express.json({ limit: "256kb" }));

app.use(
  session({
    name: "kjvpn.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    proxy: IS_PROD,
    cookie: {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: process.env.COOKIE_SAMESITE || "lax",
      maxAge: 8 * 60 * 60 * 1000
    }
  })
);

const db = new Database(
  process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(__dirname, "kjvpn.db")
);

db.pragma("foreign_keys = ON");
db.pragma("journal_mode = WAL");

// =====================================
// TABLES SQLITE DE BASE
// =====================================

db.exec(\`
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
\`);

function ajouterHistorique(clientId, operation, description) {
  db.prepare(\`
    INSERT INTO historique (id, client_id, operation, description)
    VALUES (?, ?, ?, ?)
  \`).run(crypto.randomUUID(), clientId, operation, description);
}

// =====================================
// AUTHENTIFICATION & SANTE
// =====================================

const authentification = creerAuthentification(db);
app.use("/api/auth", authentification.router);

app.get("/", (req, res) => {
  res.json({
    application: "KJVPN",
    statut: "Backend operationnel",
    database: "SQLite",
    environnement: IS_PROD ? "production" : "developpement"
  });
});

// =====================================
// ROUTES PUBLIQUES (SANS ORIGIN NAVIGATEUR)
// Placees AVANT la verification CSRF navigateur
// =====================================

// KJVPN_CAMPAGNES_ESSAI_V511
const creerCampagnesEssai = require("./campagnes-essai");
const campagnesEssai = creerCampagnesEssai(db, authentification);
app.use("/api/public/essai", campagnesEssai.publique);

// KJVPN_API_MOBILE_V6 (activation jeton + statut appareil Android)
const apiMobile = creerApiMobile(db);
app.use("/api/public", apiMobile.router);

// =====================================
// PROTECTION CSRF SUR LES MUTATIONS NAVIGATEUR
// =====================================

app.use("/api", (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }
  const origine = (req.get("origin") || "").replace(/\\/+$/, "");
  if (!origine || !ORIGINES_AUTORISEES.includes(origine)) {
    return res.status(403).json({
      erreur: "Origine de la requete non autorisee."
    });
  }
  next();
});

// =====================================
// ESPACE REVENDEUR
// =====================================

app.use("/api/revendeur", creerEspaceRevendeur(db, authentification));
app.use("/api/revendeur/clients", creerRoutesClientsRevendeur(db, authentification));
app.use("/api/revendeur/distribution", creerDistributionRevendeur(db, authentification));
app.use("/api/revendeur/stats", creerStatsRevendeur(db, authentification));

const creerAbonnementsRevendeur = require("./abonnements-revendeur");
app.use("/api/revendeur/abonnements", creerAbonnementsRevendeur(db, authentification));

const creerAppareilsRevendeur = require("./appareils-revendeur");
app.use("/api/revendeur/appareils", creerAppareilsRevendeur(db, authentification));

const creerJetonsActivationRevendeur = require("./jetons-activation-revendeur");
app.use("/api/revendeur/jetons", creerJetonsActivationRevendeur(db, authentification));

const creerVouchersEssai = require("./vouchers-essai");
const vouchersEssai = creerVouchersEssai(db, authentification);
app.use("/api/revendeur/vouchers", vouchersEssai.revendeur);
app.use("/api/revendeur/campagnes", campagnesEssai.revendeur);

const creerGestionClientsRevendeur = require("./gestion-clients-revendeur");
const gestionClientsRevendeur = creerGestionClientsRevendeur(db, authentification);
app.use("/api/revendeur/gestion-clients", gestionClientsRevendeur.revendeur);

const fabriqueServicesVpn = require("./services-vpn");
const servicesVpn = (
  typeof fabriqueServicesVpn === "function"
    ? fabriqueServicesVpn
    : fabriqueServicesVpn.creerServicesVpn
)(db, authentification);
app.use("/api/revendeur/services", servicesVpn.revendeur);
app.use("/api/revendeur/services-clients", require("./services-clients-revendeur")(db, authentification));

const supportTickets = require("./support-tickets")(db, authentification);
app.use("/api/revendeur/support", supportTickets.revendeur);

// =====================================
// PROTECTION SUPER ADMIN
// =====================================

app.use("/api", (req, res, next) => {
  if (req.path === "/auth" || req.path.startsWith("/auth/")) {
    return next();
  }
  authentification.exigerSuperAdmin(req, res, next);
});

app.use("/api/revendeurs", creerRoutesRevendeurs(db));

app.get("/api/stats", (req, res) => {
  try {
    res.json({
      clients: db.prepare("SELECT COUNT(*) AS total FROM clients").get().total,
      forfaits: db.prepare("SELECT COUNT(*) AS total FROM forfaits").get().total,
      abonnements_actifs: db
        .prepare("SELECT COUNT(*) AS total FROM abonnements WHERE statut = 'actif'")
        .get().total,
      appareils: db.prepare("SELECT COUNT(*) AS total FROM appareils").get().total,
      serveurs: db.prepare("SELECT COUNT(*) AS total FROM serveurs").get().total,
      serveurs_actifs: db
        .prepare("SELECT COUNT(*) AS total FROM serveurs WHERE statut = 'actif'")
        .get().total,
      vouchers: db.prepare("SELECT COUNT(*) AS total FROM vouchers").get().total
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ erreur: "Erreur statistiques" });
  }
});

app.get("/api/clients", (req, res) => {
  try {
    res.json(db.prepare("SELECT * FROM clients ORDER BY date_creation DESC").all());
  } catch (error) {
    console.error(error);
    res.status(500).json({ erreur: "Impossible de charger les clients" });
  }
});

app.post("/api/clients", (req, res) => {
  try {
    const { nom, telephone } = req.body || {};
    if (typeof nom !== "string" || !nom.trim()) {
      return res.status(400).json({ erreur: "Nom du client obligatoire" });
    }
    if (telephone !== undefined && typeof telephone !== "string") {
      return res.status(400).json({ erreur: "Telephone invalide" });
    }
    const id = crypto.randomUUID();
    db.transaction(() => {
      db.prepare("INSERT INTO clients (id, nom, telephone, statut) VALUES (?, ?, ?, 'actif')").run(
        id,
        nom.trim(),
        telephone ? telephone.trim() : ""
      );
      ajouterHistorique(id, "creation_client", \`Creation du client \${nom.trim()}\`);
    })();
    res.status(201).json({
      message: "Client cree avec succes",
      client: db.prepare("SELECT * FROM clients WHERE id = ?").get(id)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ erreur: "Impossible de creer le client" });
  }
});

app.put("/api/clients/:id", (req, res) => {
  try {
    const { id } = req.params;
    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
    if (!client) return res.status(404).json({ erreur: "Client introuvable" });

    const nom = req.body.nom ?? client.nom;
    const telephone = req.body.telephone ?? client.telephone ?? "";
    const statut = req.body.statut ?? client.statut;
    if (
      typeof nom !== "string" ||
      !nom.trim() ||
      typeof telephone !== "string" ||
      !["actif", "suspendu"].includes(statut)
    ) {
      return res.status(400).json({ erreur: "Informations invalides" });
    }

    db.transaction(() => {
      db.prepare("UPDATE clients SET nom = ?, telephone = ?, statut = ? WHERE id = ?").run(
        nom.trim(),
        telephone.trim(),
        statut,
        id
      );
      ajouterHistorique(id, "modification_client", \`Modification du client \${nom.trim()}\`);
    })();
    res.json({
      message: "Client modifie avec succes",
      client: db.prepare("SELECT * FROM clients WHERE id = ?").get(id)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ erreur: "Impossible de modifier le client" });
  }
});

app.delete("/api/clients/:id", (req, res) => {
  try {
    const { id } = req.params;
    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
    if (!client) return res.status(404).json({ erreur: "Client introuvable" });

    if (db.prepare("SELECT id FROM abonnements WHERE client_id = ? LIMIT 1").get(id)) {
      return res.status(409).json({ erreur: "Supprimez d'abord les abonnements de ce client" });
    }
    if (db.prepare("SELECT id FROM appareils WHERE client_id = ? LIMIT 1").get(id)) {
      return res.status(409).json({ erreur: "Supprimez d'abord les appareils de ce client" });
    }

    db.transaction(() => {
      db.prepare("DELETE FROM clients WHERE id = ?").run(id);
      ajouterHistorique(null, "suppression_client", \`Suppression du client \${client.nom}\`);
    })();
    res.json({ message: "Client supprime avec succes" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ erreur: "Impossible de supprimer le client" });
  }
});

app.use("/api/forfaits", creerRoutesForfaits(db));
app.use("/api/abonnements", creerRoutesAbonnements(db));
app.use("/api/appareils", creerRoutesAppareils(db));
app.use("/api/serveurs", creerRoutesServeurs(db));

const serveursAvances = require("./serveurs-avances")(db, authentification);
app.use("/api/serveurs-avances", serveursAvances.router);

app.use("/api/vouchers-essai", vouchersEssai.superAdmin);
app.use("/api/campagnes-essai", campagnesEssai.superAdmin);
app.use("/api/services-vpn", servicesVpn.superAdmin);
app.use("/api/support", supportTickets.superAdmin);
app.use("/api/vouchers", creerRoutesVouchers(db));

app.get("/api/historique", (req, res) => {
  try {
    res.json(
      db.prepare("SELECT * FROM historique ORDER BY date_creation DESC LIMIT 100").all()
    );
  } catch (error) {
    console.error(error);
    res.status(500).json({ erreur: "Impossible de charger l'historique" });
  }
});

app.listen(PORT, HOST, () => {
  console.log(\`[KJVPN] Backend demarre sur http://\${HOST}:\${PORT} (\${IS_PROD ? "prod" : "dev"})\`);
});
`;

const SERVEURS_AVANCES_JS = `"use strict";

// KJVPN - Serveurs VPN avances (corrige : TCP / WebSocket / gRPC + TLS / REALITY / aucune)
// - Messages IP/domaine corriges
// - L'UUID dans les liens vless:// est verifie puis jete (jamais enregistre)
// - Support gRPC (serviceName) et REALITY (pbk, sid, spx, fp, flow)

const crypto = require("node:crypto");
const net = require("node:net");
const express = require("express");

const DOMAINES_PAR_DEFAUT = ["kjfbtech.xyz"];
const MAX_DOMAINES = 20;
const PROTOCOLES_UDP = ["WireGuard", "Hysteria 2", "Autre UDP"];
const TRANSPORTS_VLESS = ["TCP", "WebSocket", "gRPC"];
const SECURITES_VLESS = ["TLS", "REALITY", "aucune"];
const STATUTS = ["actif", "inactif"];

const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGEX_DOMAINE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$/;
const REGEX_SHORT_ID = /^[0-9a-f]{0,16}$/i;
const REGEX_PBK = /^[A-Za-z0-9_-]{32,64}$/;

class ErreurValidation extends Error {
  constructor(message, code) {
    super(message);
    this.code = code || 400;
  }
}

function nettoyerTexte(valeur, min, max, libelle) {
  if (typeof valeur !== "string") {
    throw new ErreurValidation(libelle + " est obligatoire.");
  }
  const texte = valeur.replace(/[\\u0000-\\u001f\\u007f]/g, " ").replace(/\\s+/g, " ").trim();
  if (texte.length < min || texte.length > max) {
    throw new ErreurValidation(
      libelle + " doit contenir entre " + min + " et " + max + " caracteres."
    );
  }
  return texte;
}

function normaliserDomaine(valeur) {
  if (typeof valeur !== "string") return null;
  let d = valeur.trim().toLowerCase();
  d = d.replace(/^[a-z][a-z0-9+.-]*:\\/\\//, "");
  d = d.split(/[\\/?#]/)[0];
  d = d.replace(/^\\*\\./, "");
  d = d.replace(/\\.$/, "");
  if (net.isIP(d)) return null;
  if (!REGEX_DOMAINE.test(d)) return null;
  return d;
}

function lireStatut(valeur) {
  if (valeur === undefined || valeur === null || valeur === "") return "actif";
  const s = String(valeur).trim().toLowerCase();
  if (!STATUTS.includes(s)) {
    throw new ErreurValidation("Le statut doit etre « actif » ou « inactif ».");
  }
  return s;
}

function lirePort(valeur) {
  const port = Number(valeur);
  if (
    valeur === "" ||
    valeur === null ||
    valeur === undefined ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new ErreurValidation("Le port doit etre un nombre entier entre 1 et 65535.");
  }
  return port;
}

function creerServeursAvances(db, authentification) {
  if (!db) throw new Error("serveurs-avances : base de donnees manquante.");
  if (!authentification || typeof authentification.exigerSuperAdmin !== "function") {
    throw new Error("serveurs-avances : authentification.exigerSuperAdmin manquante.");
  }

  function migrer() {
    const colonnes = db.prepare("PRAGMA table_info(serveurs)").all().map((c) => c.name);
    const ajouts = [
      ["sni", "TEXT"],
      ["host_ws", "TEXT"],
      ["chemin", "TEXT"],
      ["source", "TEXT"],
      ["options_udp", "TEXT"],
      ["service_name", "TEXT"],
      ["flow", "TEXT"],
      ["pbk", "TEXT"],
      ["sid", "TEXT"],
      ["spx", "TEXT"],
      ["fp", "TEXT"],
      ["type_protocole", "TEXT"],
      ["plage_ports_udp", "TEXT"],
      ["obfs_udp", "TEXT"],
      ["payload_perso", "TEXT"],
      ["utilisateur_ssh", "TEXT"],
      ["secret_chiffre", "TEXT"]
    ];
    for (const [nom, type] of ajouts) {
      if (!colonnes.includes(nom)) {
        db.exec("ALTER TABLE serveurs ADD COLUMN " + nom + " " + type);
      }
    }
    db.exec(
      "CREATE TABLE IF NOT EXISTS serveurs_parametres (" +
        "cle TEXT PRIMARY KEY, valeur TEXT NOT NULL, date_modification TEXT)"
    );
    db.prepare(
      "INSERT OR IGNORE INTO serveurs_parametres (cle, valeur, date_modification) VALUES (?, ?, ?)"
    ).run("domaines_autorises", JSON.stringify(DOMAINES_PAR_DEFAUT), new Date().toISOString());
  }

  function lireDomaines() {
    const ligne = db
      .prepare("SELECT valeur FROM serveurs_parametres WHERE cle = 'domaines_autorises'")
      .get();
    if (ligne) {
      try {
        const liste = JSON.parse(ligne.valeur);
        if (Array.isArray(liste)) {
          const propres = liste.map(normaliserDomaine).filter(Boolean);
          if (propres.length) return propres;
        }
      } catch {}
    }
    return DOMAINES_PAR_DEFAUT.slice();
  }

  function ecrireDomaines(entree) {
    let liste = entree;
    if (typeof liste === "string") liste = liste.split(/[\\n,;\\s]+/);
    if (!Array.isArray(liste)) {
      throw new ErreurValidation("La liste des domaines est invalide.");
    }
    const resultat = [];
    for (let i = 0; i < liste.length; i += 1) {
      const brut = liste[i];
      if (typeof brut === "string" && brut.trim() === "") continue;
      const d = normaliserDomaine(brut);
      if (!d) {
        throw new ErreurValidation("Domaine invalide (element n° " + (i + 1) + ").");
      }
      if (!resultat.includes(d)) resultat.push(d);
    }
    if (!resultat.length) throw new ErreurValidation("Garde au moins un domaine autorise.");
    if (resultat.length > MAX_DOMAINES) {
      throw new ErreurValidation("Maximum " + MAX_DOMAINES + " domaines autorises.");
    }
    db.prepare(
      "INSERT INTO serveurs_parametres (cle, valeur, date_modification) VALUES ('domaines_autorises', ?, ?) " +
        "ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur, date_modification = excluded.date_modification"
    ).run(JSON.stringify(resultat), new Date().toISOString());
    return resultat;
  }

  function ecrireHistorique(operation, description) {
    try {
      const colonnes = db.prepare("PRAGMA table_info(historique)").all();
      if (!colonnes.length) return false;
      const valeurs = {};
      const maintenant = new Date().toISOString();
      for (const c of colonnes) {
        if (c.name === "id" && !/INT/i.test(c.type || "")) valeurs.id = crypto.randomUUID();
        else if (c.name === "operation") valeurs.operation = operation;
        else if (c.name === "description") valeurs.description = description;
        else if (c.name === "client_id") valeurs.client_id = null;
        else if (/^date/i.test(c.name) || c.name === "created_at") valeurs[c.name] = maintenant;
      }
      const noms = Object.keys(valeurs);
      if (!noms.length) return false;
      db.prepare(
        "INSERT INTO historique (" + noms.join(", ") + ") VALUES (" + noms.map(() => "?").join(", ") + ")"
      ).run(...noms.map((n) => valeurs[n]));
      return true;
    } catch {
      return false;
    }
  }

  function analyserLienVless(lienBrut, domaines) {
    if (typeof lienBrut !== "string" || lienBrut.trim() === "") {
      throw new ErreurValidation("Colle un lien vless://.");
    }
    const lien = lienBrut.trim();
    if (lien.length > 2000) throw new ErreurValidation("Le lien est trop long.");
    if (/[\\r\\n]/.test(lien)) throw new ErreurValidation("Colle un seul lien a la fois.");
    if (!/^vless:\\/\\//i.test(lien)) {
      throw new ErreurValidation("Ce n'est pas un lien vless://.");
    }

    let url;
    try {
      url = new URL(lien);
    } catch {
      throw new ErreurValidation("Le lien VLESS est illisible.");
    }

    // L'UUID est seulement verifie puis jete.
    let uuid = "";
    try {
      uuid = decodeURIComponent(url.username || "");
    } catch {}
    if (!REGEX_UUID.test(uuid)) {
      throw new ErreurValidation("Le lien ne contient pas d'UUID utilisateur valide.");
    }
    uuid = null;

    const hote = (url.hostname || "").toLowerCase().replace(/^\\[|\\]$/g, "");
    if (!hote) {
      throw new ErreurValidation("L'adresse de serveur est manquante dans le lien.");
    }
    if (!net.isIP(hote) && !REGEX_DOMAINE.test(hote)) {
      throw new ErreurValidation("L'adresse du lien (domaine ou IP) n'est pas valide.");
    }
    const port = lirePort(url.port || "443");

    const params = url.searchParams;
    const lire = (cle) => (params.get(cle) || "").trim();

    const typeBrut = (lire("type") || "tcp").toLowerCase();
    let transport;
    if (typeBrut === "tcp") transport = "TCP";
    else if (typeBrut === "ws") transport = "WebSocket";
    else if (typeBrut === "grpc") transport = "gRPC";
    else {
      throw new ErreurValidation(
        "Transport non pris en charge (TCP, WebSocket et gRPC seulement)."
      );
    }

    const securiteBrute = (lire("security") || "none").toLowerCase();
    let securite;
    if (securiteBrute === "tls") securite = "TLS";
    else if (securiteBrute === "reality") securite = "REALITY";
    else if (securiteBrute === "none") securite = "aucune";
    else {
      throw new ErreurValidation(
        "Securite non prise en charge (TLS, REALITY ou aucune)."
      );
    }

    const chiffrement = (lire("encryption") || "none").toLowerCase();
    if (chiffrement !== "none") {
      throw new ErreurValidation("Le parametre encryption doit valoir « none ».");
    }

    // Aucune restriction de domaine sur SNI : n'importe quel domaine ou hote valide est accepte
    let sni = null;
    const sniBrut = lire("sni") || lire("peer");
    if (sniBrut) {
      sni = sniBrut.replace(/[\\u0000-\\u001f\\u007f\\s]/g, "").slice(0, 253);
      if (!sni) throw new ErreurValidation("Le SNI du lien est invalide.");
    }

    // Aucune restriction de domaine sur WebSocket Host : n'importe quel host valide est accepte
    let hostWs = null;
    const hostBrut = lire("host");
    if (hostBrut) {
      const h = hostBrut.replace(/[\\u0000-\\u001f\\u007f\\s]/g, "").slice(0, 253);
      if (!h) throw new ErreurValidation("Le parametre host du lien est invalide.");
      if (transport === "WebSocket") hostWs = h;
    }

    let chemin = null;
    const cheminBrut = lire("path");
    if (cheminBrut) {
      if (/[\\u0000-\\u001f\\u007f]/.test(cheminBrut) || cheminBrut.length > 200 || !cheminBrut.startsWith("/")) {
        throw new ErreurValidation("Le chemin doit commencer par « / » (max 200 caracteres).");
      }
      if (transport === "WebSocket") chemin = cheminBrut;
    }

    let serviceName = null;
    const snBrut = lire("serviceName");
    if (transport === "gRPC" && snBrut) {
      if (snBrut.length > 100 || /[\\u0000-\\u001f\\u007f\\s]/.test(snBrut)) {
        throw new ErreurValidation("Le serviceName gRPC est invalide.");
      }
      serviceName = snBrut;
    }

    // Parametres REALITY (public key uniquement, jamais de cle privee!)
    let pbk = null;
    let sid = null;
    let spx = null;
    let fp = null;
    let flow = null;

    if (securite === "REALITY") {
      const pbkBrut = lire("pbk");
      if (!pbkBrut || !REGEX_PBK.test(pbkBrut)) {
        throw new ErreurValidation("Le parametre REALITY pbk (cle publique) est invalide ou manquant.");
      }
      pbk = pbkBrut;

      const sidBrut = lire("sid");
      if (!REGEX_SHORT_ID.test(sidBrut)) {
        throw new ErreurValidation("Le parametre REALITY sid doit etre hexadecimal (max 16 caracteres).");
      }
      sid = sidBrut || "";

      const spxBrut = lire("spx");
      if (spxBrut && spxBrut.length <= 100) spx = spxBrut;

      const fpBrut = lire("fp") || "chrome";
      if (/^[a-z0-9_-]{2,24}$/i.test(fpBrut)) fp = fpBrut.toLowerCase();

      const flowBrut = lire("flow");
      if (flowBrut && ["xtls-rprx-vision", "xtls-rprx-vision-udp443"].includes(flowBrut)) {
        flow = flowBrut;
      }
    } else if (lire("fp") && /^[a-z0-9_-]{2,24}$/i.test(lire("fp"))) {
      fp = lire("fp").toLowerCase();
    }

    let nom = "";
    try {
      nom = decodeURIComponent((url.hash || "").replace(/^#/, ""));
    } catch {
      nom = (url.hash || "").replace(/^#/, "");
    }
    nom = nom.replace(/[\\u0000-\\u001f\\u007f]/g, " ").replace(/\\s+/g, " ").trim().slice(0, 60);
    if (nom.length < 2) nom = hote;

    const avertissements = [];
    if (securite === "aucune") avertissements.push("Connexion non chiffree (pas de TLS).");
    if (securite === "TLS" && !sni) avertissements.push("Aucun SNI indique : l'adresse sera utilisee.");
    if (transport === "WebSocket" && !chemin) avertissements.push("WebSocket sans chemin.");
    if (transport === "gRPC" && !serviceName) avertissements.push("gRPC sans serviceName.");

    return {
      nom,
      type: "VLESS",
      adresse: hote,
      port,
      transport,
      securite,
      sni,
      host_ws: hostWs,
      chemin,
      service_name: serviceName,
      flow,
      pbk,
      sid,
      spx,
      fp,
      avertissements
    };
  }

  function nettoyerPayload(valeur, obligatoire) {
    if (valeur === undefined || valeur === null || String(valeur).trim() === "") {
      if (obligatoire) throw new ErreurValidation("Le payload personnalise est obligatoire.");
      return null;
    }
    if (typeof valeur !== "string") {
      throw new ErreurValidation("Le payload personnalise doit etre du texte.");
    }
    const propre = valeur.replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/g, "").trim();
    if (obligatoire && propre.length < 4) {
      throw new ErreurValidation("Le payload personnalise est trop court.");
    }
    if (propre.length > 2000) {
      throw new ErreurValidation("Le payload personnalise ne doit pas depasser 2000 caracteres.");
    }
    return propre || null;
  }

  function validerHote(valeur) {
    const brut = String(valeur || "").trim().toLowerCase().replace(/^\\[|\\]$/g, "");
    if (!brut || (!net.isIP(brut) && !REGEX_DOMAINE.test(brut))) {
      throw new ErreurValidation("L'adresse (domaine ou IP valide) est obligatoire.");
    }
    return brut;
  }

  function nettoyerSniOptionnel(valeur) {
    if (valeur === undefined || valeur === null || String(valeur).trim() === "") return null;
    const sni = String(valeur).replace(/[\\u0000-\\u001f\\u007f\\s]/g, "").slice(0, 253);
    return sni || null;
  }

  function lireSecuriteSimple(valeur) {
    const brut = String(valeur || "tls").trim().toLowerCase();
    if (brut === "none" || brut === "aucune" || brut === "http") return "aucune";
    if (brut === "tls" || brut === "ssl") return "TLS";
    throw new ErreurValidation("La securite doit etre « TLS » ou « aucune ».");
  }

  // Stocke les secrets avec AES-256-GCM si CREDENTIALS_KEY est configuree,
  // sinon un hash scrypt sale (aucun mot de passe en clair en base).
  function protegerSecret(secretBrut) {
    if (typeof secretBrut !== "string" || secretBrut.trim().length < 4) {
      throw new ErreurValidation("Le mot de passe doit contenir au moins 4 caracteres.");
    }
    if (secretBrut.length > 256) {
      throw new ErreurValidation("Le mot de passe est trop long.");
    }
    const cleEnv = process.env.CREDENTIALS_KEY || "";
    if (cleEnv.length >= 16) {
      const key = crypto.createHash("sha256").update(cleEnv).digest();
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      const enc = Buffer.concat([cipher.update(secretBrut, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return "aes256gcm$" + iv.toString("hex") + "$" + tag.toString("hex") + "$" + enc.toString("hex");
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(secretBrut, salt, 32).toString("hex");
    return "scrypt$" + salt + "$" + derived;
  }

  function lireServeur(id) {
    const ligne = db
      .prepare(
        "SELECT id, nom, adresse, pays, protocole, type_protocole, port, statut, date_creation, " +
          "transport, securite, sni, host_ws, chemin, source, options_udp, " +
          "service_name, flow, pbk, sid, spx, fp, " +
          "plage_ports_udp, obfs_udp, payload_perso, utilisateur_ssh, " +
          "CASE WHEN secret_chiffre IS NOT NULL AND secret_chiffre != '' THEN 1 ELSE 0 END AS mot_de_passe_configure " +
          "FROM serveurs WHERE id = ?"
      )
      .get(id);
    if (!ligne) return null;
    let options = null;
    if (ligne.options_udp) {
      try {
        options = JSON.parse(ligne.options_udp);
      } catch {
        options = null;
      }
    }
    return Object.assign({}, ligne, {
      options_udp: options,
      mot_de_passe_configure: Boolean(ligne.mot_de_passe_configure)
    });
  }

  const router = express.Router();
  router.use(authentification.exigerSuperAdmin);
  router.use(express.json({ limit: "20kb" }));

  function gerer(fn) {
    return (req, res) => {
      try {
        fn(req, res);
      } catch (e) {
        if (e instanceof ErreurValidation) {
          return res.status(e.code).json({ succes: false, erreur: e.message });
        }
        console.error("[serveurs-avances]", e && e.message);
        return res.status(500).json({ succes: false, erreur: "Erreur interne du serveur." });
      }
    };
  }

  router.get("/options", gerer((req, res) => {
    res.json({
      succes: true,
      domaines_autorises: lireDomaines(),
      protocoles_udp: PROTOCOLES_UDP,
      transports_vless: TRANSPORTS_VLESS,
      securites_vless: SECURITES_VLESS
    });
  }));

  router.get("/domaines", gerer((req, res) => {
    res.json({ succes: true, domaines: lireDomaines() });
  }));

  router.put("/domaines", gerer((req, res) => {
    const domaines = ecrireDomaines((req.body || {}).domaines);
    ecrireHistorique("modification_domaines_serveurs", "Domaines mis a jour (" + domaines.length + ").");
    res.json({ succes: true, domaines });
  }));

  router.post("/vless/analyser", gerer((req, res) => {
    const apercu = analyserLienVless((req.body || {}).lien, lireDomaines());
    res.json({ succes: true, apercu });
  }));

  router.post("/vless", gerer((req, res) => {
    const corps = req.body || {};
    const apercu = analyserLienVless(corps.lien, lireDomaines());
    const pays = nettoyerTexte(corps.pays, 2, 60, "Le pays");
    const nom =
      corps.nom !== undefined && corps.nom !== null && String(corps.nom).trim() !== ""
        ? nettoyerTexte(corps.nom, 2, 60, "Le nom")
        : apercu.nom;
    const statut = lireStatut(corps.statut);

    const id = db.transaction(() => {
      const doublon = db
        .prepare(
          "SELECT id FROM serveurs WHERE protocole = 'VLESS' AND lower(adresse) = ? " +
            "AND port = ? AND transport = ? AND COALESCE(chemin, '') = ? AND COALESCE(service_name, '') = ?"
        )
        .get(apercu.adresse, apercu.port, apercu.transport, apercu.chemin || "", apercu.service_name || "");
      if (doublon) throw new ErreurValidation("Ce serveur VLESS est deja enregistre.", 409);

      const newId = crypto.randomUUID();
      db.prepare(
        "INSERT INTO serveurs (id, nom, adresse, pays, protocole, port, statut, date_creation, " +
          "transport, securite, sni, host_ws, chemin, source, options_udp, " +
          "service_name, flow, pbk, sid, spx, fp) " +
          "VALUES (?, ?, ?, ?, 'VLESS', ?, ?, ?, ?, ?, ?, ?, ?, 'lien_vless', NULL, ?, ?, ?, ?, ?, ?)"
      ).run(
        newId,
        nom,
        apercu.adresse,
        pays,
        apercu.port,
        statut,
        new Date().toISOString(),
        apercu.transport,
        apercu.securite,
        apercu.sni,
        apercu.host_ws,
        apercu.chemin,
        apercu.service_name,
        apercu.flow,
        apercu.pbk,
        apercu.sid,
        apercu.spx,
        apercu.fp
      );
      return newId;
    })();

    ecrireHistorique("creation_serveur_vless", "Serveur VLESS ajoute : " + nom + " (" + apercu.transport + "/" + apercu.securite + ").");
    res.status(201).json({
      succes: true,
      message: "Serveur VLESS enregistre.",
      serveur: lireServeur(id),
      avertissements: apercu.avertissements
    });
  }));

  // POST /udp - Modele ZiVPN (serveur + port + mot de passe chiffre/hashe)
  router.post("/udp", gerer((req, res) => {
    const corps = req.body || {};
    const nom = nettoyerTexte(corps.nom, 2, 60, "Le nom");
    const pays = nettoyerTexte(corps.pays || "Global", 2, 60, "Le pays");
    const adresse = validerHote(corps.adresse);
    const port = lirePort(corps.port || 5667);
    const statut = lireStatut(corps.statut);
    const secretChiffre = protegerSecret(corps.mot_de_passe);
    const plageRaw = corps.plage_ports_udp ? String(corps.plage_ports_udp).trim() : null;
    if (plageRaw && !/^\\d{1,5}(-\\d{1,5})?$/.test(plageRaw)) {
      throw new ErreurValidation("La plage de ports UDP doit suivre le format 6000-19999.");
    }
    const obfsRaw = corps.obfs_udp
      ? nettoyerTexte(corps.obfs_udp, 2, 40, "Le mode obfuscation")
      : "zivpn";

    const id = crypto.randomUUID();
    db.prepare(
      "INSERT INTO serveurs (id, nom, adresse, pays, protocole, type_protocole, port, statut, date_creation, " +
        "transport, securite, source, plage_ports_udp, obfs_udp, secret_chiffre) " +
        "VALUES (?, ?, ?, ?, 'UDP', 'udp', ?, ?, ?, 'UDP', 'TLS', 'zivpn', ?, ?, ?)"
    ).run(id, nom, adresse, pays, port, statut, new Date().toISOString(), plageRaw, obfsRaw, secretChiffre);

    ecrireHistorique("creation_serveur_udp", "Serveur UDP ZiVPN ajoute : " + nom + " (port " + port + ").");
    res.status(201).json({
      succes: true,
      message: "Serveur UDP (ZiVPN) enregistre.",
      serveur: lireServeur(id)
    });
  }));

  // POST /payload - Custom Payload (serveur + port + payload + SNI optionnel)
  router.post("/payload", gerer((req, res) => {
    const corps = req.body || {};
    const nom = nettoyerTexte(corps.nom, 2, 60, "Le nom");
    const pays = nettoyerTexte(corps.pays || "Global", 2, 60, "Le pays");
    const adresse = validerHote(corps.adresse);
    const port = lirePort(corps.port || 443);
    const statut = lireStatut(corps.statut);
    const securite = lireSecuriteSimple(corps.securite);
    const sni = nettoyerSniOptionnel(corps.sni);
    const payloadPerso = nettoyerPayload(corps.payload_perso, true);

    const id = crypto.randomUUID();
    db.prepare(
      "INSERT INTO serveurs (id, nom, adresse, pays, protocole, type_protocole, port, statut, date_creation, " +
        "transport, securite, sni, source, payload_perso) " +
        "VALUES (?, ?, ?, ?, 'PAYLOAD', 'payload', ?, ?, ?, 'HTTP', ?, ?, 'custom_payload', ?)"
    ).run(id, nom, adresse, pays, port, statut, new Date().toISOString(), securite, sni, payloadPerso);

    ecrireHistorique("creation_serveur_payload", "Serveur Custom Payload ajoute : " + nom + " (port " + port + ").");
    res.status(201).json({
      succes: true,
      message: "Serveur Custom Payload enregistre.",
      serveur: lireServeur(id)
    });
  }));

  // POST /ssh - Custom SSH (IP/domaine + port 80/443/8080 + user + password + payload optionnel)
  router.post("/ssh", gerer((req, res) => {
    const corps = req.body || {};
    const nom = nettoyerTexte(corps.nom, 2, 60, "Le nom");
    const pays = nettoyerTexte(corps.pays || "Global", 2, 60, "Le pays");
    const adresse = validerHote(corps.adresse);
    const port = lirePort(corps.port || 443);
    const statut = lireStatut(corps.statut);
    const securite = lireSecuriteSimple(corps.securite);
    const sni = nettoyerSniOptionnel(corps.sni);
    const utilisateurSsh = nettoyerTexte(corps.utilisateur_ssh, 2, 80, "Le nom d'utilisateur SSH");
    const secretChiffre = protegerSecret(corps.mot_de_passe);
    const payloadPerso = nettoyerPayload(corps.payload_perso, false);

    const id = crypto.randomUUID();
    db.prepare(
      "INSERT INTO serveurs (id, nom, adresse, pays, protocole, type_protocole, port, statut, date_creation, " +
        "transport, securite, sni, source, utilisateur_ssh, secret_chiffre, payload_perso) " +
        "VALUES (?, ?, ?, ?, 'SSH', 'ssh', ?, ?, ?, 'SSH', ?, ?, 'custom_ssh', ?, ?, ?)"
    ).run(
      id,
      nom,
      adresse,
      pays,
      port,
      statut,
      new Date().toISOString(),
      securite,
      sni,
      utilisateurSsh,
      secretChiffre,
      payloadPerso
    );

    ecrireHistorique("creation_serveur_ssh", "Serveur Custom SSH ajoute : " + nom + " (port " + port + ").");
    res.status(201).json({
      succes: true,
      message: "Serveur Custom SSH enregistre.",
      serveur: lireServeur(id)
    });
  }));

  router.put("/:id/statut", gerer((req, res) => {
    const id = String(req.params.id || "");
    if (!id || id.length > 100) throw new ErreurValidation("Identifiant invalide.");
    const statut = lireStatut((req.body || {}).statut);
    const serveur = db.prepare("SELECT id, nom FROM serveurs WHERE id = ?").get(id);
    if (!serveur) throw new ErreurValidation("Serveur introuvable.", 404);
    db.prepare("UPDATE serveurs SET statut = ? WHERE id = ?").run(statut, id);
    ecrireHistorique("statut_serveur", "Serveur " + serveur.nom + " : statut " + statut + ".");
    res.json({ succes: true, serveur: lireServeur(id) });
  }));

  migrer();

  return {
    router,
    outils: {
      migrer,
      lireDomaines,
      ecrireDomaines,
      analyserLienVless,
      lireServeur,
      protegerSecret,
      nettoyerPayload
    }
  };
}

module.exports = creerServeursAvances;
`;

const API_MOBILE_JS = `"use strict";

// KJVPN - API Publique Mobile (Android)
// Monte sur /api/public :
// - POST /api/public/jetons/activer   (active un appareil via jeton KJVPN-... et renvoie une cle appareil)
// - POST /api/public/appareil/statut  (verifie quota, expiration et renvoie serveurs + services autorises)

const crypto = require("node:crypto");
const express = require("express");
const rateLimit = require("express-rate-limit");

function sha256(valeur) {
  return crypto.createHash("sha256").update(String(valeur)).digest("hex");
}

function creerApiMobile(db) {
  if (!db) throw new Error("api-mobile : base de donnees manquante.");

  // Ajout idempotent des colonnes de liaison mobile sur appareils
  const colonnes = db.prepare("PRAGMA table_info(appareils)").all().map((c) => c.name);
  if (!colonnes.includes("cle_mobile_hash")) {
    db.exec("ALTER TABLE appareils ADD COLUMN cle_mobile_hash TEXT");
  }
  if (!colonnes.includes("derniere_activite")) {
    db.exec("ALTER TABLE appareils ADD COLUMN derniere_activite TEXT");
  }

  const limiterActivation = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { erreur: "Trop de tentatives d'activation. Reessayez plus tard." }
  });

  const limiterStatut = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { erreur: "Limite de requetes atteinte. Patientez quelques instants." }
  });

  function chargerConfigActive() {
    const serveurs = db
      .prepare(
        "SELECT id, nom, adresse, pays, protocole, type_protocole, port, transport, securite, " +
          "sni, host_ws, chemin, service_name, flow, pbk, sid, spx, fp, " +
          "plage_ports_udp, obfs_udp " +
          "FROM serveurs WHERE statut = 'actif' ORDER BY nom ASC"
      )
      .all();

    let services = [];
    try {
      services = db
        .prepare(
          "SELECT id, nom, protocole, reseau_vise, description " +
            "FROM services_vpn WHERE statut = 'actif' ORDER BY par_defaut DESC, nom ASC"
        )
        .all();
    } catch {
      services = [];
    }
    return { serveurs, services };
  }

  function lireAbonnementClient(clientId) {
    return db
      .prepare(
        "SELECT a.id, a.quota_restant, a.expiration, a.statut, f.nom AS forfait_nom " +
          "FROM abonnements a LEFT JOIN forfaits f ON f.id = a.forfait_id " +
          "WHERE a.client_id = ? ORDER BY a.expiration DESC LIMIT 1"
      )
      .get(clientId);
  }

  const router = express.Router();

  // POST /api/public/jetons/activer
  // Body : { jeton: "KJVPN-...", appareil_uid?: string, nom_appareil?: string }
  router.post("/jetons/activer", limiterActivation, (req, res) => {
    try {
      const jetonBrut = typeof req.body?.jeton === "string" ? req.body.jeton.trim().toUpperCase() : "";
      if (!jetonBrut || !jetonBrut.startsWith("KJVPN-") || jetonBrut.length < 16) {
        return res.status(400).json({ erreur: "Format de jeton KJVPN invalide." });
      }

      const empreinte = sha256(jetonBrut);
      const maintenantIso = new Date().toISOString();

      const resultat = db.transaction(() => {
        const jeton = db
          .prepare(
            "SELECT j.id, j.appareil_id, j.statut, j.date_expiration, " +
              "a.client_id, a.nom AS appareil_nom, a.statut AS appareil_statut, " +
              "c.nom AS client_nom, c.statut AS client_statut " +
              "FROM jetons_activation j " +
              "INNER JOIN appareils a ON a.id = j.appareil_id " +
              "INNER JOIN clients c ON c.id = a.client_id " +
              "WHERE j.empreinte = ?"
          )
          .get(empreinte);

        if (!jeton) return { code: 404, erreur: "Jeton introuvable ou deja expire." };
        if (jeton.statut !== "disponible") {
          return { code: 409, erreur: "Ce jeton a deja ete utilise ou revoque." };
        }
        if (Date.parse(jeton.date_expiration) <= Date.now()) {
          return { code: 410, erreur: "Ce jeton d'activation a expire." };
        }
        if (jeton.appareil_statut !== "autorise" || String(jeton.client_statut).toLowerCase() !== "actif") {
          return { code: 403, erreur: "Cet appareil ou ce client est suspendu." };
        }

        const cleMobile = "kjd_" + crypto.randomBytes(24).toString("hex");
        const cleMobileHash = sha256(cleMobile);

        db.prepare(
          "UPDATE jetons_activation SET statut = 'utilise', date_utilisation = ? WHERE id = ? AND statut = 'disponible'"
        ).run(maintenantIso, jeton.id);

        const nomMaj =
          typeof req.body?.nom_appareil === "string" && req.body.nom_appareil.trim().length >= 2
            ? req.body.nom_appareil.trim().slice(0, 60)
            : jeton.appareil_nom;

        db.prepare(
          "UPDATE appareils SET cle_mobile_hash = ?, nom = ?, derniere_activite = ? WHERE id = ?"
        ).run(cleMobileHash, nomMaj, maintenantIso, jeton.appareil_id);

        const abonnement = lireAbonnementClient(jeton.client_id);
        return { code: 200, jeton, cleMobile, nomMaj, abonnement };
      })();

      if (resultat.erreur) {
        return res.status(resultat.code).json({ erreur: resultat.erreur });
      }

      const { serveurs, services } = chargerConfigActive();
      const abo = resultat.abonnement;
      const aboActif =
        abo &&
        abo.statut === "actif" &&
        Number(abo.quota_restant) > 0 &&
        Date.parse(abo.expiration) > Date.now();

      res.json({
        succes: true,
        cle_appareil: resultat.cleMobile,
        appareil: {
          id: resultat.jeton.appareil_id,
          nom: resultat.nomMaj
        },
        client: {
          nom: resultat.jeton.client_nom
        },
        abonnement: abo
          ? {
              actif: Boolean(aboActif),
              forfait: abo.forfait_nom || "Standard",
              quota_restant_go: Number(abo.quota_restant) || 0,
              expiration: abo.expiration
            }
          : null,
        services_vpn: aboActif ? services : [],
        serveurs: aboActif ? serveurs : []
      });
    } catch (erreur) {
      console.error("[api-mobile] activation :", erreur && erreur.message);
      res.status(500).json({ erreur: "Erreur lors de l'activation." });
    }
  });

  function extraireCleAppareil(req) {
    const authHeader = req.get("authorization") || "";
    return authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : typeof req.body?.cle_appareil === "string"
      ? req.body.cle_appareil.trim()
      : "";
  }

  function deduireOctetsAbonnement(clientId, octetsTotal) {
    const goADeduire = octetsTotal / (1024 * 1024 * 1024);
    if (!(goADeduire > 0)) return lireAbonnementClient(clientId);
    return db.transaction(() => {
      const abo = db
        .prepare(
          "SELECT id, quota_restant, statut, expiration FROM abonnements " +
            "WHERE client_id = ? ORDER BY expiration DESC LIMIT 1"
        )
        .get(clientId);
      if (!abo) return null;
      const restant = Math.max(0, Number((Number(abo.quota_restant || 0) - goADeduire).toFixed(6)));
      const prochainStatut = restant <= 0 ? "epuise" : abo.statut;
      db.prepare("UPDATE abonnements SET quota_restant = ?, statut = ? WHERE id = ?").run(
        restant,
        prochainStatut,
        abo.id
      );
      return lireAbonnementClient(clientId);
    })();
  }

  function formaterAbonnement(abo, autorise) {
    if (!abo) return null;
    const msLeft = Date.parse(abo.expiration) - Date.now();
    const joursRestants = Number.isFinite(msLeft) ? Math.max(0, Math.ceil(msLeft / 86400000)) : 0;
    const restant = Number(abo.quota_restant) || 0;
    const total = Number(abo.quota_total || abo.quota_initial || restant) || restant;
    const actif = Boolean(autorise && abo.statut === "actif" && restant > 0 && msLeft > 0);
    return {
      actif,
      forfait: abo.forfait_nom || "Standard",
      quota_restant_go: restant,
      quota_total_go: total,
      expiration: abo.expiration,
      jours_restants: joursRestants
    };
  }

  // POST /api/public/appareil/statut
  // Header Authorization: Bearer <cle_appareil> (ou body { cle_appareil })
  router.post("/appareil/statut", limiterStatut, (req, res) => {
    try {
      const cleBrute = extraireCleAppareil(req);
      if (!cleBrute || !cleBrute.startsWith("kjd_")) {
        return res.status(401).json({ erreur: "Cle appareil manquante ou invalide." });
      }

      const appareil = db
        .prepare(
          "SELECT a.id, a.nom, a.statut AS appareil_statut, a.client_id, " +
            "c.nom AS client_nom, c.statut AS client_statut " +
            "FROM appareils a INNER JOIN clients c ON c.id = a.client_id " +
            "WHERE a.cle_mobile_hash = ?"
        )
        .get(sha256(cleBrute));

      if (!appareil) {
        return res.status(401).json({ erreur: "Appareil non reconnu." });
      }

      db.prepare("UPDATE appareils SET derniere_activite = ? WHERE id = ?").run(
        new Date().toISOString(),
        appareil.id
      );

      const autorise =
        appareil.appareil_statut === "autorise" &&
        String(appareil.client_statut).toLowerCase() === "actif";
      const abo = lireAbonnementClient(appareil.client_id);
      const aboFormate = formaterAbonnement(abo, autorise);
      const aboActif = Boolean(aboFormate && aboFormate.actif);

      const { serveurs, services } = aboActif ? chargerConfigActive() : { serveurs: [], services: [] };

      res.json({
        succes: true,
        autorise,
        appareil_id: appareil.id,
        client_nom: appareil.client_nom,
        client: { nom: appareil.client_nom },
        abonnement: aboFormate,
        services,
        services_vpn: services,
        serveurs
      });
    } catch (erreur) {
      console.error("[api-mobile] statut :", erreur && erreur.message);
      res.status(500).json({ erreur: "Impossible de verifier le statut." });
    }
  });

  // POST /api/public/appareil/conso
  // Remonte les octets consommes (delta TrafficStats Android pour UDP ZiVPN / secours)
  router.post("/appareil/conso", limiterStatut, (req, res) => {
    try {
      const cleBrute = extraireCleAppareil(req);
      if (!cleBrute || !cleBrute.startsWith("kjd_")) {
        return res.status(401).json({ erreur: "Cle appareil manquante ou invalide." });
      }
      const rx = Number(req.body?.octets_recus ?? 0);
      const tx = Number(req.body?.octets_envoyes ?? 0);
      const MAX_REPORT = 2 * 1024 * 1024 * 1024; // 2 Go max par rapport pour limiter les abus
      if (
        !Number.isFinite(rx) || !Number.isFinite(tx) ||
        rx < 0 || tx < 0 ||
        rx + tx > MAX_REPORT
      ) {
        return res.status(400).json({ erreur: "Valeur de consommation invalide." });
      }

      const appareil = db
        .prepare("SELECT id, client_id, statut FROM appareils WHERE cle_mobile_hash = ?")
        .get(sha256(cleBrute));
      if (!appareil) return res.status(401).json({ erreur: "Appareil non reconnu." });

      const aboMaj = deduireOctetsAbonnement(appareil.client_id, Math.floor(rx + tx));
      const aboFormate = formaterAbonnement(aboMaj, appareil.statut === "autorise");

      res.json({
        succes: true,
        abonnement: aboFormate
      });
    } catch (erreur) {
      console.error("[api-mobile] conso :", erreur && erreur.message);
      res.status(500).json({ erreur: "Impossible de mettre a jour la consommation." });
    }
  });

  // POST /api/public/vouchers/utiliser
  // Reabonnement direct par code voucher depuis l'ecran "Se reabonner" de l'app Android
  router.post("/vouchers/utiliser", limiterActivation, (req, res) => {
    try {
      const cleBrute = extraireCleAppareil(req);
      if (!cleBrute || !cleBrute.startsWith("kjd_")) {
        return res.status(401).json({ erreur: "Cle appareil manquante ou invalide." });
      }
      const code = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";
      if (!code || code.length < 6 || code.length > 40) {
        return res.status(400).json({ erreur: "Code voucher invalide." });
      }

      const resultat = db.transaction(() => {
        const appareil = db
          .prepare("SELECT id, client_id FROM appareils WHERE cle_mobile_hash = ?")
          .get(sha256(cleBrute));
        if (!appareil) return { code: 401, erreur: "Appareil non reconnu." };

        const voucher = db
          .prepare("SELECT id, volume_go, duree_jours, statut FROM vouchers WHERE upper(code) = ?")
          .get(code);
        if (!voucher) return { code: 404, erreur: "Code voucher introuvable." };
        if (voucher.statut !== "disponible") {
          return { code: 409, erreur: "Ce voucher a deja ete utilise." };
        }

        const now = Date.now();
        const abo = db
          .prepare(
            "SELECT id, quota_restant, expiration FROM abonnements " +
              "WHERE client_id = ? ORDER BY expiration DESC LIMIT 1"
          )
          .get(appareil.client_id);
        const addGo = Number(voucher.volume_go) || 0;
        const addMs = (Number(voucher.duree_jours) || 30) * 86400000;

        if (!abo) {
          return {
            code: 409,
            erreur: "Aucun abonnement associe a ce compte. Contactez votre revendeur."
          };
        }
        const baseExp = Math.max(now, Date.parse(abo.expiration) || now);
        const nextExp = new Date(baseExp + addMs).toISOString();
        const nextQuota = Number(((Number(abo.quota_restant) || 0) + addGo).toFixed(2));
        db.prepare(
          "UPDATE abonnements SET quota_restant = ?, expiration = ?, statut = 'actif' WHERE id = ?"
        ).run(nextQuota, nextExp, abo.id);

        db.prepare(
          "UPDATE vouchers SET statut = 'utilise', date_utilisation = ? WHERE id = ? AND statut = 'disponible'"
        ).run(new Date(now).toISOString(), voucher.id);

        return {
          code: 200,
          message: "+" + addGo + " Go et +" + (Number(voucher.duree_jours) || 30) + " jours ajoutes.",
          abonnement: formaterAbonnement(lireAbonnementClient(appareil.client_id), true)
        };
      })();

      if (resultat.erreur) {
        return res.status(resultat.code).json({ erreur: resultat.erreur });
      }
      res.json({ succes: true, message: resultat.message, abonnement: resultat.abonnement });
    } catch (erreur) {
      console.error("[api-mobile] voucher :", erreur && erreur.message);
      res.status(500).json({ erreur: "Impossible d'utiliser ce voucher." });
    }
  });

  // POST /api/public/interne/quota
  // Route serveur-a-serveur pour l'agent VPS (Xray Stats / proxy SSH-Payload)
  // Requiert en-tete X-Metrics-Key === process.env.METRICS_KEY
  router.post("/interne/quota", (req, res) => {
    const expected = process.env.METRICS_KEY || "";
    if (expected.length < 16) {
      return res.status(503).json({ erreur: "METRICS_KEY non configuree sur le serveur." });
    }
    const provided = String(req.get("x-metrics-key") || "");
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ erreur: "Cle metrique invalide." });
    }

    const clientId = typeof req.body?.client_id === "string" ? req.body.client_id.trim() : "";
    const octets = Number(req.body?.octets_total ?? 0);
    if (!clientId || !Number.isFinite(octets) || octets < 0) {
      return res.status(400).json({ erreur: "Parametres client_id / octets_total invalides." });
    }

    try {
      const aboMaj = deduireOctetsAbonnement(clientId, Math.floor(octets));
      if (!aboMaj) return res.status(404).json({ erreur: "Abonnement introuvable." });
      res.json({
        succes: true,
        abonnement: formaterAbonnement(aboMaj, true)
      });
    } catch (erreur) {
      console.error("[api-mobile] interne/quota :", erreur && erreur.message);
      res.status(500).json({ erreur: "Echec de deduction du quota." });
    }
  });

  return { router };
}

module.exports = creerApiMobile;
`;

const ENV_EXAMPLE = `# Copier vers .env sur le VPS (ne jamais publier .env)
NODE_ENV=production
PORT=3001
HOST=127.0.0.1

# Generez un secret de 64 caracteres hexadecimaux :
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
SESSION_SECRET=

# Origines autorisees pour le panel web (separees par virgule)
CORS_ORIGIN=https://admin.kjfbtech.xyz

# Politique cookie (lax si meme domaine via Nginx HTTPS, none si sous-domaines separes)
COOKIE_SAMESITE=lax

# Cle AES-256-GCM pour chiffrer les mots de passe UDP (ZiVPN) et SSH en base :
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
CREDENTIALS_KEY=

# Cle serveur-a-serveur pour l'agent de quotas VPS (/api/public/interne/quota) :
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
METRICS_KEY=

# Chemin optionnel vers la base SQLite existante
DB_PATH=./kjvpn.db
`;

const QUOTA_AGENT_PY = `#!/usr/bin/env python3
"""
KJVPN — Agent VPS de remontee des quotas Go (VLESS Xray Stats API)
A executer via cron toutes les 2 minutes :
  */2 * * * * KJVPN_API=https://api.kjfbtech.xyz METRICS_KEY=... /usr/bin/python3 /opt/kjvpn-quota-agent.py
"""
import json
import os
import subprocess
import urllib.request

API_URL = os.environ.get("KJVPN_API", "").rstrip("/")
METRICS_KEY = os.environ.get("METRICS_KEY", "")
XRAY_API = os.environ.get("XRAY_API", "127.0.0.1:10085")


def query_xray_stats():
    out = subprocess.check_output(
        ["xray", "api", "statsquery", f"--server={XRAY_API}", "--pattern=user>>>", "--reset"],
        text=True,
        timeout=10,
    )
    data = json.loads(out)
    totals = {}
    for item in data.get("stat", []):
        name = item.get("name", "")
        parts = name.split(">>>")
        if len(parts) == 4 and parts[0] == "user" and parts[2] == "traffic":
            client_id = parts[1]
            totals[client_id] = totals.get(client_id, 0) + int(item.get("value", 0))
    return totals


def send_usage(client_id: str, octets_total: int) -> None:
    if not API_URL.startswith("https://") or not METRICS_KEY or octets_total <= 0:
        return
    req = urllib.request.Request(
        f"{API_URL}/api/public/interne/quota",
        data=json.dumps({"client_id": client_id, "octets_total": octets_total}).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-Metrics-Key": METRICS_KEY,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        resp.read()


if __name__ == "__main__":
    if not API_URL or not METRICS_KEY:
        raise SystemExit("Definissez KJVPN_API (https://...) et METRICS_KEY.")
    for cid, total_bytes in query_xray_stats().items():
        if total_bytes > 0:
            send_usage(cid, total_bytes)
`;

const NGINX_CONF = `# /etc/nginx/sites-available/kjvpn-api.conf
server {
    listen 80;
    server_name api.kjfbtech.xyz;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.kjfbtech.xyz;

    ssl_certificate     /etc/letsencrypt/live/api.kjfbtech.xyz/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.kjfbtech.xyz/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
`;

const DEPLOY_MD = `# Deploiement du patch backend KJVPN

1. **Sauvegarde prealable** : faites une copie de \`server.js\`, \`serveurs-avances.js\` et \`kjvpn.db\`.
2. **Remplacez / ajoutez les fichiers** dans le dossier backend Node.js :
   - \`server.js\` (lecture de \`PORT\`, \`CORS_ORIGIN\`, \`SESSION_SECRET\`, \`NODE_ENV\`, cookie securise et montage de \`api-mobile.js\`)
   - \`serveurs-avances.js\` (support **VLESS** gRPC/REALITY + **SNI/Host WS libres**, **UDP ZiVPN**, **Custom Payload** et **Custom SSH**)
   - \`api-mobile.js\` (routes publiques rate-limitees pour l'app Android, sans exposition de secrets)
    - \`.env\` (copie de \`.env.example\` avec \`SESSION_SECRET\`, \`CREDENTIALS_KEY\` et \`METRICS_KEY\` generes aleatoirement)
    - \`kjvpn-quota-agent.py\` (agent cron Python pour remonter la consommation Xray Stats API)
3. **Routes serveurs multi-protocoles (Super Admin uniquement)** :
   - \`POST /vless\` & \`POST /vless/analyser\` (TCP / WebSocket / gRPC, SNI & Host WS libres)
   - \`POST /udp\` (modele ZiVPN : serveur, port, mot de passe, plage de ports, obfs)
   - \`POST /payload\` (serveur, port, payload personnalise, SNI optionnel)
   - \`POST /ssh\` (IP/domaine VPS, port 80/443/8080, utilisateur, mot de passe, payload optionnel)
4. **Demarrage sur VPS avec PM2** (port \`3001\` en local derriere Nginx) :
   \`\`\`bash
   set -a; source .env; set +a
   pm2 start server.js --name kjvpn-api --update-env
   pm2 save
   \`\`\`
   > **Important si Xray tourne deja sur le port \`443/tcp\`** : ne lancez pas un second serveur directement sur \`443/tcp\`. Placez Nginx sur \`443/tcp\` en reverse-proxy (API sur \`127.0.0.1:3001\` et Xray WebSocket sur un port local comme \`127.0.0.1:10000\`), ou hebergez l'API sur un second VPS.
5. **Endpoints Android & quotas disponibles** :
   - \`POST /api/public/jetons/activer\` : \`{ "jeton": "KJVPN-...", "nom_appareil": "Samsung A15" }\`
   - \`POST /api/public/appareil/statut\` : en-tete \`Authorization: Bearer <cle_appareil>\`
   - \`POST /api/public/appareil/conso\` : remontee de delta \`TrafficStats\` (\`octets_recus\`, \`octets_envoyes\`, plafond 2 Go/rapport)
   - \`POST /api/public/vouchers/utiliser\` : reabonnement direct par code voucher (\`{ "code": "..." }\`, authentifie par \`Bearer <cle_appareil>\`)
   - \`POST /api/public/interne/quota\` : remontee serveur-a-serveur depuis \`kjvpn-quota-agent.py\` (en-tete \`X-Metrics-Key\`, desactivee en \`503\` si \`METRICS_KEY\` est absente)
6. **Agent cron de quotas Xray (VLESS)** :
   \`\`\`bash
   cp kjvpn-quota-agent.py /opt/kjvpn-quota-agent.py
   chmod +x /opt/kjvpn-quota-agent.py
   # Ajoutez via crontab -e (toutes les 2 minutes) :
   */2 * * * * KJVPN_API=https://api.kjfbtech.xyz METRICS_KEY=VOTRE_CLE /usr/bin/python3 /opt/kjvpn-quota-agent.py
   \`\`\`
7. **Note chiffrement** : definissez \`CREDENTIALS_KEY\` dans \`.env\` pour chiffrer les mots de passe UDP/SSH en AES-256-GCM. Sans cette variable, un hash scrypt sale est stocke (aucun mot de passe en clair en base).
`;

const STANDALONE_SERVER_JS = `"use strict";
const express = require("express");
const cors = require("cors");
const session = require("express-session");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const crypto = require("node:crypto");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || "127.0.0.1";
const IS_PROD = process.env.NODE_ENV === "production";
const COOKIE_SECURE = IS_PROD && process.env.COOKIE_SECURE !== "false";
const ORIGINS = (process.env.CORS_ORIGIN || "http://localhost:5173,http://localhost:3000")
  .split(",").map((o) => o.trim().replace(/\\/+$/, "")).filter(Boolean);
const SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32
  ? process.env.SESSION_SECRET : crypto.randomBytes(32).toString("hex");

const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");
const safeEq = (a, b) => {
  const ba = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};
const hashPassword = (pwd) => {
  const salt = crypto.randomBytes(16).toString("hex");
  return "scrypt$" + salt + "$" + crypto.scryptSync(pwd, salt, 32).toString("hex");
};
const verifyPassword = (pwd, stored) => {
  if (typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  return safeEq(crypto.scryptSync(pwd, parts[1], 32).toString("hex"), parts[2]);
};
const protectSecret = (raw) => {
  const cle = process.env.CREDENTIALS_KEY || "";
  if (cle.length >= 16) {
    const key = crypto.createHash("sha256").update(cle).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const enc = Buffer.concat([cipher.update(String(raw), "utf8"), cipher.final()]);
    return "aes256gcm$" + iv.toString("hex") + "$" + cipher.getAuthTag().toString("hex") + "$" + enc.toString("hex");
  }
  return hashPassword(String(raw));
};

const db = new Database(process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(__dirname, "kjvpn.db"));
db.pragma("foreign_keys = ON");
db.pragma("journal_mode = WAL");

db.exec(\`
  CREATE TABLE IF NOT EXISTS utilisateurs (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, mot_de_passe_hash TEXT NOT NULL,
    nom TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'super_admin', date_creation TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY, nom TEXT NOT NULL, telephone TEXT DEFAULT '',
    statut TEXT DEFAULT 'actif', date_creation TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS forfaits (
    id TEXT PRIMARY KEY, nom TEXT NOT NULL, volume REAL NOT NULL, duree INTEGER NOT NULL, prix INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS abonnements (
    id TEXT PRIMARY KEY, client_id TEXT NOT NULL, forfait_id TEXT,
    quota_total REAL DEFAULT 0, quota_restant REAL DEFAULT 0, expiration TEXT, statut TEXT DEFAULT 'actif',
    FOREIGN KEY (client_id) REFERENCES clients(id), FOREIGN KEY (forfait_id) REFERENCES forfaits(id)
  );
  CREATE TABLE IF NOT EXISTS appareils (
    id TEXT PRIMARY KEY, client_id TEXT NOT NULL, nom TEXT NOT NULL,
    statut TEXT DEFAULT 'autorise', cle_mobile_hash TEXT, appareil_uid TEXT, derniere_activite TEXT,
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (client_id) REFERENCES clients(id)
  );
  CREATE TABLE IF NOT EXISTS jetons_activation (
    id TEXT PRIMARY KEY, appareil_id TEXT NOT NULL, empreinte TEXT UNIQUE NOT NULL,
    statut TEXT DEFAULT 'disponible', date_expiration TEXT NOT NULL, date_utilisation TEXT,
    FOREIGN KEY (appareil_id) REFERENCES appareils(id)
  );
  CREATE TABLE IF NOT EXISTS vouchers (
    id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, volume_go REAL NOT NULL,
    duree_jours INTEGER NOT NULL DEFAULT 30, statut TEXT DEFAULT 'disponible',
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP, date_utilisation TEXT
  );
  CREATE TABLE IF NOT EXISTS serveurs (
    id TEXT PRIMARY KEY, nom TEXT NOT NULL, adresse TEXT NOT NULL, pays TEXT DEFAULT 'Global',
    protocole TEXT NOT NULL, type_protocole TEXT, port INTEGER NOT NULL, statut TEXT DEFAULT 'actif',
    transport TEXT, securite TEXT, sni TEXT, host_ws TEXT, chemin TEXT, service_name TEXT,
    flow TEXT, pbk TEXT, sid TEXT, spx TEXT, fp TEXT, plage_ports_udp TEXT, obfs_udp TEXT,
    payload_perso TEXT, utilisateur_ssh TEXT, secret_chiffre TEXT, date_creation TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS services_vpn (
    id TEXT PRIMARY KEY, nom TEXT NOT NULL, protocole TEXT DEFAULT 'vless',
    reseau_vise TEXT DEFAULT 'General', description TEXT DEFAULT '',
    par_defaut INTEGER DEFAULT 0, statut TEXT DEFAULT 'actif'
  );
  CREATE TABLE IF NOT EXISTS historique (
    id TEXT PRIMARY KEY, client_id TEXT, operation TEXT NOT NULL,
    description TEXT, date_creation TEXT DEFAULT CURRENT_TIMESTAMP
  );
\`);

if (process.argv.includes("--init-admin")) {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const pwd = process.env.ADMIN_PASSWORD || "";
  if (!email.includes("@") || pwd.length < 8) {
    console.error("Definissez ADMIN_EMAIL et ADMIN_PASSWORD (min 8 car.).");
    process.exit(1);
  }
  const exists = db.prepare("SELECT id FROM utilisateurs WHERE email = ?").get(email);
  if (exists) {
    db.prepare("UPDATE utilisateurs SET mot_de_passe_hash = ? WHERE id = ?").run(hashPassword(pwd), exists.id);
    console.log("Mot de passe administrateur mis a jour.");
  } else {
    db.prepare("INSERT INTO utilisateurs (id, email, mot_de_passe_hash, nom, role) VALUES (?, ?, ?, ?, 'super_admin')")
      .run(crypto.randomUUID(), email, hashPassword(pwd), "Admin KJVPN");
    console.log("Compte administrateur cree.");
  }
  process.exit(0);
}

const app = express();
if (IS_PROD) app.set("trust proxy", 1);
app.use(cors({ origin: (o, cb) => (!o || ORIGINS.includes(o) ? cb(null, true) : cb(null, false)), credentials: true }));
app.use(express.json({ limit: "256kb" }));
app.use(session({
  name: "kjvpn.sid", secret: SESSION_SECRET, resave: false, saveUninitialized: false, proxy: IS_PROD,
  cookie: { httpOnly: true, secure: COOKIE_SECURE, sameSite: process.env.COOKIE_SAMESITE || "lax", maxAge: 8 * 3600 * 1000 }
}));

const limAct = rateLimit({ windowMs: 15 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false });
const limSt = rateLimit({ windowMs: 5 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });

const logHist = (cid, op, desc) =>
  db.prepare("INSERT INTO historique (id, client_id, operation, description) VALUES (?, ?, ?, ?)").run(crypto.randomUUID(), cid, op, desc);
const readSub = (cid) =>
  db.prepare("SELECT a.*, f.nom AS forfait_nom FROM abonnements a LEFT JOIN forfaits f ON f.id = a.forfait_id WHERE a.client_id = ? ORDER BY a.expiration DESC LIMIT 1").get(cid);
const fmtSub = (abo, ok) => {
  if (!abo) return null;
  const ms = Date.parse(abo.expiration) - Date.now();
  const rest = Number(abo.quota_restant) || 0;
  const tot = Number(abo.quota_total) || rest;
  return {
    actif: Boolean(ok && abo.statut === "actif" && rest > 0 && ms > 0),
    forfait: abo.forfait_nom || "Standard",
    quota_restant_go: rest, quota_total_go: tot,
    expiration: abo.expiration,
    jours_restants: Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 86400000)) : 0
  };
};
const deductBytes = (cid, bytes) => {
  const go = bytes / (1024 * 1024 * 1024);
  if (!(go > 0)) return readSub(cid);
  return db.transaction(() => {
    const a = db.prepare("SELECT id, quota_restant, statut FROM abonnements WHERE client_id = ? ORDER BY expiration DESC LIMIT 1").get(cid);
    if (!a) return null;
    const next = Math.max(0, Number(((Number(a.quota_restant) || 0) - go).toFixed(6)));
    db.prepare("UPDATE abonnements SET quota_restant = ?, statut = ? WHERE id = ?").run(next, next <= 0 ? "epuise" : a.statut, a.id);
    return readSub(cid);
  })();
};
const bearer = (req) => {
  const h = req.get("authorization") || "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : String(req.body?.cle_appareil || "").trim();
};
const activeCfg = () => ({
  serveurs: db.prepare("SELECT id, nom, adresse, pays, protocole, type_protocole, port, transport, securite, sni, host_ws, chemin, service_name, flow, pbk, sid, spx, fp, plage_ports_udp, obfs_udp FROM serveurs WHERE statut = 'actif' ORDER BY nom ASC").all(),
  services: db.prepare("SELECT id, nom, protocole, reseau_vise, description FROM services_vpn WHERE statut = 'actif' ORDER BY par_defaut DESC, nom ASC").all()
});
const requireAdmin = (req, res, next) =>
  req.session?.user?.role === "super_admin" ? next() : res.status(401).json({ erreur: "Authentification requise." });

app.get("/", (req, res) => res.json({ application: "KJVPN", mode: "standalone", statut: "OK" }));

// Public mobile & quota routes
app.post("/api/public/jetons/activer", limAct, (req, res) => {
  const raw = typeof req.body?.jeton === "string" ? req.body.jeton.trim().toUpperCase() : "";
  const uid = typeof req.body?.appareil_uid === "string" ? req.body.appareil_uid.trim().toUpperCase().slice(0, 64) : "";
  if (!raw.startsWith("KJVPN-") || raw.length < 16) return res.status(400).json({ erreur: "Format de jeton invalide." });
  const r = db.transaction(() => {
    try { db.exec("ALTER TABLE appareils ADD COLUMN appareil_uid TEXT"); } catch {}
    const j = db.prepare("SELECT j.*, a.client_id, a.nom AS appareil_nom, a.statut AS appareil_statut, a.appareil_uid AS appareil_uid_actuel, c.nom AS client_nom, c.statut AS client_statut FROM jetons_activation j INNER JOIN appareils a ON a.id = j.appareil_id INNER JOIN clients c ON c.id = a.client_id WHERE j.empreinte = ?").get(sha256(raw));
    if (!j) return { code: 404, erreur: "Jeton introuvable." };
    if (j.statut !== "disponible") return { code: 409, erreur: "Jeton deja utilise." };
    if (Date.parse(j.date_expiration) <= Date.now()) return { code: 410, erreur: "Jeton expire." };
    if (j.appareil_statut !== "autorise" || j.client_statut !== "actif") return { code: 403, erreur: "Compte ou appareil suspendu." };
    if (j.appareil_uid_actuel && uid && j.appareil_uid_actuel !== uid) return { code: 403, erreur: "Cet acces est deja lie a un autre telephone." };
    const cle = "kjd_" + crypto.randomBytes(24).toString("hex");
    const now = new Date().toISOString();
    const nom = typeof req.body?.nom_appareil === "string" && req.body.nom_appareil.trim().length >= 2 ? req.body.nom_appareil.trim().slice(0, 60) : j.appareil_nom;
    db.prepare("UPDATE jetons_activation SET statut = 'utilise', date_utilisation = ? WHERE id = ? AND statut = 'disponible'").run(now, j.id);
    db.prepare("UPDATE appareils SET cle_mobile_hash = ?, nom = ?, appareil_uid = COALESCE(appareil_uid, NULLIF(?, '')), derniere_activite = ? WHERE id = ?").run(sha256(cle), nom, uid, now, j.appareil_id);
    return { code: 200, cle, nom, j, abo: readSub(j.client_id) };
  })();
  if (r.erreur) return res.status(r.code).json({ erreur: r.erreur });
  const sub = fmtSub(r.abo, true);
  const cfg = sub?.actif ? activeCfg() : { serveurs: [], services: [] };
  res.json({ succes: true, cle_appareil: r.cle, appareil: { id: r.j.appareil_id, nom: r.nom }, client: { nom: r.j.client_nom }, client_nom: r.j.client_nom, appareil_id: r.j.appareil_id, abonnement: sub, services: cfg.services, services_vpn: cfg.services, serveurs: cfg.serveurs });
});

app.post("/api/public/appareil/statut", limSt, (req, res) => {
  const cle = bearer(req);
  if (!cle.startsWith("kjd_")) return res.status(401).json({ erreur: "Cle appareil invalide." });
  const a = db.prepare("SELECT a.id, a.statut AS ast, a.client_id, c.nom AS cnom, c.statut AS cst FROM appareils a INNER JOIN clients c ON c.id = a.client_id WHERE a.cle_mobile_hash = ?").get(sha256(cle));
  if (!a) return res.status(401).json({ erreur: "Appareil non reconnu." });
  db.prepare("UPDATE appareils SET derniere_activite = ? WHERE id = ?").run(new Date().toISOString(), a.id);
  const ok = a.ast === "autorise" && a.cst === "actif";
  const sub = fmtSub(readSub(a.client_id), ok);
  const cfg = sub?.actif ? activeCfg() : { serveurs: [], services: [] };
  res.json({ succes: true, autorise: ok, appareil_id: a.id, client_nom: a.cnom, client: { nom: a.cnom }, abonnement: sub, services: cfg.services, services_vpn: cfg.services, serveurs: cfg.serveurs });
});

app.post("/api/public/appareil/conso", limSt, (req, res) => {
  const cle = bearer(req);
  if (!cle.startsWith("kjd_")) return res.status(401).json({ erreur: "Cle appareil invalide." });
  const rx = Number(req.body?.octets_recus ?? 0);
  const tx = Number(req.body?.octets_envoyes ?? 0);
  if (!Number.isFinite(rx) || !Number.isFinite(tx) || rx < 0 || tx < 0 || rx + tx > 2 * 1024 * 1024 * 1024) return res.status(400).json({ erreur: "Valeur invalide." });
  const a = db.prepare("SELECT client_id, statut FROM appareils WHERE cle_mobile_hash = ?").get(sha256(cle));
  if (!a) return res.status(401).json({ erreur: "Appareil non reconnu." });
  res.json({ succes: true, abonnement: fmtSub(deductBytes(a.client_id, Math.floor(rx + tx)), a.statut === "autorise") });
});

app.post("/api/public/vouchers/utiliser", limAct, (req, res) => {
  const cle = bearer(req);
  if (!cle.startsWith("kjd_")) return res.status(401).json({ erreur: "Cle appareil invalide." });
  const code = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";
  if (code.length < 6 || code.length > 40) return res.status(400).json({ erreur: "Code invalide." });
  const r = db.transaction(() => {
    const a = db.prepare("SELECT client_id FROM appareils WHERE cle_mobile_hash = ?").get(sha256(cle));
    if (!a) return { code: 401, erreur: "Appareil non reconnu." };
    const v = db.prepare("SELECT * FROM vouchers WHERE upper(code) = ?").get(code);
    if (!v) return { code: 404, erreur: "Voucher introuvable." };
    if (v.statut !== "disponible") return { code: 409, erreur: "Voucher deja utilise." };
    const abo = db.prepare("SELECT * FROM abonnements WHERE client_id = ? ORDER BY expiration DESC LIMIT 1").get(a.client_id);
    if (!abo) return { code: 409, erreur: "Aucun abonnement associe a ce compte." };
    const now = Date.now();
    const nextExp = new Date(Math.max(now, Date.parse(abo.expiration) || now) + (Number(v.duree_jours) || 30) * 86400000).toISOString();
    const nextQuota = Number(((Number(abo.quota_restant) || 0) + (Number(v.volume_go) || 0)).toFixed(2));
    db.prepare("UPDATE abonnements SET quota_restant = ?, quota_total = MAX(quota_total, ?), expiration = ?, statut = 'actif' WHERE id = ?").run(nextQuota, nextQuota, nextExp, abo.id);
    db.prepare("UPDATE vouchers SET statut = 'utilise', date_utilisation = ? WHERE id = ? AND statut = 'disponible'").run(new Date(now).toISOString(), v.id);
    return { code: 200, message: "+" + v.volume_go + " Go et +" + v.duree_jours + " jours ajoutes.", abonnement: fmtSub(readSub(a.client_id), true) };
  })();
  return r.erreur ? res.status(r.code).json({ erreur: r.erreur }) : res.json({ succes: true, message: r.message, abonnement: r.abonnement });
});

app.post("/api/public/interne/quota", (req, res) => {
  const expected = process.env.METRICS_KEY || "";
  if (expected.length < 16) return res.status(503).json({ erreur: "METRICS_KEY non configuree." });
  if (!safeEq(req.get("x-metrics-key"), expected)) return res.status(401).json({ erreur: "Cle metrique invalide." });
  const cid = String(req.body?.client_id || "").trim();
  const oct = Number(req.body?.octets_total ?? 0);
  if (!cid || !Number.isFinite(oct) || oct < 0) return res.status(400).json({ erreur: "Parametres invalides." });
  const abo = deductBytes(cid, Math.floor(oct));
  if (!abo) return res.status(404).json({ erreur: "Abonnement introuvable." });
  res.json({ succes: true, abonnement: fmtSub(abo, true) });
});

// Auth routes
app.post("/api/auth/login", limAct, (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const pwd = String(req.body?.mot_de_passe || req.body?.password || "");
  const u = db.prepare("SELECT * FROM utilisateurs WHERE email = ?").get(email);
  if (!u || !verifyPassword(pwd, u.mot_de_passe_hash)) return res.status(401).json({ erreur: "Identifiants invalides." });
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ erreur: "Erreur de session." });
    req.session.user = { id: u.id, email: u.email, nom: u.nom, role: u.role };
    res.json({ succes: true, utilisateur: req.session.user });
  });
});
app.post("/api/auth/logout", (req, res) => req.session.destroy(() => res.json({ succes: true })));
app.get("/api/auth/me", (req, res) => req.session?.user ? res.json({ utilisateur: req.session.user }) : res.status(401).json({ erreur: "Non connecte." }));

// Admin CRUD
app.use("/api", (req, res, next) => req.path.startsWith("/public/") || req.path.startsWith("/auth/") ? next() : requireAdmin(req, res, next));
app.get("/api/stats", (req, res) => res.json({
  clients: db.prepare("SELECT COUNT(*) n FROM clients").get().n,
  abonnements_actifs: db.prepare("SELECT COUNT(*) n FROM abonnements WHERE statut = 'actif'").get().n,
  appareils: db.prepare("SELECT COUNT(*) n FROM appareils").get().n,
  serveurs: db.prepare("SELECT COUNT(*) n FROM serveurs").get().n,
  vouchers: db.prepare("SELECT COUNT(*) n FROM vouchers").get().n
}));
app.get("/api/clients", (req, res) => res.json(db.prepare("SELECT * FROM clients ORDER BY date_creation DESC").all()));
app.post("/api/clients", (req, res) => {
  const nom = String(req.body?.nom || "").trim();
  if (!nom) return res.status(400).json({ erreur: "Nom obligatoire." });
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO clients (id, nom, telephone) VALUES (?, ?, ?)").run(id, nom, String(req.body?.telephone || "").trim());
  logHist(id, "creation_client", "Client " + nom);
  res.status(201).json(db.prepare("SELECT * FROM clients WHERE id = ?").get(id));
});
app.get("/api/abonnements", (req, res) => res.json(db.prepare("SELECT * FROM abonnements ORDER BY expiration DESC").all()));
app.post("/api/abonnements", (req, res) => {
  const { client_id, quota_go, duree_jours } = req.body || {};
  const q = Number(quota_go); const d = Number(duree_jours) || 30;
  if (!client_id || !(q > 0)) return res.status(400).json({ erreur: "Parametres invalides." });
  const id = crypto.randomUUID();
  const exp = new Date(Date.now() + d * 86400000).toISOString();
  db.prepare("INSERT INTO abonnements (id, client_id, quota_total, quota_restant, expiration, statut) VALUES (?, ?, ?, ?, ?, 'actif')").run(id, client_id, q, q, exp);
  res.status(201).json(db.prepare("SELECT * FROM abonnements WHERE id = ?").get(id));
});
app.get("/api/appareils", (req, res) => res.json(db.prepare("SELECT id, client_id, nom, statut, derniere_activite, date_creation FROM appareils").all()));
app.post("/api/appareils", (req, res) => {
  const { client_id, nom } = req.body || {};
  if (!client_id || !String(nom || "").trim()) return res.status(400).json({ erreur: "Parametres invalides." });
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO appareils (id, client_id, nom) VALUES (?, ?, ?)").run(id, client_id, String(nom).trim());
  res.status(201).json(db.prepare("SELECT id, client_id, nom, statut FROM appareils WHERE id = ?").get(id));
});
app.post("/api/jetons", (req, res) => {
  const { appareil_id, validite_heures } = req.body || {};
  if (!appareil_id) return res.status(400).json({ erreur: "appareil_id requis." });
  const seg = () => crypto.randomBytes(2).toString("hex").toUpperCase();
  const jeton = "KJVPN-" + seg() + "-" + seg() + "-" + seg();
  const exp = new Date(Date.now() + (Number(validite_heures) || 72) * 3600000).toISOString();
  db.prepare("INSERT INTO jetons_activation (id, appareil_id, empreinte, date_expiration) VALUES (?, ?, ?, ?)").run(crypto.randomUUID(), appareil_id, sha256(jeton), exp);
  res.status(201).json({ jeton, expiration: exp });
});
app.get("/api/vouchers", (req, res) => res.json(db.prepare("SELECT * FROM vouchers ORDER BY date_creation DESC").all()));
app.post("/api/vouchers", (req, res) => {
  const q = Math.min(Math.max(Number(req.body?.quantite) || 1, 1), 100);
  const go = Number(req.body?.volume_go); const d = Number(req.body?.duree_jours) || 30;
  if (!(go > 0)) return res.status(400).json({ erreur: "volume_go invalide." });
  const codes = [];
  db.transaction(() => {
    for (let i = 0; i < q; i++) {
      const code = "KJ-" + crypto.randomBytes(4).toString("hex").toUpperCase();
      db.prepare("INSERT INTO vouchers (id, code, volume_go, duree_jours) VALUES (?, ?, ?, ?)").run(crypto.randomUUID(), code, go, d);
      codes.push(code);
    }
  })();
  res.status(201).json({ codes });
});
app.get("/api/serveurs", (req, res) => res.json(db.prepare("SELECT id, nom, adresse, pays, protocole, type_protocole, port, statut, transport, securite, sni, host_ws, chemin, plage_ports_udp, obfs_udp, payload_perso, utilisateur_ssh, CASE WHEN secret_chiffre IS NOT NULL AND secret_chiffre != '' THEN 1 ELSE 0 END AS mot_de_passe_configure FROM serveurs ORDER BY date_creation DESC").all()));
app.post("/api/serveurs", (req, res) => {
  const b = req.body || {};
  if (!b.nom || !b.adresse || !b.protocole || !b.port) return res.status(400).json({ erreur: "Champs serveur requis." });
  const id = crypto.randomUUID();
  const secret = b.mot_de_passe ? protectSecret(b.mot_de_passe) : null;
  db.prepare("INSERT INTO serveurs (id, nom, adresse, pays, protocole, type_protocole, port, transport, securite, sni, host_ws, chemin, plage_ports_udp, obfs_udp, payload_perso, utilisateur_ssh, secret_chiffre) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, String(b.nom).trim(), String(b.adresse).trim(), b.pays || "Global", b.protocole, b.type_protocole || String(b.protocole).toLowerCase(), Number(b.port), b.transport || null, b.securite || null, b.sni || null, b.host_ws || null, b.chemin || null, b.plage_ports_udp || null, b.obfs_udp || null, b.payload_perso || null, b.utilisateur_ssh || null, secret);
  res.status(201).json({ id, succes: true });
});
app.get("/api/services-vpn", (req, res) => res.json(db.prepare("SELECT * FROM services_vpn ORDER BY par_defaut DESC, nom ASC").all()));
app.get("/api/historique", (req, res) => res.json(db.prepare("SELECT * FROM historique ORDER BY date_creation DESC LIMIT 100").all()));

app.listen(PORT, HOST, () => console.log("[KJVPN] API autonome sur http://" + HOST + ":" + PORT));
`;

const WS_PROXY_PACKAGE_JSON = `{
  "name": "ws-to-ws-proxy",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "ws": "^8.18.0"
  }
}
`;

const WS_PROXY_SERVER_JS = `import http from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';

// Relais WebSocket bidirectionnel transparent vers Xray (aucun UUID requis ni stocké ici)
const PORT = Number(process.env.PORT || 3000);
const TARGET_WS = process.env.TARGET_WS || 'wss://kjvpn.kjfbtech.xyz:443/vless';
const TARGET_HOST = process.env.TARGET_HOST || 'kjvpn.kjfbtech.xyz';
const ALLOWED_PATH = process.env.ALLOWED_PATH || '/vless';
// Mettre ALLOW_INSECURE_TLS=true uniquement si Xray utilise un certificat auto-signé (ex. ws.batch.com)
const ALLOW_INSECURE_TLS = process.env.ALLOW_INSECURE_TLS === 'true';

const MAX_PENDING_MESSAGES = 128;
const MAX_PENDING_BYTES = 2 * 1024 * 1024; // 2 Mo max en file d'attente par connexion
const HEARTBEAT_MS = 30_000;

function safeCloseCode(code) {
  if (typeof code !== 'number') return 1000;
  if (
    code === 1000 ||
    (code >= 1001 && code <= 1003) ||
    (code >= 1007 && code <= 1011) ||
    (code >= 3000 && code <= 4999)
  ) {
    return code;
  }
  return 1000;
}

function safeCloseReason(reason) {
  if (!reason) return '';
  return Buffer.from(String(reason)).subarray(0, 120).toString('utf8');
}

function closeQuietly(ws, code = 1000, reason = '') {
  if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
    try {
      ws.close(safeCloseCode(code), safeCloseReason(reason));
    } catch {
      ws.terminate();
    }
  }
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  if (pathname === '/' || pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'ws-to-ws-proxy' }));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    socket.write('HTTP/1.1 400 Bad Request\\r\\n\\r\\n');
    socket.destroy();
    return;
  }

  if (pathname !== ALLOWED_PATH) {
    socket.write('HTTP/1.1 404 Not Found\\r\\n\\r\\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (clientWs) => {
    wss.emit('connection', clientWs, req);
  });
});

wss.on('connection', (clientWs) => {
  clientWs.isAlive = true;
  clientWs.on('pong', () => {
    clientWs.isAlive = true;
  });

  const pending = [];
  let pendingBytes = 0;
  let closed = false;

  const upstreamWs = new WebSocket(TARGET_WS, {
    headers: {
      Host: TARGET_HOST,
    },
    servername: TARGET_HOST,
    rejectUnauthorized: !ALLOW_INSECURE_TLS,
    perMessageDeflate: false,
  });

  const cleanup = (origin, code, reason) => {
    if (closed) return;
    closed = true;
    pending.length = 0;
    pendingBytes = 0;
    if (origin !== 'client') closeQuietly(clientWs, code, reason);
    if (origin !== 'upstream') closeQuietly(upstreamWs, code, reason);
  };

  upstreamWs.on('open', () => {
    while (pending.length > 0 && upstreamWs.readyState === WebSocket.OPEN) {
      const item = pending.shift();
      upstreamWs.send(item.data, { binary: item.isBinary });
    }
    pendingBytes = 0;
  });

  clientWs.on('message', (data, isBinary) => {
    if (upstreamWs.readyState === WebSocket.OPEN) {
      upstreamWs.send(data, { binary: isBinary });
      return;
    }

    if (upstreamWs.readyState === WebSocket.CONNECTING) {
      const size = Buffer.isBuffer(data) ? data.length : Buffer.byteLength(data);
      if (pending.length >= MAX_PENDING_MESSAGES || pendingBytes + size > MAX_PENDING_BYTES) {
        cleanup('both', 1013, 'Queue limit reached');
        return;
      }
      pending.push({ data, isBinary });
      pendingBytes += size;
    }
  });

  upstreamWs.on('message', (data, isBinary) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(data, { binary: isBinary });
    }
  });

  clientWs.on('close', (code, reason) => cleanup('client', code, reason));
  upstreamWs.on('close', (code, reason) => cleanup('upstream', code, reason));

  clientWs.on('error', () => cleanup('client', 1011, 'Client socket error'));
  upstreamWs.on('error', () => cleanup('upstream', 1011, 'Upstream socket error'));
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);

wss.on('close', () => {
  clearInterval(heartbeat);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    \`ws-to-ws-proxy actif sur :\${PORT} (\${ALLOWED_PATH} -> \${TARGET_WS}, Host: \${TARGET_HOST})\`
  );
});

function shutdown() {
  clearInterval(heartbeat);
  for (const ws of wss.clients) {
    closeQuietly(ws, 1001, 'Server shutting down');
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
`;

export const KJVPN_BACKEND_PATCH_FILES: BackendPatchFile[] = [
  {
    id: 'server',
    filename: 'server.js',
    description: 'Configuration .env, CORS dynamique, sessions stables, proxy HTTPS et montage API mobile',
    content: SERVER_JS,
  },
  {
    id: 'standalone-server',
    filename: 'standalone-server.js',
    description: 'Backend API KJVPN tout-en-un (autonome, SQLite, auth scrypt, jetons, vouchers, quotas et 4 protocoles)',
    content: STANDALONE_SERVER_JS,
  },
  {
    id: 'serveurs-avances',
    filename: 'serveurs-avances.js',
    description: 'Support gRPC + REALITY et SNI/Host WS libres sans restriction de domaine (UUID non stocké)',
    content: SERVEURS_AVANCES_JS,
  },
  {
    id: 'api-mobile',
    filename: 'api-mobile.js',
    description: 'Routes publiques rate-limitées pour activation par jeton KJVPN et suivi de quota Android',
    content: API_MOBILE_JS,
  },
  {
    id: 'ws-proxy-pkg',
    filename: 'ws-to-ws-proxy/package.json',
    description: 'Relais VLESS WS-to-WS autonome (module ws, démarrage npm start — dossier séparé à déployer ailleurs)',
    content: WS_PROXY_PACKAGE_JSON,
  },
  {
    id: 'ws-proxy-server',
    filename: 'ws-to-ws-proxy/server.js',
    description: 'Relais WebSocket bidirectionnel transparent vers kjvpn.kjfbtech.xyz:443/vless (sans UUID, option ALLOW_INSECURE_TLS=true)',
    content: WS_PROXY_SERVER_JS,
  },
  {
    id: 'env',
    filename: '.env.example',
    description: 'Variables d’environnement sans secret (à copier vers .env sur le VPS)',
    content: ENV_EXAMPLE,
  },
  {
    id: 'nginx',
    filename: 'nginx-kjvpn.conf',
    description: 'Reverse proxy HTTPS Nginx prêt pour api.kjfbtech.xyz',
    content: NGINX_CONF,
  },
  {
    id: 'quota-agent',
    filename: 'kjvpn-quota-agent.py',
    description: 'Agent Python cron pour remonter les Go consommés (Xray Stats API) vers le backend KJVPN',
    content: QUOTA_AGENT_PY,
  },
  {
    id: 'deploy',
    filename: 'DEPLOY.md',
    description: 'Guide rapide d’installation et de redémarrage PM2',
    content: DEPLOY_MD,
  },
];

export async function downloadKjvpnBackendPatchZip(): Promise<void> {
  const zip = new JSZip();
  for (const file of KJVPN_BACKEND_PATCH_FILES) {
    zip.file(file.filename, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kjvpn-backend-patch.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
