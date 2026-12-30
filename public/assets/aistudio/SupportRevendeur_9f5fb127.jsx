import { useCallback, useEffect, useRef, useState } from "react";

const API = "http://localhost:3001/api/revendeur/support";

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

export default function SupportRevendeur() {
  const [tickets, setTickets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [nonLus, setNonLus] = useState(0);
  const [nonFermes, setNonFermes] = useState(0);
  const [maxOuverts, setMaxOuverts] = useState(5);

  const [selection, setSelection] = useState(null);
  const [detail, setDetail] = useState(null);
  const [reponse, setReponse] = useState("");

  const [formulaireOuvert, setFormulaireOuvert] = useState(false);
  const [categorie, setCategorie] = useState("");
  const [sujet, setSujet] = useState("");
  const [message, setMessage] = useState("");

  const [lienWhatsapp, setLienWhatsapp] = useState(null);

  const [chargement, setChargement] = useState(true);
  const [operation, setOperation] = useState(false);
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");

  const selectionRef = useRef(null);
  const zoneMessages = useRef(null);

  const chargerWhatsapp = useCallback(async (idTicket) => {
    try {
      const d = await appel("/whatsapp" + (idTicket ? "?ticket=" + encodeURIComponent(idTicket) : ""));
      setLienWhatsapp(d.disponible && d.lien ? d.lien : null);
    } catch {
      setLienWhatsapp(null);
    }
  }, []);

  const charger = useCallback(async () => {
    try {
      const d = await appel("");
      setTickets(Array.isArray(d.tickets) ? d.tickets : []);
      setCategories(Array.isArray(d.categories) ? d.categories : []);
      setNonLus(Number(d.non_lus) || 0);
      setNonFermes(Number(d.non_fermes) || 0);
      setMaxOuverts(Number(d.max_tickets_ouverts) || 5);
      setErreur("");
    } catch (e) {
      setErreur(e.message);
    } finally {
      setChargement(false);
    }
  }, []);

  const rafraichirDetail = useCallback(async () => {
    const id = selectionRef.current;
    if (!id) return;
    try {
      const d = await appel("/" + encodeURIComponent(id));
      if (selectionRef.current === id) {
        setDetail({ ticket: d.ticket, messages: d.messages || [] });
      }
    } catch {
      // le ticket sera simplement rafraîchi au prochain passage
    }
  }, []);

  useEffect(() => {
    charger();
    chargerWhatsapp(null);
    const minuteur = setInterval(() => {
      charger();
      rafraichirDetail();
    }, 30000);
    return () => clearInterval(minuteur);
  }, [charger, chargerWhatsapp, rafraichirDetail]);

  useEffect(() => {
    if (zoneMessages.current) {
      zoneMessages.current.scrollTop = zoneMessages.current.scrollHeight;
    }
  }, [detail]);

  async function ouvrir(id) {
    setErreur("");
    setInfo("");
    setFormulaireOuvert(false);
    setSelection(id);
    selectionRef.current = id;
    setReponse("");
    try {
      const d = await appel("/" + encodeURIComponent(id));
      setDetail({ ticket: d.ticket, messages: d.messages || [] });
      charger();
      chargerWhatsapp(id);
    } catch (e) {
      setDetail(null);
      setErreur(e.message);
    }
  }

  function fermerConversation() {
    setSelection(null);
    selectionRef.current = null;
    setDetail(null);
    chargerWhatsapp(null);
  }

  function ouvrirFormulaire() {
    fermerConversation();
    setErreur("");
    setInfo("");
    setCategorie(categories[0] || "");
    setSujet("");
    setMessage("");
    setFormulaireOuvert(true);
  }

  async function creer(e) {
    e.preventDefault();
    setErreur("");
    setInfo("");
    if (!categorie) {
      setErreur("Choisis une catégorie.");
      return;
    }
    if (sujet.trim().length < 5) {
      setErreur("Le sujet doit contenir au moins 5 caractères.");
      return;
    }
    if (message.trim().length < 2) {
      setErreur("Écris ton message (2 caractères minimum).");
      return;
    }
    setOperation(true);
    try {
      const d = await appel("", {
        method: "POST",
        body: JSON.stringify({ categorie, sujet: sujet.trim(), message: message.trim() })
      });
      setFormulaireOuvert(false);
      setSelection(d.ticket.id);
      selectionRef.current = d.ticket.id;
      setDetail({ ticket: d.ticket, messages: d.messages || [] });
      setInfo("Ticket créé. KJVPN te répondra ici.");
      charger();
      chargerWhatsapp(d.ticket.id);
    } catch (e2) {
      setErreur(e2.message);
    } finally {
      setOperation(false);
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
      setInfo("Message envoyé.");
      charger();
    } catch (e2) {
      setErreur(e2.message);
    } finally {
      setOperation(false);
    }
  }

  async function fermer() {
    if (!selection) return;
    if (
      !window.confirm(
        "Fermer ce ticket ? Un ticket fermé est définitif : tu ne pourras plus y répondre, il faudra en ouvrir un nouveau."
      )
    ) {
      return;
    }
    setErreur("");
    setInfo("");
    setOperation(true);
    try {
      const d = await appel("/" + encodeURIComponent(selection) + "/fermer", { method: "POST" });
      setDetail({ ticket: d.ticket, messages: d.messages || [] });
      setInfo("Ticket fermé.");
      charger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setOperation(false);
    }
  }

  const ticket = detail ? detail.ticket : null;
  const ferme = ticket ? ticket.statut === "ferme" : false;
  const limiteAtteinte = nonFermes >= maxOuverts;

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
            Écris à KJVPN pour un paiement, un stock, un client ou un problème technique.
          </p>
        </div>
        <div style={s.groupeBoutons}>
          {lienWhatsapp && (
            <a href={lienWhatsapp} target="_blank" rel="noopener noreferrer" style={s.boutonWhatsapp}>
              Contacter sur WhatsApp
            </a>
          )}
          <button type="button" style={s.boutonSecondaire} onClick={() => { charger(); rafraichirDetail(); }}>
            Actualiser
          </button>
          <button
            type="button"
            style={{ ...s.bouton, opacity: limiteAtteinte ? 0.5 : 1 }}
            disabled={limiteAtteinte}
            onClick={ouvrirFormulaire}
          >
            + Nouveau ticket
          </button>
        </div>
      </div>

      {erreur && <div style={{ ...s.bandeau, ...s.bandeauErreur }}>{erreur}</div>}
      {info && <div style={{ ...s.bandeau, ...s.bandeauInfo }}>{info}</div>}

      <div style={s.grilleCartes}>
        <div style={s.carteStat}>
          <div style={s.carteStatTitre}>Tickets non fermés</div>
          <div style={{ ...s.carteStatValeur, color: limiteAtteinte ? rouge : cyan }}>
            {nonFermes} / {maxOuverts}
          </div>
        </div>
        <div style={s.carteStat}>
          <div style={s.carteStatTitre}>Réponses non lues</div>
          <div style={{ ...s.carteStatValeur, color: nonLus > 0 ? ambre : violet }}>{nonLus}</div>
        </div>
        <div style={s.carteStat}>
          <div style={s.carteStatTitre}>Total</div>
          <div style={{ ...s.carteStatValeur, color: "#e5e7eb" }}>{tickets.length}</div>
        </div>
      </div>

      {limiteAtteinte && (
        <div style={{ ...s.bandeau, ...s.bandeauAmbre }}>
          Tu as déjà {maxOuverts} tickets non fermés. Ferme-en un avant d'en ouvrir un nouveau.
        </div>
      )}

      <div style={s.grilleDeux}>
        <div style={s.carte}>
          <h2 style={s.titreSection}>Mes tickets ({tickets.length})</h2>
          {tickets.length === 0 ? (
            <p style={s.texteDoux}>
              Aucun ticket pour le moment. Clique sur « Nouveau ticket » pour écrire à KJVPN.
            </p>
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
                        {t.non_lu && <span style={s.pointNonLu} title="Réponse reçue" />}
                        #{t.id} · {t.sujet}
                      </span>
                      <span style={{ ...s.badge, color: st.couleur, borderColor: st.couleur }}>
                        {st.libelle}
                      </span>
                    </div>
                    <div style={s.ticketMeta}>
                      {t.categorie}
                      {t.priorite === "urgente" && (
                        <span style={{ color: rouge, fontWeight: 800 }}> · URGENT</span>
                      )}
                    </div>
                    <div style={s.ticketMeta}>
                      {t.nb_messages} message(s) · {affDate(t.date_modification)}
                      {t.non_lu && <span style={{ color: ambre }}> · réponse reçue</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div style={s.carte}>
          {formulaireOuvert ? (
            <form onSubmit={creer}>
              <h2 style={s.titreSection}>Nouveau ticket</h2>

              <label style={s.etiquette}>CATÉGORIE</label>
              <select style={s.champ} value={categorie} onChange={(e) => setCategorie(e.target.value)}>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <label style={{ ...s.etiquette, marginTop: 14 }}>SUJET (5 à 100 caractères)</label>
              <input
                style={s.champ}
                maxLength={100}
                placeholder="Ex. Mon client n'a pas reçu ses Go"
                value={sujet}
                onChange={(e) => setSujet(e.target.value)}
              />

              <label style={{ ...s.etiquette, marginTop: 14 }}>MESSAGE</label>
              <textarea
                style={{ ...s.champ, minHeight: 130, resize: "vertical" }}
                maxLength={2000}
                placeholder="Explique ton problème avec le plus de détails possible (nom du client, quantité de Go, heure…)."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
              <div style={s.pied}>
                <span style={s.petit}>{message.length} / 2000</span>
                <div style={s.groupeBoutons}>
                  <button type="button" style={s.boutonSecondaire} onClick={() => setFormulaireOuvert(false)}>
                    Annuler
                  </button>
                  <button type="submit" style={s.bouton} disabled={operation}>
                    {operation ? "Envoi…" : "Envoyer le ticket"}
                  </button>
                </div>
              </div>
              <p style={s.petit}>
                Ne mets jamais de mot de passe dans un ticket. Pour une capture d'écran, utilise le
                bouton WhatsApp.
              </p>
            </form>
          ) : !ticket ? (
            <>
              <h2 style={s.titreSection}>Conversation</h2>
              <p style={s.texteDoux}>Choisis un ticket pour lire la conversation, ou crée-en un nouveau.</p>
            </>
          ) : (
            <>
              <div style={s.enteteTicket}>
                <div>
                  <div style={s.ticketTitre}>
                    #{ticket.id} · {ticket.sujet}
                  </div>
                  <div style={s.ticketMeta}>
                    {ticket.categorie} · créé le {affDate(ticket.date_creation)}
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

              <div ref={zoneMessages} style={s.zoneMessages}>
                {detail.messages.map((m) => {
                  const admin = m.auteur_role === "admin";
                  return (
                    <div
                      key={m.id}
                      style={{
                        ...s.bulle,
                        alignSelf: admin ? "flex-start" : "flex-end",
                        background: admin
                          ? "rgba(5,4,18,0.85)"
                          : "linear-gradient(135deg, rgba(124,58,237,0.55), rgba(0,183,255,0.35))",
                        borderColor: admin ? "rgba(124,58,237,0.4)" : "rgba(0,183,255,0.5)"
                      }}
                    >
                      <div style={s.bulleAuteur}>
                        {admin ? "KJVPN" : "Toi"} · {affDate(m.date_creation)}
                      </div>
                      <div style={s.bulleTexte}>{m.message}</div>
                    </div>
                  );
                })}
              </div>

              {ferme ? (
                <p style={s.texteDoux}>
                  Ce ticket est fermé : il est définitif. Ouvre un nouveau ticket si besoin.
                </p>
              ) : (
                <form onSubmit={envoyer}>
                  <label style={s.etiquette}>TON MESSAGE</label>
                  <textarea
                    style={{ ...s.champ, minHeight: 90, resize: "vertical" }}
                    maxLength={2000}
                    placeholder="Écris ta réponse…"
                    value={reponse}
                    onChange={(e) => setReponse(e.target.value)}
                  />
                  <div style={s.pied}>
                    <span style={s.petit}>{reponse.length} / 2000</span>
                    <div style={s.groupeBoutons}>
                      <button
                        type="button"
                        style={{ ...s.boutonDanger, opacity: operation ? 0.4 : 1 }}
                        disabled={operation}
                        onClick={fermer}
                      >
                        Fermer le ticket
                      </button>
                      <button type="submit" style={s.bouton} disabled={operation}>
                        {operation ? "Envoi…" : "Envoyer"}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      <p style={s.petit}>
        Statuts : Ouvert → En cours → Résolu → Fermé. Si tu réponds à un ticket « Résolu », il repasse
        « Ouvert ». La page se met à jour toute seule toutes les 30 secondes.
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
  bandeauAmbre: {
    background: "rgba(251,191,36,0.08)",
    borderColor: "rgba(251,191,36,0.5)",
    color: ambre
  },
  grilleCartes: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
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
  groupeBoutons: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" },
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
  boutonWhatsapp: {
    padding: "10px 18px",
    borderRadius: 10,
    border: "1px solid rgba(52,211,153,0.7)",
    background: "rgba(52,211,153,0.1)",
    color: vert,
    fontWeight: 700,
    fontSize: 14,
    textDecoration: "none"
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
    fontWeight: 700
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
    background: ambre,
    boxShadow: "0 0 8px " + ambre,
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
  pied: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
    gap: 10,
    flexWrap: "wrap"
  },
  petit: { margin: "12px 0 0", fontSize: 12, color: "#64748b" }
};