// POST /api/submit : enregistre une réponse à un QCM actif, une seule par appareil et par QCM.
// Le texte de la zone libre (« commentaire »), s'il est activé, va dans la table commentaires : ce n'est pas une question.
// Un appareil qui a déjà répondu reçoit 409 « deja » : sa nouvelle participation est seulement comptée (table refaits).
import { lireReglages, estClos } from "./reglages.js";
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
  if (raw.length > 80000) return json({ error: "trop_gros" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "invalide" }, 400); }

  const { slug, deviceId } = body || {};
  if (typeof slug !== "string" || !/^[a-z0-9-]{3,50}$/.test(slug)) return json({ error: "qcm_invalide" }, 400);
  if (typeof deviceId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) return json({ error: "appareil_invalide" }, 400);

  const q = await env.DB.prepare("SELECT id FROM questionnaires WHERE slug = ? AND statut = 'actif'").bind(slug).first();
  if (!q) return json({ error: "qcm_ferme" }, 404);
  const reglages = await lireReglages(env, q.id);
  if (estClos(reglages)) return json({ error: "qcm_ferme" }, 404);
  const { results: qs } = await env.DB
    .prepare("SELECT texte, multiple, autre, options FROM questions WHERE questionnaire_id = ? ORDER BY position")
    .bind(q.id).all();

  const rep = body.reponses;
  if (!Array.isArray(rep) || rep.length !== qs.length) return json({ error: "reponses_invalides" }, 400);

  // Chaque réponse est vérifiée contre les questions et options enregistrées en base.
  const data = [];
  for (let i = 0; i < qs.length; i++) {
    const options = JSON.parse(qs[i].options);
    const r = rep[i] || {};
    const rq = reglages.questions[i] || {};
    const choix = Array.isArray(r.choix) ? [...new Set(r.choix.map(c => txt(c, 100)))] : [];
    const max = qs[i].multiple ? (Number.isInteger(rq.max) ? rq.max : Infinity) : 1;
    const ok = (choix.length >= 1 || rq.facultative === true) && choix.length <= max &&
      choix.every(c => options.includes(c) || (qs[i].autre && c === "Autre"));
    if (!ok) return json({ error: "reponse_invalide", question: i + 1 }, 400);
    data.push({ question: qs[i].texte, choix, autre: choix.includes("Autre") ? txt(r.autre, 120) : "" });
  }

  const ip = request.headers.get("CF-Connecting-IP") || "inconnue";
  const ipHash = await sha256((env.QCM_IP_SALT || "qcm") + ip);
  const { n } = await env.DB
    .prepare("SELECT COUNT(*) AS n FROM reponses WHERE ip_hash = ? AND created_at > ?")
    .bind(ipHash, Date.now() - 3600 * 1000).first();
  if (n >= MAX_PAR_HEURE_ET_IP) return json({ error: "trop_de_demandes" }, 429);

  let reponseId;
  try {
    const r = await env.DB
      .prepare("INSERT INTO reponses (questionnaire_id, device_id, ip_hash, created_at, data) VALUES (?, ?, ?, ?, ?)")
      .bind(q.id, deviceId, ipHash, Date.now(), JSON.stringify(data)).run();
    reponseId = r.meta.last_row_id;
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) {
      // Appareil qui a déjà répondu : la nouvelle réponse n'est pas gardée, on compte seulement qu'il a refait le sondage.
      try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS refaits (questionnaire_id INTEGER NOT NULL, device_id TEXT NOT NULL, fois INTEGER NOT NULL DEFAULT 0, dernier INTEGER NOT NULL, PRIMARY KEY (questionnaire_id, device_id))").run();
        await env.DB.prepare("INSERT INTO refaits (questionnaire_id, device_id, fois, dernier) VALUES (?, ?, 1, ?) ON CONFLICT (questionnaire_id, device_id) DO UPDATE SET fois = fois + 1, dernier = excluded.dernier")
          .bind(q.id, deviceId, Date.now()).run();
      } catch {}
      return json({ deja: true }, 409);
    }
    return json({ error: "serveur" }, 500);
  }
  const commentaire = reglages.zoneLibre.actif ? String(body.commentaire ?? "").trim().slice(0, 1000) : "";
  if (commentaire) {
    try {
      await env.DB.prepare("INSERT INTO commentaires (questionnaire_id, reponse_id, texte, created_at) VALUES (?, ?, ?, ?)")
        .bind(q.id, reponseId, commentaire, Date.now()).run();
    } catch {} // la réponse est enregistrée même si le commentaire ne l'est pas
  }
  return json({ ok: true });
}
