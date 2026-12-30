import { useCallback, useEffect, useRef, useState } from "react";

const API = "http://localhost:3001/api/support";

const violet = "#a78bfa";
const cyan = "#22d3ee";
const ambre = "#fbbf24";
const rouge = "#f87171";
const vert = "#34d399";
const gris = "#64748b";
const degrade = "linear-gradient(90deg, #7c3aed, #00b7ff)";

const STATUTS = {
  ouvert: { libelle: "Ouvert", couleur: cyan },
  en_cours: { libelle: "En cours", couleur: violet },
  resolu: { libelle: "Résolu", couleur: vert },
  ferme: { libelle: "Fermé", couleur: gris }
};

function infoStatut(valeur) {
  return STATUTS[valeur] || STATUTS.ouvert;
}

function affDate(valeur) {
  if (!valeur) return "—";
  const d = new Date(valeur);
  if (Number.isNaN(d.getTime())) return String(valeur);
  return d.toLocaleString("fr-FR");
}

async function appel(chemin, options = {}) {
  const reponse = await fetch(API + chemin, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options
  });
  let donnees = null;
  try {
    donnees = await reponse.json();
  } catch {
    donnees = null;
  }
  if (!reponse.ok || !donnees || donnees.succes === false) {
    throw new Error((donnees && (donnees.erreur || donnees.message)) || "Erreur " + reponse.status);
  }
  return donnees;
}

export default function SupportAdmin() {
  const [stats, setStats] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [revendeurs, setRevendeurs] = useState([]);
  const [categories, setCategories] = useState([]);

  const [filtreStatut, setFiltreStatut] = useState("tous");
  const [filtreRevendeur, setFiltreRevendeur] = useState("");
  const [filtreCategorie, setFiltreCategorie] = useState("toutes");

  const [selection, setSelection] = useState(null);
  const [detail, setDetail] = useState(null);
  const [reponse, setReponse] = useState("");

  const [chargement, setChargement] = useState(true);
  const [operation, setOperation] = useState(false);
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");

  const [numero, setNumero] = useState("");
  const [numeroEnregistre, setNumeroEnregistre] = useState("");
  const [operationNumero, setOperationNumero] = useState(false);

  const zoneMessages = useRef(null);

  const charger = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (filtreStatut !== "tous") params.set("statut", filtreStatut);
      if (filtreRevendeur) params.set("revendeur_id", filtreRevendeur);
      if (filtreCategorie !== "toutes") params.set("categorie", filtreCategorie);
      const texte = params.toString();
      const d = await appel(texte ? "?" + texte : "");
      setStats(d.statistiques || null);
      setTickets(Array.isArray(d.tickets) ? d.tickets : []);
      setRevendeurs(Array.isArray(d.revendeurs) ? d.revendeurs : []);
      setCategories(Array.isArray(d.categories) ? d.categories : []);
      setErreur("");
    } catch (e) {
      setErreur(e.message);
    } finally {
      setChargement(false);
    }
  }, [filtreStatut, filtreRevendeur, filtreCategorie]);

  useEffect(() => {
    charger();
    const minuteur = setInterval(charger, 30000);
    return () => clearInterval(minuteur);
  }, [charger]);

  useEffect(() => {
    let annule = false;
    appel("/parametres")
      .then((d) => {
        if (annule) return;
        setNumero(d.whatsapp_numero || "");
        setNumeroEnregistre(d.whatsapp_numero || "");
      })
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, []);

  useEffect(() => {
    if (zoneMessages.current) {
      zoneMessages.current.scrollTop = zoneMessages.current.scrollHeight;
    }
  }, [detail]);

  async function ouvrir(id) {
    setErreur("");
    setInfo("");
    setSelection(id);
    setReponse("");
    try {
      const d = await appel("/" + encodeURIComponent(id));
      setDetail({ ticket: d.ticket, messages: d.messages || [] });
      charger();
    } catch (e) {
      setDetail(null);
      setErreur(e.message);
    }
  }

  async function envoyer(e) {
    e.preventDefault();
    if (!selection) return;
    setErreur("");
    setInfo("");
    const texte = reponse.trim();
    if (texte.length < 2) {
      setErreur("Écris un message d'au moins 2 caractères.");
      return;
    }
    setOperation(true);
    try {
      const d = await appel("/" + encodeURIComponent(selection) + "/messages", {
        method: "POST",
        body: JSON.stringify({ message: texte })
      });
      setDetail({ ticket: d.ticket, messages: d.messages || [] });
      setReponse("");
      setInfo("Réponse envoyée.");
      charger();
    } catch (e2) {
      setErreur(e2.message);
    } finally {
      setOperation(false);
    }
  }

  async function modifier(champs, confirmation) {
    if (!selection) return;
    if (confirmation && !window.confirm(confirmation)) return;
    setErreur("");
    setInfo("");
    setOperation(true);
    try {
      const d = await appel("/" + encodeURIComponent(selection), {
        method: "PUT",
        body: JSON.stringify(champs)
      });
      setDetail({ ticket: d.ticket, messages: d.messages || [] });
      setInfo("Ticket mis à jour.");
      charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setOperation(false);
    }
  }

  async function enregistrerNumero(e) {
    e.preventDefault();
    setErreur("");
    setInfo("");
    setOperationNumero(true);
    try {
      const d = await appel("/parametres", {
        method: "PUT",
        body: JSON.stringify({ whatsapp_numero: numero })
      });
      setNumero(d.whatsapp_numero || "");
      setNumeroEnregistre(d.whatsapp_numero || "");
      setInfo(
        d.whatsapp_numero
          ? "Numéro WhatsApp enregistré : le bouton apparaît chez les revendeurs."
          : "Numéro supprimé : le bouton WhatsApp est masqué chez les revendeurs."
      );
    } catch (e2) {
      setErreur(e2.message);
    } finally {
      setOperationNumero(false);
    }
  }

  const ticket = detail ? detail.ticket : null;
  const ferme = ticket ? ticket.statut === "ferme" : false;

  const cartes = [
    { titre: "Total", valeur: stats ? stats.total : 0, couleur: "#e5e7eb" },
    { titre: "Ouverts", valeur: stats ? stats.ouverts : 0, couleur: cyan },
    { titre: "En cours", valeur: stats ? stats.en_cours : 0, couleur: violet },
    { titre: "Résolus", valeur: stats ? stats.resolus : 0, couleur: vert },
    { titre: "Fermés", valeur: stats ? stats.fermes : 0, couleur: gris },
    { titre: "Non lus", valeur: stats ? stats.non_lus : 0, couleur: ambre },
    { titre: "Urgents", valeur: stats ? stats.urgents : 0, couleur: rouge }
  ];

  if (chargement) {
    return (
      <div style={s.page}>
        <p style={s.texteDoux}>Chargement du support...</p>
      </div>
    );
  }

  return (
    <div style={s.page}>
      <div style={s.enteteLigne}>
        <div>
          <div style={s.surtitre}>KJVPN · SUPPORT</div>
          <h1 style={s.titre}>Support</h1>
          <p style={s.sousTitre}>
            Les demandes de tes revendeurs. Réponds, change le statut et garde l'historique.
          </p>
        </div>
        <button type="button" style={s.boutonSecondaire} onClick={charger}>
          Actualiser
        </button>
      </div>

      {erreur && <div style={{ ...s.bandeau, ...s.bandeauErreur }}>{erreur}</div>}
      {info && <div style={{ ...s.bandeau, ...s.bandeauInfo }}>{info}</div>}

      <div style={s.grilleCartes}>
        {cartes.map((c) => (
          <div key={c.titre} style={s.carteStat}>
            <div style={s.carteStatTitre}>{c.titre}</div>
            <div style={{ ...s.carteStatValeur, color: c.couleur }}>{c.valeur}</div>
          </div>
        ))}
      </div>

      <div style={s.carte}>
        <h2 style={s.titreSection}>Contact WhatsApp</h2>
        <p style={s.texteDoux}>
          Ce numéro sert au bouton « Contacter sur WhatsApp » des revendeurs. Laisse vide pour
          masquer le bouton. Format international sans « + » ni espaces, par exemple
          237XXXXXXXXX.
        </p>
        <form onSubmit={enregistrerNumero} style={s.ligneFormulaire}>
          <input
            style={{ ...s.champ, maxWidth: 320 }}
            placeholder="237XXXXXXXXX"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            inputMode="tel"
          />
          <button type="submit" style={s.bouton} disabled={operationNumero}>
            {operationNumero ? "Enregistrement…" : "Enregistrer"}
          </button>
          <span style={{ ...s.petit, margin: 0, color: numeroEnregistre ? cyan : ambre }}>
            {numeroEnregistre
              ? "Actif : +" + numeroEnregistre
              : "Aucun numéro : bouton masqué chez les revendeurs"}
          </span>
        </form>
      </div>

      <div style={s.carte}>
        <div style={s.filtres}>
          <div style={s.groupeFiltre}>
            <label style={s.etiquette}>STATUT</label>
            <select
              style={s.champ}
              value={filtreStatut}
              onChange={(e) => setFiltreStatut(e.target.value)}
            >
              <option value="tous">Tous</option>
              <option value="ouvert">Ouvert</option>
              <option value="en_cours">En cours</option>
              <option value="resolu">Résolu</option>
              <option value="ferme">Fermé</option>
            </select>
          </div>
          <div style={s.groupeFiltre}>
            <label style={s.etiquette}>REVENDEUR</label>
            <select
              style={s.champ}
              value={filtreRevendeur}
              onChange={(e) => setFiltreRevendeur(e.target.value)}
            >
              <option value="">Tous</option>
              {revendeurs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.identifiant || r.id}
                </option>
              ))}
            </select>
          </div>
          <div style={s.groupeFiltre}>
            <label style={s.etiquette}>CATÉGORIE</label>
            <select
              style={s.champ}
              value={filtreCategorie}
              onChange={(e) => setFiltreCategorie(e.target.value)}
            >
              <option value="toutes">Toutes</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div style={s.grilleDeux}>
        <div style={s.carte}>
          <h2 style={s.titreSection}>Tickets ({tickets.length})</h2>
          {tickets.length === 0 ? (
            <p style={s.texteDoux}>Aucun ticket pour ces filtres.</p>
          ) : (
            <div style={s.listeTickets}>
              {tickets.map((t) => {
                const st = infoStatut(t.statut);
                const actif = selection === t.id;
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => ouvrir(t.id)}
                    style={{
                      ...s.ligneTicket,
                      borderColor: actif ? cyan : "rgba(124,58,237,0.35)",
                      background: actif ? "rgba(34,211,238,0.08)" : "rgba(5,4,18,0.6)"
                    }}
                  >
                    <div style={s.ligneTicketHaut}>
                      <span style={s.ticketSujet}>
                        {t.non_lu && <span style={s.pointNonLu} title="Non lu" />}
                        #{t.id} · {t.sujet}
                      </span>
                      <span style={{ ...s.badge, color: st.couleur, borderColor: st.couleur }}>
                        {st.libelle}
                      </span>
                    </div>
                    <div style={s.ticketMeta}>
                      {t.revendeur_identifiant || "Revendeur inconnu"} · {t.categorie}
                      {t.priorite === "urgente" && (
                        <span style={{ color: rouge, fontWeight: 800 }}> · URGENT</span>
                      )}
                    </div>
                    <div style={s.ticketMeta}>
                      {t.nb_messages} message(s) · {affDate(t.date_modification)}
                      {t.dernier_auteur === "revendeur" && t.statut !== "ferme" && (
                        <span style={{ color: ambre }}> · en attente de ta réponse</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div style={s.carte}>
          {!ticket ? (
            <>
              <h2 style={s.titreSection}>Conversation</h2>
              <p style={s.texteDoux}>Choisis un ticket dans la liste pour lire la conversation.</p>
            </>
          ) : (
            <>
              <div style={s.enteteTicket}>
                <div>
                  <div style={s.ticketTitre}>
                    #{ticket.id} · {ticket.sujet}
                  </div>
                  <div style={s.ticketMeta}>
                    {ticket.revendeur_identifiant || "Revendeur inconnu"} · {ticket.categorie} ·
                    créé le {affDate(ticket.date_creation)}
                  </div>
                </div>
                <span
                  style={{
                    ...s.badge,
                    color: infoStatut(ticket.statut).couleur,
                    borderColor: infoStatut(ticket.statut).couleur
                  }}
                >
                  {infoStatut(ticket.statut).libelle}
                </span>
              </div>

              <div style={s.actionsTicket}>
                <div style={s.groupeFiltre}>
                  <label style={s.etiquette}>STATUT</label>
                  <select
                    style={s.champ}
                    value={ferme ? "ferme" : ticket.statut}
                    disabled={ferme || operation}
                    onChange={(e) => modifier({ statut: e.target.value })}
                  >
                    {ferme && <option value="ferme">Fermé</option>}
                    <option value="ouvert">Ouvert</option>
                    <option value="en_cours">En cours</option>
                    <option value="resolu">Résolu</option>
                  </select>
                </div>
                <div style={s.groupeFiltre}>
                  <label style={s.etiquette}>PRIORITÉ</label>
                  <select
                    style={s.champ}
                    value={ticket.priorite}
                    disabled={ferme || operation}
                    onChange={(e) => modifier({ priorite: e.target.value })}
                  >
                    <option value="normale">Normale</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>
                <button
                  type="button"
                  style={{ ...s.boutonDanger, opacity: ferme || operation ? 0.4 : 1 }}
                  disabled={ferme || operation}
                  onClick={() =>
                    modifier(
                      { statut: "ferme" },
                      "Fermer ce ticket ? Un ticket fermé est définitif : plus personne ne pourra y répondre."
                    )
                  }
                >
                  Fermer définitivement
                </button>
              </div>

              <div ref={zoneMessages} style={s.zoneMessages}>
                {detail.messages.map((m) => {
                  const admin = m.auteur_role === "admin";
                  return (
                    <div
                      key={m.id}
                      style={{
                        ...s.bulle,
                        alignSelf: admin ? "flex-end" : "flex-start",
                        background: admin
                          ? "linear-gradient(135deg, rgba(124,58,237,0.55), rgba(0,183,255,0.35))"
                          : "rgba(5,4,18,0.85)",
                        borderColor: admin ? "rgba(0,183,255,0.5)" : "rgba(124,58,237,0.4)"
                      }}
                    >
                      <div style={s.bulleAuteur}>
                        {admin ? "KJVPN (toi)" : ticket.revendeur_identifiant || "Revendeur"} ·{" "}
                        {affDate(m.date_creation)}
                      </div>
                      <div style={s.bulleTexte}>{m.message}</div>
                    </div>
                  );
                })}
              </div>

              {ferme ? (
                <p style={s.texteDoux}>Ce ticket est fermé : il est définitif.</p>
              ) : (
                <form onSubmit={envoyer}>
                  <label style={s.etiquette}>TA RÉPONSE</label>
                  <textarea
                    style={{ ...s.champ, minHeight: 90, resize: "vertical" }}
                    maxLength={2000}
                    placeholder="Écris ta réponse au revendeur…"
                    value={reponse}
                    onChange={(e) => setReponse(e.target.value)}
                  />
                  <div style={s.pied}>
                    <span style={s.petit}>{reponse.length} / 2000</span>
                    <button type="submit" style={s.bouton} disabled={operation}>
                      {operation ? "Envoi…" : "Envoyer la réponse"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      <p style={s.petit}>
        Répondre à un ticket « Ouvert » le passe automatiquement « En cours ». Si le revendeur répond
        à un ticket « Résolu », il repasse « Ouvert ».
      </p>
    </div>
  );
}

const s = {
  page: { padding: 24, color: "#e5e7eb", display: "flex", flexDirection: "column", gap: 20 },
  enteteLigne: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    flexWrap: "wrap"
  },
  surtitre: { fontSize: 11, letterSpacing: 3, color: cyan, fontWeight: 700 },
  titre: {
    margin: "6px 0 0",
    fontSize: 28,
    fontWeight: 800,
    background: degrade,
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent"
  },
  sousTitre: { margin: "6px 0 0", color: "#94a3b8", fontSize: 14 },
  texteDoux: { color: "#94a3b8", fontSize: 14, lineHeight: 1.6, margin: "0 0 12px" },
  bandeau: { padding: "12px 16px", borderRadius: 10, fontSize: 14, border: "1px solid" },
  bandeauErreur: {
    background: "rgba(248,113,113,0.1)",
    borderColor: "rgba(248,113,113,0.5)",
    color: "#fca5a5"
  },
  bandeauInfo: {
    background: "rgba(34,211,238,0.08)",
    borderColor: "rgba(34,211,238,0.5)",
    color: cyan
  },
  grilleCartes: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
    gap: 14
  },
  carteStat: {
    background: "rgba(15,12,35,0.85)",
    border: "1px solid rgba(124,58,237,0.4)",
    borderRadius: 14,
    padding: 16,
    boxShadow: "0 0 18px rgba(124,58,237,0.12)"
  },
  carteStatTitre: { fontSize: 12, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 1 },
  carteStatValeur: { fontSize: 30, fontWeight: 800, marginTop: 6 },
  carte: {
    background: "rgba(15,12,35,0.85)",
    border: "1px solid rgba(124,58,237,0.4)",
    borderRadius: 14,
    padding: 20
  },
  titreSection: { margin: "0 0 12px", fontSize: 18, color: "#fff" },
  grilleDeux: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
    gap: 16,
    alignItems: "start"
  },
  ligneFormulaire: { display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" },
  filtres: { display: "flex", gap: 16, flexWrap: "wrap" },
  groupeFiltre: { display: "flex", flexDirection: "column", minWidth: 160, flex: 1 },
  etiquette: {
    display: "block",
    fontSize: 11,
    letterSpacing: 1.5,
    color: violet,
    fontWeight: 700,
    marginBottom: 6
  },
  champ: {
    width: "100%",
    boxSizing: "border-box",
    padding: "11px 13px",
    borderRadius: 10,
    border: "1px solid rgba(124,58,237,0.5)",
    background: "rgba(5,4,18,0.9)",
    color: "#f5f3ff",
    fontSize: 14,
    outline: "none",
    fontFamily: "inherit"
  },
  bouton: {
    padding: "11px 20px",
    borderRadius: 10,
    border: "none",
    background: degrade,
    color: "#fff",
    fontWeight: 800,
    fontSize: 14,
    cursor: "pointer"
  },
  boutonSecondaire: {
    background: "transparent",
    border: "1px solid rgba(124,58,237,0.6)",
    color: "#c4b5fd",
    padding: "10px 18px",
    borderRadius: 8,
    cursor: "pointer"
  },
  boutonDanger: {
    background: "transparent",
    border: "1px solid rgba(248,113,113,0.7)",
    color: rouge,
    padding: "11px 16px",
    borderRadius: 10,
    cursor: "pointer",
    fontWeight: 700,
    alignSelf: "flex-end"
  },
  listeTickets: { display: "flex", flexDirection: "column", gap: 8, maxHeight: 560, overflowY: "auto" },
  ligneTicket: {
    textAlign: "left",
    color: "#e5e7eb",
    border: "1px solid",
    borderRadius: 12,
    padding: "12px 14px",
    cursor: "pointer",
    fontFamily: "inherit"
  },
  ligneTicketHaut: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" },
  ticketSujet: { fontWeight: 700, fontSize: 14, color: "#fff" },
  ticketMeta: { fontSize: 12, color: "#94a3b8", marginTop: 4 },
  pointNonLu: {
    display: "inline-block",
    width: 9,
    height: 9,
    borderRadius: "50%",
    background: violet,
    boxShadow: "0 0 8px " + violet,
    marginRight: 8
  },
  badge: {
    display: "inline-block",
    padding: "2px 10px",
    borderRadius: 999,
    border: "1px solid",
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: "nowrap"
  },
  enteteTicket: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    alignItems: "flex-start",
    marginBottom: 14
  },
  ticketTitre: { fontSize: 17, fontWeight: 800, color: "#fff" },
  actionsTicket: { display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 },
  zoneMessages: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    maxHeight: 340,
    overflowY: "auto",
    padding: 12,
    marginBottom: 14,
    borderRadius: 12,
    background: "rgba(5,4,18,0.5)",
    border: "1px solid rgba(124,58,237,0.25)"
  },
  bulle: { maxWidth: "85%", border: "1px solid", borderRadius: 12, padding: "10px 12px" },
  bulleAuteur: { fontSize: 11, color: "#c4b5fd", marginBottom: 4 },
  bulleTexte: { fontSize: 14, whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.5 },
  pied: { display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  petit: { margin: "12px 0 0", fontSize: 12, color: "#64748b" }
};