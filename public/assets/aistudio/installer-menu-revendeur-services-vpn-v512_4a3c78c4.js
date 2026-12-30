// ============================================================
// KJVPN V5.1.2 - Ajout du menu « Services VPN » dans PanneauRevendeur.jsx
// Emplacement : dossier backend, à côté de server.js
// ============================================================
const fs = require("fs");
const path = require("path");

const fichierPanneau = path.join(__dirname, "..", "admin", "src", "PanneauRevendeur.jsx");
const fichierComposant = path.join(__dirname, "..", "admin", "src", "ServicesVpnRevendeur.jsx");

const NOUVELLE_ETIQUETTE = "\"Services VPN\"";
const NOUVEAU_COMPOSANT = "ServicesVpnRevendeur";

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

function decrire(lignes, indices) {
  return indices.map((i) => (i + 1) + " : " + lignes[i].trim());
}

function indentation(ligne) {
  return ligne.slice(0, ligne.length - ligne.trimStart().length);
}

function principal() {
  if (!fs.existsSync(fichierPanneau)) arreter("PanneauRevendeur.jsx introuvable : " + fichierPanneau);
  if (!fs.existsSync(fichierComposant)) arreter("ServicesVpnRevendeur.jsx introuvable dans admin\\src. Créez d'abord ce fichier.");

  const original = fs.readFileSync(fichierPanneau, "utf8");
  const fin = original.includes("\r\n") ? "\r\n" : "\n";
  if (original.includes(NOUVEAU_COMPOSANT) || original.includes(NOUVELLE_ETIQUETTE)) {
    arreter("Le menu « Services VPN » semble déjà présent dans PanneauRevendeur.jsx.");
  }

  const lignes = original.split(/\r?\n/);
  const idxImport = [];
  const idxMenu = [];
  const idxRender = [];
  const idxExclusion = [];

  lignes.forEach((ligne, i) => {
    const t = ligne.trim();
    if (/^import\s+AppareilsRevendeur\s+from\s+"\.\/EspaceAppareilsRevendeur\.jsx";?$/.test(t)) idxImport.push(i);
    else if (/^"Mes appareils",?$/.test(t)) idxMenu.push(i);
    else if (t === "{page === \"Centre d'alertes\" && (") idxRender.push(i);
    else if (t.includes("\"Mes appareils\"].includes(page)")) idxExclusion.push(i);
  });

  if (idxImport.length !== 1) arreter("Ligne d'import de EspaceAppareilsRevendeur : 1 attendue, " + idxImport.length + " trouvée(s).", decrire(lignes, idxImport));
  if (idxMenu.length !== 1) arreter("Ligne de menu \"Mes appareils\" : 1 attendue, " + idxMenu.length + " trouvée(s).", decrire(lignes, idxMenu));
  if (idxRender.length !== 1) arreter("Ligne d'affichage du Centre d'alertes : 1 attendue, " + idxRender.length + " trouvée(s).", decrire(lignes, idxRender));
  if (idxExclusion.length !== 1) arreter("Ligne de la liste d'exclusion : 1 attendue, " + idxExclusion.length + " trouvée(s).", decrire(lignes, idxExclusion));

  const nouvelles = [];
  let positionMenuNouvelle = -1;
  lignes.forEach((ligne, i) => {
    if (i === idxImport[0]) {
      nouvelles.push(ligne);
      nouvelles.push("import " + NOUVEAU_COMPOSANT + " from \"./ServicesVpnRevendeur.jsx\";");
    } else if (i === idxMenu[0]) {
      const retrait = indentation(ligne);
      const virguleDeja = ligne.trimEnd().endsWith(",");
      nouvelles.push(virguleDeja ? ligne : ligne.trimEnd() + ",");
      positionMenuNouvelle = nouvelles.length;
      nouvelles.push(retrait + NOUVELLE_ETIQUETTE);
    } else if (i === idxRender[0]) {
      nouvelles.push(indentation(ligne) + "{page === " + NOUVELLE_ETIQUETTE + " && <" + NOUVEAU_COMPOSANT + " />}");
      nouvelles.push(ligne);
    } else if (i === idxExclusion[0]) {
      nouvelles.push(ligne.replace("\"Mes appareils\"].includes(page)", "\"Mes appareils\", " + NOUVELLE_ETIQUETTE + "].includes(page)"));
    } else {
      nouvelles.push(ligne);
    }
  });

  const croissance = nouvelles.length - lignes.length;
  if (croissance !== 3) {
    arreter("Croissance anormale du fichier : " + croissance + " ligne(s) (attendu : 3).");
  }

  const horodatage = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const sauvegarde = path.join(path.dirname(fichierPanneau), "PanneauRevendeur-avant-services-vpn-v512-" + horodatage + ".jsx.txt");
  fs.writeFileSync(sauvegarde, original, "utf8");
  fs.writeFileSync(fichierPanneau, nouvelles.join(fin), "utf8");

  console.log("");
  console.log("Installation réussie.");
  console.log("Sauvegarde : " + sauvegarde);
  console.log("Lignes de PanneauRevendeur.jsx : " + lignes.length + " -> " + nouvelles.length + " (+" + croissance + ")");
  console.log("");
  console.log("Aperçu du menu après modification :");
  const debut = Math.max(0, positionMenuNouvelle - 3);
  for (let i = debut; i <= Math.min(nouvelles.length - 1, positionMenuNouvelle + 2); i++) {
    console.log("  " + (i + 1) + " : " + nouvelles[i]);
  }
  console.log("");
  console.log("Rechargez le panneau revendeur dans une fenêtre privée (F5) : « Services VPN » doit apparaître dans le menu.");
}

principal();