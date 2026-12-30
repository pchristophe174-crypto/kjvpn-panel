// ============================================================
// KJVPN V5.1.2 - Test du module services-vpn.js
// Emplacement : dossier backend, à côté de server.js
// Travaille sur une COPIE temporaire de kjvpn.db (supprimée à la fin)
// ============================================================
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const dossier = __dirname;
const baseReelle = path.join(dossier, "kjvpn.db");
const baseTest = path.join(dossier, "kjvpn-test-services-v512.db");

let reussis = 0;
let echoues = 0;

function verifier(titre, condition, detail) {
  if (condition) {
    reussis++;
    console.log("  [OK]     " + titre);
  } else {
    echoues++;
    console.log("  [ECHEC]  " + titre + (detail ? "  -> " + detail : ""));
  }
}

function section(titre) {
  console.log("");
  console.log("=== " + titre + " ===");
}

function supprimerCopie() {
  for (const suffixe of ["", "-wal", "-shm", "-journal"]) {
    try {
      if (fs.existsSync(baseTest + suffixe)) fs.unlinkSync(baseTest + suffixe);
    } catch (e) {
      console.log("Impossible de supprimer " + baseTest + suffixe + " : " + e.message);
    }
  }
}

function principal() {
  if (!fs.existsSync(baseReelle)) {
    console.log("Base introuvable : " + baseReelle);
    console.log("Lancez ce fichier depuis le dossier backend, à côté de server.js.");
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(path.join(dossier, "services-vpn.js"))) {
    console.log("Fichier services-vpn.js introuvable dans le dossier backend.");
    process.exitCode = 1;
    return;
  }

  supprimerCopie();
  fs.copyFileSync(baseReelle, baseTest);

  const db = new Database(baseTest);
  db.pragma("foreign_keys = ON");

  try {
    // ---------- Préparation : deux revendeurs de test dans la copie ----------
    const revA = "test-rev-a-v512";
    const revB = "test-rev-b-v512";
    const maintenant = new Date().toISOString();
    const insererRevendeur = db.prepare(
      "INSERT INTO utilisateurs (id, identifiant, mot_de_passe, role, statut, date_creation) VALUES (?, ?, ?, 'revendeur', 'actif', ?)"
    );
    insererRevendeur.run(revA, "test_rev_a_v512", "x", maintenant);
    insererRevendeur.run(revB, "test_rev_b_v512", "x", maintenant);

    const authFactice = {
      router: null,
      exigerConnexion: (req, res, next) => next(),
      exigerSuperAdmin: (req, res, next) => next(),
    };

    function creerModule() {
      const fabrique = require("./services-vpn");
      const creer = typeof fabrique === "function" ? fabrique : fabrique.creerServicesVpn;
      return creer(db, authFactice);
    }

    const services = creerModule();
    const outils = services.outils;

    // ---------- Outils du test ----------
    function attendreErreur(titre, fonction, codeAttendu) {
      try {
        fonction();
        verifier(titre, false, "aucune erreur n'a été levée");
      } catch (e) {
        if (!(e instanceof outils.ErreurMetier)) {
          verifier(titre, false, "erreur inattendue : " + e.message);
          return;
        }
        const code = e.statut !== undefined ? e.statut
          : e.code !== undefined ? e.code
          : e.status !== undefined ? e.status
          : e.statutHttp;
        if (typeof code === "number") {
          verifier(titre + " (" + codeAttendu + ")", code === codeAttendu, "code reçu : " + code);
        } else {
          verifier(titre + " (erreur métier levée)", true);
        }
      }
    }

    function serviceParNom(nom) {
      return db.prepare("SELECT * FROM services_vpn WHERE nom = ? COLLATE NOCASE").get(nom);
    }
    function serviceParId(id) {
      return db.prepare("SELECT * FROM services_vpn WHERE id = ?").get(id);
    }
    function autorisationBase(serviceId, revendeurId) {
      const ligne = db
        .prepare("SELECT autorise FROM services_revendeurs WHERE service_id = ? AND revendeur_id = ?")
        .get(serviceId, revendeurId);
      return ligne ? Number(ligne.autorise) : null;
    }
    function utilisable(serviceId, revendeurId) {
      const lire = (r) =>
        r === true ||
        (r && typeof r === "object" && r.utilisable !== false && r.ok !== false);
      let a = false;
      let b = false;
      try { a = lire(outils.serviceUtilisable(serviceId, revendeurId)); } catch (e) { a = false; }
      try { b = lire(outils.serviceUtilisable(revendeurId, serviceId)); } catch (e) { b = false; }
      return a || b;
    }
    function listePourRevendeur(revendeurId) {
      const r = outils.listerPourRevendeur(revendeurId);
      if (Array.isArray(r)) return r;
      return (r && (r.services || r.liste)) || [];
    }
    function modifierStatut(id, statut) {
      const s = serviceParId(id);
      return outils.modifierService(id, {
        nom: s.nom,
        protocole: s.protocole,
        reseau_vise: s.reseau_vise,
        description: s.description,
        statut: statut,
      });
    }

    // ---------- 1. Tables ----------
    section("1. Tables créées");
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((l) => l.name);
    verifier("table services_vpn existe", tables.includes("services_vpn"));
    verifier("table services_revendeurs existe", tables.includes("services_revendeurs"));
    verifier("routeur Super Admin présent", typeof services.superAdmin === "function");
    verifier("routeur revendeur présent", typeof services.revendeur === "function");

    // ---------- 2. Service par défaut ----------
    section("2. Service par défaut « KJVPN Standard »");
    const defauts = db.prepare("SELECT * FROM services_vpn WHERE par_defaut = 1").all();
    verifier("un seul service par défaut", defauts.length === 1, "trouvés : " + defauts.length);
    const def = defauts[0] || {};
    verifier("nom = KJVPN Standard", def.nom === "KJVPN Standard", "nom : " + def.nom);
    verifier("protocole = VLESS", def.protocole === "VLESS", "protocole : " + def.protocole);
    verifier("statut = actif", def.statut === "actif", "statut : " + def.statut);

    // ---------- 3. Autorisations automatiques ----------
    section("3. Le service par défaut est autorisé à tous les revendeurs");
    verifier("revendeur A autorisé au service par défaut", autorisationBase(def.id, revA) === 1);
    verifier("revendeur B autorisé au service par défaut", autorisationBase(def.id, revB) === 1);
    verifier("serviceUtilisable (défaut, revendeur A)", utilisable(def.id, revA));

    // ---------- 4. Création ----------
    section("4. Création de services");
    outils.creerService({
      nom: "Service Test A",
      protocole: "WireGuard",
      reseau_vise: "Orange",
      description: "Service de test A",
      statut: "actif",
    });
    const sa = serviceParNom("Service Test A") || {};
    verifier("service A créé", !!sa.id);
    verifier("protocole WireGuard enregistré", sa.protocole === "WireGuard", "protocole : " + sa.protocole);
    verifier("réseau visé enregistré", sa.reseau_vise === "Orange", "réseau : " + sa.reseau_vise);
    verifier("statut actif", sa.statut === "actif");
    verifier("service A n'est pas par défaut", Number(sa.par_defaut) === 0);

    outils.creerService({
      nom: "  Service   Test  B ",
      protocole: "VLESS",
      reseau_vise: "Tous réseaux",
      description: "",
      statut: "actif",
    });
    const sb = serviceParNom("Service Test B") || {};
    verifier("nom normalisé (espaces nettoyés) : « Service Test B »", sb.nom === "Service Test B", "nom : " + sb.nom);

    // ---------- 5. Validations ----------
    section("5. Validations à la création");
    const base = { nom: "Valide Test", protocole: "VLESS", reseau_vise: "Tous réseaux", description: "", statut: "actif" };
    attendreErreur("nom trop court refusé", () => outils.creerService({ ...base, nom: "A" }), 400);
    attendreErreur("nom trop long refusé", () => outils.creerService({ ...base, nom: "N".repeat(61) }), 400);
    attendreErreur("protocole invalide refusé", () => outils.creerService({ ...base, protocole: "Inconnu" }), 400);
    attendreErreur("statut invalide refusé", () => outils.creerService({ ...base, statut: "casse" }), 400);
    attendreErreur("description trop longue refusée", () => outils.creerService({ ...base, description: "d".repeat(301) }), 400);
    attendreErreur("réseau visé trop long refusé", () => outils.creerService({ ...base, reseau_vise: "r".repeat(61) }), 400);
    attendreErreur("nom en double refusé", () => outils.creerService({ ...base, nom: "Service Test A" }), 409);
    attendreErreur("nom en double insensible à la casse refusé", () => outils.creerService({ ...base, nom: "SERVICE TEST A" }), 409);
    attendreErreur("nom du service par défaut déjà pris", () => outils.creerService({ ...base, nom: "kjvpn standard" }), 409);
    verifier("aucun service « Valide Test » créé par erreur", !serviceParNom("Valide Test"));

    // ---------- 6. Modification ----------
    section("6. Modification");
    outils.modifierService(sa.id, {
      nom: "Service Test A",
      protocole: "WireGuard",
      reseau_vise: "MTN",
      description: "Description modifiée",
      statut: "actif",
    });
    const sa2 = serviceParId(sa.id) || {};
    verifier("réseau modifié", sa2.reseau_vise === "MTN", "réseau : " + sa2.reseau_vise);
    verifier("description modifiée", sa2.description === "Description modifiée");
    attendreErreur(
      "renommer vers un nom existant refusé",
      () => outils.modifierService(sa.id, {
        nom: "service test b",
        protocole: "WireGuard",
        reseau_vise: "MTN",
        description: "x",
        statut: "actif",
      }),
      409
    );
    attendreErreur(
      "modifier un service inexistant refusé",
      () => outils.modifierService("service-inexistant-999", {
        nom: "Fantôme",
        protocole: "VLESS",
        reseau_vise: "Tous réseaux",
        description: "",
        statut: "actif",
      }),
      404
    );

    // ---------- 7. Désactivation du service par défaut ----------
    section("7. Le service par défaut ne peut pas être désactivé");
    attendreErreur("désactiver le défaut refusé", () => modifierStatut(def.id, "desactive"), 409);
    verifier("le défaut est toujours actif", (serviceParId(def.id) || {}).statut === "actif");
    modifierStatut(def.id, "maintenance");
    verifier("le défaut peut passer en maintenance", (serviceParId(def.id) || {}).statut === "maintenance");
    modifierStatut(def.id, "actif");
    verifier("le défaut est remis en actif", (serviceParId(def.id) || {}).statut === "actif");

    // ---------- 8. Changer le service par défaut ----------
    section("8. Définir un autre service par défaut");
    modifierStatut(sb.id, "maintenance");
    attendreErreur("service en maintenance refusé comme défaut", () => outils.definirParDefaut(sb.id), 409);
    modifierStatut(sb.id, "desactive");
    attendreErreur("service désactivé refusé comme défaut", () => outils.definirParDefaut(sb.id), 409);
    modifierStatut(sb.id, "actif");

    outils.definirParDefaut(sa.id);
    const apres = db.prepare("SELECT id FROM services_vpn WHERE par_defaut = 1").all();
    verifier("toujours un seul service par défaut", apres.length === 1, "trouvés : " + apres.length);
    verifier("le service A est maintenant le défaut", apres[0] && apres[0].id === sa.id);
    verifier("l'ancien défaut existe toujours", !!serviceParId(def.id));

    outils.definirParDefaut(def.id);
    const retour = db.prepare("SELECT id FROM services_vpn WHERE par_defaut = 1").all();
    verifier("KJVPN Standard est de nouveau le défaut", retour.length === 1 && retour[0].id === def.id);

    // ---------- 9. Autorisations ----------
    section("9. Autorisations par revendeur");
    outils.definirAutorisation(sa.id, revA, true);
    outils.definirAutorisation(sa.id, revB, false);
    verifier("service A autorisé pour A (base)", autorisationBase(sa.id, revA) === 1);
    verifier("service A non autorisé pour B (base)", autorisationBase(sa.id, revB) === 0);
    verifier("serviceUtilisable : A oui", utilisable(sa.id, revA));
    verifier("serviceUtilisable : B non", !utilisable(sa.id, revB));
    attendreErreur("valeur non booléenne refusée", () => outils.definirAutorisation(sa.id, revA, "oui"), 400);
    attendreErreur("revendeur inconnu refusé", () => outils.definirAutorisation(sa.id, "revendeur-inconnu", true), 404);
    attendreErreur("service inconnu refusé", () => outils.definirAutorisation("service-inconnu", revA, true), 404);

    // ---------- 10. Liste vue par le revendeur ----------
    section("10. Ce que voit le revendeur");
    const listeA = listePourRevendeur(revA);
    const listeB = listePourRevendeur(revB);
    verifier("A voit le service A", listeA.some((s) => s.id === sa.id));
    verifier("A voit KJVPN Standard", listeA.some((s) => s.id === def.id));
    verifier("B ne voit pas le service A (non autorisé)", !listeB.some((s) => s.id === sa.id));
    verifier("B voit KJVPN Standard", listeB.some((s) => s.id === def.id));

    // ---------- 11. Maintenance / désactivation ----------
    section("11. Maintenance et désactivation");
    modifierStatut(sa.id, "maintenance");
    verifier("service en maintenance : non utilisable", !utilisable(sa.id, revA));
    verifier(
      "service en maintenance : toujours visible du revendeur",
      listePourRevendeur(revA).some((s) => s.id === sa.id)
    );
    modifierStatut(sa.id, "desactive");
    verifier("service désactivé : non utilisable", !utilisable(sa.id, revA));
    verifier(
      "service désactivé : caché au revendeur",
      !listePourRevendeur(revA).some((s) => s.id === sa.id)
    );
    modifierStatut(sa.id, "actif");
    verifier("service réactivé : utilisable de nouveau (autorisation conservée)", utilisable(sa.id, revA));
    outils.definirAutorisation(sa.id, revA, false);
    verifier("autorisation retirée : non utilisable", !utilisable(sa.id, revA));

    // ---------- 12. Un retrait explicite survit au redémarrage ----------
    section("12. Un retrait d'autorisation survit au redémarrage du backend");
    outils.definirAutorisation(def.id, revB, false);
    verifier("retrait enregistré pour B", autorisationBase(def.id, revB) === 0);
    const services2 = creerModule();
    verifier("module recréé sans erreur (simule un redémarrage)", !!services2 && !!services2.outils);
    verifier("le retrait pour B n'a pas été annulé", autorisationBase(def.id, revB) === 0);
    verifier("A garde son autorisation au service par défaut", autorisationBase(def.id, revA) === 1);
    outils.definirAutorisation(def.id, revB, true);
    verifier("B peut être ré-autorisé", autorisationBase(def.id, revB) === 1);

    // ---------- 13. Liste complète ----------
    section("13. Liste Super Admin");
    const toutes = outils.listerServices();
    const tableau = Array.isArray(toutes) ? toutes : (toutes && toutes.services) || [];
    verifier("listerServices renvoie au moins 3 services", tableau.length >= 3, "reçus : " + tableau.length);
  } catch (erreur) {
    echoues++;
    console.log("");
    console.log("ERREUR INATTENDUE PENDANT LE TEST : " + erreur.message);
    console.log(erreur.stack);
  } finally {
    try { db.close(); } catch (e) { /* ignoré */ }
    supprimerCopie();
    console.log("");
    console.log("Copie temporaire supprimée.");
  }

  console.log("");
  console.log("==================================");
  console.log("Réussis : " + reussis + "   Échecs : " + echoues);
  console.log(echoues === 0 ? "TOUT EST OK" : "Certains tests ont échoué : copiez-moi le résultat.");
  console.log("==================================");
  if (echoues > 0) process.exitCode = 1;
}

principal();