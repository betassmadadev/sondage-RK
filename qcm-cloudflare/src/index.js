// Worker public : questionnaires dynamiques (/q/<adresse>) et réception des réponses.
import { onRequestPost as submit } from "./api/submit.js";
import { onRequestGet as questionnaire } from "./api/questionnaire.js";
import { onRequestGet as illustration } from "./api/illustration.js";
import { imageApercu, pageAvecApercu } from "./api/apercu.js";

const noStore = res => { const o = new Response(res.body, res); o.headers.set("Cache-Control", "no-store"); return o; };

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/submit") {
      if (request.method !== "POST") return new Response("Méthode non autorisée", { status: 405, headers: { Allow: "POST" } });
      return noStore(await submit({ request, env }));
    }
    const m = pathname.match(/^\/api\/q\/([a-z0-9-]{3,50})$/);
    if (m && request.method === "GET") return noStore(await questionnaire({ env, slug: m[1] }));

    const mi = pathname.match(/^\/illustration\/(\d{1,9})$/);
    if (mi && (request.method === "GET" || request.method === "HEAD")) return illustration({ env, id: Number(mi[1]) });

    const ma = pathname.match(/^\/q\/([a-z0-9-]{3,50})\/apercu\.jpg$/);
    if (ma && (request.method === "GET" || request.method === "HEAD")) return imageApercu({ env, request, slug: ma[1] });

    const mq = pathname.match(/^\/q\/([a-z0-9-]{3,50})\/?$/);
    if (mq) {
      const page = await env.ASSETS.fetch(new Request(new URL("/", request.url), request)); // même page pour tous les QCM
      return pageAvecApercu({ env, request, slug: mq[1], page }); // + titre et image d'aperçu pour le partage du lien
    }
    return env.ASSETS.fetch(request);
  },
};
