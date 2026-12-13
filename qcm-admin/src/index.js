// Worker admin : sert l'interface (public/) et les routes protégées /api/stats et /api/export.
import { onRequestGet as stats } from "./api/stats.js";
import { onRequestGet as exporter } from "./api/export.js";

const routes = { "/api/stats": stats, "/api/export": exporter };

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const handler = routes[pathname];

    if (!handler) return env.ASSETS.fetch(request); // l'interface admin, ou page 404
    if (request.method !== "GET") {
      return new Response("Méthode non autorisée", { status: 405, headers: { Allow: "GET" } });
    }
    const res = await handler({ request, env });
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "no-store");
    return out;
  },
};
