import { useCallback, useEffect, useMemo, useState } from "react";

const API = "http://localhost:3001/api/revendeur";

const violet = "#a78bfa";
const cyan = "#22d3ee";
const ambre = "#fbbf24";
const rouge = "#f87171";
const degrade = "linear-gradient(90deg, #7c3aed, #00b7ff)";

const carte = {
  background: "rgba(15,12,35,0.85)",
  border: "1px solid rgba(124,58,237,0.4)",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 0 24px rgba(124,58,237,0.15)"
};

const champ = {
  width: "100%",
  boxSizing: "border-box",
  padding: "12px 14px",
  borderRadius: 10,
  border: "1px solid rgba(124,58,237,0.5)",
  background: "rgba(5,4,18,0.9)",
  color: "#f5f3ff",
  fontSize: 14,
  outline: "none"
};

const etiquette = {
  display: "block",
  fontSize: 11,
  letterSpacing: 1.5,
  color: violet,
  fontWeight: 700,
  marginBottom: 6
};

function affGo(valeur) {
  const n = Number(valeur);
  if (!Number.isFinite(n)) return "0 Go";
  const arrondi = Math.round(n * 1000) / 1000;
  return `${arrondi.toLocaleString("fr-FR", { maximumFractionDigits: 3 })} Go`;
}

function affDate(valeur) {
  if (!valeur) return "—";
  const d = new Date(valeur);
  if (Number.isNaN(d.getTime())) return String(valeur);
  return d.toLocaleString("fr-FR");
}

function estActif(client) {
  return String(client?.statut || "").toLowerCase() === "actif";
}

function extraireStock(moi) {
  const sources = [moi, moi?.profil, moi?.revendeur, moi?.utilisateur, moi?.stock];
  for (const s of sources) {
    if (s && typeof s === "object" && s.stock_go !== undefined && s.stock_go !== null) {
      return Number(s.stock_go) || 0;
    }
  }
  if (typeof moi?.stock === "number") return moi.stock;
  return 0;
}

function extraireListe(donnees, cles) {
  if (Array.isArray(donnees)) return donnees;
  for (const cle of cles) {
    if (Array.isArray(donnees?.[cle])) return donnees[cle];
  }
  return [];
}

async function api(chemin, options = {}) {
  const reponse = await fetch(`${API}${chemin}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options
  });
  let donnees = {};
  try {
    donnees = await reponse.json();
  } catch {
    donnees = {};
  }
  if (!reponse.ok || donnees.succes === false) {
    throw new Error(donnees.erreur || donnees.message || "Une erreur est survenue.");
  }
  return donnees;
}

export default function DistributionRevendeur() {
  const [moi, setMoi] = useState(null);
  const [clients, setClients] = useState([]);
  const [historique, setHistorique] = useState([]);
  const [services, setServices] = useState([]);

  const [chargement, setChargement] = useState(true);
  const [operation, setOperation] = useState(false);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");

  const [clientId, setClientId] = useState("");
  const [quantite, setQuantite] = useState("");
  const [duree, setDuree] = useState("30");
  const [recherche, setRecherche] = useState("");

  const [servicesClient, setServicesClient] = useState([]);
  const [choix, setChoix] = useState([]);
  const [chargementServices, setChargementServices] = useState(false);

  const charger = useCallback(async () => {
    setErreur("");
    try {
      const [m, c, h] = await Promise.all([
        api("/moi"),
        api("/clients"),
        api("/distribution/historique")
      ]);
      setMoi(m);
      setClients(extraireListe(c, ["clients"]));
      setHistorique(extraireListe(h, ["historique", "distributions"]));
      try {
        const s = await api("/services");
        setServices(extraireListe(s, ["services"]));
      } catch {
        setServices([]);
      }
    } catch (e) {
      setErreur(e.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const idsParDefaut = useMemo(
    () =>
      services
        .filter((s) => s.statut === "actif" && Number(s.par_defaut) === 1)
        .map((s) => s.id),
    [services]
  );

  useEffect(() => {
    let annule = false;
    if (!clientId) {
      setServicesClient([]);
      setChoix(idsParDefaut);
      return () => {
        annule = true;
      };
    }
    setChargementServices(true);
    api(`/distribution/clients/${encodeURIComponent(clientId)}/services`)
      .then((d) => {
        if (annule) return;
        const liste = extraireListe(d, ["services"]);
        setServicesClient(liste);
        setChoix(liste.length > 0 ? liste.map((s) => s.id) : idsParDefaut);
      })
      .catch(() => {
        if (annule) return;
        setServicesClient([]);
        setChoix(idsParDefaut);
      })
      .finally(() => {
        if (!annule) setChargementServices(false);
      });
    return () => {
      annule = true;
    };
  }, [clientId, idsParDefaut]);

  const stock = extraireStock(moi);

  const clientsActifs = useMemo(() => clients.filter(estActif), [clients]);

  const clientsFiltres = useMemo(() => {
    const t = recherche.trim().toLowerCase();
    if (!t) return clientsActifs;
    return clientsActifs.filter(
      (c) =>
        String(c.nom || "").toLowerCase().includes(t) ||
        String(c.telephone || "").toLowerCase().includes(t)
    );
  }, [clientsActifs, recherche]);

  const clientChoisi = clients.find((c) => c.id === clientId) || null;
  const dejaChez = servicesClient.map((s) => s.id);

  const servicesAffiches = useMemo(() => {
    const ids = new Set(services.map((s) => s.id));
    const supplementaires = servicesClient
      .filter((s) => !ids.has(s.id))
      .map((s) => ({ ...s, statut: s.statut || "desactive" }));
    return [...services, ...supplementaires];
  }, [services, servicesClient]);

  function basculerService(id) {
    setChoix((actuel) =>
      actuel.includes(id) ? actuel.filter((x) => x !== id) : [...actuel, id]
    );
  }

  async function valider(e) {
    e.preventDefault();
    setErreur("");
    setMessage("");

    if (!clientId) {
      setErreur("Choisis un client.");
      return;
    }
    const go = Number(String(quantite).replace(",", "."));
    if (!Number.isFinite(go) || go <= 0) {
      setErreur("Entre une quantité de Go supérieure à 0.");
      return;
    }
    if (go > stock) {
      setErreur(`Stock insuffisant : il te reste ${affGo(stock)}.`);
      return;
    }
    const jours = Number(duree);
    if (!Number.isInteger(jours) || jours < 1) {
      setErreur("La durée doit être un nombre entier de jours (1 minimum).");
      return;
    }
    if (choix.length === 0) {
      setErreur("Choisis au moins un service.");
      return;
    }

    const nomsChoisis = servicesAffiches
      .filter((s) => choix.includes(s.id))
      .map((s) => s.nom)
      .join(", ");

    const ok = window.confirm(
      `Attribuer ${affGo(go)} pour ${jours} jour(s) à ${clientChoisi?.nom || "ce client"} ?\n` +
        `Services : ${nomsChoisis || "—"}\n` +
        `Ton stock passera de ${affGo(stock)} à ${affGo(stock - go)}.`
    );
    if (!ok) return;

    setOperation(true);
    try {
      const resultat = await api("/distribution", {
        method: "POST",
        body: JSON.stringify({
          client_id: clientId,
          quantite_go: go,
          duree_jours: jours,
          service_ids: choix
        })
      });
      const cites = Array.isArray(resultat.services) && resultat.services.length > 0
        ? resultat.services.map((s) => s.nom).join(", ")
        : nomsChoisis;
      setMessage(
        `${affGo(go)} attribué(s) à ${clientChoisi?.nom || "ce client"} pour ${jours} jour(s). Services : ${cites}.`
      );
      setQuantite("");
      await charger();
    } catch (e2) {
      setErreur(e2.message);
    } finally {
      setOperation(false);
    }
  }

  if (chargement) {
    return <div style={{ color: violet, padding: 20 }}>Chargement…</div>;
  }

  return (
    <div style={{ color: "#f5f3ff" }}>
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 11, letterSpacing: 3, color: cyan, fontWeight: 700 }}>
          KJVPN · DISTRIBUTION
        </div>
        <h2
          style={{
            margin: "6px 0 4px",
            fontSize: 28,
            background: degrade,
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent"
          }}
        >
          Distribuer des Go
        </h2>
        <div style={{ color: "#a1a1c5", fontSize: 14 }}>
          Choisis un client, la quantité de Go, la durée et les services VPN. Le stock baisse
          une seule fois, quel que soit le nombre de services.
        </div>
      </div>

      {erreur && (
        <div
          style={{
            ...carte,
            borderColor: "rgba(248,113,113,0.6)",
            color: rouge,
            marginBottom: 16,
            padding: 14
          }}
        >
          {erreur}
        </div>
      )}
      {message && (
        <div
          style={{
            ...carte,
            borderColor: "rgba(34,211,238,0.6)",
            color: cyan,
            marginBottom: 16,
            padding: 14
          }}
        >
          {message}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 14,
          marginBottom: 20
        }}
      >
        <div style={carte}>
          <div style={etiquette}>MON STOCK</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: cyan }}>{affGo(stock)}</div>
        </div>
        <div style={carte}>
          <div style={etiquette}>CLIENTS ACTIFS</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: violet }}>{clientsActifs.length}</div>
        </div>
        <div style={carte}>
          <div style={etiquette}>DISTRIBUTIONS</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: ambre }}>{historique.length}</div>
        </div>
      </div>

      <form onSubmit={valider} style={{ ...carte, marginBottom: 20 }}>
        <div style={{ display: "grid", gap: 16 }}>
          <div>
            <label style={etiquette}>RECHERCHER UN CLIENT</label>
            <input
              style={champ}
              placeholder="Nom ou téléphone"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
            />
          </div>

          <div>
            <label style={etiquette}>CLIENT</label>
            <select style={champ} value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">— Choisir un client —</option>
              {clientsFiltres.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                  {c.telephone ? ` · ${c.telephone}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16 }}>
            <div>
              <label style={etiquette}>QUANTITÉ (GO)</label>
              <input
                style={champ}
                inputMode="decimal"
                placeholder="Ex. 10"
                value={quantite}
                onChange={(e) => setQuantite(e.target.value)}
              />
            </div>
            <div>
              <label style={etiquette}>DURÉE (JOURS)</label>
              <input
                style={champ}
                inputMode="numeric"
                placeholder="Ex. 30"
                value={duree}
                onChange={(e) => setDuree(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label style={etiquette}>SERVICES VPN DU CLIENT</label>
            {chargementServices && (
              <div style={{ color: "#a1a1c5", fontSize: 13, marginBottom: 8 }}>
                Chargement des services du client…
              </div>
            )}
            {servicesAffiches.length === 0 ? (
              <div style={{ color: "#a1a1c5", fontSize: 13 }}>
                Aucun service disponible. Demande au Super Admin de t'en autoriser un.
              </div>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {servicesAffiches.map((s) => {
                  const dejaRattache = dejaChez.includes(s.id);
                  const bloque = s.statut !== "actif" && !dejaRattache;
                  const coche = choix.includes(s.id);
                  let note = "";
                  let couleurNote = "#a1a1c5";
                  if (dejaRattache) {
                    note = "Déjà chez ce client";
                    couleurNote = cyan;
                  }
                  if (s.statut === "maintenance") {
                    note = bloque
                      ? "En maintenance : indisponible pour ce client"
                      : "En maintenance · Déjà chez ce client";
                    couleurNote = ambre;
                  } else if (s.statut === "desactive") {
                    note = dejaRattache ? "Désactivé · Déjà chez ce client" : "Désactivé";
                    couleurNote = rouge;
                  }
                  return (
                    <label
                      key={s.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "12px 14px",
                        borderRadius: 12,
                        border: `1px solid ${coche ? "rgba(34,211,238,0.7)" : "rgba(124,58,237,0.35)"}`,
                        background: coche ? "rgba(34,211,238,0.08)" : "rgba(5,4,18,0.6)",
                        opacity: bloque ? 0.45 : 1,
                        cursor: bloque ? "not-allowed" : "pointer"
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={coche}
                        disabled={bloque}
                        onChange={() => basculerService(s.id)}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700 }}>
                          {s.nom}
                          {Number(s.par_defaut) === 1 && (
                            <span style={{ marginLeft: 8, fontSize: 11, color: violet }}>
                              · par défaut
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: "#a1a1c5" }}>
                          {[s.protocole, s.reseau_vise].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      {note && <div style={{ fontSize: 12, color: couleurNote }}>{note}</div>}
                    </label>
                  );
                })}
              </div>
            )}
            <div style={{ color: "#a1a1c5", fontSize: 12, marginTop: 8 }}>
              Les Go sont partagés entre les services cochés. Décocher un service le retire du client.
            </div>
          </div>

          <button
            type="submit"
            disabled={operation}
            style={{
              padding: "14px 20px",
              borderRadius: 12,
              border: "none",
              background: degrade,
              color: "#fff",
              fontWeight: 800,
              fontSize: 15,
              cursor: operation ? "wait" : "pointer",
              opacity: operation ? 0.7 : 1
            }}
          >
            {operation ? "Attribution en cours…" : "Attribuer les Go"}
          </button>
        </div>
      </form>

      <div style={carte}>
        <div style={{ ...etiquette, marginBottom: 12 }}>HISTORIQUE DES DISTRIBUTIONS</div>
        {historique.length === 0 ? (
          <div style={{ color: "#a1a1c5", fontSize: 14 }}>Aucune distribution pour le moment.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: violet }}>
                  <th style={{ padding: 8 }}>Date</th>
                  <th style={{ padding: 8 }}>Client</th>
                  <th style={{ padding: 8 }}>Type</th>
                  <th style={{ padding: 8 }}>Go</th>
                  <th style={{ padding: 8 }}>Durée</th>
                  <th style={{ padding: 8 }}>Stock</th>
                </tr>
              </thead>
              <tbody>
                {historique.map((h, i) => (
                  <tr key={h.id || i} style={{ borderTop: "1px solid rgba(124,58,237,0.2)" }}>
                    <td style={{ padding: 8 }}>{affDate(h.date_creation)}</td>
                    <td style={{ padding: 8 }}>
                      {h.client_nom ?? h.nom_client ?? h.client ?? "—"}
                    </td>
                    <td style={{ padding: 8, color: h.type === "recharge" ? ambre : cyan }}>
                      {h.type === "recharge" ? "Recharge" : "Attribution"}
                    </td>
                    <td style={{ padding: 8 }}>{affGo(h.quantite_go)}</td>
                    <td style={{ padding: 8 }}>{h.duree_jours} j</td>
                    <td style={{ padding: 8 }}>
                      {affGo(h.stock_avant)} → {affGo(h.stock_apres)}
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