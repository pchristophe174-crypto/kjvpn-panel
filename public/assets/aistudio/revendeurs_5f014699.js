const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");

function creerRoutesRevendeurs(db) {
  const router = express.Router();

  db.exec(`
    CREATE TABLE IF NOT EXISTS stocks_revendeurs (
      utilisateur_id TEXT PRIMARY KEY,
      stock_go REAL NOT NULL DEFAULT 0 CHECK(stock_go >= 0),
      FOREIGN KEY (utilisateur_id)
        REFERENCES utilisateurs(id)
    );

    CREATE TABLE IF NOT EXISTS mouvements_stocks (
      id TEXT PRIMARY KEY,
      revendeur_id TEXT NOT NULL,
      type TEXT NOT NULL,
      quantite_go REAL NOT NULL,
      stock_avant REAL NOT NULL,
      stock_apres REAL NOT NULL,
      description TEXT,
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (revendeur_id)
        REFERENCES utilisateurs(id)
    );
  `);

  function convertirGo(valeur) {
    const nombre = Number(valeur);

    if (
      valeur === null ||
      valeur === undefined ||
      valeur === "" ||
      !Number.isFinite(nombre) ||
      nombre < 0 ||
      Math.round(nombre * 1000) !== nombre * 1000
    ) {
      return null;
    }

    return nombre;
  }

  function recupererRevendeur(id) {
    return db.prepare(`
      SELECT
        u.id,
        u.identifiant,
        u.role,
        u.statut,
        u.date_creation,
        COALESCE(s.stock_go, 0) AS stock_go
      FROM utilisateurs u
      LEFT JOIN stocks_revendeurs s
        ON s.utilisateur_id = u.id
      WHERE u.id = ?
        AND u.role = 'revendeur'
    `).get(id);
  }

  router.get("/", (req, res) => {
    try {
      const revendeurs = db.prepare(`
        SELECT
          u.id,
          u.identifiant,
          u.statut,
          u.date_creation,
          COALESCE(s.stock_go, 0) AS stock_go
        FROM utilisateurs u
        LEFT JOIN stocks_revendeurs s
          ON s.utilisateur_id = u.id
        WHERE u.role = 'revendeur'
        ORDER BY u.date_creation DESC
      `).all();

      res.json(revendeurs);
    } catch (erreur) {
      console.error(erreur);
      res.status(500).json({
        erreur: "Impossible de charger les revendeurs."
      });
    }
  });

  router.post("/", (req, res) => {
    try {
      const {
        identifiant,
        mot_de_passe,
        stock_go
      } = req.body || {};

      const nom = String(identifiant || "").trim();
      const motDePasse = String(mot_de_passe || "");
      const stock = convertirGo(stock_go);

      if (nom.length < 4 || nom.length > 60) {
        return res.status(400).json({
          erreur: "Identifiant : entre 4 et 60 caractères."
        });
      }

      if (motDePasse.length < 10) {
        return res.status(400).json({
          erreur: "Mot de passe : au moins 10 caractères."
        });
      }

      if (stock === null) {
        return res.status(400).json({
          erreur: "Stock de Go invalide."
        });
      }

      const existe = db.prepare(`
        SELECT id FROM utilisateurs
        WHERE identifiant = ?
      `).get(nom);

      if (existe) {
        return res.status(409).json({
          erreur: "Cet identifiant existe déjà."
        });
      }

      const id = crypto.randomUUID();
      const hash = bcrypt.hashSync(motDePasse, 12);

      const transaction = db.transaction(() => {
        db.prepare(`
          INSERT INTO utilisateurs
          (id, identifiant, mot_de_passe, role, statut)
          VALUES (?, ?, ?, 'revendeur', 'actif')
        `).run(id, nom, hash);

        db.prepare(`
          INSERT INTO stocks_revendeurs
          (utilisateur_id, stock_go)
          VALUES (?, ?)
        `).run(id, stock);

        if (stock > 0) {
          db.prepare(`
            INSERT INTO mouvements_stocks
            (
              id, revendeur_id, type,
              quantite_go, stock_avant,
              stock_apres, description
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            id,
            "attribution_initiale",
            stock,
            0,
            stock,
            "Stock initial attribué par le Super Admin"
          );
        }
      });

      transaction();

      res.status(201).json(recupererRevendeur(id));
    } catch (erreur) {
      console.error(erreur);
      res.status(500).json({
        erreur: "Impossible de créer le revendeur."
      });
    }
  });

  router.get("/:id", (req, res) => {
    try {
      const revendeur = recupererRevendeur(req.params.id);

      if (!revendeur) {
        return res.status(404).json({
          erreur: "Revendeur introuvable."
        });
      }

      res.json(revendeur);
    } catch (erreur) {
      console.error(erreur);
      res.status(500).json({
        erreur: "Impossible de charger ce revendeur."
      });
    }
  });

  router.post("/:id/stock", (req, res) => {
    try {
      const quantite = convertirGo(req.body?.quantite_go);
      const type = req.body?.type;
      const description = String(
        req.body?.description || ""
      ).slice(0, 500);

      if (!["recharge", "retrait"].includes(type)) {
        return res.status(400).json({
          erreur: "Type autorisé : recharge ou retrait."
        });
      }

      if (quantite === null || quantite <= 0) {
        return res.status(400).json({
          erreur: "Quantité de Go invalide."
        });
      }

      const transaction = db.transaction(() => {
        const revendeur = recupererRevendeur(req.params.id);

        if (!revendeur) {
          return {
            erreur: "Revendeur introuvable.",
            statut: 404
          };
        }

        const avant = revendeur.stock_go;
        const apres = Math.round((
          type === "recharge"
            ? avant + quantite
            : avant - quantite
        ) * 1000) / 1000;

        if (apres < 0) {
          return {
            erreur: "Stock insuffisant pour ce retrait.",
            statut: 400
          };
        }

        if (!Number.isFinite(apres) || apres > 1000000000) {
          return {
            erreur: "Stock supérieur à la limite autorisée.",
            statut: 400
          };
        }

        db.prepare(`
          INSERT INTO stocks_revendeurs
          (utilisateur_id, stock_go)
          VALUES (?, ?)
          ON CONFLICT(utilisateur_id)
          DO UPDATE SET stock_go = excluded.stock_go
        `).run(req.params.id, apres);

        db.prepare(`
          INSERT INTO mouvements_stocks
          (
            id, revendeur_id, type,
            quantite_go, stock_avant,
            stock_apres, description
          )
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          req.params.id,
          type,
          quantite,
          avant,
          apres,
          description
        );

        return {
          revendeur: recupererRevendeur(req.params.id)
        };
      });

      const resultat = transaction();

      if (resultat.erreur) {
        return res.status(resultat.statut).json({
          erreur: resultat.erreur
        });
      }

      res.json(resultat.revendeur);
    } catch (erreur) {
      console.error(erreur);
      res.status(500).json({
        erreur: "Impossible de modifier le stock."
      });
    }
  });

  router.put("/:id/statut", (req, res) => {
    try {
      const statut = req.body?.statut;

      if (!["actif", "suspendu"].includes(statut)) {
        return res.status(400).json({
          erreur: "Statut invalide."
        });
      }

      const resultat = db.prepare(`
        UPDATE utilisateurs
        SET statut = ?
        WHERE id = ?
          AND role = 'revendeur'
      `).run(statut, req.params.id);

      if (!resultat.changes) {
        return res.status(404).json({
          erreur: "Revendeur introuvable."
        });
      }

      res.json(recupererRevendeur(req.params.id));
    } catch (erreur) {
      console.error(erreur);
      res.status(500).json({
        erreur: "Impossible de modifier le statut."
      });
    }
  });

  router.get("/:id/historique", (req, res) => {
    try {
      const revendeur = recupererRevendeur(req.params.id);

      if (!revendeur) {
        return res.status(404).json({
          erreur: "Revendeur introuvable."
        });
      }

      const historique = db.prepare(`
        SELECT *
        FROM mouvements_stocks
        WHERE revendeur_id = ?
        ORDER BY date_creation DESC, rowid DESC
      `).all(req.params.id);

      res.json(historique);
    } catch (erreur) {
      console.error(erreur);
      res.status(500).json({
        erreur: "Impossible de charger l'historique."
      });
    }
  });

  return router;
}

module.exports = creerRoutesRevendeurs;
