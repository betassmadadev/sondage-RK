// Période d'analyse (?periode=7|30|90|tout) et série de réponses dans le temps.
// Sur une longue période, les points sont regroupés par semaine, puis par mois, pour rester lisibles.
export const JOUR = 86400000;
export function lirePeriode(url) {
  const p = new URL(url).searchParams.get("periode");
  return ["7", "30", "90"].includes(p) ? Number(p) : "tout";
}
// Début de la période (minuit UTC), ou null pour « depuis le début ».
export function debutPeriode(periode) {
  return periode === "tout" ? null : Math.floor(Date.now() / JOUR) * JOUR - (periode - 1) * JOUR;
}
// dates : horodatages des réponses de la période ; premier : la plus ancienne réponse (pour « depuis le début »).
export function serie(dates, periode, premier) {
  const fin = Math.floor(Date.now() / JOUR) * JOUR;
  const debut = periode === "tout" ? Math.floor((premier ?? Date.now()) / JOUR) * JOUR : debutPeriode(periode);
  const nbJours = Math.max(1, Math.round((fin - debut) / JOUR) + 1);
  const pas = nbJours <= 120 ? "jour" : nbJours <= 730 ? "semaine" : "mois";
  const cle = t => {
    const d = new Date(t);
    if (pas === "jour") return Math.floor(t / JOUR) * JOUR;
    if (pas === "semaine") { const j = Math.floor(t / JOUR) * JOUR; return j - ((new Date(j).getUTCDay() + 6) % 7) * JOUR; } // lundi
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  };
  const points = new Map();
  for (let t = cle(debut); t <= fin; ) {
    points.set(t, 0);
    if (pas === "jour") t += JOUR;
    else if (pas === "semaine") t += 7 * JOUR;
    else { const d = new Date(t); t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }
  }
  for (const t of dates) { const k = cle(t); if (points.has(k)) points.set(k, points.get(k) + 1); }
  return { pas, nbJours, moyenneJour: Math.round(dates.length / nbJours * 10) / 10, points: [...points].map(([debut, n]) => ({ debut, n })) };
}
