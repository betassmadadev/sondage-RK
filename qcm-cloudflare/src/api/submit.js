// POST /api/submit : enregistre une réponse, une seule par appareil.
const MAX_PAR_HEURE_ET_IP = 10;

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

const txt = (v, n) => String(v ?? "").slice(0, n);

export async function onRequestPost({ request, env }) {
  const raw = await request.text();
  if (raw.length > 20000) return json({ error: "trop_gros" }, 413);

  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "invalide" }, 400); }

  const deviceId = body && body.deviceId;
  if (typeof deviceId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) {
    return json({ error: "appareil_invalide" }, 400);
  }
  const rep = body.reponses;
  if (!Array.isArray(rep) || rep.length < 1 || rep.length > 30) {
    return json({ error: "reponses_invalides" }, 400);
  }
  const data = rep.map(r => ({
    question: txt(r && r.question, 200),
    choix: (Array.isArray(r && r.choix) ? r.choix : []).slice(0, 10).map(c => txt(c, 100)),
    autre: txt(r && r.autre, 120),
  }));

  // L'adresse IP n'est jamais gardée en clair, seulement une empreinte salée.
  const ip = request.headers.get("CF-Connecting-IP") || "inconnue";
  const ipHash = await sha256((env.IP_SALT || "qcm") + ip);

  // Garde-fou large (les réseaux mobiles partagent souvent la même IP) : pas une règle "1 IP = 1 réponse".
  const depuis = Date.now() - 3600 * 1000;
  const { n } = await env.DB
    .prepare("SELECT COUNT(*) AS n FROM reponses WHERE ip_hash = ? AND created_at > ?")
    .bind(ipHash, depuis).first();
  if (n >= MAX_PAR_HEURE_ET_IP) return json({ error: "trop_de_demandes" }, 429);

  try {
    await env.DB
      .prepare("INSERT INTO reponses (device_id, ip_hash, created_at, data) VALUES (?, ?, ?, ?)")
      .bind(deviceId, ipHash, Date.now(), JSON.stringify(data)).run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) return json({ deja: true }, 409);
    return json({ error: "serveur" }, 500);
  }
  return json({ ok: true });
}
