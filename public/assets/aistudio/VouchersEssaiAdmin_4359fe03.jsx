import { useCallback, useEffect, useMemo, useState } from "react";

const API = "http://localhost:3001/api/vouchers-essai";

const STATUTS = {
  disponible: { label: "Disponible", couleur: "#22d3ee" },
  utilise: { label: "Utilisé", couleur: "#a78bfa" },
  expire: { label: "Expiré", couleur: "#fbbf24" },
  annule: { label: "Annulé", couleur: "#f87171" },
};

const DUREES = [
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

function formaterDate(valeur) {
  if (!valeur) return "—";
  const d = new Date(valeur);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

function dateEnChampDate(date) {
  const a = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const j = String(date.getDate()).padStart(2, "0");
  return a + "-" + m + "-" + j;
}

function dureeAffichee(heures) {
  const h = Number(heures);
  if (h >= 24 && h % 24 === 0) return h / 24 + " j";
  return h + " h";
}

function celluleCsv(valeur) {
  let texte = valeur === null || valeur === undefined ? "" : String(valeur);
  if (/^[=+\-@]/.test(texte)) texte = "'" + texte;
  return '"' + texte.replace(/"/g, '""') + '"';
}

function telechargerCsv(nomFichier, entetes, lignes) {
  const contenu = [entetes, ...lignes].map((ligne) => ligne.map(celluleCsv).join(";")).join("\r\n");
  const blob = new Blob(["\uFEFF" + contenu], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nomFichier;
  document.body.appendChild(lien);
  lien.click();
  document.body.removeChild(lien);
  URL.revokeObjectURL(url);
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

function Carte({ titre, valeur, couleur }) {
  return (
    <div style={{ ...s.carte, padding: 14, borderColor: couleur + "66" }}>
      <div style={{ fontSize: 12, color: "#a79fd6" }}>{titre}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: couleur }}>{valeur}</div>
    </div>
  );
}

export default function VouchersEssaiAdmin() {
  const [vouchers, setVouchers] = useState([]);
  const [stats, setStats] = useState(null);
  const [revendeurs, setRevendeurs] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");

  const dateDefaut = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return dateEnChampDate(d);
  }, []);
  const dateMax = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 365);
    return dateEnChampDate(d);
  }, []);
  const dateMin = useMemo(() => dateEnChampDate(new Date()), []);

  const [revendeurId, setRevendeurId] = useState("");
  const [quantite, setQuantite] = useState("10");
  const [go, setGo] = useState("1");
  const [dureeHeures, setDureeHeures] = useState("72");
  const [dateLimite, setDateLimite] = useState(dateDefaut);
  const [nomLot, setNomLot] = useState("");
  const [enCours, setEnCours] = useState(false);

  const [lotCree, setLotCree] = useState(null);

  const [recherche, setRecherche] = useState("");
  const [filtreStatut, setFiltreStatut] = useState("tous");
  const [filtreRevendeur, setFiltreRevendeur] = useState("tous");

  const charger = useCallback(async () => {
    setErreur("");
    try {
      const [liste, listeRevendeurs] = await Promise.all([appeler("/"), appeler("/revendeurs")]);
      setVouchers(Array.isArray(liste.vouchers) ? liste.vouchers : []);
      setStats(liste.statistiques || null);
      setRevendeurs(Array.isArray(listeRevendeurs.revendeurs) ? listeRevendeurs.revendeurs : []);
    } catch (e) {
      setErreur(e.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const revendeursActifs = useMemo(
    () => revendeurs.filter((r) => String(r.statut).toLowerCase() === "actif"),
    [revendeurs]
  );

  const vouchersFiltres = useMemo(() => {
    const mot = recherche.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (filtreStatut !== "tous" && v.statut !== filtreStatut) return false;
      if (filtreRevendeur !== "tous" && v.revendeur_id !== filtreRevendeur) return false;
      if (!mot) return true;
      return [v.code, v.lot_nom, v.revendeur_identifiant, v.client_nom].join(" ").toLowerCase().includes(mot);
    });
  }, [vouchers, recherche, filtreStatut, filtreRevendeur]);

  async function copier(texte, confirmation) {
    try {
      await navigator.clipboard.writeText(texte);
      setMessage(confirmation);
      setErreur("");
    } catch {
      setErreur("Copie impossible : sélectionne le texte et copie-le à la main.");
    }
  }

  async function generer(evenement) {
    evenement.preventDefault();
    if (enCours) return;
    setMessage("");
    setErreur("");

    if (!revendeurId) {
      setErreur("Choisis le revendeur destinataire.");
      return;
    }
    const nombre = Number(quantite);
    if (!Number.isInteger(nombre) || nombre < 1 || nombre > 200) {
      setErreur("La quantité doit être un entier entre 1 et 200.");
      return;
    }
    const nbGo = Number(String(go).replace(",", "."));
    if (!Number.isFinite(nbGo) || nbGo <= 0 || nbGo > 1000) {
      setErreur("Le nombre de Go doit être compris entre 0,001 et 1000.");
      return;
    }
    const heures = Number(dureeHeures);
    if (!Number.isInteger(heures) || heures < 1 || heures > 2160) {
      setErreur("La durée doit être un entier d'heures entre 1 et 2160.");
      return;
    }
    if (!dateLimite) {
      setErreur("Choisis la date limite du code.");
      return;
    }
    const limite = new Date(dateLimite + "T23:59:59");
    if (Number.isNaN(limite.getTime())) {
      setErreur("Date limite invalide.");
      return;
    }

    setEnCours(true);
    try {
      const donnees = await appeler("/lots", {
        method: "POST",
        body: JSON.stringify({
          revendeur_id: revendeurId,
          quantite: nombre,
          go: nbGo,
          duree_heures: heures,
          date_limite: limite.toISOString(),
          nom_lot: nomLot.trim(),
        }),
      });
      setLotCree(donnees.lot);
      setMessage(donnees.lot.vouchers.length + " voucher(s) créé(s).");
      await charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnCours(false);
    }
  }

  async function annuler(v) {
    const sur = window.confirm("Annuler le voucher " + v.code + " ? Il ne pourra plus être utilisé.");
    if (!sur) return;
    setMessage("");
    setErreur("");
    try {
      await appeler("/" + encodeURIComponent(v.id) + "/annuler", { method: "POST" });
      setMessage("Voucher annulé.");
      await charger();
    } catch (e) {
      setErreur(e.message);
    }
  }

  function exporterLot() {
    if (!lotCree) return;
    telechargerCsv(
      "vouchers-" + (lotCree.revendeur_identifiant || "lot") + "-" + dateEnChampDate(new Date()) + ".csv",
      ["Code", "Go", "Durée (h)", "Date limite", "Revendeur", "Lot"],
      lotCree.vouchers.map((v) => [
        v.code,
        lotCree.quantite_go,
        lotCree.duree_heures,
        formaterDate(lotCree.date_limite),
        lotCree.revendeur_identifiant,
        lotCree.lot_nom,
      ])
    );
  }

  function exporterListe() {
    telechargerCsv(
      "vouchers-essai-" + dateEnChampDate(new Date()) + ".csv",
      ["Code", "Statut", "Go", "Durée (h)", "Date limite", "Revendeur", "Lot", "Client", "Date d'utilisation"],
      vouchersFiltres.map((v) => [
        v.code,
        STATUTS[v.statut] ? STATUTS[v.statut].label : v.statut,
        v.quantite_go,
        v.duree_heures,
        formaterDate(v.date_limite),
        v.revendeur_identifiant,
        v.lot_nom,
        v.client_nom,
        formaterDate(v.date_utilisation),
      ])
    );
  }

  const boutonsFiltre = [
    { cle: "tous", label: "Tous" },
    { cle: "disponible", label: "Disponibles" },
    { cle: "utilise", label: "Utilisés" },
    { cle: "expire", label: "Expirés" },
    { cle: "annule", label: "Annulés" },
  ];

  return (
    <div style={s.page}>
      <div>
        <h2 style={{ margin: 0, color: "#fff" }}>Vouchers d'essai</h2>
        <p style={s.sousTitre}>
          Codes offerts par toi, distribués par les revendeurs. Le stock des revendeurs n'est jamais débité.
        </p>
      </div>

      {stats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
          <Carte titre="Disponibles" valeur={stats.disponibles} couleur="#22d3ee" />
          <Carte titre="Utilisés" valeur={stats.utilises} couleur="#a78bfa" />
          <Carte titre="Expirés" valeur={stats.expires} couleur="#fbbf24" />
          <Carte titre="Annulés" valeur={stats.annules} couleur="#f87171" />
          <Carte titre="Go offerts (utilisés)" valeur={stats.go_offerts_utilises + " Go"} couleur="#00b7ff" />
          <Carte titre="Go réservés (disponibles)" valeur={stats.go_reserves_disponibles + " Go"} couleur="#8b5cf6" />
        </div>
      )}

      {erreur && <div style={{ ...s.carte, borderColor: "rgba(248,113,113,0.6)", color: "#fca5a5" }}>{erreur}</div>}
      {message && <div style={{ ...s.carte, borderColor: "rgba(34,211,238,0.6)", color: "#67e8f9" }}>{message}</div>}

      {lotCree && (
        <div style={{ ...s.carte, borderColor: "#00b7ff", boxShadow: "0 0 30px rgba(0,183,255,0.25)" }}>
          <h3 style={s.titre}>
            Lot « {lotCree.lot_nom} » pour {lotCree.revendeur_identifiant}
          </h3>
          <p style={s.sousTitre}>
            {lotCree.vouchers.length} code(s) · {lotCree.quantite_go} Go · {dureeAffichee(lotCree.duree_heures)} · à
            utiliser avant le {formaterDate(lotCree.date_limite)}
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
              color: "#67e8f9",
              maxHeight: 220,
              overflowY: "auto",
              display: "grid",
              gap: 4,
            }}
          >
            {lotCree.vouchers.map((v) => (
              <div key={v.id}>{v.code}</div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <button
              type="button"
              style={s.boutonPrincipal}
              onClick={() => copier(lotCree.vouchers.map((v) => v.code).join("\n"), "Codes copiés.")}
            >
              Copier tous les codes
            </button>
            <button type="button" style={s.boutonSecondaire} onClick={exporterLot}>
              Exporter en CSV
            </button>
            <button type="button" style={s.boutonSecondaire} onClick={() => setLotCree(null)}>
              Fermer
            </button>
          </div>
          <p style={{ ...s.sousTitre, marginTop: 10 }}>
            Tu pourras toujours retrouver ces codes dans la liste ci-dessous.
          </p>
        </div>
      )}

      <form style={s.carte} onSubmit={generer}>
        <h3 style={s.titre}>Créer un lot de vouchers</h3>
        <p style={s.sousTitre}>Le lot est attribué à un seul revendeur, qui verra uniquement ses codes.</p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 14,
            marginTop: 14,
          }}
        >
          <div>
            <label style={s.label}>Revendeur destinataire</label>
            <select style={s.champ} value={revendeurId} onChange={(e) => setRevendeurId(e.target.value)}>
              <option value="">— Choisir un revendeur —</option>
              {revendeursActifs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.identifiant}
                </option>
              ))}
            </select>
            {!chargement && revendeursActifs.length === 0 && (
              <div style={{ fontSize: 12, color: "#fbbf24", marginTop: 6 }}>Aucun revendeur actif.</div>
            )}
          </div>

          <div>
            <label style={s.label}>Nombre de vouchers (1 à 200)</label>
            <input
              style={s.champ}
              type="number"
              min="1"
              max="200"
              step="1"
              value={quantite}
              onChange={(e) => setQuantite(e.target.value)}
            />
          </div>

          <div>
            <label style={s.label}>Go par voucher</label>
            <input style={s.champ} type="text" inputMode="decimal" value={go} onChange={(e) => setGo(e.target.value)} />
          </div>

          <div>
            <label style={s.label}>Durée du forfait après activation (heures)</label>
            <input
              style={s.champ}
              type="number"
              min="1"
              max="2160"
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

          <div>
            <label style={s.label}>Date limite pour utiliser le code</label>
            <input
              style={s.champ}
              type="date"
              min={dateMin}
              max={dateMax}
              value={dateLimite}
              onChange={(e) => setDateLimite(e.target.value)}
            />
          </div>

          <div>
            <label style={s.label}>Nom du lot (facultatif)</label>
            <input
              style={s.champ}
              type="text"
              maxLength={60}
              placeholder="Ex. Essai décembre"
              value={nomLot}
              onChange={(e) => setNomLot(e.target.value)}
            />
          </div>
        </div>

        <div style={{ marginTop: 16 }}>
          <button type="submit" style={{ ...s.boutonPrincipal, opacity: enCours ? 0.6 : 1 }} disabled={enCours}>
            {enCours ? "Création..." : "Créer le lot"}
          </button>
        </div>
      </form>

      <div style={s.carte}>
        <div
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}
        >
          <div>
            <h3 style={s.titre}>Tous les vouchers</h3>
            <p style={s.sousTitre}>
              {vouchersFiltres.length} résultat(s) sur {vouchers.length}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={s.boutonSecondaire} onClick={exporterListe}>
              Exporter en CSV
            </button>
            <button type="button" style={s.boutonSecondaire} onClick={charger}>
              Actualiser
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "14px 0" }}>
          <input
            style={{ ...s.champ, maxWidth: 300 }}
            placeholder="Rechercher un code, un lot, un client..."
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />
          <select
            style={{ ...s.champ, maxWidth: 220 }}
            value={filtreRevendeur}
            onChange={(e) => setFiltreRevendeur(e.target.value)}
          >
            <option value="tous">Tous les revendeurs</option>
            {revendeurs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.identifiant}
              </option>
            ))}
          </select>
          {boutonsFiltre.map((b) => (
            <button
              key={b.cle}
              type="button"
              onClick={() => setFiltreStatut(b.cle)}
              style={{
                ...s.boutonSecondaire,
                background: filtreStatut === b.cle ? "rgba(124,58,237,0.45)" : s.boutonSecondaire.background,
                color: filtreStatut === b.cle ? "#fff" : s.boutonSecondaire.color,
              }}
            >
              {b.label}
            </button>
          ))}
        </div>

        {chargement ? (
          <div style={{ color: "#a79fd6" }}>Chargement...</div>
        ) : vouchersFiltres.length === 0 ? (
          <div style={{ color: "#a79fd6", padding: 16, textAlign: "center" }}>Aucun voucher à afficher.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={s.tableau}>
              <thead>
                <tr>
                  <th style={s.th}>Code</th>
                  <th style={s.th}>Revendeur</th>
                  <th style={s.th}>Go</th>
                  <th style={s.th}>Durée</th>
                  <th style={s.th}>Code valable jusqu'au</th>
                  <th style={s.th}>Statut</th>
                  <th style={s.th}>Utilisation</th>
                  <th style={s.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {vouchersFiltres.map((v) => (
                  <tr key={v.id}>
                    <td style={s.td}>
                      <div style={{ fontFamily: "Consolas, monospace", color: "#67e8f9", whiteSpace: "nowrap" }}>
                        {v.code}
                      </div>
                      <div style={{ fontSize: 11, color: "#a79fd6" }}>{v.lot_nom}</div>
                    </td>
                    <td style={s.td}>{v.revendeur_identifiant || "—"}</td>
                    <td style={s.td}>{v.quantite_go} Go</td>
                    <td style={s.td}>{dureeAffichee(v.duree_heures)}</td>
                    <td style={s.td}>{formaterDate(v.date_limite)}</td>
                    <td style={s.td}>
                      <Pastille statut={v.statut} />
                    </td>
                    <td style={s.td}>
                      {v.statut === "utilise" ? (
                        <div>
                          <div style={{ color: "#fff" }}>{v.client_nom || "Client"}</div>
                          <div style={{ fontSize: 11, color: "#a79fd6" }}>{formaterDate(v.date_utilisation)}</div>
                        </div>
                      ) : (
                        <span style={{ color: "#64748b" }}>—</span>
                      )}
                    </td>
                    <td style={s.td}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          style={{ ...s.boutonSecondaire, padding: "6px 10px" }}
                          onClick={() => copier(v.code, "Code copié.")}
                        >
                          Copier
                        </button>
                        {v.statut === "disponible" && (
                          <button type="button" style={s.boutonDanger} onClick={() => annuler(v)}>
                            Annuler
                          </button>
                        )}
                      </div>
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