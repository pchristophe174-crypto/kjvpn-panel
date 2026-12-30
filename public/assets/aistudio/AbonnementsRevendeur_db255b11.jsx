import { nombreGo } from "./formatGo.js";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useServicesClients, PastillesServices } from "./ServicesClientsRevendeur.jsx";
const API = "http://localhost:3001/api/revendeur/abonnements";

const couleurs = {
  fond: "#080b17",
  carte: "#11172a",
  bordure: "#27314d",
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
    background: couleurs.carte,
    border: `1px solid ${couleurs.bordure}`,
    borderRadius: 18,
    padding: 20
  },

  bouton: {
    background: `linear-gradient(135deg, ${couleurs.violet}, #2563eb)`,
    color: "white",
    border: "none",
    borderRadius: 10,
    padding: "11px 16px",
    cursor: "pointer",
    fontWeight: 700
  },

  champ: {
    background: "#090e1d",
    border: `1px solid ${couleurs.bordure}`,
    borderRadius: 10,
    padding: "12px 14px",
    color: couleurs.texte,
    outline: "none"
  }
};

const statuts = {
  actif: {
    texte: "Actif",
    couleur: couleurs.vert
  },
  expire: {
    texte: "Expiré",
    couleur: couleurs.rouge
  },
  epuise: {
    texte: "Épuisé",
    couleur: couleurs.orange
  },
  suspendu: {
    texte: "Suspendu",
    couleur: couleurs.rouge
  },
  indetermine: {
    texte: "À vérifier",
    couleur: couleurs.secondaire
  }
};

function afficherDate(date) {
  if (!date) return "Non renseignée";

  const valeur = new Date(date);

  if (Number.isNaN(valeur.getTime())) {
    return "Date invalide";
  }

  return valeur.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function afficherGo(nombre) {
  return `${nombreGo(nombre || 0)} Go`;
}

export default function AbonnementsRevendeur({ changerPage }) {
  const [abonnements, setAbonnements] = useState([]);
  const servicesClients = useServicesClients();
  const [statistiques, setStatistiques] = useState(null);

  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("tous");

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [actualise, setActualise] = useState(null);

  const chargerAbonnements = useCallback(async () => {
    setChargement(true);
    setErreur("");

    try {
      const reponse = await fetch(API, {
        credentials: "include"
      });

      const donnees = await reponse.json();

      if (!reponse.ok) {
        throw new Error(
          donnees.erreur || "Erreur de chargement."
        );
      }

      if (
        !donnees.succes ||
        !Array.isArray(donnees.abonnements)
      ) {
        throw new Error("Réponse invalide du serveur.");
      }

      setAbonnements(donnees.abonnements);
      setStatistiques(donnees.statistiques);
      setActualise(new Date());

    } catch (err) {
      setErreur(err.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    chargerAbonnements();
  }, [chargerAbonnements]);

  const abonnementsFiltres = useMemo(() => {
    const terme = recherche.trim().toLowerCase();

    return abonnements.filter((abonnement) => {
      const correspondRecherche =
        !terme ||
        String(abonnement.client_nom || "")
          .toLowerCase()
          .includes(terme) ||
        String(abonnement.client_telephone || "")
          .toLowerCase()
          .includes(terme);

      let correspondFiltre = true;

      if (filtre === "alertes") {
        correspondFiltre =
          abonnement.alerte_quota ||
          abonnement.alerte_expiration;
      } else if (filtre !== "tous") {
        correspondFiltre = abonnement.statut === filtre;
      }

      return correspondRecherche && correspondFiltre;
    });
  }, [abonnements, recherche, filtre]);

  const cartes = [
    {
      titre: "Total abonnements",
      valeur: statistiques?.total ?? 0,
      couleur: couleurs.bleu
    },
    {
      titre: "Actifs",
      valeur: statistiques?.actifs ?? 0,
      couleur: couleurs.vert
    },
    {
      titre: "Expirés",
      valeur: statistiques?.expires ?? 0,
      couleur: couleurs.rouge
    },
    {
      titre: "Épuisés",
      valeur: statistiques?.epuises ?? 0,
      couleur: couleurs.orange
    },
    {
      titre: "Suspendus",
      valeur: statistiques?.suspendus ?? 0,
      couleur: couleurs.violet
    },
    {
      titre: "Alertes",
      valeur:
        (statistiques?.alertes_quota ?? 0) +
        (statistiques?.alertes_expiration ?? 0),
      couleur: couleurs.orange
    }
  ];

  return (
    <div
      style={{
        color: couleurs.texte,
        width: "100%"
      }}
    >
      {/* EN-TETE */}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 15,
          flexWrap: "wrap",
          marginBottom: 25
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: 28,
              fontWeight: 900
            }}
          >
            Mes abonnements
            <span style={{ color: couleurs.violet }}>
              {" "}PRO
            </span>
          </h1>

          <p
            style={{
              color: couleurs.secondaire,
              marginTop: 8
            }}
          >
            Gestion des quotas, expirations et abonnements
            de vos clients.
          </p>
        </div>

        <button
          style={styles.bouton}
          onClick={chargerAbonnements}
          disabled={chargement}
        >
          {chargement ? "Chargement..." : "↻ Actualiser"}
        </button>
      </div>

      {/* ERREUR */}

      {erreur && (
        <div
          style={{
            ...styles.carte,
            borderColor: couleurs.rouge,
            color: couleurs.rouge,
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
            "repeat(auto-fit, minmax(155px, 1fr))",
          gap: 14,
          marginBottom: 25
        }}
      >
        {cartes.map((carte) => (
          <div
            key={carte.titre}
            style={{
              ...styles.carte,
              borderTop: `3px solid ${carte.couleur}`
            }}
          >
            <div
              style={{
                color: couleurs.secondaire,
                fontSize: 12,
                fontWeight: 700
              }}
            >
              {carte.titre}
            </div>

            <div
              style={{
                fontSize: 30,
                fontWeight: 900,
                marginTop: 10,
                color: carte.couleur
              }}
            >
              {carte.valeur}
            </div>
          </div>
        ))}
      </div>

      {/* RECHERCHE ET FILTRES */}

      <div
        style={{
          ...styles.carte,
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 20
        }}
      >
        <input
          style={{
            ...styles.champ,
            flex: "1 1 250px"
          }}
          placeholder="Rechercher un client ou téléphone..."
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />

        <select
          style={{
            ...styles.champ,
            minWidth: 180
          }}
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
        >
          <option value="tous">Tous les abonnements</option>
          <option value="actif">Actifs</option>
          <option value="expire">Expirés</option>
          <option value="epuise">Épuisés</option>
          <option value="suspendu">Suspendus</option>
          <option value="indetermine">À vérifier</option>
          <option value="alertes">Avec alertes</option>
        </select>

        <button
          style={{
            ...styles.bouton,
            background: "#26314b"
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
            padding: "18px 20px",
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
            borderBottom:
              `1px solid ${couleurs.bordure}`
          }}
        >
          <strong>Liste des abonnements</strong>

          <span style={{ color: couleurs.secondaire }}>
            {abonnementsFiltres.length} résultat(s)
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              minWidth: 780
            }}
          >
            <thead>
              <tr
                style={{
                  background: "#0b1020",
                  color: couleurs.secondaire,
                  textAlign: "left"
                }}
              >
                {[
                  "CLIENT",
                  "SERVICES",
                  "QUOTA RESTANT",
                  "EXPIRATION",
                  "STATUT",
                  "ALERTES",
                  "ACTION"
                ].map((titre) => (
                  <th
                    key={titre}
                    style={{
                      padding: 16,
                      fontSize: 11,
                      letterSpacing: 1
                    }}
                  >
                    {titre}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {abonnementsFiltres.map((abonnement) => {
                const statut =
                  statuts[abonnement.statut] ||
                  statuts.indetermine;

                return (
                  <tr
                    key={abonnement.id}
                    style={{
                      borderTop:
                        `1px solid ${couleurs.bordure}`
                    }}
                  >
                    <td style={{ padding: 16 }}>
                      <strong>
                        {abonnement.client_nom}
                      </strong>

                      <div
                        style={{
                          fontSize: 12,
                          color: couleurs.secondaire,
                          marginTop: 5
                        }}
                      >
                        {abonnement.client_telephone ||
                          "Sans téléphone"}
                      </div>
                    </td>

                    <td style={{ padding: 16 }}>
<PastillesServices services={servicesClients.par_abonnement[abonnement.id]} />
</td>

<td style={{ padding: 16 }}>
                      <strong
                        style={{
                          color:
                            abonnement.quota_restant <= 1
                              ? couleurs.orange
                              : couleurs.bleu
                        }}
                      >
                        {afficherGo(
                          abonnement.quota_restant
                        )}
                      </strong>
                    </td>

                    <td style={{ padding: 16 }}>
                      {afficherDate(
                        abonnement.expiration
                      )}

                      <div
                        style={{
                          color: couleurs.secondaire,
                          fontSize: 12,
                          marginTop: 5
                        }}
                      >
                        {abonnement.jours_restants === null
                          ? "Durée inconnue"
                          : `${abonnement.jours_restants} jour(s) restant(s)`}
                      </div>
                    </td>

                    <td style={{ padding: 16 }}>
                      <span
                        style={{
                          background:
                            `${statut.couleur}20`,
                          color: statut.couleur,
                          border:
                            `1px solid ${statut.couleur}55`,
                          padding: "6px 11px",
                          borderRadius: 20,
                          fontSize: 12,
                          fontWeight: 800
                        }}
                      >
                        {statut.texte}
                      </span>
                    </td>

                    <td style={{ padding: 16 }}>
                      {abonnement.alerte_quota && (
                        <div
                          style={{
                            color: couleurs.orange,
                            fontSize: 12
                          }}
                        >
                          ⚠ Quota faible
                        </div>
                      )}

                      {abonnement.alerte_expiration && (
                        <div
                          style={{
                            color: couleurs.orange,
                            fontSize: 12
                          }}
                        >
                          ⚠ Expiration proche
                        </div>
                      )}

                      {!abonnement.alerte_quota &&
                        !abonnement.alerte_expiration && (
                          <span
                            style={{
                              color: couleurs.secondaire,
                              fontSize: 12
                            }}
                          >
                            Aucune
                          </span>
                        )}
                    </td>

                    <td style={{ padding: 16 }}>
                      <button
                        style={{
                          ...styles.bouton,
                          padding: "9px 12px",
                          fontSize: 12
                        }}
                        onClick={() =>
                          changerPage?.(
                            "Distribuer des Go"
                          )
                        }
                      >
                        + Recharger
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!chargement &&
          abonnementsFiltres.length === 0 && (
            <div
              style={{
                padding: 35,
                textAlign: "center",
                color: couleurs.secondaire
              }}
            >
              Aucun abonnement trouvé.
            </div>
          )}
      </div>

      {/* BAS DE PAGE */}

      <div
        style={{
          marginTop: 20,
          color: couleurs.secondaire,
          fontSize: 12,
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10
        }}
      >
        <span>
          Données des abonnements enregistrées dans KJVPN.
          La consommation VPN réelle sera intégrée ultérieurement.
        </span>

        <span>
          {actualise
            ? `Actualisé à ${actualise.toLocaleTimeString("fr-FR")}`
            : "En attente d'actualisation"}
        </span>
      </div>
    </div>
  );
}