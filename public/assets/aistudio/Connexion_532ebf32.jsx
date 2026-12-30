import { useState } from "react";

const API = "http://localhost:3001";

function Connexion({ onConnexion }) {
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [voirMotDePasse, setVoirMotDePasse] = useState(false);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");

  async function connecter(e) {
    e.preventDefault();

    if (chargement) return;

    setChargement(true);
    setErreur("");

    try {
      const response = await fetch(
        `${API}/api/auth/connexion`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            identifiant,
            mot_de_passe: motDePasse
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.erreur || "Connexion impossible."
        );
      }

      setMotDePasse("");

      if (onConnexion) {
        onConnexion(data.utilisateur);
      }

    } catch (error) {
      setErreur(error.message);

    } finally {
      setChargement(false);
    }
  }

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background:
        "radial-gradient(circle at 20% 20%, #241052, transparent 40%)," +
        "radial-gradient(circle at 80% 80%, #082c54, transparent 40%)," +
        "#070914",
      padding: 20,
      boxSizing: "border-box",
      fontFamily: "Arial, sans-serif"
    }}>

      <div style={{
        width: "100%",
        maxWidth: 430,
        padding: 38,
        borderRadius: 22,
        background: "rgba(16, 18, 38, 0.96)",
        border: "1px solid #37315f",
        boxShadow: "0 0 70px rgba(115, 62, 255, 0.18)",
        color: "#fff"
      }}>

        <div style={{
          textAlign: "center",
          marginBottom: 32
        }}>
          <div style={{
            fontSize: 50,
            marginBottom: 12,
            color: "#9d75ff"
          }}>
            ⚡
          </div>

          <h1 style={{
            fontSize: 34,
            letterSpacing: 3,
            margin: 0
          }}>
            KJVPN
          </h1>

          <p style={{
            color: "#9a9ab8",
            fontSize: 12,
            letterSpacing: 3,
            marginTop: 10
          }}>
            SUPER ADMIN CONTROL CENTER
          </p>
        </div>

        <form onSubmit={connecter}>

          <label style={{
            display: "block",
            marginBottom: 9,
            fontSize: 13,
            color: "#bab9d5"
          }}>
            Identifiant administrateur
          </label>

          <input
            type="text"
            autoComplete="username"
            value={identifiant}
            onChange={e => setIdentifiant(e.target.value)}
            placeholder="Votre identifiant"
            required
            style={{
              width: "100%",
              padding: "15px 16px",
              marginBottom: 22,
              borderRadius: 11,
              border: "1px solid #37375e",
              background: "#0a0d20",
              color: "white",
              boxSizing: "border-box",
              outline: "none"
            }}
          />

          <label style={{
            display: "block",
            marginBottom: 9,
            fontSize: 13,
            color: "#bab9d5"
          }}>
            Mot de passe
          </label>

          <div style={{
            position: "relative",
            marginBottom: 22
          }}>
            <input
              type={voirMotDePasse ? "text" : "password"}
              autoComplete="current-password"
              value={motDePasse}
              onChange={e => setMotDePasse(e.target.value)}
              placeholder="Votre mot de passe"
              required
              style={{
                width: "100%",
                padding: "15px 100px 15px 16px",
                borderRadius: 11,
                border: "1px solid #37375e",
                background: "#0a0d20",
                color: "white",
                boxSizing: "border-box",
                outline: "none"
              }}
            />

            <button
              type="button"
              onClick={() => setVoirMotDePasse(!voirMotDePasse)}
              aria-label={
                voirMotDePasse
                  ? "Masquer le mot de passe"
                  : "Afficher le mot de passe"
              }
              style={{
                position: "absolute",
                right: 9,
                top: "50%",
                transform: "translateY(-50%)",
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid #45416b",
                background: "#1b1b3b",
                color: "#c6b6ff",
                fontSize: 12,
                cursor: "pointer"
              }}
            >
              {voirMotDePasse ? "Masquer" : "Afficher"}
            </button>
          </div>

          {erreur && (
            <div style={{
              padding: 13,
              marginBottom: 20,
              borderRadius: 9,
              background: "rgba(255, 65, 100, 0.12)",
              border: "1px solid #a93252",
              color: "#ff829a",
              fontSize: 13
            }}>
              {erreur}
            </div>
          )}

          <button
            type="submit"
            disabled={chargement}
            style={{
              width: "100%",
              padding: 16,
              border: "none",
              borderRadius: 11,
              background:
                "linear-gradient(90deg, #813dff, #386dff)",
              color: "white",
              fontWeight: "bold",
              fontSize: 15,
              cursor: chargement ? "wait" : "pointer",
              opacity: chargement ? 0.7 : 1,
              boxShadow:
                "0 8px 25px rgba(105, 65, 255, 0.3)"
            }}
          >
            {chargement
              ? "Connexion en cours..."
              : "SE CONNECTER"}
          </button>

        </form>

        <div style={{
          textAlign: "center",
          marginTop: 30,
          paddingTop: 20,
          borderTop: "1px solid #2b2b4c",
          color: "#777994",
          fontSize: 12
        }}>
          🔒 Accès sécurisé KJVPN V4.8
        </div>
      </div>
    </div>
  );
}

export default Connexion;