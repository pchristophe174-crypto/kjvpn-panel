import { useState, useEffect } from "react";
import ClientsRevendeur from "./ClientsRevendeur";
import EspaceClientsRevendeur from "./EspaceClientsRevendeur";
import DistributionRevendeur from "./DistributionRevendeur";
import DashboardRevendeur from "./DashboardRevendeur";
import AbonnementsRevendeur from "./AbonnementsRevendeur";
import HistoriqueRevendeur from "./HistoriqueRevendeur";
import AlertesRevendeur from "./EspaceAlertesRevendeur.jsx";
import AppareilsRevendeur from "./EspaceAppareilsRevendeur.jsx";
import ServicesVpnRevendeur from "./ServicesVpnRevendeur.jsx";
import SupportRevendeur from "./SupportRevendeur.jsx";

const couleurs = {
  fond: "#070914",
  carte: "#111629",
  violet: "#a78bfa",
  bleu: "#38bdf8",
  bordure: "rgba(139,92,246,0.3)",
  secondaire: "#94a3b8"
};

export default function PanneauRevendeur({ utilisateur }) {
  const [page, setPage] = useState("Tableau de bord");

  const [supportNonLus, setSupportNonLus] = useState(0);

  useEffect(() => {
    let actif = true;
    const verifier = () => {
      fetch("http://localhost:3001/api/revendeur/support/non-lus", { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (actif && d && d.succes) setSupportNonLus(Number(d.non_lus) || 0);
        })
        .catch(() => {});
    };
    verifier();
    const minuteur = setInterval(verifier, 30000);
    return () => {
      actif = false;
      clearInterval(minuteur);
    };
  }, [page]);

  const menus = [
    "Tableau de bord",
    "Mes clients",
    "Distribuer des Go",
    "Mes abonnements",
    "Historique",
    "Centre d'alertes",
    "Mes appareils",
    "Services VPN",
    "Support"
  ];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: couleurs.fond,
        color: "#e5e7eb",
        fontFamily: "Arial, sans-serif",
        display: "flex"
      }}
    >
      <aside
        style={{
          width: 250,
          padding: 24,
          background: "#0c1020",
          borderRight: `1px solid ${couleurs.bordure}`,
          flexShrink: 0
        }}
      >
        <h2 style={{ color: couleurs.violet }}>
          ⚡ KJVPN
        </h2>

        <p style={{ color: couleurs.bleu }}>
          ESPACE REVENDEUR PRO
        </p>

        <div
          style={{
            padding: 15,
            background: couleurs.carte,
            borderRadius: 12,
            marginBottom: 25
          }}
        >
          <div
            style={{
              fontSize: 12,
              color: couleurs.secondaire
            }}
          >
            CONNECTÉ EN TANT QUE
          </div>

          <strong>{utilisateur.identifiant}</strong>
        </div>

        {menus.map((menu) => (
          <button
            key={menu}
            onClick={() => setPage(menu)}
            style={{
              display: "block",
              width: "100%",
              padding: 14,
              marginBottom: 10,
              textAlign: "left",
              borderRadius: 12,
              border:
                page === menu
                  ? `1px solid ${couleurs.violet}`
                  : "1px solid transparent",
              background:
                page === menu
                  ? "linear-gradient(90deg,#4c1d95,#1e3a8a)"
                  : "transparent",
              color: "white",
              cursor: "pointer"
            }}
          >
            {menu}
            {menu === "Support" && supportNonLus > 0 && (
              <span
                title="Réponse reçue"
                style={{
                  display: "inline-block",
                  marginLeft: 8,
                  minWidth: 18,
                  padding: "1px 7px",
                  borderRadius: 999,
                  background: "#fbbf24",
                  color: "#0b1020",
                  fontSize: 11,
                  fontWeight: 800,
                  textAlign: "center"
                }}
              >
                {supportNonLus}
              </span>
            )}
          </button>
        ))}
      </aside>

      <main
        style={{
          flex: 1,
          padding: 35,
          minWidth: 0
        }}
      >
        <div style={{ marginBottom: 35 }}>
          <div
            style={{
              color: couleurs.bleu,
              letterSpacing: 3,
              fontSize: 12,
              fontWeight: "bold"
            }}
          >
            KJVPN FUTURISTE • V5.0.5
          </div>

          <h1 style={{ color: "white" }}>
            {page}
          </h1>

          <p style={{ color: couleurs.secondaire }}>
            Bienvenue dans ton espace revendeur KJVPN.
          </p>
        </div>

        {page === "Tableau de bord" && (
          <DashboardRevendeur changerPage={setPage} />
        )}

        {page === "Mes clients" && (
          <EspaceClientsRevendeur changerPage={setPage} />
        )}

        {page === "Distribuer des Go" && (
          <DistributionRevendeur />
        )}

                {page === "Mes abonnements" && (
          <AbonnementsRevendeur changerPage={setPage} />
        )}
                {page === "Historique" && (
          <HistoriqueRevendeur />
        )}
                {page === "Services VPN" && <ServicesVpnRevendeur />}
                {page === "Support" && <SupportRevendeur />}
                {page === "Centre d'alertes" && (
          <AlertesRevendeur changerPage={setPage} />
        )}
                {page === "Mes appareils" && (
          <AppareilsRevendeur />
        )}
        {![
          "Tableau de bord",
          "Mes clients",
          "Distribuer des Go", "Mes abonnements", "Historique", "Centre d'alertes", "Mes appareils", "Services VPN", "Support"].includes(page) && (
          <div
            style={{
              padding: 30,
              background: couleurs.carte,
              borderRadius: 18,
              border: `1px solid ${couleurs.bordure}`
            }}
          >
            <h2>{page}</h2>

            <p style={{ color: couleurs.secondaire }}>
              Ce module sera activé dans les prochaines étapes.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}