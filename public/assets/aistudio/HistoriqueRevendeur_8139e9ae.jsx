import { nombreGo } from "./formatGo.js";
import { useCallback, useEffect, useMemo, useState } from "react";

const API =
  "http://localhost:3001/api/revendeur/distribution/historique";

const C = {
  fond: "#080b17",
  carte: "#11172a",
  bordure: "#283451",
  violet: "#a855f7",
  bleu: "#38bdf8",
  vert: "#22c55e",
  orange: "#fb923c",
  rouge: "#f87171",
  texte: "#f1f5f9",
  secondaire: "#94a3b8"
};

const carte = {
  background: C.carte,
  border: `1px solid ${C.bordure}`,
  borderRadius: 18,
  padding: 20
};

const champ = {
  padding: "12px 14px",
  borderRadius: 10,
  border: `1px solid ${C.bordure}`,
  background: "#090e1d",
  color: C.texte,
  outline: "none"
};

const bouton = {
  padding: "11px 16px",
  border: "none",
  borderRadius: 10,
  background: `linear-gradient(135deg, ${C.violet}, #2563eb)`,
  color: "#fff",
  fontWeight: 800,
  cursor: "pointer"
};

const formatGo = (valeur) =>
  `${nombreGo(valeur || 0)} Go`;

function formatDate(valeur) {
  if (!valeur) return "—";

  const date = new Date(valeur.replace(" ", "T"));

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function typeOperation(type) {
  if (type === "creation") {
    return {
      texte: "Nouvel abonnement",
      couleur: C.vert
    };
  }

  if (type === "recharge") {
    return {
      texte: "Recharge",
      couleur: C.bleu
    };
  }

  return {
    texte: type || "Distribution",
    couleur: C.violet
  };
}

function exporterCSV(lignes) {
  const entetes = [
    "ID operation",
    "Client",
    "Type",
    "Quantite Go",
    "Duree jours",
    "Stock avant Go",
    "Stock apres Go",
    "Quota avant Go",
    "Quota apres Go",
    "Expiration avant",
    "Expiration apres",
    "Date operation"
  ];

  const echapper = (valeur) => {
    const texte = String(valeur ?? "");

    return `"${texte.replace(/"/g, '""')}"`;
  };

  const donnees = lignes.map((ligne) => [
    ligne.id,
    ligne.client_nom,
    ligne.type,
    ligne.quantite_go,
    ligne.duree_jours,
    ligne.stock_avant,
    ligne.stock_apres,
    ligne.quota_avant,
    ligne.quota_apres,
    ligne.expiration_avant,
    ligne.expiration_apres,
    ligne.date_creation
  ]);

  const csv = [
    entetes.map(echapper).join(";"),
    ...donnees.map((ligne) =>
      ligne.map(echapper).join(";")
    )
  ].join("\r\n");

  const blob = new Blob(
    ["\uFEFF", csv],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");

  lien.href = url;
  lien.download =
    `KJVPN-historique-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

  document.body.appendChild(lien);
  lien.click();
  lien.remove();

  URL.revokeObjectURL(url);
}

export default function HistoriqueRevendeur() {
  const [operations, setOperations] = useState([]);
  const [recherche, setRecherche] = useState("");
  const [filtreType, setFiltreType] = useState("tous");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [actualisation, setActualisation] = useState(null);

  const charger = useCallback(async () => {
    setChargement(true);
    setErreur("");

    try {
      const reponse = await fetch(API, {
        credentials: "include"
      });

      const donnees = await reponse.json();

      if (!reponse.ok) {
        throw new Error(
          donnees.erreur || "Impossible de charger l'historique."
        );
      }

      if (!Array.isArray(donnees)) {
        throw new Error("Réponse invalide du serveur.");
      }

      setOperations(donnees);
      setActualisation(new Date());

    } catch (err) {
      setErreur(err.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const typesDisponibles = useMemo(() => {
    return [...new Set(
      operations.map((op) => op.type).filter(Boolean)
    )];
  }, [operations]);

  const operationsFiltrees = useMemo(() => {
    const terme = recherche.trim().toLowerCase();

    return operations.filter((op) => {
      const nom = String(op.client_nom || "").toLowerCase();
      const id = String(op.id || "").toLowerCase();

      if (terme && !nom.includes(terme) && !id.includes(terme)) {
        return false;
      }

      if (filtreType !== "tous" && op.type !== filtreType) {
        return false;
      }

      const jour = String(op.date_creation || "").slice(0, 10);

      if (dateDebut && jour < dateDebut) return false;
      if (dateFin && jour > dateFin) return false;

      return true;
    });
  }, [operations, recherche, filtreType, dateDebut, dateFin]);

  const statistiques = useMemo(() => {
    const totalGo = operationsFiltrees.reduce(
      (total, op) => total + Number(op.quantite_go || 0),
      0
    );

    const clients = new Set(
      operationsFiltrees.map((op) => op.client_id)
    );

    const recharges = operationsFiltrees.filter(
      (op) => op.type === "recharge"
    ).length;

    return {
      total: operationsFiltrees.length,
      totalGo,
      clients: clients.size,
      recharges
    };
  }, [operationsFiltrees]);

  const cartes = [
    {
      titre: "Opérations affichées",
      valeur: statistiques.total,
      couleur: C.bleu
    },
    {
      titre: "Go distribués",
      valeur: formatGo(statistiques.totalGo),
      couleur: C.violet
    },
    {
      titre: "Clients concernés",
      valeur: statistiques.clients,
      couleur: C.vert
    },
    {
      titre: "Recharges",
      valeur: statistiques.recharges,
      couleur: C.orange
    }
  ];

  return (
    <div style={{ color: C.texte, width: "100%" }}>

      {/* EN-TETE */}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 15,
          flexWrap: "wrap",
          marginBottom: 24
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>
            Historique &
            <span style={{ color: C.violet }}>
              {" "}Traçabilité PRO
            </span>
          </h1>

          <p style={{ color: C.secondaire }}>
            Suivi détaillé des distributions et recharges
            de vos clients.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button
            style={bouton}
            onClick={charger}
            disabled={chargement}
          >
            ↻ Actualiser
          </button>

          <button
            style={{
              ...bouton,
              background: "#17344a"
            }}
            onClick={() => exporterCSV(operationsFiltrees)}
            disabled={operationsFiltrees.length === 0}
          >
            ↓ Export CSV
          </button>
        </div>
      </div>

      {/* ERREURS */}

      {erreur && (
        <div
          style={{
            ...carte,
            borderColor: C.rouge,
            color: C.rouge,
            marginBottom: 20
          }}
        >
          {erreur}
        </div>
      )}

      {/* STATISTIQUES */}

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 14,
          marginBottom: 24
        }}
      >
        {cartes.map((element) => (
          <div
            key={element.titre}
            style={{
              ...carte,
              borderTop: `3px solid ${element.couleur}`
            }}
          >
            <div
              style={{
                color: C.secondaire,
                fontSize: 12
              }}
            >
              {element.titre}
            </div>

            <div
              style={{
                fontSize: 25,
                fontWeight: 900,
                color: element.couleur,
                marginTop: 12
              }}
            >
              {element.valeur}
            </div>
          </div>
        ))}
      </div>

      {/* FILTRES */}

      <div
        style={{
          ...carte,
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20
        }}
      >
        <input
          style={{ ...champ, flex: "1 1 220px" }}
          placeholder="Rechercher client ou ID..."
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />

        <select
          style={champ}
          value={filtreType}
          onChange={(e) => setFiltreType(e.target.value)}
        >
          <option value="tous">Tous les types</option>

          {typesDisponibles.map((type) => (
            <option key={type} value={type}>
              {typeOperation(type).texte}
            </option>
          ))}
        </select>

        <input
          type="date"
          style={champ}
          value={dateDebut}
          onChange={(e) => setDateDebut(e.target.value)}
          title="Date de début"
        />

        <input
          type="date"
          style={champ}
          value={dateFin}
          onChange={(e) => setDateFin(e.target.value)}
          title="Date de fin"
        />

        <button
          style={{
            ...bouton,
            background: "#29344d"
          }}
          onClick={() => {
            setRecherche("");
            setFiltreType("tous");
            setDateDebut("");
            setDateFin("");
          }}
        >
          Réinitialiser
        </button>
      </div>

      {/* TABLEAU */}

      <div
        style={{
          ...carte,
          padding: 0,
          overflow: "hidden"
        }}
      >
        <div
          style={{
            padding: 20,
            borderBottom: `1px solid ${C.bordure}`,
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10
          }}
        >
          <strong>Journal des opérations</strong>

          <span style={{ color: C.secondaire }}>
            {operationsFiltrees.length} résultat(s)
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 1100,
              borderCollapse: "collapse"
            }}
          >
            <thead>
              <tr
                style={{
                  background: "#0b1020",
                  textAlign: "left",
                  color: C.secondaire
                }}
              >
                {[
                  "DATE",
                  "CLIENT",
                  "TYPE",
                  "QUANTITÉ",
                  "DURÉE",
                  "STOCK AVANT / APRÈS",
                  "QUOTA AVANT / APRÈS",
                  "EXPIRATION APRÈS"
                ].map((titre) => (
                  <th
                    key={titre}
                    style={{
                      padding: 15,
                      fontSize: 11,
                      letterSpacing: 0.5
                    }}
                  >
                    {titre}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {operationsFiltrees.map((op) => {
                const type = typeOperation(op.type);

                return (
                  <tr
                    key={op.id}
                    style={{
                      borderTop: `1px solid ${C.bordure}`
                    }}
                  >
                    <td style={{ padding: 15 }}>
                      {formatDate(op.date_creation)}
                    </td>

                    <td style={{ padding: 15 }}>
                      <strong>{op.client_nom}</strong>

                      <div
                        style={{
                          color: C.secondaire,
                          fontSize: 11,
                          marginTop: 5
                        }}
                      >
                        ID : {String(op.id).slice(0, 8)}
                      </div>
                    </td>

                    <td style={{ padding: 15 }}>
                      <span
                        style={{
                          color: type.couleur,
                          background: `${type.couleur}20`,
                          padding: "6px 10px",
                          borderRadius: 20,
                          fontSize: 12,
                          fontWeight: 700
                        }}
                      >
                        {type.texte}
                      </span>
                    </td>

                    <td
                      style={{
                        padding: 15,
                        color: C.bleu,
                        fontWeight: 900
                      }}
                    >
                      +{formatGo(op.quantite_go)}
                    </td>

                    <td style={{ padding: 15 }}>
                      {op.duree_jours} jours
                    </td>

                    <td style={{ padding: 15 }}>
                      <span style={{ color: C.secondaire }}>
                        {formatGo(op.stock_avant)}
                      </span>

                      {" → "}

                      <strong style={{ color: C.orange }}>
                        {formatGo(op.stock_apres)}
                      </strong>
                    </td>

                    <td style={{ padding: 15 }}>
                      <span style={{ color: C.secondaire }}>
                        {formatGo(op.quota_avant)}
                      </span>

                      {" → "}

                      <strong style={{ color: C.vert }}>
                        {formatGo(op.quota_apres)}
                      </strong>
                    </td>

                    <td style={{ padding: 15 }}>
                      {formatDate(op.expiration_apres)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!chargement && operationsFiltrees.length === 0 && (
          <div
            style={{
              textAlign: "center",
              padding: 35,
              color: C.secondaire
            }}
          >
            Aucune opération trouvée.
          </div>
        )}
      </div>

      {/* INFORMATION */}

      <div
        style={{
          marginTop: 20,
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          color: C.secondaire,
          fontSize: 12
        }}
      >
        <span>
          Historique SQLite réel — 200 dernières opérations
          maximum. Les statistiques et exports portent sur
          les opérations chargées et filtrées.
        </span>

        <span>
          {actualisation
            ? `Actualisé à ${actualisation.toLocaleTimeString("fr-FR")}`
            : "En attente"}
        </span>
      </div>
    </div>
  );
}