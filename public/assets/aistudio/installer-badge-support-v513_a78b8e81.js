// KJVPN V5.1.3 - Badge "réponse reçue" sur l'entrée Support du menu revendeur
const fs = require("fs");
const path = require("path");

const dossierSrc = path.join(__dirname, "..", "admin", "src");
const fichier = path.join(dossierSrc, "PanneauRevendeur.jsx");

function arreter(message) {
  console.log("\n[ARRET] " + message);
  console.log("Aucun fichier n'a été modifié.");
  process.exit(1);
}

function nbLignes(contenu) {
  return contenu.split("\n").length;
}

function compter(contenu, regex) {
  return (contenu.match(new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : regex.flags + "g")) || []).length;
}

if (!fs.existsSync(fichier)) arreter("PanneauRevendeur.jsx introuvable : " + fichier);

const original = fs.readFileSync(fichier, "utf8");

if (original.includes("supportNonLus")) {
  console.log("Le badge est déjà installé. Rien à faire.");
  process.exit(0);
}

const eol = original.includes("\r\n") ? "\r\n" : "\n";

const importAncien = 'import { useState } from "react";';
const regexPage = /^([ \t]*)const \[page, setPage\] = useState\("Tableau de bord"\);/m;
const regexMenu = /^([ \t]*)\{menu\}[ \t]*(?=\r?$)/m;

const nImport = original.split(importAncien).length - 1;
const nPage = compter(original, regexPage);
const nMenu = compter(original, regexMenu);

if (nImport !== 1) arreter("Repère d'import trouvé " + nImport + " fois (1 attendu).");
if (nPage !== 1) arreter("Repère de l'état de la page trouvé " + nPage + " fois (1 attendu).");
if (nMenu !== 1) arreter("Repère {menu} trouvé " + nMenu + " fois (1 attendu).");

const blocHook = [
  "",
  "  const [supportNonLus, setSupportNonLus] = useState(0);",
  "",
  "  useEffect(() => {",
  "    let actif = true;",
  "    const verifier = () => {",
  '      fetch("http://localhost:3001/api/revendeur/support/non-lus", { credentials: "include" })',
  "        .then((r) => (r.ok ? r.json() : null))",
  "        .then((d) => {",
  "          if (actif && d && d.succes) setSupportNonLus(Number(d.non_lus) || 0);",
  "        })",
  "        .catch(() => {});",
  "    };",
  "    verifier();",
  "    const minuteur = setInterval(verifier, 30000);",
  "    return () => {",
  "      actif = false;",
  "      clearInterval(minuteur);",
  "    };",
  "  }, [page]);"
];

let nouveau = original;

nouveau = nouveau.split(importAncien).join('import { useState, useEffect } from "react";');

nouveau = nouveau.replace(regexPage, (m) => m + eol + blocHook.join(eol));

let ajoutesBadge = 0;
nouveau = nouveau.replace(regexMenu, (m, indentation) => {
  const lignes = [
    '{menu === "Support" && supportNonLus > 0 && (',
    "  <span",
    "    title=\"Réponse reçue\"",
    "    style={{",
    '      display: "inline-block",',
    "      marginLeft: 8,",
    '      minWidth: 18,',
    '      padding: "1px 7px",',
    "      borderRadius: 999,",
    '      background: "#fbbf24",',
    '      color: "#0b1020",',
    "      fontSize: 11,",
    "      fontWeight: 800,",
    '      textAlign: "center"',
    "    }}",
    "  >",
    "    {supportNonLus}",
    "  </span>",
    ")}"
  ];
  ajoutesBadge = lignes.length;
  return m + eol + lignes.map((l) => indentation + l).join(eol);
});

const attendu = blocHook.length + ajoutesBadge;
const croissance = nbLignes(nouveau) - nbLignes(original);
if (croissance !== attendu) arreter("Croissance inattendue : " + croissance + " lignes (" + attendu + " attendues).");

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const sauvegarde = path.join(dossierSrc, "PanneauRevendeur-avant-badge-support-v513-" + stamp + ".jsx.txt");
fs.copyFileSync(fichier, sauvegarde);
console.log("Sauvegarde : " + sauvegarde);

fs.writeFileSync(fichier, nouveau, "utf8");

const apres = fs.readFileSync(fichier, "utf8");
const ok =
  apres.includes('import { useState, useEffect } from "react";') &&
  apres.includes("const [supportNonLus, setSupportNonLus] = useState(0);") &&
  apres.includes('{menu === "Support" && supportNonLus > 0 && (') &&
  nbLignes(apres) - nbLignes(original) === attendu;

if (!ok) {
  fs.copyFileSync(sauvegarde, fichier);
  console.log("\n[ERREUR] Vérification échouée : PanneauRevendeur.jsx restauré depuis la sauvegarde.");
  process.exit(1);
}

console.log("PanneauRevendeur.jsx : " + nbLignes(original) + " -> " + nbLignes(apres) + " lignes (+" + attendu + ").");
console.log("\nInstallation réussie.");
console.log("Rien à redémarrer : la page se recharge toute seule (sinon F5).");