import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:3001";

function formaterGo(valeur) {
  const n = Number(valeur) || 0;
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
}

function formaterDuree(heures) {
  const h = Number(heures) || 0;
  if (h >= 24 && h % 24 === 0) return h / 24 + (h / 24 > 1 ? " jours" : " jour");
  return h + " h";
}

function formaterDate(valeur) {
  if (!valeur) return "—";
  const d = new Date(valeur);
  if (Number.isNaN(d.getTime())) return String(valeur);
  return d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

const STATUTS = {
  active: { texte: "#22d3ee", libelle: "En cours" },
  epuisee: { texte: "#a78bfa", libelle: "Épuisée" },
  expiree: { texte: "#fbbf24", libelle: "Expirée" },
  annulee: { texte: "#f87171", libelle: "Annulée" },
};

function Badge({ statut }) {
  const c = STATUTS[statut] || { texte: "#cbd5e1", libelle: statut || "—" };
  return (
    <span
      style={{
        color: c.texte,
        border: "1px solid " + c.texte + "66",
        background: c.texte + "1f",
        borderRadius: 999,
        padding: "3px 10px",
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {c.libelle}
    </span>
  );
}

export default function CampagnesRevendeur() {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [copie, setCopie] = useState("");
  const [voirTerminees, setVoirTerminees] = useState(false);

  const charger = useCallback(async () => {
    try {
      const reponse = await fetch(API + "/api/revendeur/campagnes", { credentials: "include" });
      const d = await reponse.json().catch(() => null);
      if (!reponse.ok || !d || d.succes === false) {
        throw new Error((d && d.erreur) || "Impossible de charger les campagnes d'essai.");
      }
      setDonnees(d);
      setErreur("");
    } catch (e) {
      setErreur(e.message);
    }
  }, []);

  useEffect(() => {
    charger();
    const minuteur = setInterval(charger, 30000);
    return () => clearInterval(minuteur);
  }, [charger]);

  async function copier(texte, cle) {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(cle);
      setTimeout(() => setCopie(""), 1500);
    } catch (e) {
      setErreur("Copie impossible : sélectionne le texte et copie-le à la main.");
    }
  }

  function messagePret(c) {
    return (
      "🎁 Essai gratuit KJVPN !\n" +
      "Installe l'application KJVPN, choisis « Essai gratuit » et saisis ce code :\n\n" +
      c.code +
      "\n\n" +
      "Tu reçois " + formaterGo(c.quantite_go) + " Go pendant " + formaterDuree(c.duree_heures) + ".\n" +
      "Code valable jusqu'au " + formaterDate(c.date_limite) + "."
    );
  }

  const campagnes = (donnees && donnees.campagnes) || [];
  const statistiques = (donnees && donnees.statistiques) || {};
  const enCours = campagnes.filter((c) => c.statut === "active");
  const terminees = campagnes.filter((c) => c.statut !== "active");

  function Carte({ c }) {
    const plafond = Number(c.plafond) || 0;
    const activations = Number(c.activations) || 0;
    const pourcentage = plafond > 0 ? Math.min(100, Math.round((activations / plafond) * 100)) : 0;
    const actif = c.statut === "active";
    return (
      <div style={{ ...s.carteCampagne, opacity: actif ? 1 : 0.7 }}>
        <div style={s.ligneHaut}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{c.nom}</div>
          <Badge statut={c.statut} />
        </div>
        <div style={s.code}>{c.code}</div>
        <div style={s.infos}>
          <span>{formaterGo(c.quantite_go)} Go</span>
          <span>·</span>
          <span>{formaterDuree(c.duree_heures)}</span>
          <span>·</span>
          <span>valable jusqu'au {formaterDate(c.date_limite)}</span>
        </div>
        <div>
          <div style={s.ligneProgression}>
            <span>{activations} essai(s) activé(s) sur {plafond}</span>
            <span style={{ color: "#22d3ee", fontWeight: 700 }}>{c.restant ?? Math.max(0, plafond - activations)} restant(s)</span>
          </div>
          <div style={s.barreFond}>
            <div style={{ ...s.barre, width: pourcentage + "%" }} />
          </div>
        </div>
        {actif && (
          <div style={s.boutons}>
            <button style={s.boutonPrincipal} onClick={() => copier(c.code, "c" + c.campagne_id)}>
              {copie === "c" + c.campagne_id ? "Code copié ✓" : "Copier le code"}
            </button>
            <button style={s.boutonSecondaire} onClick={() => copier(messagePret(c), "m" + c.campagne_id)}>
              {copie === "m" + c.campagne_id ? "Message copié ✓" : "Copier le message WhatsApp"}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={s.bloc}>
      <div style={s.entete}>
        <div>
          <h3 style={s.titre}>Campagnes d'essai</h3>
          <p style={s.aide}>
            Offertes par KJVPN : ton stock n'est pas débité. Donne ton code à tes prospects ; ceux qui l'utilisent deviennent automatiquement
            tes clients.
          </p>
        </div>
        <button style={s.boutonSecondaire} onClick={charger}>Actualiser</button>
      </div>

      {erreur && <div style={s.erreur}>{erreur}</div>}

      <div style={s.grilleStats}>
        <div style={s.carteStat}>
          <div style={s.statLibelle}>Campagnes en cours</div>
          <div style={s.statValeur}>{statistiques.campagnes_actives ?? 0}</div>
        </div>
        <div style={s.carteStat}>
          <div style={s.statLibelle}>Essais activés</div>
          <div style={s.statValeur}>{statistiques.essais_actives ?? 0}</div>
        </div>
      </div>

      {!donnees && !erreur && <p style={s.aide}>Chargement…</p>}
      {donnees && enCours.length === 0 && <p style={s.aide}>Aucune campagne d'essai en cours pour le moment.</p>}

      {enCours.map((c) => (
        <Carte key={c.campagne_id} c={c} />
      ))}

      {terminees.length > 0 && (
        <div>
          <button style={s.boutonSecondaire} onClick={() => setVoirTerminees(!voirTerminees)}>
            {voirTerminees ? "Masquer" : "Voir"} les campagnes terminées ({terminees.length})
          </button>
          {voirTerminees && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
              {terminees.map((c) => (
                <Carte key={c.campagne_id} c={c} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const s = {
  bloc: {
    background: "rgba(15,12,35,0.85)",
    border: "1px solid rgba(124,58,237,0.4)",
    borderRadius: 14,
    padding: 20,
    marginBottom: 20,
    display: "flex",
    flexDirection: "column",
    gap: 14,
    color: "#e5e7eb",
    textAlign: "left",
  },
  entete: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" },
  titre: {
    margin: 0,
    fontSize: 20,
    fontWeight: 800,
    background: "linear-gradient(90deg, #7c3aed, #00b7ff)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
  },
  aide: { color: "#94a3b8", fontSize: 13, lineHeight: 1.5, margin: "4px 0 0", maxWidth: 640 },
  grilleStats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 },
  carteStat: { background: "rgba(2,6,23,0.6)", border: "1px solid rgba(124,58,237,0.3)", borderRadius: 12, padding: 12 },
  statLibelle: { color: "#94a3b8", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.6 },
  statValeur: { fontSize: 26, fontWeight: 800, color: "#22d3ee", marginTop: 2 },
  carteCampagne: {
    background: "rgba(2,6,23,0.6)",
    border: "1px solid rgba(0,183,255,0.35)",
    borderRadius: 12,
    padding: 16,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  ligneHaut: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  code: {
    fontFamily: "Consolas, monospace",
    fontSize: 22,
    fontWeight: 800,
    letterSpacing: 1,
    color: "#22d3ee",
    background: "rgba(124,58,237,0.12)",
    border: "1px dashed rgba(124,58,237,0.6)",
    borderRadius: 10,
    padding: "10px 14px",
    wordBreak: "break-all",
  },
  infos: { display: "flex", gap: 8, flexWrap: "wrap", color: "#cbd5e1", fontSize: 13 },
  ligneProgression: { display: "flex", justifyContent: "space-between", fontSize: 13, color: "#94a3b8", marginBottom: 6, gap: 8, flexWrap: "wrap" },
  barreFond: { height: 8, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden" },
  barre: { height: "100%", background: "linear-gradient(90deg, #7c3aed, #00b7ff)", borderRadius: 999, transition: "width 0.4s" },
  boutons: { display: "flex", gap: 10, flexWrap: "wrap" },
  boutonPrincipal: {
    background: "linear-gradient(90deg, #7c3aed, #00b7ff)",
    color: "#fff",
    border: "none",
    borderRadius: 10,
    padding: "10px 16px",
    fontWeight: 700,
    cursor: "pointer",
  },
  boutonSecondaire: {
    background: "transparent",
    color: "#cbd5e1",
    border: "1px solid rgba(124,58,237,0.5)",
    borderRadius: 10,
    padding: "9px 14px",
    fontWeight: 600,
    cursor: "pointer",
  },
  erreur: {
    background: "rgba(248,113,113,0.12)",
    border: "1px solid #f87171",
    color: "#fecaca",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 14,
  },
};