import { useEffect, useState } from "react";
import ServeursAvances from "./ServeursAvances"; // KJVPN_SERVEURS_AVANCES_V6

const API = "http://localhost:3001/api/serveurs";

// =====================================
// CONFIGURATION
// =====================================

const PROTOCOLES = [
  "VLESS",
  "VMess",
  "Trojan",
  "WireGuard",
  "OpenVPN"
];

const TRANSPORTS = [
  "TCP",
  "UDP",
  "WebSocket",
  "HTTP"
];

const SECURITES = [
  { value: "aucune", label: "Aucune" },
  { value: "TLS", label: "TLS" }
];

const formulaireInitial = {
  nom: "",
  adresse: "",
  pays: "",
  protocole: "VLESS",
  transport: "TCP",
  securite: "aucune",
  port: "443",
  statut: "actif"
};

// =====================================
// API
// =====================================

async function requete(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.erreur || "Erreur de communication avec le backend"
    );
  }

  return data;
}

// =====================================
// OUTILS
// =====================================

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleDateString("fr-FR");
}

function estConfigurationCompatible(formulaire) {
  if (
    formulaire.protocole === "WireGuard" &&
    formulaire.transport !== "UDP"
  ) {
    return false;
  }

  return true;
}

// =====================================
// COMPOSANT SERVEURS
// =====================================

function Serveurs() {
  // DONNEES

  const [serveurs, setServeurs] = useState([]);

  const [chargement, setChargement] = useState(true);
  const [operation, setOperation] = useState(false);
  const [erreur, setErreur] = useState("");

  // AJOUT

  const [formulaire, setFormulaire] = useState({
    ...formulaireInitial
  });

  // MODIFICATION

  const [serveurModifier, setServeurModifier] = useState(null);

  const [formulaireModification, setFormulaireModification] =
    useState({
      ...formulaireInitial
    });

  // RECHERCHE

  const [recherche, setRecherche] = useState("");

  // =====================================
  // CHARGEMENT SQLITE
  // =====================================

  async function chargerServeurs() {
    try {
      setErreur("");

      const data = await requete(API);

      setServeurs(data);

      return true;

    } catch (error) {
      setErreur(error.message);

      return false;

    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    chargerServeurs();
  }, []);

  // =====================================
  // EXECUTION DES OPERATIONS
  // =====================================

  async function executer(action, message) {
    if (operation) return false;

    setOperation(true);

    try {
      await action();

      const actualisation = await chargerServeurs();

      if (!actualisation) {
        alert(
          "Opération enregistrée, mais l'actualisation a échoué."
        );

        return true;
      }

      if (message) {
        alert(message);
      }

      return true;

    } catch (error) {
      alert(error.message);

      return false;

    } finally {
      setOperation(false);
    }
  }

  // =====================================
  // MODIFICATION DES FORMULAIRES
  // =====================================

  function changerChamp(champ, valeur) {
    setFormulaire(ancien => ({
      ...ancien,
      [champ]: valeur
    }));
  }

  function changerChampModification(champ, valeur) {
    setFormulaireModification(ancien => ({
      ...ancien,
      [champ]: valeur
    }));
  }

  // =====================================
  // AJOUTER SERVEUR
  // =====================================

  async function ajouterServeur(e) {
    e.preventDefault();

    if (!estConfigurationCompatible(formulaire)) {
      alert(
        "WireGuard utilise UDP. Sélectionne UDP comme transport."
      );

      return;
    }

    const succes = await executer(
      () => requete(API, {
        method: "POST",
        body: JSON.stringify({
          ...formulaire,
          port: Number(formulaire.port)
        })
      }),
      "Serveur VPN enregistré dans SQLite !"
    );

    if (succes) {
      setFormulaire({
        ...formulaireInitial
      });
    }
  }

  // =====================================
  // OUVRIR MODIFICATION
  // =====================================

  function ouvrirModification(serveur) {
    setServeurModifier(serveur);

    setFormulaireModification({
      nom: serveur.nom || "",
      adresse: serveur.adresse || "",
      pays: serveur.pays || "",
      protocole: serveur.protocole || "VLESS",
      transport: serveur.transport || "TCP",
      securite: serveur.securite || "aucune",
      port: String(serveur.port || 443),
      statut: serveur.statut || "actif"
    });
  }

  // =====================================
  // ENREGISTRER MODIFICATION
  // =====================================

  async function enregistrerModification(e) {
    e.preventDefault();

    if (!serveurModifier) return;

    if (!estConfigurationCompatible(formulaireModification)) {
      alert(
        "WireGuard utilise UDP. Sélectionne UDP comme transport."
      );

      return;
    }

    const succes = await executer(
      () => requete(
        `${API}/${serveurModifier.id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            ...formulaireModification,
            port: Number(formulaireModification.port)
          })
        }
      ),
      "Configuration du serveur modifiée !"
    );

    if (succes) {
      setServeurModifier(null);
    }
  }

  // =====================================
  // ACTIVER / DESACTIVER
  // =====================================

  async function changerStatut(serveur) {
    const nouveauStatut =
      serveur.statut === "actif"
        ? "inactif"
        : "actif";

    const action =
      nouveauStatut === "actif"
        ? "Activer"
        : "Désactiver";

    if (!window.confirm(
      `${action} le serveur ${serveur.nom} ?`
    )) {
      return;
    }

    await executer(
      () => requete(
        `${API}/${serveur.id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            statut: nouveauStatut
          })
        }
      ),
      `Statut administratif : ${nouveauStatut}`
    );
  }

  // =====================================
  // SUPPRIMER SERVEUR
  // =====================================

  async function supprimerServeur(serveur) {
    if (!window.confirm(
      `Supprimer définitivement ${serveur.nom} ?`
    )) {
      return;
    }

    await executer(
      () => requete(
        `${API}/${serveur.id}`,
        {
          method: "DELETE"
        }
      ),
      "Serveur supprimé avec succès."
    );
  }

  // =====================================
  // STATISTIQUES
  // =====================================

  const serveursActifs = serveurs.filter(
    serveur => serveur.statut === "actif"
  ).length;

  const serveursInactifs = serveurs.filter(
    serveur => serveur.statut === "inactif"
  ).length;

  const protocolesUtilises = new Set(
    serveurs.map(serveur => serveur.protocole)
  ).size;

  // =====================================
  // RECHERCHE
  // =====================================

  const serveursFiltres = serveurs.filter(serveur => {
    const texte = recherche.toLowerCase().trim();

    return [
      serveur.nom,
      serveur.adresse,
      serveur.pays,
      serveur.protocole,
      serveur.transport,
      serveur.securite,
      String(serveur.port)
    ].some(valeur =>
      String(valeur || "").toLowerCase().includes(texte)
    );
  });

  // =====================================
  // FORMULAIRE REUTILISABLE
  // =====================================

  function champsServeur(
    valeurs,
    modifierChamp
  ) {
    return (
      <>
        <input
          placeholder="Nom du serveur"
          value={valeurs.nom}
          onChange={e =>
            modifierChamp("nom", e.target.value)
          }
          required
        />

        <input
          placeholder="Adresse IP ou domaine"
          value={valeurs.adresse}
          onChange={e =>
            modifierChamp("adresse", e.target.value)
          }
          required
        />

        <input
          placeholder="Pays du serveur"
          value={valeurs.pays}
          onChange={e =>
            modifierChamp("pays", e.target.value)
          }
          required
        />

        <select
          className="kj-select"
          value={valeurs.protocole}
          onChange={e =>
            modifierChamp("protocole", e.target.value)
          }
        >
          {PROTOCOLES.map(protocole => (
            <option
              key={protocole}
              value={protocole}
            >
              {protocole}
            </option>
          ))}
        </select>

        <select
          className="kj-select"
          value={valeurs.transport}
          onChange={e =>
            modifierChamp("transport", e.target.value)
          }
        >
          {TRANSPORTS.map(transport => (
            <option
              key={transport}
              value={transport}
            >
              {transport}
            </option>
          ))}
        </select>

        <select
          className="kj-select"
          value={valeurs.securite}
          onChange={e =>
            modifierChamp("securite", e.target.value)
          }
        >
          {SECURITES.map(securite => (
            <option
              key={securite.value}
              value={securite.value}
            >
              {securite.label}
            </option>
          ))}
        </select>

        <input
          type="number"
          min="1"
          max="65535"
          placeholder="Port du serveur"
          value={valeurs.port}
          onChange={e =>
            modifierChamp("port", e.target.value)
          }
          required
        />

        {!estConfigurationCompatible(valeurs) && (
          <p style={{
            color: "#ff6b8a",
            fontSize: 13
          }}>
            Attention : WireGuard utilise UDP.
          </p>
        )}
      </>
    );
  }

  // =====================================
  // INTERFACE KJVPN FUTURISTE
  // =====================================

  return (
    <section className="clients-page">

      {/* EN-TETE */}

      <section className="welcome">
        <div>
          <span className="badge">
            ● KJVPN SERVER MANAGER V4.6.1
          </span>

          <h1>
            Configuration avancée des serveurs VPN
          </h1>

          <p>
            Gérez les protocoles VPN, les transports réseau,
            les paramètres de sécurité et les serveurs
            depuis votre plateforme KJVPN.
          </p>
        </div>

        <div className="welcome-symbol">
          ◎
        </div>
      </section>

      {/* KJVPN_SERVEURS_AVANCES_V6 */}
      <ServeursAvances />

      {/* STATISTIQUES */}

      <section className="stats-grid">
        {[
          {
            title: "TOTAL SERVEURS",
            value: serveurs.length,
            color: "purple",
            icon: "◎"
          },
          {
            title: "SERVEURS ACTIFS",
            value: serveursActifs,
            color: "cyan",
            icon: "✓"
          },
          {
            title: "SERVEURS INACTIFS",
            value: serveursInactifs,
            color: "pink",
            icon: "⊘"
          },
          {
            title: "PROTOCOLES UTILISÉS",
            value: protocolesUtilises,
            color: "blue",
            icon: "◇"
          }
        ].map(stat => (
          <div
            className={`stat-card ${stat.color}`}
            key={stat.title}
          >
            <div className="stat-icon">
              {stat.icon}
            </div>

            <span>{stat.title}</span>

            <h2>{stat.value}</h2>

            <small>Statistiques SQLite</small>
          </div>
        ))}
      </section>

      {/* ERREUR BACKEND */}

      {erreur && (
        <div className="panel">
          <p style={{ color: "#ff6b8a" }}>
            Erreur backend : {erreur}
          </p>

          <button onClick={chargerServeurs}>
            Réessayer
          </button>
        </div>
      )}

      {/* AJOUT SERVEUR */}

      <div className="panel">
        <div className="panel-header">
          <h3>
            ◎ Ajouter un serveur VPN
          </h3>

          <span>
            Configuration avancée
          </span>
        </div>

        <form
          className="client-form"
          onSubmit={ajouterServeur}
        >
          {champsServeur(
            formulaire,
            changerChamp
          )}

          <button
            type="submit"
            disabled={operation}
          >
            + Ajouter le serveur
          </button>
        </form>

        <p style={{
          marginTop: 18,
          fontSize: 13,
          opacity: 0.75
        }}>
          Les paramètres sont enregistrés dans SQLite.
          Ils ne configurent pas encore automatiquement
          un serveur VPN réel.
        </p>
      </div>

      {/* LISTE DES SERVEURS */}

      <div className="panel">
        <div className="panel-header">
          <h3>
            ◎ Serveurs VPN enregistrés
          </h3>

          <button
            type="button"
            onClick={chargerServeurs}
            disabled={operation}
          >
            ↻ Actualiser
          </button>
        </div>

        {/* RECHERCHE */}

        <input
          style={{
            width: "100%",
            padding: 14,
            marginBottom: 20,
            borderRadius: 10,
            background: "#101226",
            border: "1px solid #35345a",
            color: "white",
            boxSizing: "border-box"
          }}
          placeholder="Rechercher un serveur, protocole ou transport..."
          value={recherche}
          onChange={e =>
            setRecherche(e.target.value)
          }
        />

        {/* TABLEAU */}

        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Serveur</th>
                <th>Adresse</th>
                <th>Pays</th>
                <th>Protocole VPN</th>
                <th>Transport</th>
                <th>Sécurité</th>
                <th>Port</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {serveursFiltres.map(serveur => (
                <tr key={serveur.id}>

                  <td>
                    <strong>
                      {serveur.nom}
                    </strong>

                    <div style={{
                      fontSize: 11,
                      opacity: 0.6,
                      marginTop: 5
                    }}>
                      {formatDate(
                        serveur.date_creation
                      )}
                    </div>
                  </td>

                  <td>
                    <span style={{
                      overflowWrap: "anywhere"
                    }}>
                      {serveur.adresse}
                    </span>
                  </td>

                  <td>
                    {serveur.pays}
                  </td>

                  <td>
                    <strong>
                      {serveur.protocole}
                    </strong>
                  </td>

                  <td>
                    {serveur.transport || "TCP"}
                  </td>

                  <td>
                    {serveur.securite === "TLS"
                      ? "TLS"
                      : "Aucune"}
                  </td>

                  <td>
                    {serveur.port}
                  </td>

                  <td>
                    <span className={
                      serveur.statut === "actif"
                        ? "client-active"
                        : "kj-expired"
                    }>
                      {serveur.statut === "actif"
                        ? "✓ Actif"
                        : "⊘ Inactif"}
                    </span>
                  </td>

                  <td>
                    <div style={{
                      display: "flex",
                      gap: 8,
                      flexWrap: "wrap"
                    }}>

                      <button
                        type="button"
                        className="kj-edit-btn"
                        disabled={operation}
                        onClick={() =>
                          ouvrirModification(serveur)
                        }
                      >
                        Modifier
                      </button>

                      <button
                        type="button"
                        className="kj-edit-btn"
                        disabled={operation}
                        onClick={() =>
                          changerStatut(serveur)
                        }
                      >
                        {serveur.statut === "actif"
                          ? "Désactiver"
                          : "Activer"}
                      </button>

                      <button
                        type="button"
                        className="delete-btn"
                        disabled={operation}
                        onClick={() =>
                          supprimerServeur(serveur)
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

          {chargement && (
            <div className="empty">
              Chargement des serveurs...
            </div>
          )}

          {!chargement &&
            serveursFiltres.length === 0 && (
              <div className="empty">
                Aucun serveur trouvé.
              </div>
            )}
        </div>
      </div>

      {/* FENETRE MODIFICATION */}

      {serveurModifier && (
        <div
          className="kj-modal-overlay"
          onClick={() =>
            setServeurModifier(null)
          }
        >
          <div
            className="kj-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Modifier le serveur VPN"
            onClick={e =>
              e.stopPropagation()
            }
          >

            <div className="kj-modal-header">
              <h2>
                ◎ Configuration du serveur
              </h2>

              <button
                type="button"
                onClick={() =>
                  setServeurModifier(null)
                }
              >
                ×
              </button>
            </div>

            <p className="kj-modal-client">
              Serveur :{" "}
              <strong>
                {serveurModifier.nom}
              </strong>
            </p>

            <form
              onSubmit={enregistrerModification}
            >

              <label>
                Nom du serveur
              </label>

              <input
                value={formulaireModification.nom}
                onChange={e =>
                  changerChampModification(
                    "nom",
                    e.target.value
                  )
                }
                required
              />

              <label>
                Adresse IP ou domaine
              </label>

              <input
                value={formulaireModification.adresse}
                onChange={e =>
                  changerChampModification(
                    "adresse",
                    e.target.value
                  )
                }
                required
              />

              <label>
                Pays
              </label>

              <input
                value={formulaireModification.pays}
                onChange={e =>
                  changerChampModification(
                    "pays",
                    e.target.value
                  )
                }
                required
              />

              <label>
                Protocole VPN
              </label>

              <select
                className="kj-select"
                value={formulaireModification.protocole}
                onChange={e =>
                  changerChampModification(
                    "protocole",
                    e.target.value
                  )
                }
              >
                {PROTOCOLES.map(protocole => (
                  <option
                    key={protocole}
                    value={protocole}
                  >
                    {protocole}
                  </option>
                ))}
              </select>

              <label>
                Transport réseau
              </label>

              <select
                className="kj-select"
                value={formulaireModification.transport}
                onChange={e =>
                  changerChampModification(
                    "transport",
                    e.target.value
                  )
                }
              >
                {TRANSPORTS.map(transport => (
                  <option
                    key={transport}
                    value={transport}
                  >
                    {transport}
                  </option>
                ))}
              </select>

              <label>
                Sécurité
              </label>

              <select
                className="kj-select"
                value={formulaireModification.securite}
                onChange={e =>
                  changerChampModification(
                    "securite",
                    e.target.value
                  )
                }
              >
                {SECURITES.map(securite => (
                  <option
                    key={securite.value}
                    value={securite.value}
                  >
                    {securite.label}
                  </option>
                ))}
              </select>

              <label>
                Port
              </label>

              <input
                type="number"
                min="1"
                max="65535"
                value={formulaireModification.port}
                onChange={e =>
                  changerChampModification(
                    "port",
                    e.target.value
                  )
                }
                required
              />

              <label>
                Statut administratif
              </label>

              <select
                className="kj-select"
                value={formulaireModification.statut}
                onChange={e =>
                  changerChampModification(
                    "statut",
                    e.target.value
                  )
                }
              >
                <option value="actif">
                  Actif
                </option>

                <option value="inactif">
                  Inactif
                </option>
              </select>

              {/* RESUME */}

              <div className="kj-preview">
                <h3>
                  Configuration enregistrée
                </h3>

                <p>
                  Protocole :{" "}
                  <strong>
                    {formulaireModification.protocole}
                  </strong>
                </p>

                <p>
                  Transport :{" "}
                  <strong>
                    {formulaireModification.transport}
                  </strong>
                </p>

                <p>
                  Sécurité :{" "}
                  <strong>
                    {formulaireModification.securite}
                  </strong>
                </p>

                <p>
                  Port :{" "}
                  <strong>
                    {formulaireModification.port}
                  </strong>
                </p>
              </div>

              {!estConfigurationCompatible(
                formulaireModification
              ) && (
                <p style={{
                  color: "#ff6b8a"
                }}>
                  WireGuard nécessite UDP.
                </p>
              )}

              <div className="kj-modal-actions">
                <button
                  type="button"
                  className="kj-cancel"
                  onClick={() =>
                    setServeurModifier(null)
                  }
                >
                  Annuler
                </button>

                <button
                  type="submit"
                  className="kj-save"
                  disabled={operation}
                >
                  Enregistrer
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

    </section>
  );
}

export default Serveurs;