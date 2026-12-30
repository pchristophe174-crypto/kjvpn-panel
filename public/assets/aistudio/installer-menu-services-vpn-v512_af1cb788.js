// ============================================================
// KJVPN V5.1.2 - Ajout du menu « Services VPN » dans App.jsx (Super Admin)
// Emplacement : dossier backend, à côté de server.js
// Version 2 : adaptée aux lignes réelles de App.jsx
// ============================================================
const fs = require("fs");
const path = require("path");

const fichierApp = path.join(__dirname, "..", "admin", "src", "App.jsx");
const fichierComposant = path.join(__dirname, "..", "admin", "src", "ServicesVpnAdmin.jsx");

const ETIQUETTE = "\"Campagnes d'essai\"";
const NOUVELLE_ETIQUETTE = "\"Services VPN\"";
const COMPOSANT = "CampagnesEssaiAdmin";
const NOUVEAU_COMPOSANT = "ServicesVpnAdmin";

function arreter(message, lignesTrouvees) {
  console.log("");
  console.log("ARRET : " + message);
  if (lignesTrouvees && lignesTrouvees.length) {
    console.log("Lignes concernées (numéro : texte) :");
    lignesTrouvees.forEach((l) => console.log("  " + l));
  }
  console.log("Aucun fichier n'a été modifié.");
  process.exit(1);
}

function equilibre(ligne) {
  const paires = { ")": "(", "]": "[", "}": "{" };
  const pile = [];
  let chaine = null;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (chaine) {
      if (c === "\\") { i++; continue; }
      if (c === chaine) chaine = null;
      continue;
    }
    if (c === "\"" || c === "'" || c === "`") { chaine = c; continue; }
    if ("([{".includes(c)) pile.push(c);
    else if (")]}".includes(c)) {
      if (pile.pop() !== paires[c]) return false;
    }
  }
  return pile.length === 0 && chaine === null;
}

function decrire(lignes, indices) {
  return indices.map((i) => (i + 1) + " : " + lignes[i].trim());
}

function principal() {
  if (!fs.existsSync(fichierApp)) arreter("App.jsx introuvable : " + fichierApp);
  if (!fs.existsSync(fichierComposant)) arreter("ServicesVpnAdmin.jsx introuvable dans admin\\src. Créez d'abord ce fichier.");

  const original = fs.readFileSync(fichierApp, "utf8");
  const fin = original.includes("\r\n") ? "\r\n" : "\n";
  if (original.includes(NOUVEAU_COMPOSANT) || original.includes(NOUVELLE_ETIQUETTE)) {
    arreter("Le menu « Services VPN » semble déjà présent dans App.jsx.");
  }

  const lignes = original.split(/\r?\n/);
  const idxImport = [];
  const idxMenu = [];
  const idxRender = [];
  const idxExclusion = [];

  const motifExclusion = /^,\s*"Vouchers d'essai"\s*,\s*"Campagnes d'essai"\s*$/;

  lignes.forEach((ligne, i) => {
    if (/^\s*import\s+CampagnesEssaiAdmin\b/.test(ligne)) idxImport.push(i);
    else if (ligne.includes("name: " + ETIQUETTE)) idxMenu.push(i);
    else if (ligne.includes("page === " + ETIQUETTE) && ligne.includes(COMPOSANT)) idxRender.push(i);
    else if (motifExclusion.test(ligne.trim())) idxExclusion.push(i);
  });

  if (idxImport.length !== 1) arreter("Ligne d'import de " + COMPOSANT + " : 1 attendue, " + idxImport.length + " trouvée(s).", decrire(lignes, idxImport));
  if (idxMenu.length !== 1) arreter("Ligne de menu « Campagnes d'essai » : 1 attendue, " + idxMenu.length + " trouvée(s).", decrire(lignes, idxMenu));
  if (idxRender.length !== 1) arreter("Ligne d'affichage de " + COMPOSANT + " : 1 attendue, " + idxRender.length + " trouvée(s).", decrire(lignes, idxRender));
  if (idxExclusion.length !== 1) arreter("Ligne de la liste d'exclusion : 1 attendue, " + idxExclusion.length + " trouvée(s).", decrire(lignes, idxExclusion));

  const menuLigne = lignes[idxMenu[0]];
  const renderLigne = lignes[idxRender[0]];
  if (!equilibre(menuLigne)) arreter("La ligne de menu n'est pas autonome : copie automatique risquée.", decrire(lignes, idxMenu));
  if (!equilibre(renderLigne)) arreter("La ligne d'affichage n'est pas autonome : copie automatique risquée.", decrire(lignes, idxRender));

  const nouvelles = [];
  lignes.forEach((ligne, i) => {
    if (i === idxImport[0]) {
      nouvelles.push(ligne);
      nouvelles.push(ligne.split(COMPOSANT).join(NOUVEAU_COMPOSANT));
    } else if (i === idxMenu[0]) {
      const copie = ligne.split(ETIQUETTE).join(NOUVELLE_ETIQUETTE);
      if (ligne.trimEnd().endsWith(",")) {
        nouvelles.push(ligne);
        nouvelles.push(copie);
      } else {
        nouvelles.push(ligne.trimEnd() + ",");
        nouvelles.push(copie);
      }
    } else if (i === idxRender[0]) {
      nouvelles.push(ligne);
      nouvelles.push(ligne.split(ETIQUETTE).join(NOUVELLE_ETIQUETTE).split(COMPOSANT).join(NOUVEAU_COMPOSANT));
    } else if (i === idxExclusion[0]) {
      nouvelles.push(ligne.trimEnd() + "," + NOUVELLE_ETIQUETTE);
    } else {
      nouvelles.push(ligne);
    }
  });

  const croissance = nouvelles.length - lignes.length;
  if (croissance !== 3) {
    arreter("Croissance anormale du fichier : " + croissance + " ligne(s) (attendu : 3).");
  }

  const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const sauvegarde = path.join(path.dirname(fichierApp), "App-avant-services-vpn-v512-" + horodatage + ".jsx.txt");
  fs.writeFileSync(sauvegarde, original, "utf8");
  fs.writeFileSync(fichierApp, nouvelles.join(fin), "utf8");

  console.log("");
  console.log("Installation réussie.");
  console.log("Sauvegarde : " + sauvegarde);
  console.log("Lignes de App.jsx : " + lignes.length + " -> " + nouvelles.length + " (+" + croissance + ")");
  console.log("");
  console.log("Rechargez la page du Super Admin dans Chrome (F5) : le menu « Services VPN » doit apparaître.");
}

principal();