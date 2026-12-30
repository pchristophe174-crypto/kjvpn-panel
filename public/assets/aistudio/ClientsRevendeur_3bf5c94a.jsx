import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:3001/api/revendeur/clients";
const API_GESTION = "http://localhost:3001/api/revendeur/gestion-clients";

const styles = {
  carte: {
    background: "#111629",
    border: "1px solid rgba(139,92,246,0.3)",
    borderRadius: 18,
    padding: 24,
    marginBottom: 22
  },
  champ: {
    width: "100%",
    padding: 12,
    marginTop: 7,
    borderRadius: 10,
    border: "1px solid rgba(139,92,246,0.4)",
    background: "#080d1c",
    color: "white",
    boxSizing: "border-box"
  },
  bouton: {
    padding: "11px 16px",
    borderRadius: 10,
    border: "1px solid #6653b5",
    background: "linear-gradient(90deg,#7138d8,#2563eb)",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold"
  }
};

function estActif(statut) {
  return String(statut || "").toLowerCase() === "actif";
}

function formaterGo(valeur) {
  return (Number(valeur) || 0).toLocaleString("fr-FR", {
    maximumFractionDigits: 3
  });
}

async function appelerServeur(base, url = "", options = {}) {
  const reponse = await fetch(`${base}${url}`, {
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
      donnees.erreur || "Erreur de communication avec le serveur."
    );
  }

  return donnees;
}

const api = (url, options) => appelerServeur(API, url, options);
const apiGestion = (url, options) =>
  appelerServeur(API_GESTION, url, options);

export default function ClientsRevendeur() {
  const [clients, setClients] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [operation, setOperation] = useState(false);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");

  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");

  const [clientEnModification, setClientEnModification] = useState(null);

  // Fenêtre « Retirer l'abonnement » / « Supprimer le client »
  const [gestion, setGestion] = useState(null);

  const chargerClients = useCallback(async () => {
    setChargement(true);

    try {
      const donnees = await api();

      setClients(donnees);
      setErreur("");
    } catch (error) {
      setErreur(error.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    chargerClients();
  }, [chargerClients]);

  async function creerClient(e) {
    e.preventDefault();

    if (operation) return;

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api("", {
        method: "POST",
        body: JSON.stringify({
          nom: nom.trim(),
          telephone: telephone.trim()
        })
      });

      setNom("");
      setTelephone("");

      setMessage("Client créé avec succès.");

      await chargerClients();
    } catch (error) {
      setErreur(error.message);
    } finally {
      setOperation(false);
    }
  }

  async function modifierClient(e) {
    e.preventDefault();

    if (!clientEnModification || operation) return;

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api(`/${clientEnModification.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nom: clientEnModification.nom,
          telephone: clientEnModification.telephone,
          statut: clientEnModification.statut
        })
      });

      setClientEnModification(null);
      setMessage("Client modifié avec succès.");

      await chargerClients();
    } catch (error) {
      setErreur(error.message);
    } finally {
      setOperation(false);
    }
  }

  async function changerStatut(client) {
    if (operation) return;

    const statut = estActif(client.statut) ? "suspendu" : "actif";

    if (
      !window.confirm(
        `Confirmer le changement de statut de ${client.nom} ?`
      )
    ) {
      return;
    }

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api(`/${client.id}`, {
        method: "PUT",
        body: JSON.stringify({
          statut
        })
      });

      setMessage("Statut du client modifié.");

      await chargerClients();
    } catch (error) {
      setErreur(error.message);
    } finally {
      setOperation(false);
    }
  }

  async function ouvrirGestion(mode, client) {
    if (operation) return;

    setErreur("");
    setMessage("");
    setGestion({
      mode,
      client,
      apercu: null,
      chargement: true,
      recuperer: false,
      note: "",
      erreur: ""
    });

    try {
      const apercu = await apiGestion(`/${client.id}/apercu`);

      setGestion((actuel) =>
        actuel && actuel.client.id === client.id
          ? {
              ...actuel,
              apercu,
              chargement: false,
              recuperer: Number(apercu.go_recuperables) > 0
            }
          : actuel
      );
    } catch (error) {
      setGestion((actuel) =>
        actuel
          ? { ...actuel, chargement: false, erreur: error.message }
          : actuel
      );
    }
  }

  function fermerGestion() {
    if (operation) return;
    setGestion(null);
  }

  async function confirmerGestion() {
    if (!gestion || !gestion.apercu || operation) return;

    setOperation(true);
    setGestion((actuel) => (actuel ? { ...actuel, erreur: "" } : actuel));

    const route =
      gestion.mode === "client" ? "supprimer" : "retirer-abonnement";

    try {
      const resultat = await apiGestion(`/${gestion.client.id}/${route}`, {
        method: "POST",
        body: JSON.stringify({
          recuperer_go: gestion.recuperer === true,
          note: gestion.note.trim()
        })
      });

      setGestion(null);
      setMessage(resultat.message || "Opération effectuée.");

      await chargerClients();
    } catch (error) {
      setGestion((actuel) =>
        actuel ? { ...actuel, erreur: error.message } : actuel
      );
    } finally {
      setOperation(false);
    }
  }

  function FenetreGestion() {
    if (!gestion) return null;

    const { mode, client, apercu } = gestion;
    const supprimerTout = mode === "client";
    const recuperables = apercu ? Number(apercu.go_recuperables) || 0 : 0;
    const sansAbonnement =
      apercu && !apercu.abonnement && mode === "abonnement";

    return (
      <div
        onClick={fermerGestion}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(2,6,23,0.8)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          zIndex: 1000
        }}
      >
        <div
          role="dialog"
          onClick={(e) => e.stopPropagation()}
          style={{
            ...styles.carte,
            marginBottom: 0,
            width: "100%",
            maxWidth: 520,
            maxHeight: "90vh",
            overflowY: "auto",
            border: "1px solid rgba(0,183,255,0.5)"
          }}
        >
          <h2 style={{ marginTop: 0 }}>
            {supprimerTout
              ? "Supprimer le client"
              : "Retirer l'abonnement"}
          </h2>

          <p style={{ color: "#cbd5e1" }}>
            Client : <strong>{client.nom}</strong>
          </p>

          {gestion.chargement && <p>Calcul en cours...</p>}

          {gestion.erreur && (
            <div
              role="alert"
              style={{
                background: "#451a24",
                color: "#fecaca",
                borderRadius: 10,
                padding: 12,
                marginBottom: 14
              }}
            >
              {gestion.erreur}
            </div>
          )}

          {apercu && (
            <>
              <div
                style={{
                  background: "#080d1c",
                  border: "1px solid rgba(139,92,246,0.3)",
                  borderRadius: 12,
                  padding: 14,
                  marginBottom: 14,
                  lineHeight: 1.8
                }}
              >
                <div>
                  Go restants du client :{" "}
                  <strong style={{ color: "#22d3ee" }}>
                    {apercu.abonnement
                      ? formaterGo(apercu.abonnement.quota_restant) + " Go"
                      : "aucun abonnement"}
                  </strong>
                </div>
                <div>
                  Ton stock actuel :{" "}
                  <strong>{formaterGo(apercu.stock_actuel)} Go</strong>
                </div>
                {supprimerTout && (
                  <div>
                    Appareils supprimés avec lui :{" "}
                    <strong>{apercu.nb_appareils}</strong>
                  </div>
                )}
              </div>

              <p style={{ color: "#fbbf24", marginTop: 0 }}>
                {supprimerTout
                  ? "Le client, son abonnement, ses appareils et ses jetons seront supprimés. Cette action est définitive."
                  : "L'abonnement du client sera supprimé. Le client reste dans ta liste."}
              </p>

              {!sansAbonnement && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    padding: 12,
                    borderRadius: 12,
                    border: "1px solid rgba(34,211,238,0.4)",
                    background: "rgba(34,211,238,0.06)",
                    opacity: recuperables > 0 ? 1 : 0.55,
                    cursor: recuperables > 0 ? "pointer" : "not-allowed"
                  }}
                >
                  <input
                    type="checkbox"
                    checked={gestion.recuperer && recuperables > 0}
                    disabled={recuperables <= 0 || operation}
                    onChange={(e) =>
                      setGestion({ ...gestion, recuperer: e.target.checked })
                    }
                    style={{ marginTop: 4 }}
                  />
                  <span>
                    Remettre les Go restants dans mon stock{" "}
                    <strong style={{ color: "#22d3ee" }}>
                      ({formaterGo(recuperables)} Go)
                    </strong>
                    <br />
                    <small style={{ color: "#94a3b8" }}>
                      Décoche cette case si tu ne veux pas récupérer ces Go :
                      ils seront simplement perdus.
                    </small>
                  </span>
                </label>
              )}

              {apercu.raison && (
                <p style={{ color: "#94a3b8", marginBottom: 0 }}>
                  ℹ {apercu.raison}
                </p>
              )}

              {apercu.info && (
                <p style={{ color: "#94a3b8", marginBottom: 0 }}>
                  ℹ {apercu.info}
                </p>
              )}

              {!sansAbonnement && (
                <label style={{ display: "block", marginTop: 14 }}>
                  Note (facultatif)
                  <input
                    style={styles.champ}
                    value={gestion.note}
                    maxLength={200}
                    disabled={operation}
                    placeholder="Ex. client parti, erreur de saisie..."
                    onChange={(e) =>
                      setGestion({ ...gestion, note: e.target.value })
                    }
                  />
                </label>
              )}
            </>
          )}

          <div
            style={{
              display: "flex",
              gap: 10,
              marginTop: 20,
              flexWrap: "wrap"
            }}
          >
            <button
              style={{
                ...styles.bouton,
                background: "#7f1d1d",
                opacity: !apercu || sansAbonnement || operation ? 0.5 : 1
              }}
              disabled={!apercu || sansAbonnement || operation}
              onClick={confirmerGestion}
            >
              {operation
                ? "Patiente..."
                : supprimerTout
                  ? "Supprimer le client"
                  : "Retirer l'abonnement"}
            </button>

            <button
              style={styles.bouton}
              disabled={operation}
              onClick={fermerGestion}
            >
              Annuler
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {FenetreGestion()}

      {erreur && (
        <div
          role="alert"
          style={{
            ...styles.carte,
            background: "#451a24",
            color: "#fecaca"
          }}
        >
          {erreur}
        </div>
      )}

      {message && (
        <div
          role="status"
          style={{
            ...styles.carte,
            background: "#064e3b",
            color: "#a7f3d0"
          }}
        >
          {message}
        </div>
      )}

      <div style={styles.carte}>
        <h2>＋ Ajouter un client</h2>

        <form
          onSubmit={creerClient}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))",
            gap: 15
          }}
        >
          <label>
            Nom du client

            <input
              style={styles.champ}
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              minLength={2}
              maxLength={100}
              required
            />
          </label>

          <label>
            Téléphone

            <input
              style={styles.champ}
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              maxLength={30}
            />
          </label>

          <button
            disabled={operation}
            style={{
              ...styles.bouton,
              alignSelf: "end",
              minHeight: 44
            }}
          >
            {operation ? "Patiente..." : "Créer le client"}
          </button>
        </form>
      </div>

      <div style={styles.carte}>
        <h2>◈ Mes clients ({clients.length})</h2>

        <button
          onClick={chargerClients}
          disabled={chargement || operation}
          style={{
            ...styles.bouton,
            marginBottom: 20
          }}
        >
          ↻ Actualiser
        </button>

        {chargement ? (
          <p>Chargement des clients...</p>
        ) : clients.length === 0 ? (
          <p style={{ color: "#94a3b8" }}>
            Tu n'as pas encore créé de clients.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                minWidth: 650
              }}
            >
              <thead>
                <tr style={{ color: "#38bdf8" }}>
                  <th style={{ padding: 12 }}>CLIENT</th>
                  <th style={{ padding: 12 }}>TÉLÉPHONE</th>
                  <th style={{ padding: 12 }}>STATUT</th>
                  <th style={{ padding: 12 }}>ACTIONS</th>
                </tr>
              </thead>

              <tbody>
                {clients.map((client) => (
                  <tr
                    key={client.id}
                    style={{
                      borderTop: "1px solid rgba(139,92,246,0.25)"
                    }}
                  >
                    <td style={{ padding: 12 }}>{client.nom}</td>

                    <td style={{ padding: 12 }}>
                      {client.telephone || "—"}
                    </td>

                    <td
                      style={{
                        padding: 12,
                        color: estActif(client.statut)
                          ? "#34d399"
                          : "#fb7185"
                      }}
                    >
                      {client.statut}
                    </td>

                    <td style={{ padding: 12 }}>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 8
                        }}
                      >
                        <button
                          style={styles.bouton}
                          disabled={operation}
                          onClick={() =>
                            setClientEnModification({
                              ...client,
                              statut: estActif(client.statut)
                                ? "actif"
                                : "suspendu"
                            })
                          }
                        >
                          Modifier
                        </button>

                        <button
                          style={styles.bouton}
                          disabled={operation}
                          onClick={() => changerStatut(client)}
                        >
                          {estActif(client.statut)
                            ? "Suspendre"
                            : "Réactiver"}
                        </button>

                        <button
                          style={{
                            ...styles.bouton,
                            background: "#92400e",
                            border: "1px solid #b45309"
                          }}
                          disabled={operation}
                          onClick={() => ouvrirGestion("abonnement", client)}
                        >
                          Retirer l'abonnement
                        </button>

                        <button
                          style={{
                            ...styles.bouton,
                            background: "#7f1d1d"
                          }}
                          disabled={operation}
                          onClick={() => ouvrirGestion("client", client)}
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
        )}
      </div>

      {clientEnModification && (
        <div style={styles.carte}>
          <h2>Modifier le client</h2>

          <form
            onSubmit={modifierClient}
            style={{
              display: "grid",
              gap: 15,
              maxWidth: 500
            }}
          >
            <label>
              Nom

              <input
                style={styles.champ}
                value={clientEnModification.nom}
                onChange={(e) =>
                  setClientEnModification({
                    ...clientEnModification,
                    nom: e.target.value
                  })
                }
                required
              />
            </label>

            <label>
              Téléphone

              <input
                style={styles.champ}
                value={clientEnModification.telephone || ""}
                onChange={(e) =>
                  setClientEnModification({
                    ...clientEnModification,
                    telephone: e.target.value
                  })
                }
              />
            </label>

            <label>
              Statut

              <select
                style={styles.champ}
                value={clientEnModification.statut}
                onChange={(e) =>
                  setClientEnModification({
                    ...clientEnModification,
                    statut: e.target.value
                  })
                }
              >
                <option value="actif">Actif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            </label>

            <div style={{ display: "flex", gap: 10 }}>
              <button disabled={operation} style={styles.bouton}>
                Enregistrer
              </button>

              <button
                type="button"
                style={styles.bouton}
                onClick={() => setClientEnModification(null)}
              >
                Annuler
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}