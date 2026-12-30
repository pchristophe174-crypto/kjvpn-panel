"use strict";

// KJVPN - Serveurs VPN avances (V6.0, sous-etape A)
// Module reserve au Super Admin, monte sur /api/serveurs-avances.
// - Analyse d'un lien vless:// (l'UUID est verifie puis jete, jamais conserve)
// - Enregistrement de points d'entree VLESS (TCP / WebSocket)
// - Configuration de serveurs UDP (WireGuard, Hysteria 2, Autre UDP)
// - Liste des domaines autorises (par defaut : kjfbtech.xyz)

const crypto = require("crypto");
const net = require("net");
const express = require("express");

const DOMAINES_PAR_DEFAUT = ["kjfbtech.xyz"];
const MAX_DOMAINES = 20;
const PROTOCOLES_UDP = ["WireGuard", "Hysteria 2", "Autre UDP"];
const TRANSPORTS_VLESS = ["TCP", "WebSocket"];
const STATUTS = ["actif", "inactif"];

const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGEX_DOMAINE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

class ErreurValidation extends Error {
  constructor(message, code) {
    super(message);
    this.code = code || 400;
  }
}

function nettoyerTexte(valeur, min, max, libelle) {
  if (typeof valeur !== "string") {
    throw new ErreurValidation(libelle + " est obligatoire.");
  }
  const texte = valeur
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (texte.length < min || texte.length > max) {
    throw new ErreurValidation(
      libelle + " doit contenir entre " + min + " et " + max + " caractères."
    );
  }
  return texte;
}

function normaliserDomaine(valeur) {
  if (typeof valeur !== "string") return null;
  let d = valeur.trim().toLowerCase();
  d = d.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  d = d.split(/[\/?#]/)[0];
  d = d.replace(/^\*\./, "");
  d = d.replace(/\.$/, "");
  if (net.isIP(d)) return null;
  if (!REGEX_DOMAINE.test(d)) return null;
  return d;
}

function domaineAutorise(hote, domaines) {
  if (typeof hote !== "string" || !hote) return false;
  const h = hote.toLowerCase();
  return domaines.some((d) => h === d || h.endsWith("." + d));
}

function lireStatut(valeur) {
  if (valeur === undefined || valeur === null || valeur === "") return "actif";
  const s = String(valeur).trim().toLowerCase();
  if (!STATUTS.includes(s)) {
    throw new ErreurValidation("Le statut doit être « actif » ou « inactif ».");
  }
  return s;
}

function lirePort(valeur) {
  const port = Number(valeur);
  if (valeur === "" || valeur === null || valeur === undefined ||
      !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ErreurValidation("Le port doit être un nombre entier entre 1 et 65535.");
  }
  return port;
}

function creerServeursAvances(db, authentification) {
  if (!db) throw new Error("serveurs-avances : base de données manquante.");
  if (!authentification || typeof authentification.exigerSuperAdmin !== "function") {
    throw new Error("serveurs-avances : authentification.exigerSuperAdmin manquante.");
  }

  // ---------- Migration (repetable) ----------
  function migrer() {
    const colonnes = db.prepare("PRAGMA table_info(serveurs)").all().map((c) => c.name);
    const ajouts = [
      ["sni", "TEXT"],
      ["host_ws", "TEXT"],
      ["chemin", "TEXT"],
      ["source", "TEXT"],
      ["options_udp", "TEXT"],
    ];
    for (const [nom, type] of ajouts) {
      if (!colonnes.includes(nom)) {
        db.exec("ALTER TABLE serveurs ADD COLUMN " + nom + " " + type);
      }
    }
    db.exec(
      "CREATE TABLE IF NOT EXISTS serveurs_parametres (" +
        "cle TEXT PRIMARY KEY, " +
        "valeur TEXT NOT NULL, " +
        "date_modification TEXT)"
    );
    db.prepare(
      "INSERT OR IGNORE INTO serveurs_parametres (cle, valeur, date_modification) VALUES (?, ?, ?)"
    ).run("domaines_autorises", JSON.stringify(DOMAINES_PAR_DEFAUT), new Date().toISOString());
  }

  // ---------- Domaines autorises ----------
  function lireDomaines() {
    const ligne = db
      .prepare("SELECT valeur FROM serveurs_parametres WHERE cle = 'domaines_autorises'")
      .get();
    if (ligne) {
      try {
        const liste = JSON.parse(ligne.valeur);
        if (Array.isArray(liste)) {
          const propres = liste.map(normaliserDomaine).filter(Boolean);
          if (propres.length) return propres;
        }
      } catch (e) {
        // valeur illisible : on retombe sur le defaut
      }
    }
    return DOMAINES_PAR_DEFAUT.slice();
  }

  function ecrireDomaines(entree) {
    let liste = entree;
    if (typeof liste === "string") liste = liste.split(/[\n,;\s]+/);
    if (!Array.isArray(liste)) {
      throw new ErreurValidation("La liste des domaines est invalide.");
    }
    const resultat = [];
    let numero = 0;
    for (const brut of liste) {
      numero += 1;
      if (typeof brut === "string" && brut.trim() === "") continue;
      const d = normaliserDomaine(brut);
      if (!d) {
        throw new ErreurValidation("Domaine invalide (élément n° " + numero + ").");
      }
      if (!resultat.includes(d)) resultat.push(d);
    }
    if (resultat.length === 0) {
      throw new ErreurValidation("Garde au moins un domaine autorisé.");
    }
    if (resultat.length > MAX_DOMAINES) {
      throw new ErreurValidation("Maximum " + MAX_DOMAINES + " domaines autorisés.");
    }
    db.prepare(
      "INSERT INTO serveurs_parametres (cle, valeur, date_modification) VALUES ('domaines_autorises', ?, ?) " +
        "ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur, date_modification = excluded.date_modification"
    ).run(JSON.stringify(resultat), new Date().toISOString());
    return resultat;
  }

  // ---------- Historique (best effort, ne bloque jamais) ----------
  function ecrireHistorique(operation, description) {
    try {
      const colonnes = db.prepare("PRAGMA table_info(historique)").all();
      if (!colonnes.length) return false;
      const valeurs = {};
      const maintenant = new Date().toISOString();
      for (const c of colonnes) {
        const nom = c.name;
        if (nom === "id") {
          if (/INT/i.test(c.type || "")) continue;
          valeurs.id = crypto.randomUUID();
        } else if (nom === "operation") {
          valeurs.operation = operation;
        } else if (nom === "description") {
          valeurs.description = description;
        } else if (nom === "client_id") {
          valeurs.client_id = null;
        } else if (/^date/i.test(nom) || nom === "created_at") {
          valeurs[nom] = maintenant;
        }
      }
      const noms = Object.keys(valeurs);
      if (!noms.length) return false;
      db.prepare(
        "INSERT INTO historique (" + noms.join(", ") + ") VALUES (" +
          noms.map(() => "?").join(", ") + ")"
      ).run(...noms.map((n) => valeurs[n]));
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---------- Analyse d'un lien VLESS ----------
  function analyserLienVless(lienBrut, domaines) {
    if (typeof lienBrut !== "string" || lienBrut.trim() === "") {
      throw new ErreurValidation("Colle un lien vless://.");
    }
    const lien = lienBrut.trim();
    if (lien.length > 2000) throw new ErreurValidation("Le lien est trop long.");
    if (/[\r\n]/.test(lien)) throw new ErreurValidation("Colle un seul lien à la fois.");
    if (!/^vless:\/\//i.test(lien)) {
      throw new ErreurValidation("Ce n'est pas un lien vless://.");
    }

    let url;
    try {
      url = new URL(lien);
    } catch (e) {
      throw new ErreurValidation("Le lien VLESS est illisible.");
    }

    // L'UUID est seulement verifie, puis jete.
    let uuid = "";
    try {
      uuid = decodeURIComponent(url.username || "");
    } catch (e) {
      uuid = "";
    }
    if (!REGEX_UUID.test(uuid)) {
      throw new ErreurValidation("Le lien ne contient pas d'identifiant utilisateur valide.");
    }
    uuid = null;

    const hote = (url.hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
    if (!hote) throw new ErreurValidation("Le lien contient une adresse IP");
    if (net.isIP(hote)) {
      throw new ErreurValidation(
        "Utilise une adresse IP (pas un nom de domaine) dans le lien."
      );
    }
    if (!REGEX_DOMAINE.test(hote)) {
      throw new ErreurValidation("L'adresse du lien n'est pas une adresse IP valide.");
    }
    const port = lirePort(url.port);

    const params = url.searchParams;
    const lire = (cle) => (params.get(cle) || "").trim();

    const typeBrut = (lire("type") || "tcp").toLowerCase();
    let transport;
    if (typeBrut === "tcp") transport = "TCP";
    else if (typeBrut === "ws") transport = "WebSocket";
    else {
      throw new ErreurValidation(
        "Ce transport n'est pas pris en charge (TCP et WebSocket seulement)."
      );
    }

    const securiteBrute = (lire("security") || "none").toLowerCase();
    let securite;
    if (securiteBrute === "tls") securite = "TLS";
    else if (securiteBrute === "none") securite = "aucune";
    else if (securiteBrute === "reality") {
      throw new ErreurValidation("REALITY n'est pas pris en charge (TLS ou aucune seulement).");
    } else {
      throw new ErreurValidation("Cette sécurité n'est pas prise en charge (TLS ou aucune).");
    }

    const chiffrement = (lire("encryption") || "none").toLowerCase();
    if (chiffrement !== "none") {
      throw new ErreurValidation("Le paramètre encryption doit valoir « none ».");
    }

    let sni = null;
    const sniBrut = lire("sni") || lire("peer");
    if (sniBrut) {
      sni = normaliserDomaine(sniBrut);
      if (!sni) throw new ErreurValidation("Le SNI du lien est invalide.");
    }

    let hostWs = null;
    const hostBrut = lire("host");
    if (hostBrut) {
      const h = normaliserDomaine(hostBrut);
      if (!h) throw new ErreurValidation("Le paramètre host du lien est invalide.");
      if (transport === "WebSocket") hostWs = h;
      if (!domaineAutorise(h, domaines)) {
        throw new ErreurValidation(
          "Le host du lien n'est pas dans tes domaines autorisés."
        );
      }
    }

    let chemin = null;
    const cheminBrut = lire("path");
    if (cheminBrut) {
      if (/[\u0000-\u001f\u007f]/.test(cheminBrut) || cheminBrut.length > 200 ||
          !cheminBrut.startsWith("/")) {
        throw new ErreurValidation(
          "Le chemin doit commencer par « / » et faire 200 caractères au maximum."
        );
      }
      if (transport === "WebSocket") chemin = cheminBrut;
    }

    if (!domaineAutorise(hote, domaines)) {
      throw new ErreurValidation(
        "L'adresse du lien n'est pas dans tes domaines autorisés."
      );
    }
    if (sni && !domaineAutorise(sni, domaines)) {
      throw new ErreurValidation("Le SNI du lien n'est pas dans tes domaines autorisés.");
    }

    let nom = "";
    try {
      nom = decodeURIComponent((url.hash || "").replace(/^#/, ""));
    } catch (e) {
      nom = (url.hash || "").replace(/^#/, "");
    }
    nom = nom.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    if (nom.length < 2) nom = hote;

    const avertissements = [];
    if (securite === "aucune") {
      avertissements.push("Connexion non chiffrée (pas de TLS).");
    }
    if (securite === "TLS" && !sni) {
      avertissements.push("Aucun SNI indiqué : le client utilisera l'adresse.");
    }
    if (transport === "WebSocket" && !chemin) {
      avertissements.push("WebSocket sans chemin : vérifie que c'est voulu.");
    }

    return {
      nom,
      type: "VLESS",
      adresse: hote,
      port,
      transport,
      securite,
      sni,
      host_ws: hostWs,
      chemin,
      avertissements,
    };
  }

  // ---------- Lecture d'un serveur ----------
  function lireServeur(id) {
    const ligne = db
      .prepare(
        "SELECT id, nom, adresse, pays, protocole, port, statut, date_creation, " +
          "transport, securite, sni, host_ws, chemin, source, options_udp " +
          "FROM serveurs WHERE id = ?"
      )
      .get(id);
    if (!ligne) return null;
    let options = null;
    if (ligne.options_udp) {
      try {
        options = JSON.parse(ligne.options_udp);
      } catch (e) {
        options = null;
      }
    }
    return Object.assign({}, ligne, { options_udp: options });
  }

  // ---------- Routes ----------
  const router = express.Router();
  router.use(authentification.exigerSuperAdmin);
  router.use(express.json({ limit: "20kb" }));

  function gerer(fonction) {
    return (req, res) => {
      try {
        fonction(req, res);
      } catch (e) {
        if (e instanceof ErreurValidation) {
          return res.status(e.code).json({ succes: false, erreur: e.message });
        }
        console.error("[serveurs-avances]", e && e.message);
        return res.status(500).json({ succes: false, erreur: "Erreur interne du serveur." });
      }
    };
  }

  router.get(
    "/options",
    gerer((req, res) => {
      res.json({
        succes: true,
        domaines_autorises: lireDomaines(),
        protocoles_udp: PROTOCOLES_UDP,
        transports_vless: TRANSPORTS_VLESS,
      });
    })
  );

  router.get(
    "/domaines",
    gerer((req, res) => {
      res.json({ succes: true, domaines: lireDomaines() });
    })
  );

  router.put(
    "/domaines",
    gerer((req, res) => {
      const corps = req.body || {};
      const domaines = ecrireDomaines(corps.domaines);
      ecrireHistorique(
        "modification_domaines_serveurs",
        "Domaines autorisés mis à jour (" + domaines.length + ")."
      );
      res.json({ succes: true, domaines });
    })
  );

  router.post(
    "/vless/analyser",
    gerer((req, res) => {
      const corps = req.body || {};
      const apercu = analyserLienVless(corps.lien, lireDomaines());
      res.json({ succes: true, apercu });
    })
  );

  router.post(
    "/vless",
    gerer((req, res) => {
      const corps = req.body || {};
      const apercu = analyserLienVless(corps.lien, lireDomaines());
      const pays = nettoyerTexte(corps.pays, 2, 60, "Le pays");
      let nom = apercu.nom;
      if (corps.nom !== undefined && corps.nom !== null && String(corps.nom).trim() !== "") {
        nom = nettoyerTexte(corps.nom, 2, 60, "Le nom");
      }
      const statut = lireStatut(corps.statut);

      const enregistrer = db.transaction(() => {
        const doublon = db
          .prepare(
            "SELECT id FROM serveurs WHERE protocole = 'VLESS' AND lower(adresse) = ? " +
              "AND port = ? AND transport = ? AND COALESCE(chemin, '') = ?"
          )
          .get(apercu.adresse, apercu.port, apercu.transport, apercu.chemin || "");
        if (doublon) {
          throw new ErreurValidation("Ce serveur VLESS est déjà enregistré.", 409);
        }
        const id = crypto.randomUUID();
        db.prepare(
          "INSERT INTO serveurs (id, nom, adresse, pays, protocole, port, statut, date_creation, " +
            "transport, securite, sni, host_ws, chemin, source, options_udp) " +
            "VALUES (?, ?, ?, ?, 'VLESS', ?, ?, ?, ?, ?, ?, ?, ?, 'lien_vless', NULL)"
        ).run(
          id,
          nom,
          apercu.adresse,
          pays,
          apercu.port,
          statut,
          new Date().toISOString(),
          apercu.transport,
          apercu.securite,
          apercu.sni,
          apercu.host_ws,
          apercu.chemin
        );
        return id;
      });

      const id = enregistrer();
      ecrireHistorique("creation_serveur_vless", "Serveur VLESS ajouté : " + nom + ".");
      res.status(201).json({
        succes: true,
        message: "Serveur VLESS enregistré.",
        serveur: lireServeur(id),
        avertissements: apercu.avertissements,
      });
    })
  );

  router.post(
    "/udp",
    gerer((req, res) => {
      const corps = req.body || {};
      const domaines = lireDomaines();

      const nom = nettoyerTexte(corps.nom, 2, 60, "Le nom");
      const pays = nettoyerTexte(corps.pays, 2, 60, "Le pays");

      const protocole = typeof corps.protocole === "string" ? corps.protocole.trim() : "";
      if (!PROTOCOLES_UDP.includes(protocole)) {
        throw new ErreurValidation(
          "Protocole UDP invalide (" + PROTOCOLES_UDP.join(", ") + ")."
        );
      }

      let adresse = typeof corps.adresse === "string" ? corps.adresse.trim().toLowerCase() : "";
      adresse = adresse.replace(/^\[|\]$/g, "");
      if (!adresse) throw new ErreurValidation("L'adresse est obligatoire.");
      if (!net.isIP(adresse)) {
        const d = normaliserDomaine(adresse);
        if (!d) {
          throw new ErreurValidation("L'adresse doit être une IP ou un nom de domaine valide.");
        }
        if (!domaineAutorise(d, domaines)) {
          throw new ErreurValidation("Cette adresse n'est pas dans tes domaines autorisés.");
        }
        adresse = d;
      }

      const port = lirePort(corps.port);

      const brutes = corps.options && typeof corps.options === "object" ? corps.options : {};
      let sni = null;
      if (typeof brutes.sni === "string" && brutes.sni.trim() !== "") {
        sni = normaliserDomaine(brutes.sni);
        if (!sni) throw new ErreurValidation("Le SNI est invalide.");
        if (!domaineAutorise(sni, domaines)) {
          throw new ErreurValidation("Le SNI n'est pas dans tes domaines autorisés.");
        }
      }
      let mtu = null;
      if (brutes.mtu !== undefined && brutes.mtu !== null && brutes.mtu !== "") {
        const m = Number(brutes.mtu);
        if (!Number.isInteger(m) || m < 576 || m > 1500) {
          throw new ErreurValidation("Le MTU doit être un entier entre 576 et 1500.");
        }
        mtu = m;
      }
      let notes = null;
      if (typeof brutes.notes === "string" && brutes.notes.trim() !== "") {
        const n = brutes.notes.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
        if (n.length > 200) {
          throw new ErreurValidation("Les notes font 200 caractères au maximum.");
        }
        notes = n;
      }
      const statut = lireStatut(corps.statut);
      const securite = protocole === "Hysteria 2" ? "TLS" : "aucune";

      const enregistrer = db.transaction(() => {
        const doublon = db
          .prepare(
            "SELECT id FROM serveurs WHERE transport = 'UDP' AND protocole = ? " +
              "AND lower(adresse) = ? AND port = ?"
          )
          .get(protocole, adresse, port);
        if (doublon) {
          throw new ErreurValidation("Ce serveur UDP est déjà enregistré.", 409);
        }
        const id = crypto.randomUUID();
        db.prepare(
          "INSERT INTO serveurs (id, nom, adresse, pays, protocole, port, statut, date_creation, " +
            "transport, securite, sni, host_ws, chemin, source, options_udp) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UDP', ?, ?, NULL, NULL, 'udp', ?)"
        ).run(
          id,
          nom,
          adresse,
          pays,
          protocole,
          port,
          statut,
          new Date().toISOString(),
          securite,
          sni,
          JSON.stringify({ sni, mtu, notes })
        );
        return id;
      });

      const id = enregistrer();
      ecrireHistorique("creation_serveur_udp", "Serveur UDP ajouté : " + nom + ".");
      res.status(201).json({
        succes: true,
        message: "Configuration UDP enregistrée (aucun tunnel actif avant V6.3).",
        serveur: lireServeur(id),
      });
    })
  );

  router.put(
    "/:id/statut",
    gerer((req, res) => {
      const id = String(req.params.id || "");
      if (!id || id.length > 100) throw new ErreurValidation("Identifiant invalide.");
      const corps = req.body || {};
      if (corps.statut === undefined || corps.statut === null || corps.statut === "") {
        throw new ErreurValidation("Le statut est obligatoire.");
      }
      const statut = lireStatut(corps.statut);
      const serveur = db.prepare("SELECT id, nom FROM serveurs WHERE id = ?").get(id);
      if (!serveur) throw new ErreurValidation("Serveur introuvable.", 404);
      db.prepare("UPDATE serveurs SET statut = ? WHERE id = ?").run(statut, id);
      ecrireHistorique("statut_serveur", "Serveur " + serveur.nom + " : statut " + statut + ".");
      res.json({ succes: true, serveur: lireServeur(id) });
    })
  );

  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const code = err && err.status && err.status < 500 ? err.status : 500;
    res.status(code).json({
      succes: false,
      erreur: code === 400 ? "Requête invalide." : "Erreur interne du serveur.",
    });
  });

  migrer();

  return {
    router,
    outils: {
      migrer,
      lireDomaines,
      ecrireDomaines,
      analyserLienVless,
      normaliserDomaine,
      domaineAutorise,
      lireServeur,
    },
  };
}

module.exports = creerServeursAvances;