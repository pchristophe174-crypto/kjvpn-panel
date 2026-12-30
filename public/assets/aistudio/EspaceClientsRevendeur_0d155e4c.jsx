import { useState } from "react";

import ClientsRevendeur from "./ClientsRevendeur";
import ClientsRevendeurPRO from "./ClientsRevendeurPRO";

const C = {
  violet: "#a855f7",
  bleu: "#38bdf8",
  bordure: "rgba(139,92,246,0.35)",
  secondaire: "#94a3b8"
};

export default function EspaceClientsRevendeur({
  changerPage
}) {
  const [onglet, setOnglet] = useState("pro");
  const [revision, setRevision] = useState(0);

  function changerOnglet(nouvelOnglet) {
    if (onglet === "gestion" && nouvelOnglet === "pro") {
      setRevision((valeur) => valeur + 1);
    }

    setOnglet(nouvelOnglet);
  }

  const onglets = [
    {
      id: "pro",
      titre: "Vue Clients PRO",
      description: "Quotas, abonnements et fiches"
    },
    {
      id: "gestion",
      titre: "Gestion des clients",
      description: "Créer, modifier et suspendre"
    }
  ];

  return (
    <div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 25
        }}
      >
        {onglets.map((element) => {
          const actif = onglet === element.id;

          return (
            <button
              key={element.id}
              onClick={() => changerOnglet(element.id)}
              style={{
                flex: "1 1 220px",
                textAlign: "left",
                padding: "17px 20px",
                borderRadius: 14,
                cursor: "pointer",
                border: `1px solid ${
                  actif ? C.violet : C.bordure
                }`,
                background: actif
                  ? "linear-gradient(135deg,#332063,#172d59)"
                  : "#111629",
                color: "#fff"
              }}
            >
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 900
                }}
              >
                {element.titre}
              </div>

              <div
                style={{
                  fontSize: 12,
                  color: actif ? "#ddd6fe" : C.secondaire,
                  marginTop: 6
                }}
              >
                {element.description}
              </div>
            </button>
          );
        })}
      </div>

      {onglet === "pro" && (
        <ClientsRevendeurPRO
          key={revision}
          changerPage={changerPage}
        />
      )}

      {onglet === "gestion" && (
        <ClientsRevendeur />
      )}
    </div>
  );
}