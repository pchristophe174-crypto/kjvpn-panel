import { useEffect, useState } from "react";
import App from "./App";
import Connexion from "./Connexion";
import PanneauRevendeur from "./PanneauRevendeur";

const API = "http://localhost:3001";

function AuthGate() {
  const [utilisateur, setUtilisateur] = useState(null);
  const [verification, setVerification] = useState(true);
  const [erreur, setErreur] = useState("");

  async function verifierSession() {
    setVerification(true);
    setErreur("");

    try {
      const response = await fetch(
        `${API}/api/auth/session`,
        {
          credentials: "include"
        }
      );

      if (response.status === 401) {
        setUtilisateur(null);
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.erreur || "Erreur de vérification."
        );
      }

      setUtilisateur(data.utilisateur);

    } catch (error) {
      setErreur(error.message);
      setUtilisateur(null);

    } finally {
      setVerification(false);
    }
  }

  useEffect(() => {
    verifierSession();
  }, []);

  async function deconnecter() {
    try {
      const response = await fetch(
        `${API}/api/auth/deconnexion`,
        {
          method: "POST",
          credentials: "include"
        }
      );

      if (!response.ok) {
        throw new Error("Déconnexion impossible.");
      }

      setUtilisateur(null);

    } catch (error) {
      alert(error.message);
    }
  }

  if (verification) {
    return (
      <div style={{
        minHeight: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        background: "#070914",
        color: "#b9a6ff",
        fontFamily: "Arial, sans-serif"
      }}>
        Vérification de la session KJVPN...
      </div>
    );
  }

  if (!utilisateur) {
    return (
      <>
        {erreur && (
          <div style={{
            padding: 12,
            background: "#251020",
            color: "#ff829a",
            textAlign: "center"
          }}>
            {erreur}
          </div>
        )}

        <Connexion
          onConnexion={setUtilisateur}
        />
      </>
    );
  }

  return (
    <div>
      <div style={{
        position: "fixed",
        top: 12,
        right: 20,
        zIndex: 9999
      }}>
        <button
          type="button"
          onClick={deconnecter}
          style={{
            padding: "10px 17px",
            borderRadius: 10,
            border: "1px solid #51458a",
            background:
              "linear-gradient(90deg, #813dff, #386dff)",
            color: "#fff",
            cursor: "pointer",
            fontWeight: "bold",
            boxShadow:
              "0 5px 20px rgba(100, 60, 255, 0.3)"
          }}
        >
          Déconnexion
        </button>
      </div>

      {utilisateur.role === "super_admin" ? (
        <App />
      ) : utilisateur.role === "revendeur" ? (
        <PanneauRevendeur utilisateur={utilisateur} />
      ) : (
        <div style={{
          minHeight: "100vh",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          background: "#070914",
          color: "#ff829a"
        }}>
          Accès refusé : rôle non autorisé.
        </div>
      )}
    </div>
  );
}

export default AuthGate;