import { useEffect, useState } from "react";

const API = "http://localhost:3001/api/serveurs-avances";

async function appel(methode, chemin, corps) {
  const reponse = await fetch(API + chemin, {
    method: methode,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  let json = null;
  try {
    json = await reponse.json();
  } catch (e) {
    json = null;
  }
  if (!reponse.ok || !json || json.succes === false) {
    throw new Error(
      json && json.erreur ? json.erreur : "Erreur " + reponse.status + " (reconnecte-toi si besoin)."
    );
  }
  return json;
}

const VIOLET = "#a78bfa";
const CYAN = "#22d3ee";
const ROUGE = "#f87171";
const VERT = "#34d399";
const AMBRE = "#fbbf24";
const DEGRADE = "linear-gradient(90deg, #7c3aed, #00b7ff)";

const s = {
  conteneur: { display: "grid", gap: "18px", marginBottom: "24px" },
  carte: {
    background: "rgba(15,12,35,0.85)",
    border: "1px solid rgba(124,58,237,0.4)",
    borderRadius: "16px",
    padding: "20px",
    boxShadow: "0 0 24px rgba(124,58,237,0.15)",
  },
  titre: { margin: "0 0 4px 0", fontSize: "18px", color: "#fff" },
  sousTitre: { margin: "0 0 14px 0", fontSize: "13px", color: "#94a3b8", lineHeight: 1.5 },
  grille: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px" },
  champ: { display: "grid", gap: "6px", fontSize: "12px", color: "#94a3b8" },
  entree: {
    background: "rgba(8,6,22,0.9)",
    border: "1px solid rgba(124,58,237,0.35)",
    borderRadius: "10px",
    padding: "10px 12px",
    color: "#fff",
    fontSize: "14px",
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  zone: {
    background: "rgba(8,6,22,0.9)",
    border: "1px solid rgba(124,58,237,0.35)",
    borderRadius: "10px",
    padding: "10px 12px",
    color: "#fff",
    fontSize: "13px",
    fontFamily: "Consolas, monospace",
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
    minHeight: "90px",
    resize: "vertical",
  },
  bouton: {
    background: DEGRADE,
    color: "#fff",
    border: "none",
    borderRadius: "10px",
    padding: "10px 18px",
    fontWeight: 700,
    cursor: "pointer",
    fontSize: "14px",
  },
  boutonSecondaire: {
    background: "transparent",
    color: VIOLET,
    border: "1px solid rgba(124,58,237,0.6)",
    borderRadius: "10px",
    padding: "10px 18px",
    fontWeight: 700,
    cursor: "pointer",
    fontSize: "14px",
  },
  barre: { display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "14px" },
  apercu: {
    marginTop: "14px",
    background: "rgba(0,183,255,0.06)",
    border: "1px solid rgba(34,211,238,0.4)",
    borderRadius: "12px",
    padding: "14px",
  },
  ligneApercu: {
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    padding: "5px 0",
    borderBottom: "1px solid rgba(124,58,237,0.15)",
    fontSize: "13px",
  },
  note: {
    marginTop: "12px",
    padding: "10px 12px",
    borderRadius: "10px",
    fontSize: "13px",
    lineHeight: 1.5,
    background: "rgba(251,191,36,0.08)",
    border: "1px solid rgba(251,191,36,0.4)",
    color: AMBRE,
  },
};

function Message({ message }) {
  if (!message || !message.texte) return null;
  const couleur = message.type === "ok" ? VERT : ROUGE;
  return (
    <div
      style={{
        marginTop: "12px",
        padding: "10px 12px",
        borderRadius: "10px",
        fontSize: "13px",
        color: couleur,
        background: "rgba(8,6,22,0.8)",
        border: "1px solid " + couleur,
      }}
    >
      {message.texte}
    </div>
  );
}

function Champ({ libelle, children }) {
  return (
    <label style={s.champ}>
      <span>{libelle}</span>
      {children}
    </label>
  );
}

function BlocVless({ surChangement }) {
  const [lien, setLien] = useState("");
  const [pays, setPays] = useState("");
  const [nom, setNom] = useState("");
  const [statut, setStatut] = useState("actif");
  const [apercu, setApercu] = useState(null);
  const [message, setMessage] = useState(null);
  const [occupe, setOccupe] = useState(false);

  function changerLien(valeur) {
    setLien(valeur);
    setApercu(null);
    setMessage(null);
  }

  async function analyser() {
    setOccupe(true);
    setMessage(null);
    setApercu(null);
    try {
      const rep = await appel("POST", "/vless/analyser", { lien });
      setApercu(rep.apercu);
      if (!nom.trim()) setNom(rep.apercu.nom || "");
    } catch (e) {
      setMessage({ type: "erreur", texte: e.message });
    }
    setOccupe(false);
  }

  async function enregistrer() {
    setOccupe(true);
    setMessage(null);
    try {
      const rep = await appel("POST", "/vless", { lien, pays, nom, statut });
      setMessage({ type: "ok", texte: rep.message || "Serveur VLESS enregistré." });
      setLien("");
      setApercu(null);
      setNom("");
      if (typeof surChangement === "function") surChangement();
    } catch (e) {
      setMessage({ type: "erreur", texte: e.message });
    }
    setOccupe(false);
  }

  const lignes = apercu
    ? [
        ["Nom", apercu.nom],
        ["Type", apercu.type],
        ["Adresse", apercu.adresse],
        ["Port", apercu.port],
        ["Transport", apercu.transport],
        ["Sécurité", apercu.securite],
        ["SNI", apercu.sni || "—"],
        ["Host", apercu.host_ws || "—"],
        ["Chemin", apercu.chemin || "—"],
      ]
    : [];

  return (
    <div style={s.carte}>
      <h3 style={s.titre}>⚡ Script VLESS</h3>
      <p style={s.sousTitre}>
        Colle un lien <b>vless://</b> : KJVPN en lit le nom, l'adresse, le port, le transport, le SNI et le chemin.
        L'identifiant utilisateur (UUID) du lien est vérifié puis <b>jeté</b> : il n'est jamais enregistré.
        Chaque client aura son propre UUID plus tard.
      </p>

      <Champ libelle="Lien VLESS (un seul)">
        <textarea
          style={s.zone}
          value={lien}
          onChange={(e) => changerLien(e.target.value)}
          placeholder="vless://…@vpn.kjfbtech.xyz:443?type=ws&security=tls&sni=…&path=…#Nom"
          spellCheck={false}
        />
      </Champ>

      <div style={{ ...s.grille, marginTop: "12px" }}>
        <Champ libelle="Pays (obligatoire)">
          <input style={s.entree} value={pays} onChange={(e) => setPays(e.target.value)} placeholder="Ex. France" />
        </Champ>
        <Champ libelle="Nom (facultatif)">
          <input style={s.entree} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Lu dans le lien" />
        </Champ>
        <Champ libelle="Statut">
          <select style={s.entree} value={statut} onChange={(e) => setStatut(e.target.value)}>
            <option value="actif">actif</option>
            <option value="inactif">inactif</option>
          </select>
        </Champ>
      </div>

      <div style={s.barre}>
        <button style={s.boutonSecondaire} onClick={analyser} disabled={occupe || !lien.trim()}>
          🔍 Analyser le lien
        </button>
        <button style={s.bouton} onClick={enregistrer} disabled={occupe || !apercu || !pays.trim()}>
          ✅ Enregistrer le serveur
        </button>
      </div>

      {apercu && (
        <div style={s.apercu}>
          <div style={{ color: CYAN, fontWeight: 700, marginBottom: "6px" }}>Aperçu avant enregistrement</div>
          {lignes.map(([cle, valeur]) => (
            <div key={cle} style={s.ligneApercu}>
              <span style={{ color: "#94a3b8" }}>{cle}</span>
              <span style={{ color: "#fff", wordBreak: "break-all", textAlign: "right" }}>{String(valeur)}</span>
            </div>
          ))}
          {apercu.avertissements && apercu.avertissements.length > 0 && (
            <div style={s.note}>
              {apercu.avertissements.map((a) => (
                <div key={a}>⚠ {a}</div>
              ))}
            </div>
          )}
        </div>
      )}

      <Message message={message} />
    </div>
  );
}

function BlocUdp({ protocoles, surChangement }) {
  const [nom, setNom] = useState("");
  const [pays, setPays] = useState("");
  const [protocole, setProtocole] = useState("");
  const [adresse, setAdresse] = useState("");
  const [port, setPort] = useState("");
  const [sni, setSni] = useState("");
  const [mtu, setMtu] = useState("");
  const [notes, setNotes] = useState("");
  const [statut, setStatut] = useState("actif");
  const [message, setMessage] = useState(null);
  const [occupe, setOccupe] = useState(false);

  const liste = protocoles && protocoles.length ? protocoles : ["WireGuard", "Hysteria 2", "Autre UDP"];
  const protocoleChoisi = protocole || liste[0];

  async function enregistrer() {
    setOccupe(true);
    setMessage(null);
    try {
      const corps = {
        nom,
        pays,
        protocole: protocoleChoisi,
        adresse,
        port: port === "" ? "" : Number(port),
        statut,
        options: { sni, mtu: mtu === "" ? "" : Number(mtu), notes },
      };
      const rep = await appel("POST", "/udp", corps);
      setMessage({ type: "ok", texte: rep.message || "Configuration UDP enregistrée." });
      setNom("");
      setAdresse("");
      setPort("");
      setSni("");
      setMtu("");
      setNotes("");
      if (typeof surChangement === "function") surChangement();
    } catch (e) {
      setMessage({ type: "erreur", texte: e.message });
    }
    setOccupe(false);
  }

  return (
    <div style={s.carte}>
      <h3 style={s.titre}>📡 Serveur UDP</h3>
      <p style={s.sousTitre}>Enregistre la configuration d'un serveur UDP (WireGuard, Hysteria 2…).</p>

      <div style={s.grille}>
        <Champ libelle="Nom">
          <input style={s.entree} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. KJVPN UDP 1" />
        </Champ>
        <Champ libelle="Pays">
          <input style={s.entree} value={pays} onChange={(e) => setPays(e.target.value)} placeholder="Ex. France" />
        </Champ>
        <Champ libelle="Protocole">
          <select style={s.entree} value={protocoleChoisi} onChange={(e) => setProtocole(e.target.value)}>
            {liste.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Adresse (IP ou domaine à toi)">
          <input style={s.entree} value={adresse} onChange={(e) => setAdresse(e.target.value)} placeholder="udp.kjfbtech.xyz" />
        </Champ>
        <Champ libelle="Port">
          <input style={s.entree} type="number" value={port} onChange={(e) => setPort(e.target.value)} placeholder="51820" />
        </Champ>
        <Champ libelle="SNI (facultatif)">
          <input style={s.entree} value={sni} onChange={(e) => setSni(e.target.value)} placeholder="udp.kjfbtech.xyz" />
        </Champ>
        <Champ libelle="MTU (576–1500, facultatif)">
          <input style={s.entree} type="number" value={mtu} onChange={(e) => setMtu(e.target.value)} placeholder="1350" />
        </Champ>
        <Champ libelle="Statut">
          <select style={s.entree} value={statut} onChange={(e) => setStatut(e.target.value)}>
            <option value="actif">actif</option>
            <option value="inactif">inactif</option>
          </select>
        </Champ>
      </div>

      <div style={{ marginTop: "12px" }}>
        <Champ libelle="Notes (200 caractères max, facultatif)">
          <input style={s.entree} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} />
        </Champ>
      </div>

      <div style={s.note}>
        ℹ Cette étape enregistre seulement la <b>configuration</b>. Aucun tunnel UDP n'est actif avant l'étape V6.3.
      </div>

      <div style={s.barre}>
        <button style={s.bouton} onClick={enregistrer} disabled={occupe}>
          ✅ Enregistrer la configuration UDP
        </button>
      </div>

      <Message message={message} />
    </div>
  );
}

function BlocDomaines({ domaines, surMiseAJour }) {
  const [texte, setTexte] = useState("");
  const [message, setMessage] = useState(null);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    setTexte((domaines || []).join("\n"));
  }, [domaines]);

  async function enregistrer() {
    setOccupe(true);
    setMessage(null);
    try {
      const rep = await appel("PUT", "/domaines", { domaines: texte.split(/[\n,;\s]+/).filter(Boolean) });
      setMessage({ type: "ok", texte: "Domaines enregistrés (" + rep.domaines.length + ")." });
      if (typeof surMiseAJour === "function") surMiseAJour(rep.domaines);
    } catch (e) {
      setMessage({ type: "erreur", texte: e.message });
    }
    setOccupe(false);
  }

  return (
    <div style={s.carte}>
      <h3 style={s.titre}>🌐 Domaines autorisés</h3>
      <p style={s.sousTitre}>
        Seuls les domaines de cette liste (et leurs sous-domaines) sont acceptés comme adresse, host ou SNI.
        Ajoute <b>uniquement des domaines dont tu es propriétaire</b>, avec un certificat sur ton propre serveur.
      </p>
      <Champ libelle="Un domaine par ligne">
        <textarea style={s.zone} value={texte} onChange={(e) => setTexte(e.target.value)} spellCheck={false} />
      </Champ>
      <div style={s.barre}>
        <button style={s.bouton} onClick={enregistrer} disabled={occupe}>
          💾 Enregistrer les domaines
        </button>
      </div>
      <Message message={message} />
    </div>
  );
}

function ServeursAvances({ surChangement }) {
  const [domaines, setDomaines] = useState([]);
  const [protocolesUdp, setProtocolesUdp] = useState([]);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    let actif = true;
    appel("GET", "/options")
      .then((rep) => {
        if (!actif) return;
        setDomaines(rep.domaines_autorises || []);
        setProtocolesUdp(rep.protocoles_udp || []);
      })
      .catch((e) => {
        if (actif) setErreur(e.message);
      });
    return () => {
      actif = false;
    };
  }, []);

  return (
    <div style={s.conteneur}>
      {erreur && <Message message={{ type: "erreur", texte: erreur }} />}
      <BlocVless surChangement={surChangement} />
      <BlocUdp protocoles={protocolesUdp} surChangement={surChangement} />
      <BlocDomaines domaines={domaines} surMiseAJour={setDomaines} />
    </div>
  );
}

export default ServeursAvances;