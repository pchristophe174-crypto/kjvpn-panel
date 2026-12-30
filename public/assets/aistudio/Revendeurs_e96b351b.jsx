import { nombreGo } from "./formatGo.js";
import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:3001/api/revendeurs";

const couleurs = {
  fond: "#090b18",
  carte: "#111629",
  bordure: "rgba(139,92,246,0.25)",
  violet: "#a78bfa",
  bleu: "#38bdf8",
  texte: "#e5e7eb",
  secondaire: "#94a3b8",
};

const champStyle = {
  width: "100%",
  padding: "13px",
  borderRadius: 12,
  border: `1px solid ${couleurs.bordure}`,
  background: "#080d1c",
  color: "white",
  outline: "none",
  boxSizing: "border-box",
};

const boutonStyle = {
  padding: "11px 16px",
  border: "1px solid rgba(167,139,250,0.4)",
  borderRadius: 12,
  background: "linear-gradient(135deg,#6d28d9,#2563eb)",
  color: "white",
  cursor: "pointer",
  fontWeight: 700,
};

async function api(url = "", options = {}) {
  const reponse = await fetch(`${API}${url}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const texte = await reponse.text();

  let donnees;

  try {
    donnees = texte ? JSON.parse(texte) : {};
  } catch {
    throw new Error("Réponse invalide du serveur.");
  }

  if (!reponse.ok) {
    throw new Error(donnees.erreur || "Erreur API.");
  }

  return donnees;
}

function Carte({ enfants, style = {} }) {
  return (
    <div
      style={{
        background: couleurs.carte,
        border: `1px solid ${couleurs.bordure}`,
        borderRadius: 20,
        padding: 22,
        boxShadow: "0 10px 35px rgba(0,0,0,0.2)",
        ...style,
      }}
    >
      {enfants}
    </div>
  );
}

export default function Revendeurs() {
  const [revendeurs, setRevendeurs] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [operation, setOperation] = useState(false);

  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [afficherMotDePasse, setAfficherMotDePasse] = useState(false);
  const [stockInitial, setStockInitial] = useState("0");

  const [selection, setSelection] = useState(null);
  const [typeMouvement, setTypeMouvement] = useState("recharge");
  const [quantite, setQuantite] = useState("");
  const [description, setDescription] = useState("");

  const [historique, setHistorique] = useState([]);
  const [historiqueOuvert, setHistoriqueOuvert] = useState(false);

  const charger = useCallback(async () => {
    try {
      const donnees = await api();
      setRevendeurs(donnees);
      setErreur("");
    } catch (e) {
      setErreur(e.message);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  async function creer(e) {
    e.preventDefault();

    if (operation) return;

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api("", {
        method: "POST",
        body: JSON.stringify({
          identifiant: identifiant.trim(),
          mot_de_passe: motDePasse,
          stock_go: Number(stockInitial),
        }),
      });

      setIdentifiant("");
      setMotDePasse("");
      setStockInitial("0");

      setMessage("Compte revendeur créé avec succès.");
      await charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setOperation(false);
    }
  }

  async function modifierStock(e) {
    e.preventDefault();

    if (!selection || operation) return;

    if (
      !window.confirm(
        `Confirmer ${typeMouvement} de ${quantite} Go pour ${selection.identifiant} ?`
      )
    ) {
      return;
    }

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api(`/${selection.id}/stock`, {
        method: "POST",
        body: JSON.stringify({
          type: typeMouvement,
          quantite_go: Number(quantite),
          description,
        }),
      });

      setSelection(null);
      setQuantite("");
      setDescription("");

      setMessage("Stock de Go mis à jour avec succès.");
      await charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setOperation(false);
    }
  }

  async function changerStatut(revendeur) {
    if (operation) return;

    const nouveauStatut =
      revendeur.statut === "actif" ? "suspendu" : "actif";

    if (
      !window.confirm(
        `Confirmer le changement de statut de ${revendeur.identifiant} ?`
      )
    ) {
      return;
    }

    setOperation(true);
    setErreur("");
    setMessage("");

    try {
      await api(`/${revendeur.id}/statut`, {
        method: "PUT",
        body: JSON.stringify({
          statut: nouveauStatut,
        }),
      });

      setMessage("Statut du revendeur modifié.");
      await charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setOperation(false);
    }
  }

  async function voirHistorique(revendeur) {
    setErreur("");

    try {
      const donnees = await api(`/${revendeur.id}/historique`);

      setHistorique(donnees);
      setSelection(revendeur);
      setHistoriqueOuvert(true);
    } catch (e) {
      setErreur(e.message);
    }
  }

  const totalGo = revendeurs.reduce(
    (somme, r) => somme + Number(r.stock_go || 0),
    0
  );

  const actifs = revendeurs.filter(
    (r) => r.statut === "actif"
  ).length;

  return (
    <div
      style={{
        color: couleurs.texte,
        padding: "10px 0 35px",
      }}
    >
      <div style={{ marginBottom: 25 }}>
        <div
          style={{
            color: couleurs.bleu,
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: 3,
          }}
        >
          KJVPN FUTURISTE • V4.9.2
        </div>

        <h1
          style={{
            fontSize: 30,
            margin: "10px 0",
            color: "white",
          }}
        >
          ◈ Gestion des Revendeurs
        </h1>

        <p style={{ color: couleurs.secondaire }}>
          Comptes revendeurs, attribution de Go et gestion des stocks.
        </p>
      </div>

      {erreur && (
        <div
          role="alert"
          style={{
            padding: 15,
            background: "#451a24",
            borderRadius: 12,
            marginBottom: 15,
            color: "#fecaca",
          }}
        >
          {erreur}
        </div>
      )}

      {message && (
        <div
          role="status"
          style={{
            padding: 15,
            background: "#064e3b",
            borderRadius: 12,
            marginBottom: 15,
            color: "#a7f3d0",
          }}
        >
          {message}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit,minmax(180px,1fr))",
          gap: 15,
          marginBottom: 20,
        }}
      >
        <Carte enfants={
          <>
            <div style={{ color: couleurs.secondaire }}>
              TOTAL REVENDEURS
            </div>
            <h2>{revendeurs.length}</h2>
          </>
        } />

        <Carte enfants={
          <>
            <div style={{ color: couleurs.secondaire }}>
              REVENDEURS ACTIFS
            </div>
            <h2 style={{ color: "#34d399" }}>{actifs}</h2>
          </>
        } />

        <Carte enfants={
          <>
            <div style={{ color: couleurs.secondaire }}>
              STOCK TOTAL DISPONIBLE
            </div>
            <h2 style={{ color: couleurs.bleu }}>
              {nombreGo(totalGo)} Go
            </h2>
          </>
        } />
      </div>

      <Carte
        style={{
          marginBottom: 22,
        }}
        enfants={
          <>
            <h2 style={{ marginTop: 0 }}>
              ＋ Créer un compte revendeur
            </h2>

            <p style={{ color: couleurs.secondaire }}>
              Attribue les Go après vérification de ton paiement
              Orange Money ou MTN MoMo.
            </p>

            <form
              onSubmit={creer}
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit,minmax(200px,1fr))",
                gap: 14,
              }}
            >
              <label>
                Identifiant
                <input
                  style={{ ...champStyle, marginTop: 7 }}
                  value={identifiant}
                  onChange={(e) => setIdentifiant(e.target.value)}
                  minLength={4}
                  maxLength={60}
                  required
                />
              </label>

              <label>
                Mot de passe
                <div style={{ display: "flex", gap: 6, marginTop: 7 }}>
                  <input
                    style={champStyle}
                    type={afficherMotDePasse ? "text" : "password"}
                    value={motDePasse}
                    onChange={(e) => setMotDePasse(e.target.value)}
                    minLength={10}
                    required
                    autoComplete="new-password"
                  />

                  <button
                    type="button"
                    style={boutonStyle}
                    onClick={() =>
                      setAfficherMotDePasse(!afficherMotDePasse)
                    }
                  >
                    {afficherMotDePasse ? "Masquer" : "Voir"}
                  </button>
                </div>
              </label>

              <label>
                Stock initial (Go)
                <input
                  style={{ ...champStyle, marginTop: 7 }}
                  type="number"
                  min="0"
                  max="1000000000"
                  step="0.001"
                  value={stockInitial}
                  onChange={(e) => setStockInitial(e.target.value)}
                  required
                />
              </label>

              <button
                style={{
                  ...boutonStyle,
                  alignSelf: "end",
                  minHeight: 46,
                }}
                disabled={operation}
              >
                {operation ? "Patiente..." : "Créer le revendeur"}
              </button>
            </form>
          </>
        }
      />

      <Carte
        enfants={
          <>
            <h2 style={{ marginTop: 0 }}>
              ◈ Liste des revendeurs
            </h2>

            {chargement ? (
              <p>Chargement...</p>
            ) : revendeurs.length === 0 ? (
              <p style={{ color: couleurs.secondaire }}>
                Aucun revendeur enregistré.
              </p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    minWidth: 700,
                  }}
                >
                  <thead>
                    <tr style={{ color: couleurs.bleu }}>
                      <th style={{ padding: 12, textAlign: "left" }}>
                        IDENTIFIANT
                      </th>
                      <th style={{ padding: 12 }}>STOCK</th>
                      <th style={{ padding: 12 }}>STATUT</th>
                      <th style={{ padding: 12 }}>ACTIONS</th>
                    </tr>
                  </thead>

                  <tbody>
                    {revendeurs.map((r) => (
                      <tr
                        key={r.id}
                        style={{
                          borderTop: `1px solid ${couleurs.bordure}`,
                        }}
                      >
                        <td style={{ padding: 12 }}>
                          {r.identifiant}
                        </td>

                        <td style={{ padding: 12, textAlign: "center" }}>
                          <strong style={{ color: couleurs.bleu }}>
                            {nombreGo(Number(r.stock_go))} Go
                          </strong>
                        </td>

                        <td style={{ padding: 12, textAlign: "center" }}>
                          <span
                            style={{
                              color:
                                r.statut === "actif"
                                  ? "#34d399"
                                  : "#fb7185",
                            }}
                          >
                            {r.statut}
                          </span>
                        </td>

                        <td style={{ padding: 12 }}>
                          <div
                            style={{
                              display: "flex",
                              gap: 7,
                              flexWrap: "wrap",
                              justifyContent: "center",
                            }}
                          >
                            <button
                              style={boutonStyle}
                              disabled={operation}
                              onClick={() => {
                                setSelection(r);
                                setHistoriqueOuvert(false);
                                setQuantite("");
                                setDescription("");
                              }}
                            >
                              Gérer Go
                            </button>

                            <button
                              style={boutonStyle}
                              disabled={operation}
                              onClick={() => changerStatut(r)}
                            >
                              {r.statut === "actif"
                                ? "Suspendre"
                                : "Réactiver"}
                            </button>

                            <button
                              style={boutonStyle}
                              onClick={() => voirHistorique(r)}
                            >
                              Historique
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        }
      />

      {selection && !historiqueOuvert && (
        <Carte
          style={{ marginTop: 22 }}
          enfants={
            <>
              <h2>Gestion du stock : {selection.identifiant}</h2>

              <p style={{ color: couleurs.bleu }}>
                Stock actuel : {nombreGo(Number(selection.stock_go))} Go
              </p>

              <form
                onSubmit={modifierStock}
                style={{
                  display: "grid",
                  gap: 14,
                  maxWidth: 550,
                }}
              >
                <label>
                  Opération
                  <select
                    style={{ ...champStyle, marginTop: 7 }}
                    value={typeMouvement}
                    onChange={(e) =>
                      setTypeMouvement(e.target.value)
                    }
                  >
                    <option value="recharge">Ajouter des Go</option>
                    <option value="retrait">Retirer des Go</option>
                  </select>
                </label>

                <label>
                  Quantité de Go
                  <input
                    style={{ ...champStyle, marginTop: 7 }}
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={quantite}
                    onChange={(e) => setQuantite(e.target.value)}
                    required
                  />
                </label>

                <label>
                  Description (facultatif)
                  <input
                    style={{ ...champStyle, marginTop: 7 }}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={500}
                    placeholder="Recharge après paiement Orange Money"
                  />
                </label>

                <div style={{ display: "flex", gap: 10 }}>
                  <button style={boutonStyle} disabled={operation}>
                    Confirmer
                  </button>

                  <button
                    type="button"
                    style={boutonStyle}
                    onClick={() => setSelection(null)}
                  >
                    Annuler
                  </button>
                </div>
              </form>
            </>
          }
        />
      )}

      {selection && historiqueOuvert && (
        <Carte
          style={{ marginTop: 22 }}
          enfants={
            <>
              <h2>Historique : {selection.identifiant}</h2>

              {historique.length === 0 ? (
                <p>Aucun mouvement enregistré.</p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%" }}>
                    <thead>
                      <tr>
                        <th>DATE</th>
                        <th>OPÉRATION</th>
                        <th>QUANTITÉ</th>
                        <th>STOCK APRÈS</th>
                        <th>DESCRIPTION</th>
                      </tr>
                    </thead>

                    <tbody>
                      {historique.map((h) => (
                        <tr key={h.id}>
                          <td>{h.date_creation}</td>
                          <td>{h.type}</td>
                          <td>{h.quantite_go} Go</td>
                          <td>{h.stock_apres} Go</td>
                          <td>{h.description || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <button
                style={{ ...boutonStyle, marginTop: 15 }}
                onClick={() => {
                  setSelection(null);
                  setHistoriqueOuvert(false);
                }}
              >
                Fermer
              </button>
            </>
          }
        />
      )}
    </div>
  );
}