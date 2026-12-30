// KJVPN_FORMAT_JETON_V510
const ALPHABET_JETON_KJVPN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function genererSecretKJVPN() {
  const octets = require("node:crypto").randomBytes(30);
  let texte = "";
  for (let i = 0; i < 30; i++) {
    texte += ALPHABET_JETON_KJVPN[octets[i] & 31];
    if (i % 5 === 4 && i < 29) texte += "-";
  }
  return "KJVPN-" + texte;
}
const express = require("express");
const crypto = require("node:crypto");

function creerJetonsActivationRevendeur(db, authentification) {
  const router = express.Router();

  // ==========================================
  // TABLE DES JETONS
  // ==========================================

  db.exec(`
    CREATE TABLE IF NOT EXISTS jetons_activation (
      id TEXT PRIMARY KEY,

      appareil_id TEXT NOT NULL,
      revendeur_id TEXT NOT NULL,

      empreinte TEXT NOT NULL UNIQUE,

      statut TEXT NOT NULL DEFAULT 'disponible'
        CHECK (
          statut IN (
            'disponible',
            'utilise',
            'revoque'
          )
        ),

      date_creation TEXT NOT NULL,
      date_expiration TEXT NOT NULL,
      date_utilisation TEXT,

      FOREIGN KEY (appareil_id)
        REFERENCES appareils(id),

      FOREIGN KEY (revendeur_id)
        REFERENCES utilisateurs(id)
    );

    CREATE INDEX IF NOT EXISTS idx_jetons_appareil
      ON jetons_activation(appareil_id);

    CREATE INDEX IF NOT EXISTS idx_jetons_revendeur
      ON jetons_activation(revendeur_id);
  `);

  // ==========================================
  // AUTHENTIFICATION
  // ==========================================

  router.use(authentification.exigerConnexion);

  router.use((req, res, next) => {
    if (req.utilisateur.role !== "revendeur") {
      return res.status(403).json({
        erreur: "Accès réservé aux revendeurs."
      });
    }

    next();
  });

  // ==========================================
  // VERIFICATION APPAREIL PROPRIETAIRE
  // ==========================================

  function recupererAppareil(appareilId, revendeurId) {
    return db.prepare(`
      SELECT
        a.id,
        a.nom,
        a.identifiant,
        a.statut,
        a.client_id,
        c.nom AS client_nom,
        c.statut AS client_statut

      FROM appareils a

      INNER JOIN clients c
        ON c.id = a.client_id

      WHERE a.id = ?
        AND c.revendeur_id = ?
    `).get(appareilId, revendeurId);
  }

  // ==========================================
  // CALCUL DU STATUT REEL
  // ==========================================

  function formaterJeton(jeton) {
    const maintenant = Date.now();
    const expiration = Date.parse(jeton.date_expiration);

    let statut = jeton.statut;

    if (
      statut === "disponible" &&
      Number.isFinite(expiration) &&
      expiration <= maintenant
    ) {
      statut = "expire";
    }

    return {
      id: jeton.id,
      appareil_id: jeton.appareil_id,
      appareil_nom: jeton.appareil_nom,
      client_nom: jeton.client_nom,

      statut,
      date_creation: jeton.date_creation,
      date_expiration: jeton.date_expiration,
      date_utilisation: jeton.date_utilisation
    };
  }

  // ==========================================
  // GET /api/revendeur/jetons
  // ==========================================

  router.get("/", (req, res) => {
    try {
      const jetons = db.prepare(`
        SELECT
          j.id,
          j.appareil_id,
          a.nom AS appareil_nom,
          c.nom AS client_nom,
          j.statut,
          j.date_creation,
          j.date_expiration,
          j.date_utilisation

        FROM jetons_activation j

        INNER JOIN appareils a
          ON a.id = j.appareil_id

        INNER JOIN clients c
          ON c.id = a.client_id

        WHERE j.revendeur_id = ?
          AND c.revendeur_id = ?

        ORDER BY j.date_creation DESC
      `).all(
        req.utilisateur.id,
        req.utilisateur.id
      );

      res.json(jetons.map(formaterJeton));

    } catch (erreur) {
      console.error("Liste jetons :", erreur);

      res.status(500).json({
        erreur: "Impossible de charger les jetons."
      });
    }
  });

  // ==========================================
  // POST /api/revendeur/jetons
  // ==========================================

  router.post("/", (req, res) => {
    try {
      const { appareil_id, duree_heures } = req.body || {};

      if (
        typeof appareil_id !== "string" ||
        !Number.isInteger(duree_heures) ||
        duree_heures < 1 ||
        duree_heures > 720
      ) {
        return res.status(400).json({
          erreur: "Appareil ou durée invalide (1 à 720 heures)."
        });
      }

      const revendeurId = req.utilisateur.id;

      const appareil = recupererAppareil(
        appareil_id,
        revendeurId
      );

      if (!appareil) {
        return res.status(404).json({
          erreur: "Appareil introuvable."
        });
      }

      if (
        appareil.statut !== "autorise" ||
        String(appareil.client_statut).toLowerCase() !== "actif"
      ) {
        return res.status(403).json({
          erreur: "Appareil ou client non autorisé."
        });
      }

      const valeurSecrete =
        genererSecretKJVPN();

      const empreinte = crypto
        .createHash("sha256")
        .update(valeurSecrete)
        .digest("hex");

      const maintenant = new Date();
      const expiration = new Date(
        maintenant.getTime() +
        duree_heures * 60 * 60 * 1000
      );

      const id = crypto.randomUUID();

      db.prepare(`
        INSERT INTO jetons_activation (
          id,
          appareil_id,
          revendeur_id,
          empreinte,
          statut,
          date_creation,
          date_expiration
        )
        VALUES (?, ?, ?, ?, 'disponible', ?, ?)
      `).run(
        id,
        appareil.id,
        revendeurId,
        empreinte,
        maintenant.toISOString(),
        expiration.toISOString()
      );

      res.status(201).json({
        message:
          "Jeton créé. Copiez-le maintenant : il ne sera plus affiché.",

        jeton: {
          id,
          appareil_id: appareil.id,
          appareil_nom: appareil.nom,
          client_nom: appareil.client_nom,
          statut: "disponible",
          date_creation: maintenant.toISOString(),
          date_expiration: expiration.toISOString()
        },

        secret: valeurSecrete
      });

    } catch (erreur) {
      console.error("Création jeton :", erreur);

      res.status(500).json({
        erreur: "Impossible de créer le jeton."
      });
    }
  });

  // ==========================================
  // POST /api/revendeur/jetons/:id/revoquer
  // ==========================================

  router.post("/:id/revoquer", (req, res) => {
    try {
      const resultat = db.prepare(`
        UPDATE jetons_activation
        SET statut = 'revoque'
        WHERE id = ?
          AND revendeur_id = ?
          AND statut = 'disponible'
          AND EXISTS (
            SELECT 1
            FROM appareils a
            INNER JOIN clients c
              ON c.id = a.client_id
            WHERE a.id = jetons_activation.appareil_id
              AND c.revendeur_id = ?
          )
      `).run(
        req.params.id,
        req.utilisateur.id,
        req.utilisateur.id
      );

      if (resultat.changes === 0) {
        return res.status(404).json({
          erreur: "Jeton disponible introuvable."
        });
      }

      res.json({
        message: "Jeton révoqué avec succès."
      });

    } catch (erreur) {
      console.error("Révocation jeton :", erreur);

      res.status(500).json({
        erreur: "Impossible de révoquer le jeton."
      });
    }
  });

  return router;
}

module.exports = creerJetonsActivationRevendeur;