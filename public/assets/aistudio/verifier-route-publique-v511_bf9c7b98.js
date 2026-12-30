async function essayer() {
  try {
    const reponse = await fetch("http://localhost:3001/api/public/essai/activer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "KJVPN-E-AAAAA-AAAAA-AAAAA",
        appareil_identifiant: "TEST-HTTP-0001",
        appareil_nom: "Test route publique",
      }),
    });
    const texte = await reponse.text();
    console.log("Statut HTTP : " + reponse.status);
    console.log("Réponse : " + texte);
  } catch (erreur) {
    console.log("ERREUR : le backend ne répond pas (" + erreur.message + ").");
  }
}
essayer();