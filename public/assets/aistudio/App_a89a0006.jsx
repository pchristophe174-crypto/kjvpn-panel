import { useEffect, useState } from "react";
import "./App.css";
import Serveurs from "./Serveurs";
import Vouchers from "./Vouchers";
import Revendeurs from "./Revendeurs";
import VouchersEssaiAdmin from "./VouchersEssaiAdmin.jsx";
import CampagnesEssaiAdmin from "./CampagnesEssaiAdmin.jsx";
import ServicesVpnAdmin from "./ServicesVpnAdmin.jsx";
import SupportAdmin from "./SupportAdmin.jsx";

const API = "http://localhost:3001";

// =====================================
// OUTILS
// =====================================

async function api(route, options = {}) {
  const response = await fetch(`${API}${route}`, {
    ...options,
    credentials: "include",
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

// =====================================
// APPLICATION
// =====================================

function App() {
  const [page, setPage] = useState("Dashboard");

  // DONNÉES SQLITE

  const [clients, setClients] = useState([]);
  const [forfaits, setForfaits] = useState([]);
  const [abonnements, setAbonnements] = useState([]);
  const [appareils, setAppareils] = useState([]);
  const [historique, setHistorique] = useState([]);

  const [chargement, setChargement] = useState(true);
  const [erreurConnexion, setErreurConnexion] = useState("");
  const [operation, setOperation] = useState(false);

  // CLIENTS

  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");

  const [clientModifier, setClientModifier] = useState(null);
  const [editNom, setEditNom] = useState("");
  const [editTelephone, setEditTelephone] = useState("");
  const [editStatutClient, setEditStatutClient] = useState("actif");

  // FORFAITS

  const [nomForfait, setNomForfait] = useState("");
  const [volume, setVolume] = useState("");
  const [duree, setDuree] = useState("");
  const [prix, setPrix] = useState("");

  const [forfaitModifier, setForfaitModifier] = useState(null);
  const [editNomForfait, setEditNomForfait] = useState("");
  const [editVolume, setEditVolume] = useState("");
  const [editDuree, setEditDuree] = useState("");
  const [editPrix, setEditPrix] = useState("");

  // ABONNEMENTS

  const [clientSelectionne, setClientSelectionne] = useState("");
  const [forfaitSelectionne, setForfaitSelectionne] = useState("");

  const [abonnementModifier, setAbonnementModifier] = useState(null);

  const [editForfaitAbonnement, setEditForfaitAbonnement] = useState("");
  const [editQuota, setEditQuota] = useState("");
  const [editExpiration, setEditExpiration] = useState("");
  const [editStatutAbonnement, setEditStatutAbonnement] = useState("actif");

  const [joursAjoutes, setJoursAjoutes] = useState("");
  const [goAjoutes, setGoAjoutes] = useState("");

  // APPAREILS V4.5

  const [clientAppareil, setClientAppareil] = useState("");
  const [nomAppareil, setNomAppareil] = useState("");
  const [identifiantAppareil, setIdentifiantAppareil] = useState("");

  const [appareilModifier, setAppareilModifier] = useState(null);
  const [editNomAppareil, setEditNomAppareil] = useState("");
  const [editIdentifiantAppareil, setEditIdentifiantAppareil] = useState("");
  const [editStatutAppareil, setEditStatutAppareil] = useState("autorise");

  const [rechercheAppareil, setRechercheAppareil] = useState("");

  const [maintenant, setMaintenant] = useState(Date.now());

  // =====================================
  // CHARGEMENT DES DONNÉES
  // =====================================

  async function chargerDonnees() {
    try {
      setErreurConnexion("");

      const [
        nouveauxClients,
        nouveauxForfaits,
        nouveauxAbonnements,
        nouveauxAppareils,
        nouvelHistorique
      ] = await Promise.all([
        api("/api/clients"),
        api("/api/forfaits"),
        api("/api/abonnements"),
        api("/api/appareils"),
        api("/api/historique")
      ]);

      setClients(nouveauxClients);
      setForfaits(nouveauxForfaits);
      setAbonnements(nouveauxAbonnements);
      setAppareils(nouveauxAppareils);
      setHistorique(nouvelHistorique);

      return true;

    } catch (error) {
      setErreurConnexion(error.message);
      return false;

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
    if (operation) return false;

    setOperation(true);

    try {
      await action();

      const rechargeOk = await chargerDonnees();

      if (!rechargeOk) {
        alert(
          "Opération effectuée, mais l'actualisation a échoué. " +
          "Vérifie la connexion au backend."
        );

        return true;
      }

      if (message) alert(message);

      return true;

    } catch (error) {
      alert(error.message);
      return false;

    } finally {
      setOperation(false);
    }
  }

  // =====================================
  // CLIENTS
  // =====================================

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

    if (!clientModifier) return;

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

  // =====================================
  // FORFAITS
  // =====================================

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

    if (!forfaitModifier) return;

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

  // =====================================
  // ABONNEMENTS
  // =====================================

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
    if (abonnement.statut === "suspendu") return "Suspendu";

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

  async function attribuerForfait(e) {
    e.preventDefault();

    const client = clients.find(
      c => c.id === clientSelectionne
    );

    const forfait = forfaits.find(
      f => f.id === forfaitSelectionne
    );

    if (!client || !forfait) {
      alert("Sélectionne un client et un forfait.");
      return;
    }

    if (!window.confirm(
      `Attribuer ${forfait.nom} à ${client.nom} ?\n\n` +
      `${forfait.volume} Go\n` +
      `${forfait.duree} jours\n` +
      `${formatPrix(forfait.prix)} FCFA`
    )) return;

    const succes = await executer(
      () => api("/api/abonnements/attribuer", {
        method: "POST",
        body: JSON.stringify({
          client_id: clientSelectionne,
          forfait_id: forfaitSelectionne
        })
      }),
      "Forfait attribué ou rechargé avec succès !"
    );

    if (succes) {
      setClientSelectionne("");
      setForfaitSelectionne("");
    }
  }

  function ouvrirAbonnement(abonnement) {
    setAbonnementModifier(abonnement);

    setEditForfaitAbonnement(abonnement.forfait_id || "");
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

    const go = goAjoutes === ""
      ? 0
      : Number(goAjoutes);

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
      "Le client sera conservé."
    )) return;

    await executer(
      () => api(`/api/abonnements/${abonnement.id}`, {
        method: "DELETE"
      }),
      "Abonnement supprimé. Client conservé."
    );
  }

  // =====================================
  // APPAREILS V4.5
  // =====================================

  async function ajouterAppareil(e) {
    e.preventDefault();

    if (!clientAppareil) {
      alert("Sélectionne un client.");
      return;
    }

    if (!nomAppareil.trim() || !identifiantAppareil.trim()) {
      alert("Le nom et l'identifiant sont obligatoires.");
      return;
    }

    const succes = await executer(
      () => api("/api/appareils", {
        method: "POST",
        body: JSON.stringify({
          client_id: clientAppareil,
          nom: nomAppareil.trim(),
          identifiant: identifiantAppareil.trim()
        })
      }),
      "Appareil enregistré dans SQLite !"
    );

    if (succes) {
      setClientAppareil("");
      setNomAppareil("");
      setIdentifiantAppareil("");
    }
  }

  function ouvrirAppareil(appareil) {
    setAppareilModifier(appareil);

    setEditNomAppareil(appareil.nom);
    setEditIdentifiantAppareil(appareil.identifiant);
    setEditStatutAppareil(appareil.statut);
  }

  async function enregistrerAppareil(e) {
    e.preventDefault();

    if (!appareilModifier) return;

    const succes = await executer(
      () => api(`/api/appareils/${appareilModifier.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nom: editNomAppareil,
          identifiant: editIdentifiantAppareil,
          statut: editStatutAppareil
        })
      }),
      "Appareil modifié avec succès !"
    );

    if (succes) setAppareilModifier(null);
  }

  async function changerStatutAppareil(appareil) {
    const nouveauStatut =
      appareil.statut === "autorise"
        ? "bloque"
        : "autorise";

    const action =
      nouveauStatut === "bloque"
        ? "Bloquer"
        : "Autoriser";

    if (!window.confirm(
      `${action} l'appareil ${appareil.nom} ?`
    )) return;

    await executer(
      () => api(`/api/appareils/${appareil.id}`, {
        method: "PUT",
        body: JSON.stringify({
          statut: nouveauStatut
        })
      }),
      `Statut de l'appareil : ${nouveauStatut}`
    );
  }

  async function supprimerAppareil(appareil) {
    if (!window.confirm(
      `Supprimer définitivement l'appareil ${appareil.nom} ?\n\n` +
      "Le client sera conservé."
    )) return;

    await executer(
      () => api(`/api/appareils/${appareil.id}`, {
        method: "DELETE"
      }),
      "Appareil supprimé. Client conservé."
    );
  }

  const appareilsFiltres = appareils.filter(a => {
    const recherche = rechercheAppareil.toLowerCase();

    return (
      a.nom.toLowerCase().includes(recherche) ||
      a.identifiant.toLowerCase().includes(recherche) ||
      (a.client_nom || "").toLowerCase().includes(recherche)
    );
  });

  const appareilsAutorises = appareils.filter(
    a => a.statut === "autorise"
  ).length;

  const appareilsBloques = appareils.filter(
    a => a.statut === "bloque"
  ).length;

  // =====================================
  // MENU
  // =====================================

  const menus = [
    { icon: "◈", name: "Dashboard" },
    { icon: "♧", name: "Gestion Clients" },
    { icon: "▣", name: "Forfaits VPN" },
    { icon: "◉", name: "Abonnements" },
    { icon: "◇", name: "Appareils" },
    { icon: "◎", name: "Serveurs VPN" },
    { icon: "◈", name: "Vouchers" },
{ icon: "\u2726", name: "Vouchers d'essai" },
{ icon: "\u2736", name: "Campagnes d'essai" },
{ icon: "\u2736", name: "Services VPN" },
{ icon: "\u2736", name: "Support" },
    { icon: "â—ˆ", name: "Revendeurs" },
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
      title: "APPAREILS ENREGISTRÉS",
      value: appareils.length,
      icon: "◇",
      color: "blue"
    }
  ];

  // =====================================
  // INTERFACE
  // =====================================

  return (
    <div className="app">

      {/* MENU LATÉRAL */}

      <aside className="sidebar">

        <div className="brand">
          <div className="brand-icon">⚡</div>

          <div>
            <h1>KJVPN</h1>
            <span>CONTROL CENTER</span>
          </div>
        </div>

        <div className="menu-label">
          MENU PRINCIPAL
        </div>

        <nav>
          {menus.map(item => (
            <button
              key={item.name}
              className={page === item.name ? "active" : ""}
              onClick={() => setPage(item.name)}
            >
              <span className="menu-icon">
                {item.icon}
              </span>

              {item.name}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="status-dot"></div>
          Mode développement local
        </div>

      </aside>

      {/* CONTENU PRINCIPAL */}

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
              ⚠️ Erreur backend : {erreurConnexion}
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

        {/* DASHBOARD */}

        {page === "Dashboard" && (
          <>
            <section className="welcome">
              <div>
                <span className="badge">
                  ● KJVPN SYSTEM
                </span>

                <h1>
                  Bienvenue dans votre espace KJVPN
                </h1>

                <p>
                  Gérez vos clients, forfaits, abonnements
                  et appareils depuis une seule plateforme.
                </p>
              </div>

              <div className="welcome-symbol">
                ⚡
              </div>
            </section>

            <section className="stats-grid">
              {stats.map(stat => (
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
                  <h3>📱 Appareils VPN</h3>
                  <span>SQLite</span>
                </div>

                <div className="server-status">
                  <h2>{appareils.length}</h2>

                  <p>
                    {appareilsAutorises} autorisé(s) —
                    {" "}{appareilsBloques} bloqué(s)
                  </p>

                  <button
                    onClick={() => setPage("Appareils")}
                  >
                    Gérer les appareils →
                  </button>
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

                {clients.length === 0 && (
                  <div className="empty">
                    Aucun client enregistré.
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {/* GESTION CLIENTS */}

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

        {/* FORFAITS */}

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

        {/* ABONNEMENTS */}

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
                  <option value="">
                    Sélectionner un client
                  </option>

                  {clients
                    .filter(c => c.statut === "actif")
                    .map(c => (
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
                  <option value="">
                    Sélectionner un forfait
                  </option>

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
                      <th>Forfait</th>
                      <th>Quota</th>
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
                    Aucun abonnement enregistré.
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

        {/* =====================================
            APPAREILS VPN
        ===================================== */}

        {page === "Appareils" && (
          <section className="clients-page">

            <section className="welcome">
              <div>
                <span className="badge">
                  ● KJVPN DEVICE MANAGER
                </span>

                <h1>
                  Gestion des appareils VPN
                </h1>

                <p>
                  Enregistrez les appareils de vos clients,
                  gérez leurs autorisations et consultez
                  leurs informations.
                </p>
              </div>

              <div className="welcome-symbol">
                ◇
              </div>
            </section>

            <section className="stats-grid">
              {[
                {
                  title: "TOTAL APPAREILS",
                  value: appareils.length,
                  color: "purple",
                  icon: "◇"
                },
                {
                  title: "APPAREILS AUTORISÉS",
                  value: appareilsAutorises,
                  color: "cyan",
                  icon: "✓"
                },
                {
                  title: "APPAREILS BLOQUÉS",
                  value: appareilsBloques,
                  color: "pink",
                  icon: "⊘"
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
                  <small>Gestion administrative</small>
                </div>
              ))}
            </section>

            {/* AJOUT APPAREIL */}

            <div className="panel">
              <div className="panel-header">
                <h3>📱 Enregistrer un appareil</h3>
                <span>SQLite</span>
              </div>

              <form className="client-form" onSubmit={ajouterAppareil}>
                <select
                  className="kj-select"
                  value={clientAppareil}
                  onChange={e => setClientAppareil(e.target.value)}
                  required
                >
                  <option value="">
                    Sélectionner un client
                  </option>

                  {clients.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.nom}
                    </option>
                  ))}
                </select>

                <input
                  placeholder="Nom de l'appareil (ex : Samsung A15)"
                  value={nomAppareil}
                  onChange={e => setNomAppareil(e.target.value)}
                  required
                />

                <input
                  placeholder="Identifiant de l'appareil"
                  value={identifiantAppareil}
                  onChange={e => setIdentifiantAppareil(e.target.value)}
                  required
                />

                <button type="submit" disabled={operation}>
                  + Ajouter l'appareil
                </button>
              </form>

              <p style={{
                marginTop: 15,
                opacity: 0.7,
                fontSize: 13
              }}>
                L'identifiant est actuellement saisi
                manuellement. Plus tard, l'application
                Android pourra transmettre un identifiant
                généré pour son installation.
              </p>
            </div>

            {/* LISTE APPAREILS */}

            <div className="panel">
              <div className="panel-header">
                <h3>📋 Appareils enregistrés</h3>

                <button onClick={chargerDonnees}>
                  ↻ Actualiser
                </button>
              </div>

              <div style={{ marginBottom: 20 }}>
                <input
                  style={{
                    width: "100%",
                    padding: 14,
                    borderRadius: 10,
                    background: "#101226",
                    border: "1px solid #35345a",
                    color: "white",
                    boxSizing: "border-box"
                  }}
                  placeholder="🔎 Rechercher un appareil, client ou identifiant..."
                  value={rechercheAppareil}
                  onChange={e => setRechercheAppareil(e.target.value)}
                />
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Appareil</th>
                      <th>Client</th>
                      <th>Identifiant</th>
                      <th>Statut</th>
                      <th>Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {appareilsFiltres.map(a => (
                      <tr key={a.id}>
                        <td>
                          <strong>{a.nom}</strong>
                        </td>

                        <td>{a.client_nom}</td>

                        <td>
                          <span style={{
                            fontSize: 12,
                            opacity: 0.8,
                            overflowWrap: "anywhere"
                          }}>
                            {a.identifiant}
                          </span>
                        </td>

                        <td>
                          <span className={
                            a.statut === "autorise"
                              ? "client-active"
                              : "kj-expired"
                          }>
                            {a.statut === "autorise"
                              ? "✓ Autorisé"
                              : "⊘ Bloqué"}
                          </span>
                        </td>

                        <td>{formatDate(a.date_creation)}</td>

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
                              onClick={() => ouvrirAppareil(a)}
                            >
                              ✏️ Modifier
                            </button>

                            <button
                              type="button"
                              className="kj-edit-btn"
                              disabled={operation}
                              onClick={() => changerStatutAppareil(a)}
                            >
                              {a.statut === "autorise"
                                ? "⊘ Bloquer"
                                : "✓ Autoriser"}
                            </button>

                            <button
                              type="button"
                              className="delete-btn"
                              disabled={operation}
                              onClick={() => supprimerAppareil(a)}
                            >
                              🗑️ Supprimer
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {appareilsFiltres.length === 0 && (
                  <div className="empty">
                    {rechercheAppareil
                      ? "Aucun appareil ne correspond à la recherche."
                      : "Aucun appareil enregistré."}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* SERVEURS VPN V4.6 */}
        {page === "Serveurs VPN" && <Serveurs />}
        {page === "Vouchers" && <Vouchers />}
        {page === "Revendeurs" && <Revendeurs />}
{page === "Vouchers d'essai" && <VouchersEssaiAdmin />}
{page === "Campagnes d'essai" && <CampagnesEssaiAdmin />}
{page === "Services VPN" && <ServicesVpnAdmin />}
{page === "Support" && <SupportAdmin />}

        {/* AUTRES MODULES */}

        {![
          "Dashboard",
          "Gestion Clients",
          "Forfaits VPN",
          "Abonnements",
          "Appareils",
          "Serveurs VPN",
          "Vouchers"
          ,"Revendeurs"
,"Vouchers d'essai","Campagnes d'essai","Services VPN","Support"
].includes(page) && (
          <section className="panel other-page">
            <div className="page-symbol">⚡</div>
            <h2>{page}</h2>

            <p>
              Ce module sera développé prochainement.
            </p>
          </section>
        )}

      </main>

      {/* =====================================
          MODIFICATION CLIENT
      ===================================== */}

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

              <button
                type="button"
                onClick={() => setClientModifier(null)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={enregistrerClient}>
              <label>Nom du client</label>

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

      {/* =====================================
          MODIFICATION FORFAIT
      ===================================== */}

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

              <button
                type="button"
                onClick={() => setForfaitModifier(null)}
              >
                ✕
              </button>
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

      {/* =====================================
          MODIFICATION ABONNEMENT
      ===================================== */}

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

              <button
                type="button"
                onClick={() => setAbonnementModifier(null)}
              >
                ✕
              </button>
            </div>

            <p className="kj-modal-client">
              Client :{" "}
              <strong>{abonnementModifier.client_nom}</strong>
            </p>

            <div className="kj-modal-info">
              <div>
                <span>Quota actuel</span>
                <strong>
                  {abonnementModifier.quota_restant} Go
                </strong>
              </div>

              <div>
                <span>Expiration actuelle</span>
                <strong>
                  {formatDate(abonnementModifier.expiration)}
                </strong>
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
                  Nouveau quota :{" "}
                  <strong>
                    {arrondirGo(
                      (Number(editQuota) || 0) +
                      Math.max(0, Number(goAjoutes) || 0)
                    )} Go
                  </strong>
                </p>

                <p>
                  Nouvelle expiration :{" "}
                  <strong>
                    {formatDate(calculerExpiration())}
                  </strong>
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

      {/* =====================================
          MODIFICATION APPAREIL
      ===================================== */}

      {appareilModifier && (
        <div
          className="kj-modal-overlay"
          onClick={() => setAppareilModifier(null)}
        >
          <div
            className="kj-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Modifier l'appareil"
            onClick={e => e.stopPropagation()}
          >
            <div className="kj-modal-header">
              <h2>📱 Gérer l'appareil</h2>

              <button
                type="button"
                onClick={() => setAppareilModifier(null)}
              >
                ✕
              </button>
            </div>

            <p className="kj-modal-client">
              Client :{" "}
              <strong>{appareilModifier.client_nom}</strong>
            </p>

            <form onSubmit={enregistrerAppareil}>
              <label>Nom de l'appareil</label>

              <input
                value={editNomAppareil}
                onChange={e => setEditNomAppareil(e.target.value)}
                required
              />

              <label>Identifiant de l'appareil</label>

              <input
                value={editIdentifiantAppareil}
                onChange={e => setEditIdentifiantAppareil(e.target.value)}
                required
              />

              <label>Autorisation de l'appareil</label>

              <select
                className="kj-select"
                value={editStatutAppareil}
                onChange={e => setEditStatutAppareil(e.target.value)}
              >
                <option value="autorise">
                  ✓ Autorisé
                </option>

                <option value="bloque">
                  ⊘ Bloqué
                </option>
              </select>

              <div className="kj-preview">
                <h3>📊 Informations</h3>

                <p>
                  Client :{" "}
                  <strong>{appareilModifier.client_nom}</strong>
                </p>

                <p>
                  Enregistré le :{" "}
                  <strong>
                    {formatDate(appareilModifier.date_creation)}
                  </strong>
                </p>
              </div>

              <div className="kj-modal-actions">
                <button
                  type="button"
                  className="kj-cancel"
                  onClick={() => setAppareilModifier(null)}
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