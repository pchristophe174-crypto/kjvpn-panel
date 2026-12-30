import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:3001";
const PROTOCOLES = ["VLESS", "UDP", "WireGuard", "Hysteria 2", "Autre"];
const STATUTS = [
  { valeur: "actif", libelle: "Actif", couleur: "#22d3ee" },
  { valeur: "maintenance", libelle: "Maintenance", couleur: "#fbbf24" },
  { valeur: "desactive", libelle: "Désactivé", couleur: "#f87171" },
];
const FORMULAIRE_VIDE = {
  nom: "",
  protocole: "VLESS",
  reseau_vise: "Tous réseaux",
  description: "",
  statut: "actif",
};

async function appeler(chemin, options = {}) {
  const reponse = await fetch(API + chemin, {
    credentials: "include",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    ...options,
  });
  let donnees = null;
  try {
    donnees = await reponse.json();
  } catch (e) {
    donnees = null;
  }
  if (!reponse.ok || (donnees && donnees.succes === false)) {
    throw new Error((donnees && (donnees.erreur || donnees.message)) || "Erreur " + reponse.status);
  }
  return donnees || {};
}

function infoStatut(valeur) {
  return STATUTS.find((x) => x.valeur === valeur) || STATUTS[0];
}

function idsAutorises(revendeur) {
  const liste = Array.isArray(revendeur.services) ? revendeur.services : [];
  return liste.map((x) => (x && typeof x === "object" ? String(x.id ?? x.service_id) : String(x)));
}

export default function ServicesVpnAdmin() {
  const [services, setServices] = useState([]);
  const [revendeurs, setRevendeurs] = useState([]);
  const [stats, setStats] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreurGlobale, setErreurGlobale] = useState("");
  const [message, setMessage] = useState(null);
  const [formulaire, setFormulaire] = useState(FORMULAIRE_VIDE);
  const [editionId, setEditionId] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [cellulesEnCours, setCellulesEnCours] = useState([]);

  const chargerTout = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([
        appeler("/api/services-vpn"),
        appeler("/api/services-vpn/revendeurs"),
      ]);
      setServices(Array.isArray(a.services) ? a.services : []);
      setStats(a.statistiques || a.stats || null);
      setRevendeurs(Array.isArray(b.revendeurs) ? b.revendeurs : []);
      setErreurGlobale("");
    } catch (e) {
      setErreurGlobale(e.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    chargerTout();
  }, [chargerTout]);

  useEffect(() => {
    if (!message) return undefined;
    const minuteur = setTimeout(() => setMessage(null), 5000);
    return () => clearTimeout(minuteur);
  }, [message]);

  const afficher = (type, texte) => setMessage({ type, texte });

  function modifierChamp(champ, valeur) {
    setFormulaire((ancien) => ({ ...ancien, [champ]: valeur }));
  }

  function annulerEdition() {
    setEditionId(null);
    setFormulaire(FORMULAIRE_VIDE);
  }

  function demarrerModification(service) {
    setEditionId(service.id);
    setFormulaire({
      nom: service.nom || "",
      protocole: service.protocole || "VLESS",
      reseau_vise: service.reseau_vise || "Tous réseaux",
      description: service.description || "",
      statut: service.statut || "actif",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function soumettre(evenement) {
    evenement.preventDefault();
    if (envoi) return;
    if (formulaire.nom.trim().length < 2) {
      afficher("erreur", "Le nom doit contenir au moins 2 caractères.");
      return;
    }
    setEnvoi(true);
    try {
      if (editionId) {
        await appeler("/api/services-vpn/" + editionId, {
          method: "PUT",
          body: JSON.stringify(formulaire),
        });
        afficher("succes", "Service modifié.");
      } else {
        await appeler("/api/services-vpn", {
          method: "POST",
          body: JSON.stringify(formulaire),
        });
        afficher("succes", "Service créé. Pensez à l'autoriser aux revendeurs dans le tableau ci-dessous.");
      }
      annulerEdition();
      await chargerTout();
    } catch (e) {
      afficher("erreur", e.message);
    } finally {
      setEnvoi(false);
    }
  }

  async function definirParDefaut(service) {
    const ok = window.confirm(
      "Définir « " + service.nom + " » comme service par défaut ?\n\nIl sera proposé en premier aux nouveaux clients et aux essais gratuits."
    );
    if (!ok) return;
    try {
      await appeler("/api/services-vpn/" + service.id + "/par-defaut", { method: "POST" });
      afficher("succes", "« " + service.nom + " » est maintenant le service par défaut.");
      await chargerTout();
    } catch (e) {
      afficher("erreur", e.message);
    }
  }

  async function rafraichirServices() {
    try {
      const a = await appeler("/api/services-vpn");
      setServices(Array.isArray(a.services) ? a.services : []);
      setStats(a.statistiques || a.stats || null);
    } catch (e) {
      /* le prochain chargement complet corrigera l'affichage */
    }
  }

  function remplacerAutorisation(revendeurId, serviceId, autorise) {
    setRevendeurs((liste) =>
      liste.map((r) => {
        if (r.id !== revendeurId) return r;
        const sansService = idsAutorises(r).filter((x) => x !== String(serviceId));
        return { ...r, services: autorise ? [...sansService, String(serviceId)] : sansService };
      })
    );
  }

  async function basculerAutorisation(service, revendeur) {
    const cle = service.id + "|" + revendeur.id;
    if (cellulesEnCours.includes(cle)) return;
    const etaitAutorise = idsAutorises(revendeur).includes(String(service.id));
    const nouvelle = !etaitAutorise;
    setCellulesEnCours((l) => [...l, cle]);
    remplacerAutorisation(revendeur.id, service.id, nouvelle);
    try {
      await appeler("/api/services-vpn/" + service.id + "/autorisations/" + revendeur.id, {
        method: "PUT",
        body: JSON.stringify({ autorise: nouvelle }),
      });
      await rafraichirServices();
    } catch (e) {
      remplacerAutorisation(revendeur.id, service.id, etaitAutorise);
      afficher("erreur", e.message);
    } finally {
      setCellulesEnCours((l) => l.filter((x) => x !== cle));
    }
  }

  const total = stats?.total ?? services.length;
  const actifs = stats?.actifs ?? services.filter((x) => x.statut === "actif").length;
  const maintenance = stats?.maintenance ?? services.filter((x) => x.statut === "maintenance").length;
  const desactives = stats?.desactives ?? services.filter((x) => x.statut === "desactive").length;
  const revendeursActifs =
    stats?.revendeurs_actifs ?? revendeurs.filter((r) => String(r.statut || "actif").toLowerCase() === "actif").length;

  const cartes = [
    { titre: "Services", valeur: total, couleur: "#a78bfa" },
    { titre: "Actifs", valeur: actifs, couleur: "#22d3ee" },
    { titre: "En maintenance", valeur: maintenance, couleur: "#fbbf24" },
    { titre: "Désactivés", valeur: desactives, couleur: "#f87171" },
    { titre: "Revendeurs actifs", valeur: revendeursActifs, couleur: "#00b7ff" },
  ];

  const defautEnEdition = services.find((x) => x.id === editionId && Number(x.par_defaut) === 1);

  if (chargement) {
    return <div style={s.page}><p style={s.texteDoux}>Chargement des services VPN...</p></div>;
  }

  return (
    <div style={s.page}>
      <div style={s.entete}>
        <h1 style={s.titre}>Services VPN</h1>
        <p style={s.sousTitre}>
          Définissez les services proposés par KJVPN et choisissez quels revendeurs peuvent les attribuer à leurs clients.
        </p>
      </div>

      {erreurGlobale && (
        <div style={{ ...s.bandeau, ...s.bandeauErreur }}>
          {erreurGlobale}
          {erreurGlobale.toLowerCase().includes("connexion") ? " Reconnectez-vous en Super Admin puis rechargez la page." : ""}
        </div>
      )}
      {message && (
        <div style={{ ...s.bandeau, ...(message.type === "succes" ? s.bandeauSucces : s.bandeauErreur) }}>
          {message.texte}
        </div>
      )}

      <div style={s.grilleCartes}>
        {cartes.map((c) => (
          <div key={c.titre} style={s.carteStat}>
            <div style={s.carteStatTitre}>{c.titre}</div>
            <div style={{ ...s.carteStatValeur, color: c.couleur }}>{c.valeur}</div>
          </div>
        ))}
      </div>

      <form style={s.carte} onSubmit={soumettre}>
        <h2 style={s.titreSection}>{editionId ? "Modifier le service" : "Créer un service"}</h2>
        <div style={s.grilleForm}>
          <label style={s.label}>
            Nom du service
            <input style={s.champ} value={formulaire.nom} maxLength={60}
              onChange={(e) => modifierChamp("nom", e.target.value)} placeholder="Ex. KJVPN Premium" />
          </label>
          <label style={s.label}>
            Protocole
            <select style={s.champ} value={formulaire.protocole}
              onChange={(e) => modifierChamp("protocole", e.target.value)}>
              {PROTOCOLES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label style={s.label}>
            Réseau visé
            <input style={s.champ} list="reseaux-vises-kjvpn" value={formulaire.reseau_vise} maxLength={60}
              onChange={(e) => modifierChamp("reseau_vise", e.target.value)} />
            <datalist id="reseaux-vises-kjvpn">
              <option value="Tous réseaux" />
              <option value="Orange" />
              <option value="MTN" />
              <option value="Camtel" />
            </datalist>
          </label>
          <label style={s.label}>
            Statut
            <select style={s.champ} value={formulaire.statut}
              onChange={(e) => modifierChamp("statut", e.target.value)}>
              {STATUTS.map((x) => (
                <option key={x.valeur} value={x.valeur} disabled={!!defautEnEdition && x.valeur === "desactive"}>
                  {x.libelle}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label style={{ ...s.label, marginTop: 12 }}>
          Description (visible par les revendeurs)
          <textarea style={{ ...s.champ, minHeight: 70, resize: "vertical" }} value={formulaire.description}
            maxLength={300} onChange={(e) => modifierChamp("description", e.target.value)}
            placeholder="Ex. Service rapide pour les connexions courantes." />
        </label>
        {defautEnEdition && (
          <p style={s.aide}>Ce service est le service par défaut : il ne peut pas être désactivé (la maintenance reste possible).</p>
        )}
        <div style={s.rangeeBoutons}>
          <button type="submit" style={s.boutonPrincipal} disabled={envoi}>
            {envoi ? "Enregistrement..." : editionId ? "Enregistrer les modifications" : "Créer le service"}
          </button>
          {editionId && (
            <button type="button" style={s.boutonSecondaire} onClick={annulerEdition}>Annuler</button>
          )}
        </div>
      </form>

      <div style={s.carte}>
        <h2 style={s.titreSection}>Liste des services</h2>
        <div style={s.defilement}>
          <table style={s.tableau}>
            <thead>
              <tr>
                <th style={s.th}>Service</th>
                <th style={s.th}>Protocole</th>
                <th style={s.th}>Réseau visé</th>
                <th style={s.th}>Statut</th>
                <th style={s.th}>Revendeurs</th>
                <th style={s.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {services.length === 0 && (
                <tr><td style={s.td} colSpan={6}>Aucun service pour le moment.</td></tr>
              )}
              {services.map((service) => {
                const st = infoStatut(service.statut);
                const estDefaut = Number(service.par_defaut) === 1;
                return (
                  <tr key={service.id}>
                    <td style={s.td}>
                      <div style={{ fontWeight: 700, color: "#fff" }}>
                        {service.nom}
                        {estDefaut && <span style={s.badgeDefaut}>Par défaut</span>}
                      </div>
                      {service.description && <div style={s.descriptionLigne}>{service.description}</div>}
                    </td>
                    <td style={s.td}>{service.protocole}</td>
                    <td style={s.td}>{service.reseau_vise}</td>
                    <td style={s.td}>
                      <span style={{ ...s.badge, color: st.couleur, borderColor: st.couleur }}>{st.libelle}</span>
                    </td>
                    <td style={s.td}>{service.nb_revendeurs ?? 0}</td>
                    <td style={s.td}>
                      <div style={s.rangeeBoutons}>
                        <button type="button" style={s.boutonPetit} onClick={() => demarrerModification(service)}>
                          Modifier
                        </button>
                        <button
                          type="button"
                          style={{ ...s.boutonPetit, opacity: estDefaut || service.statut !== "actif" ? 0.4 : 1 }}
                          disabled={estDefaut || service.statut !== "actif"}
                          title={service.statut !== "actif" ? "Seul un service actif peut devenir le défaut" : ""}
                          onClick={() => definirParDefaut(service)}
                        >
                          Définir par défaut
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div style={s.carte}>
        <h2 style={s.titreSection}>Services autorisés par revendeur</h2>
        <p style={s.aide}>
          Cochez un service pour l'autoriser à un revendeur. Chaque clic est enregistré immédiatement.
          Retirer une autorisation (ou mettre un service en maintenance) bloque seulement les nouvelles attributions :
          les clients déjà rattachés ne sont pas touchés.
        </p>
        {revendeurs.length === 0 ? (
          <p style={s.texteDoux}>Aucun revendeur pour le moment.</p>
        ) : (
          <div style={s.defilement}>
            <table style={s.tableau}>
              <thead>
                <tr>
                  <th style={s.th}>Revendeur</th>
                  {services.map((service) => {
                    const st = infoStatut(service.statut);
                    return (
                      <th key={service.id} style={{ ...s.th, textAlign: "center" }}>
                        <div>{service.nom}</div>
                        <div style={{ ...s.petitStatut, color: st.couleur }}>{st.libelle}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {revendeurs.map((revendeur) => {
                  const ids = idsAutorises(revendeur);
                  const suspendu = String(revendeur.statut || "actif").toLowerCase() !== "actif";
                  return (
                    <tr key={revendeur.id}>
                      <td style={s.td}>
                        <span style={{ fontWeight: 700, color: "#fff" }}>{revendeur.identifiant || revendeur.nom || revendeur.id}</span>
                        {suspendu && <span style={{ ...s.badge, color: "#f87171", borderColor: "#f87171", marginLeft: 8 }}>Suspendu</span>}
                      </td>
                      {services.map((service) => {
                        const cle = service.id + "|" + revendeur.id;
                        return (
                          <td key={service.id} style={{ ...s.td, textAlign: "center" }}>
                            <input
                              type="checkbox"
                              style={s.caseACocher}
                              checked={ids.includes(String(service.id))}
                              disabled={cellulesEnCours.includes(cle)}
                              onChange={() => basculerAutorisation(service, revendeur)}
                              aria-label={"Autoriser " + service.nom + " pour " + (revendeur.identifiant || "ce revendeur")}
                            />
                          </td>
                        );
                      })}
                    </tr>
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

const s = {
  page: { padding: 24, color: "#e5e7eb", display: "flex", flexDirection: "column", gap: 20 },
  entete: { marginBottom: 4 },
  titre: {
    margin: 0, fontSize: 28, fontWeight: 800,
    background: "linear-gradient(90deg, #7c3aed, #00b7ff)",
    WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
  },
  sousTitre: { margin: "6px 0 0", color: "#94a3b8", fontSize: 14 },
  texteDoux: { color: "#94a3b8" },
  bandeau: { padding: "12px 16px", borderRadius: 10, fontSize: 14, border: "1px solid" },
  bandeauSucces: { background: "rgba(34,211,238,0.1)", borderColor: "rgba(34,211,238,0.5)", color: "#67e8f9" },
  bandeauErreur: { background: "rgba(248,113,113,0.1)", borderColor: "rgba(248,113,113,0.5)", color: "#fca5a5" },
  grilleCartes: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 14 },
  carteStat: {
    background: "rgba(15,12,35,0.85)", border: "1px solid rgba(124,58,237,0.4)",
    borderRadius: 14, padding: 16, boxShadow: "0 0 18px rgba(124,58,237,0.12)",
  },
  carteStatTitre: { fontSize: 12, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 1 },
  carteStatValeur: { fontSize: 30, fontWeight: 800, marginTop: 6 },
  carte: {
    background: "rgba(15,12,35,0.85)", border: "1px solid rgba(124,58,237,0.4)",
    borderRadius: 14, padding: 20,
  },
  titreSection: { margin: "0 0 14px", fontSize: 18, color: "#fff" },
  grilleForm: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 },
  label: { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "#a5b4fc" },
  champ: {
    background: "rgba(8,6,22,0.9)", border: "1px solid rgba(124,58,237,0.45)", borderRadius: 8,
    color: "#fff", padding: "10px 12px", fontSize: 14, outline: "none", fontFamily: "inherit",
  },
  aide: { color: "#94a3b8", fontSize: 13, margin: "10px 0 12px", lineHeight: 1.5 },
  rangeeBoutons: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 },
  boutonPrincipal: {
    background: "linear-gradient(90deg, #7c3aed, #00b7ff)", border: "none", color: "#fff",
    padding: "10px 18px", borderRadius: 8, fontWeight: 700, cursor: "pointer",
  },
  boutonSecondaire: {
    background: "transparent", border: "1px solid rgba(124,58,237,0.6)", color: "#c4b5fd",
    padding: "10px 18px", borderRadius: 8, cursor: "pointer",
  },
  boutonPetit: {
    background: "rgba(124,58,237,0.18)", border: "1px solid rgba(124,58,237,0.55)", color: "#ddd6fe",
    padding: "6px 10px", borderRadius: 8, fontSize: 12, cursor: "pointer",
  },
  defilement: { overflowX: "auto" },
  tableau: { width: "100%", borderCollapse: "collapse", fontSize: 14 },
  th: {
    textAlign: "left", padding: "10px 12px", color: "#a5b4fc", fontSize: 12,
    textTransform: "uppercase", letterSpacing: 0.5, borderBottom: "1px solid rgba(124,58,237,0.35)",
    whiteSpace: "nowrap",
  },
  td: { padding: "12px", borderBottom: "1px solid rgba(124,58,237,0.15)", verticalAlign: "top" },
  descriptionLigne: { fontSize: 12, color: "#94a3b8", marginTop: 4, maxWidth: 380 },
  badge: {
    display: "inline-block", padding: "2px 10px", borderRadius: 999,
    border: "1px solid", fontSize: 12, fontWeight: 600,
  },
  badgeDefaut: {
    marginLeft: 8, padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700,
    color: "#a78bfa", border: "1px solid #a78bfa", background: "rgba(167,139,250,0.12)",
  },
  petitStatut: { fontSize: 11, fontWeight: 600, textTransform: "none", letterSpacing: 0, marginTop: 2 },
  caseACocher: { width: 20, height: 20, accentColor: "#7c3aed", cursor: "pointer" },
};