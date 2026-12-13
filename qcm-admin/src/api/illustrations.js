// Bibliothèque d'illustrations des profils, gardée dans la base D1 (table illustrations, migration 0004).
// GET    /api/illustrations          : liste (sans les images)
// POST   /api/illustrations          : {nom, source, type, data: base64} → ajoute une image
// PUT    /api/illustrations/<id>     : {nom, source} → renomme
// DELETE /api/illustrations/<id>     : retire l'image (les profils qui l'utilisaient reprennent leur emoji)
// POST   /api/illustrations/importer : ajoute les Open Doodles fournis par le site public (/bilan/doodles), sauf ceux déjà présents
// Les images elles-mêmes sont servies par le site public : /illustration/<id>.

const TYPES = ["image/svg+xml", "image/png", "image/webp", "image/jpeg"];
const MAX_OCTETS = 1500000; // limite d'une ligne D1 : 2 Mo
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const txt = (v, n) => String(v ?? "").trim().slice(0, n);

let tableOk = false;
export async function tableIllustrations(env) {
  if (tableOk) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS illustrations (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', type TEXT NOT NULL, taille INTEGER NOT NULL, data BLOB NOT NULL, ajoute_par TEXT, ajoute_le INTEGER NOT NULL)").run();
  tableOk = true;
}

// Un SVG peut contenir du code : on refuse tout ce qui n'est pas du dessin pur.
function svgSur(texte) {
  if (!/<svg[\s>]/i.test(texte)) return false;
  return !/<script|<foreignObject|<iframe|<embed|<object|<handler|<!ENTITY|\son[a-z]+\s*=|javascript:|data:text\/html|(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/)/i.test(texte);
}
// Vérifie que les premiers octets correspondent bien au type annoncé.
function signatureOk(type, o) {
  if (type === "image/png") return o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47;
  if (type === "image/jpeg") return o[0] === 0xff && o[1] === 0xd8;
  if (type === "image/webp") return o[0] === 0x52 && o[1] === 0x49 && o[2] === 0x46 && o[3] === 0x46 && o[8] === 0x57 && o[9] === 0x45;
  return true;
}

export async function illustrations({ request, env, id, s }) {
  await tableIllustrations(env);
  const m = request.method;

  if (id === null && m === "GET") {
    const { results } = await env.DB.prepare("SELECT id, nom, source, type, taille, ajoute_le FROM illustrations ORDER BY id DESC").all();
    return json(results);
  }

  if (id === null && m === "POST") {
    const b = (await request.json().catch(() => null)) || {};
    const nom = txt(b.nom, 60), source = txt(b.source, 40), type = String(b.type || "");
    if (!nom) return json({ error: "nom_manquant" }, 400);
    if (!TYPES.includes(type)) return json({ error: "type_refuse" }, 400);
    let octets;
    try { octets = Uint8Array.from(atob(String(b.data || "")), c => c.charCodeAt(0)); } catch { return json({ error: "donnees_invalides" }, 400); }
    if (!octets.length) return json({ error: "donnees_invalides" }, 400);
    if (octets.length > MAX_OCTETS) return json({ error: "trop_lourd", max: MAX_OCTETS }, 413);
    if (type === "image/svg+xml" && !svgSur(new TextDecoder().decode(octets))) return json({ error: "svg_refuse" }, 400);
    if (!signatureOk(type, octets)) return json({ error: "type_refuse" }, 400);
    const r = await env.DB.prepare("INSERT INTO illustrations (nom, source, type, taille, data, ajoute_par, ajoute_le) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(nom, source, type, octets.length, octets, s.email, Date.now()).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }

  if (id === "importer" && m === "POST") return importerDoodles(env, s);

  if (id !== null && m === "PUT") {
    const b = (await request.json().catch(() => null)) || {};
    const nom = txt(b.nom, 60);
    if (!nom) return json({ error: "nom_manquant" }, 400);
    await env.DB.prepare("UPDATE illustrations SET nom = ?, source = ? WHERE id = ?").bind(nom, txt(b.source, 40), id).run();
    return json({ ok: true });
  }

  if (id !== null && m === "DELETE") {
    await env.DB.prepare("DELETE FROM illustrations WHERE id = ?").bind(id).run();
    try { await env.DB.prepare("DELETE FROM illustration_vecteurs WHERE id = ?").bind(id).run(); } catch {}
    return json({ ok: true });
  }
  return json({ error: "introuvable" }, 404);
}

// Collection Open Doodles (CC0), livrée avec le site public : chargée dans la bibliothèque sans rien télécharger soi-même.
async function importerDoodles(env, s) {
  if (!env.SITE_PUBLIC) return json({ error: "site_public_absent" }, 503);
  const r = await env.SITE_PUBLIC.fetch("https://site-public/bilan/doodles/liste.json");
  if (!r.ok) return json({ error: "collection_absente" }, 502);
  const liste = await r.json();
  const { results } = await env.DB.prepare("SELECT nom FROM illustrations WHERE source = 'Open Doodles'").all();
  const deja = new Set(results.map(x => x.nom));
  let ajoutees = 0;
  for (const d of liste) {
    if (deja.has(d.nom) || !/^[A-Za-z]+\.svg$/.test(d.fichier)) continue;
    const f = await env.SITE_PUBLIC.fetch("https://site-public/bilan/doodles/" + d.fichier);
    if (!f.ok) continue;
    const octets = new Uint8Array(await f.arrayBuffer());
    if (octets.length > MAX_OCTETS || !svgSur(new TextDecoder().decode(octets))) continue;
    await env.DB.prepare("INSERT INTO illustrations (nom, source, type, taille, data, ajoute_par, ajoute_le) VALUES (?, 'Open Doodles', 'image/svg+xml', ?, ?, ?, ?)")
      .bind(txt(d.nom, 60), octets.length, octets, s.email, Date.now()).run();
    ajoutees++;
  }
  return json({ ok: true, ajoutees });
}
