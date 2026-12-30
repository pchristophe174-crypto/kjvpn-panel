// KJVPN V5.1.2 - Installation : services des clients
// (route backend + colonne "Services" dans Mes abonnements + nombre de clients dans Services VPN)
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const dossierSrc = path.join(__dirname, "..", "admin", "src");

const F = {
  server: path.join(__dirname, "server.js"),
  module: path.join(__dirname, "services-clients-revendeur.js"),
  composant: path.join(dossierSrc, "ServicesClientsRevendeur.jsx"),
  abonnements: path.join(dossierSrc, "AbonnementsRevendeur.jsx"),
  services: path.join(dossierSrc, "ServicesVpnRevendeur.jsx")
};

function arreter(message) {
  console.log("\n[ARRET] " + message);
  console.log("Aucun fichier n'a été modifié.");
  process.exit(1);
}

function occurrences(contenu, texte) {
  return contenu.split(texte).length - 1;
}

function eolDe(contenu) {
  return contenu.includes("\r\n") ? "\r\n" : "\n";
}

function remplacerTexte(contenu, texte, remplacement, nom) {
  const n = occurrences(contenu, texte);
  if (n !== 1) throw new Error(nom + " : repère trouvé " + n + " fois (1 attendu).");
  return contenu.split(texte).join(remplacement);
}

function remplacerRegex(contenu, regex, fonction, nom) {
  const global = new RegExp(regex.source, "g");
  const n = (contenu.match(global) || []).length;
  if (n !== 1) throw new Error(nom + " : repère trouvé " + n + " fois (1 attendu).");
  return contenu.replace(regex, fonction);
}

function nbLignes(contenu) {
  return contenu.split("\n").length;
}

// ---------- Vérifications préalables ----------
for (const chemin of Object.values(F)) {
  if (!fs.existsSync(chemin)) arreter("Fichier introuvable : " + chemin);
}

const lu = {};
for (const nom of ["server", "abonnements", "services"]) {
  lu[nom] = fs.readFileSync(F[nom], "utf8");
}

const nouveau = {};

try {
  // ---------- server.js ----------
  if (lu.server.includes("KJVPN_SERVICES_CLIENTS_V512")) {
    console.log("server.js : déjà installé, ignoré.");
  } else {
    const e = eolDe(lu.server);
    const repere = 'app.use("/api/revendeur/services", servicesVpn.revendeur);';
    nouveau.server = remplacerTexte(
      lu.server,
      repere,
      repere +
        e +
        "// KJVPN_SERVICES_CLIENTS_V512" +
        e +
        'app.use("/api/revendeur/services-clients", require("./services-clients-revendeur")(db, authentification));',
      "server.js"
    );
  }

  // ---------- AbonnementsRevendeur.jsx ----------
  if (lu.abonnements.includes("ServicesClientsRevendeur")) {
    console.log("AbonnementsRevendeur.jsx : déjà installé, ignoré.");
  } else {
    const e = eolDe(lu.abonnements);
    let c = lu.abonnements;

    c = remplacerTexte(
      c,
      'const API = "http://localhost:3001/api/revendeur/abonnements";',
      'import { useServicesClients, PastillesServices } from "./ServicesClientsRevendeur.jsx";' +
        e +
        'const API = "http://localhost:3001/api/revendeur/abonnements";',
      "Abonnements : import"
    );

    c = remplacerRegex(
      c,
      /const \[abonnements, setAbonnements\] = useState\(\[\]\);/,
      (m) => m + e + "  const servicesClients = useServicesClients();",
      "Abonnements : hook"
    );

    c = remplacerRegex(
      c,
      /"CLIENT",(\s*)"QUOTA RESTANT",/,
      (m, esp) => `"CLIENT",${esp}"SERVICES",${esp}"QUOTA RESTANT",`,
      "Abonnements : titre de colonne"
    );

    c = remplacerRegex(
      c,
      /<td style=\{\{ padding: 16 \}\}>\s*<strong\s+style=\{\{\s*color:\s*abonnement\.quota_restant/,
      (m) =>
        "<td style={{ padding: 16 }}>" +
        e +
        "<PastillesServices services={servicesClients.par_abonnement[abonnement.id]} />" +
        e +
        "</td>" +
        e +
        e +
        m,
      "Abonnements : cellule des services"
    );

    nouveau.abonnements = c;
  }

  // ---------- ServicesVpnRevendeur.jsx ----------
  if (lu.services.includes("ServicesClientsRevendeur")) {
    console.log("ServicesVpnRevendeur.jsx : déjà installé, ignoré.");
  } else {
    const e = eolDe(lu.services);
    let c = lu.services;

    c = remplacerTexte(
      c,
      'import { useCallback, useEffect, useState } from "react";',
      'import { useCallback, useEffect, useState } from "react";' +
        e +
        'import { useServicesClients, libelleClients } from "./ServicesClientsRevendeur.jsx";',
      "Services : import"
    );

    c = remplacerTexte(
      c,
      "const [derniereMaj, setDerniereMaj] = useState(null);",
      "const [derniereMaj, setDerniereMaj] = useState(null);" +
        e +
        "  const servicesClients = useServicesClients();",
      "Services : hook"
    );

    c = remplacerTexte(
      c,
      "onClick={charger}",
      "onClick={() => { charger(); servicesClients.recharger(); }}",
      "Services : bouton Actualiser"
    );

    c = remplacerTexte(
      c,
      "{service.description && <p style={s.description}>{service.description}</p>}",
      '<div style={s.ligneInfo}>' +
        e +
        '  <span style={s.infoEtiquette}>Clients</span>' +
        e +
        "  <span style={s.infoValeur}>{libelleClients(servicesClients.nb_clients_par_service[service.id])}</span>" +
        e +
        "</div>" +
        e +
        "{service.description && <p style={s.description}>{service.description}</p>}",
      "Services : ligne Clients"
    );

    // Texte facultatif : on remplace seulement s'il est trouvé une seule fois
    const reg = /<li>Bient.t, vous choisirez[^<]*<\/li>/;
    const n = (c.match(new RegExp(reg.source, "g")) || []).length;
    if (n === 1) {
      c = c.replace(
        reg,
        "<li>Vous choisissez le ou les services de chaque client dans « Distribuer des Go ».</li>"
      );
    } else {
      console.log("Note : phrase « Bientôt, vous choisirez… » non trouvée, laissée telle quelle.");
    }

    nouveau.services = c;
  }
} catch (erreur) {
  arreter(erreur.message);
}

const aEcrire = Object.keys(nouveau);
if (aEcrire.length === 0) {
  console.log("\nRien à faire : tout est déjà installé.");
  process.exit(0);
}

// ---------- Sauvegardes puis écriture ----------
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const sauvegardes = {};

for (const nom of aEcrire) {
  const chemin = F[nom];
  const dossier = path.dirname(chemin);
  const base = path.basename(chemin);
  const copie = path.join(dossier, base.replace(/(\.[a-z]+)$/i, "-avant-services-clients-v512-" + stamp + "$1.txt"));
  fs.copyFileSync(chemin, copie);
  sauvegardes[nom] = copie;
  console.log("Sauvegarde : " + copie);
}

function restaurer() {
  for (const nom of aEcrire) {
    try {
      fs.copyFileSync(sauvegardes[nom], F[nom]);
    } catch (e) {
      console.log("Impossible de restaurer " + F[nom] + " : " + e.message);
    }
  }
}

for (const nom of aEcrire) {
  fs.writeFileSync(F[nom], nouveau[nom], "utf8");
}

// ---------- Vérifications ----------
try {
  if (nouveau.server !== undefined) {
    const temporaire = path.join(os.tmpdir(), "kjvpn-verif-server-" + stamp + ".js");
    fs.writeFileSync(temporaire, nouveau.server, "utf8");
    execFileSync(process.execPath, ["--check", temporaire], { stdio: "pipe" });
    fs.unlinkSync(temporaire);

    const croissance = nbLignes(nouveau.server) - nbLignes(lu.server);
    if (croissance !== 2) throw new Error("server.js a changé de " + croissance + " lignes (2 attendues).");
    console.log("server.js : syntaxe valide, +2 lignes.");
  }

  if (nouveau.abonnements !== undefined) {
    const apres = fs.readFileSync(F.abonnements, "utf8");
    if (!apres.includes("PastillesServices services=") || !apres.includes('"SERVICES"')) {
      throw new Error("AbonnementsRevendeur.jsx : modifications introuvables après écriture.");
    }
    console.log("AbonnementsRevendeur.jsx : +" + (nbLignes(apres) - nbLignes(lu.abonnements)) + " lignes.");
  }

  if (nouveau.services !== undefined) {
    const apres = fs.readFileSync(F.services, "utf8");
    if (!apres.includes("libelleClients(servicesClients.nb_clients_par_service")) {
      throw new Error("ServicesVpnRevendeur.jsx : modifications introuvables après écriture.");
    }
    console.log("ServicesVpnRevendeur.jsx : +" + (nbLignes(apres) - nbLignes(lu.services)) + " lignes.");
  }
} catch (erreur) {
  console.log("\n[ERREUR] " + erreur.message);
  restaurer();
  console.log("Les fichiers ont été restaurés depuis les sauvegardes.");
  process.exit(1);
}

console.log("\nInstallation réussie.");
console.log("Il reste à redémarrer le backend (Ctrl + C puis node server.js).");