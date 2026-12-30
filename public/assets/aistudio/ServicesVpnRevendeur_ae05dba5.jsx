import { useCallback, useEffect, useState } from "react";
import { useServicesClients, libelleClients } from "./ServicesClientsRevendeur.jsx";

const API = "http://localhost:3001";

const STATUTS = {
  actif: { libelle: "Actif", couleur: "#22d3ee", note: "Vous pouvez attribuer ce service à vos clients." },
  maintenance: {
    libelle: "Maintenance",
    couleur: "#fbbf24",
    note: "Temporairement indisponible pour de nouvelles attributions. Vos clients actuels ne sont pas touchés.",
  },
};

function infoStatut(valeur) {
  return STATUTS[valeur] || STATUTS.actif;
}

export default function ServicesVpnRevendeur() {
  const [services, setServices] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [derniereMaj, setDerniereMaj] = useState(null);
  const servicesClients = useServicesClients();

  const charger = useCallback(async () => {
    try {
      const reponse = await fetch(API + "/api/revendeur/services", { credentials: "include" });
      let donnees = null;
      try {
        donnees = await reponse.json();
      } catch (e) {
        donnees = null;
      }
      if (!reponse.ok || (donnees && donnees.succes === false)) {
        throw new Error((donnees && (donnees.erreur || donnees.message)) || "Erreur " + reponse.status);
      }
      setServices(Array.isArray(donnees && donnees.services) ? donnees.services : []);
      setDerniereMaj(new Date());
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

  const actifs = services.filter((x) => x.statut === "actif").length;
  const maintenance = services.filter((x) => x.statut === "maintenance").length;

  if (chargement) {
    return <div style={s.page}><p style={s.texteDoux}>Chargement de vos services VPN...</p></div>;
  }

  return (
    <div style={s.page}>
      <div style={s.enteteLigne}>
        <div>
          <h1 style={s.titre}>Services VPN</h1>
          <p style={s.sousTitre}>
            Les services que KJVPN vous autorise à proposer à vos clients.
          </p>
        </div>
        <button type="button" style={s.boutonSecondaire} onClick={() => { charger(); servicesClients.recharger(); }}>Actualiser</button>
      </div>

      {erreur && <div style={{ ...s.bandeau, ...s.bandeauErreur }}>{erreur}</div>}

      <div style={s.grilleCartes}>
        <div style={s.carteStat}>
          <div style={s.carteStatTitre}>Services autorisés</div>
          <div style={{ ...s.carteStatValeur, color: "#a78bfa" }}>{services.length}</div>
        </div>
        <div style={s.carteStat}>
          <div style={s.carteStatTitre}>Disponibles</div>
          <div style={{ ...s.carteStatValeur, color: "#22d3ee" }}>{actifs}</div>
        </div>
        <div style={s.carteStat}>
          <div style={s.carteStatTitre}>En maintenance</div>
          <div style={{ ...s.carteStatValeur, color: "#fbbf24" }}>{maintenance}</div>
        </div>
      </div>

      {services.length === 0 && !erreur ? (
        <div style={s.carte}>
          <h2 style={s.titreSection}>Aucun service autorisé</h2>
          <p style={s.texteDoux}>
            KJVPN ne vous a autorisé aucun service pour le moment. Contactez l'administrateur.
          </p>
        </div>
      ) : (
        <div style={s.grilleServices}>
          {services.map((service) => {
            const st = infoStatut(service.statut);
            const estDefaut = Number(service.par_defaut) === 1;
            return (
              <div key={service.id} style={{ ...s.carteService, borderColor: st.couleur + "66" }}>
                <div style={s.serviceHaut}>
                  <div style={s.serviceNom}>{service.nom}</div>
                  <span style={{ ...s.badge, color: st.couleur, borderColor: st.couleur }}>{st.libelle}</span>
                </div>
                {estDefaut && <span style={s.badgeDefaut}>Service par défaut</span>}
                <div style={s.ligneInfo}>
                  <span style={s.infoEtiquette}>Protocole</span>
                  <span style={s.infoValeur}>{service.protocole}</span>
                </div>
                <div style={s.ligneInfo}>
                  <span style={s.infoEtiquette}>Réseau visé</span>
                  <span style={s.infoValeur}>{service.reseau_vise}</span>
                </div>
                <div style={s.ligneInfo}>
  <span style={s.infoEtiquette}>Clients</span>
  <span style={s.infoValeur}>{libelleClients(servicesClients.nb_clients_par_service[service.id])}</span>
</div>
{service.description && <p style={s.description}>{service.description}</p>}
                <p style={{ ...s.note, color: st.couleur }}>{st.note}</p>
              </div>
            );
          })}
        </div>
      )}

      <div style={s.carte}>
        <h2 style={s.titreSection}>À savoir</h2>
        <ul style={s.liste}>
          <li>Le service par défaut est celui de vos clients actuels et des essais gratuits.</li>
          <li>Vous choisissez le ou les services de chaque client dans « Distribuer des Go ».</li>
          <li>Un service en maintenance ou retiré bloque seulement les nouvelles attributions.</li>
        </ul>
        {derniereMaj && (
          <p style={s.petit}>Dernière mise à jour : {derniereMaj.toLocaleTimeString("fr-FR")}</p>
        )}
      </div>
    </div>
  );
}

const s = {
  page: { padding: 24, color: "#e5e7eb", display: "flex", flexDirection: "column", gap: 20 },
  enteteLigne: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" },
  titre: {
    margin: 0, fontSize: 28, fontWeight: 800,
    background: "linear-gradient(90deg, #7c3aed, #00b7ff)",
    WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
  },
  sousTitre: { margin: "6px 0 0", color: "#94a3b8", fontSize: 14 },
  texteDoux: { color: "#94a3b8" },
  bandeau: { padding: "12px 16px", borderRadius: 10, fontSize: 14, border: "1px solid" },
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
  titreSection: { margin: "0 0 12px", fontSize: 18, color: "#fff" },
  grilleServices: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 },
  carteService: {
    background: "rgba(15,12,35,0.85)", border: "1px solid", borderRadius: 14, padding: 18,
    display: "flex", flexDirection: "column", gap: 8, boxShadow: "0 0 18px rgba(124,58,237,0.12)",
  },
  serviceHaut: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 },
  serviceNom: { fontSize: 18, fontWeight: 800, color: "#fff" },
  badge: {
    display: "inline-block", padding: "2px 10px", borderRadius: 999,
    border: "1px solid", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap",
  },
  badgeDefaut: {
    alignSelf: "flex-start", padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700,
    color: "#a78bfa", border: "1px solid #a78bfa", background: "rgba(167,139,250,0.12)",
  },
  ligneInfo: { display: "flex", justifyContent: "space-between", fontSize: 14, gap: 8 },
  infoEtiquette: { color: "#94a3b8" },
  infoValeur: { color: "#e5e7eb", fontWeight: 600 },
  description: { margin: "4px 0 0", fontSize: 13, color: "#cbd5e1", lineHeight: 1.5 },
  note: { margin: "4px 0 0", fontSize: 12, lineHeight: 1.5 },
  liste: { margin: 0, paddingLeft: 20, color: "#94a3b8", fontSize: 13, lineHeight: 1.8 },
  petit: { margin: "12px 0 0", fontSize: 12, color: "#64748b" },
  boutonSecondaire: {
    background: "transparent", border: "1px solid rgba(124,58,237,0.6)", color: "#c4b5fd",
    padding: "10px 18px", borderRadius: 8, cursor: "pointer",
  },
};