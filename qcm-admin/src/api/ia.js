// Assistant IA du bilan (Workers AI) : propose les profils et relie chaque choix à un profil.
// POST /api/ia/bilan : {mode: "tout" | "liens" | "illustrations", titre, questions: [{texte, options[]}], profils?: [{nom, texte}], illustrations?: [{id, nom}]}
// Méthode :
//  1. Réponse au format imposé (mode JSON de Workers AI, avec un schéma) quand le modèle le permet ; vérifiée de toute façon.
//  2. Correction automatique : un profil relié à trop peu de choix fait l'objet d'un second passage « liens ».
//  3. Illustrations choisies par le sens (empreintes bge-m3, voir sens.js), sans grand modèle : rapide, stable, presque gratuit.
//     Le choix par le grand modèle (liste des noms) ne sert plus qu'en secours.
// GET  /api/ia/roue  : état de la roue de modèles.
//
// ROUE DE MODÈLES : la liste est parcourue du modèle le plus performant au moins performant.
// Un modèle qui échoue (quota, modèle payant, saturé, absent, trop lent, réponse inutilisable) est mis
// en pause (table ia_roue) et le suivant prend le relais. Le meilleur revient seul à la fin de la pause.
// Le quota gratuit (10 000 neurons/jour) est commun à tous les modèles du compte : il se remet à zéro à 00:00 UTC.
// La liste se règle sans toucher au code : variable IA_MODELES dans wrangler.toml (séparée par des virgules).

const MODELES_PAR_DEFAUT = [
  "@cf/nvidia/nemotron-3-120b-a12b",
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/zai-org/glm-4.7-flash",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
];
import { illustrationsParLeSens, MODELE_SENS } from "./sens.js";
const DELAI_MODELE_MS = 40000;
const MIN = 60000;

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const txt = (v, n) => String(v ?? "").trim().slice(0, n);
const minuitUTC = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.getTime(); };

const listeModeles = env => {
  const l = String(env.IA_MODELES || "").split(",").map(s => s.trim()).filter(Boolean);
  return l.length ? l : MODELES_PAR_DEFAUT;
};

// ---------- Pause des modèles (D1) ----------
let tableOk = false;
async function table(env) {
  if (tableOk) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS ia_roue (modele TEXT PRIMARY KEY, pause_jusqua INTEGER NOT NULL, raison TEXT NOT NULL, mis_a_jour INTEGER NOT NULL)").run();
  tableOk = true;
}
async function pauses(env) {
  try {
    await table(env);
    const { results } = await env.DB.prepare("SELECT modele, pause_jusqua, raison FROM ia_roue WHERE pause_jusqua > ?").bind(Date.now()).all();
    return new Map(results.map(r => [r.modele, r]));
  } catch { return new Map(); }
}
async function mettreEnPause(env, modele, raison, jusqua) {
  try {
    await table(env);
    await env.DB.prepare("INSERT OR REPLACE INTO ia_roue (modele, pause_jusqua, raison, mis_a_jour) VALUES (?, ?, ?, ?)")
      .bind(modele, jusqua, raison, Date.now()).run();
  } catch {}
}

// Classe l'erreur de Workers AI : combien de temps mettre le modèle en pause.
function classer(e) {
  const m = String((e && e.message) || e).toLowerCase();
  if (/3036|4006|neurons|free allocation/.test(m)) return { raison: "quota", jusqua: minuitUTC() };
  if (/5035|workers paid|paid plan|upgrade/.test(m)) return { raison: "payant", jusqua: Date.now() + 24 * 60 * MIN };
  if (/5007|no such model|unknown model|not found|deprecated|retired/.test(m)) return { raison: "absent", jusqua: Date.now() + 24 * 60 * MIN };
  if (/3040|capacity|429|rate limit|too many/.test(m)) return { raison: "sature", jusqua: Date.now() + 5 * MIN };
  if (/delai_depasse/.test(m)) return { raison: "lent", jusqua: Date.now() + 3 * MIN };
  return { raison: "erreur", jusqua: Date.now() + 2 * MIN };
}

// ---------- Lecture de la réponse du modèle ----------
function texteDe(s) {
  if (!s) return "";
  if (typeof s === "string") return s;
  const r = s.response ?? s.result?.response;
  if (r && typeof r === "object") return JSON.stringify(r);
  if (typeof r === "string" && r) return r;
  const c = s.choices?.[0]?.message?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map(x => x?.text || "").join("");
  return "";
}
function extraireJson(t) {
  t = String(t).replace(/<think>[\s\S]*?<\/think>/g, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

// Vérifie et nettoie la proposition : une mauvaise sortie ne passe jamais. Renvoie null si inutilisable.
function valider(sortie, mode, qs, profilsDonnes, illus = []) {
  const j = extraireJson(texteDe(sortie));
  if (!j) return null;
  if (mode === "illustrations") {
    const vues = new Set();
    const choix = profilsDonnes.map((_, k) => {
      const n = Number(j.illustrations?.[k]);
      if (!illus.some(x => x.id === n) || vues.has(n)) return null;
      vues.add(n); return n;
    });
    return choix.some(n => n !== null) ? { illustrations: choix } : null;
  }
  let profils = profilsDonnes;
  if (mode === "tout") {
    profils = (Array.isArray(j.profils) ? j.profils : []).slice(0, 8).map(p => ({
      emoji: txt(p?.emoji, 8), nom: txt(p?.nom, 40), texte: txt(p?.texte, 300),
      illustration: (() => { const n = Number(p?.illustration); return illus.some(x => x.id === n) ? n : null; })(),
    }));
    // Une même illustration ne sert qu'à un profil : on garde la première.
    const vues = new Set();
    profils.forEach(p => { if (p.illustration !== null) { if (vues.has(p.illustration)) p.illustration = null; else vues.add(p.illustration); } });
    if (profils.length < 2 || profils.some(p => !p.nom)) return null;
  }
  const points = qs.map((q, i) => q.options.map((_, k) => {
    let n = j.points?.[i]?.[k];
    if (typeof n === "string" && /^-?\d+$/.test(n.trim())) n = Number(n);
    return Number.isInteger(n) && n >= 0 && n < profils.length ? n : -1;
  }));
  // Au moins deux profils réellement utilisés, sinon le bilan serait toujours le même.
  if (new Set(points.flat().filter(n => n >= 0)).size < Math.min(2, profils.length)) return null;
  return { profils: mode === "tout" ? profils : undefined, points };
}

// ---------- Consignes données au modèle ----------
function consignes(mode, titre, qs, profils, illus = [], faibles = []) {
  const liste = qs.map((q, i) => !q.texte || !q.options.length ? "" :
    "Q" + (i + 1) + ". " + q.texte + "\n" + q.options.map((o, k) => "  " + k + " : " + o).join("\n")).filter(Boolean).join("\n");
  if (mode === "illustrations") return [
    "Tu choisis l'illustration de chaque profil du bilan d'un questionnaire. Titre : " + (titre || "(sans titre)"), "",
    "Profils (numéro : nom — description) :", ...profils.map((p, n) => n + " : " + p.nom + (p.texte ? " — " + p.texte : "")), "",
    "Bibliothèque d'images (numéro : description) :", ...illus.map(x => "  " + x.id + " : " + x.nom), "",
    "Pour chaque profil, dans l'ordre, donne le numéro de l'image qui le représente le mieux. Une image différente par profil ; null si aucune ne convient.",
    'Réponds UNIQUEMENT par un objet JSON : {"illustrations":[12,5,null]} (une valeur par profil, aucun texte autour).',
  ].join("\n");
  const regles = [
    "Tu aides à créer le bilan de fin d'un questionnaire (QCM) pour des habitants de Madagascar. Écris en français simple, positif et valorisant.",
    "Après avoir répondu, la personne découvre son « profil » : on additionne les points, chaque choix de réponse est relié à UN profil (ou à aucun).",
    "Titre du questionnaire : " + (titre || "(sans titre)"),
    "", "Questions (Q = numéro de la question, chaque choix a un numéro commençant à 0) :", liste, "",
  ];
  if (mode === "tout") {
    regles.push(
      "Méthode : repère d'abord les grandes attitudes que révèlent les réponses (par exemple prudence, goût de la nouveauté, budget, sociabilité, attachement local), puis fais-en des profils.",
      "Tâche : 1) invente entre 3 et 8 profils distincts, adaptés à ces questions, que la personne sera contente d'avoir.",
      "   Prends autant de profils que les questions le justifient : peu de questions = peu de profils ; ne crée jamais deux profils presque pareils ;",
      "2) relie chaque choix à l'un de ces profils (numéro 0, 1, 2...) ou à -1 s'il ne dit rien de précis sur la personne (« Autre », « Je ne sais pas », choix neutres).",
      "Dans une même question, répartis si possible les choix entre des profils différents : sinon, cette question ne départage personne.",
      "Chaque profil doit pouvoir être obtenu : relie-le à au moins 2 choix, dans au moins 2 questions différentes.",
      "Chaque profil : « emoji » (UN seul emoji courant qui le représente bien : un personnage métier comme 🧑‍🌾 ou 🧑‍💻, un animal ou un objet ; sans couleur de peau),",
      "« nom » (« Le … » ou « La … », évocateur et valorisant, jamais négatif, 40 caractères max), « texte » (2 phrases concrètes à la deuxième personne, « Vous... », 300 caractères max).",
      'Exemple de forme : {"profils":[{"emoji":"🧭","nom":"L\'Explorateur curieux","texte":"Vous aimez découvrir…"}],"points":[[0,1,-1],[1,0]]}',
      'Réponds UNIQUEMENT par un objet JSON : {"profils":[{"emoji":"..","nom":"..","texte":".."}],"points":[[..],[..]]}',
    );
  } else {
    regles.push(
      "Profils existants (numéro : nom — description) :",
      ...profils.map((p, n) => n + " : " + p.nom + (p.texte ? " — " + p.texte : "")), "",
      "Tâche : relie chaque choix à l'un de ces profils (son numéro) ou à -1 s'il ne dit rien de précis sur la personne (« Autre », « Je ne sais pas », choix neutres).",
      "Dans une même question, répartis si possible les choix entre des profils différents.",
      "Chaque profil doit pouvoir être obtenu : relie-le à au moins 2 choix, dans au moins 2 questions différentes.",
      ...(faibles.length ? ["Attention : les profils " + faibles.join(", ") + " étaient trop peu reliés lors d'un premier essai : relie-les à davantage de choix."] : []),
      'Réponds UNIQUEMENT par un objet JSON : {"points":[[..],[..]]}',
    );
  }
  regles.push(
    "« points » contient une liste par question, dans l'ordre (une liste vide [] pour une question absente ci-dessus) ;",
    "dans chaque liste, un entier par choix, dans l'ordre des choix. Aucun texte avant ou après le JSON.",
  );
  return regles.join("\n");
}

const delai = ms => new Promise((_, rej) => setTimeout(() => rej(new Error("delai_depasse")), ms));

// Schémas imposés (mode JSON de Workers AI). Le modèle peut encore s'en écarter : valider() vérifie toujours.
const POINTS = { type: "array", items: { type: "array", items: { type: "integer" } } };
const SCHEMAS = {
  tout: { type: "object", required: ["profils", "points"], properties: {
    profils: { type: "array", minItems: 2, maxItems: 8, items: { type: "object", required: ["emoji", "nom", "texte"],
      properties: { emoji: { type: "string" }, nom: { type: "string" }, texte: { type: "string" } } } },
    points: POINTS } },
  liens: { type: "object", required: ["points"], properties: { points: POINTS } },
  illustrations: { type: "object", required: ["illustrations"], properties: { illustrations: { type: "array", items: { type: ["integer", "null"] } } } },
};
// Appel d'un modèle : d'abord avec le schéma imposé ; si le modèle ne connaît pas ce réglage, de nouveau sans.
async function appeler(env, modele, messages, mode) {
  const base = { messages, max_tokens: 4000, temperature: 0.3 };
  try {
    return await Promise.race([env.AI.run(modele, { ...base, response_format: { type: "json_schema", json_schema: SCHEMAS[mode] } }), delai(DELAI_MODELE_MS)]);
  } catch (e) {
    const m = String((e && e.message) || e).toLowerCase();
    const formatRefuse = /response_format|json_schema|schema|not support|unsupported|invalid input|5006/.test(m) && !/delai_depasse|3036|4006|neurons|5035|paid|3040|429|capacity|5007|no such model/.test(m);
    if (!formatRefuse) throw e;
    return await Promise.race([env.AI.run(modele, base), delai(DELAI_MODELE_MS)]);
  }
}
// Profils trop peu reliés : moins de 2 choix, ou présents dans une seule question (quand il y en a plusieurs).
function profilsFaibles(points, nb, nbQuestions) {
  const choix = Array(nb).fill(0), questions = Array(nb).fill(null).map(() => new Set());
  points.forEach((l, i) => l.forEach(n => { if (n >= 0 && n < nb) { choix[n]++; questions[n].add(i); } }));
  return choix.map((c, k) => (c < 2 || (nbQuestions >= 2 && questions[k].size < 2)) ? k : -1).filter(k => k >= 0);
}

export async function onRequestPost({ request, env }) {
  if (!env.AI) return json({ error: "ia_non_configuree" }, 503);
  const b = (await request.json().catch(() => null)) || {};
  const mode = b.mode === "liens" || b.mode === "illustrations" ? b.mode : "tout";
  const qs = (Array.isArray(b.questions) ? b.questions : []).slice(0, 50).map(q => ({
    texte: txt(q?.texte, 300),
    options: (Array.isArray(q?.options) ? q.options : []).slice(0, 10).map(o => txt(o, 100)).filter(Boolean),
  }));
  if (mode !== "illustrations" && !qs.some(q => q.texte && q.options.length >= 2)) return json({ error: "donnees_invalides" }, 400);
  const illus = mode !== "liens" ? (Array.isArray(b.illustrations) ? b.illustrations : []).slice(0, 80)
    .map(x => ({ id: Number(x?.id), nom: txt(x?.nom, 60) })).filter(x => Number.isInteger(x.id) && x.id > 0 && x.nom) : [];
  let profils = [];
  if (mode === "illustrations" && !illus.length) return json({ error: "bibliotheque_vide" }, 400);
  if (mode !== "tout") {
    profils = (Array.isArray(b.profils) ? b.profils : []).slice(0, 8).map(p => ({ nom: txt(p?.nom, 40), texte: txt(p?.texte, 300) }));
    if (profils.length < 2 || profils.some(p => !p.nom)) return json({ error: "profils_invalides" }, 400);
  }

  // Illustrations : par le sens d'abord (sans grand modèle). En cas d'échec, le grand modèle prend le relais.
  if (mode === "illustrations") {
    try {
      const choix = await illustrationsParLeSens(env, profils);
      if (choix.some(n => n !== null)) return json({ ok: true, modele: MODELE_SENS, methode: "sens", essais: [], illustrations: choix });
    } catch {}
  }

  const messages = [
    { role: "system", content: "Tu réponds uniquement par du JSON valide, sans explication." },
    { role: "user", content: consignes(mode, txt(b.titre, 120), qs, profils, mode === "illustrations" ? illus : []) },
  ];
  const liste = listeModeles(env), enPause = await pauses(env), essais = [];
  const nbQuestions = qs.filter(q => q.texte && q.options.length).length;

  for (const modele of liste) {
    const p = enPause.get(modele);
    if (p) { essais.push({ modele, etat: "pause", raison: p.raison }); continue; }
    try {
      const sortie = await appeler(env, modele, messages, mode);
      const ok = valider(sortie, mode, qs, profils, illus);
      if (!ok) { essais.push({ modele, etat: "reponse_inutilisable" }); continue; } // on passe au suivant, sans pause
      let corrige = false;
      if (mode !== "illustrations") {
        // Correction : un profil trop peu relié → second passage « liens » avec le même modèle, gardé s'il fait mieux.
        const lesProfils = mode === "tout" ? ok.profils : profils;
        const faibles = profilsFaibles(ok.points, lesProfils.length, nbQuestions);
        if (faibles.length) {
          try {
            const m2 = [messages[0], { role: "user", content: consignes("liens", txt(b.titre, 120), qs, lesProfils, [], faibles.map(k => lesProfils[k].nom)) }];
            const ok2 = valider(await appeler(env, modele, m2, "liens"), "liens", qs, lesProfils, []);
            if (ok2 && profilsFaibles(ok2.points, lesProfils.length, nbQuestions).length < faibles.length) { ok.points = ok2.points; corrige = true; }
          } catch {}
        }
        // Illustrations des nouveaux profils, choisies par le sens dans la bibliothèque.
        if (mode === "tout") {
          try { const choix = await illustrationsParLeSens(env, ok.profils); ok.profils.forEach((p, k) => { p.illustration = choix[k]; }); } catch {}
        }
      }
      return json({ ok: true, modele, essais, corrige, ...ok });
    } catch (e) {
      const c = classer(e);
      await mettreEnPause(env, modele, c.raison, c.jusqua);
      essais.push({ modele, etat: c.raison });
    }
  }
  // Toute la roue est indisponible : on indique quand le premier modèle revient.
  const maintenant = await pauses(env);
  const reprises = liste.map(m => maintenant.get(m)?.pause_jusqua).filter(Boolean);
  return json({ error: "ia_indisponible", essais, reprise: reprises.length ? Math.min(...reprises) : null }, 503);
}

export async function onRequestGet({ env }) {
  const enPause = await pauses(env);
  return json({
    ia: !!env.AI,
    modeles: listeModeles(env).map(modele => {
      const p = enPause.get(modele);
      return p ? { modele, etat: "pause", raison: p.raison, jusqua: p.pause_jusqua } : { modele, etat: "disponible" };
    }),
  });
}
