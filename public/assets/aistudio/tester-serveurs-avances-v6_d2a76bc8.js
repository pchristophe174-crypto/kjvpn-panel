"use strict";

// Test du module serveurs-avances sur une COPIE temporaire de kjvpn.db.
// La copie est supprimee a la fin. La vraie base n'est jamais modifiee.

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const express = require("express");
const creerServeursAvances = require("./serveurs-avances");

const U = "11111111-2222-3333-4444-555555555555";
const cheminBase = path.join(__dirname, "kjvpn.db");
const cheminCopie = path.join(__dirname, "_test_serveurs_avances.db");

let reussis = 0;
let echecs = 0;

function section(titre) {
  console.log("\n=== " + titre + " ===");
}

function verifier(nom, condition) {
  if (condition) {
    reussis += 1;
    console.log("  OK     " + nom);
  } else {
    echecs += 1;
    console.log("  ECHEC  " + nom);
  }
}

function supprimerCopie() {
  for (const suffixe of ["", "-wal", "-shm", "-journal"]) {
    try {
      fs.unlinkSync(cheminCopie + suffixe);
    } catch (e) {
      // rien a supprimer
    }
  }
}

function lien(parametres, hote, port, nom, uuid) {
  return (
    "vless://" + (uuid || U) + "@" + (hote || "vpn.kjfbtech.xyz") + ":" + (port || 443) +
    "?" + parametres + "#" + encodeURIComponent(nom || "KJVPN Test")
  );
}

async function principal() {
  if (!fs.existsSync(cheminBase)) {
    console.log("kjvpn.db introuvable dans " + __dirname);
    console.log("Lance ce test depuis le dossier backend, à côté de server.js.");
    process.exit(1);
  }

  supprimerCopie();
  const source = new Database(cheminBase, { fileMustExist: true });
  await source.backup(cheminCopie);
  source.close();

  const db = new Database(cheminCopie);
  const lignesAvant = db.prepare("SELECT id, nom, adresse, port FROM serveurs").all();
  const compte = () => db.prepare("SELECT COUNT(*) AS n FROM serveurs").get().n;
  const nbAvant = compte();

  const fauxAuth = {
    exigerSuperAdmin(req, res, next) {
      if (req.headers["x-test-role"] === "super_admin") return next();
      return res.status(403).json({ erreur: "Accès réservé au Super Admin." });
    },
  };

  let serveurHttp = null;

  try {
    // ---------------------------------------------------------------
    section("1. Migration");
    const module1 = creerServeursAvances(db, fauxAuth);
    const { router, outils } = module1;
    let colonnes = db.prepare("PRAGMA table_info(serveurs)").all().map((c) => c.name);
    for (const c of ["sni", "host_ws", "chemin", "source", "options_udp"]) {
      verifier("Colonne " + c + " présente", colonnes.includes(c));
    }
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((t) => t.name);
    verifier("Table serveurs_parametres créée", tables.includes("serveurs_parametres"));
    let migrationRepetable = true;
    try {
      outils.migrer();
      outils.migrer();
    } catch (e) {
      migrationRepetable = false;
    }
    verifier("Migration répétable sans erreur", migrationRepetable);
    verifier("Domaine par défaut kjfbtech.xyz", outils.lireDomaines().includes("kjfbtech.xyz"));
    verifier("Nombre de serveurs inchangé après migration", compte() === nbAvant);

    // ---------------------------------------------------------------
    section("2. Domaines autorisés");
    verifier("Normalisation : majuscules + protocole",
      outils.normaliserDomaine("HTTPS://VPN.KjfbTech.xyz/abc") === "vpn.kjfbtech.xyz");
    verifier("Normalisation : IP refusée", outils.normaliserDomaine("203.0.113.10") === null);
    verifier("Normalisation : texte invalide refusé", outils.normaliserDomaine("pas un domaine") === null);
    verifier("Domaine exact accepté", outils.domaineAutorise("kjfbtech.xyz", ["kjfbtech.xyz"]));
    verifier("Sous-domaine accepté", outils.domaineAutorise("vpn.kjfbtech.xyz", ["kjfbtech.xyz"]));
    verifier("Faux suffixe refusé", !outils.domaineAutorise("evilkjfbtech.xyz", ["kjfbtech.xyz"]));
    verifier("Domaine piège refusé", !outils.domaineAutorise("kjfbtech.xyz.evil.com", ["kjfbtech.xyz"]));
    const ecrits = outils.ecrireDomaines(["KJFBTECH.xyz", "test.example.org", "test.example.org"]);
    verifier("Écriture : doublons retirés", ecrits.length === 2);
    verifier("Lecture après écriture", outils.lireDomaines().includes("test.example.org"));
    let refus1 = false;
    try { outils.ecrireDomaines(["pas un domaine"]); } catch (e) { refus1 = true; }
    verifier("Domaine invalide refusé", refus1);
    let refus2 = false;
    try { outils.ecrireDomaines([]); } catch (e) { refus2 = true; }
    verifier("Liste vide refusée", refus2);
    outils.ecrireDomaines(["kjfbtech.xyz"]);
    verifier("Retour au domaine par défaut", outils.lireDomaines().length === 1);

    // ---------------------------------------------------------------
    section("3. Liens VLESS valides");
    const doms = outils.lireDomaines();
    const ws = outils.analyserLienVless(
      lien("type=ws&security=tls&sni=vpn.kjfbtech.xyz&host=vpn.kjfbtech.xyz&path=%2Fkjvpn&encryption=none", null, 443, "KJVPN Test WS"),
      doms
    );
    verifier("WS : nom lu après #", ws.nom === "KJVPN Test WS");
    verifier("WS : adresse", ws.adresse === "vpn.kjfbtech.xyz");
    verifier("WS : port 443", ws.port === 443);
    verifier("WS : transport WebSocket", ws.transport === "WebSocket");
    verifier("WS : sécurité TLS", ws.securite === "TLS");
    verifier("WS : SNI", ws.sni === "vpn.kjfbtech.xyz");
    verifier("WS : chemin /kjvpn", ws.chemin === "/kjvpn");
    verifier("WS : aucun avertissement", ws.avertissements.length === 0);
    verifier("WS : UUID absent de l'aperçu", !JSON.stringify(ws).includes(U));

    const tcp = outils.analyserLienVless(
      lien("type=tcp&security=tls&sni=vpn.kjfbtech.xyz&encryption=none", null, 8443, "KJVPN TCP"),
      doms
    );
    verifier("TCP : transport TCP", tcp.transport === "TCP");
    verifier("TCP : port 8443", tcp.port === 8443);
    verifier("TCP : pas de chemin", tcp.chemin === null);
    verifier("TCP : UUID absent", !JSON.stringify(tcp).includes(U));

    const sansTls = outils.analyserLienVless(
      lien("type=ws&security=none&path=%2Fa", "vpn.kjfbtech.xyz", 80, "KJVPN Clair"),
      doms
    );
    verifier("Sans TLS : avertissement présent", sansTls.avertissements.length >= 1);
    verifier("Sans TLS : sécurité « aucune »", sansTls.securite === "aucune");

    const sansNom = outils.analyserLienVless(
      "vless://" + U + "@vpn.kjfbtech.xyz:443?type=tcp&security=tls&sni=vpn.kjfbtech.xyz",
      doms
    );
    verifier("Sans nom : l'adresse sert de nom", sansNom.nom === "vpn.kjfbtech.xyz");

    // ---------------------------------------------------------------
    section("4. Liens VLESS refusés");
    function refuse(texte) {
      try {
        outils.analyserLienVless(texte, doms);
        return null;
      } catch (e) {
        return e.message || "";
      }
    }
    const cas = [
      ["REALITY refusé", lien("type=tcp&security=reality&sni=vpn.kjfbtech.xyz&pbk=abc")],
      ["gRPC refusé", lien("type=grpc&security=tls&sni=vpn.kjfbtech.xyz")],
      ["Domaine non autorisé", lien("type=ws&security=tls&sni=exemple.com&path=%2Fa", "exemple.com")],
      ["SNI non autorisé", lien("type=ws&security=tls&sni=autre.com&path=%2Fa")],
      ["Host non autorisé", lien("type=ws&security=tls&sni=vpn.kjfbtech.xyz&host=autre.com&path=%2Fa")],
      ["IP refusée", lien("type=ws&security=tls&path=%2Fa", "203.0.113.10")],
      ["UUID invalide", lien("type=ws&security=tls&path=%2Fa", null, 443, "x", "pas-un-uuid")],
      ["Sans port", "vless://" + U + "@vpn.kjfbtech.xyz?type=tcp&security=tls"],
      ["Port hors limites", lien("type=tcp&security=tls", null, 70000)],
      ["encryption différent de none", lien("type=tcp&security=tls&encryption=aes")],
      ["Lien http refusé", "http://vpn.kjfbtech.xyz"],
      ["Chemin sans /", lien("type=ws&security=tls&sni=vpn.kjfbtech.xyz&path=abc")],
      ["Faux suffixe refusé", lien("type=ws&security=tls&path=%2Fa", "evilkjfbtech.xyz")],
      ["Lien vide refusé", ""],
      ["Plusieurs lignes refusées", lien("type=tcp&security=tls") + "\n" + lien("type=tcp&security=tls")],
    ];
    for (const [nom, texte] of cas) {
      const message = refuse(texte);
      verifier(nom, message !== null);
      if (message !== null && texte.includes(U)) {
        verifier(nom + " : UUID absent du message", !message.includes(U));
      }
    }

    // ---------------------------------------------------------------
    // Serveur HTTP de test (faux Super Admin par en-tête)
    const app = express();
    app.use("/api/serveurs-avances", router);
    serveurHttp = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const urlBase = "http://127.0.0.1:" + serveurHttp.address().port + "/api/serveurs-avances";

    async function appeler(methode, chemin, corps, avecRole) {
      const entetes = { "Content-Type": "application/json" };
      if (avecRole !== false) entetes["x-test-role"] = "super_admin";
      const reponse = await fetch(urlBase + chemin, {
        method: methode,
        headers: entetes,
        body: corps === undefined ? undefined : JSON.stringify(corps),
      });
      let json = null;
      let texte = "";
      try {
        texte = await reponse.text();
        json = JSON.parse(texte);
      } catch (e) {
        json = null;
      }
      return { statut: reponse.status, json, texte };
    }

    // ---------------------------------------------------------------
    section("5. Enregistrement VLESS");
    const lienWs = lien(
      "type=ws&security=tls&sni=vpn.kjfbtech.xyz&host=vpn.kjfbtech.xyz&path=%2Fkjvpn&encryption=none",
      null, 443, "KJVPN Test WS"
    );
    const r1 = await appeler("POST", "/vless", { lien: lienWs, pays: "Cameroun" });
    verifier("POST /vless : 201", r1.statut === 201);
    verifier("Réponse : succes true", r1.json && r1.json.succes === true);
    verifier("Réponse : UUID absent", !r1.texte.includes(U));
    const s1 = r1.json && r1.json.serveur;
    verifier("Serveur renvoyé avec identifiant", !!(s1 && s1.id));
    if (s1) {
      verifier("Protocole VLESS", s1.protocole === "VLESS");
      verifier("Transport WebSocket", s1.transport === "WebSocket");
      verifier("Sécurité TLS", s1.securite === "TLS");
      verifier("Chemin enregistré", s1.chemin === "/kjvpn");
      verifier("SNI enregistré", s1.sni === "vpn.kjfbtech.xyz");
      verifier("Pays enregistré", s1.pays === "Cameroun");
      verifier("Statut actif par défaut", s1.statut === "actif");
      verifier("Source lien_vless", s1.source === "lien_vless");
    }
    verifier("Un serveur de plus", compte() === nbAvant + 1);
    const r1b = await appeler("POST", "/vless", { lien: lienWs, pays: "Cameroun" });
    verifier("Doublon refusé (409)", r1b.statut === 409);
    verifier("Toujours un seul ajout", compte() === nbAvant + 1);

    const lienTcp = lien("type=tcp&security=tls&sni=vpn.kjfbtech.xyz&encryption=none", null, 8443, "KJVPN TCP");
    const r2 = await appeler("POST", "/vless", {
      lien: lienTcp, pays: "France", nom: "Mon TCP perso", statut: "inactif",
    });
    verifier("TCP : 201", r2.statut === 201);
    verifier("Nom personnalisé pris en compte", r2.json && r2.json.serveur && r2.json.serveur.nom === "Mon TCP perso");
    verifier("Statut inactif pris en compte", r2.json && r2.json.serveur && r2.json.serveur.statut === "inactif");

    const r3 = await appeler("POST", "/vless", {
      lien: lien("type=ws&security=tls&path=%2Fa", "exemple.com"), pays: "France",
    });
    verifier("Domaine non autorisé : 400", r3.statut === 400);
    const r4 = await appeler("POST", "/vless", { lien: lienTcp.replace("8443", "9443") });
    verifier("Pays manquant : 400", r4.statut === 400);
    verifier("Rien d'ajouté par les refus", compte() === nbAvant + 2);

    const toutesLignes = JSON.stringify(db.prepare("SELECT * FROM serveurs").all());
    verifier("UUID jamais écrit dans la base", !toutesLignes.includes(U));

    // ---------------------------------------------------------------
    section("6. Serveurs UDP");
    const u1 = await appeler("POST", "/udp", {
      nom: "WG Test", pays: "France", protocole: "WireGuard",
      adresse: "203.0.113.10", port: 51820,
    });
    verifier("WireGuard : 201", u1.statut === 201);
    if (u1.json && u1.json.serveur) {
      verifier("WireGuard : transport UDP", u1.json.serveur.transport === "UDP");
      verifier("WireGuard : sécurité aucune", u1.json.serveur.securite === "aucune");
      verifier("WireGuard : source udp", u1.json.serveur.source === "udp");
    } else {
      verifier("WireGuard : serveur renvoyé", false);
    }
    const u2 = await appeler("POST", "/udp", {
      nom: "Hy2 Test", pays: "France", protocole: "Hysteria 2",
      adresse: "udp.kjfbtech.xyz", port: 8444,
      options: { sni: "udp.kjfbtech.xyz", mtu: 1350, notes: "Essai bêta" },
    });
    verifier("Hysteria 2 : 201", u2.statut === 201);
    if (u2.json && u2.json.serveur) {
      verifier("Hysteria 2 : sécurité TLS", u2.json.serveur.securite === "TLS");
      verifier("Options : MTU 1350", u2.json.serveur.options_udp && u2.json.serveur.options_udp.mtu === 1350);
      verifier("Options : SNI", u2.json.serveur.options_udp && u2.json.serveur.options_udp.sni === "udp.kjfbtech.xyz");
      verifier("Options : notes", u2.json.serveur.options_udp && u2.json.serveur.options_udp.notes === "Essai bêta");
    } else {
      verifier("Hysteria 2 : serveur renvoyé", false);
    }
    const nbUdp = compte();
    const base = { nom: "UDP X", pays: "France", protocole: "WireGuard", adresse: "203.0.113.20", port: 51821 };
    verifier("Protocole non prévu : 400",
      (await appeler("POST", "/udp", Object.assign({}, base, { protocole: "OpenVPN" }))).statut === 400);
    verifier("Domaine non autorisé : 400",
      (await appeler("POST", "/udp", Object.assign({}, base, { adresse: "exemple.com" }))).statut === 400);
    verifier("Port 0 : 400",
      (await appeler("POST", "/udp", Object.assign({}, base, { port: 0 }))).statut === 400);
    verifier("MTU trop bas : 400",
      (await appeler("POST", "/udp", Object.assign({}, base, { options: { mtu: 100 } }))).statut === 400);
    verifier("Notes trop longues : 400",
      (await appeler("POST", "/udp", Object.assign({}, base, { options: { notes: "x".repeat(201) } }))).statut === 400);
    verifier("Doublon UDP : 409",
      (await appeler("POST", "/udp", {
        nom: "WG Bis", pays: "France", protocole: "WireGuard", adresse: "203.0.113.10", port: 51820,
      })).statut === 409);
    verifier("Rien d'ajouté par les refus UDP", compte() === nbUdp);

    // ---------------------------------------------------------------
    section("7. Statut");
    const idStatut = s1 ? s1.id : "";
    const st1 = await appeler("PUT", "/" + idStatut + "/statut", { statut: "inactif" });
    verifier("Passage à inactif : 200", st1.statut === 200);
    verifier("Base : statut inactif",
      db.prepare("SELECT statut FROM serveurs WHERE id = ?").get(idStatut).statut === "inactif");
    verifier("Statut invalide : 400",
      (await appeler("PUT", "/" + idStatut + "/statut", { statut: "bizarre" })).statut === 400);
    verifier("Serveur inconnu : 404",
      (await appeler("PUT", "/id-inexistant/statut", { statut: "actif" })).statut === 404);
    const st2 = await appeler("PUT", "/" + idStatut + "/statut", { statut: "actif" });
    verifier("Retour à actif : 200", st2.statut === 200);
    verifier("Base : statut actif",
      db.prepare("SELECT statut FROM serveurs WHERE id = ?").get(idStatut).statut === "actif");

    // ---------------------------------------------------------------
    section("8. Routes HTTP");
    const o = await appeler("GET", "/options");
    verifier("GET /options : succes", o.json && o.json.succes === true);
    verifier("Options : domaine kjfbtech.xyz",
      o.json && o.json.domaines_autorises && o.json.domaines_autorises.includes("kjfbtech.xyz"));
    verifier("Options : 3 protocoles UDP", o.json && o.json.protocoles_udp && o.json.protocoles_udp.length === 3);
    verifier("Options : transports VLESS",
      o.json && o.json.transports_vless && o.json.transports_vless.includes("WebSocket"));
    const d1 = await appeler("GET", "/domaines");
    verifier("GET /domaines : liste", d1.json && Array.isArray(d1.json.domaines));
    const d2 = await appeler("PUT", "/domaines", { domaines: ["kjfbtech.xyz", "test.example.org"] });
    verifier("PUT /domaines : 200", d2.statut === 200);
    const lienAutre = lien("type=ws&security=tls&sni=test.example.org&path=%2Fa", "test.example.org");
    const a0 = await appeler("POST", "/vless/analyser", { lien: lienAutre });
    verifier("Nouveau domaine accepté à l'analyse", a0.statut === 200 && a0.json && a0.json.succes === true);
    await appeler("PUT", "/domaines", { domaines: ["kjfbtech.xyz"] });
    const a00 = await appeler("POST", "/vless/analyser", { lien: lienAutre });
    verifier("Domaine retiré : refusé à nouveau", a00.statut === 400);
    verifier("PUT /domaines invalide : 400",
      (await appeler("PUT", "/domaines", { domaines: ["pas un domaine"] })).statut === 400);
    verifier("PUT /domaines vide : 400",
      (await appeler("PUT", "/domaines", { domaines: [] })).statut === 400);
    const a1 = await appeler("POST", "/vless/analyser", { lien: lienWs });
    verifier("POST /vless/analyser : aperçu", a1.json && a1.json.apercu && a1.json.apercu.port === 443);
    verifier("Analyse : UUID absent de la réponse", !a1.texte.includes(U));
    const a2 = await appeler("POST", "/vless/analyser", { lien: lien("type=tcp&security=reality&sni=vpn.kjfbtech.xyz") });
    verifier("Analyse d'un lien refusé : 400 + succes false", a2.statut === 400 && a2.json && a2.json.succes === false);
    verifier("Refus : UUID absent du message", !a2.texte.includes(U));
    const brut = await fetch(urlBase + "/vless/analyser", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-role": "super_admin" },
      body: "{ceci n'est pas du json",
    });
    verifier("JSON cassé : 400", brut.status === 400);

    // ---------------------------------------------------------------
    section("9. Accès refusé sans Super Admin");
    const refusees = [
      ["GET", "/options", undefined],
      ["GET", "/domaines", undefined],
      ["PUT", "/domaines", { domaines: ["pirate.com"] }],
      ["POST", "/vless/analyser", { lien: lienWs }],
      ["POST", "/vless", { lien: lien("type=tcp&security=tls&sni=vpn.kjfbtech.xyz", null, 9999), pays: "France" }],
      ["POST", "/udp", { nom: "Pirate", pays: "France", protocole: "WireGuard", adresse: "203.0.113.99", port: 1234 }],
      ["PUT", "/" + idStatut + "/statut", { statut: "inactif" }],
    ];
    for (const [methode, chemin, corps] of refusees) {
      const r = await appeler(methode, chemin, corps, false);
      verifier(methode + " " + chemin.replace(idStatut, ":id") + " refusé",
        r.statut === 401 || r.statut === 403);
    }
    verifier("Aucune création sans droit", compte() === nbAvant + 2 + 2);
    verifier("Domaines inchangés", !outils.lireDomaines().includes("pirate.com"));
    verifier("Statut non modifié sans droit",
      db.prepare("SELECT statut FROM serveurs WHERE id = ?").get(idStatut).statut === "actif");

    section("Anciennes données");
    let anciennesIntactes = true;
    for (const ancienne of lignesAvant) {
      const actuelle = db
        .prepare("SELECT id, nom, adresse, port FROM serveurs WHERE id = ?")
        .get(ancienne.id);
      if (!actuelle || actuelle.nom !== ancienne.nom || actuelle.adresse !== ancienne.adresse ||
          actuelle.port !== ancienne.port) {
        anciennesIntactes = false;
      }
    }
    verifier("Serveurs existants intacts (" + lignesAvant.length + ")", anciennesIntactes);

    let nbHistorique = 0;
    try {
      nbHistorique = db
        .prepare("SELECT COUNT(*) AS n FROM historique WHERE operation IN " +
          "('creation_serveur_vless','creation_serveur_udp','statut_serveur','modification_domaines_serveurs')")
        .get().n;
    } catch (e) {
      nbHistorique = 0;
    }
    console.log("  Info   Lignes d'historique écrites : " + nbHistorique);
  } catch (erreur) {
    echecs += 1;
    console.log("  ECHEC  Erreur inattendue : " + (erreur && erreur.message));
  } finally {
    if (serveurHttp) await new Promise((r) => serveurHttp.close(() => r()));
    try { db.close(); } catch (e) { /* deja ferme */ }
    supprimerCopie();
  }

  console.log("\n==============================");
  console.log("Réussis : " + reussis);
  console.log("Échecs  : " + echecs);
  console.log(echecs === 0 ? "TOUT EST OK" : "IL Y A DES ÉCHECS");
  console.log("(Copie de test supprimée, la vraie base n'a pas été modifiée.)");
  process.exit(echecs === 0 ? 0 : 1);
}

principal().catch((e) => {
  console.log("Erreur fatale du test : " + (e && e.message));
  supprimerCopie();
  process.exit(1);
});