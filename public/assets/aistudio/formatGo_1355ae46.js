// Règle d'affichage des Go KJVPN :
//   60      -> "60"
//   59.4    -> "59,4"
//   12.345  -> "12,345"  (3 décimales maximum, sans zéros inutiles)
export function nombreGo(valeur) {
  const n = Math.round((Number(valeur) || 0) * 1000) / 1000;
  return n.toLocaleString("fr-FR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

export function formaterGo(valeur) {
  return nombreGo(valeur) + " Go";
}