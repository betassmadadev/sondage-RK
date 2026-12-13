// Réglages d'un QCM (table qcm_reglages, migration 0005) et zone libre (table commentaires).
// data = {cloture, zoneLibre: {actif, invitation}, questions: [{aide, facultative, autreLibelle, max, melanger}]}
// Les réglages de question suivent la position des questions, comme les liens du bilan.

let tablesOk = false;
export async function tablesReglages(env) {
  if (tablesOk) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS qcm_reglages (questionnaire_id INTEGER PRIMARY KEY, data TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS commentaires (id INTEGER PRIMARY KEY AUTOINCREMENT, questionnaire_id INTEGER NOT NULL, reponse_id INTEGER NOT NULL, texte TEXT NOT NULL, created_at INTEGER NOT NULL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_commentaires_qcm ON commentaires (questionnaire_id, id)"),
  ]);
  tablesOk = true;
}

export const INVITATION_PAR_DEFAUT = "Un dernier mot ? Écrivez ici ce que vous voulez (facultatif).";
const txt = (v, n) => String(v ?? "").trim().slice(0, n);

// questions : les questions déjà nettoyées (multiple, autre, options) pour borner les réglages.
export function nettoyerReglages(r, questions) {
  r = r && typeof r === "object" ? r : {};
  const c = Number(r.cloture);
  const z = r.zoneLibre && typeof r.zoneLibre === "object" ? r.zoneLibre : {};
  const qs = Array.isArray(r.questions) ? r.questions : [];
  return {
    cloture: Number.isFinite(c) && c > 0 ? Math.round(c) : null,
    zoneLibre: { actif: z.actif === true, invitation: txt(z.invitation, 200) || INVITATION_PAR_DEFAUT },
    questions: questions.map((q, i) => {
      const x = qs[i] && typeof qs[i] === "object" ? qs[i] : {};
      const nbChoix = q.options.length + (q.autre ? 1 : 0);
      const max = Number(x.max);
      return {
        aide: txt(x.aide, 200),
        facultative: x.facultative === true,
        autreLibelle: q.autre ? txt(x.autreLibelle, 60) : "",
        max: q.multiple && Number.isInteger(max) && max >= 2 && max < nbChoix ? max : null,
        melanger: x.melanger === true,
      };
    }),
  };
}

export async function lireReglages(env, id) {
  try {
    const r = await env.DB.prepare("SELECT data FROM qcm_reglages WHERE questionnaire_id = ?").bind(id).first();
    return r ? JSON.parse(r.data) : null;
  } catch { return null; }
}
