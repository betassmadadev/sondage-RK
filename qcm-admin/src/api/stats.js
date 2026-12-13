// GET /api/qcm/<adresse>/stats : résumé agrégé des réponses d'un QCM, prêt à dessiner.
// La session administrateur est vérifiée par src/index.js.
// Pour chaque question : son type (choix unique, multiple, échelle ordonnée, accord, oui/non), pour choisir le bon graphique.
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

import { JOUR, debutPeriode, serie } from "./periode.js";
const DECALAGE_MADA = 3 * 3600000; // Madagascar : UTC+3, sans heure d'été

// ----- Type de question, d'après ses choix -----
const norm = t => String(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const ACCORD = [ // échelles avec un « pour » et un « contre » : graphique divergent (le neutre d'abord : « ni d'accord ni pas d'accord »)
  [/^(neutre|sans avis|ni .* ni .*|moyen|indifferent|je ne sais pas)/, 0],
  [/pas du tout|tres (insatisfait|mecontent|mauvais)|jamais d'accord/, -2],
  [/plutot pas|pas vraiment|insatisfait|mecontent|pas d'accord|mauvais|deçu|decu/, -1],
  [/tout a fait|tres (satisfait|content|bon)|totalement|excellent/, 2],
  [/plutot|d'accord|satisfait|content|^bon|^bien/, 1],
];
const OUI_NON = /^(oui|non)$/;
const ORDRE = /\d|moins de|plus de|jamais|rarement|parfois|souvent|toujours|chaque|par (jour|semaine|mois|an)|faible|moyen|eleve|petit|grand|debutant|expert/;
function typeQuestion(q) {
  const o = q.options.map(norm);
  if (q.multiple) return { type: "multiple" };
  if (o.length === 2 && o.every(x => OUI_NON.test(x))) return { type: "ouinon" };
  const polarite = o.map(x => { for (const [re, v] of ACCORD) if (re.test(x)) return v; return null; });
  if (o.length >= 3 && polarite.every(v => v !== null) && polarite.some(v => v < 0) && polarite.some(v => v > 0)) return { type: "accord", polarite };
  if (o.length >= 3 && o.filter(x => ORDRE.test(x)).length >= o.length - 1) return { type: "ordonne" };
  return { type: "unique" };
}

// ----- Mots les plus fréquents de la zone libre -----
const VIDES = new Set(("a au aux avec ce ces cet cette ci comme dans de des du elle elles en est et etre eu il ils je j la le les leur leurs lui ma mais me meme mes moi mon ne nos notre nous on ou par pas plus pour qu que qui sa se ses si son sont sur ta te tes toi ton tu un une vos votre vous y c d l m n s t " +
  "ai as avons avez ont suis es sommes etes etais etait ete fait faire tres trop bien aussi tout tous toute toutes rien car donc alors ca cela ceci ici la-bas oui non merci bonjour peu deja encore sans sous entre vers chez apres avant").split(" "));
function motsFrequents(textes, n = 15) {
  const c = new Map();
  for (const t of textes) {
    const vus = new Set();
    for (const m of norm(t).replace(/[^a-z0-9\s'-]/g, " ").split(/[\s'-]+/)) {
      if (m.length < 3 || VIDES.has(m) || /^\d+$/.test(m) || vus.has(m)) continue;
      vus.add(m); c.set(m, (c.get(m) || 0) + 1); // un mot compte une fois par message
    }
  }
  return [...c].filter(([, k]) => k >= 2 || textes.length < 8).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([mot, n]) => ({ mot, n }));
}

// ----- Profil obtenu par une réponse : même calcul que la page publique -----
function profilDe(data, questions, bilan) {
  const n = bilan.profils.length, scores = Array(n).fill(0), qs = Array(n).fill(0), dernier = Array(n).fill(-1);
  questions.forEach((q, k) => {
    const d = data[k]; if (!d) return;
    const pts = bilan.points?.[k] || [];
    const liens = d.choix.map(c => pts[q.options.indexOf(c)]).filter(p => Number.isInteger(p) && p >= 0 && p < n);
    if (!liens.length) return;
    liens.forEach(p => scores[p] += 1 / liens.length);
    new Set(liens).forEach(p => { qs[p]++; dernier[p] = k; });
  });
  if (!scores.some(s => s > 0)) return -1;
  return scores.map((_, k) => k).sort((a, b) => scores[b] - scores[a] || qs[b] - qs[a] || dernier[b] - dernier[a] || a - b)[0];
}

export async function onRequestGet({ env, qid, periode = "tout" }) {
  const debut = debutPeriode(periode) ?? 0;
  const [{ results }, { results: qrows }, premiere] = await Promise.all([
    env.DB.prepare("SELECT created_at, data FROM reponses WHERE questionnaire_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 20000").bind(qid, debut).all(),
    env.DB.prepare("SELECT texte, multiple, autre, options FROM questions WHERE questionnaire_id = ? ORDER BY position").bind(qid).all(),
    env.DB.prepare("SELECT MIN(created_at) AS t, COUNT(*) AS n FROM reponses WHERE questionnaire_id = ?").bind(qid).first(),
  ]);
  const questionsQcm = qrows.map(r => ({ texte: r.texte, multiple: !!r.multiple, autre: !!r.autre, options: JSON.parse(r.options) }));
  let bilan = null, reglages = null;
  try { const b = await env.DB.prepare("SELECT data FROM bilans WHERE questionnaire_id = ?").bind(qid).first(); if (b) bilan = JSON.parse(b.data); } catch {}
  try { const r = await env.DB.prepare("SELECT data FROM qcm_reglages WHERE questionnaire_id = ?").bind(qid).first(); if (r) reglages = JSON.parse(r.data); } catch {}

  const total = results.length, maintenant = Date.now();
  // Repères fixes, quelle que soit la période : aujourd'hui, 7 derniers jours (et les 7 d'avant), dernière réponse.
  const reperes = await env.DB.prepare(
    "SELECT MAX(created_at) AS derniere, SUM(created_at >= ?) AS aujourdhui, SUM(created_at >= ?) AS semaine, SUM(created_at < ? AND created_at >= ?) AS avant FROM reponses WHERE questionnaire_id = ?"
  ).bind(Math.floor(maintenant / JOUR) * JOUR, Math.floor(maintenant / JOUR) * JOUR - 6 * JOUR, Math.floor(maintenant / JOUR) * JOUR - 6 * JOUR, Math.floor(maintenant / JOUR) * JOUR - 13 * JOUR, qid).first();

  // Réponses dans le temps (selon la période) et par heure de la journée (heure de Madagascar)
  const parHeure = Array(24).fill(0);
  const datas = [];
  for (const r of results) {
    parHeure[new Date(r.created_at + DECALAGE_MADA).getUTCHours()]++;
    try { datas.push(JSON.parse(r.data)); } catch {}
  }
  const temps = serie(results.map(r => r.created_at), periode, premiere?.t);

  // Agrégat par question, dans l'ordre du questionnaire (les anciennes réponses sont rattachées par leur position)
  const rq = Array.isArray(reglages?.questions) ? reglages.questions : [];
  const questions = questionsQcm.map((q, i) => ({
    question: q.texte, ...typeQuestion(q), multiple: q.multiple, facultative: rq[i]?.facultative === true,
    ordre: [...q.options, ...(q.autre ? ["Autre"] : [])], autreLibelle: rq[i]?.autreLibelle || "",
    repondants: 0, total: 0, choix: Object.fromEntries([...q.options, ...(q.autre ? ["Autre"] : [])].map(o => [o, 0])), autres: [],
  }));
  for (const data of datas) {
    data.forEach((d, i) => {
      const q = questions[i]; if (!q) return;
      q.total++;
      if (!d.choix || !d.choix.length) return;
      q.repondants++;
      for (const c of d.choix) q.choix[c] = (q.choix[c] || 0) + 1;
      if (d.autre && q.autres.length < 30) q.autres.push(d.autre);
    });
  }

  // Profils obtenus (bilan avec profils)
  let profils = null;
  if (bilan && bilan.actif !== false && Array.isArray(bilan.profils) && bilan.profils.length) {
    const n = bilan.profils.map(() => 0); let sans = 0;
    for (const data of datas) { const p = profilDe(data, questionsQcm, bilan); if (p >= 0) n[p]++; else sans++; }
    profils = { liste: bilan.profils.map((p, k) => ({ nom: p.nom, emoji: p.emoji || "", illustration: Number.isInteger(p.illustration) ? p.illustration : null, n: n[k] })), sans };
  }

  // Zone libre : ce n'est pas une question, elle est donnée à part
  let commentaires = [], nbCommentaires = 0, mots = [];
  try {
    const c = await env.DB.prepare("SELECT texte, created_at FROM commentaires WHERE questionnaire_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 2000").bind(qid, debut).all();
    nbCommentaires = c.results.length;
    mots = motsFrequents(c.results.map(x => x.texte));
    commentaires = c.results.slice(0, 200);
  } catch {}

  // Sondages refaits par des appareils qui avaient déjà répondu (non comptés dans les résultats).
  let refaits = { fois: 0, appareils: 0 };
  try {
    const r = await env.DB.prepare("SELECT COALESCE(SUM(fois), 0) AS fois, COUNT(*) AS appareils FROM refaits WHERE questionnaire_id = ? AND dernier >= ?").bind(qid, debut).first();
    if (r) refaits = { fois: r.fois, appareils: r.appareils };
  } catch {}
  return json({
    periode, total, totalGeneral: premiere?.n || 0, refaits,
    aujourdhui: reperes?.aujourdhui || 0, derniere: reperes?.derniere || null, semaine: reperes?.semaine || 0, semainePrec: reperes?.avant || 0,
    commentaires, nbCommentaires, mots, profils, temps, parHeure,
    questions, genere: Date.now(),
  });
}
