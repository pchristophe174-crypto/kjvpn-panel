// ============================================================
// KJVPN V5.1.2 - Services rattachés aux abonnements
// Emplacement : dossier backend, à côté de server.js
// ============================================================

class ErreurServices extends Error {
  constructor(statut, message) {
    super(message);
    this.name = "ErreurServices";
    this.statut = statut;
  }
}

function creerAbonnementsServices(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS abonnements_services (
      abonnement_id TEXT NOT NULL,
      service_id,
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (abonnement_id, service_id)
    );

    CREATE INDEX IF NOT EXISTS idx_abonnements_services_service
    ON abonnements_services(service_id);

    CREATE TRIGGER IF NOT EXISTS kjvpn_supprimer_services_avec_abonnement
    AFTER DELETE ON abonnements
    BEGIN
      DELETE FROM abonnements_services WHERE abonnement_id = OLD.id;
    END;

    DELETE FROM abonnements_services
    WHERE abonnement_id NOT IN (SELECT id FROM abonnements);
  `);

  function tableServicesExiste() {
    const ligne = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'services_vpn'")
      .get();
    return !!ligne;
  }

  function serviceParDefaut() {
    if (!tableServicesExiste()) return null;
    return db.prepare("SELECT id, nom, statut FROM services_vpn WHERE par_defaut = 1 LIMIT 1").get() || null;
  }

  // Rattache au service par défaut tout abonnement qui n'a encore aucun service
  // (clients existants, essais gratuits, vouchers...).
  function rattacherOrphelins() {
    const defaut = serviceParDefaut();
    if (!defaut) return 0;
    const resultat = db
      .prepare(`
        INSERT INTO abonnements_services (abonnement_id, service_id)
        SELECT a.id, ?
        FROM abonnements a
        WHERE NOT EXISTS (
          SELECT 1 FROM abonnements_services x WHERE x.abonnement_id = a.id
        )
      `)
      .run(defaut.id);
    return resultat.changes;
  }

  function listerPourAbonnement(abonnementId) {
    if (!tableServicesExiste()) return [];
    return db
      .prepare(`
        SELECT s.id, s.nom, s.protocole, s.reseau_vise, s.statut, s.par_defaut
        FROM abonnements_services x
        INNER JOIN services_vpn s ON s.id = x.service_id
        WHERE x.abonnement_id = ?
        ORDER BY s.par_defaut DESC, s.nom COLLATE NOCASE ASC
      `)
      .all(abonnementId);
  }

  function listerPourClient(clientId) {
    const abonnement = db.prepare("SELECT id FROM abonnements WHERE client_id = ?").get(clientId);
    if (!abonnement) return [];
    return listerPourAbonnement(abonnement.id);
  }

  // Transforme la valeur reçue du navigateur : undefined/null = pas de choix.
  function normaliserListe(valeur) {
    if (valeur === undefined || valeur === null) return null;
    if (!Array.isArray(valeur)) {
      throw new ErreurServices(400, "Liste de services invalide.");
    }
    const uniques = [];
    for (const element of valeur) {
      if (typeof element !== "string" && typeof element !== "number") {
        throw new ErreurServices(400, "Liste de services invalide.");
      }
      const texte = String(element).trim();
      if (!texte) throw new ErreurServices(400, "Liste de services invalide.");
      if (!uniques.includes(texte)) uniques.push(texte);
    }
    if (uniques.length === 0) {
      throw new ErreurServices(400, "Choisis au moins un service.");
    }
    if (uniques.length > 20) {
      throw new ErreurServices(400, "Trop de services sélectionnés.");
    }
    return uniques;
  }

  function serviceUtilisablePar(serviceId, revendeurId) {
    const ligne = db
      .prepare(`
        SELECT 1
        FROM services_revendeurs sr
        INNER JOIN services_vpn s ON s.id = sr.service_id
        WHERE sr.service_id = ?
          AND sr.revendeur_id = ?
          AND sr.autorise = 1
          AND s.statut = 'actif'
      `)
      .get(serviceId, revendeurId);
    return !!ligne;
  }

  // À appeler DANS une transaction déjà ouverte, après la création/mise à jour de l'abonnement.
  // listeIds : tableau d'identifiants (texte) ou null = pas de choix.
  function appliquerChoix(abonnementId, revendeurId, listeIds) {
    rattacherOrphelins();

    const actuels = db
      .prepare("SELECT service_id FROM abonnements_services WHERE abonnement_id = ?")
      .all(abonnementId)
      .map((l) => l.service_id);

    // Pas de choix : on garde l'existant, ou on rattache au service par défaut.
    if (listeIds === null) {
      if (actuels.length === 0) {
        const defaut = serviceParDefaut();
        if (defaut) {
          db.prepare("INSERT OR IGNORE INTO abonnements_services (abonnement_id, service_id) VALUES (?, ?)")
            .run(abonnementId, defaut.id);
        }
      }
      return;
    }

    if (!tableServicesExiste()) {
      throw new ErreurServices(409, "Les services VPN ne sont pas disponibles.");
    }

    const choisis = [];
    for (const idTexte of listeIds) {
      const service = db
        .prepare("SELECT id, nom, statut FROM services_vpn WHERE CAST(id AS TEXT) = ?")
        .get(idTexte);
      if (!service) {
        throw new ErreurServices(404, "Service introuvable.");
      }
      const dejaRattache = actuels.some((a) => String(a) === String(service.id));
      if (!dejaRattache && !serviceUtilisablePar(service.id, revendeurId)) {
        throw new ErreurServices(
          403,
          "Le service « " + service.nom + " » n'est pas disponible pour toi (non autorisé, en maintenance ou désactivé)."
        );
      }
      choisis.push(service.id);
    }

    // Retirer ceux qui ne sont plus choisis, ajouter les nouveaux.
    for (const actuel of actuels) {
      if (!choisis.some((c) => String(c) === String(actuel))) {
        db.prepare("DELETE FROM abonnements_services WHERE abonnement_id = ? AND service_id = ?")
          .run(abonnementId, actuel);
      }
    }
    for (const id of choisis) {
      db.prepare("INSERT OR IGNORE INTO abonnements_services (abonnement_id, service_id) VALUES (?, ?)")
        .run(abonnementId, id);
    }
  }

  // Au démarrage : rattache les abonnements existants si les services sont déjà créés.
  try {
    rattacherOrphelins();
  } catch (e) {
    console.error("Rattachement des abonnements aux services reporté :", e.message);
  }

  return {
    rattacherOrphelins,
    listerPourAbonnement,
    listerPourClient,
    normaliserListe,
    appliquerChoix,
    serviceParDefaut,
    ErreurServices,
  };
}

module.exports = creerAbonnementsServices;
module.exports.ErreurServices = ErreurServices;