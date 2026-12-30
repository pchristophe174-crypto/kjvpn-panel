import { nombreGo } from "./formatGo.js";
import { useCallback, useEffect, useMemo, useState } from "react";

const BASE = "http://localhost:3001";

const API = {
  clients: `${BASE}/api/revendeur/clients`,
  abonnements: `${BASE}/api/revendeur/abonnements`,
  historique: `${BASE}/api/revendeur/distribution/historique`
};

const C = {
  fond: "#080b17",
  carte: "#11172a",
  bordure: "#293653",
  violet: "#a855f7",
  bleu: "#38bdf8",
  vert: "#22c55e",
  orange: "#fb923c",
  rouge: "#f87171",
  texte: "#f1f5f9",
  secondaire: "#94a3b8"
};

const styles = {
  carte: {
    background: C.carte,
    border: `1px solid ${C.bordure}`,
    borderRadius: 18,
    padding: 20
  },

  champ: {
    background: "#090e1d",
    color: C.texte,
    border: `1px solid ${C.bordure}`,
    borderRadius: 10,
    padding: "12px 14px",
    outline: "none"
  },

  bouton: {
    background: `linear-gradient(135deg, ${C.violet}, #2563eb)`,
    color: "#fff",
    border: "none",
    borderRadius: 10,
    padding: "10px 15px",
    fontWeight: 800,
    cursor: "pointer"
  }
};

function formatGo(valeur) {
  return `${nombreGo(valeur || 0)} Go`;
}

function formatDate(valeur) {
  if (!valeur) return "Non renseignée";

  const date = new Date(
    String(valeur).replace(" ", "T")
  );

  if (Number.isNaN(date.getTime())) {
    return "Date invalide";
  }

  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function badge(statut) {
  const valeur = String(statut || "").toLowerCase();

  const correspondances = {
    actif: ["Actif", C.vert],
    expire: ["Expiré", C.rouge],
    epuise: ["Épuisé", C.orange],
    suspendu: ["Suspendu", C.rouge],
    indetermine: ["À vérifier", C.secondaire]
  };

  const [texte, couleur] =
    correspondances[valeur] || [
      statut || "Inconnu",
      C.secondaire
    ];

  return (
    <span
      style={{
        background: `${couleur}20`,
        color: couleur,
        border: `1px solid ${couleur}55`,
        borderRadius: 20,
        padding: "6px 10px",
        fontSize: 12,
        fontWeight: 800
      }}
    >
      {texte}
    </span>
  );
}

async function recupererJSON(url, signal) {
  const reponse = await fetch(url, {
    credentials: "include",
    signal
  });

  const donnees = await reponse.json();

  if (!reponse.ok) {
    throw new Error(
      donnees.erreur || "Erreur de communication."
    );
  }

  return donnees;
}

function exporterClientsCSV(clients) {
  const colonnes = [
    "ID client",
    "Nom",
    "Telephone",
    "Statut client",
    "Quota restant Go",
    "Expiration",
    "Statut abonnement",
    "Nombre distributions"
  ];

  const nettoyer = (valeur) => {
    const texte = String(valeur ?? "");

    return `"${texte.replace(/"/g, '""')}"`;
  };

  const lignes = clients.map((client) => [
    client.id,
    client.nom,
    client.telephone,
    client.statut,
    client.abonnement?.quota_restant ?? "",
    client.abonnement?.expiration ?? "",
    client.abonnement?.statut ?? "Sans abonnement",
    client.operations.length
  ]);

  const csv = [
    colonnes.map(nettoyer).join(";"),
    ...lignes.map((ligne) =>
      ligne.map(nettoyer).join(";")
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
    `KJVPN-clients-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

  document.body.appendChild(lien);
  lien.click();
  lien.remove();

  URL.revokeObjectURL(url);
}

export default function ClientsRevendeurPRO({
  changerPage
}) {
  const [clients, setClients] = useState([]);
  const [abonnements, setAbonnements] = useState([]);
  const [historique, setHistorique] = useState([]);

  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("tous");
  const [clientSelectionne, setClientSelectionne] =
    useState(null);

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const charger = useCallback(async (signal) => {
    setChargement(true);
    setErreur("");

    try {
      const [listeClients, resultatAbonnements, listeHistorique] =
        await Promise.all([
          recupererJSON(API.clients, signal),
          recupererJSON(API.abonnements, signal),
          recupererJSON(API.historique, signal)
        ]);

      if (
        !Array.isArray(listeClients) ||
        !Array.isArray(resultatAbonnements.abonnements) ||
        !Array.isArray(listeHistorique)
      ) {
        throw new Error("Réponse invalide du serveur.");
      }

      setClients(listeClients);
      setAbonnements(resultatAbonnements.abonnements);
      setHistorique(listeHistorique);

    } catch (err) {
      if (err.name !== "AbortError") {
        setErreur(err.message);
      }
    } finally {
      if (!signal?.aborted) {
        setChargement(false);
      }
    }
  }, []);

  useEffect(() => {
    const controleur = new AbortController();

    charger(controleur.signal);

    return () => controleur.abort();
  }, [charger]);

  const clientsEnrichis = useMemo(() => {
    const indexAbonnements = new Map(
      abonnements.map((abonnement) => [
        abonnement.client_id,
        abonnement
      ])
    );

    const indexHistorique = new Map();

    for (const operation of historique) {
      const liste =
        indexHistorique.get(operation.client_id) || [];

      liste.push(operation);

      indexHistorique.set(operation.client_id, liste);
    }

    return clients.map((client) => ({
      ...client,
      abonnement:
        indexAbonnements.get(client.id) || null,
      operations:
        indexHistorique.get(client.id) || []
    }));
  }, [clients, abonnements, historique]);

  const clientsFiltres = useMemo(() => {
    const terme = recherche.trim().toLowerCase();

    return clientsEnrichis.filter((client) => {
      const correspondRecherche =
        !terme ||
        String(client.nom || "")
          .toLowerCase()
          .includes(terme) ||
        String(client.telephone || "")
          .toLowerCase()
          .includes(terme);

      if (!correspondRecherche) return false;

      if (filtre === "actifs") {
        return (
          String(client.statut).toLowerCase() === "actif"
        );
      }

      if (filtre === "suspendus") {
        return (
          String(client.statut).toLowerCase() === "suspendu"
        );
      }

      if (filtre === "avec_abonnement") {
        return Boolean(client.abonnement);
      }

      if (filtre === "sans_abonnement") {
        return !client.abonnement;
      }

      if (filtre === "alertes") {
        return (
          client.abonnement?.alerte_quota ||
          client.abonnement?.alerte_expiration
        );
      }

      return true;
    });
  }, [clientsEnrichis, recherche, filtre]);

  const statistiques = useMemo(() => ({
    total: clientsEnrichis.length,

    actifs: clientsEnrichis.filter(
      (client) =>
        String(client.statut).toLowerCase() === "actif"
    ).length,

    avecAbonnement: clientsEnrichis.filter(
      (client) => Boolean(client.abonnement)
    ).length,

    alertes: clientsEnrichis.filter(
      (client) =>
        client.abonnement?.alerte_quota ||
        client.abonnement?.alerte_expiration
    ).length
  }), [clientsEnrichis]);

  const selection = clientsEnrichis.find(
    (client) => client.id === clientSelectionne
  );

  return (
    <div style={{ color: C.texte }}>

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
            Gestion des
            <span style={{ color: C.violet }}>
              {" "}Clients PRO
            </span>
          </h1>

          <p style={{ color: C.secondaire }}>
            Clients, abonnements, quotas et distributions.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap"
          }}
        >
          <button
            style={styles.bouton}
            onClick={() => charger()}
            disabled={chargement}
          >
            ↻ Actualiser
          </button>

          <button
            style={{
              ...styles.bouton,
              background: "#17344a"
            }}
            onClick={() =>
              exporterClientsCSV(clientsFiltres)
            }
            disabled={clientsFiltres.length === 0}
          >
            ↓ Export CSV
          </button>
        </div>
      </div>

      {/* ERREUR */}

      {erreur && (
        <div
          style={{
            ...styles.carte,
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
            "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 14,
          marginBottom: 24
        }}
      >
        {[
          ["Total clients", statistiques.total, C.bleu],
          ["Clients actifs", statistiques.actifs, C.vert],
          [
            "Avec abonnement",
            statistiques.avecAbonnement,
            C.violet
          ],
          ["Alertes", statistiques.alertes, C.orange]
        ].map(([titre, valeur, couleur]) => (
          <div
            key={titre}
            style={{
              ...styles.carte,
              borderTop: `3px solid ${couleur}`
            }}
          >
            <div
              style={{
                color: C.secondaire,
                fontSize: 12
              }}
            >
              {titre}
            </div>

            <div
              style={{
                fontSize: 30,
                fontWeight: 900,
                color: couleur,
                marginTop: 10
              }}
            >
              {valeur}
            </div>
          </div>
        ))}
      </div>

      {/* FILTRES */}

      <div
        style={{
          ...styles.carte,
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20
        }}
      >
        <input
          style={{
            ...styles.champ,
            flex: "1 1 250px"
          }}
          placeholder="Rechercher nom ou téléphone..."
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />

        <select
          style={styles.champ}
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
        >
          <option value="tous">Tous les clients</option>
          <option value="actifs">Clients actifs</option>
          <option value="suspendus">Clients suspendus</option>
          <option value="avec_abonnement">Avec abonnement</option>
          <option value="sans_abonnement">Sans abonnement</option>
          <option value="alertes">Avec alertes</option>
        </select>

        <button
          style={{
            ...styles.bouton,
            background: "#29344d"
          }}
          onClick={() => {
            setRecherche("");
            setFiltre("tous");
          }}
        >
          Réinitialiser
        </button>
      </div>

      {/* TABLEAU */}

      <div
        style={{
          ...styles.carte,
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
            gap: 10
          }}
        >
          <strong>Répertoire des clients</strong>

          <span style={{ color: C.secondaire }}>
            {clientsFiltres.length} résultat(s)
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 850,
              borderCollapse: "collapse"
            }}
          >
            <thead>
              <tr
                style={{
                  background: "#0b1020",
                  color: C.secondaire,
                  textAlign: "left"
                }}
              >
                {[
                  "CLIENT",
                  "STATUT",
                  "QUOTA",
                  "EXPIRATION",
                  "ABONNEMENT",
                  "ACTIONS"
                ].map((titre) => (
                  <th
                    key={titre}
                    style={{
                      padding: 15,
                      fontSize: 11
                    }}
                  >
                    {titre}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {clientsFiltres.map((client) => (
                <tr
                  key={client.id}
                  style={{
                    borderTop: `1px solid ${C.bordure}`
                  }}
                >
                  <td style={{ padding: 15 }}>
                    <strong>{client.nom}</strong>

                    <div
                      style={{
                        fontSize: 12,
                        color: C.secondaire,
                        marginTop: 5
                      }}
                    >
                      {client.telephone || "Sans téléphone"}
                    </div>
                  </td>

                  <td style={{ padding: 15 }}>
                    {badge(client.statut)}
                  </td>

                  <td
                    style={{
                      padding: 15,
                      color: C.bleu,
                      fontWeight: 800
                    }}
                  >
                    {client.abonnement
                      ? formatGo(
                          client.abonnement.quota_restant
                        )
                      : "—"}
                  </td>

                  <td style={{ padding: 15 }}>
                    {client.abonnement
                      ? formatDate(
                          client.abonnement.expiration
                        )
                      : "—"}
                  </td>

                  <td style={{ padding: 15 }}>
                    {client.abonnement
                      ? badge(client.abonnement.statut)
                      : "Aucun"}
                  </td>

                  <td style={{ padding: 15 }}>
                    <button
                      style={styles.bouton}
                      onClick={() =>
                        setClientSelectionne(client.id)
                      }
                    >
                      Voir fiche
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!chargement && clientsFiltres.length === 0 && (
          <div
            style={{
              padding: 35,
              textAlign: "center",
              color: C.secondaire
            }}
          >
            Aucun client trouvé.
          </div>
        )}
      </div>

      {/* FICHE CLIENT */}

      {selection && (
        <div
          style={{
            ...styles.carte,
            marginTop: 24,
            borderColor: C.violet
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12
            }}
          >
            <h2 style={{ margin: 0 }}>
              Fiche : {selection.nom}
            </h2>

            <button
              style={{
                ...styles.bouton,
                background: "#29344d"
              }}
              onClick={() => setClientSelectionne(null)}
            >
              Fermer
            </button>
          </div>

          <div
            style={{
              marginTop: 20,
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(200px, 1fr))",
              gap: 15
            }}
          >
            <div>
              <div style={{ color: C.secondaire }}>
                Téléphone
              </div>
              <strong>
                {selection.telephone || "Non renseigné"}
              </strong>
            </div>

            <div>
              <div style={{ color: C.secondaire }}>
                Statut client
              </div>
              {badge(selection.statut)}
            </div>

            <div>
              <div style={{ color: C.secondaire }}>
                Date de création
              </div>
              <strong>
                {formatDate(selection.date_creation)}
              </strong>
            </div>

            <div>
              <div style={{ color: C.secondaire }}>
                Quota restant
              </div>
              <strong style={{ color: C.bleu }}>
                {selection.abonnement
                  ? formatGo(
                      selection.abonnement.quota_restant
                    )
                  : "Sans abonnement"}
              </strong>
            </div>

            <div>
              <div style={{ color: C.secondaire }}>
                Expiration
              </div>
              <strong>
                {selection.abonnement
                  ? formatDate(
                      selection.abonnement.expiration
                    )
                  : "—"}
              </strong>
            </div>

            <div>
              <div style={{ color: C.secondaire }}>
                Statut abonnement
              </div>
              {selection.abonnement
                ? badge(selection.abonnement.statut)
                : "Aucun"}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
              marginTop: 24
            }}
          >
            <button
              style={styles.bouton}
              onClick={() =>
                changerPage?.("Distribuer des Go")
              }
            >
              + Distribuer / Recharger
            </button>

            <button
              style={{
                ...styles.bouton,
                background: "#17344a"
              }}
              onClick={() =>
                changerPage?.("Mes abonnements")
              }
            >
              Voir les abonnements
            </button>
          </div>

          {/* HISTORIQUE INDIVIDUEL */}

          <h3 style={{ marginTop: 28 }}>
            Dernières distributions du client
          </h3>

          {selection.operations.length === 0 ? (
            <p style={{ color: C.secondaire }}>
              Aucune distribution trouvée dans les
              200 dernières opérations chargées.
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  minWidth: 650,
                  borderCollapse: "collapse"
                }}
              >
                <thead>
                  <tr
                    style={{
                      textAlign: "left",
                      color: C.secondaire
                    }}
                  >
                    {[
                      "DATE",
                      "TYPE",
                      "GO",
                      "DURÉE",
                      "STOCK APRÈS"
                    ].map((titre) => (
                      <th
                        key={titre}
                        style={{ padding: 12 }}
                      >
                        {titre}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {selection.operations.map((op) => (
                    <tr
                      key={op.id}
                      style={{
                        borderTop:
                          `1px solid ${C.bordure}`
                      }}
                    >
                      <td style={{ padding: 12 }}>
                        {formatDate(op.date_creation)}
                      </td>

                      <td style={{ padding: 12 }}>
                        {op.type}
                      </td>

                      <td
                        style={{
                          padding: 12,
                          color: C.bleu
                        }}
                      >
                        +{formatGo(op.quantite_go)}
                      </td>

                      <td style={{ padding: 12 }}>
                        {op.duree_jours} jours
                      </td>

                      <td style={{ padding: 12 }}>
                        {formatGo(op.stock_apres)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* NOTE */}

      <p
        style={{
          marginTop: 20,
          color: C.secondaire,
          fontSize: 12
        }}
      >
        Données réelles KJVPN SQLite. Historique individuel
        limité aux 200 dernières distributions chargées.
        La consommation VPN réelle sera intégrée en V6.
      </p>
    </div>
  );
}