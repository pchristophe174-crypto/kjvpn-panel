const Database = require("better-sqlite3");
const path = require("path");
const creerVouchersEssai = require("./vouchers-essai");

const db = new Database(path.join(__dirname, "kjvpn.db"));
db.pragma("foreign_keys = ON");

class Annulation extends Error {}

const fausseAuth = {
  exigerConnexion: (req, res, next) => next(),
  exigerSuperAdmin: (req, res, next) => next(),
};

const { outils } = creerVouchersEssai(db, fausseAuth);

const revendeur = db
  .prepare("SELECT id FROM utilisateurs WHERE role = 'revendeur' AND lower(statut) = 'actif' LIMIT 1")
  .get();

if (!revendeur) {
  console.log("ERREUR : aucun revendeur actif trouvé pour le test.");
  db.close();
  process.exit(1);
}

const resultats = [];

function verifier(nom, condition) {
  resultats.push({ nom, ok: Boolean(condition) });
}

function refus(nom, fonction) {
  try {
    fonction();
    verifier(nom + " (aurait dû être refusé)", false);
  } catch (erreur) {
    verifier(nom + " -> " + erreur.message, erreur instanceof outils.ErreurMetier);
  }
}

function creerClientTest(suffixe) {
  const id = "test-voucher-client-" + suffixe + "-" + Date.now();
  db.prepare(
    "INSERT INTO clients (id, nom, telephone, statut, date_creation, revendeur_id) VALUES (?, ?, ?, 'Actif', ?, ?)"
  ).run(id, "Client test voucher", "000000000", new Date().toISOString(), revendeur.id);
  return id;
}

try {
  db.transaction(() => {
    const c1 = creerClientTest("a");
    const c2 = creerClientTest("b");
    const limite = new Date(Date.now() + 7 * 86400000).toISOString();

    const lot = outils.creerLot({
      revendeur_id: revendeur.id,
      quantite: 4,
      go: 1.5,
      duree_heures: 72,
      date_limite: limite,
      nom_lot: "Lot test annule",
    });

    verifier("4 vouchers créés", lot.vouchers.length === 4);
    verifier(
      "format KJVPN-V-XXXXX-XXXXX-XXXXX",
      lot.vouchers.every((v) => /^KJVPN-V-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(v.code))
    );

    const [v1, v2, v3, v4] = lot.vouchers;

    outils.appliquerVoucher(v1.id, revendeur.id, c1);
    const ab = db.prepare("SELECT * FROM abonnements WHERE client_id = ?").get(c1);
    verifier("abonnement créé avec 1,5 Go", ab && Number(ab.quota_restant) === 1.5);
    verifier(
      "expiration à environ 72 h",
      ab && Math.abs(Date.parse(ab.expiration) - (Date.now() + 72 * 3600 * 1000)) < 120000
    );
    verifier(
      "voucher marqué utilisé",
      db.prepare("SELECT statut FROM vouchers_essai WHERE id = ?").get(v1.id).statut === "utilise"
    );

    refus("réutilisation du même voucher", () => outils.appliquerVoucher(v1.id, revendeur.id, c2));
    refus("2e voucher sur un client déjà actif", () => outils.appliquerVoucher(v2.id, revendeur.id, c1));

    outils.annulerVoucher(v2.id);
    refus("voucher annulé", () => outils.appliquerVoucher(v2.id, revendeur.id, c2));

    db.prepare("UPDATE vouchers_essai SET date_limite = ? WHERE id = ?").run(
      new Date(Date.now() - 3600 * 1000).toISOString(),
      v3.id
    );
    refus("voucher expiré", () => outils.appliquerVoucher(v3.id, revendeur.id, c2));

    refus("annulation d'un voucher utilisé", () => outils.annulerVoucher(v1.id));

    db.prepare("UPDATE abonnements SET expiration = ? WHERE client_id = ?").run(
      new Date(Date.now() - 3600 * 1000).toISOString(),
      c1
    );
    refus("2e voucher d'essai pour un client déjà servi", () => outils.appliquerVoucher(v4.id, revendeur.id, c1));

    outils.appliquerVoucher(v4.id, revendeur.id, c2);
    verifier(
      "voucher accepté pour un autre client sans abonnement",
      db.prepare("SELECT statut FROM vouchers_essai WHERE id = ?").get(v4.id).statut === "utilise"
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
  db.prepare("SELECT COUNT(*) AS n FROM vouchers_essai WHERE lot_nom = 'Lot test annule'").get().n +
  db.prepare("SELECT COUNT(*) AS n FROM clients WHERE nom = 'Client test voucher'").get().n;
verifier("test annulé : aucune donnée de test conservée", restes === 0);

db.close();

let echecs = 0;
resultats.forEach((r) => {
  console.log((r.ok ? "OK     " : "ECHEC  ") + r.nom);
  if (!r.ok) echecs += 1;
});
console.log("");
console.log(echecs === 0 ? "TOUS LES TESTS SONT OK." : echecs + " TEST(S) EN ECHEC.");