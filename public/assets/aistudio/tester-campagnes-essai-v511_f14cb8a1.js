const Database = require("better-sqlite3");
const path = require("path");
const creerCampagnesEssai = require("./campagnes-essai");

const db = new Database(path.join(__dirname, "kjvpn.db"));
db.pragma("foreign_keys = ON");

class Annulation extends Error {}

const fausseAuth = {
  exigerConnexion: (req, res, next) => next(),
  exigerSuperAdmin: (req, res, next) => next(),
};

const { outils } = creerCampagnesEssai(db, fausseAuth);
const resultats = [];

function verifier(nom, condition) {
  resultats.push({ nom, ok: Boolean(condition) });
}

function refus(nom, fonction, fragment) {
  try {
    fonction();
    verifier(nom + " (aurait dû être refusé)", false);
  } catch (erreur) {
    const bonType = erreur instanceof outils.ErreurMetier;
    const bonMessage = !fragment || erreur.message.includes(fragment);
    verifier(nom + " -> " + erreur.message, bonType && bonMessage);
  }
}

const nbActifs = db
  .prepare("SELECT COUNT(*) AS n FROM utilisateurs WHERE role = 'revendeur' AND lower(statut) = 'actif'")
  .get().n;

if (nbActifs === 0) {
  console.log("ERREUR : aucun revendeur actif trouvé pour le test.");
  db.close();
  process.exit(1);
}

const ts = Date.now();
const dans7Jours = () => new Date(Date.now() + 7 * 86400000).toISOString();

try {
  db.transaction(() => {
    // Limiteur
    const lim = outils.creerLimiteur(3, 60000);
    lim.noter("ip");
    lim.noter("ip");
    const avant = lim.bloque("ip");
    lim.noter("ip");
    verifier("limiteur : bloque à la 3e tentative", !avant && lim.bloque("ip") && !lim.bloque("autre"));

    // Campagne 1 : plafond 2
    const c1 = outils.creerCampagne({
      nom: "Campagne test 1",
      go: 1.5,
      duree_heures: 72,
      date_limite: dans7Jours(),
      plafond_par_revendeur: 2,
    });
    verifier("un code par revendeur actif (" + nbActifs + ")", c1.codes.length === nbActifs);
    verifier(
      "format KJVPN-E-XXXXX-XXXXX-XXXXX",
      c1.codes.every((c) => /^KJVPN-E-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(c.code))
    );
    verifier("exposition maximale calculée", c1.exposition_max_go === nbActifs * 2 * 1.5);

    const codeA = c1.codes[0];
    const r = outils.activer({
      code: codeA.code,
      appareil_identifiant: "TEST-DEVICE-A-" + ts,
      appareil_nom: "Appareil Test Campagne",
    });
    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(r.client_id);
    const abo = db.prepare("SELECT * FROM abonnements WHERE client_id = ?").get(r.client_id);
    const appareil = db.prepare("SELECT * FROM appareils WHERE id = ?").get(r.appareil_id);
    verifier("la personne devient client du bon revendeur", client && client.revendeur_id === codeA.revendeur_id);
    verifier("abonnement d'essai de 1,5 Go", abo && Number(abo.quota_restant) === 1.5);
    verifier(
      "expiration à environ 72 h",
      abo && Math.abs(Date.parse(abo.expiration) - (Date.now() + 72 * 3600 * 1000)) < 120000
    );
    verifier("appareil enregistré et autorisé", appareil && appareil.statut === "autorise");
    verifier(
      "compteur du code = 1",
      db.prepare("SELECT activations FROM codes_campagne WHERE code = ?").get(codeA.code).activations === 1
    );

    refus(
      "même appareil une 2e fois",
      () =>
        outils.activer({
          code: codeA.code,
          appareil_identifiant: "TEST-DEVICE-A-" + ts,
          appareil_nom: "Appareil Test Campagne",
        }),
      "déjà bénéficié"
    );
    refus(
      "même appareil, casse différente",
      () =>
        outils.activer({
          code: codeA.code,
          appareil_identifiant: ("TEST-DEVICE-A-" + ts).toLowerCase(),
          appareil_nom: "Appareil Test Campagne",
        }),
      "déjà bénéficié"
    );
    refus(
      "code inexistant",
      () =>
        outils.activer({
          code: "KJVPN-E-AAAAA-AAAAA-AAAAA",
          appareil_identifiant: "TEST-DEVICE-X-" + ts,
          appareil_nom: "Appareil Test Campagne",
        }),
      "invalide"
    );
    refus(
      "identifiant d'appareil trop court",
      () => outils.activer({ code: codeA.code, appareil_identifiant: "abc", appareil_nom: "x" }),
      "Identifiant"
    );

    outils.activer({
      code: codeA.code.toLowerCase().replace(/-/g, " "),
      appareil_identifiant: "TEST-DEVICE-B-" + ts,
      appareil_nom: "Appareil Test Campagne",
    });
    verifier(
      "code saisi en minuscules et sans tirets accepté",
      db.prepare("SELECT activations FROM codes_campagne WHERE code = ?").get(codeA.code).activations === 2
    );

    refus(
      "plafond atteint",
      () =>
        outils.activer({
          code: codeA.code,
          appareil_identifiant: "TEST-DEVICE-C-" + ts,
          appareil_nom: "Appareil Test Campagne",
        }),
      "maximal"
    );

    // Campagne 2 : appareil déjà enregistré, puis expiration
    const c2 = outils.creerCampagne({
      nom: "Campagne test 2",
      go: 1,
      duree_heures: 24,
      date_limite: dans7Jours(),
      plafond_par_revendeur: 5,
    });
    const codeB = c2.codes[0];

    const idClientReg = "test-campagne-client-" + ts;
    db.prepare(
      "INSERT INTO clients (id, nom, telephone, statut, date_creation, revendeur_id) VALUES (?, 'Client test campagne', '000000000', 'Actif', ?, ?)"
    ).run(idClientReg, new Date().toISOString(), codeB.revendeur_id);
    db.prepare(
      "INSERT INTO appareils (id, client_id, nom, identifiant, statut, date_creation) VALUES (?, ?, 'Appareil revendeur', ?, 'autorise', ?)"
    ).run("test-campagne-app-" + ts, idClientReg, "TEST-DEVICE-REG-" + ts, new Date().toISOString());

    refus(
      "appareil déjà enregistré chez un revendeur",
      () =>
        outils.activer({
          code: codeB.code,
          appareil_identifiant: "TEST-DEVICE-REG-" + ts,
          appareil_nom: "Appareil Test Campagne",
        }),
      "jeton"
    );

    // Création d'un nouveau revendeur : code distribué automatiquement
    const idNouveau = "test-campagne-revendeur-" + ts;
    db.prepare(
      "INSERT INTO utilisateurs (id, identifiant, mot_de_passe, role, statut, date_creation) VALUES (?, ?, 'test', 'revendeur', 'actif', ?)"
    ).run(idNouveau, "revendeur-test-campagne-" + ts, new Date().toISOString());
    const liste = outils.listerPourRevendeur(idNouveau);
    const ligneNouveau = liste.find((l) => l.nom === "Campagne test 2");
    verifier(
      "un revendeur créé plus tard reçoit le code de la campagne active",
      ligneNouveau && /^KJVPN-E-/.test(ligneNouveau.code) && ligneNouveau.statut === "active" && ligneNouveau.restant === 5
    );

    db.prepare("UPDATE campagnes_essai SET date_limite = ? WHERE id = ?").run(
      new Date(Date.now() - 3600 * 1000).toISOString(),
      c2.campagne_id
    );
    refus(
      "campagne expirée",
      () =>
        outils.activer({
          code: codeB.code,
          appareil_identifiant: "TEST-DEVICE-D-" + ts,
          appareil_nom: "Appareil Test Campagne",
        }),
      "invalide"
    );

    // Campagne 3 : annulation
    const c3 = outils.creerCampagne({
      nom: "Campagne test 3",
      go: 1,
      duree_heures: 24,
      date_limite: dans7Jours(),
      plafond_par_revendeur: 5,
    });
    outils.annulerCampagne(c3.campagne_id);
    refus(
      "campagne annulée",
      () =>
        outils.activer({
          code: c3.codes[0].code,
          appareil_identifiant: "TEST-DEVICE-E-" + ts,
          appareil_nom: "Appareil Test Campagne",
        }),
      "invalide"
    );
    refus("annuler deux fois", () => outils.annulerCampagne(c3.campagne_id), "déjà annulée");

    refus(
      "paramètres invalides (plafond 0)",
      () =>
        outils.creerCampagne({ nom: "x", go: 1, duree_heures: 24, date_limite: dans7Jours(), plafond_par_revendeur: 0 }),
      "Plafond"
    );

    throw new Annulation();
  })();
} catch (erreur) {
  if (!(erreur instanceof Annulation)) {
    console.log("ERREUR pendant le test :", erreur.message);
    db.close();
    process.exit(1);
  }
}

const restes =
  db.prepare("SELECT COUNT(*) AS n FROM campagnes_essai WHERE nom LIKE 'Campagne test%'").get().n +
  db.prepare("SELECT COUNT(*) AS n FROM clients WHERE nom IN ('Appareil Test Campagne', 'Client test campagne')").get().n +
  db.prepare("SELECT COUNT(*) AS n FROM utilisateurs WHERE identifiant LIKE 'revendeur-test-campagne-%'").get().n;
verifier("test annulé : aucune donnée de test conservée", restes === 0);

db.close();

let echecs = 0;
resultats.forEach((r) => {
  console.log((r.ok ? "OK     " : "ECHEC  ") + r.nom);
  if (!r.ok) echecs += 1;
});
console.log("");
console.log(echecs === 0 ? "TOUS LES TESTS SONT OK." : echecs + " TEST(S) EN ECHEC.");