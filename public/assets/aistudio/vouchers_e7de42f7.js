const express = require("express");
const { randomBytes, randomUUID } = require("node:crypto");

function creerRoutesVouchers(db) {
  const router = express.Router();

  // =====================================
  // TABLE SQLITE
  // =====================================

  db.exec(`
    CREATE TABLE IF NOT EXISTS vouchers (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      forfait_id TEXT NOT NULL,
      statut TEXT NOT NULL DEFAULT 'disponible',
      client_id TEXT,
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
      date_utilisation TEXT,
      FOREIGN KEY (forfait_id) REFERENCES forfaits(id),
      FOREIGN KEY (client_id) REFERENCES clients(id)
    );

    CREATE INDEX IF NOT EXISTS idx_vouchers_statut
    ON vouchers(statut);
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
      randomUUID(),
      clientId,
      operation,
      description
    );
  }

  // =====================================
  // GENERATION CODE SECURISE
  // =====================================

  function genererCode() {
    const partie1 = randomBytes(4)
      .toString("hex")
      .toUpperCase();

    const partie2 = randomBytes(4)
      .toString("hex")
      .toUpperCase();

    return `KJ-${partie1}-${partie2}`;
  }

  // =====================================
  // LISTE DES VOUCHERS
  // =====================================

  router.get("/", (req, res) => {
    try {
      const vouchers = db.prepare(`
        SELECT
          v.*,
          f.nom AS forfait_nom,
          f.volume,
          f.duree,
          f.prix,
          c.nom AS client_nom
        FROM vouchers v
        LEFT JOIN forfaits f ON f.id = v.forfait_id
        LEFT JOIN clients c ON c.id = v.client_id
        ORDER BY v.date_creation DESC
      `).all();

      res.json(vouchers);

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de charger les vouchers."
      });
    }
  });

  // =====================================
  // GENERER DES VOUCHERS
  // =====================================

  router.post("/generer", (req, res) => {
    try {
      const { forfait_id } = req.body;
      const quantite = Number(req.body.quantite);

      const forfait = db.prepare(`
        SELECT *
        FROM forfaits
        WHERE id = ?
      `).get(forfait_id);

      if (!forfait) {
        return res.status(404).json({
          erreur: "Forfait introuvable."
        });
      }

      if (
        !Number.isInteger(quantite) ||
        quantite < 1 ||
        quantite > 100
      ) {
        return res.status(400).json({
          erreur: "La quantité doit être comprise entre 1 et 100."
        });
      }

      const creer = db.transaction(() => {
        const nouveaux = [];

        const insert = db.prepare(`
          INSERT INTO vouchers (
            id,
            code,
            forfait_id,
            statut
          )
          VALUES (?, ?, ?, 'disponible')
        `);

        for (let i = 0; i < quantite; i++) {
          const voucher = {
            id: randomUUID(),
            code: genererCode(),
            forfait_id
          };

          insert.run(
            voucher.id,
            voucher.code,
            voucher.forfait_id
          );

          nouveaux.push(voucher);
        }

        ajouterHistorique(
          null,
          "generation_vouchers",
          `Génération de ${quantite} voucher(s) pour ${forfait.nom}`
        );

        return nouveaux;
      });

      const vouchers = creer();

      res.status(201).json({
        message: `${quantite} voucher(s) généré(s).`,
        vouchers
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de générer les vouchers."
      });
    }
  });

  // =====================================
  // UTILISER UN VOUCHER
  // =====================================

  router.post("/utiliser", (req, res) => {
    try {
      const { code, client_id } = req.body;

      if (
        typeof code !== "string" ||
        !code.trim() ||
        typeof client_id !== "string" ||
        !client_id.trim()
      ) {
        return res.status(400).json({
          erreur: "Code et client obligatoires."
        });
      }

      const utiliser = db.transaction(() => {
        const voucher = db.prepare(`
          SELECT *
          FROM vouchers
          WHERE code = ?
        `).get(code.trim().toUpperCase());

        if (!voucher) {
          throw new Error("Voucher introuvable.");
        }

        if (voucher.statut !== "disponible") {
          throw new Error("Ce voucher n'est plus disponible.");
        }

        const client = db.prepare(`
          SELECT *
          FROM clients
          WHERE id = ?
        `).get(client_id);

        if (!client) {
          throw new Error("Client introuvable.");
        }

        if (client.statut !== "actif") {
          throw new Error("Ce client est suspendu.");
        }

        const forfait = db.prepare(`
          SELECT *
          FROM forfaits
          WHERE id = ?
        `).get(voucher.forfait_id);

        if (!forfait) {
          throw new Error("Forfait introuvable.");
        }

        const abonnement = db.prepare(`
          SELECT *
          FROM abonnements
          WHERE client_id = ?
        `).get(client_id);

        const maintenant = Date.now();

        if (abonnement) {
          const expirationActuelle =
            new Date(abonnement.expiration).getTime();

          const depart =
            Number.isFinite(expirationActuelle)
              ? Math.max(maintenant, expirationActuelle)
              : maintenant;

          const expiration = new Date(
            depart + forfait.duree * 86400000
          ).toISOString();

          const quota =
            Number(abonnement.quota_restant) +
            Number(forfait.volume);

          db.prepare(`
            UPDATE abonnements
            SET
              forfait_id = ?,
              quota_restant = ?,
              expiration = ?
            WHERE id = ?
          `).run(
            forfait.id,
            quota,
            expiration,
            abonnement.id
          );

        } else {
          const expiration = new Date(
            maintenant + forfait.duree * 86400000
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
            VALUES (?, ?, ?, ?, ?, 'actif')
          `).run(
            randomUUID(),
            client_id,
            forfait.id,
            forfait.volume,
            expiration
          );
        }

        db.prepare(`
          UPDATE vouchers
          SET
            statut = 'utilise',
            client_id = ?,
            date_utilisation = ?
          WHERE id = ?
        `).run(
          client_id,
          new Date().toISOString(),
          voucher.id
        );

        ajouterHistorique(
          client_id,
          "utilisation_voucher",
          `Voucher ${voucher.code} utilisé : ${forfait.nom}, ` +
          `${forfait.volume} Go, ${forfait.duree} jours`
        );

        return {
          code: voucher.code,
          client: client.nom,
          forfait: forfait.nom
        };
      });

      const resultat = utiliser();

      res.json({
        message: "Voucher utilisé avec succès.",
        resultat
      });

    } catch (error) {
      console.error(error);

      res.status(400).json({
        erreur: error.message
      });
    }
  });

  // =====================================
  // ACTIVER / DESACTIVER UN VOUCHER
  // =====================================

  router.put("/:id", (req, res) => {
    try {
      const voucher = db.prepare(`
        SELECT *
        FROM vouchers
        WHERE id = ?
      `).get(req.params.id);

      if (!voucher) {
        return res.status(404).json({
          erreur: "Voucher introuvable."
        });
      }

      if (voucher.statut === "utilise") {
        return res.status(400).json({
          erreur: "Un voucher utilisé ne peut pas être modifié."
        });
      }

      const statut = req.body.statut;

      if (!["disponible", "desactive"].includes(statut)) {
        return res.status(400).json({
          erreur: "Statut invalide."
        });
      }

      const modifier = db.transaction(() => {
        db.prepare(`
          UPDATE vouchers
          SET statut = ?
          WHERE id = ?
        `).run(statut, voucher.id);

        ajouterHistorique(
          null,
          "modification_voucher",
          `Voucher ${voucher.code} : ${statut}`
        );
      });

      modifier();

      res.json({
        message: "Statut du voucher modifié.",
        statut
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de modifier le voucher."
      });
    }
  });

  // =====================================
  // SUPPRIMER UN VOUCHER
  // =====================================

  router.delete("/:id", (req, res) => {
    try {
      const voucher = db.prepare(`
        SELECT *
        FROM vouchers
        WHERE id = ?
      `).get(req.params.id);

      if (!voucher) {
        return res.status(404).json({
          erreur: "Voucher introuvable."
        });
      }

      if (voucher.statut === "utilise") {
        return res.status(400).json({
          erreur: "Impossible de supprimer un voucher déjà utilisé."
        });
      }

      const supprimer = db.transaction(() => {
        db.prepare(`
          DELETE FROM vouchers
          WHERE id = ?
        `).run(voucher.id);

        ajouterHistorique(
          null,
          "suppression_voucher",
          `Suppression du voucher ${voucher.code}`
        );
      });

      supprimer();

      res.json({
        message: "Voucher supprimé."
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Impossible de supprimer le voucher."
      });
    }
  });

  return router;
}

module.exports = creerRoutesVouchers;