// Réglages d'un QCM (table qcm_reglages, écrite par l'administration ; migration 0005).
// Absents ou illisibles : réglages par défaut (pas de clôture, pas de zone libre, questions obligatoires).
export async function lireReglages(env, id) {
  let r = null;
  try { r = await env.DB.prepare("SELECT data FROM qcm_reglages WHERE questionnaire_id = ?").bind(id).first(); } catch {}
  let d = {};
  try { d = r ? JSON.parse(r.data) : {}; } catch {}
  return {
    cloture: Number.isFinite(d.cloture) ? d.cloture : null,
    zoneLibre: d.zoneLibre && d.zoneLibre.actif ? { actif: true, invitation: String(d.zoneLibre.invitation || "") } : { actif: false, invitation: "" },
    questions: Array.isArray(d.questions) ? d.questions : [],
  };
}
export const estClos = reglages => reglages.cloture !== null && reglages.cloture <= Date.now();
