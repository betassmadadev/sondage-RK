// Image d'un profil, prise dans la bibliothèque d'illustrations (table illustrations, migration 0004).
// GET /illustration/<id> : l'image elle-même. Un SVG est servi avec une politique qui bloque tout code.
export async function onRequestGet({ env, id }) {
  let r = null;
  try { r = await env.DB.prepare("SELECT type, data FROM illustrations WHERE id = ?").bind(id).first(); } catch {}
  if (!r) return new Response("Illustration introuvable", { status: 404, headers: { "cache-control": "no-store" } });
  const octets = r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data);
  return new Response(octets, {
    headers: {
      "content-type": r.type,
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
}
