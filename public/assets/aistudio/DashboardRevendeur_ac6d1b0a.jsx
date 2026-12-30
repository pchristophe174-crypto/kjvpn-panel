import { nombreGo } from "./formatGo.js";
import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:3001/api/revendeur/stats";

const C = {
  fond: "#070914",
  carte: "#111629",
  violet: "#a78bfa",
  bleu: "#38bdf8",
  vert: "#34d399",
  jaune: "#fbbf24",
  rouge: "#fb7185",
  texte: "#e5e7eb",
  secondaire: "#94a3b8",
  bordure: "rgba(139,92,246,0.3)"
};

const styleCarte = {
  background: C.carte,
  border: `1px solid ${C.bordure}`,
  borderRadius: 18,
  padding: 22,
  boxShadow: "0 10px 35px rgba(0,0,0,0.22)"
};

const styleBouton = {
  padding: "12px 18px",
  borderRadius: 12,
  border: `1px solid ${C.bordure}`,
  background: "linear-gradient(90deg,#7138d8,#2563eb)",
  color: "white",
  cursor: "pointer",
  fontWeight: "bold"
};

function CarteStat({ titre, valeur, icone, couleur }) {
  return (
    <div style={styleCarte}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          alignItems: "center"
        }}
      >
        <span
          style={{
            fontSize: 12,
            letterSpacing: 1,
            fontWeight: 700,
            color: C.secondaire
          }}
        >
          {titre}
        </span>

        <span
          style={{
            fontSize: 22,
            color: couleur || C.bleu
          }}
        >
          {icone}
        </span>
      </div>

      <h2
        style={{
          fontSize: 29,
          margin: "20px 0 0",
          color: couleur || C.bleu
        }}
      >
        {valeur}
      </h2>
    </div>
  );
}

function GraphiqueDistributions({ donnees }) {
  const maintenant = new Date();

  const jours = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(maintenant);
    date.setDate(maintenant.getDate() - (6 - index));

    const cle = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");

    const entree = donnees.find(
      (item) => item.jour === cle
    );

    return {
      jour: date.toLocaleDateString("fr-FR", {
        weekday: "short"
      }),
      go: Number(entree?.go || 0)
    };
  });

  const maximum = Math.max(
    1,
    ...jours.map((jour) => jour.go)
  );

  return (
    <div style={styleCarte}>
      <h2 style={{ marginTop: 0 }}>
        📊 Distributions des 7 derniers jours
      </h2>

      <p style={{ color: C.secondaire }}>
        Volumes de Go attribués aux clients.
        Il ne s'agit pas encore du trafic VPN réel.
      </p>

      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-around",
          gap: 14,
          height: 240,
          marginTop: 25,
          paddingBottom: 10
        }}
      >
        {jours.map((jour, index) => {
          const hauteur = jour.go > 0
            ? Math.max(8, (jour.go / maximum) * 170)
            : 3;

          return (
            <div
              key={index}
              style={{
                flex: 1,
                maxWidth: 90,
                textAlign: "center"
              }}
            >
              <div
                style={{
                  color: C.bleu,
                  fontSize: 12,
                  marginBottom: 8
                }}
              >
                {nombreGo(jour.go)} Go
              </div>

              <div
                title={`${jour.go} Go`}
                style={{
                  height: hauteur,
                  borderRadius: "10px 10px 3px 3px",
                  background:
                    "linear-gradient(180deg,#38bdf8,#7138d8)",
                  boxShadow:
                    "0 0 18px rgba(56,189,248,0.2)",
                  transition: "height 0.3s"
                }}
              />

              <div
                style={{
                  marginTop: 10,
                  color: C.secondaire,
                  fontSize: 12
                }}
              >
                {jour.jour}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardRevendeur({ changerPage }) {
  const [stats, setStats] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const chargerStats = useCallback(async () => {
    setChargement(true);
    setErreur("");

    try {
      const reponse = await fetch(API, {
        credentials: "include"
      });

      const donnees = await reponse.json();

      if (!reponse.ok) {
        throw new Error(
          donnees.erreur || "Impossible de charger les statistiques."
        );
      }

      setStats(donnees);
    } catch (error) {
      setErreur(error.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    chargerStats();
  }, [chargerStats]);

  const stock = Number(stats?.stock_disponible || 0);
  const quota = Number(stats?.quota_total_attribue || 0);
  const distribues = Number(stats?.go_distribues || 0);

  const pourcentage = quota > 0
    ? Math.min(100, Math.max(0, (distribues / quota) * 100))
    : 0;

  const cartes = [
    ["MES CLIENTS", stats?.clients_total ?? 0, "♙", C.bleu],
    ["CLIENTS ACTIFS", stats?.clients_actifs ?? 0, "●", C.vert],
    ["ABONNEMENTS ACTIFS", stats?.abonnements_actifs ?? 0, "◈", C.violet],
    ["ABONNEMENTS EXPIRÉS", stats?.abonnements_expires ?? 0, "⚠", C.rouge],
    ["GO DISTRIBUÉS", `${nombreGo(distribues)} Go`, "↗", C.jaune],
    ["OPÉRATIONS", stats?.operations_total ?? 0, "◎", C.bleu]
  ];

  return (
    <div style={{ color: C.texte }}>
      {erreur && (
        <div
          role="alert"
          style={{
            ...styleCarte,
            background: "#451a24",
            color: "#fecaca",
            marginBottom: 20
          }}
        >
          {erreur}
        </div>
      )}

      <div
        style={{
          ...styleCarte,
          marginBottom: 25,
          borderColor: "rgba(56,189,248,0.45)",
          background:
            "linear-gradient(135deg,#0c1730,#0a1020)"
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 15
          }}
        >
          <div>
            <div
              style={{
                color: C.bleu,
                letterSpacing: 2,
                fontWeight: 800,
                fontSize: 13
              }}
            >
              ⚡ MON ENVELOPPE DE GO
            </div>

            <h1
              style={{
                color: "white",
                fontSize: 38,
                margin: "15px 0 5px"
              }}
            >
              {chargement
                ? "Chargement..."
                : `${nombreGo(stock)} Go`}
            </h1>

            <p style={{ color: C.secondaire }}>
              Stock actuellement disponible
            </p>
          </div>

          <button
            style={{
              ...styleBouton,
              alignSelf: "center"
            }}
            onClick={chargerStats}
            disabled={chargement}
          >
            {chargement
              ? "Actualisation..."
              : "↻ Actualiser"}
          </button>
        </div>

        <div
          style={{
            marginTop: 25,
            display: "flex",
            justifyContent: "space-between",
            gap: 10,
            color: C.secondaire,
            fontSize: 13
          }}
        >
          <span>Go distribués : {nombreGo(distribues)}</span>
          <span>Quota net attribué : {nombreGo(quota)}</span>
        </div>

        <div
          style={{
            height: 12,
            marginTop: 12,
            background: "#20283d",
            borderRadius: 20,
            overflow: "hidden"
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${pourcentage}%`,
              background:
                "linear-gradient(90deg,#7138d8,#38bdf8)",
              borderRadius: 20
            }}
          />
        </div>

        <p
          style={{
            color: C.secondaire,
            fontSize: 12,
            marginTop: 10
          }}
        >
          {pourcentage.toFixed(1)} % du quota net attribué a été distribué.
        </p>
      </div>

      <h2>📊 Vue d'ensemble</h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit,minmax(190px,1fr))",
          gap: 16,
          marginBottom: 25
        }}
      >
        {cartes.map(([titre, valeur, icone, couleur]) => (
          <CarteStat
            key={titre}
            titre={titre}
            valeur={chargement ? "..." : valeur}
            icone={icone}
            couleur={couleur}
          />
        ))}
      </div>

      {stats?.alertes_quota?.length > 0 && (
        <div
          role="alert"
          style={{
            ...styleCarte,
            marginBottom: 25,
            background: "#3b1724",
            borderColor: "#be3455"
          }}
        >
          <h3 style={{ color: C.rouge }}>
            ⚠ Alertes de quota faible
          </h3>

          {stats.alertes_quota.map((client) => (
            <p key={client.id}>
              {client.nom} :
              <strong>
                {" "}{nombreGo(Number(client.quota_restant))} Go
              </strong>
              {" "}restant(s)
            </p>
          ))}
        </div>
      )}

      <div style={{ marginBottom: 25 }}>
        <GraphiqueDistributions
          donnees={stats?.graphique_7_jours || []}
        />
      </div>

      <div style={styleCarte}>
        <h2 style={{ marginTop: 0 }}>
          ⚡ Accès rapides
        </h2>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit,minmax(180px,1fr))",
            gap: 15
          }}
        >
          {[
            ["👥 Mes clients", "Mes clients"],
            ["📦 Forfaits Data", "Distribuer des Go"],
            ["📊 Abonnements", "Mes abonnements"],
            ["🕘 Historique", "Historique"]
          ].map(([titre, destination]) => (
            <button
              key={destination}
              type="button"
              style={styleBouton}
              onClick={() => changerPage(destination)}
            >
              {titre}
            </button>
          ))}
        </div>
      </div>

      <p
        style={{
          marginTop: 20,
          color: C.secondaire,
          fontSize: 12
        }}
      >
        Les statistiques affichées proviennent de SQLite.
        Le trafic VPN réel sera disponible après connexion
        de l'infrastructure VPN KJVPN.
      </p>
    </div>
  );
}