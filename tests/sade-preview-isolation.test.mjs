import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import worker from "../worker.js";

const config = JSON.parse(fs.readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const production = "https://socratest.alperkaraca.workers.dev";
const preview = "https://branch-socratest.alperkaraca.workers.dev";

function protectedEnvironment(vars) {
  const access = [];
  function denied(name) {
    access.push(name);
    throw new Error(`Unexpected access to ${name}`);
  }
  const env = {
    ...vars,
    ASSETS: {
      fetch(request) {
        access.push(new URL(request.url).pathname);
        return new Response(request.method === "HEAD" ? null : "preview asset");
      }
    }
  };
  for (const name of ["SOCRATEST_DB", "SOCRATEST_RL", "GEMINI_API_KEY", "TURNSTILE_SECRET_KEY",
    "AUTH_PROVIDER_ENABLED", "AUTH_JWKS_URL", "PRODUCTION_SERVICE"]) {
    Object.defineProperty(env, name, { get() { return denied(name); } });
  }
  const ctx = { waitUntil() { denied("waitUntil"); } };
  return { access, env, ctx, denied };
}

test("static assets are default-deny with an explicit allowlist", () => {
  const rules = fs.readFileSync(new URL("../.assetsignore", import.meta.url), "utf8")
    .split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#"));
  const allowed = ["!/index.html", "!/assets/", "!/assets/**", "!/styles/", "!/styles/**", "!/src/", "!/src/**"];
  assert.equal(rules[0], "*");
  assert.deepEqual(rules.filter(rule => rule.startsWith("!")), allowed);
  // Later rules win, so server sources must be excluded after the re-includes.
  assert.ok(rules.indexOf("src/server/") > rules.indexOf("!/src/**"));
});

test("Wrangler keeps storage bindings and API authorization out of Preview config", () => {
  assert.equal(config.vars.SADE_RUNTIME_MODE, "full");
  assert.equal(config.vars.SADE_API_ORIGIN, production);
  assert.equal(config.env.staging.vars.SADE_RUNTIME_MODE, "full");
  assert.notEqual(config.env.staging.vars.SADE_API_ORIGIN, production);
  assert.deepEqual(config.previews, { vars: {
    SADE_RUNTIME_MODE: "preview",
    CLOUD_MEMORY_ENABLED: "false",
    AUTH_PROVIDER_ENABLED: "false",
    PRIVACY_SELF_SERVICE_ENABLED: "false"
  } });
});

test("restricted health and static files use no cloud credentials or data bindings", async t => {
  const { access, env, ctx, denied } = protectedEnvironment(config.previews.vars);
  t.mock.method(globalThis, "fetch", () => denied("outbound fetch"));
  const health = await worker.fetch(new Request(preview + "/api/socratest"), env, ctx);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("cache-control"), "no-store");
  const info = await health.json();
  assert.equal(info.configured, false);
  assert.equal(info.turnstileEnabled, false);
  assert.equal(info.rateLimit.store, "memory");

  const memory = await worker.fetch(new Request(preview + "/api/memory/status"), env, ctx);
  assert.equal(memory.status, 200);
  const { readiness } = await memory.json();
  assert.equal(readiness.hasD1Binding, false);
  assert.equal(readiness.hasAuthConfig, false);
  assert.equal(readiness.ready, false);

  for (const asset of ["/", "/index.html", "/assets/favicon.png", "/styles/socratest.css", "/src/sade/index.js"]) {
    const result = await worker.fetch(new Request(preview + asset), env, ctx);
    assert.equal(await result.text(), "preview asset", asset);
  }
  const head = await worker.fetch(new Request(preview + "/", { method: "HEAD" }), env, ctx);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.deepEqual(access, ["/", "/index.html", "/assets/favicon.png", "/styles/socratest.css", "/src/sade/index.js", "/"]);
});

test("missing, malformed or mismatched environment configuration stays fail-closed", async t => {
  const cases = [
    ["GEMINI or D1 bindings alone", production, {}],
    ["origin alone", production, { SADE_API_ORIGIN: production }],
    ["malformed mode", production, { SADE_RUNTIME_MODE: "FULL", SADE_API_ORIGIN: production }],
    ["incorrect value type", production, { SADE_RUNTIME_MODE: true, SADE_API_ORIGIN: production }],
    ["missing origin", production, { SADE_RUNTIME_MODE: "full" }],
    ["invalid configured origin", production, { SADE_RUNTIME_MODE: "full", SADE_API_ORIGIN: production + "/" }],
    ["explicit Preview on a production host", production, { SADE_RUNTIME_MODE: "preview", SADE_API_ORIGIN: production }],
    ["copied production vars on the Preview host", preview, config.vars],
    ["copied staging vars on the Preview host", preview, config.env.staging.vars]
  ];
  for (const [name, origin, vars] of cases) {
    await t.test(name, async subtest => {
      const { access, env, ctx, denied } = protectedEnvironment(vars);
      subtest.mock.method(globalThis, "fetch", () => denied("outbound fetch"));
      const result = await worker.fetch(new Request(origin + "/api/socratest", {
        method: "POST",
        headers: { Origin: production, "X-Forwarded-Host": new URL(production).host }
      }), env, ctx);
      assert.equal(result.status, 503);
      assert.deepEqual(await result.json(), { ok: false, fallback: true, error: "preview_api_disabled" });
      assert.deepEqual(access, []);
    });
  }
});

test("restricted preview blocks writes, private reads and research exports before dispatch", async t => {
  const { access, env, ctx, denied } = protectedEnvironment(config.previews.vars);
  t.mock.method(globalThis, "fetch", () => denied("outbound fetch"));
  const endpoints = [
    ["POST", "/api/socratest"], ["POST", "/api/semantic"],
    ["POST", "/api/memory/auth/login"], ["GET", "/api/memory/auth/session"],
    ["GET", "/api/memory/export"], ["GET", "/api/memory/dialogues"],
    ["POST", "/api/memory/import"], ["PATCH", "/api/memory/settings"], ["DELETE", "/api/memory"],
    ["POST", "/api/sade-brain"], ["GET", "/api/sade-brain"],
    ["POST", "/api/follow-up-learning"], ["POST", "/api/arena-duel-learning"],
    ["POST", "/api/arena-duel-reflective-review"], ["POST", "/api/arena-duel-corrective-dialogue"],
    ["POST", "/api/corrective-learning-candidates"], ["POST", "/api/user-contributions"],
    ["OPTIONS", "/api/socratest"], ["HEAD", "/api/memory/export"],
    ["GET", "/api"], ["GET", "/api/unknown"]
  ];
  for (const [method, pathname] of endpoints) {
    const result = await worker.fetch(new Request(preview + pathname, { method }), env, ctx);
    assert.equal(result.status, 503, `${method} ${pathname}`);
  }

  for (const pathname of ["/experience/", "/research/", "/pilots/sade-participant-experience/app.js",
    "/evaluation/participant-exports/sample.json", "/datasets/sample.json", "/src/server/memory-api.js",
    "/src/Server/memory-api.js",
    "/assets/%2e%2e/evaluation/sample.json", "/wrangler.jsonc", "/%61pi/memory/export"]) {
    const result = await worker.fetch(new Request(preview + pathname), env, ctx);
    assert.equal(result.status, 404, pathname);
  }
  const write = await worker.fetch(new Request(preview + "/index.html", { method: "POST" }), env, ctx);
  assert.equal(write.status, 405);
  assert.deepEqual(access, []);
});

test("configured production and staging origins retain their API health and asset delegation", async () => {
  for (const vars of [config.vars, config.env.staging.vars]) {
    const requests = [];
    const env = {
      ...vars,
      GEMINI_API_KEY: "synthetic-fixture",
      ASSETS: { fetch(request) { requests.push(request); return new Response("existing asset"); } }
    };
    const endpoint = vars.SADE_API_ORIGIN + "/api/socratest";
    const health = await worker.fetch(new Request(endpoint), env);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).configured, true);
    assert.equal((await worker.fetch(new Request(endpoint, { method: "PUT" }), env)).status, 405);
    const generated = await worker.fetch(new Request(endpoint, { method: "POST" }), vars);
    assert.equal((await generated.json()).fallback, true);

    const original = new Request(vars.SADE_API_ORIGIN + "/");
    const index = await worker.fetch(original, env);
    assert.equal(await index.text(), "existing asset");
    assert.deepEqual(requests, [original]);
  }
});
