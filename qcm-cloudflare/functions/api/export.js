// GET /api/export : télécharge les réponses (CSV pour Excel, ou ?format=json).
// Protégé par le secret ADMIN_TOKEN : en-tête "Authorization: Bearer <token>" ou ?token=<token>.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const bearer = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const token = bearer || url.searchParams.get("token") || "";
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
    return new Response("Non autorisé", { status: 401 });
  }

  const { results } = await env.DB
    .prepare("SELECT created_at, data FROM reponses ORDER BY id")
    .all();
  const rows = results.map(r => ({ date: new Date(r.created_at).toISOString(), data: JSON.parse(r.data) }));

  if (url.searchParams.get("format") === "json") {
    return new Response(JSON.stringify(rows), { headers: { "content-type": "application/json" } });
  }

  const esc = v => '"' + String(v).replace(/"/g, '""') + '"';
  const questions = rows.length ? rows[0].data.map(d => d.question) : [];
  const lines = [["Date", ...questions].map(esc).join(",")];
  for (const r of rows) {
    const cells = questions.map((_, i) => {
      const d = r.data[i];
      if (!d) return "";
      const choix = d.choix.map(c => (c === "Autre" && d.autre ? "Autre : " + d.autre : c));
      return choix.join(" | ");
    });
    lines.push([r.date, ...cells].map(esc).join(","));
  }
  return new Response("\uFEFF" + lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="reponses-qcm.csv"',
    },
  });
}
