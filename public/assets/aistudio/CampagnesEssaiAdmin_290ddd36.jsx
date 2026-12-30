import { useCallback, useEffect, useMemo, useState } from "react";

const API = "http://localhost:3001";

async function appel(chemin, options = {}) {
  const reponse = await fetch(API + chemin, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let donnees = null;
  try {
    donnees = await reponse.json();
  } catch (e) {
    donnees = null;
  }
  if (!reponse.ok || !donnees || donnees.succes === false) {
    throw new Error((donnees && donnees.erreur) || "Erreur de communication avec le serveur.");
  }
  return donnees;
}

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

function dateLocalePourInput(date) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

const COULEURS_STATUT = {
  active: { fond: "rgba(34,211,238,0.12)", texte: "#22d3ee", libelle: "Active" },
  annulee: { fond: "rgba(248,113,113,0.12)", texte: "#f87171", libelle: "Annulée" },
  expiree: { fond: "rgba(251,191,36,0.12)", texte: "#fbbf24", libelle: "Expirée" },
  epuisee: { fond: "rgba(167,139,250,0.14)", texte: "#a78bfa", libelle: "Épuisée" },
  actif: { fond: "rgba(34,211,238,0.12)", texte: "#22d3ee", libelle: "Actif" },
  annule: { fond: "rgba(248,113,113,0.12)", texte: "#f87171", libelle: "Annulé" },
};

function Badge({ statut }) {
  const c = COULEURS_STATUT[statut] || { fond: "rgba(255,255,255,0.08)", texte: "#cbd5e1", libelle: statut || "—" };
  return (
    <span
      style={{
        background: c.fond,
        color: c.texte,
        border: "1px solid " + c.texte + "55",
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

function telechargerCSV(nomFichier, lignes) {
  const contenu = "\uFEFF" + lignes.map((l) => l.map((c) => '"' + String(c ?? "").replace(/"/g, '""') + '"').join(";")).join("\r\n");
  const blob = new Blob([contenu], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomFichier;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function CampagnesEssaiAdmin() {
  const [stats, setStats] = useState({ campagnes_actives: 0, activations_total: 0, go_offerts: 0, nb_revendeurs_actifs: 0 });
  const [campagnes, setCampagnes] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");

  const [nom, setNom] = useState("");
  const [go, setGo] = useState("1");
  const [dureeValeur, setDureeValeur] = useState("1");
  const [dureeUnite, setDureeUnite] = useState("jours");
  const [dateLimite, setDateLimite] = useState(dateLocalePourInput(new Date(Date.now() + 7 * 86400000)));
  const [plafond, setPlafond] = useState("20");
  const [envoi, setEnvoi] = useState(false);

  const [resultat, setResultat] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailChargement, setDetailChargement] = useState(false);
  const [filtre, setFiltre] = useState("toutes");
  const [copie, setCopie] = useState("");

  const charger = useCallback(async () => {
    try {
      const d = await appel("/api/campagnes-essai");
      setStats(d.statistiques || {});
      setCampagnes(d.campagnes || []);
      setErreur("");
    } catch (e) {
      setErreur(e.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const dureeHeures = useMemo(() => {
    const v = Number(dureeValeur);
    if (!Number.isFinite(v)) return 0;
    return dureeUnite === "jours" ? Math.round(v * 24) : Math.round(v);
  }, [dureeValeur, dureeUnite]);

  const exposition = useMemo(() => {
    const g = Number(String(go).replace(",", "."));
    const p = Number(plafond);
    const r = Number(stats.nb_revendeurs_actifs) || 0;
    if (!Number.isFinite(g) || !Number.isFinite(p)) return 0;
    return Math.round(r * p * g * 1000) / 1000;
  }, [go, plafond, stats.nb_revendeurs_actifs]);

  async function copier(texte, cle) {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(cle);
      setTimeout(() => setCopie(""), 1500);
    } catch (e) {
      setErreur("Copie impossible : sélectionne le code et copie-le à la main.");
    }
  }

  async function creer(evenement) {
    evenement.preventDefault();
    setErreur("");
    setMessage("");
    const goNombre = Number(String(go).replace(",", "."));
    const plafondNombre = Number(plafond);
    if (!nom.trim()) return setErreur("Donne un nom à la campagne.");
    if (!Number.isFinite(goNombre) || goNombre < 0.001 || goNombre > 1000) return setErreur("Les Go doivent être entre 0,001 et 1000.");
    if (dureeHeures < 1 || dureeHeures > 2160) return setErreur("La durée doit être entre 1 heure et 90 jours.");
    if (!Number.isInteger(plafondNombre) || plafondNombre < 1 || plafondNombre > 500) return setErreur("Le plafond par revendeur doit être entre 1 et 500.");
    const limite = new Date(dateLimite);
    if (Number.isNaN(limite.getTime()) || limite.getTime() <= Date.now()) return setErreur("La date limite doit être dans le futur.");
    if (!stats.nb_revendeurs_actifs) return setErreur("Aucun revendeur actif : impossible de créer une campagne.");

    const ok = window.confirm(
      "Lancer la campagne « " + nom.trim() + " » ?\n\n" +
        stats.nb_revendeurs_actifs + " revendeur(s) actif(s) recevront un code.\n" +
        "Jusqu'à " + plafondNombre + " essais par revendeur, " + formaterGo(goNombre) + " Go chacun.\n\n" +
        "EXPOSITION MAXIMALE : " + formaterGo(exposition) + " Go offerts."
    );
    if (!ok) return;

    setEnvoi(true);
    try {
      const d = await appel("/api/campagnes-essai", {
        method: "POST",
        body: JSON.stringify({
          nom: nom.trim(),
          go: goNombre,
          duree_heures: dureeHeures,
          date_limite: limite.toISOString(),
          plafond_par_revendeur: plafondNombre,
        }),
      });
      setResultat(d.campagne);
      setMessage("Campagne créée. Chaque revendeur a reçu son code dans son Centre d'alertes.");
      setNom("");
      await charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoi(false);
    }
  }

  async function voirDetail(id) {
    if (detailId === id) {
      setDetailId(null);
      setDetail(null);
      return;
    }
    setDetailId(id);
    setDetail(null);
    setDetailChargement(true);
    try {
      const d = await appel("/api/campagnes-essai/" + encodeURIComponent(id));
      setDetail(d);
    } catch (e) {
      setErreur(e.message);
      setDetailId(null);
    } finally {
      setDetailChargement(false);
    }
  }

  async function annuler(c) {
    const ok = window.confirm(
      "Annuler la campagne « " + c.nom + " » ?\n\nLes codes ne fonctionneront plus. Les essais déjà activés sont conservés."
    );
    if (!ok) return;
    setErreur("");
    setMessage("");
    try {
      await appel("/api/campagnes-essai/" + encodeURIComponent(c.id || c.campagne_id) + "/annuler", { method: "POST", body: "{}" });
      setMessage("Campagne annulée.");
      if (detailId === (c.id || c.campagne_id)) {
        setDetailId(null);
        setDetail(null);
      }
      await charger();
    } catch (e) {
      setErreur(e.message);
    }
  }

  function exporterResultat() {
    if (!resultat) return;
    const lignes = [["Campagne", "Revendeur", "Code", "Go", "Durée", "Date limite"]];
    (resultat.codes || []).forEach((c) =>
      lignes.push([resultat.nom, c.revendeur_identifiant, c.code, resultat.quantite_go, formaterDuree(resultat.duree_heures), formaterDate(resultat.date_limite)])
    );
    telechargerCSV("campagne-essai-" + Date.now() + ".csv", lignes);
  }

  const campagnesFiltrees = campagnes.filter((c) => filtre === "toutes" || c.statut === filtre);

  const idCampagne = (c) => c.id || c.campagne_id;

  return (
    <div style={s.page}>
      <div style={s.entete}>
        <div>
          <h2 style={s.titre}>Campagnes d'essai</h2>
          <p style={s.sousTitre}>
            Une campagne offre un essai gratuit à toute personne qui installe l'application. Chaque revendeur reçoit son propre code
            dans son Centre d'alertes ; la personne qui l'utilise devient son client. Le stock des revendeurs n'est jamais débité.
          </p>
        </div>
        <button style={s.boutonSecondaire} onClick={charger}>Actualiser</button>
      </div>

      {erreur && <div style={s.erreur}>{erreur}</div>}
      {message && <div style={s.succes}>{message}</div>}

      <div style={s.grilleStats}>
        <div style={s.carte}><div style={s.statLibelle}>Campagnes actives</div><div style={s.statValeur}>{stats.campagnes_actives ?? 0}</div></div>
        <div style={s.carte}><div style={s.statLibelle}>Essais activés</div><div style={s.statValeur}>{stats.activations_total ?? 0}</div></div>
        <div style={s.carte}><div style={s.statLibelle}>Go offerts</div><div style={s.statValeur}>{formaterGo(stats.go_offerts)}</div></div>
        <div style={s.carte}><div style={s.statLibelle}>Revendeurs actifs</div><div style={s.statValeur}>{stats.nb_revendeurs_actifs ?? 0}</div></div>
      </div>

      <form style={s.carteGrande} onSubmit={creer}>
        <h3 style={s.titreSection}>Créer une campagne</h3>
        <div style={s.grilleFormulaire}>
          <label style={s.champ}>
            <span style={s.etiquette}>Nom de la campagne</span>
            <input style={s.input} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. Lancement Douala" maxLength={80} />
          </label>
          <label style={s.champ}>
            <span style={s.etiquette}>Go offerts par essai</span>
            <input style={s.input} value={go} onChange={(e) => setGo(e.target.value)} inputMode="decimal" />
          </label>
          <label style={s.champ}>
            <span style={s.etiquette}>Durée de l'essai</span>
            <div style={{ display: "flex", gap: 8 }}>
              <input style={{ ...s.input, flex: 1 }} value={dureeValeur} onChange={(e) => setDureeValeur(e.target.value)} inputMode="numeric" />
              <select style={{ ...s.input, width: 110 }} value={dureeUnite} onChange={(e) => setDureeUnite(e.target.value)}>
                <option value="jours">jours</option>
                <option value="heures">heures</option>
              </select>
            </div>
          </label>
          <label style={s.champ}>
            <span style={s.etiquette}>Date limite d'utilisation des codes</span>
            <input style={s.input} type="datetime-local" value={dateLimite} onChange={(e) => setDateLimite(e.target.value)} />
          </label>
          <label style={s.champ}>
            <span style={s.etiquette}>Plafond d'essais par revendeur (1–500)</span>
            <input style={s.input} value={plafond} onChange={(e) => setPlafond(e.target.value)} inputMode="numeric" />
          </label>
        </div>

        <div style={{ ...s.exposition, borderColor: exposition > 500 ? "#fbbf24" : "rgba(124,58,237,0.5)" }}>
          <div style={s.statLibelle}>Exposition maximale avant validation</div>
          <div style={{ ...s.statValeur, color: exposition > 500 ? "#fbbf24" : "#22d3ee" }}>{formaterGo(exposition)} Go</div>
          <div style={s.aide}>
            {stats.nb_revendeurs_actifs ?? 0} revendeur(s) actif(s) × {plafond || 0} essais × {go || 0} Go. Les essais seront de la vraie bande passante
            dès que les serveurs VPN seront en service.
          </div>
        </div>

        <button type="submit" style={{ ...s.boutonPrincipal, opacity: envoi ? 0.6 : 1 }} disabled={envoi}>
          {envoi ? "Création…" : "Lancer la campagne"}
        </button>
      </form>

      {resultat && (
        <div style={s.carteGrande}>
          <div style={s.enteteLigne}>
            <h3 style={s.titreSection}>Codes de « {resultat.nom} »</h3>
            <div style={{ display: "flex", gap: 8 }}>
              <button style={s.boutonSecondaire} onClick={exporterResultat}>Exporter CSV</button>
              <button style={s.boutonSecondaire} onClick={() => setResultat(null)}>Fermer</button>
            </div>
          </div>
          <p style={s.aide}>
            {formaterGo(resultat.quantite_go)} Go · {formaterDuree(resultat.duree_heures)} · jusqu'au {formaterDate(resultat.date_limite)} · plafond{" "}
            {resultat.plafond_par_revendeur} par revendeur · exposition max {formaterGo(resultat.exposition_max_go)} Go
          </p>
          <div style={s.tableauConteneur}>
            <table style={s.tableau}>
              <thead>
                <tr><th style={s.th}>Revendeur</th><th style={s.th}>Code</th><th style={s.th}></th></tr>
              </thead>
              <tbody>
                {(resultat.codes || []).map((c) => (
                  <tr key={c.revendeur_id}>
                    <td style={s.td}>{c.revendeur_identifiant}</td>
                    <td style={{ ...s.td, fontFamily: "Consolas, monospace", color: "#22d3ee" }}>{c.code}</td>
                    <td style={s.td}>
                      <button style={s.boutonPetit} onClick={() => copier(c.code, c.revendeur_id)}>
                        {copie === c.revendeur_id ? "Copié ✓" : "Copier"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div style={s.carteGrande}>
        <div style={s.enteteLigne}>
          <h3 style={s.titreSection}>Campagnes</h3>
          <select style={{ ...s.input, width: 170 }} value={filtre} onChange={(e) => setFiltre(e.target.value)}>
            <option value="toutes">Toutes</option>
            <option value="active">Actives</option>
            <option value="epuisee">Épuisées</option>
            <option value="expiree">Expirées</option>
            <option value="annulee">Annulées</option>
          </select>
        </div>

        {chargement ? (
          <p style={s.aide}>Chargement…</p>
        ) : campagnesFiltrees.length === 0 ? (
          <p style={s.aide}>Aucune campagne pour le moment.</p>
        ) : (
          <div style={s.tableauConteneur}>
            <table style={s.tableau}>
              <thead>
                <tr>
                  <th style={s.th}>Campagne</th>
                  <th style={s.th}>Offre</th>
                  <th style={s.th}>Date limite</th>
                  <th style={s.th}>Revendeurs</th>
                  <th style={s.th}>Essais</th>
                  <th style={s.th}>Go offerts</th>
                  <th style={s.th}>Exposition max</th>
                  <th style={s.th}>Statut</th>
                  <th style={s.th}></th>
                </tr>
              </thead>
              <tbody>
                {campagnesFiltrees.map((c) => {
                  const id = idCampagne(c);
                  return (
                    <FragmentLigne key={id}>
                      <tr>
                        <td style={{ ...s.td, fontWeight: 700 }}>{c.nom}</td>
                        <td style={s.td}>{formaterGo(c.quantite_go)} Go · {formaterDuree(c.duree_heures)}</td>
                        <td style={s.td}>{formaterDate(c.date_limite)}</td>
                        <td style={s.td}>{c.nb_revendeurs ?? 0}</td>
                        <td style={s.td}>{c.activations ?? 0} / {c.plafond_total ?? 0}</td>
                        <td style={s.td}>{formaterGo(c.go_offerts)}</td>
                        <td style={s.td}>{formaterGo(c.exposition_max_go)} Go</td>
                        <td style={s.td}><Badge statut={c.statut} /></td>
                        <td style={{ ...s.td, whiteSpace: "nowrap" }}>
                          <button style={s.boutonPetit} onClick={() => voirDetail(id)}>{detailId === id ? "Masquer" : "Détail"}</button>{" "}
                          {c.statut === "active" && (
                            <button style={{ ...s.boutonPetit, color: "#f87171", borderColor: "#f8717166" }} onClick={() => annuler(c)}>Annuler</button>
                          )}
                        </td>
                      </tr>
                      {detailId === id && (
                        <tr>
                          <td style={s.tdDetail} colSpan={9}>
                            {detailChargement || !detail ? (
                              <span style={s.aide}>Chargement du détail…</span>
                            ) : (
                              <DetailCampagne detail={detail} copier={copier} copie={copie} />
                            )}
                          </td>
                        </tr>
                      )}
                    </FragmentLigne>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function FragmentLigne({ children }) {
  return <>{children}</>;
}

function DetailCampagne({ detail, copier, copie }) {
  const codes = detail.codes || [];
  const activations = detail.activations || [];
  return (
    <div>
      <div style={s.titreSection}>Codes par revendeur</div>
      <table style={s.tableau}>
        <thead>
          <tr><th style={s.th}>Revendeur</th><th style={s.th}>Code</th><th style={s.th}>Activations</th><th style={s.th}>Statut</th><th style={s.th}></th></tr>
        </thead>
        <tbody>
          {codes.map((c, i) => (
            <tr key={c.id || c.code || i}>
              <td style={s.td}>{c.revendeur_identifiant || c.revendeur_id}</td>
              <td style={{ ...s.td, fontFamily: "Consolas, monospace", color: "#22d3ee" }}>{c.code}</td>
              <td style={s.td}>{c.activations ?? 0} / {c.plafond ?? "—"}</td>
              <td style={s.td}><Badge statut={c.statut} /></td>
              <td style={s.td}>
                <button style={s.boutonPetit} onClick={() => copier(c.code, "d" + (c.id || i))}>
                  {copie === "d" + (c.id || i) ? "Copié ✓" : "Copier"}
                </button>
              </td>
            </tr>
          ))}
          {codes.length === 0 && <tr><td style={s.td} colSpan={5}>Aucun code.</td></tr>}
        </tbody>
      </table>

      <div style={{ ...s.titreSection, marginTop: 16 }}>Essais activés ({activations.length})</div>
      {activations.length === 0 ? (
        <p style={s.aide}>Aucun essai activé pour le moment.</p>
      ) : (
        <table style={s.tableau}>
          <thead>
            <tr><th style={s.th}>Date</th><th style={s.th}>Appareil</th><th style={s.th}>Revendeur</th><th style={s.th}>Offre</th></tr>
          </thead>
          <tbody>
            {activations.map((a, i) => (
              <tr key={a.id || i}>
                <td style={s.td}>{formaterDate(a.date_activation)}</td>
                <td style={s.td}>{a.appareil_nom || "—"}</td>
                <td style={s.td}>{a.revendeur_identifiant || a.revendeur_id || "—"}</td>
                <td style={s.td}>{formaterGo(a.quantite_go)} Go · {formaterDuree(a.duree_heures)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const s = {
  page: { display: "flex", flexDirection: "column", gap: 18, color: "#e5e7eb" },
  entete: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" },
  titre: { margin: 0, fontSize: 26, fontWeight: 800, background: "linear-gradient(90deg, #7c3aed, #00b7ff)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" },
  sousTitre: { margin: "6px 0 0", color: "#94a3b8", maxWidth: 760, lineHeight: 1.5, fontSize: 14 },
  grilleStats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 14 },
  carte: { background: "rgba(15,12,35,0.85)", border: "1px solid rgba(124,58,237,0.35)", borderRadius: 14, padding: 16 },
  carteGrande: { background: "rgba(15,12,35,0.85)", border: "1px solid rgba(124,58,237,0.35)", borderRadius: 14, padding: 20, display: "flex", flexDirection: "column", gap: 14 },
  statLibelle: { color: "#94a3b8", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.6 },
  statValeur: { fontSize: 28, fontWeight: 800, color: "#22d3ee", marginTop: 4 },
  titreSection: { margin: 0, fontSize: 16, fontWeight: 700, color: "#e5e7eb" },
  grilleFormulaire: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 },
  champ: { display: "flex", flexDirection: "column", gap: 6 },
  etiquette: { fontSize: 12, color: "#a78bfa", fontWeight: 600 },
  input: { background: "rgba(2,6,23,0.8)", border: "1px solid rgba(124,58,237,0.45)", borderRadius: 10, padding: "10px 12px", color: "#e5e7eb", fontSize: 14, outline: "none", boxSizing: "border-box", width: "100%" },
  exposition: { border: "1px solid rgba(124,58,237,0.5)", borderRadius: 12, padding: 14, background: "rgba(124,58,237,0.08)" },
  aide: { color: "#94a3b8", fontSize: 13, lineHeight: 1.5, margin: 0 },
  boutonPrincipal: { background: "linear-gradient(90deg, #7c3aed, #00b7ff)", color: "#fff", border: "none", borderRadius: 10, padding: "12px 20px", fontWeight: 700, fontSize: 15, cursor: "pointer", alignSelf: "flex-start" },
  boutonSecondaire: { background: "transparent", color: "#cbd5e1", border: "1px solid rgba(124,58,237,0.5)", borderRadius: 10, padding: "9px 14px", fontWeight: 600, cursor: "pointer" },
  boutonPetit: { background: "transparent", color: "#22d3ee", border: "1px solid rgba(34,211,238,0.4)", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer" },
  erreur: { background: "rgba(248,113,113,0.12)", border: "1px solid #f87171", color: "#fecaca", borderRadius: 10, padding: "10px 14px", fontSize: 14 },
  succes: { background: "rgba(34,211,238,0.1)", border: "1px solid #22d3ee", color: "#a5f3fc", borderRadius: 10, padding: "10px 14px", fontSize: 14 },
  enteteLigne: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" },
  tableauConteneur: { overflowX: "auto" },
  tableau: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { textAlign: "left", padding: "8px 10px", color: "#a78bfa", fontWeight: 600, borderBottom: "1px solid rgba(124,58,237,0.35)", whiteSpace: "nowrap" },
  td: { padding: "9px 10px", borderBottom: "1px solid rgba(255,255,255,0.06)", verticalAlign: "middle" },
  tdDetail: { padding: 14, background: "rgba(124,58,237,0.06)", borderBottom: "1px solid rgba(124,58,237,0.25)" },
};