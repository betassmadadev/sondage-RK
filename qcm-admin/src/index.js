// Worker admin : connexion Google, équipe (super admins et administrateurs), QCM, résultats.
// QCM_OWNER_EMAIL n'est lu qu'une fois : à la première connexion de cette adresse, tant qu'il n'existe aucun super admin.
import { onRequestGet as stats } from "./api/stats.js";
import { onRequestGet as exporter } from "./api/export.js";
import { onRequestPost as iaBilan, onRequestGet as iaRoue } from "./api/ia.js";
import { illustrations } from "./api/illustrations.js";
import { lirePeriode, debutPeriode, serie } from "./api/periode.js";
import { tablesReglages, nettoyerReglages, lireReglages } from "./api/reglages.js";

const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const hmacKey = env => crypto.subtle.importKey("raw", enc.encode(env.QCM_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

async function sign(env, obj) {
  const p = b64u(enc.encode(JSON.stringify(obj)));
  return p + "." + b64u(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(p)));
}
async function verify(env, v) {
  const [p, s] = (v || "").split(".");
  if (!p || !s) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await hmacKey(env), unb64u(s), enc.encode(p)))) return null;
    const o = JSON.parse(new TextDecoder().decode(unb64u(p)));
    return o.exp > Date.now() ? o : null;
  } catch { return null; }
}
const cookie = (req, n) => ((req.headers.get("Cookie") || "").split(/;\s*/).find(c => c.startsWith(n + "=")) || "").slice(n.length + 1);
const setCookie = (n, v, age) => `${n}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const json = (o, status = 200, cookies = []) => {
  const h = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  cookies.forEach(c => h.append("Set-Cookie", c));
  return new Response(JSON.stringify(o), { status, headers: h });
};
const redirect = (loc, cookies = []) => {
  const h = new Headers({ Location: loc });
  cookies.forEach(c => h.append("Set-Cookie", c));
  return new Response(null, { status: 302, headers: h });
};
const sessionCookie = async (env, email, role) =>
  setCookie("s", await sign(env, { email, role, exp: Date.now() + 12 * 3600e3 }), 43200);

// Secret du Secrets Store : se lit avec get(), qui échoue si le secret n'existe pas.
const lireSecret = async binding => { try { return (await binding.get()) || ""; } catch { return ""; } };

export default {
  async fetch(request, env) {
    if (!env.QCM_SESSION_SECRET) return new Response("Configuration incomplète : secret QCM_SESSION_SECRET manquant.", { status: 500 });
    const url = new URL(request.url), p = url.pathname, m = request.method;
    if (m !== "GET" && m !== "HEAD") {
      const o = request.headers.get("Origin");
      if (o && o !== url.origin) return new Response("Interdit", { status: 403 });
    }
    try {
      if (p === "/auth/logout" && m === "POST") return json({ ok: true }, 200, [setCookie("s", "", 0)]);

      if (p === "/auth/google") {
        const clientId = await lireSecret(env.GOOGLE_CLIENT_ID);
        if (!clientId) return redirect("/?erreur=google_non_configure");
        const state = b64u(crypto.getRandomValues(new Uint8Array(16)));
        const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        u.search = new URLSearchParams({ client_id: clientId, redirect_uri: url.origin + "/auth/callback", response_type: "code", scope: "openid email", state, prompt: "select_account" });
        return redirect(u.toString(), [setCookie("st", state, 600)]);
      }
      if (p === "/auth/callback") {
        const code = url.searchParams.get("code"), st = cookie(request, "st");
        if (!code || !st || st !== url.searchParams.get("state")) return redirect("/?erreur=connexion");
        const [clientId, clientSecret] = await Promise.all([lireSecret(env.GOOGLE_CLIENT_ID), lireSecret(env.GOOGLE_CLIENT_SECRET)]);
        if (!clientId || !clientSecret) return redirect("/?erreur=google_non_configure");
        const r = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: url.origin + "/auth/callback", grant_type: "authorization_code" }),
        });
        if (!r.ok) return redirect("/?erreur=connexion");
        const c = JSON.parse(new TextDecoder().decode(unb64u((await r.json()).id_token.split(".")[1])));
        if (c.aud !== clientId || !c.email_verified || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss) || c.exp * 1000 < Date.now()) return redirect("/?erreur=connexion");
        const email = String(c.email).toLowerCase();
        let row = await env.DB.prepare("SELECT role FROM admins WHERE email = ?").bind(email).first();
        if (!row && env.QCM_OWNER_EMAIL && email === String(env.QCM_OWNER_EMAIL).trim().toLowerCase()) {
          // Amorçage unique : ne fait rien si un super admin existe déjà.
          await env.DB.prepare("INSERT OR IGNORE INTO admins (email, added_at, role) SELECT ?, ?, 'owner' WHERE NOT EXISTS (SELECT 1 FROM admins WHERE role = 'owner')").bind(email, Date.now()).run();
          row = await env.DB.prepare("SELECT role FROM admins WHERE email = ?").bind(email).first();
        }
        if (!row) return redirect("/?erreur=non_autorise", [setCookie("st", "", 0)]);
        return redirect("/", [await sessionCookie(env, email, row.role), setCookie("st", "", 0)]);
      }

      if (p.startsWith("/api/")) {
        const s = await verify(env, cookie(request, "s"));
        if (!s) return json({ error: "non_connecte" }, 401);
        // Le rôle vient toujours de la base : un compte retiré ou rétrogradé est pris en compte tout de suite.
        const row = await env.DB.prepare("SELECT role FROM admins WHERE email = ?").bind(s.email).first();
        if (!row) return json({ error: "non_connecte" }, 401);
        return await api(request, env, url, { ...s, role: row.role });
      }
      // Mode test : la page du site public elle-même, plus le menu ⋮ (public/test-menu.js).
      if (/^\/q\/[a-z0-9-]{3,50}$/.test(p) && m === "GET") return await pageTest(env, p);
      // Fichiers du bilan (graphique, partage, illustrations 3D, illustrations de la bibliothèque) : ceux du site public, pour la page de test et l'éditeur.
      if ((/^\/bilan\/[A-Za-z0-9.\-\/]+$/.test(p) || /^\/illustration\/\d{1,9}$/.test(p) || /^\/q\/[a-z0-9-]{3,50}\/apercu\.jpg$/.test(p) || p === "/apercu.jpg") && !p.includes("..") && (m === "GET" || m === "HEAD")) {
        return await env.SITE_PUBLIC.fetch("https://site-public" + p, { method: m });
      }
      return env.ASSETS.fetch(request);
    } catch (e) {
      return json({ error: "serveur" }, 500);
    }
  },
};

async function pageTest(env, chemin) {
  // La requête ne transmet ni cookie ni session au site public.
  const r = await env.SITE_PUBLIC.fetch("https://site-public" + chemin);
  if (!r.ok) return new Response("Page publique indisponible.", { status: 502 });
  const html = (await r.text()).replace(/<head[^>]*>/i, '$&<script src="/test-menu.js"></script>');
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

async function api(request, env, url, s) {
  const p = url.pathname, m = request.method, owner = s.role === "owner";
  if (p === "/api/me") return json({ email: s.email, role: s.role, publicUrl: String(env.PUBLIC_URL || "").replace(/\/+$/, "") });

  if (p === "/api/team") {
    if (!owner) return json({ error: "interdit" }, 403);
    if (m === "GET") return json((await env.DB.prepare("SELECT email, role, added_at FROM admins ORDER BY role DESC, added_at").all()).results);
    const b = await request.json().catch(() => ({}));
    const email = String(b.email || "").trim().toLowerCase();
    if (!/^[^@\s]{1,64}@[^@\s]{1,255}$/.test(email)) return json({ error: "email_invalide" }, 400);
    const target = await env.DB.prepare("SELECT role FROM admins WHERE email = ?").bind(email).first();

    if (m === "POST" && b.role === "owner") { // nommer un super admin : réservé aux super admins
      await env.DB.prepare("INSERT INTO admins (email, added_at, role) VALUES (?, ?, 'owner') ON CONFLICT(email) DO UPDATE SET role = 'owner'").bind(email, Date.now()).run();
      return json({ ok: true });
    }
    if (m === "POST" && b.role === "admin" && target && target.role === "owner") { // se retirer le titre soi-même
      if (email !== s.email) return json({ error: "super_admin_protege" }, 403);
      const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM admins WHERE role = 'owner'").first();
      if (n < 2) return json({ error: "dernier_super_admin" }, 409);
      await env.DB.prepare("UPDATE admins SET role = 'admin' WHERE email = ?").bind(email).run();
      return json({ ok: true });
    }
    if (m === "POST" && !target) { await env.DB.prepare("INSERT INTO admins (email, added_at, role) VALUES (?, ?, 'admin')").bind(email, Date.now()).run(); return json({ ok: true }); }
    if (m === "POST") return json({ ok: true });
    if (m === "DELETE") {
      if (target && target.role === "owner") return json({ error: "super_admin_protege" }, 403);
      await env.DB.prepare("DELETE FROM admins WHERE email = ?").bind(email).run();
      return json({ ok: true });
    }
  }

  // Assistant IA (Workers AI) : propositions de profils et de liens, avec roue de modèles.
  if (p === "/api/ia/bilan" && m === "POST") return iaBilan({ request, env });
  if (p === "/api/ia/roue" && m === "GET") return iaRoue({ env });

  // Bibliothèque d'illustrations des profils (table illustrations).
  const mi = p.match(/^\/api\/illustrations(?:\/(\d{1,9}|importer))?$/);
  if (mi) return illustrations({ request, env, id: !mi[1] ? null : mi[1] === "importer" ? "importer" : Number(mi[1]), s });

  if (p === "/api/qcm" && m === "GET") {
    // Clôture automatique : un QCM actif dont la date de clôture est passée devient « clos ».
    try {
      await tablesReglages(env);
      await env.DB.prepare("UPDATE questionnaires SET statut = 'clos' WHERE statut = 'actif' AND id IN (SELECT questionnaire_id FROM qcm_reglages WHERE json_extract(data, '$.cloture') <= ?)").bind(Date.now()).run();
    } catch {}
    // Pour le tableau de bord : réponses des 7 derniers jours, dernière réponse, date de clôture,
    // et une courbe des 30 derniers jours (une valeur par jour, du plus ancien au plus récent).
    const JOUR = 86400000, debut = Math.floor(Date.now() / JOUR) * JOUR - 29 * JOUR;
    const base = `SELECT q.id, q.slug, q.titre, q.statut, q.created_at,
        (SELECT COUNT(*) FROM questions WHERE questionnaire_id = q.id) AS nb_questions,
        (SELECT COUNT(*) FROM reponses WHERE questionnaire_id = q.id) AS nb_reponses,
        (SELECT MAX(created_at) FROM reponses WHERE questionnaire_id = q.id) AS derniere,
        (SELECT COUNT(*) FROM reponses WHERE questionnaire_id = q.id AND created_at >= ?) AS semaine`;
    let lignes;
    try {
      lignes = (await env.DB.prepare(base + `, (SELECT json_extract(data, '$.cloture') FROM qcm_reglages WHERE questionnaire_id = q.id) AS cloture
        FROM questionnaires q ORDER BY q.id DESC`).bind(debut + 23 * JOUR).all()).results;
    } catch {
      lignes = (await env.DB.prepare(base + ", NULL AS cloture FROM questionnaires q ORDER BY q.id DESC").bind(debut + 23 * JOUR).all()).results;
    }
    const { results: jours } = await env.DB.prepare(
      "SELECT questionnaire_id AS id, CAST((created_at - ?) / 86400000 AS INTEGER) AS j, COUNT(*) AS n FROM reponses WHERE created_at >= ? GROUP BY 1, 2"
    ).bind(debut, debut).all();
    let refaits = new Map();
    try { refaits = new Map((await env.DB.prepare("SELECT questionnaire_id AS id, SUM(fois) AS n FROM refaits GROUP BY 1").all()).results.map(r => [r.id, r.n])); } catch {}
    const courbes = new Map();
    for (const r of jours) { if (r.j < 0 || r.j > 29) continue; if (!courbes.has(r.id)) courbes.set(r.id, Array(30).fill(0)); courbes.get(r.id)[r.j] += r.n; }
    return json(lignes.map(({ id, ...q }) => ({ ...q, refaits: refaits.get(id) || 0, courbe: courbes.get(id) || Array(30).fill(0), debutCourbe: debut })));
  }
  if (p === "/api/qcm" && m === "POST") return createQcm(request, env, s);

  // Activité de tous les QCM sur une période (graphique du tableau de bord).
  if (p === "/api/activite" && m === "GET") {
    const periode = lirePeriode(request.url), debut = debutPeriode(periode) ?? 0;
    const [{ results }, premiere] = await Promise.all([
      env.DB.prepare("SELECT created_at FROM reponses WHERE created_at >= ? LIMIT 200000").bind(debut).all(),
      env.DB.prepare("SELECT MIN(created_at) AS t FROM reponses").first(),
    ]);
    return json({ periode, total: results.length, ...serie(results.map(r => r.created_at), periode, premiere?.t) });
  }

  const mm = p.match(/^\/api\/qcm\/([a-z0-9-]{3,50})(?:\/(stats|export|statut|apercu|dupliquer))?$/);
  if (mm) {
    const q = await env.DB.prepare("SELECT id FROM questionnaires WHERE slug = ?").bind(mm[1]).first();
    if (!q) return json({ error: "introuvable" }, 404);
    if (mm[2] === "stats" && m === "GET") return stats({ env, qid: q.id, periode: lirePeriode(request.url) });
    if (mm[2] === "export" && m === "GET") return exporter({ env, qid: q.id, slug: mm[1] });
    if (mm[2] === "dupliquer" && m === "POST") return dupliquerQcm(env, q.id, mm[1], s);
    // Image d'aperçu du lien partagé, dessinée par l'éditeur : JPEG ou PNG, 1 Mo au plus.
    if (mm[2] === "apercu" && m === "PUT") {
      const b = (await request.json().catch(() => null)) || {};
      const type = b.type === "image/png" ? "image/png" : "image/jpeg";
      let o; try { o = Uint8Array.from(atob(String(b.data || "")), c => c.charCodeAt(0)); } catch { return json({ error: "donnees_invalides" }, 400); }
      const bon = type === "image/png" ? o[0] === 0x89 && o[1] === 0x50 : o[0] === 0xff && o[1] === 0xd8;
      if (!o.length || !bon) return json({ error: "type_refuse" }, 400);
      if (o.length > 1000000) return json({ error: "trop_lourd" }, 413);
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS apercus (questionnaire_id INTEGER PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, maj INTEGER NOT NULL)").run();
      await env.DB.prepare("INSERT OR REPLACE INTO apercus (questionnaire_id, type, data, maj) VALUES (?, ?, ?, ?)").bind(q.id, type, o, Date.now()).run();
      return json({ ok: true });
    }
    if (mm[2] === "statut" && m === "POST") {
      const b = await request.json().catch(() => ({}));
      if (!["actif", "clos"].includes(b.statut)) return json({ error: "statut_invalide" }, 400);
      await env.DB.prepare("UPDATE questionnaires SET statut = ? WHERE id = ?").bind(b.statut, q.id).run();
      if (b.statut === "actif") { // réactivé après sa date de clôture : la date passée est effacée
        try { await env.DB.prepare("UPDATE qcm_reglages SET data = json_set(data, '$.cloture', NULL) WHERE questionnaire_id = ? AND json_extract(data, '$.cloture') <= ?").bind(q.id, Date.now()).run(); } catch {}
      }
      return json({ ok: true });
    }
    // Lecture des questions (simulation et éditeur) : aucune écriture.
    if (!mm[2] && m === "GET") return lireQcm(env, q.id);
    if (!mm[2] && m === "PUT") return modifierQcm(request, env, q.id, mm[1]);
    if (!mm[2] && m === "DELETE") {
      const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM reponses WHERE questionnaire_id = ?").bind(q.id).first();
      if (n > 0) return json({ error: "a_des_reponses" }, 409);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM questions WHERE questionnaire_id = ?").bind(q.id),
        env.DB.prepare("DELETE FROM questionnaires WHERE id = ?").bind(q.id),
      ]);
      try { await env.DB.prepare("DELETE FROM bilans WHERE questionnaire_id = ?").bind(q.id).run(); } catch {}
      try { await env.DB.prepare("DELETE FROM qcm_reglages WHERE questionnaire_id = ?").bind(q.id).run(); } catch {}
      try { await env.DB.prepare("DELETE FROM commentaires WHERE questionnaire_id = ?").bind(q.id).run(); } catch {}
      try { await env.DB.prepare("DELETE FROM apercus WHERE questionnaire_id = ?").bind(q.id).run(); } catch {}
      try { await env.DB.prepare("DELETE FROM refaits WHERE questionnaire_id = ?").bind(q.id).run(); } catch {}
      return json({ ok: true });
    }
  }
  return json({ error: "introuvable" }, 404);
}

// Valide et nettoie les questions reçues (création et modification).
function nettoyer(qs) {
  if (!Array.isArray(qs) || qs.length < 1 || qs.length > 50) return { erreur: json({ error: "donnees_invalides" }, 400) };
  const clean = [];
  for (const q of qs) {
    const texte = String(q.texte || "").trim().slice(0, 300);
    const options = [...new Set((Array.isArray(q.options) ? q.options : []).map(o => String(o).trim().slice(0, 100)).filter(Boolean))].slice(0, 10);
    if (!texte || options.length + (q.autre ? 1 : 0) < 2) return { erreur: json({ error: "question_invalide", texte }, 400) };
    clean.push({ texte, multiple: q.multiple ? 1 : 0, autre: q.autre ? 1 : 0, options });
  }
  return { clean };
}

async function lireQcm(env, id) {
  const q = await env.DB.prepare("SELECT slug, titre, statut FROM questionnaires WHERE id = ?").bind(id).first();
  const { results } = await env.DB
    .prepare("SELECT texte, multiple, autre, options FROM questions WHERE questionnaire_id = ? ORDER BY position")
    .bind(id).all();
  let bilan = null;
  try {
    const b = await env.DB.prepare("SELECT data FROM bilans WHERE questionnaire_id = ?").bind(id).first();
    if (b) bilan = JSON.parse(b.data);
  } catch {}
  const reglages = await lireReglages(env, id);
  return json({ ...q, bilan, reglages, questions: results.map(r => ({ texte: r.texte, multiple: !!r.multiple, autre: !!r.autre, options: JSON.parse(r.options) })) });
}

// Réglage du bilan : au plus 8 profils ; points[question][choix] = numéro du profil, ou -1.
function nettoyerBilan(b, questions) {
  const profils = (Array.isArray(b.profils) ? b.profils : []).slice(0, 8).map(p => ({
    nom: String(p.nom || "").trim().slice(0, 40), emoji: String(p.emoji || "").trim().slice(0, 8), texte: String(p.texte || "").trim().slice(0, 300),
    // Numéro d'une image de la bibliothèque (table illustrations), sinon l'emoji sert d'image.
    illustration: Number.isInteger(p.illustration) && p.illustration > 0 ? p.illustration : null,
  }));
  const points = questions.map((q, i) => q.options.map((_, k) => {
    const n = b.points?.[i]?.[k];
    return Number.isInteger(n) && n >= 0 && n < profils.length ? n : -1;
  }));
  return { actif: b.actif !== false, profils, points };
}

// Seul un brouillon sans réponse peut être modifié. L'adresse (slug) ne change pas.
async function modifierQcm(request, env, id, slugActuel) {
  const b = (await request.json().catch(() => null)) || {};
  const titre = String(b.titre || "").trim().slice(0, 120);
  if (!titre) return json({ error: "donnees_invalides" }, 400);
  // Nouvelle adresse courte (facultatif) : possible tant que le QCM est un brouillon sans réponse.
  const slug = b.slug === undefined ? slugActuel : String(b.slug || "").trim();
  if (!/^[a-z0-9-]{3,50}$/.test(slug)) return json({ error: "adresse_invalide" }, 400);
  const { clean, erreur } = nettoyer(b.questions);
  if (erreur) return erreur;
  const libre = "EXISTS (SELECT 1 FROM questionnaires WHERE id = ? AND statut = 'brouillon') AND NOT EXISTS (SELECT 1 FROM reponses WHERE questionnaire_id = ?)";
  if (!(await env.DB.prepare("SELECT 1 WHERE " + libre).bind(id, id).first())) return json({ error: "non_modifiable" }, 409);
  if (slug !== slugActuel && await env.DB.prepare("SELECT 1 FROM questionnaires WHERE slug = ?").bind(slug).first()) return json({ error: "adresse_prise" }, 409);
  const extra = [];
  if (b.reglages) {
    await tablesReglages(env);
    extra.push(env.DB.prepare("INSERT OR REPLACE INTO qcm_reglages (questionnaire_id, data) SELECT ?, ? WHERE " + libre)
      .bind(id, JSON.stringify(nettoyerReglages(b.reglages, clean)), id, id));
  }
  if (b.bilan) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS bilans (questionnaire_id INTEGER PRIMARY KEY, data TEXT NOT NULL)").run();
    extra.push(env.DB.prepare("INSERT OR REPLACE INTO bilans (questionnaire_id, data) SELECT ?, ? WHERE " + libre)
      .bind(id, JSON.stringify(nettoyerBilan(b.bilan, clean)), id, id));
  }
  await env.DB.batch([
    ...extra,
    env.DB.prepare("UPDATE questionnaires SET titre = ?, slug = ? WHERE id = ? AND " + libre).bind(titre, slug, id, id, id),
    env.DB.prepare("DELETE FROM questions WHERE questionnaire_id = ? AND " + libre).bind(id, id, id),
    ...clean.map((q, i) => env.DB.prepare(
      "INSERT INTO questions (questionnaire_id, position, texte, multiple, autre, options) SELECT ?, ?, ?, ?, ?, ? WHERE " + libre
    ).bind(id, i, q.texte, q.multiple, q.autre, JSON.stringify(q.options), id, id)),
  ]);
  return json({ ok: true, slug });
}

// Copie d'un QCM en brouillon : questions, bilan (profils, liens, illustrations) et réglages ; pas les réponses.
async function dupliquerQcm(env, id, slug, s) {
  const q = await env.DB.prepare("SELECT titre FROM questionnaires WHERE id = ?").bind(id).first();
  const { results: qs } = await env.DB.prepare("SELECT position, texte, multiple, autre, options FROM questions WHERE questionnaire_id = ? ORDER BY position").bind(id).all();
  // Nouvelle adresse libre : <adresse>-copie, puis -copie-2, -copie-3…
  const racine = slug.slice(0, 40);
  let nouveau = racine + "-copie";
  for (let k = 2; await env.DB.prepare("SELECT 1 FROM questionnaires WHERE slug = ?").bind(nouveau).first(); k++) nouveau = racine + "-copie-" + k;
  const titre = ("Copie de " + q.titre).slice(0, 120);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO questionnaires (slug, titre, statut, created_by, created_at) VALUES (?, ?, 'brouillon', ?, ?)").bind(nouveau, titre, s.email, Date.now()),
    ...qs.map(r => env.DB.prepare("INSERT INTO questions (questionnaire_id, position, texte, multiple, autre, options) VALUES ((SELECT id FROM questionnaires WHERE slug = ?), ?, ?, ?, ?, ?)")
      .bind(nouveau, r.position, r.texte, r.multiple, r.autre, r.options)),
  ]);
  const nid = (await env.DB.prepare("SELECT id FROM questionnaires WHERE slug = ?").bind(nouveau).first()).id;
  try { await env.DB.prepare("INSERT INTO bilans (questionnaire_id, data) SELECT ?, data FROM bilans WHERE questionnaire_id = ?").bind(nid, id).run(); } catch {}
  try { await env.DB.prepare("INSERT INTO qcm_reglages (questionnaire_id, data) SELECT ?, json_set(data, '$.cloture', NULL) FROM qcm_reglages WHERE questionnaire_id = ?").bind(nid, id).run(); } catch {}
  return json({ ok: true, slug: nouveau, titre });
}

async function createQcm(request, env, s) {
  const b = (await request.json().catch(() => null)) || {};
  const titre = String(b.titre || "").trim().slice(0, 120), slug = String(b.slug || "").trim();
  if (!titre || !/^[a-z0-9-]{3,50}$/.test(slug)) return json({ error: "donnees_invalides" }, 400);
  const { clean, erreur } = nettoyer(b.questions);
  if (erreur) return erreur;
  if (await env.DB.prepare("SELECT 1 FROM questionnaires WHERE slug = ?").bind(slug).first()) return json({ error: "adresse_prise" }, 409);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO questionnaires (slug, titre, statut, created_by, created_at) VALUES (?, ?, 'brouillon', ?, ?)").bind(slug, titre, s.email, Date.now()),
    ...clean.map((q, i) => env.DB.prepare(
      "INSERT INTO questions (questionnaire_id, position, texte, multiple, autre, options) VALUES ((SELECT id FROM questionnaires WHERE slug = ?), ?, ?, ?, ?, ?)"
    ).bind(slug, i, q.texte, q.multiple, q.autre, JSON.stringify(q.options))),
  ]);
  return json({ ok: true, slug });
}
