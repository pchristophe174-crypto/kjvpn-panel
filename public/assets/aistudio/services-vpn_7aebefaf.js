const express = require("express");
const crypto = require("node:crypto");

class ErreurMetier extends Error {
  constructor(message, statut) {
    super(message);
    this.statut = statut || 400;
  }
}

const PROTOCOLES = ["VLESS", "UDP", "WireGuard", "Hysteria 2", "Autre"];
const STATUTS = ["actif", "maintenance", "desactive"];

function normaliser(valeur) {
  return String(valeur == null ? "" : valeur).replace(/\s+/g, " ").trim();
}

function enMiddlewares(x) {
  return [].concat(x).filter((m) => typeof m === "function");
}

function creerServicesVpn(db, authentification) {
  const exigerConnexion = enMiddlewares(authentification && authentification.exigerConnexion);
  const exigerSuperAdmin = enMiddlewares(authentification && authentification.exigerSuperAdmin);
  if (exigerConnexion.length === 0) {
    throw new Error("services-vpn : authentification.exigerConnexion est introuvable.");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS services_vpn (
      id TEXT PRIMARY KEY,
      nom TEXT NOT NULL,
      protocole TEXT NOT NULL,
      reseau_vise TEXT NOT NULL DEFAULT 'Tous réseaux',
      description TEXT,
      statut TEXT NOT NULL DEFAULT 'actif',
      par_defaut INTEGER NOT NULL DEFAULT 0,
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
      date_modification TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_services_vpn_nom ON services_vpn(nom COLLATE NOCASE);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_services_vpn_defaut ON services_vpn(par_defaut) WHERE par_defaut = 1;
    CREATE TABLE IF NOT EXISTS services_revendeurs (
      service_id TEXT NOT NULL,
      revendeur_id TEXT NOT NULL,
      autorise INTEGER NOT NULL DEFAULT 1,
      date_modification TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (service_id, revendeur_id)
    );
  `);

  const colonnes = db.prepare("PRAGMA table_info(services_vpn)").all().map((c) => c.name);
  ["id", "nom", "protocole", "reseau_vise", "description", "statut", "par_defaut"].forEach((c) => {
    if (!colonnes.includes(c)) {
      throw new Error("services-vpn : la table services_vpn existe déjà avec une autre structure (colonne manquante : " + c + ").");
    }
  });

  if (db.prepare("SELECT COUNT(*) AS n FROM services_vpn").get().n === 0) {
    db.prepare(
      "INSERT INTO services_vpn (id, nom, protocole, reseau_vise, description, statut, par_defaut) VALUES (?, ?, ?, ?, ?, 'actif', 1)"
    ).run(
      crypto.randomUUID(),
      "KJVPN Standard",
      "VLESS",
      "Tous réseaux",
      "Service principal KJVPN, sans réseau particulier visé."
    );
  }

  function synchroniser() {
    const defaut = db.prepare("SELECT id FROM services_vpn WHERE par_defaut = 1").get();
    if (!defaut) return;
    db.prepare(
      "INSERT OR IGNORE INTO services_revendeurs (service_id, revendeur_id, autorise) SELECT ?, id, 1 FROM utilisateurs WHERE role = 'revendeur'"
    ).run(defaut.id);
  }
  synchroniser();

  function lireService(id) {
    const s = db.prepare("SELECT * FROM services_vpn WHERE id = ?").get(String(id || ""));
    if (!s) throw new ErreurMetier("Service introuvable.", 404);
    return s;
  }

  function preparer(corps, base) {
    const c = corps || {};
    const a = base || {};

    const nom = c.nom !== undefined ? normaliser(c.nom) : a.nom || "";
    if (nom.length < 2 || nom.length > 60) throw new ErreurMetier("Le nom doit contenir entre 2 et 60 caractères.", 400);

    const brut = c.protocole !== undefined ? normaliser(c.protocole) : a.protocole || "";
    const protocole = PROTOCOLES.find((p) => p.toLowerCase() === brut.toLowerCase());
    if (!protocole) throw new ErreurMetier("Protocole invalide. Choix possibles : " + PROTOCOLES.join(", ") + ".", 400);

    const reseauBrut = c.reseau_vise !== undefined ? normaliser(c.reseau_vise) : a.reseau_vise || "";
    const reseau = reseauBrut || "Tous réseaux";
    if (reseau.length > 60) throw new ErreurMetier("Le réseau visé est limité à 60 caractères.", 400);

    const description = c.description !== undefined ? normaliser(c.description) : a.description || "";
    if (description.length > 300) throw new ErreurMetier("La description est limitée à 300 caractères.", 400);

    const statut = c.statut !== undefined ? String(c.statut).toLowerCase() : a.statut || "actif";
    if (!STATUTS.includes(statut)) throw new ErreurMetier("Statut invalide (actif, maintenance ou desactive).", 400);

    return { nom, protocole, reseau_vise: reseau, description, statut };
  }

  function creerService(corps) {
    const d = preparer(corps, null);
    if (db.prepare("SELECT 1 FROM services_vpn WHERE nom = ? COLLATE NOCASE").get(d.nom)) {
      throw new ErreurMetier("Un service porte déjà ce nom.", 409);
    }
    const id = crypto.randomUUID();
    db.prepare(
      "INSERT INTO services_vpn (id, nom, protocole, reseau_vise, description, statut, par_defaut) VALUES (?, ?, ?, ?, ?, ?, 0)"
    ).run(id, d.nom, d.protocole, d.reseau_vise, d.description, d.statut);
    return { succes: true, message: "Service créé.", service: lireService(id) };
  }

  function modifierService(id, corps) {
    const actuel = lireService(id);
    const d = preparer(corps, actuel);
    if (db.prepare("SELECT 1 FROM services_vpn WHERE nom = ? COLLATE NOCASE AND id != ?").get(d.nom, actuel.id)) {
      throw new ErreurMetier("Un autre service porte déjà ce nom.", 409);
    }
    if (actuel.par_defaut === 1 && d.statut === "desactive") {
      throw new ErreurMetier("Le service par défaut ne peut pas être désactivé. Définis d'abord un autre service par défaut.", 409);
    }
    db.prepare(
      "UPDATE services_vpn SET nom = ?, protocole = ?, reseau_vise = ?, description = ?, statut = ?, date_modification = CURRENT_TIMESTAMP WHERE id = ?"
    ).run(d.nom, d.protocole, d.reseau_vise, d.description, d.statut, actuel.id);
    return { succes: true, message: "Service modifié.", service: lireService(actuel.id) };
  }

  function definirParDefaut(id) {
    const service = lireService(id);
    if (service.statut !== "actif") {
      throw new ErreurMetier("Seul un service actif peut devenir le service par défaut.", 409);
    }
    db.transaction(() => {
      db.prepare("UPDATE services_vpn SET par_defaut = 0 WHERE par_defaut = 1").run();
      db.prepare("UPDATE services_vpn SET par_defaut = 1, date_modification = CURRENT_TIMESTAMP WHERE id = ?").run(service.id);
      synchroniser();
    })();
    return { succes: true, message: "« " + service.nom + " » est maintenant le service par défaut.", service: lireService(service.id) };
  }

  function definirAutorisation(serviceId, revendeurId, autorise) {
    if (typeof autorise !== "boolean") throw new ErreurMetier("Le champ « autorise » doit être true ou false.", 400);
    const service = lireService(serviceId);
    const revendeur = db.prepare("SELECT id, identifiant FROM utilisateurs WHERE id = ? AND role = 'revendeur'").get(String(revendeurId || ""));
    if (!revendeur) throw new ErreurMetier("Revendeur introuvable.", 404);
    db.prepare(
      "INSERT INTO services_revendeurs (service_id, revendeur_id, autorise) VALUES (?, ?, ?) ON CONFLICT(service_id, revendeur_id) DO UPDATE SET autorise = excluded.autorise, date_modification = CURRENT_TIMESTAMP"
    ).run(service.id, revendeur.id, autorise ? 1 : 0);
    return {
      succes: true,
      message: autorise
        ? "« " + service.nom + " » autorisé pour " + revendeur.identifiant + "."
        : "« " + service.nom + " » retiré à " + revendeur.identifiant + ".",
    };
  }

  function listerServices() {
    const services = db
      .prepare(
        `SELECT s.*,
           (SELECT COUNT(*) FROM services_revendeurs sr JOIN utilisateurs u ON u.id = sr.revendeur_id
             WHERE sr.service_id = s.id AND sr.autorise = 1 AND u.role = 'revendeur') AS nb_revendeurs
         FROM services_vpn s
         ORDER BY s.par_defaut DESC, s.nom COLLATE NOCASE`
      )
      .all();
    const compte = (st) => services.filter((s) => s.statut === st).length;
    const nbRev = db
      .prepare("SELECT COUNT(*) AS n FROM utilisateurs WHERE role = 'revendeur' AND LOWER(statut) = 'actif'")
      .get().n;
    return {
      succes: true,
      statistiques: {
        total: services.length,
        actifs: compte("actif"),
        maintenance: compte("maintenance"),
        desactives: compte("desactive"),
        revendeurs_actifs: nbRev,
      },
      services,
    };
  }

  function listerAutorisations() {
    synchroniser();
    const revendeurs = db
      .prepare("SELECT id, identifiant, statut FROM utilisateurs WHERE role = 'revendeur' ORDER BY identifiant COLLATE NOCASE")
      .all();
    const lignes = db.prepare("SELECT service_id, revendeur_id FROM services_revendeurs WHERE autorise = 1").all();
    return {
      succes: true,
      revendeurs: revendeurs.map((r) => ({
        id: r.id,
        identifiant: r.identifiant,
        statut: r.statut,
        services: lignes.filter((l) => l.revendeur_id === r.id).map((l) => l.service_id),
      })),
    };
  }

  function listerPourRevendeur(revendeurId) {
    synchroniser();
    const services = db
      .prepare(
        `SELECT s.id, s.nom, s.protocole, s.reseau_vise, s.description, s.statut, s.par_defaut
         FROM services_vpn s
         JOIN services_revendeurs sr ON sr.service_id = s.id
         WHERE sr.revendeur_id = ? AND sr.autorise = 1 AND s.statut != 'desactive'
         ORDER BY s.par_defaut DESC, s.nom COLLATE NOCASE`
      )
      .all(revendeurId);
    return { succes: true, services };
  }

  function serviceUtilisable(revendeurId, serviceId) {
    const ligne = db
      .prepare(
        `SELECT s.statut FROM services_vpn s
         JOIN services_revendeurs sr ON sr.service_id = s.id
         WHERE s.id = ? AND sr.revendeur_id = ? AND sr.autorise = 1`
      )
      .get(String(serviceId || ""), String(revendeurId || ""));
    return !!ligne && ligne.statut === "actif";
  }

  function gerer(fonction) {
    return (req, res) => {
      try {
        res.json(fonction(req));
      } catch (e) {
        if (e instanceof ErreurMetier) return res.status(e.statut).json({ succes: false, erreur: e.message });
        console.error("services-vpn :", e);
        res.status(500).json({ succes: false, erreur: "Erreur interne du serveur." });
      }
    };
  }

  const superAdmin = express.Router();
  if (exigerSuperAdmin.length > 0) superAdmin.use(...exigerSuperAdmin);
  superAdmin.get("/", gerer(() => listerServices()));
  superAdmin.get("/revendeurs", gerer(() => listerAutorisations()));
  superAdmin.post("/", gerer((req) => creerService(req.body)));
  superAdmin.put("/:id", gerer((req) => modifierService(req.params.id, req.body)));
  superAdmin.post("/:id/par-defaut", gerer((req) => definirParDefaut(req.params.id)));
  superAdmin.put(
    "/:id/autorisations/:revendeurId",
    gerer((req) => definirAutorisation(req.params.id, req.params.revendeurId, (req.body || {}).autorise))
  );

  function verifierRevendeur(req, res, next) {
    const u = req.utilisateur;
    if (!u || u.role !== "revendeur") {
      return res.status(403).json({ succes: false, erreur: "Espace réservé aux revendeurs." });
    }
    const ligne = db.prepare("SELECT statut FROM utilisateurs WHERE id = ?").get(u.id);
    if (!ligne || String(ligne.statut).toLowerCase() !== "actif") {
      return res.status(403).json({ succes: false, erreur: "Compte revendeur non actif." });
    }
    next();
  }

  const revendeur = express.Router();
  revendeur.use(...exigerConnexion, verifierRevendeur);
  revendeur.get("/", gerer((req) => listerPourRevendeur(req.utilisateur.id)));

  return {
    superAdmin,
    revendeur,
    outils: {
      creerService,
      modifierService,
      definirParDefaut,
      definirAutorisation,
      listerServices,
      listerAutorisations,
      listerPourRevendeur,
      serviceUtilisable,
      ErreurMetier,
    },
  };
}

module.exports = creerServicesVpn;