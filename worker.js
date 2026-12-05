import { onRequestGet, onRequestPost, onSemanticRequestPost } from "./functions/api/socratest.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/socratest") {
      const context = { request, env, ctx };
      if (request.method === "GET") return onRequestGet(context);
      if (request.method === "POST") return onRequestPost(context);
      return new Response("Method Not Allowed", { status: 405 });
    }
    if (url.pathname === "/api/semantic") {
      const context = { request, env, ctx };
      if (request.method === "POST") return onSemanticRequestPost(context);
      return new Response("Method Not Allowed", { status: 405 });
    }
    return env.ASSETS.fetch(request);
  }
};
