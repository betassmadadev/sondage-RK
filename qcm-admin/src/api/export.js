// Export CSV (lisible dans Excel) des réponses d'un QCM.
export async function onRequestGet({ env, qid, slug }) {
  const { results } = await env.DB
    .prepare("SELECT id, created_at, data FROM reponses WHERE questionnaire_id = ? ORDER BY id")
    .bind(qid).all();
  // Zone libre (table commentaires) : une colonne « Commentaire » en fin de ligne, s'il y en a.
  const comm = new Map();
  try {
    const c = await env.DB.prepare("SELECT reponse_id, texte FROM commentaires WHERE questionnaire_id = ?").bind(qid).all();
    c.results.forEach(x => comm.set(x.reponse_id, x.texte));
  } catch {}
  const rows = results.map(r => ({ date: new Date(r.created_at).toISOString(), data: JSON.parse(r.data), commentaire: comm.get(r.id) || "" }));
  const esc = v => '"' + String(v).replace(/"/g, '""') + '"';
  const questions = rows.length ? rows[0].data.map(d => d.question) : [];
  const avecComm = comm.size > 0;
  const lines = [["Date", ...questions, ...(avecComm ? ["Commentaire"] : [])].map(esc).join(",")];
  for (const r of rows) {
    const cells = questions.map((_, i) => {
      const d = r.data[i];
      return d ? d.choix.map(c => (c === "Autre" && d.autre ? "Autre : " + d.autre : c)).join(" | ") : "";
    });
    lines.push([r.date, ...cells, ...(avecComm ? [r.commentaire] : [])].map(esc).join(","));
  }
  return new Response("\uFEFF" + lines.join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="reponses-${slug}.csv"` },
  });
}
