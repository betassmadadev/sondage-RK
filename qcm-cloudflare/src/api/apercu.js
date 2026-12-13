// Partage du lien d'un sondage : image d'aperçu et balises lues par WhatsApp, Facebook, etc.
// Ces robots ne lancent pas le JavaScript de la page : le titre et l'image sont donc ajoutés par le serveur.

// GET /q/<adresse>/apercu.jpg : l'image dessinée par l'administration, sinon l'image générique.
export async function imageApercu({ env, request, slug }) {
  let r = null;
  try {
    r = await env.DB.prepare("SELECT a.type, a.data FROM apercus a JOIN questionnaires q ON q.id = a.questionnaire_id WHERE q.slug = ?").bind(slug).first();
  } catch {}
  if (!r) return env.ASSETS.fetch(new Request(new URL("/apercu.jpg", request.url), request));
  const o = r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data);
  return new Response(o, { headers: { "content-type": r.type, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
}

// La page /q/<adresse>, avec dans <head> le titre du sondage et l'image d'aperçu.
export async function pageAvecApercu({ env, request, slug, page }) {
  let q = null;
  try {
    q = await env.DB.prepare(
      "SELECT q.titre, (SELECT COUNT(*) FROM questions WHERE questionnaire_id = q.id) AS n, (SELECT maj FROM apercus WHERE questionnaire_id = q.id) AS maj FROM questionnaires q WHERE q.slug = ? AND q.statut = 'actif'"
    ).bind(slug).first();
  } catch {
    try { q = await env.DB.prepare("SELECT titre, 0 AS n, NULL AS maj FROM questionnaires WHERE slug = ? AND statut = 'actif'").bind(slug).first(); } catch {}
  }
  if (!q) return page;
  const origine = new URL(request.url).origin, lien = origine + "/q/" + slug;
  const image = lien + "/apercu.jpg" + (q.maj ? "?v=" + q.maj : "");
  const desc = (q.n ? q.n + " questions rapides, 100 % anonyme" : "Quelques questions rapides, 100 % anonyme") + ". Donnez votre avis et découvrez votre profil à la fin.";
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const meta = [
    ["og:type", "website"], ["og:site_name", "Sondage-RK"], ["og:title", q.titre], ["og:description", desc], ["og:url", lien],
    ["og:image", image], ["og:image:type", "image/jpeg"], ["og:image:width", "1200"], ["og:image:height", "630"],
    ["og:image:alt", "Sondage « " + q.titre + " » sur Sondage-RK"], ["og:locale", "fr_FR"],
  ].map(([k, v]) => '<meta property="' + k + '" content="' + esc(v) + '">').join("\n")
    + '\n<meta name="twitter:card" content="summary_large_image">\n<link rel="canonical" href="' + esc(lien) + '">';
  return new HTMLRewriter()
    .on("title", { element(e) { e.setInnerContent(q.titre + " · Sondage-RK"); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute("content", desc); } })
    .on("head", { element(e) { e.append(meta, { html: true }); } })
    .transform(page);
}
