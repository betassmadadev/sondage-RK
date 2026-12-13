// Worker public : sert le questionnaire (public/) et reçoit les réponses (/api/submit).
import { onRequestPost as submit } from "./api/submit.js";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/submit") {
      if (request.method !== "POST") {
        return new Response("Méthode non autorisée", { status: 405, headers: { Allow: "POST" } });
      }
      const res = await submit({ request, env });
      const out = new Response(res.body, res);
      out.headers.set("Cache-Control", "no-store");
      return out;
    }
    return env.ASSETS.fetch(request); // fichiers du site, ou page 404
  },
};
