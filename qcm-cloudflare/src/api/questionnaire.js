// GET /api/q/<adresse> : questions d'un QCM actif.
export async function onRequestGet({ env, slug }) {
  const q = await env.DB.prepare("SELECT id, titre FROM questionnaires WHERE slug = ? AND statut = 'actif'").bind(slug).first();
  if (!q) return new Response(JSON.stringify({ error: "introuvable" }), { status: 404, headers: { "content-type": "application/json" } });
  const { results } = await env.DB
    .prepare("SELECT texte, multiple, autre, options FROM questions WHERE questionnaire_id = ? ORDER BY position")
    .bind(q.id).all();
  const questions = results.map(r => ({ texte: r.texte, multiple: !!r.multiple, autre: !!r.autre, options: JSON.parse(r.options) }));
  // Table absente ou pas de réglage : bilan simple (récapitulatif).
  let bilan = null;
  try {
    const b = await env.DB.prepare("SELECT data FROM bilans WHERE questionnaire_id = ?").bind(q.id).first();
    if (b) bilan = JSON.parse(b.data);
  } catch {}
  return new Response(JSON.stringify({ titre: q.titre, questions, bilan }), { headers: { "content-type": "application/json" } });
}
