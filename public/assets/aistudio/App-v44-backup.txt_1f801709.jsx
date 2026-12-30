import { useEffect, useState } from "react";
import "./App.css";

const API = "http://localhost:3001";

async function api(route, options = {}) {
  const response = await fetch(`${API}${route}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.erreur || "Erreur du serveur");
  }

  return data;
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("fr-FR");
}

function formatDateInput(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const locale = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );

  return locale.toISOString().slice(0, 16);
}

function formatPrix(value) {
  return Number(value || 0).toLocaleString("fr-FR");
}

function arrondirGo(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

function App() {
  const [page, setPage] = useState("Dashboard");

  const [clients, setClients] = useState([]);
  const [forfaits, setForfaits] = useState([]);
  const [abonnements, setAbonnements] = useState([]);
  const [historique, setHistorique] = useState([]);

  const [chargement, setChargement] = useState(true);
  const [erreurConnexion, setErreurConnexion] = useState("");
  const [operation, setOperation] = useState(false);

  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");

  const [nomForfait, setNomForfait] = useState("");
  const [volume, setVolume] = useState("");
  const [duree, setDuree] = useState("");
  const [prix, setPrix] = useState("");

  const [clientSelectionne, setClientSelectionne] = useState("");
  const [forfaitSelectionne, setForfaitSelectionne] = useState("");

  const [clientModifier, setClientModifier] = useState(null);
  const [forfaitModifier, setForfaitModifier] = useState(null);
  const [abonnementModifier, setAbonnementModifier] = useState(null);

  const [editNom, setEditNom] = useState("");
  const [editTelephone, setEditTelephone] = useState("");
  const [editStatutClient, setEditStatutClient] = useState("actif");

  const [editNomForfait, setEditNomForfait] = useState("");
  const [editVolume, setEditVolume] = useState("");
  const [editDuree, setEditDuree] = useState("");
  const [editPrix, setEditPrix] = useState("");

  const [editForfaitAbonnement, setEditForfaitAbonnement] = useState("");
  const [editQuota, setEditQuota] = useState("");
  const [editExpiration, setEditExpiration] = useState("");
  const [editStatutAbonnement, setEditStatutAbonnement] = useState("actif");
  const [joursAjoutes, setJoursAjoutes] = useState("");
  const [goAjoutes, setGoAjoutes] = useState("");

  const [maintenant, setMaintenant] = useState(Date.now());

  async function chargerDonnees() {
    try {
      setErreurConnexion("");

      const [
        nouveauxClients,
        nouveauxForfaits,
        nouveauxAbonnements,
        nouvelHistorique
      ] = await Promise.all([
        api("/api/clients"),
        api("/api/forfaits"),
        api("/api/abonnements"),
        api("/api/historique")
      ]);

      setClients(nouveauxClients);
      setForfaits(nouveauxForfaits);
      setAbonnements(nouveauxAbonnements);
      setHistorique(nouvelHistorique);

    } catch (error) {
      setErreurConnexion(error.message);
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    chargerDonnees();

    const timer = setInterval(() => {
      setMaintenant(Date.now());
    }, 60000);

    return () => clearInterval(timer);
  }, []);

  async function executer(action, message) {
    setOperation(true);

    try {
      await action();
      await chargerDonnees();

      if (message) alert(message);

      return true;
    } catch (error) {
      alert(error.message);
      return false;
    } finally {
      setOperation(false);
    }
  }

  function abonnementActif(abonnement) {
    const client = clients.find(
      c => c.id === abonnement.client_id
    );

    return (
      abonnement.statut === "actif" &&
      client?.statut === "actif" &&
      Number(abonnement.quota_restant) > 0 &&
      new Date(abonnement.expiration).getTime() > maintenant
    );
  }

  function statutAbonnement(abonnement) {
    if (abonnement.statut === "suspendu") {
      return "Suspendu";
    }

    const client = clients.find(
      c => c.id === abonnement.client_id
    );

    if (client?.statut === "suspendu") {
      return "Client suspendu";
    }

    if (
      new Date(abonnement.expiration).getTime() <= maintenant
    ) {
      return "Expiré";
    }

    if (Number(abonnement.quota_restant) <= 0) {
      return "Épuisé";
    }

    return "Actif";
  }

  const actifs = abonnements.filter(abonnementActif);

  async function ajouterClient(e) {
    e.preventDefault();

    const succes = await executer(
      () => api("/api/clients", {
        method: "POST",
        body: JSON.stringify({ nom, telephone })
      }),
      "Client créé avec succès !"
    );

    if (succes) {
      setNom("");
      setTelephone("");
    }
  }

  function ouvrirClient(client) {
    setClientModifier(client);
    setEditNom(client.nom);
    setEditTelephone(client.telephone || "");
    setEditStatutClient(client.statut);
  }

  async function enregistrerClient(e) {
    e.preventDefault();

    const succes = await executer(
      () => api(`/api/clients/${clientModifier.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nom: editNom,
          telephone: editTelephone,
          statut: editStatutClient
        })
      }),
      "Client modifié avec succès !"
    );

    if (succes) setClientModifier(null);
  }

  async function supprimerClient(client) {
    if (!window.confirm(
      `Supprimer définitivement ${client.nom} ?`
    )) return;

    await executer(
      () => api(`/api/clients/${client.id}`, {
        method: "DELETE"
      }),
      "Client supprimé."
    );
  }

  async function ajouterForfait(e) {
    e.preventDefault();

    const succes = await executer(
      () => api("/api/forfaits", {
        method: "POST",
        body: JSON.stringify({
          nom: nomForfait,
          volume: Number(volume),
          duree: Number(duree),
          prix: Number(prix)
        })
      }),
      "Forfait créé avec succès !"
    );

    if (succes) {
      setNomForfait("");
      setVolume("");
      setDuree("");
      setPrix("");
    }
  }

  function ouvrirForfait(forfait) {
    setForfaitModifier(forfait);
    setEditNomForfait(forfait.nom);
    setEditVolume(String(forfait.volume));
    setEditDuree(String(forfait.duree));
    setEditPrix(String(forfait.prix));
  }

  async function enregistrerForfait(e) {
    e.preventDefault();

    const succes = await executer(
      () => api(`/api/forfaits/${forfaitModifier.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nom: editNomForfait,
          volume: Number(editVolume),
          duree: Number(editDuree),
          prix: Number(editPrix)
        })
      }),
      "Forfait modifié !"
    );

    if (succes) setForfaitModifier(null);
  }

  async function supprimerForfait(forfait) {
    if (!window.confirm(
      `Supprimer le forfait ${forfait.nom} ?`
    )) return;

    await executer(
      () => api(`/api/forfaits/${forfait.id}`, {
        method: "DELETE"
      }),
      "Forfait supprimé."
    );
  }

  async function attribuerForfait(e) {
    e.preventDefault();

    if (!clientSelectionne || !forfaitSelectionne) {
      alert("Sélectionne un client et un forfait.");
      return;
    }

    const client = clients.find(
      c => c.id === clientSelectionne
    );

    const forfait = forfaits.find(
      f => f.id === forfaitSelectionne
    );

    if (!window.confirm(
      `Attribuer ${forfait?.nom} à ${client?.nom} ?\n\n` +
      `Volume : ${forfait?.volume} Go\n` +
      `Durée : ${forfait?.duree} jours\n` +
      `Prix : ${formatPrix(forfait?.prix)} FCFA`
    )) return;

    const succes = await executer(
      () => api("/api/abonnements/attribuer", {
        method: "POST",
        body: JSON.stringify({
          client_id: clientSelectionne,
          forfait_id: forfaitSelectionne
        })
      }),
      "Forfait attribué ! Les Go et les jours ont été calculés."
    );

    if (succes) {
      setClientSelectionne("");
      setForfaitSelectionne("");
    }
  }

  function ouvrirAbonnement(abonnement) {
    setAbonnementModifier(abonnement);

    setEditForfaitAbonnement(
      abonnement.forfait_id || ""
    );

    setEditQuota(String(abonnement.quota_restant));
    setEditExpiration(formatDateInput(abonnement.expiration));
    setEditStatutAbonnement(abonnement.statut);

    setJoursAjoutes("");
    setGoAjoutes("");
  }

  function calculerExpiration() {
    if (!abonnementModifier) return null;

    const date = editExpiration
      ? new Date(editExpiration)
      : new Date(abonnementModifier.expiration);

    if (Number.isNaN(date.getTime())) return null;

    const jours = Number(joursAjoutes) || 0;

    if (jours <= 0) return date;

    return new Date(
      Math.max(Date.now(), date.getTime()) +
      jours * 86400000
    );
  }

  async function enregistrerAbonnement(e) {
    e.preventDefault();

    if (!abonnementModifier) return;

    const go = goAjoutes === "" ? 0 : Number(goAjoutes);
    const jours = joursAjoutes === ""
      ? 0
      : Number(joursAjoutes);

    const quota = Number(editQuota);

    if (
      !Number.isFinite(go) ||
      go < 0 ||
      !Number.isInteger(jours) ||
      jours < 0 ||
      !Number.isFinite(quota) ||
      quota < 0 ||
      !editExpiration
    ) {
      alert("Vérifie les Go, les jours et la date.");
      return;
    }

    const succes = await executer(
      () => api(`/api/abonnements/${abonnementModifier.id}`, {
        method: "PUT",
        body: JSON.stringify({
          forfait_id: editForfaitAbonnement || null,
          quota_restant: quota,
          expiration: new Date(editExpiration).toISOString(),
          statut: editStatutAbonnement,
          ajouter_go: go,
          ajouter_jours: jours
        })
      }),
      "Abonnement modifié dans SQLite !"
    );

    if (succes) setAbonnementModifier(null);
  }

  async function supprimerAbonnement(abonnement) {
    if (!window.confirm(
      `Supprimer l'abonnement de ${abonnement.client_nom} ?\n\n` +
      "Le compte client sera conservé."
    )) return;

    await executer(
      () => api(`/api/abonnements/${abonnement.id}`, {
        method: "DELETE"
      }),
      "Abonnement supprimé. Client conservé."
    );
  }

  const menus = [
    { icon: "◈", name: "Dashboard" },
    { icon: "♧", name: "Gestion Clients" },
    { icon: "▣", name: "Forfaits VPN" },
    { icon: "◉", name: "Abonnements" },
    { icon: "◇", name: "Appareils" },
    { icon: "◎", name: "Serveurs VPN" },
    { icon: "◈", name: "Vouchers" },
    { icon: "⚙", name: "Paramètres" }
  ];

  const stats = [
    {
      title: "TOTAL CLIENTS",
      value: clients.length,
      icon: "♧",
      color: "purple"
    },
    {
      title: "ABONNEMENTS ACTIFS",
      value: actifs.length,
      icon: "◉",
      color: "cyan"
    },
    {
      title: "FORFAITS DISPONIBLES",
      value: forfaits.length,
      icon: "▣",
      color: "pink"
    },
    {
      title: "SERVEURS VPN",
      value: 0,
      icon: "◎",
      color: "blue"
    }
  ];

  return (
    <div className="app">

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">⚡</div>
          <div>
            <h1>KJVPN</h1>
            <span>CONTROL CENTER</span>
          </div>
        </div>

        <div className="menu-label">MENU PRINCIPAL</div>

        <nav>
          {menus.map(item => (
            <button
              key={item.name}
              className={page === item.name ? "active" : ""}
              onClick={() => setPage(item.name)}
            >
              <span className="menu-icon">{item.icon}</span>
              {item.name}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="status-dot"></div>
          Mode développement local
        </div>
      </aside>

      <main className="main">

        <header className="topbar">
          <div>
            <div className="breadcrumb">
              KJVPN / CONTROL CENTER
            </div>
            <h2>{page}</h2>
          </div>

          <div className="admin-profile">
            <div className="avatar">KJ</div>
            <div>
              <strong>Administrateur</strong>
              <small>Super Admin</small>
            </div>
          </div>
        </header>

        {erreurConnexion && (
          <section className="panel">
            <p style={{ color: "#ff6b8a" }}>
              ⚠️ Erreur de connexion au backend : {erreurConnexion}
            </p>
            <button onClick={chargerDonnees}>
              Réessayer
            </button>
          </section>
        )}

        {chargement && (
          <section className="panel">
            Chargement des données SQLite...
          </section>
        )}

        {page === "Dashboard" && (
          <>
            <section className="welcome">
              <div>
                <span className="badge">● KJVPN SYSTEM</span>
                <h1>Bienvenue dans votre espace KJVPN</h1>
                <p>
                  Gérez vos clients, forfaits et abonnements
                  depuis une seule plateforme.
                </p>
              </div>
              <div className="welcome-symbol">⚡</div>
            </section>

            <section className="stats-grid">
              {stats.map(stat => (
                <div
                  className={`stat-card ${stat.color}`}
                  key={stat.title}
                >
                  <div className="stat-icon">{stat.icon}</div>
                  <span>{stat.title}</span>
                  <h2>{stat.value}</h2>
                  <small>Statistiques KJVPN</small>
                </div>
              ))}
            </section>

            <section className="dashboard-grid">
              <div className="panel">
                <div className="panel-header">
                  <h3>📊 Abonnements</h3>
                  <span>SQLite</span>
                </div>

                <div className="server-status">
                  <h2>{actifs.length}</h2>
                  <p>Abonnements actuellement actifs</p>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h3>🌐 Infrastructure VPN</h3>
                  <span>État actuel</span>
                </div>

                <div className="server-status">
                  <div className="server-icon">◎</div>
                  <h3>Aucun serveur configuré</h3>
                  <p>Infrastructure VPN non connectée.</p>
                </div>
              </div>
            </section>

            <section className="panel recent">
              <div className="panel-header">
                <h3>👥 Clients récents</h3>
                <button onClick={() => setPage("Gestion Clients")}>
                  Voir les clients →
                </button>
              </div>

              {clients.length === 0 ? (
                <div className="empty">Aucun client enregistré.</div>
              ) : (
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Nom</th>
                        <th>Téléphone</th>
                        <th>Statut</th>
                      </tr>
                    </thead>

                    <tbody>
                      {clients.slice(0, 5).map(c => (
                        <tr key={c.id}>
                          <td>{c.nom}</td>
                          <td>{c.telephone || "—"}</td>
                          <td>{c.statut}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {page === "Gestion Clients" && (
          <section className="clients-page">
            <div className="panel">
              <div className="panel-header">
                <h3>👥 Gestion des clients — SQLite</h3>
                <span>{clients.length} client(s)</span>
              </div>

              <form className="client-form" onSubmit={ajouterClient}>
                <input
                  placeholder="Nom du client"
                  value={nom}
                  onChange={e => setNom(e.target.value)}
                  required
                />

                <input
                  placeholder="Téléphone"
                  value={telephone}
                  onChange={e => setTelephone(e.target.value)}
                />

                <button disabled={operation}>
                  + Ajouter un client
                </button>
              </form>
            </div>

            <div className="panel">
              <div className="panel-header">
                <h3>Liste des clients</h3>
                <button onClick={chargerDonnees}>
                  ↻ Actualiser
                </button>
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Nom</th>
                      <th>Téléphone</th>
                      <th>Statut</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {clients.map(c => (
                      <tr key={c.id}>
                        <td>{c.nom}</td>
                        <td>{c.telephone || "—"}</td>
                        <td>
                          <span className={
                            c.statut === "actif"
                              ? "client-active"
                              : "kj-expired"
                          }>
                            {c.statut}
                          </span>
                        </td>

                        <td>
                          <div style={{
                            display: "flex",
                            gap: 8,
                            flexWrap: "wrap"
                          }}>
                            <button
                              className="kj-edit-btn"
                              onClick={() => ouvrirClient(c)}
                            >
                              ✏️ Modifier
                            </button>

                            <button
                              className="delete-btn"
                              disabled={operation}
                              onClick={() => supprimerClient(c)}
                            >
                              Supprimer
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {clients.length === 0 && (
                  <div className="empty">
                    Aucun client enregistré.
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {page === "Forfaits VPN" && (
          <section className="clients-page">
            <div className="panel">
              <div className="panel-header">
                <h3>📦 Gestion des forfaits — SQLite</h3>
                <span>{forfaits.length} forfait(s)</span>
              </div>

              <form className="client-form" onSubmit={ajouterForfait}>
                <input
                  placeholder="Nom du forfait"
                  value={nomForfait}
                  onChange={e => setNomForfait(e.target.value)}
                  required
                />

                <input
                  type="number"
                  placeholder="Volume (Go)"
                  min="0.01"
                  step="0.01"
                  value={volume}
                  onChange={e => setVolume(e.target.value)}
                  required
                />

                <input
                  type="number"
                  placeholder="Durée (jours)"
                  min="1"
                  step="1"
                  value={duree}
                  onChange={e => setDuree(e.target.value)}
                  required
                />

                <input
                  type="number"
                  placeholder="Prix (FCFA)"
                  min="0"
                  step="1"
                  value={prix}
                  onChange={e => setPrix(e.target.value)}
                  required
                />

                <button disabled={operation}>
                  + Créer le forfait
                </button>
              </form>
            </div>

            <div className="panel">
              <div className="panel-header">
                <h3>Forfaits disponibles</h3>
                <button onClick={chargerDonnees}>
                  ↻ Actualiser
                </button>
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Forfait</th>
                      <th>Volume</th>
                      <th>Validité</th>
                      <th>Prix</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {forfaits.map(f => (
                      <tr key={f.id}>
                        <td>{f.nom}</td>
                        <td>{f.volume} Go</td>
                        <td>{f.duree} jours</td>
                        <td>{formatPrix(f.prix)} FCFA</td>

                        <td>
                          <div style={{
                            display: "flex",
                            gap: 8,
                            flexWrap: "wrap"
                          }}>
                            <button
                              className="kj-edit-btn"
                              onClick={() => ouvrirForfait(f)}
                            >
                              ✏️ Modifier
                            </button>

                            <button
                              className="delete-btn"
                              disabled={operation}
                              onClick={() => supprimerForfait(f)}
                            >
                              Supprimer
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {forfaits.length === 0 && (
                  <div className="empty">
                    Aucun forfait disponible.
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {page === "Abonnements" && (
          <section className="clients-page">
            <div className="panel">
              <div className="panel-header">
                <h3>⚡ Attribuer ou recharger un forfait</h3>
                <span>SQLite — Cumul automatique</span>
              </div>

              <form className="client-form" onSubmit={attribuerForfait}>
                <select
                  className="kj-select"
                  value={clientSelectionne}
                  onChange={e => setClientSelectionne(e.target.value)}
                  required
                >
                  <option value="">Sélectionner un client</option>

                  {clients.filter(c => c.statut === "actif").map(c => (
                    <option key={c.id} value={c.id}>
                      {c.nom}
                    </option>
                  ))}
                </select>

                <select
                  className="kj-select"
                  value={forfaitSelectionne}
                  onChange={e => setForfaitSelectionne(e.target.value)}
                  required
                >
                  <option value="">Sélectionner un forfait</option>

                  {forfaits.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.nom} — {f.volume} Go — {f.duree} jours
                    </option>
                  ))}
                </select>

                <button disabled={operation}>
                  + Attribuer / Recharger
                </button>
              </form>
            </div>

            <div className="panel">
              <div className="panel-header">
                <h3>📊 Abonnements clients</h3>
                <span>{actifs.length} actif(s)</span>
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Dernier forfait</th>
                      <th>Quota restant</th>
                      <th>Expiration</th>
                      <th>Statut</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {abonnements.map(a => (
                      <tr key={a.id}>
                        <td>{a.client_nom}</td>
                        <td>{a.forfait_nom || "—"}</td>
                        <td>{a.quota_restant} Go</td>
                        <td>{formatDate(a.expiration)}</td>

                        <td>
                          <span className={
                            abonnementActif(a)
                              ? "client-active"
                              : "kj-expired"
                          }>
                            {statutAbonnement(a)}
                          </span>
                        </td>

                        <td>
                          <div style={{
                            display: "flex",
                            gap: 10,
                            flexWrap: "wrap"
                          }}>
                            <button
                              className="kj-edit-btn"
                              onClick={() => ouvrirAbonnement(a)}
                            >
                              ✏️ Gérer
                            </button>

                            <button
                              className="delete-btn"
                              disabled={operation}
                              onClick={() => supprimerAbonnement(a)}
                            >
                              🗑️ Supprimer
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {abonnements.length === 0 && (
                  <div className="empty">
                    Aucun abonnement attribué.
                  </div>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <h3>📜 Historique des opérations</h3>
                <span>SQLite</span>
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Opération</th>
                      <th>Description</th>
                      <th>Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {historique.map(h => (
                      <tr key={h.id}>
                        <td>{h.operation}</td>
                        <td>{h.description || "—"}</td>
                        <td>{formatDate(h.date_creation)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {historique.length === 0 && (
                  <div className="empty">
                    Aucune opération enregistrée.
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {![
          "Dashboard",
          "Gestion Clients",
          "Forfaits VPN",
          "Abonnements"
        ].includes(page) && (
          <section className="panel other-page">
            <div className="page-symbol">⚡</div>
            <h2>{page}</h2>
            <p>Ce module sera développé prochainement.</p>
          </section>
        )}
      </main>

      {/* MODIFIER CLIENT */}

      {clientModifier && (
        <div
          className="kj-modal-overlay"
          onClick={() => setClientModifier(null)}
        >
          <div
            className="kj-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Modifier le client"
            onClick={e => e.stopPropagation()}
          >
            <div className="kj-modal-header">
              <h2>✏️ Modifier le client</h2>
              <button onClick={() => setClientModifier(null)}>✕</button>
            </div>

            <form onSubmit={enregistrerClient}>
              <label>Nom</label>
              <input
                value={editNom}
                onChange={e => setEditNom(e.target.value)}
                required
              />

              <label>Téléphone</label>
              <input
                value={editTelephone}
                onChange={e => setEditTelephone(e.target.value)}
              />

              <label>Statut</label>
              <select
                className="kj-select"
                value={editStatutClient}
                onChange={e => setEditStatutClient(e.target.value)}
              >
                <option value="actif">Actif</option>
                <option value="suspendu">Suspendu</option>
              </select>

              <div className="kj-modal-actions">
                <button
                  type="button"
                  className="kj-cancel"
                  onClick={() => setClientModifier(null)}
                >
                  Annuler
                </button>

                <button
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

      {/* MODIFIER FORFAIT */}

      {forfaitModifier && (
        <div
          className="kj-modal-overlay"
          onClick={() => setForfaitModifier(null)}
        >
          <div
            className="kj-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Modifier le forfait"
            onClick={e => e.stopPropagation()}
          >
            <div className="kj-modal-header">
              <h2>📦 Modifier le forfait</h2>
              <button onClick={() => setForfaitModifier(null)}>✕</button>
            </div>

            <form onSubmit={enregistrerForfait}>
              <label>Nom du forfait</label>
              <input
                value={editNomForfait}
                onChange={e => setEditNomForfait(e.target.value)}
                required
              />

              <label>Volume (Go)</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={editVolume}
                onChange={e => setEditVolume(e.target.value)}
                required
              />

              <label>Durée (jours)</label>
              <input
                type="number"
                min="1"
                step="1"
                value={editDuree}
                onChange={e => setEditDuree(e.target.value)}
                required
              />

              <label>Prix (FCFA)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={editPrix}
                onChange={e => setEditPrix(e.target.value)}
                required
              />

              <div className="kj-modal-actions">
                <button
                  type="button"
                  className="kj-cancel"
                  onClick={() => setForfaitModifier(null)}
                >
                  Annuler
                </button>

                <button className="kj-save" disabled={operation}>
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GESTION COMPLÈTE ABONNEMENT */}

      {abonnementModifier && (
        <div
          className="kj-modal-overlay"
          onClick={() => setAbonnementModifier(null)}
        >
          <div
            className="kj-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Gérer l'abonnement"
            onClick={e => e.stopPropagation()}
          >
            <div className="kj-modal-header">
              <h2>⚡ Gérer l'abonnement</h2>
              <button onClick={() => setAbonnementModifier(null)}>✕</button>
            </div>

            <p className="kj-modal-client">
              Client : <strong>{abonnementModifier.client_nom}</strong>
            </p>

            <div className="kj-modal-info">
              <div>
                <span>Quota actuel</span>
                <strong>{abonnementModifier.quota_restant} Go</strong>
              </div>

              <div>
                <span>Expiration actuelle</span>
                <strong>{formatDate(abonnementModifier.expiration)}</strong>
              </div>
            </div>

            <form onSubmit={enregistrerAbonnement}>
              <label>Forfait associé</label>
              <select
                className="kj-select"
                value={editForfaitAbonnement}
                onChange={e => setEditForfaitAbonnement(e.target.value)}
              >
                <option value="">Aucun forfait</option>

                {forfaits.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.nom}
                  </option>
                ))}
              </select>

              <label>Quota restant (Go)</label>
              <input
                type="number"
                min="0"
                step="0.001"
                value={editQuota}
                onChange={e => setEditQuota(e.target.value)}
                required
              />

              <label>Ajouter des Go</label>
              <input
                type="number"
                min="0"
                step="0.001"
                placeholder="Exemple : 5"
                value={goAjoutes}
                onChange={e => setGoAjoutes(e.target.value)}
              />

              <label>Date d'expiration</label>
              <input
                type="datetime-local"
                value={editExpiration}
                onChange={e => setEditExpiration(e.target.value)}
                required
              />

              <label>Ajouter des jours</label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Exemple : 20"
                value={joursAjoutes}
                onChange={e => setJoursAjoutes(e.target.value)}
              />

              <label>Statut de l'abonnement</label>
              <select
                className="kj-select"
                value={editStatutAbonnement}
                onChange={e => setEditStatutAbonnement(e.target.value)}
              >
                <option value="actif">Actif</option>
                <option value="suspendu">Suspendu</option>
              </select>

              <div className="kj-preview">
                <h3>📊 Résultat après modification</h3>

                <p>
                  Nouveau quota :
                  <strong>
                    {arrondirGo(
                      (Number(editQuota) || 0) +
                      Math.max(0, Number(goAjoutes) || 0)
                    )} Go
                  </strong>
                </p>

                <p>
                  Nouvelle expiration :
                  <strong>{formatDate(calculerExpiration())}</strong>
                </p>
              </div>

              <div className="kj-modal-actions">
                <button
                  type="button"
                  className="kj-cancel"
                  onClick={() => setAbonnementModifier(null)}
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

    </div>
  );
}

export default App;