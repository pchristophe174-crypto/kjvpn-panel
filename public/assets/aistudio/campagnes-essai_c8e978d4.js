const express = require("express");
const crypto = require("node:crypto");

const ALPHABET_CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MESSAGE_CODE_INVALIDE = "Code invalide ou expiré.";

class ErreurMetier extends Error {
  constructor(message, statutHttp = 400) {
    super(message);
    this.statutHttp = statutHttp;
  }
}

function genererCode() {
  const octets = crypto.randomBytes(15);
  let texte = "";
  for (let i = 0; i < 15; i++) {
    texte += ALPHABET_CODE[octets[i] & 31];
    if (i % 5 === 4 && i < 14) texte += "-";
  }
  return "KJVPN-E-" + texte;
}

function compacter(code) {
  return String(code === null || code === undefined ? "" : code)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function arrondi(n) {
  return Math.round(Number(n) * 1000) / 1000;
}

function entierStrict(valeur, min, max, nom) {
  const n = Number(valeur);
  if (valeur === "" || valeur === null || valeur === undefined || !Number.isInteger(n) || n < min || n > max) {
    throw new ErreurMetier(nom + " : un nombre entier entre " + min + " et " + max + " est attendu.");
  }
  return n;
}

function creerLimiteur(max, fenetreMs) {
  const table = new Map();
  function recents(cle) {
    const limite = Date.now() - fenetreMs;
    const liste = (table.get(cle) || []).filter((t) => t > limite);
    if (liste.length) table.set(cle, liste);
    else table.delete(cle);
    return liste;
  }
  return {
    bloque: (cle) => recents(cle).length >= max,
    noter: (cle) => {
      const liste = recents(cle);
      liste.push(Date.now());
      table.set(cle, liste);
    },
    purger: () => {
      Array.from(table.keys()).forEach((cle) => recents(cle));
    },
  };
}

function statutCampagne(l) {
  if (l.statut === "annulee") return "annulee";
  const limite = Date.parse(l.date_limite);
  if (!Number.isNaN(limite) && limite <= Date.now()) return "expiree";
  if (l.nb_codes > 0 && l.activations >= l.plafond_total) return "epuisee";
  return "active";
}

function statutCodeRevendeur(l) {
  if (l.statut_campagne === "annulee" || l.statut === "annule") return "annulee";
  const limite = Date.parse(l.date_limite);
  if (!Number.isNaN(limite) && limite <= Date.now()) return "expiree";
  if (l.activations >= l.plafond) return "epuisee";
  return "active";
}

function creerCampagnesEssai(db, authentification) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS campagnes_essai (
      id TEXT PRIMARY KEY,
      nom TEXT NOT NULL,
      quantite_go REAL NOT NULL CHECK (quantite_go > 0),
      duree_heures INTEGER NOT NULL CHECK (duree_heures BETWEEN 1 AND 2160),
      date_limite TEXT NOT NULL,
      plafond_par_revendeur INTEGER NOT NULL CHECK (plafond_par_revendeur BETWEEN 1 AND 500),
      statut TEXT NOT NULL DEFAULT 'active' CHECK (statut IN ('active','annulee')),
      date_creation TEXT NOT NULL,
      date_annulation TEXT
    );
    CREATE TABLE IF NOT EXISTS codes_campagne (
      id TEXT PRIMARY KEY,
      campagne_id TEXT NOT NULL,
      revendeur_id TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      code_compact TEXT NOT NULL UNIQUE,
      plafond INTEGER NOT NULL,
      activations INTEGER NOT NULL DEFAULT 0,
      statut TEXT NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif','annule')),
      date_creation TEXT NOT NULL,
      UNIQUE (campagne_id, revendeur_id)
    );
    CREATE TABLE IF NOT EXISTS activations_essai (
      id TEXT PRIMARY KEY,
      campagne_id TEXT NOT NULL,
      code_id TEXT NOT NULL,
      revendeur_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      appareil_id TEXT NOT NULL,
      abonnement_id TEXT NOT NULL,
      empreinte_appareil TEXT NOT NULL UNIQUE,
      appareil_nom TEXT,
      quantite_go REAL NOT NULL,
      duree_heures INTEGER NOT NULL,
      date_activation TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_codes_campagne_revendeur ON codes_campagne(revendeur_id);
    CREATE INDEX IF NOT EXISTS idx_activations_essai_campagne ON activations_essai(campagne_id);
  `);

  function ecrireHistorique(clientId, operation, description) {
    try {
      const colonnes = db.prepare("PRAGMA table_info(historique)").all();
      const colId = colonnes.find((c) => c.name === "id");
      const champs = ["client_id", "operation", "description"];
      const valeurs = [clientId, operation, description];
      if (colId && !/INT/i.test(colId.type || "")) {
        champs.unshift("id");
        valeurs.unshift(crypto.randomUUID());
      }
      db.prepare(
        "INSERT INTO historique (" + champs.join(", ") + ") VALUES (" + champs.map(() => "?").join(", ") + ")"
      ).run(...valeurs);
    } catch (erreur) {
      console.log("Historique non écrit :", erreur.message);
    }
  }

  function statutActifAbonnement() {
    const ligne = db
      .prepare("SELECT statut FROM abonnements WHERE lower(statut) IN ('actif','active') LIMIT 1")
      .get();
    return ligne ? ligne.statut : "actif";
  }

  function creerCodePour(campagneId, revendeurId, plafond) {
    for (let essai = 0; essai < 20; essai++) {
      const code = genererCode();
      const compact = compacter(code);
      if (db.prepare("SELECT 1 FROM codes_campagne WHERE code_compact = ?").get(compact)) continue;
      db.prepare(
        `INSERT INTO codes_campagne
           (id, campagne_id, revendeur_id, code, code_compact, plafond, activations, statut, date_creation)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'actif', ?)`
      ).run(crypto.randomUUID(), campagneId, revendeurId, code, compact, plafond, new Date().toISOString());
      return code;
    }
    throw new ErreurMetier("Impossible de générer un code unique.", 500);
  }

  const creerCampagne = db.transaction((donnees) => {
    const go = Number(String(donnees.go === undefined || donnees.go === null ? "" : donnees.go).replace(",", "."));
    if (!Number.isFinite(go) || go <= 0 || go > 1000) {
      throw new ErreurMetier("Nombre de Go : une valeur entre 0,001 et 1000 est attendue.");
    }
    const goArrondi = arrondi(go);
    if (goArrondi <= 0) throw new ErreurMetier("Nombre de Go trop petit.");

    const dureeHeures = entierStrict(donnees.duree_heures, 1, 2160, "Durée du forfait (heures)");
    const plafond = entierStrict(donnees.plafond_par_revendeur, 1, 500, "Plafond par revendeur");

    const limite = new Date(donnees.date_limite);
    if (Number.isNaN(limite.getTime())) throw new ErreurMetier("Date limite du code invalide.");
    const maintenant = Date.now();
    if (limite.getTime() <= maintenant + 60000) throw new ErreurMetier("La date limite doit être dans le futur.");
    if (limite.getTime() > maintenant + 366 * 86400000) {
      throw new ErreurMetier("La date limite ne peut pas dépasser 1 an.");
    }

    let nom = String(donnees.nom || "").trim();
    if (nom.length > 60) throw new ErreurMetier("Nom de la campagne : 60 caractères maximum.");
    if (!nom) nom = "Campagne du " + new Date().toLocaleDateString("fr-FR");

    const revendeurs = db
      .prepare("SELECT id, identifiant FROM utilisateurs WHERE role = 'revendeur' AND lower(statut) = 'actif' ORDER BY identifiant")
      .all();
    if (revendeurs.length === 0) throw new ErreurMetier("Aucun revendeur actif pour recevoir la campagne.", 409);

    const campagneId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO campagnes_essai
         (id, nom, quantite_go, duree_heures, date_limite, plafond_par_revendeur, statut, date_creation)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
    ).run(campagneId, nom, goArrondi, dureeHeures, limite.toISOString(), plafond, new Date().toISOString());

    const codes = revendeurs.map((r) => ({
      revendeur_id: r.id,
      revendeur_identifiant: r.identifiant,
      code: creerCodePour(campagneId, r.id, plafond),
    }));

    return {
      campagne_id: campagneId,
      nom,
      quantite_go: goArrondi,
      duree_heures: dureeHeures,
      date_limite: limite.toISOString(),
      plafond_par_revendeur: plafond,
      exposition_max_go: arrondi(revendeurs.length * plafond * goArrondi),
      codes,
    };
  });

  const annulerCampagne = db.transaction((campagneId) => {
    const c = db.prepare("SELECT * FROM campagnes_essai WHERE id = ?").get(String(campagneId || ""));
    if (!c) throw new ErreurMetier("Campagne introuvable.", 404);
    if (c.statut === "annulee") throw new ErreurMetier("Cette campagne est déjà annulée.", 409);
    db.prepare("UPDATE campagnes_essai SET statut = 'annulee', date_annulation = ? WHERE id = ?").run(
      new Date().toISOString(),
      c.id
    );
    db.prepare("UPDATE codes_campagne SET statut = 'annule' WHERE campagne_id = ?").run(c.id);
    return { id: c.id, nom: c.nom };
  });

  const activer = db.transaction((donnees) => {
    const maintenant = new Date();

    const compact = compacter(donnees.code);
    if (compact.length < 10 || compact.length > 60) throw new ErreurMetier(MESSAGE_CODE_INVALIDE, 404);

    const identifiant = String(donnees.appareil_identifiant === undefined || donnees.appareil_identifiant === null ? "" : donnees.appareil_identifiant).trim();
    if (!/^[A-Za-z0-9._:\-]{6,100}$/.test(identifiant)) {
      throw new ErreurMetier("Identifiant d'appareil invalide (6 à 100 caractères : lettres, chiffres, . _ : -).");
    }
    let nomAppareil = String(donnees.appareil_nom === undefined || donnees.appareil_nom === null ? "" : donnees.appareil_nom)
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 100);
    if (!nomAppareil) nomAppareil = "Appareil " + identifiant.slice(-4).toUpperCase();

    const ligne = db
      .prepare(
        `SELECT k.id, k.campagne_id, k.revendeur_id, k.plafond, k.activations, k.statut AS statut_code,
                c.nom AS nom_campagne, c.statut AS statut_campagne, c.quantite_go, c.duree_heures, c.date_limite,
                u.statut AS statut_revendeur
         FROM codes_campagne k
         JOIN campagnes_essai c ON c.id = k.campagne_id
         LEFT JOIN utilisateurs u ON u.id = k.revendeur_id
         WHERE k.code_compact = ?`
      )
      .get(compact);

    if (!ligne || ligne.statut_code !== "actif" || ligne.statut_campagne !== "active") {
      throw new ErreurMetier(MESSAGE_CODE_INVALIDE, 404);
    }
    const limite = Date.parse(ligne.date_limite);
    if (Number.isNaN(limite) || limite <= maintenant.getTime()) throw new ErreurMetier(MESSAGE_CODE_INVALIDE, 404);
    if (!ligne.statut_revendeur || String(ligne.statut_revendeur).toLowerCase() !== "actif") {
      throw new ErreurMetier(MESSAGE_CODE_INVALIDE, 404);
    }
    if (ligne.activations >= ligne.plafond) {
      throw new ErreurMetier("Le nombre maximal d'essais gratuits de ce code est atteint.", 409);
    }

    const empreinte = crypto.createHash("sha256").update(identifiant.toLowerCase()).digest("hex");
    if (db.prepare("SELECT 1 FROM activations_essai WHERE empreinte_appareil = ?").get(empreinte)) {
      throw new ErreurMetier("Cet appareil a déjà bénéficié d'un essai gratuit.", 409);
    }
    if (db.prepare("SELECT 1 FROM appareils WHERE lower(identifiant) = ?").get(identifiant.toLowerCase())) {
      throw new ErreurMetier("Cet appareil est déjà enregistré chez un revendeur : demande-lui un jeton d'activation.", 409);
    }

    const dateIso = maintenant.toISOString();
    const expiration = new Date(maintenant.getTime() + ligne.duree_heures * 3600 * 1000).toISOString();
    const clientId = crypto.randomUUID();
    const appareilId = crypto.randomUUID();
    const abonnementId = crypto.randomUUID();

    db.prepare(
      "INSERT INTO clients (id, nom, telephone, statut, date_creation, revendeur_id) VALUES (?, ?, '', 'Actif', ?, ?)"
    ).run(clientId, nomAppareil, dateIso, ligne.revendeur_id);

    db.prepare(
      "INSERT INTO appareils (id, client_id, nom, identifiant, statut, date_creation) VALUES (?, ?, ?, ?, 'autorise', ?)"
    ).run(appareilId, clientId, nomAppareil, identifiant, dateIso);

    db.prepare(
      "INSERT INTO abonnements (id, client_id, forfait_id, quota_restant, expiration, statut) VALUES (?, ?, NULL, ?, ?, ?)"
    ).run(abonnementId, clientId, ligne.quantite_go, expiration, statutActifAbonnement());

    db.prepare(
      `INSERT INTO activations_essai
         (id, campagne_id, code_id, revendeur_id, client_id, appareil_id, abonnement_id,
          empreinte_appareil, appareil_nom, quantite_go, duree_heures, date_activation)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      ligne.campagne_id,
      ligne.id,
      ligne.revendeur_id,
      clientId,
      appareilId,
      abonnementId,
      empreinte,
      nomAppareil,
      ligne.quantite_go,
      ligne.duree_heures,
      dateIso
    );

    const maj = db
      .prepare("UPDATE codes_campagne SET activations = activations + 1 WHERE id = ? AND activations < plafond")
      .run(ligne.id);
    if (maj.changes !== 1) {
      throw new ErreurMetier("Le nombre maximal d'essais gratuits de ce code est atteint.", 409);
    }

    ecrireHistorique(
      clientId,
      "Essai gratuit",
      "Campagne « " + ligne.nom_campagne + " » : " + ligne.quantite_go + " Go pendant " + ligne.duree_heures + " h (activation depuis l'application)."
    );

    return {
      client_id: clientId,
      appareil_id: appareilId,
      abonnement_id: abonnementId,
      revendeur_id: ligne.revendeur_id,
      quantite_go: ligne.quantite_go,
      duree_heures: ligne.duree_heures,
      expiration,
    };
  });

  const listerPourRevendeur = db.transaction((revendeurId) => {
    const u = db.prepare("SELECT id, role, statut FROM utilisateurs WHERE id = ?").get(String(revendeurId || ""));
    if (!u || u.role !== "revendeur") throw new ErreurMetier("Revendeur introuvable.", 404);

    if (String(u.statut).toLowerCase() === "actif") {
      const manquantes = db
        .prepare(
          `SELECT c.id, c.plafond_par_revendeur
           FROM campagnes_essai c
           WHERE c.statut = 'active' AND c.date_limite > ?
             AND NOT EXISTS (SELECT 1 FROM codes_campagne k WHERE k.campagne_id = c.id AND k.revendeur_id = ?)`
        )
        .all(new Date().toISOString(), u.id);
      manquantes.forEach((c) => creerCodePour(c.id, u.id, c.plafond_par_revendeur));
    }

    const lignes = db
      .prepare(
        `SELECT k.id, k.campagne_id, k.code, k.plafond, k.activations, k.statut,
                c.nom, c.quantite_go, c.duree_heures, c.date_limite, c.statut AS statut_campagne,
                c.date_creation AS date_campagne
         FROM codes_campagne k
         JOIN campagnes_essai c ON c.id = k.campagne_id
         WHERE k.revendeur_id = ?
         ORDER BY c.date_creation DESC, c.rowid DESC
         LIMIT 100`
      )
      .all(u.id);

    return lignes.map((l) => ({
      campagne_id: l.campagne_id,
      nom: l.nom,
      code: l.code,
      quantite_go: l.quantite_go,
      duree_heures: l.duree_heures,
      date_limite: l.date_limite,
      date_creation: l.date_campagne,
      plafond: l.plafond,
      activations: l.activations,
      restant: Math.max(0, l.plafond - l.activations),
      statut: statutCodeRevendeur(l),
    }));
  });

  function reponseErreur(res, erreur) {
    if (erreur instanceof ErreurMetier) {
      return res.status(erreur.statutHttp).json({ succes: false, erreur: erreur.message });
    }
    console.error("Erreur campagnes essai :", erreur);
    return res.status(500).json({ succes: false, erreur: "Erreur interne du serveur." });
  }

  // ---------- Route publique (application) ----------
  const publique = express.Router();
  const limiteEchecs = creerLimiteur(10, 3600000);
  const limiteSucces = creerLimiteur(20, 3600000);
  setInterval(() => {
    limiteEchecs.purger();
    limiteSucces.purger();
  }, 600000).unref();

  publique.post("/activer", (req, res) => {
    const ip = String(req.ip || "inconnue");
    if (limiteEchecs.bloque(ip) || limiteSucces.bloque(ip)) {
      return res.status(429).json({ succes: false, erreur: "Trop de tentatives. Réessaie dans une heure." });
    }
    try {
      const r = activer(req.body || {});
      limiteSucces.noter(ip);
      res.json({
        succes: true,
        message: "Essai gratuit activé.",
        essai: {
          appareil_id: r.appareil_id,
          quantite_go: r.quantite_go,
          duree_heures: r.duree_heures,
          expiration: r.expiration,
        },
      });
    } catch (erreur) {
      if (erreur instanceof ErreurMetier) limiteEchecs.noter(ip);
      reponseErreur(res, erreur);
    }
  });

  // ---------- Super Admin ----------
  const superAdmin = express.Router();
  superAdmin.use(authentification.exigerSuperAdmin);

  superAdmin.get("/", (req, res) => {
    try {
      const lignes = db
        .prepare(
          `SELECT c.*,
                  (SELECT COUNT(*) FROM codes_campagne k WHERE k.campagne_id = c.id) AS nb_codes,
                  (SELECT COALESCE(SUM(k.activations), 0) FROM codes_campagne k WHERE k.campagne_id = c.id) AS activations,
                  (SELECT COALESCE(SUM(k.plafond), 0) FROM codes_campagne k WHERE k.campagne_id = c.id) AS plafond_total
           FROM campagnes_essai c
           ORDER BY c.date_creation DESC, c.rowid DESC
           LIMIT 200`
        )
        .all();
      const campagnes = lignes.map((l) => ({
        id: l.id,
        nom: l.nom,
        quantite_go: l.quantite_go,
        duree_heures: l.duree_heures,
        date_limite: l.date_limite,
        plafond_par_revendeur: l.plafond_par_revendeur,
        statut: statutCampagne(l),
        date_creation: l.date_creation,
        date_annulation: l.date_annulation,
        nb_revendeurs: l.nb_codes,
        activations: l.activations,
        plafond_total: l.plafond_total,
        go_offerts: arrondi(l.activations * l.quantite_go),
        exposition_max_go: arrondi(l.plafond_total * l.quantite_go),
      }));
      const nbRevendeursActifs = db
        .prepare("SELECT COUNT(*) AS n FROM utilisateurs WHERE role = 'revendeur' AND lower(statut) = 'actif'")
        .get().n;
      res.json({
        succes: true,
        statistiques: {
          campagnes_actives: campagnes.filter((c) => c.statut === "active").length,
          activations_total: campagnes.reduce((t, c) => t + c.activations, 0),
          go_offerts: arrondi(campagnes.reduce((t, c) => t + c.go_offerts, 0)),
          nb_revendeurs_actifs: nbRevendeursActifs,
        },
        campagnes,
      });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  superAdmin.get("/:id", (req, res) => {
    try {
      const c = db.prepare("SELECT * FROM campagnes_essai WHERE id = ?").get(String(req.params.id));
      if (!c) throw new ErreurMetier("Campagne introuvable.", 404);
      const codes = db
        .prepare(
          `SELECT k.id, k.revendeur_id, u.identifiant AS revendeur_identifiant, k.code, k.plafond, k.activations, k.statut
           FROM codes_campagne k
           LEFT JOIN utilisateurs u ON u.id = k.revendeur_id
           WHERE k.campagne_id = ?
           ORDER BY u.identifiant`
        )
        .all(c.id);
      const activations = db
        .prepare(
          `SELECT a.id, a.revendeur_id, u.identifiant AS revendeur_identifiant, a.client_id,
                  cl.nom AS client_nom, a.appareil_nom, a.date_activation
           FROM activations_essai a
           LEFT JOIN utilisateurs u ON u.id = a.revendeur_id
           LEFT JOIN clients cl ON cl.id = a.client_id
           WHERE a.campagne_id = ?
           ORDER BY a.date_activation DESC
           LIMIT 500`
        )
        .all(c.id);
      res.json({ succes: true, campagne: c, codes, activations });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  superAdmin.post("/", (req, res) => {
    try {
      res.status(201).json({ succes: true, campagne: creerCampagne(req.body || {}) });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  superAdmin.post("/:id/annuler", (req, res) => {
    try {
      res.json({ succes: true, campagne: annulerCampagne(req.params.id) });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  // ---------- Revendeur ----------
  const revendeur = express.Router();
  revendeur.use(authentification.exigerConnexion);
  revendeur.use((req, res, next) => {
    if (!req.utilisateur || req.utilisateur.role !== "revendeur") {
      return res.status(403).json({ succes: false, erreur: "Accès réservé aux revendeurs." });
    }
    next();
  });

  revendeur.get("/", (req, res) => {
    try {
      const campagnes = listerPourRevendeur(req.utilisateur.id);
      res.json({
        succes: true,
        statistiques: {
          campagnes_actives: campagnes.filter((c) => c.statut === "active").length,
          essais_actives: campagnes.reduce((t, c) => t + c.activations, 0),
        },
        campagnes,
      });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  return {
    superAdmin,
    revendeur,
    publique,
    outils: { creerCampagne, annulerCampagne, activer, listerPourRevendeur, creerLimiteur, compacter, ErreurMetier },
  };
}

module.exports = creerCampagnesEssai;