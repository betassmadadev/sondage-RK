// Export CSV (lisible dans Excel) des réponses d'un QCM.
export async function onRequestGet({ env, qid, slug }) {
  const { results } = await env.DB
    .prepare("SELECT created_at, data FROM reponses WHERE questionnaire_id = ? ORDER BY id")
    .bind(qid).all();
  const rows = results.map(r => ({ date: new Date(r.created_at).toISOString(), data: JSON.parse(r.data) }));
  const esc = v => '"' + String(v).replace(/"/g, '""') + '"';
  const questions = rows.length ? rows[0].data.map(d => d.question) : [];
  const lines = [["Date", ...questions].map(esc).join(",")];
  for (const r of rows) {
    const cells = questions.map((_, i) => {
      const d = r.data[i];
      return d ? d.choix.map(c => (c === "Autre" && d.autre ? "Autre : " + d.autre : c)).join(" | ") : "";
    });
    lines.push([r.date, ...cells].map(esc).join(","));
  }
  return new Response("\uFEFF" + lines.join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="reponses-${slug}.csv"` },
  });
}
