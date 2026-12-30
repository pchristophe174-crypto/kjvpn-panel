import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:3001/api/revendeur/services-clients";

const COULEURS = {
  actif: "#22d3ee",
  maintenance: "#fbbf24",
  desactive: "#f87171"
};

export function libelleClients(nombre) {
  const n = Number(nombre) || 0;
  if (n === 0) return "Aucun client";
  return n === 1 ? "1 client" : `${n} clients`;
}

export function useServicesClients() {
  const [donnees, setDonnees] = useState({
    par_abonnement: {},
    par_client: {},
    nb_clients_par_service: {}
  });
  const [erreur, setErreur] = useState("");

  const recharger = useCallback(async () => {
    try {
      const reponse = await fetch(API, { credentials: "include" });
      let json = null;
      try {
        json = await reponse.json();
      } catch {
        json = null;
      }
      if (!reponse.ok || !json || json.succes === false) {
        throw new Error((json && (json.erreur || json.message)) || "Erreur " + reponse.status);
      }
      setDonnees({
        par_abonnement: json.par_abonnement || {},
        par_client: json.par_client || {},
        nb_clients_par_service: json.nb_clients_par_service || {}
      });
      setErreur("");
    } catch (e) {
      setErreur(e.message);
    }
  }, []);

  useEffect(() => {
    recharger();
  }, [recharger]);

  return { ...donnees, erreur, recharger };
}

export function PastillesServices({ services }) {
  if (!Array.isArray(services) || services.length === 0) {
    return <span style={{ color: "#64748b", fontSize: 12 }}>—</span>;
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {services.map((service) => {
        const couleur = COULEURS[service.statut] || COULEURS.actif;
        const titre =
          service.statut === "maintenance"
            ? "Service en maintenance"
            : service.statut === "desactive"
            ? "Service désactivé"
            : "Service actif";
        return (
          <span
            key={service.id}
            title={titre}
            style={{
              display: "inline-block",
              padding: "3px 10px",
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              whiteSpace: "nowrap",
              color: couleur,
              border: `1px solid ${couleur}`,
              background: "rgba(124,58,237,0.12)"
            }}
          >
            {service.nom}
          </span>
        );
      })}
    </div>
  );
}