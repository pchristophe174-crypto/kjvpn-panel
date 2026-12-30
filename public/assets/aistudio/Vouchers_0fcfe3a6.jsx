import { useEffect, useState } from "react";

const API = "http://localhost:3001";

async function requete(route, options = {}) {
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
    : date.toLocaleString("fr-FR");
}

function Vouchers() {
  const [vouchers, setVouchers] = useState([]);
  const [forfaits, setForfaits] = useState([]);
  const [clients, setClients] = useState([]);

  const [chargement, setChargement] = useState(true);
  const [operation, setOperation] = useState(false);
  const [erreur, setErreur] = useState("");

  const [forfaitSelectionne, setForfaitSelectionne] = useState("");
  const [quantite, setQuantite] = useState("1");

  const [codeUtilisation, setCodeUtilisation] = useState("");
  const [clientSelectionne, setClientSelectionne] = useState("");

  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("tous");

  async function chargerDonnees() {
    try {
      setErreur("");

      const [v, f, c] = await Promise.all([
        requete("/api/vouchers"),
        requete("/api/forfaits"),
        requete("/api/clients")
      ]);

      setVouchers(v);
      setForfaits(f);
      setClients(c);

      return true;
    } catch (error) {
      setErreur(error.message);
      return false;
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    chargerDonnees();
  }, []);

  async function executer(action, message) {
    if (operation) return false;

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

  async function genererVouchers(e) {
    e.preventDefault();

    const nombre = Number(quantite);

    if (!forfaitSelectionne || nombre < 1 || nombre > 100) {
      alert("Sélectionne un forfait et une quantité entre 1 et 100.");
      return;
    }

    const succes = await executer(
      () => requete("/api/vouchers/generer", {
        method: "POST",
        body: JSON.stringify({
          forfait_id: forfaitSelectionne,
          quantite: nombre
        })
      }),
      `${nombre} voucher(s) généré(s) !`
    );

    if (succes) setQuantite("1");
  }

  async function utiliserVoucher(e) {
    e.preventDefault();

    if (!codeUtilisation.trim() || !clientSelectionne) {
      alert("Sélectionne un client et saisis un code.");
      return;
    }

    if (!window.confirm(
      "Utiliser ce voucher pour recharger le client sélectionné ?"
    )) return;

    const succes = await executer(
      () => requete("/api/vouchers/utiliser", {
        method: "POST",
        body: JSON.stringify({
          code: codeUtilisation.trim(),
          client_id: clientSelectionne
        })
      }),
      "Voucher utilisé ! Abonnement rechargé dans SQLite."
    );

    if (succes) {
      setCodeUtilisation("");
      setClientSelectionne("");
    }
  }

  async function changerStatut(voucher) {
    const nouveau =
      voucher.statut === "disponible"
        ? "desactive"
        : "disponible";

    if (!window.confirm(
      `${nouveau === "desactive" ? "Désactiver" : "Réactiver"} ce voucher ?`
    )) return;

    await executer(
      () => requete(`/api/vouchers/${voucher.id}`, {
        method: "PUT",
        body: JSON.stringify({ statut: nouveau })
      }),
      "Statut du voucher modifié."
    );
  }

  async function supprimerVoucher(voucher) {
    if (!window.confirm(
      `Supprimer définitivement le voucher ${voucher.code} ?`
    )) return;

    await executer(
      () => requete(`/api/vouchers/${voucher.id}`, {
        method: "DELETE"
      }),
      "Voucher supprimé."
    );
  }

  const disponibles = vouchers.filter(
    v => v.statut === "disponible"
  ).length;

  const utilises = vouchers.filter(
    v => v.statut === "utilise"
  ).length;

  const desactives = vouchers.filter(
    v => v.statut === "desactive"
  ).length;

  const vouchersFiltres = vouchers.filter(v => {
    const texte = recherche.toLowerCase().trim();

    const correspond =
      v.code.toLowerCase().includes(texte) ||
      (v.forfait_nom || "").toLowerCase().includes(texte) ||
      (v.client_nom || "").toLowerCase().includes(texte);

    return correspond &&
      (filtre === "tous" || v.statut === filtre);
  });

  return (
    <section className="clients-page">

      {/* EN-TETE */}

      <section className="welcome">
        <div>
          <span className="badge">
            ● KJVPN VOUCHER MANAGER V4.7
          </span>

          <h1>Gestion des vouchers VPN</h1>

          <p>
            Générez des codes prépayés, rechargez les abonnements
            et suivez leur utilisation depuis KJVPN.
          </p>
        </div>

        <div className="welcome-symbol">◆</div>
      </section>

      {/* STATISTIQUES */}

      <section className="stats-grid">
        {[
          {
            title: "TOTAL VOUCHERS",
            value: vouchers.length,
            color: "purple"
          },
          {
            title: "DISPONIBLES",
            value: disponibles,
            color: "cyan"
          },
          {
            title: "UTILISÉS",
            value: utilises,
            color: "blue"
          },
          {
            title: "DÉSACTIVÉS",
            value: desactives,
            color: "pink"
          }
        ].map(stat => (
          <div
            className={`stat-card ${stat.color}`}
            key={stat.title}
          >
            <div className="stat-icon">◆</div>
            <span>{stat.title}</span>
            <h2>{stat.value}</h2>
            <small>Statistiques SQLite</small>
          </div>
        ))}
      </section>

      {erreur && (
        <div className="panel">
          <p style={{ color: "#ff6b8a" }}>
            Erreur backend : {erreur}
          </p>
          <button onClick={chargerDonnees}>Réessayer</button>
        </div>
      )}

      {/* GENERATION */}

      <div className="panel">
        <div className="panel-header">
          <h3>◆ Générer des vouchers</h3>
          <span>Codes prépayés</span>
        </div>

        <form
          className="client-form"
          onSubmit={genererVouchers}
        >
          <select
            className="kj-select"
            value={forfaitSelectionne}
            onChange={e => setForfaitSelectionne(e.target.value)}
            required
          >
            <option value="">Sélectionner un forfait</option>

            {forfaits.map(f => (
              <option key={f.id} value={f.id}>
                {f.nom} — {f.volume} Go — {f.duree} jours —
                {" "}{Number(f.prix).toLocaleString("fr-FR")} FCFA
              </option>
            ))}
          </select>

          <input
            type="number"
            min="1"
            max="100"
            step="1"
            placeholder="Quantité"
            value={quantite}
            onChange={e => setQuantite(e.target.value)}
            required
          />

          <button disabled={operation}>
            + Générer les codes
          </button>
        </form>
      </div>

      {/* UTILISATION */}

      <div className="panel">
        <div className="panel-header">
          <h3>⚡ Utiliser un voucher</h3>
          <span>Recharge automatique</span>
        </div>

        <form
          className="client-form"
          onSubmit={utiliserVoucher}
        >
          <select
            className="kj-select"
            value={clientSelectionne}
            onChange={e => setClientSelectionne(e.target.value)}
            required
          >
            <option value="">Sélectionner un client</option>

            {clients
              .filter(c => c.statut === "actif")
              .map(c => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
          </select>

          <input
            placeholder="Code du voucher (KJ-...)"
            value={codeUtilisation}
            onChange={e => setCodeUtilisation(e.target.value)}
            required
          />

          <button disabled={operation}>
            Utiliser et recharger
          </button>
        </form>

        <p style={{
          marginTop: 15,
          fontSize: 13,
          opacity: 0.75
        }}>
          Les Go sont cumulés et les jours sont ajoutés à
          l'expiration existante si l'abonnement est encore valide.
          Un code ne peut être utilisé qu'une seule fois.
        </p>
      </div>

      {/* LISTE */}

      <div className="panel">
        <div className="panel-header">
          <h3>Liste des vouchers</h3>
          <button onClick={chargerDonnees}>
            ↻ Actualiser
          </button>
        </div>

        <div className="client-form" style={{ marginBottom: 20 }}>
          <input
            placeholder="Rechercher un code, forfait ou client..."
            value={recherche}
            onChange={e => setRecherche(e.target.value)}
          />

          <select
            className="kj-select"
            value={filtre}
            onChange={e => setFiltre(e.target.value)}
          >
            <option value="tous">Tous les statuts</option>
            <option value="disponible">Disponibles</option>
            <option value="utilise">Utilisés</option>
            <option value="desactive">Désactivés</option>
          </select>
        </div>

        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Forfait</th>
                <th>Volume</th>
                <th>Durée</th>
                <th>Prix</th>
                <th>Statut</th>
                <th>Client</th>
                <th>Création</th>
                <th>Utilisation</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {vouchersFiltres.map(v => (
                <tr key={v.id}>
                  <td>
                    <strong style={{
                      fontSize: 12,
                      letterSpacing: 0.5,
                      overflowWrap: "anywhere"
                    }}>
                      {v.code}
                    </strong>
                  </td>

                  <td>{v.forfait_nom || "—"}</td>
                  <td>{v.volume} Go</td>
                  <td>{v.duree} jours</td>
                  <td>
                    {Number(v.prix || 0).toLocaleString("fr-FR")} FCFA
                  </td>

                  <td>
                    <span className={
                      v.statut === "disponible"
                        ? "client-active"
                        : "kj-expired"
                    }>
                      {v.statut === "disponible"
                        ? "Disponible"
                        : v.statut === "utilise"
                          ? "Utilisé"
                          : "Désactivé"}
                    </span>
                  </td>

                  <td>{v.client_nom || "—"}</td>
                  <td>{formatDate(v.date_creation)}</td>
                  <td>{formatDate(v.date_utilisation)}</td>

                  <td>
                    {v.statut !== "utilise" ? (
                      <div style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap"
                      }}>
                        <button
                          className="kj-edit-btn"
                          disabled={operation}
                          onClick={() => changerStatut(v)}
                        >
                          {v.statut === "disponible"
                            ? "Désactiver"
                            : "Réactiver"}
                        </button>

                        <button
                          className="delete-btn"
                          disabled={operation}
                          onClick={() => supprimerVoucher(v)}
                        >
                          Supprimer
                        </button>
                      </div>
                    ) : (
                      <span style={{ opacity: 0.6 }}>
                        Code utilisé
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {chargement && (
            <div className="empty">
              Chargement des vouchers...
            </div>
          )}

          {!chargement && vouchersFiltres.length === 0 && (
            <div className="empty">
              Aucun voucher trouvé.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default Vouchers;