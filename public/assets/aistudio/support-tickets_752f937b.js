// KJVPN V5.1.3 - Support : tickets entre revendeurs et Super Admin + lien WhatsApp
const express = require("express");

const CATEGORIES = [
  "Paiement / Stock de Go",
  "Réabonnement",
  "Client ou abonnement",
  "Service VPN",
  "Problème technique",
  "Autre"
];
const STATUTS = ["ouvert", "en_cours", "resolu", "ferme"];
const PRIORITES = ["normale", "urgente"];

const MAX_TICKETS_OUVERTS = 5;
const MAX_MESSAGES_PAR_TICKET = 100;
const SUJET_MIN = 5;
const SUJET_MAX = 100;
const MESSAGE_MIN = 2;
const MESSAGE_MAX = 2000;

class ErreurSupport extends Error {
  constructor(statut, message) {
    super(message);
    this.name = "ErreurSupport";
    this.statut = statut;
  }
}

function nettoyerTexte(valeur) {
  if (typeof valeur !== "string") return null;
  return valeur
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function validerSujet(valeur) {
  let t = nettoyerTexte(valeur);
  if (t === null || t === "") throw new ErreurSupport(400, "Le sujet est obligatoire.");
  t = t.replace(/\s+/g, " ");
  if (t.length < SUJET_MIN) {
    throw new ErreurSupport(400, `Le sujet doit contenir au moins ${SUJET_MIN} caractères.`);
  }
  if (t.length > SUJET_MAX) {
    throw new ErreurSupport(400, `Le sujet ne doit pas dépasser ${SUJET_MAX} caractères.`);
  }
  return t;
}

function validerMessage(valeur) {
  const t = nettoyerTexte(valeur);
  if (t === null || t === "") throw new ErreurSupport(400, "Le message est obligatoire.");
  if (t.length < MESSAGE_MIN) {
    throw new ErreurSupport(400, `Le message doit contenir au moins ${MESSAGE_MIN} caractères.`);
  }
  if (t.length > MESSAGE_MAX) {
    throw new ErreurSupport(400, `Le message ne doit pas dépasser ${MESSAGE_MAX} caractères.`);
  }
  return t;
}

function validerCategorie(valeur) {
  if (typeof valeur !== "string" || !CATEGORIES.includes(valeur)) {
    throw new ErreurSupport(400, "Catégorie invalide.");
  }
  return valeur;
}

function parseId(valeur) {
  const texte = String(valeur === undefined || valeur === null ? "" : valeur);
  if (!/^[0-9]{1,9}$/.test(texte) || Number(texte) < 1) {
    throw new ErreurSupport(404, "Ticket introuvable.");
  }
  return Number(texte);
}

function texteOuNull(valeur) {
  if (valeur === undefined || valeur === null || valeur === "") return null;
  if (typeof valeur !== "string") throw new ErreurSupport(400, "Filtre invalide.");
  return valeur;
}

function creerSupportTickets(db, authentification) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      revendeur_id TEXT NOT NULL,
      categorie TEXT NOT NULL,
      sujet TEXT NOT NULL,
      statut TEXT NOT NULL DEFAULT 'ouvert',
      priorite TEXT NOT NULL DEFAULT 'normale',
      dernier_auteur TEXT NOT NULL DEFAULT 'revendeur',
      lu_par_revendeur INTEGER NOT NULL DEFAULT 1,
      lu_par_admin INTEGER NOT NULL DEFAULT 0,
      date_creation TEXT NOT NULL,
      date_modification TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_tickets_revendeur
      ON support_tickets(revendeur_id, statut);
    CREATE TABLE IF NOT EXISTS support_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      auteur_role TEXT NOT NULL,
      auteur_id TEXT,
      message TEXT NOT NULL,
      date_creation TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_messages_ticket
      ON support_messages(ticket_id);
    CREATE TABLE IF NOT EXISTS support_parametres (
      cle TEXT PRIMARY KEY,
      valeur TEXT NOT NULL DEFAULT '',
      date_modification TEXT NOT NULL
    );
  `);

  // ---------- Outils internes ----------

  function chargerTicket(ticketId, revendeurId) {
    const ligne =
      revendeurId === undefined
        ? db.prepare("SELECT * FROM support_tickets WHERE id = ?").get(ticketId)
        : db
            .prepare("SELECT * FROM support_tickets WHERE id = ? AND revendeur_id = ?")
            .get(ticketId, revendeurId);
    if (!ligne) throw new ErreurSupport(404, "Ticket introuvable.");
    return ligne;
  }

  function formaterTicket(l, role) {
    const ticket = {
      id: l.id,
      categorie: l.categorie,
      sujet: l.sujet,
      statut: l.statut,
      priorite: l.priorite,
      dernier_auteur: l.dernier_auteur,
      non_lu:
        role === "admin" ? Number(l.lu_par_admin) === 0 : Number(l.lu_par_revendeur) === 0,
      date_creation: l.date_creation,
      date_modification: l.date_modification
    };
    if (l.nb_messages !== undefined) ticket.nb_messages = Number(l.nb_messages);
    if (role === "admin") {
      ticket.revendeur_id = l.revendeur_id;
      ticket.revendeur_identifiant = l.revendeur_identifiant || null;
    }
    return ticket;
  }

  function composerDetail(id, role) {
    const ligne = db
      .prepare(
        `
        SELECT t.*,
               u.identifiant AS revendeur_identifiant,
               (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS nb_messages
        FROM support_tickets t
        LEFT JOIN utilisateurs u ON u.id = t.revendeur_id
        WHERE t.id = ?
      `
      )
      .get(id);
    if (!ligne) throw new ErreurSupport(404, "Ticket introuvable.");
    const messages = db
      .prepare(
        `SELECT id, auteur_role, message, date_creation
         FROM support_messages WHERE ticket_id = ? ORDER BY id ASC`
      )
      .all(id);
    return { ticket: formaterTicket(ligne, role), messages };
  }

  function insererMessage(ticketId, role, auteurId, message, date) {
    db.prepare(
      `INSERT INTO support_messages (ticket_id, auteur_role, auteur_id, message, date_creation)
       VALUES (?, ?, ?, ?, ?)`
    ).run(ticketId, role, auteurId || null, message, date);
  }

  function verifierLongueurConversation(ticketId) {
    const n = db
      .prepare("SELECT COUNT(*) AS n FROM support_messages WHERE ticket_id = ?")
      .get(ticketId).n;
    if (n >= MAX_MESSAGES_PAR_TICKET) {
      throw new ErreurSupport(
        409,
        "Cette conversation est trop longue. Ouvre un nouveau ticket."
      );
    }
  }

  // ---------- Revendeur ----------

  function listerRevendeur(revendeurId) {
    const lignes = db
      .prepare(
        `
        SELECT t.*,
               (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS nb_messages
        FROM support_tickets t
        WHERE t.revendeur_id = ?
        ORDER BY t.date_modification DESC, t.id DESC
        LIMIT 200
      `
      )
      .all(revendeurId);
    const non_lus = compterNonLusRevendeur(revendeurId);
    const ouverts = db
      .prepare(
        "SELECT COUNT(*) AS n FROM support_tickets WHERE revendeur_id = ? AND statut <> 'ferme'"
      )
      .get(revendeurId).n;
    return {
      tickets: lignes.map((l) => formaterTicket(l, "revendeur")),
      non_lus,
      non_fermes: ouverts,
      max_tickets_ouverts: MAX_TICKETS_OUVERTS,
      categories: CATEGORIES
    };
  }

  function compterNonLusRevendeur(revendeurId) {
    return db
      .prepare(
        "SELECT COUNT(*) AS n FROM support_tickets WHERE revendeur_id = ? AND lu_par_revendeur = 0"
      )
      .get(revendeurId).n;
  }

  function creerTicket(revendeurId, donnees) {
    const d = donnees || {};
    const categorie = validerCategorie(d.categorie);
    const sujet = validerSujet(d.sujet);
    const message = validerMessage(d.message);
    const maintenant = new Date().toISOString();

    const id = db.transaction(() => {
      const n = db
        .prepare(
          "SELECT COUNT(*) AS n FROM support_tickets WHERE revendeur_id = ? AND statut <> 'ferme'"
        )
        .get(revendeurId).n;
      if (n >= MAX_TICKETS_OUVERTS) {
        throw new ErreurSupport(
          409,
          `Tu as déjà ${MAX_TICKETS_OUVERTS} tickets non fermés. Ferme-en un avant d'en ouvrir un nouveau.`
        );
      }
      const info = db
        .prepare(
          `INSERT INTO support_tickets
             (revendeur_id, categorie, sujet, statut, priorite, dernier_auteur,
              lu_par_revendeur, lu_par_admin, date_creation, date_modification)
           VALUES (?, ?, ?, 'ouvert', 'normale', 'revendeur', 1, 0, ?, ?)`
        )
        .run(revendeurId, categorie, sujet, maintenant, maintenant);
      const nouvelId = Number(info.lastInsertRowid);
      insererMessage(nouvelId, "revendeur", revendeurId, message, maintenant);
      return nouvelId;
    })();

    return composerDetail(id, "revendeur");
  }

  function detailRevendeur(revendeurId, ticketId) {
    const id = parseId(ticketId);
    chargerTicket(id, revendeurId);
    db.prepare("UPDATE support_tickets SET lu_par_revendeur = 1 WHERE id = ?").run(id);
    return composerDetail(id, "revendeur");
  }

  function repondreRevendeur(revendeurId, ticketId, texte) {
    const message = validerMessage(texte);
    const id = parseId(ticketId);
    const maintenant = new Date().toISOString();

    db.transaction(() => {
      const t = chargerTicket(id, revendeurId);
      if (t.statut === "ferme") {
        throw new ErreurSupport(409, "Ce ticket est fermé. Ouvre un nouveau ticket si besoin.");
      }
      verifierLongueurConversation(id);
      insererMessage(id, "revendeur", revendeurId, message, maintenant);
      const nouveauStatut = t.statut === "resolu" ? "ouvert" : t.statut;
      db.prepare(
        `UPDATE support_tickets
         SET statut = ?, dernier_auteur = 'revendeur',
             lu_par_admin = 0, lu_par_revendeur = 1, date_modification = ?
         WHERE id = ?`
      ).run(nouveauStatut, maintenant, id);
    })();

    return composerDetail(id, "revendeur");
  }

  function fermerRevendeur(revendeurId, ticketId) {
    const id = parseId(ticketId);
    const maintenant = new Date().toISOString();

    db.transaction(() => {
      const t = chargerTicket(id, revendeurId);
      if (t.statut === "ferme") throw new ErreurSupport(409, "Ce ticket est déjà fermé.");
      db.prepare(
        "UPDATE support_tickets SET statut = 'ferme', date_modification = ? WHERE id = ?"
      ).run(maintenant, id);
    })();

    return composerDetail(id, "revendeur");
  }

  // ---------- Super Admin ----------

  function listerAdmin(filtres) {
    const f = filtres || {};
    const conditions = [];
    const params = [];

    const statut = texteOuNull(f.statut);
    if (statut && statut !== "tous") {
      if (!STATUTS.includes(statut)) throw new ErreurSupport(400, "Statut invalide.");
      conditions.push("t.statut = ?");
      params.push(statut);
    }
    const revendeurId = texteOuNull(f.revendeur_id);
    if (revendeurId) {
      conditions.push("t.revendeur_id = ?");
      params.push(revendeurId);
    }
    const categorie = texteOuNull(f.categorie);
    if (categorie && categorie !== "toutes") {
      if (!CATEGORIES.includes(categorie)) throw new ErreurSupport(400, "Catégorie invalide.");
      conditions.push("t.categorie = ?");
      params.push(categorie);
    }

    const where = conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";
    const lignes = db
      .prepare(
        `
        SELECT t.*,
               u.identifiant AS revendeur_identifiant,
               (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS nb_messages
        FROM support_tickets t
        LEFT JOIN utilisateurs u ON u.id = t.revendeur_id
        ${where}
        ORDER BY t.date_modification DESC, t.id DESC
        LIMIT 500
      `
      )
      .all(...params);

    const s = db
      .prepare(
        `
        SELECT
          COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN statut = 'ouvert' THEN 1 ELSE 0 END), 0) AS ouverts,
          COALESCE(SUM(CASE WHEN statut = 'en_cours' THEN 1 ELSE 0 END), 0) AS en_cours,
          COALESCE(SUM(CASE WHEN statut = 'resolu' THEN 1 ELSE 0 END), 0) AS resolus,
          COALESCE(SUM(CASE WHEN statut = 'ferme' THEN 1 ELSE 0 END), 0) AS fermes,
          COALESCE(SUM(CASE WHEN lu_par_admin = 0 THEN 1 ELSE 0 END), 0) AS non_lus,
          COALESCE(SUM(CASE WHEN priorite = 'urgente' AND statut <> 'ferme' THEN 1 ELSE 0 END), 0) AS urgents
        FROM support_tickets
      `
      )
      .get();

    const revendeurs = db
      .prepare(
        `
        SELECT DISTINCT t.revendeur_id AS id, u.identifiant AS identifiant
        FROM support_tickets t
        LEFT JOIN utilisateurs u ON u.id = t.revendeur_id
        ORDER BY u.identifiant COLLATE NOCASE ASC
      `
      )
      .all();

    return {
      statistiques: {
        total: Number(s.total),
        ouverts: Number(s.ouverts),
        en_cours: Number(s.en_cours),
        resolus: Number(s.resolus),
        fermes: Number(s.fermes),
        non_lus: Number(s.non_lus),
        urgents: Number(s.urgents)
      },
      tickets: lignes.map((l) => formaterTicket(l, "admin")),
      revendeurs,
      categories: CATEGORIES,
      statuts: STATUTS
    };
  }

  function detailAdmin(ticketId) {
    const id = parseId(ticketId);
    chargerTicket(id);
    db.prepare("UPDATE support_tickets SET lu_par_admin = 1 WHERE id = ?").run(id);
    return composerDetail(id, "admin");
  }

  function repondreAdmin(adminId, ticketId, texte) {
    const message = validerMessage(texte);
    const id = parseId(ticketId);
    const maintenant = new Date().toISOString();

    db.transaction(() => {
      const t = chargerTicket(id);
      if (t.statut === "ferme") {
        throw new ErreurSupport(409, "Ce ticket est fermé : il est définitif.");
      }
      verifierLongueurConversation(id);
      insererMessage(id, "admin", adminId, message, maintenant);
      const nouveauStatut = t.statut === "ouvert" ? "en_cours" : t.statut;
      db.prepare(
        `UPDATE support_tickets
         SET statut = ?, dernier_auteur = 'admin',
             lu_par_revendeur = 0, lu_par_admin = 1, date_modification = ?
         WHERE id = ?`
      ).run(nouveauStatut, maintenant, id);
    })();

    return composerDetail(id, "admin");
  }

  function modifierAdmin(ticketId, donnees) {
    const d = donnees || {};
    const id = parseId(ticketId);
    const aStatut = d.statut !== undefined;
    const aPriorite = d.priorite !== undefined;
    if (!aStatut && !aPriorite) throw new ErreurSupport(400, "Rien à modifier.");
    if (aStatut && !STATUTS.includes(d.statut)) throw new ErreurSupport(400, "Statut invalide.");
    if (aPriorite && !PRIORITES.includes(d.priorite)) {
      throw new ErreurSupport(400, "Priorité invalide.");
    }
    const maintenant = new Date().toISOString();

    db.transaction(() => {
      const t = chargerTicket(id);
      if (t.statut === "ferme") {
        throw new ErreurSupport(409, "Un ticket fermé est définitif.");
      }
      const statut = aStatut ? d.statut : t.statut;
      const priorite = aPriorite ? d.priorite : t.priorite;
      const luRevendeur = statut !== t.statut ? 0 : t.lu_par_revendeur;
      db.prepare(
        `UPDATE support_tickets
         SET statut = ?, priorite = ?, lu_par_revendeur = ?, date_modification = ?
         WHERE id = ?`
      ).run(statut, priorite, luRevendeur, maintenant, id);
    })();

    return composerDetail(id, "admin");
  }

  // ---------- WhatsApp ----------

  function lireNumeroWhatsapp() {
    const ligne = db
      .prepare("SELECT valeur FROM support_parametres WHERE cle = 'whatsapp_numero'")
      .get();
    return ligne ? String(ligne.valeur || "") : "";
  }

  function definirNumeroWhatsapp(valeur) {
    if (typeof valeur !== "string") throw new ErreurSupport(400, "Numéro invalide.");
    const chiffres = valeur.replace(/[\s+\-().]/g, "");
    if (chiffres !== "" && !/^[1-9][0-9]{7,14}$/.test(chiffres)) {
      throw new ErreurSupport(
        400,
        "Numéro invalide. Utilise le format international, par exemple 237XXXXXXXXX."
      );
    }
    db.prepare(
      `INSERT INTO support_parametres (cle, valeur, date_modification)
       VALUES ('whatsapp_numero', ?, ?)
       ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur,
                                      date_modification = excluded.date_modification`
    ).run(chiffres, new Date().toISOString());
    return { whatsapp_numero: chiffres };
  }

  function construireLienWhatsapp(revendeurId, ticketId) {
    const numero = lireNumeroWhatsapp();
    let ticket = null;
    if (ticketId !== undefined && ticketId !== null && ticketId !== "") {
      ticket = chargerTicket(parseId(ticketId), revendeurId);
    }
    if (!numero) return { disponible: false, lien: null };

    const utilisateur = db
      .prepare("SELECT identifiant FROM utilisateurs WHERE id = ?")
      .get(revendeurId);
    let texte = `Bonjour KJVPN, je suis le revendeur ${
      utilisateur ? utilisateur.identifiant : "KJVPN"
    }.`;
    if (ticket) texte += ` Ticket n°${ticket.id} : ${ticket.sujet}`;

    return {
      disponible: true,
      lien: `https://wa.me/${numero}?text=${encodeURIComponent(texte)}`
    };
  }

  // ---------- Routes ----------

  function gerer(fonction) {
    return (req, res) => {
      try {
        res.json({ succes: true, ...fonction(req) });
      } catch (erreur) {
        if (erreur instanceof ErreurSupport) {
          return res.status(erreur.statut).json({ succes: false, erreur: erreur.message });
        }
        console.error("Erreur support :", erreur);
        res.status(500).json({ succes: false, erreur: "Erreur interne du support." });
      }
    };
  }

  const revendeur = express.Router();
  revendeur.use(authentification.exigerConnexion);
  revendeur.use((req, res, next) => {
    if (!req.utilisateur || req.utilisateur.role !== "revendeur") {
      return res
        .status(403)
        .json({ succes: false, erreur: "Espace réservé aux revendeurs." });
    }
    next();
  });

  revendeur.get("/", gerer((req) => listerRevendeur(req.utilisateur.id)));
  revendeur.get(
    "/non-lus",
    gerer((req) => ({ non_lus: compterNonLusRevendeur(req.utilisateur.id) }))
  );
  revendeur.get(
    "/whatsapp",
    gerer((req) => construireLienWhatsapp(req.utilisateur.id, req.query.ticket))
  );
  revendeur.post("/", gerer((req) => creerTicket(req.utilisateur.id, req.body)));
  revendeur.get("/:id", gerer((req) => detailRevendeur(req.utilisateur.id, req.params.id)));
  revendeur.post(
    "/:id/messages",
    gerer((req) =>
      repondreRevendeur(req.utilisateur.id, req.params.id, (req.body || {}).message)
    )
  );
  revendeur.post(
    "/:id/fermer",
    gerer((req) => fermerRevendeur(req.utilisateur.id, req.params.id))
  );

  const superAdmin = express.Router();
  superAdmin.use(authentification.exigerSuperAdmin);

  superAdmin.get("/", gerer((req) => listerAdmin(req.query)));
  superAdmin.get("/parametres", gerer(() => ({ whatsapp_numero: lireNumeroWhatsapp() })));
  superAdmin.put(
    "/parametres",
    gerer((req) => definirNumeroWhatsapp((req.body || {}).whatsapp_numero))
  );
  superAdmin.get("/:id", gerer((req) => detailAdmin(req.params.id)));
  superAdmin.post(
    "/:id/messages",
    gerer((req) =>
      repondreAdmin(
        req.utilisateur && req.utilisateur.id,
        req.params.id,
        (req.body || {}).message
      )
    )
  );
  superAdmin.put("/:id", gerer((req) => modifierAdmin(req.params.id, req.body)));

  return {
    superAdmin,
    revendeur,
    outils: {
      CATEGORIES,
      STATUTS,
      PRIORITES,
      MAX_TICKETS_OUVERTS,
      MAX_MESSAGES_PAR_TICKET,
      ErreurSupport,
      nettoyerTexte,
      listerRevendeur,
      compterNonLusRevendeur,
      creerTicket,
      detailRevendeur,
      repondreRevendeur,
      fermerRevendeur,
      listerAdmin,
      detailAdmin,
      repondreAdmin,
      modifierAdmin,
      lireNumeroWhatsapp,
      definirNumeroWhatsapp,
      construireLienWhatsapp
    }
  };
}

module.exports = creerSupportTickets;
module.exports.creerSupportTickets = creerSupportTickets;