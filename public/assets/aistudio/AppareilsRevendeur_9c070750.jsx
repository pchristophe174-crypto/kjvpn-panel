import { useCallback, useEffect, useMemo, useState } from "react";

const BASE = "http://localhost:3001/api/revendeur";

const C = {
  carte: "#11172a",
  fond: "#080b17",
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
    padding: 20,
    marginBottom: 20
  },

  champ: {
    width: "100%",
    boxSizing: "border-box",
    background: "#090e1d",
    color: C.texte,
    border: `1px solid ${C.bordure}`,
    borderRadius: 10,
    padding: "12px 14px"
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

async function api(chemin, options = {}) {
  const reponse = await fetch(`${BASE}${chemin}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  const texte = await reponse.text();

  let donnees;

  try {
    donnees = texte ? JSON.parse(texte) : {};
  } catch {
    throw new Error("Réponse invalide du serveur.");
  }

  if (!reponse.ok) {
    throw new Error(
      donnees.erreur || "Erreur de communication."
    );
  }

  return donnees;
}

function formatDate(valeur) {
  if (!valeur) return "—";

  const date = new Date(
    String(valeur).replace(" ", "T")
  );

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function Badge({ statut }) {
  const autorise = statut === "autorise";
  const couleur = autorise ? C.vert : C.rouge;

  return (
    <span
      style={{
        color: couleur,
        background: `${couleur}20`,
        border: `1px solid ${couleur}55`,
        borderRadius: 20,
        padding: "6px 11px",
        fontSize: 12,
        fontWeight: 800
      }}
    >
      {autorise ? "Autorisé" : "Bloqué"}
    </span>
  );
}

export default function AppareilsRevendeur() {
  const [appareils, setAppareils] = useState([]);
  const [clients, setClients] = useState([]);

  const [chargement, setChargement] = useState(true);
  const [operation, setOperation] = useState(false);

  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");

  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("tous");

  const [clientId, setClientId] = useState("");
  const [nom, setNom] = useState("");
  const [identifiant, setIdentifiant] = useState("");

  const [modification, setModification] = useState(null);

  const charger = useCallback(async () => {
    setChargement(true);

    try {
      const [listeAppareils, listeClients] = await Promise.all([
        api("/appareils"),
        api("/clients")
      ]);

      if (
        !Array.isArray(listeAppareils) ||
        !Array.isArray(listeClients)
      ) {
        throw new Error("Réponse invalide du serveur.");
      }

      setAppareils(listeAppareils);
      setClients(listeClients);
      setErreur("");

    } catch (err) {
      setErreur(err.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  async function creerAppareil(e) {
    e.preventDefault();

    if (operation) return;

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api("/appareils", {
        method: "POST",
        body: JSON.stringify({
          client_id: clientId,
          nom,
          identifiant
        })
      });

      setNom("");
      setIdentifiant("");
      setMessage("Appareil enregistré avec succès.");

      await charger();

    } catch (err) {
      setErreur(err.message);
    } finally {
      setOperation(false);
    }
  }

  async function modifierAppareil(e) {
    e.preventDefault();

    if (!modification || operation) return;

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api(`/appareils/${modification.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nom: modification.nom,
          identifiant: modification.identifiant,
          statut: modification.statut
        })
      });

      setModification(null);
      setMessage("Appareil modifié avec succès.");

      await charger();

    } catch (err) {
      setErreur(err.message);
    } finally {
      setOperation(false);
    }
  }

  async function changerStatut(appareil) {
    if (operation) return;

    const nouveauStatut =
      appareil.statut === "autorise"
        ? "bloque"
        : "autorise";

    if (
      !window.confirm(
        `${nouveauStatut === "bloque" ? "Bloquer" : "Autoriser"} ` +
        `l'appareil ${appareil.nom} ?`
      )
    ) {
      return;
    }

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api(`/appareils/${appareil.id}`, {
        method: "PUT",
        body: JSON.stringify({
          statut: nouveauStatut
        })
      });

      setMessage("Statut de l'appareil mis à jour.");

      await charger();

    } catch (err) {
      setErreur(err.message);
    } finally {
      setOperation(false);
    }
  }

  async function supprimerAppareil(appareil) {
    if (operation) return;

    if (
      !window.confirm(
        `Supprimer définitivement l'appareil ${appareil.nom} ?`
      )
    ) {
      return;
    }

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api(`/appareils/${appareil.id}`, {
        method: "DELETE"
      });

      setMessage("Appareil supprimé.");

      await charger();

    } catch (err) {
      setErreur(err.message);
    } finally {
      setOperation(false);
    }
  }

  const appareilsFiltres = useMemo(() => {
    const terme = recherche.trim().toLowerCase();

    return appareils.filter((appareil) => {
      const correspondRecherche =
        !terme ||
        String(appareil.nom || "")
          .toLowerCase()
          .includes(terme) ||
        String(appareil.identifiant || "")
          .toLowerCase()
          .includes(terme) ||
        String(appareil.client_nom || "")
          .toLowerCase()
          .includes(terme);

      const correspondFiltre =
        filtre === "tous" ||
        appareil.statut === filtre;

      return correspondRecherche && correspondFiltre;
    });
  }, [appareils, recherche, filtre]);

  const statistiques = {
    total: appareils.length,
    autorises: appareils.filter(
      (a) => a.statut === "autorise"
    ).length,
    bloques: appareils.filter(
      (a) => a.statut === "bloque"
    ).length
  };

  const clientsActifs = clients.filter(
    (client) =>
      String(client.statut).toLowerCase() === "actif"
  );

  return (
    <div style={{ color: C.texte }}>

      {/* EN-TETE */}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 15,
          marginBottom: 25
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>
            Gestion des
            <span style={{ color: C.violet }}>
              {" "}Appareils PRO
            </span>
          </h1>

          <p style={{ color: C.secondaire }}>
            Gestion des appareils associés à vos clients VPN.
          </p>
        </div>

        <button
          style={styles.bouton}
          onClick={charger}
          disabled={chargement || operation}
        >
          ↻ Actualiser
        </button>
      </div>

      {/* MESSAGES */}

      {erreur && (
        <div
          role="alert"
          style={{
            ...styles.carte,
            borderColor: C.rouge,
            color: C.rouge
          }}
        >
          {erreur}
        </div>
      )}

      {message && (
        <div
          style={{
            ...styles.carte,
            borderColor: C.vert,
            color: C.vert
          }}
        >
          {message}
        </div>
      )}

      {/* STATISTIQUES */}

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 15,
          marginBottom: 25
        }}
      >
        {[
          ["Total appareils", statistiques.total, C.bleu],
          ["Autorisés", statistiques.autorises, C.vert],
          ["Bloqués", statistiques.bloques, C.rouge]
        ].map(([titre, valeur, couleur]) => (
          <div
            key={titre}
            style={{
              ...styles.carte,
              borderTop: `3px solid ${couleur}`,
              marginBottom: 0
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
                color: couleur,
                fontWeight: 900,
                fontSize: 30,
                marginTop: 10
              }}
            >
              {valeur}
            </div>
          </div>
        ))}
      </div>

      {/* FORMULAIRE CREATION */}

      <div style={styles.carte}>
        <h2 style={{ marginTop: 0 }}>
          + Enregistrer un appareil
        </h2>

        <form onSubmit={creerAppareil}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 15
            }}
          >
            <label>
              Client
              <select
                style={styles.champ}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                required
              >
                <option value="">Sélectionner un client</option>

                {clientsActifs.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.nom}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Nom de l'appareil
              <input
                style={styles.champ}
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="Ex : Samsung Galaxy A15"
                maxLength={100}
                required
              />
            </label>

            <label>
              Identifiant de l'appareil
              <input
                style={styles.champ}
                value={identifiant}
                onChange={(e) =>
                  setIdentifiant(e.target.value)
                }
                placeholder="Ex : KJ-ANDROID-001"
                maxLength={150}
                required
              />
            </label>
          </div>

          <button
            type="submit"
            style={{
              ...styles.bouton,
              marginTop: 20
            }}
            disabled={operation || clientsActifs.length === 0}
          >
            {operation
              ? "Enregistrement..."
              : "+ Ajouter l'appareil"}
          </button>
        </form>
      </div>

      {/* RECHERCHE ET FILTRES */}

      <div
        style={{
          ...styles.carte,
          display: "flex",
          gap: 12,
          flexWrap: "wrap"
        }}
      >
        <input
          style={{
            ...styles.champ,
            flex: "1 1 240px"
          }}
          placeholder="Rechercher appareil, identifiant ou client..."
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />

        <select
          style={{
            ...styles.champ,
            width: "auto"
          }}
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
        >
          <option value="tous">Tous les appareils</option>
          <option value="autorise">Autorisés</option>
          <option value="bloque">Bloqués</option>
        </select>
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
          <strong>Répertoire des appareils</strong>

          <span style={{ color: C.secondaire }}>
            {appareilsFiltres.length} résultat(s)
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 900,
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
                  "APPAREIL",
                  "IDENTIFIANT",
                  "CLIENT",
                  "STATUT",
                  "DATE",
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
              {appareilsFiltres.map((appareil) => (
                <tr
                  key={appareil.id}
                  style={{
                    borderTop: `1px solid ${C.bordure}`
                  }}
                >
                  <td style={{ padding: 15 }}>
                    <strong>{appareil.nom}</strong>
                  </td>

                  <td
                    style={{
                      padding: 15,
                      color: C.bleu,
                      fontSize: 12
                    }}
                  >
                    {appareil.identifiant}
                  </td>

                  <td style={{ padding: 15 }}>
                    {appareil.client_nom}
                  </td>

                  <td style={{ padding: 15 }}>
                    <Badge statut={appareil.statut} />
                  </td>

                  <td style={{ padding: 15 }}>
                    {formatDate(appareil.date_creation)}
                  </td>

                  <td style={{ padding: 15 }}>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap"
                      }}
                    >
                      <button
                        style={styles.bouton}
                        disabled={operation}
                        onClick={() =>
                          setModification({ ...appareil })
                        }
                      >
                        Modifier
                      </button>

                      <button
                        style={{
                          ...styles.bouton,
                          background:
                            appareil.statut === "autorise"
                              ? "#7f1d1d"
                              : "#166534"
                        }}
                        disabled={operation}
                        onClick={() =>
                          changerStatut(appareil)
                        }
                      >
                        {appareil.statut === "autorise"
                          ? "Bloquer"
                          : "Autoriser"}
                      </button>

                      <button
                        style={{
                          ...styles.bouton,
                          background: "#451a1a"
                        }}
                        disabled={operation}
                        onClick={() =>
                          supprimerAppareil(appareil)
                        }
                      >
                        Supprimer
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!chargement &&
          appareilsFiltres.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: 35,
                color: C.secondaire
              }}
            >
              Aucun appareil trouvé.
            </div>
          )}
      </div>

      {/* MODIFICATION */}

      {modification && (
        <div
          style={{
            ...styles.carte,
            borderColor: C.violet
          }}
        >
          <h2>Modifier l'appareil</h2>

          <form onSubmit={modifierAppareil}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 15
              }}
            >
              <label>
                Nom
                <input
                  style={styles.champ}
                  value={modification.nom}
                  onChange={(e) =>
                    setModification({
                      ...modification,
                      nom: e.target.value
                    })
                  }
                  required
                />
              </label>

              <label>
                Identifiant
                <input
                  style={styles.champ}
                  value={modification.identifiant}
                  onChange={(e) =>
                    setModification({
                      ...modification,
                      identifiant: e.target.value
                    })
                  }
                  required
                />
              </label>

              <label>
                Statut
                <select
                  style={styles.champ}
                  value={modification.statut}
                  onChange={(e) =>
                    setModification({
                      ...modification,
                      statut: e.target.value
                    })
                  }
                >
                  <option value="autorise">Autorisé</option>
                  <option value="bloque">Bloqué</option>
                </select>
              </label>
            </div>

            <div
              style={{
                display: "flex",
                gap: 12,
                marginTop: 20
              }}
            >
              <button
                type="submit"
                style={styles.bouton}
                disabled={operation}
              >
                Enregistrer
              </button>

              <button
                type="button"
                style={{
                  ...styles.bouton,
                  background: "#29344d"
                }}
                onClick={() => setModification(null)}
              >
                Annuler
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INFORMATION */}

      <p
        style={{
          color: C.secondaire,
          fontSize: 12,
          marginTop: 20
        }}
      >
        Les appareils sont enregistrés dans SQLite.
        Leur autorisation reste administrative jusqu'à
        l'intégration des véritables serveurs VPN.
      </p>
    </div>
  );
}