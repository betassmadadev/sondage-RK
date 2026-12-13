// Choix des illustrations par le sens (Workers AI, modèle d'« empreintes de sens » bge-m3, multilingue).
// Chaque texte devient un vecteur ; deux textes proches par le sens ont des vecteurs proches.
// On associe à chaque profil l'illustration la plus proche de « nom + description », sans doublon.
// Les vecteurs des illustrations sont gardés en base (table illustration_vecteurs) : on ne les recalcule
// que pour les images nouvelles ou renommées.

export const MODELE_SENS = "@cf/baai/bge-m3";
const SEUIL = 0.30; // en dessous, l'illustration ne ressemble pas assez au profil : on n'en propose pas

const cosinus = (a, b) => {
  let p = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { p += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? p / Math.sqrt(na * nb) : 0;
};

async function vecteurs(env, textes) {
  const out = [];
  for (let i = 0; i < textes.length; i += 50) { // par paquets
    const r = await env.AI.run(MODELE_SENS, { text: textes.slice(i, i + 50) });
    out.push(...(r?.data || []));
  }
  if (out.length !== textes.length) throw new Error("reponse_inutilisable");
  return out;
}

// Vecteurs des illustrations de la bibliothèque, depuis le cache ou calculés.
async function vecteursIllustrations(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS illustration_vecteurs (id INTEGER PRIMARY KEY, nom TEXT NOT NULL, vecteur TEXT NOT NULL)").run();
  const [{ results: illus }, { results: cache }] = await Promise.all([
    env.DB.prepare("SELECT id, nom, source FROM illustrations ORDER BY id").all(),
    env.DB.prepare("SELECT id, nom, vecteur FROM illustration_vecteurs").all(),
  ]);
  const connus = new Map(cache.map(c => [c.id, c]));
  const manquants = illus.filter(x => connus.get(x.id)?.nom !== x.nom);
  if (manquants.length) {
    const v = await vecteurs(env, manquants.map(x => x.nom));
    await env.DB.batch(manquants.map((x, k) =>
      env.DB.prepare("INSERT OR REPLACE INTO illustration_vecteurs (id, nom, vecteur) VALUES (?, ?, ?)").bind(x.id, x.nom, JSON.stringify(v[k].map(n => Math.round(n * 1e5) / 1e5)))));
    manquants.forEach((x, k) => connus.set(x.id, { id: x.id, nom: x.nom, vecteur: v[k] }));
  }
  return illus.map(x => {
    const c = connus.get(x.id);
    return { id: x.id, nom: x.nom, v: typeof c.vecteur === "string" ? JSON.parse(c.vecteur) : c.vecteur };
  });
}

// profils : [{nom, texte}] → [id d'illustration | null, …] dans le même ordre, sans doublon.
export async function illustrationsParLeSens(env, profils) {
  const illus = await vecteursIllustrations(env);
  if (!illus.length || !profils.length) return profils.map(() => null);
  const vp = await vecteurs(env, profils.map(p => (p.nom + ". " + (p.texte || "")).slice(0, 500)));
  // Toutes les paires profil × illustration, de la plus proche à la moins proche ; on prend la meilleure libre.
  const paires = [];
  vp.forEach((v, i) => illus.forEach(x => paires.push([cosinus(v, x.v), i, x.id])));
  paires.sort((a, b) => b[0] - a[0]);
  const choix = profils.map(() => null), pris = new Set();
  for (const [s, i, id] of paires) {
    if (s < SEUIL) break;
    if (choix[i] !== null || pris.has(id)) continue;
    choix[i] = id; pris.add(id);
  }
  return choix;
}
