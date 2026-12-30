import { nombreGo } from "./formatGo.js";
import { useCallback, useEffect, useMemo, useState } from "react";

const BASE = "http://localhost:3001";

const API = {
  stats: `${BASE}/api/revendeur/stats`,
  abonnements: `${BASE}/api/revendeur/abonnements`,
  clients: `${BASE}/api/revendeur/clients`
};

const C = {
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

  bouton: {
    background: `linear-gradient(135deg, ${C.violet}, #2563eb)`,
    color: "#fff",
    border: "none",
    borderRadius: 10,
    padding: "11px 16px",
    fontWeight: 800,
    cursor: "pointer"
  },

  champ: {
    background: "#090e1d",
    color: C.texte,
    border: `1px solid ${C.bordure}`,
    borderRadius: 10,
    padding: "12px 14px"
  }
};

function formatDate(valeur) {
  if (!valeur) return "Non renseignée";

  const date = new Date(valeur);

  if (Number.isNaN(date.getTime())) {
    return "Date invalide";
  }

  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function formatGo(valeur) {
  return `${nombreGo(valeur || 0)} Go`;
}

async function recuperer(url, signal) {
  const reponse = await fetch(url, {
    credentials: "include",
    signal
  });

  const donnees = await reponse.json();

  if (!reponse.ok) {
    throw new Error(
      donnees.erreur || "Impossible de charger les données."
    );
  }

  return donnees;
}

export default function AlertesRevendeur({ changerPage }) {
  const [abonnements, setAbonnements] = useState([]);
  const [clients, setClients] = useState([]);
  const [stats, setStats] = useState(null);

  const [filtre, setFiltre] = useState("toutes");
  const [recherche, setRecherche] = useState("");

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [actualisation, setActualisation] = useState(null);

  const charger = useCallback(async (signal) => {
    setChargement(true);
    setErreur("");

    try {
      const [resultatStats, resultatAbonnements, resultatClients] =
        await Promise.all([
          recuperer(API.stats, signal),
          recuperer(API.abonnements, signal),
          recuperer(API.clients, signal)
        ]);

      if (
        !Array.isArray(resultatAbonnements.abonnements) ||
        !Array.isArray(resultatClients)
      ) {
        throw new Error("Réponse invalide du serveur.");
      }

      setStats(resultatStats);
      setAbonnements(resultatAbonnements.abonnements);
      setClients(resultatClients);
      setActualisation(new Date());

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

  const alertes = useMemo(() => {
    const liste = [];

    // STOCK REVENDEUR

    if (stats && Number(stats.stock_disponible) <= 10) {
      liste.push({
        id: "stock-faible",
        type: "stock",
        titre: "Stock de Go faible",
        description:
          `Il vous reste ${formatGo(stats.stock_disponible)}. ` +
          "Contactez le Super Admin pour une recharge.",
        priorite: Number(stats.stock_disponible) <= 0
          ? "critique"
          : "importante",
        couleur: C.orange,
        page: "Tableau de bord"
      });
    }

    // ABONNEMENTS

    for (const abonnement of abonnements) {
      const nom = abonnement.client_nom || "Client inconnu";

      if (abonnement.statut === "expire") {
        liste.push({
          id: `expiration-${abonnement.id}`,
          type: "expiration",
          titre: "Abonnement expiré",
          description:
            `${nom} — Expiration : ` +
            formatDate(abonnement.expiration),
          priorite: "critique",
          couleur: C.rouge,
          page: "Mes abonnements"
        });
      }

      if (abonnement.statut === "epuise") {
        liste.push({
          id: `epuise-${abonnement.id}`,
          type: "quota",
          titre: "Quota épuisé",
          description:
            `${nom} — Quota restant : ` +
            formatGo(abonnement.quota_restant),
          priorite: "critique",
          couleur: C.rouge,
          page: "Mes abonnements"
        });
      }

      if (abonnement.alerte_quota) {
        liste.push({
          id: `quota-${abonnement.id}`,
          type: "quota",
          titre: "Quota faible",
          description:
            `${nom} — Seulement ` +
            formatGo(abonnement.quota_restant) +
            " restant(s).",
          priorite: "importante",
          couleur: C.orange,
          page: "Mes abonnements"
        });
      }

      if (abonnement.alerte_expiration) {
        liste.push({
          id: `proche-${abonnement.id}`,
          type: "expiration",
          titre: "Expiration proche",
          description:
            `${nom} — Expiration prévue le ` +
            formatDate(abonnement.expiration),
          priorite: "importante",
          couleur: C.orange,
          page: "Mes abonnements"
        });
      }
    }

    // CLIENTS SUSPENDUS

    for (const client of clients) {
      if (
        String(client.statut || "").toLowerCase() ===
        "suspendu"
      ) {
        liste.push({
          id: `client-${client.id}`,
          type: "client",
          titre: "Client suspendu",
          description:
            `${client.nom} — Compte administrativement suspendu.`,
          priorite: "information",
          couleur: C.violet,
          page: "Mes clients"
        });
      }
    }

    const ordre = {
      critique: 0,
      importante: 1,
      information: 2
    };

    return liste.sort(
      (a, b) =>
        ordre[a.priorite] - ordre[b.priorite]
    );
  }, [abonnements, clients, stats]);

  const alertesFiltrees = useMemo(() => {
    const terme = recherche.trim().toLowerCase();

    return alertes.filter((alerte) => {
      if (
        filtre !== "toutes" &&
        alerte.type !== filtre
      ) {
        return false;
      }

      if (
        terme &&
        !`${alerte.titre} ${alerte.description}`
          .toLowerCase()
          .includes(terme)
      ) {
        return false;
      }

      return true;
    });
  }, [alertes, filtre, recherche]);

  const critiques = alertes.filter(
    (alerte) => alerte.priorite === "critique"
  ).length;

  const importantes = alertes.filter(
    (alerte) => alerte.priorite === "importante"
  ).length;

  const informations = alertes.filter(
    (alerte) => alerte.priorite === "information"
  ).length;

  const cartes = [
    ["Total alertes", alertes.length, C.bleu],
    ["Critiques", critiques, C.rouge],
    ["Importantes", importantes, C.orange],
    ["Informations", informations, C.violet]
  ];

  return (
    <div style={{ color: C.texte, width: "100%" }}>

      {/* EN-TETE */}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 15,
          marginBottom: 24
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>
            Centre d'Alertes
            <span style={{ color: C.violet }}>
              {" "}PRO
            </span>
          </h1>

          <p style={{ color: C.secondaire }}>
            Surveillance des quotas, expirations,
            clients et stock revendeur.
          </p>
        </div>

        <button
          style={styles.bouton}
          onClick={() => charger()}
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
        {cartes.map(([titre, valeur, couleur]) => (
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
            flex: "1 1 240px"
          }}
          placeholder="Rechercher une alerte ou un client..."
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />

        <select
          style={styles.champ}
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
        >
          <option value="toutes">Toutes les alertes</option>
          <option value="quota">Quotas</option>
          <option value="expiration">Expirations</option>
          <option value="stock">Stock revendeur</option>
          <option value="client">Clients suspendus</option>
        </select>

        <button
          style={{
            ...styles.bouton,
            background: "#29344d"
          }}
          onClick={() => {
            setRecherche("");
            setFiltre("toutes");
          }}
        >
          Réinitialiser
        </button>
      </div>

      {/* LISTE DES ALERTES */}

      <div style={{ display: "grid", gap: 14 }}>
        {alertesFiltrees.map((alerte) => (
          <div
            key={alerte.id}
            style={{
              ...styles.carte,
              borderLeft:
                `4px solid ${alerte.couleur}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 15
            }}
          >
            <div style={{ flex: "1 1 260px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap"
                }}
              >
                <strong
                  style={{
                    fontSize: 16,
                    color: alerte.couleur
                  }}
                >
                  ⚠ {alerte.titre}
                </strong>

                <span
                  style={{
                    fontSize: 11,
                    color: alerte.couleur,
                    border:
                      `1px solid ${alerte.couleur}55`,
                    borderRadius: 20,
                    padding: "4px 9px"
                  }}
                >
                  {alerte.priorite}
                </span>
              </div>

              <p
                style={{
                  marginBottom: 0,
                  color: C.secondaire,
                  fontSize: 13
                }}
              >
                {alerte.description}
              </p>
            </div>

            <button
              style={styles.bouton}
              onClick={() =>
                changerPage?.(alerte.page)
              }
            >
              Consulter →
            </button>
          </div>
        ))}
      </div>

      {!chargement &&
        !erreur &&
        alertesFiltrees.length === 0 && (
          <div
            style={{
              ...styles.carte,
              textAlign: "center",
              padding: 35,
              color: C.vert
            }}
          >
            {alertes.length === 0
              ? "✓ Aucune alerte détectée actuellement."
              : "Aucune alerte ne correspond aux filtres."}
          </div>
        )}

      {/* NOTE */}

      <div
        style={{
          marginTop: 22,
          color: C.secondaire,
          fontSize: 12,
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10
        }}
      >
        <span>
          Alertes calculées à partir des données SQLite.
          Seuil stock : 10 Go. Seuil quota : 1 Go.
          Expiration proche : 3 jours.
        </span>

        <span>
          {actualisation
            ? `Actualisé à ${actualisation.toLocaleTimeString("fr-FR")}`
            : "En attente d'actualisation"}
        </span>
      </div>
    </div>
  );
}