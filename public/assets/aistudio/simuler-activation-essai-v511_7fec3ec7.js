const code = process.argv[2];

if (!code) {
  console.log('Utilisation : node simuler-activation-essai-v511.js "KJVPN-E-XXXXX-XXXXX-XXXXX"');
  process.exit(1);
}

const URL_API = "http://localhost:3001/api/public/essai/activer";
const identifiant = "SIMU-" + Date.now().toString(36).toUpperCase();
const nomAppareil = "Telephone Simulation";

async function envoyer(etape) {
  const reponse = await fetch(URL_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code: code,
      appareil_identifiant: identifiant,
      appareil_nom: nomAppareil,
    }),
  });
  const texte = await reponse.text();
  console.log("");
  console.log("=== " + etape + " ===");
  console.log("Appareil simulé : " + identifiant);
  console.log("Statut HTTP : " + reponse.status);
  console.log(texte);
  return reponse.status;
}

(async () => {
  try {
    const statut1 = await envoyer("ÉTAPE 1 : première activation (doit réussir)");
    const statut2 = await envoyer("ÉTAPE 2 : même appareil, deuxième essai (doit être refusé)");

    console.log("");
    if (statut1 === 200 || statut1 === 201) {
      console.log("RÉSULTAT 1 : OK, essai activé.");
    } else {
      console.log("RÉSULTAT 1 : PROBLÈME, l'activation a échoué.");
    }
    if (statut2 >= 400 && statut2 < 500) {
      console.log("RÉSULTAT 2 : OK, le deuxième essai a bien été refusé.");
    } else {
      console.log("RÉSULTAT 2 : PROBLÈME, le deuxième essai n'a pas été refusé.");
    }
  } catch (e) {
    console.log("ERREUR : impossible de joindre le backend. Est-il lancé (node server.js) ?");
    console.log(e.message);
  }
})();