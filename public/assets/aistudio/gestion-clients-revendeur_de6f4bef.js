const express = require("express");
const crypto = require("node:crypto");

class ErreurMetier extends Error {
  constructor(message, statut) {
    super(message);
    this.statut = statut || 400;
  }
}

function arrondir(valeur) {
  return Math.round((Number(valeur) || 0) * 1000) / 1000;
}

function creerGestionClients(db, authentification) {
  const exiger = authentification && authentification.exigerConnexion;
  if (typeof exiger !== "function") {
    throw new Error("gestion-clients-revendeur : authentification.exigerConnexion est introuvable.");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS go_retours_revendeur (
      id TEXT PRIMARY KEY,
      revendeur_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      client_nom TEXT,
      abonnement_id TEXT,
      mode TEXT NOT NULL,
      quota_restant REAL NOT NULL DEFAULT 0,
      go_clos REAL NOT NULL DEFAULT 0,
      go_remis REAL NOT NULL DEFAULT 0,
      remise_demandee INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_go_retours_client ON go_retours_revendeur(client_id, revendeur_id);
  `);

  function lireClient(clientId, revendeurId) {
    const client = db
      .prepare("SELECT id, nom FROM clients WHERE id = ? AND revendeur_id = ?")
      .get(String(clientId || ""), revendeurId);
    if (!client) throw new ErreurMetier("Client introuvable.", 404);
    return client;
  }

  function calculer(client, revendeurId) {
    const abonnement =
      db
        .prepare("SELECT id, quota_restant, expiration, statut FROM abonnements WHERE client_id = ?")
        .get(client.id) || null;

    const total = Number(
      db
        .prepare(
          "SELECT COALESCE(SUM(quantite_go), 0) AS t FROM distributions_revendeurs WHERE client_id = ? AND revendeur_id = ? AND quantite_go > 0"
        )
        .get(client.id, revendeurId).t
    ) || 0;

    const clos = Number(
      db
        .prepare("SELECT COALESCE(SUM(go_clos), 0) AS t FROM go_retours_revendeur WHERE client_id = ? AND revendeur_id = ?")
        .get(client.id, revendeurId).t
    ) || 0;

    const nbAppareils = Number(db.prepare("SELECT COUNT(*) AS n FROM appareils WHERE client_id = ?").get(client.id).n) || 0;

    const disponible = Math.max(0, arrondir(total - clos));
    const quota = abonnement ? arrondir(abonnement.quota_restant) : 0;

    let recuperables = 0;
    let code = null;
    let texte = null;
    let info = null;
    let expire = false;

    if (!abonnement) {
      code = "aucun_abonnement";
      texte = "Ce client n'a pas d'abonnement.";
    } else {
      const t = Date.parse(abonnement.expiration);
      expire = Number.isFinite(t) && t <= Date.now();
      if (expire) {
        code = "expire";
        texte = "L'abonnement est expiré : ses Go sont perdus.";
      } else if (quota <= 0) {
        code = "solde_nul";
        texte = "Il ne reste aucun Go à remettre.";
      } else if (disponible <= 0) {
        code = "essai_gratuit";
        texte = "Ces Go viennent d'un essai gratuit offert par KJVPN : ils ne sont pas remis dans ton stock.";
      } else {
        recuperables = arrondir(Math.min(quota, disponible));
        if (quota > recuperables) {
          info = arrondir(quota - recuperables) + " Go viennent d'un essai gratuit et ne seront pas remis dans ton stock.";
        }
      }
    }

    return {
      abonnement,
      quota,
      expire,
      total_distribue: arrondir(total),
      deja_clos: arrondir(clos),
      disponible_debit: disponible,
      nb_appareils: nbAppareils,
      go_recuperables: recuperables,
      raison_code: code,
      raison: texte,
      info,
    };
  }

  function apercu(clientId, revendeurId) {
    const client = lireClient(clientId, revendeurId);
    const calc = calculer(client, revendeurId);
    const stock = db.prepare("SELECT stock_go FROM stocks_revendeurs WHERE utilisateur_id = ?").get(revendeurId);
    return {
      succes: true,
      client: { id: client.id, nom: client.nom },
      abonnement: calc.abonnement
        ? { quota_restant: calc.quota, expiration: calc.abonnement.expiration, expire: calc.expire }
        : null,
      nb_appareils: calc.nb_appareils,
      go_recuperables: calc.go_recuperables,
      raison_code: calc.raison_code,
      raison: calc.raison,
      info: calc.info,
      stock_actuel: stock ? arrondir(stock.stock_go) : 0,
    };
  }

  function sansCleEtrangere(fonction) {
    const avant = db.pragma("foreign_keys", { simple: true });
    db.pragma("foreign_keys = OFF");
    try {
      return fonction();
    } finally {
      db.pragma("foreign_keys = " + (avant ? "ON" : "OFF"));
    }
  }

  function executer(mode, clientId, revendeurId, options) {
    const opt = options || {};
    const recuperer = opt.recuperer_go === true;
    const note = String(opt.note || "").trim().slice(0, 200);

    const transaction = db.transaction(() => {
      const client = lireClient(clientId, revendeurId);
      const calc = calculer(client, revendeurId);

      if (mode === "abonnement" && !calc.abonnement) {
        throw new ErreurMetier("Ce client n'a pas d'abonnement à retirer.", 409);
      }

      const go = recuperer ? calc.go_recuperables : 0;
      const ligneStock = db.prepare("SELECT stock_go FROM stocks_revendeurs WHERE utilisateur_id = ?").get(revendeurId);
      let stockApres = ligneStock ? arrondir(ligneStock.stock_go) : 0;

      if (go > 0) {
        if (!ligneStock) throw new ErreurMetier("Stock du revendeur introuvable.", 409);
        const stockAvant = arrondir(ligneStock.stock_go);
        stockApres = arrondir(stockAvant + go);
        db.prepare("UPDATE stocks_revendeurs SET stock_go = ? WHERE utilisateur_id = ?").run(stockApres, revendeurId);
        db.prepare(
          "INSERT INTO mouvements_stocks (id, revendeur_id, type, quantite_go, stock_avant, stock_apres, description) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).run(
          crypto.randomUUID(),
          revendeurId,
          "retour_go",
          go,
          stockAvant,
          stockApres,
          "Go récupérés : client " + client.nom + (note ? " — " + note : "")
        );
      }

      db.prepare(
        "INSERT INTO go_retours_revendeur (id, revendeur_id, client_id, client_nom, abonnement_id, mode, quota_restant, go_clos, go_remis, remise_demandee, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(
        crypto.randomUUID(),
        revendeurId,
        client.id,
        client.nom,
        calc.abonnement ? calc.abonnement.id : null,
        mode,
        calc.quota,
        calc.disponible_debit,
        go,
        recuperer ? 1 : 0,
        note || null
      );

      if (mode === "client") {
        db.prepare("DELETE FROM appareils WHERE client_id = ?").run(client.id);
        db.prepare("DELETE FROM abonnements WHERE client_id = ?").run(client.id);
        db.prepare("DELETE FROM clients WHERE id = ? AND revendeur_id = ?").run(client.id, revendeurId);
      } else {
        db.prepare("DELETE FROM abonnements WHERE client_id = ?").run(client.id);
      }

      const detailGo = go > 0 ? go + " Go remis dans le stock" : "aucun Go remis dans le stock";
      db.prepare("INSERT INTO historique (id, client_id, operation, description) VALUES (?, ?, ?, ?)").run(
        crypto.randomUUID(),
        client.id,
        mode === "client" ? "suppression_client_revendeur" : "retrait_abonnement_revendeur",
        (mode === "client" ? "Client « " + client.nom + " » supprimé" : "Abonnement retiré") +
          " (" + detailGo + ")" + (note ? " — " + note : "")
      );

      return {
        succes: true,
        message:
          (mode === "client" ? "Client supprimé." : "Abonnement retiré.") +
          (go > 0 ? " " + go + " Go ont été remis dans ton stock." : ""),
        go_remis: go,
        stock_apres: stockApres,
      };
    });

    return sansCleEtrangere(() => transaction());
  }

  const retirerAbonnement = (clientId, revendeurId, options) => executer("abonnement", clientId, revendeurId, options);
  const supprimerClient = (clientId, revendeurId, options) => executer("client", clientId, revendeurId, options);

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

  function gerer(fonction) {
    return (req, res) => {
      try {
        res.json(fonction(req));
      } catch (e) {
        if (e instanceof ErreurMetier) {
          return res.status(e.statut).json({ succes: false, erreur: e.message });
        }
        console.error("gestion-clients-revendeur :", e);
        res.status(500).json({ succes: false, erreur: "Erreur interne du serveur." });
      }
    };
  }

  const revendeur = express.Router();
  revendeur.use(exiger, verifierRevendeur);

  revendeur.get("/:id/apercu", gerer((req) => apercu(req.params.id, req.utilisateur.id)));
  revendeur.post("/:id/retirer-abonnement", gerer((req) => retirerAbonnement(req.params.id, req.utilisateur.id, req.body)));
  revendeur.post("/:id/supprimer", gerer((req) => supprimerClient(req.params.id, req.utilisateur.id, req.body)));

  return { revendeur, outils: { apercu, retirerAbonnement, supprimerClient, ErreurMetier } };
}

module.exports = creerGestionClients;