import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:3001";

function formaterGo(valeur) {
  return (Number(valeur) || 0).toLocaleString("fr-FR", { maximumFractionDigits: 3 });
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

async function appel(chemin, options = {}) {
  const reponse = await fetch(API + chemin, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const donnees = await reponse.json().catch(() => null);
  if (!reponse.ok || (donnees && donnees.succes === false)) {
    throw new Error((donnees && donnees.erreur) || "Erreur de communication avec le serveur.");
  }
  return donnees;
}

function statutEffectif(v) {
  const statut = String(v.statut || "").toLowerCase();
  if (statut === "disponible") {
    const t = Date.parse(v.date_limite);
    if (Number.isFinite(t) && t <= Date.now()) return "expire";
  }
  return statut;
}

const STATUTS = {
  disponible: { texte: "#22d3ee", libelle: "Disponible" },
  utilise: { texte: "#a78bfa", libelle: "Utilisé" },
  expire: { texte: "#fbbf24", libelle: "Expiré" },
  annule: { texte: "#f87171", libelle: "Annulé" },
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

export default function VouchersRevendeur() {
  const [vouchers, setVouchers] = useState(null);
  const [clients, setClients] = useState([]);
  const [choix, setChoix] = useState({});
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [enCours, setEnCours] = useState("");
  const [copie, setCopie] = useState("");
  const [voirAutres, setVoirAutres] = useState(false);

  const charger = useCallback(async () => {
    try {
      const [dv, dc] = await Promise.all([appel("/api/revendeur/vouchers"), appel("/api/revendeur/clients")]);
      const liste = Array.isArray(dv) ? dv : dv.vouchers || dv.liste || [];
      setVouchers(liste);
      const clientsListe = Array.isArray(dc) ? dc : dc.clients || [];
      setClients(clientsListe.filter((c) => String(c.statut || "").toLowerCase() === "actif"));
      setErreur("");
    } catch (e) {
      setErreur(e.message);
      setVouchers((actuel) => actuel || []);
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
      setErreur("Copie impossible : sélectionne le code et copie-le à la main.");
    }
  }

  async function appliquer(v) {
    const clientId = choix[v.id];
    if (!clientId) {
      setMessage("");
      return setErreur("Choisis d'abord un client.");
    }
    const client = clients.find((c) => c.id === clientId);
    const ok = window.confirm(
      "Appliquer le voucher " + v.code + " à « " + (client ? client.nom : "ce client") + " » ?\n\n" +
        formaterGo(v.quantite_go) + " Go pendant " + formaterDuree(v.duree_heures) + ".\n" +
        "Ton stock ne sera pas débité."
    );
    if (!ok) return;

    setEnCours(v.id);
    setErreur("");
    setMessage("");
    try {
      const d = await appel("/api/revendeur/vouchers/" + encodeURIComponent(v.id) + "/appliquer", {
        method: "POST",
        body: JSON.stringify({ client_id: clientId }),
      });
      setMessage((d && d.message) || "Voucher appliqué au client.");
      setChoix((c) => ({ ...c, [v.id]: "" }));
      await charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnCours("");
    }
  }

  const liste = (vouchers || []).map((v) => ({ ...v, etat: statutEffectif(v) }));
  const disponibles = liste.filter((v) => v.etat === "disponible");
  const autres = liste.filter((v) => v.etat !== "disponible");

  if (vouchers !== null && liste.length === 0 && !erreur) return null;

  return (
    <div style={s.bloc}>
      <div style={s.entete}>
        <div>
          <h3 style={s.titre}>Vouchers d'essai</h3>
          <p style={s.aide}>
            Offerts par KJVPN : ton stock n'est pas débité. Applique un voucher à un client qui n'a pas d'abonnement actif pour lui offrir un
            essai. Un client ne peut recevoir qu'un seul essai.
          </p>
        </div>
        <button style={s.boutonSecondaire} onClick={charger}>Actualiser</button>
      </div>

      {erreur && <div style={s.erreur}>{erreur}</div>}
      {message && <div style={s.succes}>{message}</div>}

      <div style={s.grilleStats}>
        <div style={s.carteStat}>
          <div style={s.statLibelle}>Disponibles</div>
          <div style={s.statValeur}>{disponibles.length}</div>
        </div>
        <div style={s.carteStat}>
          <div style={s.statLibelle}>Utilisés</div>
          <div style={s.statValeur}>{liste.filter((v) => v.etat === "utilise").length}</div>
        </div>
      </div>

      {vouchers === null && <p style={s.aide}>Chargement…</p>}
      {vouchers !== null && disponibles.length === 0 && <p style={s.aide}>Aucun voucher disponible pour le moment.</p>}

      {disponibles.map((v) => (
        <div key={v.id} style={s.carteVoucher}>
          <div style={s.ligneHaut}>
            <div style={s.code}>{v.code}</div>
            <button style={s.boutonPetit} onClick={() => copier(v.code, v.id)}>
              {copie === v.id ? "Copié ✓" : "Copier"}
            </button>
          </div>
          <div style={s.infos}>
            <span>{formaterGo(v.quantite_go)} Go</span>
            <span>·</span>
            <span>{formaterDuree(v.duree_heures)}</span>
            <span>·</span>
            <span>valable jusqu'au {formaterDate(v.date_limite)}</span>
          </div>
          <div style={s.ligneAction}>
            <select
              style={s.select}
              value={choix[v.id] || ""}
              onChange={(e) => setChoix((c) => ({ ...c, [v.id]: e.target.value }))}
              disabled={enCours === v.id}
            >
              <option value="">— Choisir un client —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                  {c.telephone ? " (" + c.telephone + ")" : ""}
                </option>
              ))}
            </select>
            <button
              style={{ ...s.boutonPrincipal, opacity: enCours === v.id ? 0.6 : 1 }}
              disabled={enCours === v.id}
              onClick={() => appliquer(v)}
            >
              {enCours === v.id ? "Application…" : "Appliquer à ce client"}
            </button>
          </div>
        </div>
      ))}

      {autres.length > 0 && (
        <div>
          <button style={s.boutonSecondaire} onClick={() => setVoirAutres(!voirAutres)}>
            {voirAutres ? "Masquer" : "Voir"} les vouchers utilisés ou terminés ({autres.length})
          </button>
          {voirAutres && (
            <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table style={s.tableau}>
                <thead>
                  <tr>
                    <th style={s.th}>Code</th>
                    <th style={s.th}>Offre</th>
                    <th style={s.th}>Client</th>
                    <th style={s.th}>Date</th>
                    <th style={s.th}>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {autres.map((v) => (
                    <tr key={v.id}>
                      <td style={{ ...s.td, fontFamily: "Consolas, monospace" }}>{v.code}</td>
                      <td style={s.td}>{formaterGo(v.quantite_go)} Go · {formaterDuree(v.duree_heures)}</td>
                      <td style={s.td}>{v.client_nom || "—"}</td>
                      <td style={s.td}>{formaterDate(v.date_utilisation || v.date_limite)}</td>
                      <td style={s.td}><Badge statut={v.etat} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
  carteVoucher: {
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
    fontSize: 18,
    fontWeight: 800,
    letterSpacing: 1,
    color: "#22d3ee",
    wordBreak: "break-all",
  },
  infos: { display: "flex", gap: 8, flexWrap: "wrap", color: "#cbd5e1", fontSize: 13 },
  ligneAction: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" },
  select: {
    flex: "1 1 220px",
    background: "#080d1c",
    border: "1px solid rgba(124,58,237,0.45)",
    borderRadius: 10,
    padding: "10px 12px",
    color: "#e5e7eb",
    fontSize: 14,
    outline: "none",
  },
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
  boutonPetit: {
    background: "transparent",
    color: "#22d3ee",
    border: "1px solid rgba(34,211,238,0.4)",
    borderRadius: 8,
    padding: "5px 10px",
    fontSize: 12,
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
  succes: {
    background: "rgba(34,211,238,0.1)",
    border: "1px solid #22d3ee",
    color: "#a5f3fc",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 14,
  },
  tableau: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { textAlign: "left", padding: "8px 10px", color: "#a78bfa", fontWeight: 600, borderBottom: "1px solid rgba(124,58,237,0.35)", whiteSpace: "nowrap" },
  td: { padding: "9px 10px", borderBottom: "1px solid rgba(255,255,255,0.06)", verticalAlign: "middle" },
};