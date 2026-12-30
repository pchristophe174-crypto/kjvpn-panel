const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");

function creerAuthentification(db) {
  const router = express.Router();

  // =====================================
  // TABLE UTILISATEURS
  // =====================================

  db.exec(`
    CREATE TABLE IF NOT EXISTS utilisateurs (
      id TEXT PRIMARY KEY,
      identifiant TEXT NOT NULL UNIQUE,
      mot_de_passe TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'revendeur',
      statut TEXT NOT NULL DEFAULT 'actif',
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // =====================================
  // LIMITATION DES TENTATIVES
  // =====================================

  const limiterConnexion = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      erreur: "Trop de tentatives. Réessaie dans 15 minutes."
    }
  });

  // =====================================
  // CONNEXION
  // =====================================

  router.post("/connexion", limiterConnexion, async (req, res) => {
    try {
      const { identifiant, mot_de_passe } = req.body;

      if (
        typeof identifiant !== "string" ||
        typeof mot_de_passe !== "string"
      ) {
        return res.status(400).json({
          erreur: "Identifiant et mot de passe obligatoires."
        });
      }

      const utilisateur = db.prepare(`
        SELECT *
        FROM utilisateurs
        WHERE identifiant = ?
      `).get(identifiant.trim());

      if (!utilisateur || utilisateur.statut !== "actif") {
        return res.status(401).json({
          erreur: "Identifiants incorrects."
        });
      }

      const valide = await bcrypt.compare(
        mot_de_passe,
        utilisateur.mot_de_passe
      );

      if (!valide) {
        return res.status(401).json({
          erreur: "Identifiants incorrects."
        });
      }

      req.session.regenerate(error => {
        if (error) {
          return res.status(500).json({
            erreur: "Impossible de créer la session."
          });
        }

        req.session.utilisateur = {
          id: utilisateur.id,
          identifiant: utilisateur.identifiant,
          role: utilisateur.role
        };

        req.session.save(error => {
          if (error) {
            return res.status(500).json({
              erreur: "Impossible d'enregistrer la session."
            });
          }

          res.json({
            message: "Connexion réussie.",
            utilisateur: req.session.utilisateur
          });
        });
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        erreur: "Erreur de connexion."
      });
    }
  });

  // =====================================
  // VERIFIER LA SESSION
  // =====================================

  router.get("/session", (req, res) => {
    const session = req.session?.utilisateur;

    if (!session) {
      return res.status(401).json({
        erreur: "Connexion requise."
      });
    }

    const utilisateur = db.prepare(`
      SELECT id, identifiant, role, statut
      FROM utilisateurs
      WHERE id = ?
    `).get(session.id);

    if (!utilisateur || utilisateur.statut !== "actif") {
      return res.status(401).json({
        erreur: "Session invalide."
      });
    }

    res.json({
      utilisateur: {
        id: utilisateur.id,
        identifiant: utilisateur.identifiant,
        role: utilisateur.role
      }
    });
  });

  // =====================================
  // DECONNEXION
  // =====================================

  router.post("/deconnexion", (req, res) => {
    if (!req.session) {
      return res.json({
        message: "Déconnexion effectuée."
      });
    }

    req.session.destroy(error => {
      if (error) {
        return res.status(500).json({
          erreur: "Erreur de déconnexion."
        });
      }

      res.clearCookie("kjvpn.sid");

      res.json({
        message: "Déconnexion réussie."
      });
    });
  });

  // =====================================
  // PROTECTION DES API
  // =====================================

  function exigerConnexion(req, res, next) {
    const session = req.session?.utilisateur;

    if (!session) {
      return res.status(401).json({
        erreur: "Connexion administrateur requise."
      });
    }

    const utilisateur = db.prepare(`
      SELECT id, identifiant, role, statut
      FROM utilisateurs
      WHERE id = ?
    `).get(session.id);

    if (!utilisateur || utilisateur.statut !== "actif") {
      return res.status(401).json({
        erreur: "Compte désactivé ou session invalide."
      });
    }

    req.utilisateur = utilisateur;

    next();
  }

  function exigerSuperAdmin(req, res, next) {
    exigerConnexion(req, res, () => {
      if (req.utilisateur.role !== "super_admin") {
        return res.status(403).json({
          erreur: "Accès réservé au Super Admin."
        });
      }

      next();
    });
  }

  return {
    router,
    exigerConnexion,
    exigerSuperAdmin
  };
}

module.exports = creerAuthentification;