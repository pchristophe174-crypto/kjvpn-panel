// Test KJVPN V5.1.3 - support (sur copie temporaire de la base)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");
const creerSupportTickets = require("./support-tickets");

const base = path.join(__dirname, "kjvpn.db");
const copie = path.join(__dirname, "kjvpn-test-support.db");

let reussis = 0;
let echecs = 0;

function section(titre) {
  console.log("\n=== " + titre + " ===");
}
function verifier(nom, condition, detail) {
  if (condition) {
    reussis++;
    console.log("  [OK]     " + nom);
  } else {
    echecs++;
    console.log("  [ECHEC]  " + nom + (detail ? "  -> " + detail : ""));
  }
}
function attendreErreur(nom, fonction, statutAttendu) {
  try {
    fonction();
    verifier(nom, false, "aucune erreur levée");
  } catch (e) {
    verifier(nom, e && e.statut === statutAttendu, "statut reçu : " + (e && e.statut) + " / " + (e && e.message));
  }
}

function supprimerCopie() {
  for (const suffixe of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(copie + suffixe);
    } catch {
      // rien
    }
  }
}

let db;

try {
  supprimerCopie();
  fs.copyFileSync(base, copie);
  db = new Database(copie);

  const fausseAuth = { exigerConnexion: (q, r, n) => n(), exigerSuperAdmin: (q, r, n) => n() };
  const support = creerSupportTickets(db, fausseAuth);
  const o = support.outils;

  const maintenant = new Date().toISOString();
  const revA = crypto.randomUUID();
  const revB = crypto.randomUUID();
  const insererUtilisateur = db.prepare(
    "INSERT INTO utilisateurs (id, identifiant, mot_de_passe, role, statut, date_creation) VALUES (?, ?, ?, 'revendeur', 'actif', ?)"
  );
  insererUtilisateur.run(revA, "test-support-a-v513", "x", maintenant);
  insererUtilisateur.run(revB, "test-support-b-v513", "x", maintenant);

  const nbTickets = (rev) =>
    db.prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE revendeur_id = ?").get(rev).n;
  const nbMessages = (id) =>
    db.prepare("SELECT COUNT(*) AS n FROM support_messages WHERE ticket_id = ?").get(id).n;
  const ligne = (id) => db.prepare("SELECT * FROM support_tickets WHERE id = ?").get(id);

  // ---------- 1 ----------
  section("1. Tables");
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name);
  verifier("support_tickets existe", tables.includes("support_tickets"));
  verifier("support_messages existe", tables.includes("support_messages"));
  verifier("support_parametres existe", tables.includes("support_parametres"));

  // ---------- 2 ----------
  section("2. Création d'un ticket");
  const t1 = o.creerTicket(revA, {
    categorie: "Service VPN",
    sujet: "Mon service ne s'affiche pas",
    message: "Bonjour, je ne vois pas Test Premium."
  });
  const id1 = t1.ticket.id;
  verifier("ticket créé avec le statut ouvert", t1.ticket.statut === "ouvert");
  verifier("un premier message enregistré", t1.messages.length === 1 && t1.messages[0].auteur_role === "revendeur");
  verifier("priorité normale", t1.ticket.priorite === "normale");
  verifier("non lu pour l'admin", Number(ligne(id1).lu_par_admin) === 0);
  verifier("lu par le revendeur", Number(ligne(id1).lu_par_revendeur) === 1);

  // ---------- 3 ----------
  section("3. Validations (rien n'est créé en cas de refus)");
  const avant = nbTickets(revA);
  const ok = { categorie: "Autre", sujet: "Un sujet correct", message: "Un message correct" };
  attendreErreur("catégorie inconnue refusée", () => o.creerTicket(revA, { ...ok, categorie: "Inconnue" }), 400);
  attendreErreur("catégorie absente refusée", () => o.creerTicket(revA, { ...ok, categorie: undefined }), 400);
  attendreErreur("sujet trop court refusé", () => o.creerTicket(revA, { ...ok, sujet: "abcd" }), 400);
  attendreErreur("sujet trop long refusé", () => o.creerTicket(revA, { ...ok, sujet: "a".repeat(101) }), 400);
  attendreErreur("sujet non texte refusé", () => o.creerTicket(revA, { ...ok, sujet: 12345 }), 400);
  attendreErreur("message vide refusé", () => o.creerTicket(revA, { ...ok, message: "   " }), 400);
  attendreErreur("message trop long refusé", () => o.creerTicket(revA, { ...ok, message: "a".repeat(2001) }), 400);
  attendreErreur("message non texte refusé", () => o.creerTicket(revA, { ...ok, message: { a: 1 } }), 400);
  attendreErreur("corps absent refusé", () => o.creerTicket(revA, undefined), 400);
  verifier("aucun ticket ajouté", nbTickets(revA) === avant);
  const limiteOk = o.creerTicket(revB, { ...ok, message: "a".repeat(2000), sujet: "a".repeat(100) });
  verifier("limites exactes acceptées (2000 et 100)", limiteOk.messages[0].message.length === 2000);

  // ---------- 4 ----------
  section("4. Limite de 5 tickets non fermés");
  const idsA = [id1];
  for (let i = 2; i <= 5; i++) {
    idsA.push(o.creerTicket(revA, { categorie: "Autre", sujet: "Ticket de test numéro " + i, message: "Message " + i }).ticket.id);
  }
  verifier("5 tickets non fermés", nbTickets(revA) === 5);
  attendreErreur("6e ticket refusé (409)", () => o.creerTicket(revA, ok), 409);
  verifier("toujours 5 tickets", nbTickets(revA) === 5);
  verifier("un autre revendeur n'est pas limité", o.creerTicket(revB, ok).ticket.id > 0);
  o.fermerRevendeur(revA, idsA[4]);
  idsA.push(o.creerTicket(revA, { categorie: "Autre", sujet: "Ticket après fermeture", message: "Message" }).ticket.id);
  verifier("fermer un ticket libère une place", nbTickets(revA) === 6);
  const nonFermes = db.prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE revendeur_id = ? AND statut <> 'ferme'").get(revA).n;
  verifier("5 non fermés au total", nonFermes === 5);

  // ---------- 5 ----------
  section("5. Isolation entre revendeurs");
  attendreErreur("B ne lit pas le ticket de A (404)", () => o.detailRevendeur(revB, id1), 404);
  const msgAvant = nbMessages(id1);
  attendreErreur("B ne répond pas au ticket de A (404)", () => o.repondreRevendeur(revB, id1, "intrusion"), 404);
  verifier("aucun message ajouté", nbMessages(id1) === msgAvant);
  attendreErreur("B ne ferme pas le ticket de A (404)", () => o.fermerRevendeur(revB, id1), 404);
  verifier("le ticket de A est inchangé", ligne(id1).statut === "ouvert");
  attendreErreur("B n'obtient pas de lien pour le ticket de A (404)", () => o.construireLienWhatsapp(revB, id1), 404);
  verifier("la liste de B ne contient pas le ticket de A", !o.listerRevendeur(revB).tickets.some((t) => t.id === id1));
  attendreErreur("identifiant non numérique (404)", () => o.detailRevendeur(revA, "abc"), 404);
  attendreErreur("identifiant piégé (404)", () => o.detailRevendeur(revA, "1 OR 1=1"), 404);
  attendreErreur("ticket inexistant (404)", () => o.detailRevendeur(revA, 99999999), 404);

  // ---------- 6 ----------
  section("6. Réponse du Super Admin");
  const r1 = o.repondreAdmin("admin-test", id1, "Je regarde cela.");
  verifier("ouvert devient en cours", r1.ticket.statut === "en_cours");
  verifier("2 messages", r1.messages.length === 2 && r1.messages[1].auteur_role === "admin");
  verifier("dernier auteur : admin", ligne(id1).dernier_auteur === "admin");
  verifier("non lu pour le revendeur", Number(ligne(id1).lu_par_revendeur) === 0);
  verifier("l'admin l'a lu", Number(ligne(id1).lu_par_admin) === 1);
  verifier("compteur non lus du revendeur = 1", o.compterNonLusRevendeur(revA) === 1);
  verifier("la liste signale le ticket non lu", o.listerRevendeur(revA).tickets.find((t) => t.id === id1).non_lu === true);
  const d1 = o.detailRevendeur(revA, id1);
  verifier("lecture : plus de non lu", d1.ticket.non_lu === false && o.compterNonLusRevendeur(revA) === 0);
  verifier("le revendeur voit les 2 messages", d1.messages.length === 2);

  // ---------- 7 ----------
  section("7. Résolu puis réponse du revendeur");
  o.modifierAdmin(id1, { statut: "resolu" });
  verifier("ticket résolu", ligne(id1).statut === "resolu");
  verifier("changement de statut signalé au revendeur", Number(ligne(id1).lu_par_revendeur) === 0);
  const r2 = o.repondreRevendeur(revA, id1, "Ça ne marche toujours pas.");
  verifier("résolu repasse en ouvert", r2.ticket.statut === "ouvert");
  verifier("non lu pour l'admin", Number(ligne(id1).lu_par_admin) === 0);
  verifier("dernier auteur : revendeur", ligne(id1).dernier_auteur === "revendeur");

  // ---------- 8 ----------
  section("8. Ticket fermé = définitif");
  const ferme = idsA[4];
  const nbF = nbMessages(ferme);
  attendreErreur("le revendeur ne répond pas (409)", () => o.repondreRevendeur(revA, ferme, "encore"), 409);
  attendreErreur("l'admin ne répond pas (409)", () => o.repondreAdmin("admin-test", ferme, "encore"), 409);
  attendreErreur("l'admin ne modifie pas (409)", () => o.modifierAdmin(ferme, { statut: "ouvert" }), 409);
  attendreErreur("deuxième fermeture refusée (409)", () => o.fermerRevendeur(revA, ferme), 409);
  verifier("aucun message ajouté", nbMessages(ferme) === nbF);
  verifier("reste fermé", ligne(ferme).statut === "ferme");
  const f2 = o.fermerRevendeur(revA, idsA[1]);
  verifier("le revendeur ferme son ticket", f2.ticket.statut === "ferme");

  // ---------- 9 ----------
  section("9. Modifications par le Super Admin");
  const cible = idsA[2];
  attendreErreur("statut invalide (400)", () => o.modifierAdmin(cible, { statut: "nimporte" }), 400);
  attendreErreur("priorité invalide (400)", () => o.modifierAdmin(cible, { priorite: "critique" }), 400);
  attendreErreur("rien à modifier (400)", () => o.modifierAdmin(cible, {}), 400);
  attendreErreur("corps absent (400)", () => o.modifierAdmin(cible, undefined), 400);
  attendreErreur("ticket inconnu (404)", () => o.modifierAdmin(99999999, { statut: "resolu" }), 404);
  attendreErreur("identifiant invalide (404)", () => o.modifierAdmin("abc", { statut: "resolu" }), 404);
  verifier("ticket inchangé après refus", ligne(cible).statut === "ouvert" && ligne(cible).priorite === "normale");
  const m1 = o.modifierAdmin(cible, { priorite: "urgente" });
  verifier("priorité urgente appliquée", m1.ticket.priorite === "urgente");
  verifier("changer la priorité ne signale pas le revendeur", Number(ligne(cible).lu_par_revendeur) === 1);
  o.modifierAdmin(cible, { statut: "en_cours" });
  verifier("changer le statut signale le revendeur", Number(ligne(cible).lu_par_revendeur) === 0 && ligne(cible).statut === "en_cours");

  // ---------- 10 ----------
  section("10. Conversation limitée à 100 messages");
  const tB = o.creerTicket(revB, { categorie: "Autre", sujet: "Conversation longue", message: "Premier message" }).ticket.id;
  const insM = db.prepare(
    "INSERT INTO support_messages (ticket_id, auteur_role, auteur_id, message, date_creation) VALUES (?, 'revendeur', ?, 'remplissage', ?)"
  );
  for (let i = 0; i < 99; i++) insM.run(tB, revB, maintenant);
  verifier("100 messages en base", nbMessages(tB) === 100);
  attendreErreur("le revendeur est bloqué (409)", () => o.repondreRevendeur(revB, tB, "un de plus"), 409);
  attendreErreur("l'admin est bloqué (409)", () => o.repondreAdmin("admin-test", tB, "un de plus"), 409);
  verifier("toujours 100 messages", nbMessages(tB) === 100);

  // ---------- 11 ----------
  section("11. Liste et statistiques du Super Admin");
  const l = o.listerAdmin({});
  const totalBase = db.prepare("SELECT COUNT(*) AS n FROM support_tickets").get().n;
  verifier("total des statistiques correct", l.statistiques.total === totalBase, l.statistiques.total + " / " + totalBase);
  verifier("fermés comptés", l.statistiques.fermes >= 2);
  verifier("urgents comptés", l.statistiques.urgents >= 1);
  const nonLusBase = db.prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE lu_par_admin = 0").get().n;
  verifier("non lus comptés", l.statistiques.non_lus === nonLusBase);
  verifier("l'identifiant du revendeur est fourni", l.tickets.some((t) => t.revendeur_identifiant === "test-support-a-v513"));
  verifier("les 2 revendeurs apparaissent dans les filtres", l.revendeurs.some((r) => r.id === revA) && l.revendeurs.some((r) => r.id === revB));
  const lf = o.listerAdmin({ statut: "ferme" });
  verifier("filtre statut", lf.tickets.length >= 2 && lf.tickets.every((t) => t.statut === "ferme"));
  const lb = o.listerAdmin({ revendeur_id: revB });
  verifier("filtre revendeur", lb.tickets.length === nbTickets(revB) && lb.tickets.every((t) => t.revendeur_id === revB));
  const lc = o.listerAdmin({ categorie: "Service VPN" });
  verifier("filtre catégorie", lc.tickets.length >= 1 && lc.tickets.every((t) => t.categorie === "Service VPN"));
  attendreErreur("statut de filtre invalide (400)", () => o.listerAdmin({ statut: "xyz" }), 400);
  attendreErreur("catégorie de filtre invalide (400)", () => o.listerAdmin({ categorie: "xyz" }), 400);
  attendreErreur("filtre non texte (400)", () => o.listerAdmin({ revendeur_id: ["a"] }), 400);
  const dAdmin = o.detailAdmin(idsA[3]);
  verifier("détail admin : marqué lu", dAdmin.ticket.non_lu === false && Number(ligne(idsA[3]).lu_par_admin) === 1);

  // ---------- 12 ----------
  section("12. WhatsApp");
  o.definirNumeroWhatsapp(""); // KJVPN_TEST_WHATSAPP_VIDE : la copie temporaire part d'un numéro vide
  verifier("aucun numéro au départ", o.lireNumeroWhatsapp() === "");
  const sans = o.construireLienWhatsapp(revA, undefined);
  verifier("sans numéro : indisponible", sans.disponible === false && sans.lien === null);
  attendreErreur("numéro texte refusé (400)", () => o.definirNumeroWhatsapp("abc"), 400);
  attendreErreur("numéro commençant par 0 refusé (400)", () => o.definirNumeroWhatsapp("012345678"), 400);
  attendreErreur("numéro trop court refusé (400)", () => o.definirNumeroWhatsapp("123"), 400);
  attendreErreur("numéro trop long refusé (400)", () => o.definirNumeroWhatsapp("1234567890123456"), 400);
  attendreErreur("numéro non texte refusé (400)", () => o.definirNumeroWhatsapp(237690000000), 400);
  verifier("rien enregistré après refus", o.lireNumeroWhatsapp() === "");
  const def = o.definirNumeroWhatsapp("+237 690 00 00 00");
  verifier("numéro nettoyé", def.whatsapp_numero === "237690000000" && o.lireNumeroWhatsapp() === "237690000000");
  const avec = o.construireLienWhatsapp(revA, undefined);
  verifier("lien sans ticket", avec.disponible === true && avec.lien.startsWith("https://wa.me/237690000000?text="));
  const lt = o.construireLienWhatsapp(revA, id1);
  const texte = decodeURIComponent(lt.lien.split("?text=")[1]);
  verifier("le texte cite le revendeur", texte.includes("test-support-a-v513"));
  verifier("le texte cite le ticket", texte.includes("Ticket n°" + id1) && texte.includes("Mon service ne s'affiche pas"));
  o.definirNumeroWhatsapp("");
  verifier("numéro supprimé : indisponible", o.construireLienWhatsapp(revA, undefined).disponible === false);

  // ---------- 13 ----------
  section("13. Nettoyage des textes");
  const net = o.creerTicket(revB, {
    categorie: "Autre",
    sujet: "  Sujet   avec   espaces  ",
    message: "ligne1\r\nligne2\u0000x"
  });
  verifier("espaces du sujet normalisés", net.ticket.sujet === "Sujet avec espaces", net.ticket.sujet);
  verifier("retours à la ligne normalisés, caractères de contrôle retirés", net.messages[0].message === "ligne1\nligne2x", JSON.stringify(net.messages[0].message));
} catch (erreur) {
  echecs++;
  console.log("\n[ERREUR INATTENDUE] " + erreur.message);
  console.log(erreur.stack);
} finally {
  try {
    if (db) db.close();
  } catch {
    // rien
  }
  supprimerCopie();
  console.log("\nCopie temporaire supprimée.");
}

console.log("\n==================================");
console.log("Réussis : " + reussis + "   Échecs : " + echecs);
console.log(echecs === 0 ? "TOUT EST OK" : "Certains tests ont échoué : copiez-moi le résultat.");