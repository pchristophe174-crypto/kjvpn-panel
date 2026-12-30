const express = require("express");
const crypto = require("node:crypto");

const ALPHABET_CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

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
  return "KJVPN-V-" + texte;
}

function entierStrict(valeur, min, max, nom) {
  const n = Number(valeur);
  if (valeur === "" || valeur === null || valeur === undefined || !Number.isInteger(n) || n < min || n > max) {
    throw new ErreurMetier(nom + " : un nombre entier entre " + min + " et " + max + " est attendu.");
  }
  return n;
}

function statutAffiche(v) {
  if (v.statut === "disponible") {
    const limite = Date.parse(v.date_limite);
    if (!Number.isNaN(limite) && limite <= Date.now()) return "expire";
  }
  return v.statut;
}

function formater(v) {
  return {
    id: v.id,
    code: v.code,
    lot_id: v.lot_id,
    lot_nom: v.lot_nom,
    revendeur_id: v.revendeur_id,
    revendeur_identifiant: v.revendeur_identifiant || null,
    quantite_go: v.quantite_go,
    duree_heures: v.duree_heures,
    date_limite: v.date_limite,
    statut: statutAffiche(v),
    client_id: v.client_id,
    client_nom: v.client_nom,
    date_creation: v.date_creation,
    date_utilisation: v.date_utilisation,
    date_annulation: v.date_annulation,
  };
}

function calculerStatistiques(liste) {
  const r = {
    total: liste.length,
    disponibles: 0,
    utilises: 0,
    expires: 0,
    annules: 0,
    go_offerts_utilises: 0,
    go_reserves_disponibles: 0,
  };
  liste.forEach((v) => {
    if (v.statut === "disponible") {
      r.disponibles += 1;
      r.go_reserves_disponibles += Number(v.quantite_go) || 0;
    } else if (v.statut === "utilise") {
      r.utilises += 1;
      r.go_offerts_utilises += Number(v.quantite_go) || 0;
    } else if (v.statut === "expire") {
      r.expires += 1;
    } else if (v.statut === "annule") {
      r.annules += 1;
    }
  });
  r.go_offerts_utilises = Math.round(r.go_offerts_utilises * 1000) / 1000;
  r.go_reserves_disponibles = Math.round(r.go_reserves_disponibles * 1000) / 1000;
  return r;
}

function creerVouchersEssai(db, authentification) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vouchers_essai (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      lot_id TEXT NOT NULL,
      lot_nom TEXT,
      revendeur_id TEXT NOT NULL,
      quantite_go REAL NOT NULL CHECK (quantite_go > 0),
      duree_heures INTEGER NOT NULL CHECK (duree_heures BETWEEN 1 AND 2160),
      date_limite TEXT NOT NULL,
      statut TEXT NOT NULL DEFAULT 'disponible' CHECK (statut IN ('disponible','utilise','annule')),
      client_id TEXT,
      client_nom TEXT,
      abonnement_id TEXT,
      date_creation TEXT NOT NULL,
      date_utilisation TEXT,
      date_annulation TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_vouchers_essai_revendeur ON vouchers_essai(revendeur_id);
    CREATE INDEX IF NOT EXISTS idx_vouchers_essai_lot ON vouchers_essai(lot_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_vouchers_essai_client_utilise
      ON vouchers_essai(client_id) WHERE statut = 'utilise' AND client_id IS NOT NULL;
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

  const creerLot = db.transaction((donnees) => {
    const revendeur = db
      .prepare("SELECT id, identifiant, role, statut FROM utilisateurs WHERE id = ?")
      .get(String(donnees.revendeur_id || ""));
    if (!revendeur || revendeur.role !== "revendeur") {
      throw new ErreurMetier("Revendeur introuvable.", 404);
    }
    if (String(revendeur.statut).toLowerCase() !== "actif") {
      throw new ErreurMetier("Ce revendeur est suspendu : impossible de lui attribuer des vouchers.", 409);
    }

    const quantite = entierStrict(donnees.quantite, 1, 200, "Quantité de vouchers");
    const dureeHeures = entierStrict(donnees.duree_heures, 1, 2160, "Durée du forfait (heures)");

    const go = Number(donnees.go);
    if (!Number.isFinite(go) || go <= 0 || go > 1000) {
      throw new ErreurMetier("Nombre de Go : une valeur entre 0,001 et 1000 est attendue.");
    }
    const goArrondi = Math.round(go * 1000) / 1000;
    if (goArrondi <= 0) throw new ErreurMetier("Nombre de Go trop petit.");

    const limite = new Date(donnees.date_limite);
    if (Number.isNaN(limite.getTime())) throw new ErreurMetier("Date limite du code invalide.");
    const maintenant = Date.now();
    if (limite.getTime() <= maintenant + 60000) {
      throw new ErreurMetier("La date limite du code doit être dans le futur.");
    }
    if (limite.getTime() > maintenant + 366 * 86400000) {
      throw new ErreurMetier("La date limite du code ne peut pas dépasser 1 an.");
    }

    let nomLot = String(donnees.nom_lot || "").trim();
    if (nomLot.length > 60) throw new ErreurMetier("Nom du lot : 60 caractères maximum.");
    if (!nomLot) nomLot = "Lot du " + new Date().toLocaleDateString("fr-FR");

    const lotId = crypto.randomUUID();
    const dateCreation = new Date().toISOString();
    const existe = db.prepare("SELECT 1 FROM vouchers_essai WHERE code = ?");
    const inserer = db.prepare(`
      INSERT INTO vouchers_essai
        (id, code, lot_id, lot_nom, revendeur_id, quantite_go, duree_heures, date_limite, statut, date_creation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'disponible', ?)
    `);

    const vouchers = [];
    for (let i = 0; i < quantite; i++) {
      let code = genererCode();
      let essais = 0;
      while (existe.get(code)) {
        code = genererCode();
        essais += 1;
        if (essais > 20) throw new ErreurMetier("Impossible de générer un code unique.", 500);
      }
      const id = crypto.randomUUID();
      inserer.run(id, code, lotId, nomLot, revendeur.id, goArrondi, dureeHeures, limite.toISOString(), dateCreation);
      vouchers.push({ id, code });
    }

    return {
      lot_id: lotId,
      lot_nom: nomLot,
      revendeur_id: revendeur.id,
      revendeur_identifiant: revendeur.identifiant,
      quantite_go: goArrondi,
      duree_heures: dureeHeures,
      date_limite: limite.toISOString(),
      vouchers,
    };
  });

  const annulerVoucher = db.transaction((voucherId) => {
    const v = db.prepare("SELECT * FROM vouchers_essai WHERE id = ?").get(String(voucherId || ""));
    if (!v) throw new ErreurMetier("Voucher introuvable.", 404);
    if (v.statut === "utilise") throw new ErreurMetier("Ce voucher est déjà utilisé : impossible de l'annuler.", 409);
    if (v.statut === "annule") throw new ErreurMetier("Ce voucher est déjà annulé.", 409);
    const resultat = db
      .prepare("UPDATE vouchers_essai SET statut = 'annule', date_annulation = ? WHERE id = ? AND statut = 'disponible'")
      .run(new Date().toISOString(), v.id);
    if (resultat.changes !== 1) throw new ErreurMetier("Annulation impossible : le voucher a changé d'état.", 409);
    return { id: v.id, code: v.code };
  });

  const appliquerVoucher = db.transaction((voucherId, revendeurId, clientId) => {
    const maintenant = new Date();

    const v = db.prepare("SELECT * FROM vouchers_essai WHERE id = ?").get(String(voucherId || ""));
    if (!v || v.revendeur_id !== String(revendeurId)) {
      throw new ErreurMetier("Voucher introuvable.", 404);
    }
    if (v.statut === "utilise") throw new ErreurMetier("Ce voucher a déjà été utilisé.", 409);
    if (v.statut === "annule") throw new ErreurMetier("Ce voucher a été annulé.", 409);
    const limite = Date.parse(v.date_limite);
    if (Number.isNaN(limite) || limite <= maintenant.getTime()) {
      throw new ErreurMetier("Ce voucher est expiré : sa date limite est dépassée.", 409);
    }

    const client = db
      .prepare("SELECT id, nom, statut, revendeur_id FROM clients WHERE id = ?")
      .get(String(clientId || ""));
    if (!client || client.revendeur_id !== String(revendeurId)) {
      throw new ErreurMetier("Client introuvable.", 404);
    }
    if (String(client.statut).toLowerCase() !== "actif") {
      throw new ErreurMetier("Ce client n'est pas actif.", 409);
    }

    const dejaEssaye = db
      .prepare("SELECT 1 FROM vouchers_essai WHERE client_id = ? AND statut = 'utilise'")
      .get(client.id);
    if (dejaEssaye) {
      throw new ErreurMetier("Ce client a déjà utilisé un voucher d'essai.", 409);
    }

    const abonnement = db.prepare("SELECT * FROM abonnements WHERE client_id = ?").get(client.id);
    if (abonnement) {
      if (String(abonnement.statut || "").toLowerCase().includes("suspen")) {
        throw new ErreurMetier("L'abonnement de ce client est suspendu.", 409);
      }
      const expirationActuelle = Date.parse(abonnement.expiration);
      const quotaActuel = Number(abonnement.quota_restant);
      if (!Number.isNaN(expirationActuelle) && expirationActuelle > maintenant.getTime() && quotaActuel > 0) {
        throw new ErreurMetier(
          "Ce client a déjà un abonnement actif : un voucher d'essai n'est accepté que pour un client sans abonnement actif.",
          409
        );
      }
    }

    const expiration = new Date(maintenant.getTime() + v.duree_heures * 3600 * 1000).toISOString();
    const statutActif = statutActifAbonnement();
    let abonnementId;

    if (abonnement) {
      abonnementId = abonnement.id;
      db.prepare("UPDATE abonnements SET quota_restant = ?, expiration = ?, statut = ? WHERE id = ?").run(
        v.quantite_go,
        expiration,
        statutActif,
        abonnement.id
      );
    } else {
      abonnementId = crypto.randomUUID();
      db.prepare(
        "INSERT INTO abonnements (id, client_id, forfait_id, quota_restant, expiration, statut) VALUES (?, ?, NULL, ?, ?, ?)"
      ).run(abonnementId, client.id, v.quantite_go, expiration, statutActif);
    }

    const marque = db
      .prepare(
        `UPDATE vouchers_essai
         SET statut = 'utilise', client_id = ?, client_nom = ?, abonnement_id = ?, date_utilisation = ?
         WHERE id = ? AND statut = 'disponible'`
      )
      .run(client.id, client.nom, abonnementId, maintenant.toISOString(), v.id);
    if (marque.changes !== 1) throw new ErreurMetier("Le voucher a changé d'état, réessaie.", 409);

    ecrireHistorique(
      client.id,
      "Voucher d'essai",
      "Voucher " + v.code + " appliqué : " + v.quantite_go + " Go pendant " + v.duree_heures + " h."
    );

    return {
      voucher_id: v.id,
      code: v.code,
      client_id: client.id,
      client_nom: client.nom,
      abonnement_id: abonnementId,
      quantite_go: v.quantite_go,
      duree_heures: v.duree_heures,
      expiration,
    };
  });

  function reponseErreur(res, erreur) {
    if (erreur instanceof ErreurMetier) {
      return res.status(erreur.statutHttp).json({ succes: false, erreur: erreur.message });
    }
    console.error("Erreur vouchers essai :", erreur);
    return res.status(500).json({ succes: false, erreur: "Erreur interne du serveur." });
  }

  const requeteListe = `
    SELECT v.*, u.identifiant AS revendeur_identifiant
    FROM vouchers_essai v
    LEFT JOIN utilisateurs u ON u.id = v.revendeur_id
  `;

  // ---------- Super Admin ----------
  const superAdmin = express.Router();
  superAdmin.use(authentification.exigerSuperAdmin);

  superAdmin.get("/", (req, res) => {
    try {
      const lignes = db.prepare(requeteListe + " ORDER BY v.date_creation DESC, v.rowid DESC LIMIT 2000").all();
      const vouchers = lignes.map(formater);
      res.json({ succes: true, statistiques: calculerStatistiques(vouchers), vouchers });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  superAdmin.get("/revendeurs", (req, res) => {
    try {
      const revendeurs = db
        .prepare("SELECT id, identifiant, statut FROM utilisateurs WHERE role = 'revendeur' ORDER BY identifiant")
        .all();
      res.json({ succes: true, revendeurs });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  superAdmin.post("/lots", (req, res) => {
    try {
      const lot = creerLot(req.body || {});
      res.status(201).json({ succes: true, lot });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  superAdmin.post("/:id/annuler", (req, res) => {
    try {
      const resultat = annulerVoucher(req.params.id);
      res.json({ succes: true, voucher: resultat });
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
      const lignes = db
        .prepare(requeteListe + " WHERE v.revendeur_id = ? ORDER BY v.date_creation DESC, v.rowid DESC LIMIT 2000")
        .all(String(req.utilisateur.id));
      const vouchers = lignes.map(formater);
      res.json({ succes: true, statistiques: calculerStatistiques(vouchers), vouchers });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  revendeur.post("/:id/appliquer", (req, res) => {
    try {
      const resultat = appliquerVoucher(req.params.id, req.utilisateur.id, (req.body || {}).client_id);
      res.json({ succes: true, application: resultat });
    } catch (erreur) {
      reponseErreur(res, erreur);
    }
  });

  return {
    superAdmin,
    revendeur,
    outils: { creerLot, annulerVoucher, appliquerVoucher, genererCode, ErreurMetier },
  };
}

module.exports = creerVouchersEssai;