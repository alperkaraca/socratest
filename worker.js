import { onRequestGet, onRequestPost, onSemanticRequestPost } from "./functions/api/socratest.js";
import { handleMemoryApiRequest } from "./src/server/memory-api.js";

import { FOLLOW_UP_LEARNING_ENDPOINT } from "./src/strategy/follow-up-learning-events.js";
import { handleFollowUpLearningUpload } from "./src/server/follow-up-learning-api.js";
import { SADE_BRAIN_ENDPOINT } from "./src/strategy/sade-brain-model.js";
import { handleSadeBrainRequest } from "./src/server/sade-brain-api.js";
import { ARENA_DUEL_LEARNING_ENDPOINT } from "./src/strategy/arena-duel-learning-events.js";
import { handleArenaDuelLearningRequest } from "./src/server/arena-duel-learning-api.js";
import { REFLECTIVE_REVIEW_ENDPOINT } from "./src/strategy/reflective-feedback-review.js";
import { handleReflectiveFeedbackReviewRequest } from "./src/server/reflective-feedback-review-api.js";
import { CORRECTIVE_DIALOGUE_ENDPOINT } from "./src/strategy/corrective-dialogue.js";
import { handleCorrectiveDialogueRequest } from "./src/server/corrective-dialogue-api.js";
import { CORRECTIVE_LEARNING_ENDPOINT } from "./src/strategy/corrective-learning.js";
import { handleCorrectiveLearningRequest } from "./src/server/corrective-learning-api.js";
import { USER_CONTRIBUTION_ENDPOINT } from "./src/strategy/user-contribution-intelligence.js";
import { handleUserContributionRequest } from "./src/server/user-contribution-api.js";

function serveLocalOnly(request, pathname, assets) {
  if (request.method === "GET") {
    // Status handlers receive no deployment bindings or credentials.
    if (pathname === "/api/socratest") return onRequestGet({ request, env: {} });
    if (pathname === "/api/memory/status") return handleMemoryApiRequest({ request, env: {} });
  }
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return Response.json({ ok: false, fallback: true, error: "preview_api_disabled" }, {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const isPublicAsset =
    /^\/(?:assets|styles|src)\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)+$/.test(pathname) &&
    !/^\/src\/server\//i.test(pathname);
  if (pathname === "/" || pathname === "/index.html" || isPublicAsset) {
    return assets?.fetch(request) ?? new Response("Assets Unavailable", { status: 503 });
  }
  return new Response("Not Found", { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // A copied mode alone cannot enable API handlers on a different origin.
    const fullApi = env?.SADE_RUNTIME_MODE === "full" &&
      (url.protocol === "https:" || url.protocol === "http:") &&
      env.SADE_API_ORIGIN === url.origin;
    if (!fullApi) return serveLocalOnly(request, url.pathname, env?.ASSETS);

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
    if (url.pathname === FOLLOW_UP_LEARNING_ENDPOINT) {
      return handleFollowUpLearningUpload(request, env);
    }
    if (url.pathname === SADE_BRAIN_ENDPOINT) {
      return handleSadeBrainRequest(request, env);
    }
    if (url.pathname === ARENA_DUEL_LEARNING_ENDPOINT) {
      return handleArenaDuelLearningRequest(request, env);
    }
    if (url.pathname === REFLECTIVE_REVIEW_ENDPOINT) {
      return handleReflectiveFeedbackReviewRequest(request, env);
    }
    if (url.pathname === CORRECTIVE_DIALOGUE_ENDPOINT) {
      return handleCorrectiveDialogueRequest(request, env);
    }
    if (url.pathname === CORRECTIVE_LEARNING_ENDPOINT) {
      return handleCorrectiveLearningRequest(request, env);
    }
    if (url.pathname === USER_CONTRIBUTION_ENDPOINT) {
      return handleUserContributionRequest(request, env);
    }
    if (url.pathname === "/api/memory" || url.pathname.startsWith("/api/memory/")) {
      return handleMemoryApiRequest({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  }
};
