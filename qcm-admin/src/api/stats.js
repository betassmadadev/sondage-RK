// GET /api/qcm/<adresse>/stats : résumé agrégé des réponses d'un QCM.
// La session administrateur est vérifiée par src/index.js.
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function onRequestGet({ env, qid }) {
  const { results } = await env.DB
    .prepare("SELECT created_at, data FROM reponses WHERE questionnaire_id = ? ORDER BY id DESC LIMIT 10000")
    .bind(qid).all();

  const total = results.length;
  const debutJour = new Date(); debutJour.setUTCHours(0, 0, 0, 0);
  const aujourdhui = results.filter(r => r.created_at >= debutJour.getTime()).length;
  const derniere = total ? results[0].created_at : null;

  // Réponses par jour (14 derniers jours, heure UTC)
  const parJour = {};
  for (let i = 13; i >= 0; i--) {
    parJour[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] = 0;
  }
  for (const r of results) {
    const j = new Date(r.created_at).toISOString().slice(0, 10);
    if (j in parJour) parJour[j]++;
  }

  // Agrégat par question (l'ordre des questions suit celui du questionnaire)
  const questions = [];
  const index = new Map();
  for (const r of results) {
    let data;
    try { data = JSON.parse(r.data); } catch { continue; }
    for (const d of data) {
      let q = index.get(d.question);
      if (!q) {
        q = { question: d.question, repondants: 0, choix: {}, autres: [] };
        index.set(d.question, q);
        questions.push(q);
      }
      if (!d.choix.length) continue;
      q.repondants++;
      for (const c of d.choix) q.choix[c] = (q.choix[c] || 0) + 1;
      if (d.autre && q.autres.length < 30) q.autres.push(d.autre);
    }
  }
  return json({
    total, aujourdhui, derniere,
    parJour: Object.entries(parJour).map(([jour, n]) => ({ jour, n })),
    questions,
    genere: Date.now(),
  });
}
