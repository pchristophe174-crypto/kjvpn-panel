import { useCallback, useEffect, useMemo, useState } from "react";

const API = "http://localhost:3001/api/revendeur";

const STATUTS = {
  disponible: { label: "Disponible", couleur: "#22d3ee" },
  utilise: { label: "Utilisé", couleur: "#a78bfa" },
  expire: { label: "Expiré", couleur: "#fbbf24" },
  revoque: { label: "Révoqué", couleur: "#f87171" },
};

const DUREES = [
  { heures: 1, label: "1 h" },
  { heures: 6, label: "6 h" },
  { heures: 24, label: "24 h" },
  { heures: 72, label: "3 jours" },
  { heures: 168, label: "7 jours" },
  { heures: 720, label: "30 jours" },
];

async function appeler(chemin, options = {}) {
  const reponse = await fetch(API + chemin, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let donnees = null;
  try {
    donnees = await reponse.json();
  } catch {
    donnees = null;
  }
  if (!reponse.ok) {
    throw new Error((donnees && (donnees.erreur || donnees.message)) || "Erreur " + reponse.status);
  }
  return donnees;
}

function enListe(donnees, cle) {
  if (Array.isArray(donnees)) return donnees;
  if (donnees && Array.isArray(donnees[cle])) return donnees[cle];
  return [];
}

function formaterDate(valeur) {
  if (!valeur) return "—";
  const d = new Date(valeur);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

function tempsRestant(valeur) {
  const fin = new Date(valeur).getTime();
  if (Number.isNaN(fin)) return "";
  const reste = fin - Date.now();
  if (reste <= 0) return "terminé";
  const minutes = Math.floor(reste / 60000);
  if (minutes < 60) return minutes + " min";
  const heures = Math.floor(minutes / 60);
  if (heures < 48) return heures + " h " + (minutes % 60) + " min";
  return Math.floor(heures / 24) + " j " + (heures % 24) + " h";
}

function statutAffiche(jeton) {
  if (jeton.statut === "disponible" && jeton.date_expiration) {
    const fin = new Date(jeton.date_expiration).getTime();
    if (!Number.isNaN(fin) && fin <= Date.now()) return "expire";
  }
  return jeton.statut;
}

const s = {
  page: { color: "#e9e5ff", display: "grid", gap: 18 },
  carte: {
    background: "linear-gradient(145deg, rgba(22,12,48,0.92), rgba(8,10,32,0.92))",
    border: "1px solid rgba(139,92,246,0.35)",
    borderRadius: 16,
    padding: 18,
    boxShadow: "0 0 24px rgba(99,60,255,0.12)",
  },
  titre: { margin: 0, fontSize: 18, color: "#fff" },
  sousTitre: { margin: "4px 0 0", fontSize: 13, color: "#a79fd6" },
  grilleStats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 },
  champ: {
    width: "100%",
    boxSizing: "border-box",
    background: "rgba(10,6,28,0.9)",
    color: "#fff",
    border: "1px solid rgba(139,92,246,0.45)",
    borderRadius: 10,
    padding: "10px 12px",
    fontSize: 14,
    outline: "none",
  },
  label: { display: "block", fontSize: 12, color: "#a79fd6", marginBottom: 6 },
  boutonPrincipal: {
    background: "linear-gradient(90deg, #7c3aed, #00b7ff)",
    color: "#fff",
    border: "none",
    borderRadius: 10,
    padding: "11px 18px",
    fontWeight: 700,
    cursor: "pointer",
  },
  boutonSecondaire: {
    background: "rgba(139,92,246,0.15)",
    color: "#d8ccff",
    border: "1px solid rgba(139,92,246,0.45)",
    borderRadius: 10,
    padding: "9px 14px",
    fontWeight: 600,
    cursor: "pointer",
  },
  boutonDanger: {
    background: "rgba(248,113,113,0.12)",
    color: "#fca5a5",
    border: "1px solid rgba(248,113,113,0.5)",
    borderRadius: 8,
    padding: "7px 12px",
    fontWeight: 600,
    cursor: "pointer",
  },
  tableau: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: {
    textAlign: "left",
    padding: "10px 8px",
    color: "#a79fd6",
    fontWeight: 600,
    borderBottom: "1px solid rgba(139,92,246,0.3)",
    whiteSpace: "nowrap",
  },
  td: { padding: "10px 8px", borderBottom: "1px solid rgba(139,92,246,0.12)", verticalAlign: "middle" },
};

function Pastille({ statut }) {
  const info = STATUTS[statut] || { label: statut || "—", couleur: "#94a3b8" };
  return (
    <span
      style={{
        color: info.couleur,
        border: "1px solid " + info.couleur,
        background: "rgba(0,0,0,0.25)",
        borderRadius: 999,
        padding: "3px 10px",
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {info.label}
    </span>
  );
}

export default function JetonsRevendeur() {
  const [jetons, setJetons] = useState([]);
  const [appareils, setAppareils] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");

  const [appareilId, setAppareilId] = useState("");
  const [dureeHeures, setDureeHeures] = useState("24");
  const [enCours, setEnCours] = useState(false);

  const [secretAffiche, setSecretAffiche] = useState(null);
  const [copie, setCopie] = useState(false);

  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("tous");

  const charger = useCallback(async () => {
    setErreur("");
    try {
      const [donneesJetons, donneesAppareils] = await Promise.all([
        appeler("/jetons"),
        appeler("/appareils"),
      ]);
      setJetons(enListe(donneesJetons, "jetons"));
      setAppareils(enListe(donneesAppareils, "appareils"));
    } catch (e) {
      setErreur(e.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const appareilsAutorises = useMemo(
    () => appareils.filter((a) => a.statut === "autorise"),
    [appareils]
  );

  const appareilsParId = useMemo(() => {
    const table = {};
    appareils.forEach((a) => {
      table[a.id] = a;
    });
    return table;
  }, [appareils]);

  const jetonsEnrichis = useMemo(
    () =>
      jetons.map((j) => {
        const appareil = appareilsParId[j.appareil_id] || {};
        return {
          ...j,
          statutFinal: statutAffiche(j),
          nomAppareil: j.appareil_nom || j.nom_appareil || appareil.nom || "Appareil",
          identifiantAppareil: j.appareil_identifiant || j.identifiant_appareil || appareil.identifiant || "",
          nomClient: j.client_nom || appareil.client_nom || "",
        };
      }),
    [jetons, appareilsParId]
  );

  const stats = useMemo(() => {
    const r = { disponible: 0, utilise: 0, expire: 0, revoque: 0 };
    jetonsEnrichis.forEach((j) => {
      if (r[j.statutFinal] !== undefined) r[j.statutFinal] += 1;
    });
    return r;
  }, [jetonsEnrichis]);

  const jetonsFiltres = useMemo(() => {
    const mot = recherche.trim().toLowerCase();
    return jetonsEnrichis.filter((j) => {
      if (filtre !== "tous" && j.statutFinal !== filtre) return false;
      if (!mot) return true;
      return [j.nomAppareil, j.identifiantAppareil, j.nomClient]
        .join(" ")
        .toLowerCase()
        .includes(mot);
    });
  }, [jetonsEnrichis, recherche, filtre]);

  async function generer(evenement) {
    evenement.preventDefault();
    if (enCours) return;
    setMessage("");
    setErreur("");

    const heures = Number(dureeHeures);
    if (!appareilId) {
      setErreur("Choisis d'abord un appareil.");
      return;
    }
    if (!Number.isInteger(heures) || heures < 1 || heures > 720) {
      setErreur("La durée doit être un nombre entier d'heures entre 1 et 720.");
      return;
    }

    setEnCours(true);
    try {
      const donnees = await appeler("/jetons", {
        method: "POST",
        body: JSON.stringify({ appareil_id: appareilId, duree_heures: heures }),
      });
      if (!donnees || !donnees.secret) {
        throw new Error("Le serveur n'a pas renvoyé de secret.");
      }
      const appareil = appareilsParId[appareilId] || {};
      setSecretAffiche({
        secret: donnees.secret,
        appareil: appareil.nom || "Appareil",
        heures,
      });
      setCopie(false);
      await charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnCours(false);
    }
  }

  async function copierSecret() {
    if (!secretAffiche) return;
    try {
      await navigator.clipboard.writeText(secretAffiche.secret);
      setCopie(true);
    } catch {
      const zone = document.createElement("textarea");
      zone.value = secretAffiche.secret;
      document.body.appendChild(zone);
      zone.select();
      try {
        document.execCommand("copy");
        setCopie(true);
      } catch {
        setErreur("Copie impossible : sélectionne le secret et copie-le à la main.");
      }
      document.body.removeChild(zone);
    }
  }

  function fermerSecret() {
    if (!copie) {
      const sur = window.confirm(
        "Tu n'as pas copié le secret. Il ne sera plus jamais affiché. Fermer quand même ?"
      );
      if (!sur) return;
    }
    setSecretAffiche(null);
    setCopie(false);
  }

  async function revoquer(jeton) {
    const sur = window.confirm(
      "Révoquer ce jeton pour « " + jeton.nomAppareil + " » ? Il ne pourra plus jamais être utilisé."
    );
    if (!sur) return;
    setMessage("");
    setErreur("");
    try {
      await appeler("/jetons/" + encodeURIComponent(jeton.id) + "/revoquer", { method: "POST" });
      setMessage("Jeton révoqué.");
      await charger();
    } catch (e) {
      setErreur(e.message);
    }
  }

  const boutonsFiltre = [
    { cle: "tous", label: "Tous" },
    { cle: "disponible", label: "Disponibles" },
    { cle: "utilise", label: "Utilisés" },
    { cle: "expire", label: "Expirés" },
    { cle: "revoque", label: "Révoqués" },
  ];

  return (
    <div style={s.page}>
      <div style={s.grilleStats}>
        {Object.keys(STATUTS).map((cle) => (
          <div key={cle} style={{ ...s.carte, padding: 14, borderColor: STATUTS[cle].couleur + "66" }}>
            <div style={{ fontSize: 12, color: "#a79fd6" }}>{STATUTS[cle].label}</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: STATUTS[cle].couleur }}>{stats[cle]}</div>
          </div>
        ))}
      </div>

      {erreur && (
        <div style={{ ...s.carte, borderColor: "rgba(248,113,113,0.6)", color: "#fca5a5" }}>{erreur}</div>
      )}
      {message && (
        <div style={{ ...s.carte, borderColor: "rgba(34,211,238,0.6)", color: "#67e8f9" }}>{message}</div>
      )}

      {secretAffiche && (
        <div style={{ ...s.carte, borderColor: "#00b7ff", boxShadow: "0 0 30px rgba(0,183,255,0.25)" }}>
          <h3 style={s.titre}>Jeton créé pour « {secretAffiche.appareil} »</h3>
          <p style={{ ...s.sousTitre, color: "#fbbf24" }}>
            Copie ce secret maintenant : il ne sera plus jamais affiché. Valable {secretAffiche.heures} h.
          </p>
          <div
            style={{
              marginTop: 12,
              padding: 14,
              background: "rgba(0,0,0,0.5)",
              border: "1px dashed #8b5cf6",
              borderRadius: 10,
              fontFamily: "Consolas, monospace",
              fontSize: 14,
              wordBreak: "break-all",
              color: "#67e8f9",
              userSelect: "all",
            }}
          >
            {secretAffiche.secret}
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <button type="button" style={s.boutonPrincipal} onClick={copierSecret}>
              {copie ? "Copié ✔" : "Copier le secret"}
            </button>
            <button type="button" style={s.boutonSecondaire} onClick={fermerSecret}>
              Fermer
            </button>
          </div>
        </div>
      )}

      <form style={s.carte} onSubmit={generer}>
        <h3 style={s.titre}>Générer un jeton d'activation</h3>
        <p style={s.sousTitre}>
          Le jeton sert à activer l'application KJVPN sur un appareil autorisé. Il est à usage unique.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 14,
            marginTop: 14,
          }}
        >
          <div>
            <label style={s.label}>Appareil autorisé</label>
            <select style={s.champ} value={appareilId} onChange={(e) => setAppareilId(e.target.value)}>
              <option value="">— Choisir un appareil —</option>
              {appareilsAutorises.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nom} ({a.identifiant})
                </option>
              ))}
            </select>
            {!chargement && appareilsAutorises.length === 0 && (
              <div style={{ fontSize: 12, color: "#fbbf24", marginTop: 6 }}>
                Aucun appareil autorisé. Crée-en un dans l'onglet « Mes appareils ».
              </div>
            )}
          </div>

          <div>
            <label style={s.label}>Durée de validité (heures, 1 à 720)</label>
            <input
              style={s.champ}
              type="number"
              min="1"
              max="720"
              step="1"
              value={dureeHeures}
              onChange={(e) => setDureeHeures(e.target.value)}
            />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
              {DUREES.map((d) => (
                <button
                  key={d.heures}
                  type="button"
                  onClick={() => setDureeHeures(String(d.heures))}
                  style={{
                    ...s.boutonSecondaire,
                    padding: "4px 10px",
                    fontSize: 12,
                    background:
                      Number(dureeHeures) === d.heures ? "rgba(0,183,255,0.25)" : s.boutonSecondaire.background,
                  }}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div style={{ marginTop: 16 }}>
          <button
            type="submit"
            style={{ ...s.boutonPrincipal, opacity: enCours ? 0.6 : 1 }}
            disabled={enCours}
          >
            {enCours ? "Génération..." : "Générer le jeton"}
          </button>
        </div>
      </form>

      <div style={s.carte}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h3 style={s.titre}>Mes jetons</h3>
            <p style={s.sousTitre}>{jetonsFiltres.length} résultat(s) sur {jetonsEnrichis.length}</p>
          </div>
          <button type="button" style={s.boutonSecondaire} onClick={charger}>
            Actualiser
          </button>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "14px 0" }}>
          <input
            style={{ ...s.champ, maxWidth: 320 }}
            placeholder="Rechercher un appareil, un client..."
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />
          {boutonsFiltre.map((b) => (
            <button
              key={b.cle}
              type="button"
              onClick={() => setFiltre(b.cle)}
              style={{
                ...s.boutonSecondaire,
                background: filtre === b.cle ? "rgba(124,58,237,0.45)" : s.boutonSecondaire.background,
                color: filtre === b.cle ? "#fff" : s.boutonSecondaire.color,
              }}
            >
              {b.label}
            </button>
          ))}
        </div>

        {chargement ? (
          <div style={{ color: "#a79fd6" }}>Chargement...</div>
        ) : jetonsFiltres.length === 0 ? (
          <div style={{ color: "#a79fd6", padding: 16, textAlign: "center" }}>
            Aucun jeton à afficher.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={s.tableau}>
              <thead>
                <tr>
                  <th style={s.th}>Appareil</th>
                  <th style={s.th}>Statut</th>
                  <th style={s.th}>Créé le</th>
                  <th style={s.th}>Expire le</th>
                  <th style={s.th}>Utilisé le</th>
                  <th style={s.th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {jetonsFiltres.map((j) => (
                  <tr key={j.id}>
                    <td style={s.td}>
                      <div style={{ fontWeight: 700, color: "#fff" }}>{j.nomAppareil}</div>
                      <div style={{ fontSize: 12, color: "#a79fd6" }}>
                        {j.identifiantAppareil}
                        {j.nomClient ? " · " + j.nomClient : ""}
                      </div>
                    </td>
                    <td style={s.td}>
                      <Pastille statut={j.statutFinal} />
                    </td>
                    <td style={s.td}>{formaterDate(j.date_creation)}</td>
                    <td style={s.td}>
                      {formaterDate(j.date_expiration)}
                      {j.statutFinal === "disponible" && (
                        <div style={{ fontSize: 11, color: "#67e8f9" }}>
                          reste {tempsRestant(j.date_expiration)}
                        </div>
                      )}
                    </td>
                    <td style={s.td}>{formaterDate(j.date_utilisation)}</td>
                    <td style={s.td}>
                      {j.statutFinal === "disponible" ? (
                        <button type="button" style={s.boutonDanger} onClick={() => revoquer(j)}>
                          Révoquer
                        </button>
                      ) : (
                        <span style={{ color: "#64748b" }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}