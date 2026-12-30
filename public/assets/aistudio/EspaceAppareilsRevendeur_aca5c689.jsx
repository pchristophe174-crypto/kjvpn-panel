import { useState } from "react";
import AppareilsRevendeur from "./AppareilsRevendeur.jsx";
import JetonsRevendeur from "./JetonsRevendeur.jsx";

export default function EspaceAppareilsRevendeur(props) {
  const [onglet, setOnglet] = useState("appareils");

  const styleOnglet = (actif) => ({
    background: actif ? "linear-gradient(90deg, #7c3aed, #00b7ff)" : "rgba(139,92,246,0.12)",
    color: "#fff",
    border: actif ? "none" : "1px solid rgba(139,92,246,0.45)",
    borderRadius: 10,
    padding: "10px 18px",
    fontWeight: 700,
    cursor: "pointer",
  });

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" style={styleOnglet(onglet === "appareils")} onClick={() => setOnglet("appareils")}>
          Mes appareils
        </button>
        <button type="button" style={styleOnglet(onglet === "jetons")} onClick={() => setOnglet("jetons")}>
          Jetons d'activation
        </button>
      </div>

      {onglet === "appareils" && <AppareilsRevendeur {...props} />}
      {onglet === "jetons" && <JetonsRevendeur />}
    </div>
  );
}