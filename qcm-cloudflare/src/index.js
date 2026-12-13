// Worker public : questionnaires dynamiques (/q/<adresse>) et réception des réponses.
import { onRequestPost as submit } from "./api/submit.js";
import { onRequestGet as questionnaire } from "./api/questionnaire.js";
import { onRequestGet as illustration } from "./api/illustration.js";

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

    if (/^\/q\/[a-z0-9-]{3,50}\/?$/.test(pathname)) {
      return env.ASSETS.fetch(new Request(new URL("/", request.url), request)); // même page pour tous les QCM
    }
    return env.ASSETS.fetch(request);
  },
};
