// Mode test. Chargé dans la page du site public, AVANT son propre script.
// Il dépend seulement de : l'appel à /api/q/<adresse> et /api/submit, les éléments #quiz et #start,
// la variable i et les fonctions show() et render() de la page publique.
(() => {
  const SLUG = location.pathname.split("/")[2];
  const P = new URLSearchParams(location.search);
  let statut = "";

  // 1. Rien n'est envoyé : les questions viennent de l'administration, l'envoi est simulé.
  const vraiFetch = window.fetch.bind(window);
  window.fetch = async (url, opt) => {
    if (url === "/api/submit") return new Response('{"ok":true}');
    if (url === "/api/q/" + SLUG){
      const r = await vraiFetch("/api/qcm/" + SLUG, opt);
      if (r.status === 401) location.replace("/");
      if (r.ok) statut = (await r.clone().json()).statut;
      return r;
    }
    return vraiFetch(url, opt);
  };

  // 2. Rien n'est mémorisé sur l'appareil (sinon « Vous avez déjà répondu »).
  for (const nom of ["getItem", "setItem"]){
    const vrai = Storage.prototype[nom];
    Storage.prototype[nom] = function(k, ...v){ return String(k).startsWith("qcm_") ? null : vrai.call(this, k, ...v); };
  }

  // 3. Le menu.
  document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);
    const position = () => $("quiz").hidden ? -1 : i;
    window.positionTest = position;
    const adresse = q => location.pathname + "?" + new URLSearchParams(q);

    // Reprise à la question demandée, une fois les questions chargées.
    const n = P.has("q") ? Number(P.get("q")) : -1;
    if (n >= 0){
      const reprendre = () => { if ($("start").disabled) return false; i = n; show("quiz"); render(); return true; };
      const obs = new MutationObserver(() => { if (reprendre()) obs.disconnect(); });
      obs.observe($("start"), {attributes: true});
    }
    if (P.has("cadre")) return; // vue téléphone : page seule

    document.head.insertAdjacentHTML("beforeend", `<style>
#tm{position:fixed;top:10px;right:10px;z-index:10}
#share{right:60px}
#tm button{font:600 .95rem system-ui,sans-serif;color:var(--ink,#12332e);background:var(--card,#fff);border:1px solid var(--line,#cfdcd8);border-radius:10px;min-height:44px;padding:8px 14px;cursor:pointer}
#tm #tm-dots{width:44px;padding:0;font-size:1.4rem}
#tm-items{position:absolute;top:50px;right:0;width:260px;padding:6px;display:grid;gap:4px;background:var(--card,#fff);color:var(--ink,#12332e);border:1px solid var(--line,#cfdcd8);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
#tm-items[hidden]{display:none}
#tm #tm-items button{text-align:left;border-color:transparent}
#tm #tm-items button:hover{background:var(--sel,#e3f1ee)}
#tm-items p{margin:0;padding:8px 14px;font:.85rem system-ui,sans-serif;opacity:.75}
#tm-frame{display:block;width:390px;max-width:100%;height:min(800px,calc(100vh - 32px));margin:16px auto;border:10px solid #05070d;border-radius:36px}
@media (max-width:600px){#share{right:46px}#tm{top:2px;right:2px}#tm #tm-dots{width:36px;min-height:36px;background:transparent;border-color:transparent}#tm #tm-view{display:none}}
</style>`);
    document.body.insertAdjacentHTML("beforeend", `<div id="tm">
  <button id="tm-dots" aria-label="Options du mode test" aria-expanded="false">⋮</button>
  <div id="tm-items" hidden>
    <p>Mode test : rien n'est enregistré.</p>
    <button id="tm-view">Voir comme sur téléphone</button>
    <button id="tm-again">Recommencer</button>
    <button id="tm-edit">Modifier</button>
    <button id="tm-home">Retour au tableau de bord</button>
  </div>
</div>`);

    let frame = null;
    const courante = () => frame?.contentWindow.positionTest?.() ?? position();
    const ouvrir = oui => {
      $("tm-items").hidden = !oui; $("tm-dots").setAttribute("aria-expanded", oui);
      $("tm-edit").hidden = statut !== "brouillon";
      $("tm-edit").textContent = courante() < 0 ? "Modifier le QCM" : "Modifier cette question";
    };
    $("tm-dots").addEventListener("click", () => ouvrir($("tm-items").hidden));
    document.addEventListener("click", e => { if (!$("tm").contains(e.target)) ouvrir(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") ouvrir(false); });
    $("tm-view").addEventListener("click", () => {
      if (frame){ location.href = adresse({q: courante()}); return; }
      frame = document.createElement("iframe"); frame.id = "tm-frame"; frame.title = "Vue téléphone";
      frame.src = adresse({q: position(), cadre: 1});
      document.querySelector("main").hidden = true; document.body.append(frame);
      $("tm-view").textContent = "Voir comme sur ordinateur"; ouvrir(false);
    });
    $("tm-again").addEventListener("click", () => {
      if (frame) frame.src = adresse({cadre: 1}); else location.href = location.pathname;
      ouvrir(false);
    });
    $("tm-edit").addEventListener("click", () => location.href = "/?" + new URLSearchParams({modifier: SLUG, q: courante()}));
    $("tm-home").addEventListener("click", () => location.href = "/");
  });
})();
