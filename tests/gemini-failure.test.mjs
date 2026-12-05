import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/socratest.js";

function makeValidNodePayload(question = "Hakikat, huzurdan üstün müdür?") {
  return Response.json({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            themeKey: "hakikat-huzur",
            tag: "SORU I · HAKİKAT VE HUZUR",
            reflection: "",
            question,
            context: "Sokratik bir başlangıç sorusu.",
            answerAnalysis: {
              effects: { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 },
              axioms: [],
              fallacyCheck: { detected: false, name: "", explanation: "" }
            },
            options: [
              {
                label: "Hakikat her zaman önceliklidir.",
                sub: "Yanılsama içinde huzur gerçek değildir.",
                effects: { epistemology: 18, ethics: 8, agency: 0, ontology: 12, society: 0, meaning: 8 },
                axioms: ["truth_above_comfort"]
              },
              {
                label: "İnsanın esenliği çıplak gerçekten önemlidir.",
                sub: "Yıkıcı bir gerçek yaşamı sarsar.",
                effects: { epistemology: -10, ethics: -14, agency: 0, ontology: -6, society: 8, meaning: -8 },
                axioms: ["comfort_over_harsh_truth"]
              },
              {
                label: "Hakikat bağlama ve şefkate göre sunulmalıdır.",
                sub: "Üslup ve zamanlama gerçeğin parçasıdır.",
                effects: { epistemology: 6, ethics: 6, agency: 4, ontology: 0, society: 10, meaning: 4 },
                axioms: ["skeptical_humility"]
              }
            ]
          })
        }]
      }
    }]
  });
}

function makePostRequest(ip, body = { stage: 1, dialogueMode: "classic" }) {
  return new Request("https://socratest.example/api/socratest", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
    body: JSON.stringify(body)
  });
}

test("1. Geçici 429 sağlayıcı bekleme süresine uyar ve 2. denemede başarır", async () => {
  let calls = 0;
  const waits = [];
  const res = await onRequestPost({
    request: makePostRequest("198.51.100.21"),
    env: { GEMINI_API_KEY: "test-key" },
    _wait: async (ms) => { waits.push(ms); },
    _fetch: async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({
          error: { details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "4s" }] }
        }), { status: 429, headers: { "Content-Type": "application/json" } });
      }
      return makeValidNodePayload();
    }
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [4000]);
  assert.equal(body.diagnostics.attempts, 2);
  assert.equal(body.diagnostics.firstCode, "gemini_rate_limited");
});

test("2. Günlük veya sıfır kota 429 tekrar denemeden hızlıca yerel yedeğe döner", async () => {
  let calls = 0;
  const res = await onRequestPost({
    request: makePostRequest("198.51.100.22"),
    env: { GEMINI_API_KEY: "test-key" },
    _wait: async () => { throw new Error("Kota tükenmesinde bekleme yapılmamalı"); },
    _fetch: async () => {
      calls += 1;
      return new Response(JSON.stringify({
        error: {
          details: [{
            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
            violations: [{ quotaId: "GenerateRequestsPerDayPerProject", quotaValue: "0" }]
          }]
        }
      }), { status: 429, headers: { "Content-Type": "application/json" } });
    }
  });

  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.fallback, true);
  assert.equal(body.code, "gemini_quota_exhausted");
  assert.equal(body.quotaKind, "zero_allowance");
  assert.equal(calls, 1);
  assert.equal(body.diagnostics.attempts, 1);
});

test("3. Uzun Retry-After (>12s) erken tekrar tetiklemez", async () => {
  let calls = 0;
  const res = await onRequestPost({
    request: makePostRequest("198.51.100.23"),
    env: { GEMINI_API_KEY: "test-key" },
    _wait: async () => { throw new Error("Uzun bekleme süresinde tekrar yapılmamalı"); },
    _fetch: async () => {
      calls += 1;
      return new Response("{}", { status: 429, headers: { "Retry-After": "45" } });
    }
  });

  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.code, "gemini_rate_limited");
  assert.equal(body.retryAfterMs, 45000);
  assert.equal(calls, 1);
});

test("4. 503 ve 429 karma hatası tek deneme bütçesini (en fazla 2 çağrı) aşmaz", async () => {
  let calls = 0;
  const waits = [];
  const res = await onRequestPost({
    request: makePostRequest("198.51.100.24"),
    env: { GEMINI_API_KEY: "test-key" },
    _wait: async (ms) => { waits.push(ms); },
    _fetch: async () => {
      calls += 1;
      if (calls === 1) return new Response("busy", { status: 503 });
      return new Response("{}", { status: 429, headers: { "Retry-After": "3" } });
    }
  });

  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(calls, 2);
  assert.deepEqual(waits, [1500]);
  assert.equal(body.code, "gemini_rate_limited");
  assert.equal(body.diagnostics.firstCode, "gemini_unavailable");
  assert.equal(body.diagnostics.attempts, 2);
});

test("5. Kalıcı hatalar (401/404) ve bozuk JSON şeması tekrar denemeden ayrıştırılır", async () => {
  let calls404 = 0;
  const res404 = await onRequestPost({
    request: makePostRequest("198.51.100.25"),
    env: { GEMINI_API_KEY: "test-key" },
    _fetch: async () => { calls404 += 1; return new Response("not found", { status: 404 }); }
  });
  const b404 = await res404.json();
  assert.equal(b404.code, "gemini_model");
  assert.equal(calls404, 1);

  let callsSchema = 0;
  const resSchema = await onRequestPost({
    request: makePostRequest("198.51.100.26"),
    env: { GEMINI_API_KEY: "test-key" },
    _fetch: async () => {
      callsSchema += 1;
      return Response.json({ candidates: [{ content: { parts: [{ text: "{bozuk-json" }] } }] });
    }
  });
  const bSchema = await resSchema.json();
  assert.equal(bSchema.code, "gemini_schema");
  assert.equal(callsSchema, 1);
});

test("6. Türkçe karakter eksikliği tek bütçe içinde düşük sıcaklıkta 1 kez tekrarlanır", async () => {
  let calls = 0;
  const temps = [];
  const res = await onRequestPost({
    request: makePostRequest("198.51.100.27"),
    env: { GEMINI_API_KEY: "test-key" },
    _fetch: async (_url, init) => {
      calls += 1;
      const sent = JSON.parse(init.body);
      temps.push(sent.generationConfig.temperature);
      if (calls === 1) {
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  themeKey: "dusunce-deneyi",
                  tag: "SORU I",
                  reflection: "",
                  question: "Gercek dusunce ve ozgurluk arasinda nasil bir baglanti vardir ve insan bunu nasil gorur?",
                  context: "Kisa bir aciklama metni burada yer alir.",
                  answerAnalysis: { effects: {}, axioms: [], fallacyCheck: { detected: false, name: "", explanation: "" } },
                  options: [
                    { label: "Birinci secenek metni burada yer alir", sub: "Gerekce metni", effects: {}, axioms: ["skeptical_humility"] },
                    { label: "Ikinci secenek metni burada yer alir", sub: "Gerekce metni", effects: {}, axioms: ["skeptical_humility"] },
                    { label: "Ucuncu secenek metni burada yer alir", sub: "Gerekce metni", effects: {}, axioms: ["skeptical_humility"] }
                  ]
                })
              }]
            }
          }]
        });
      }
      return makeValidNodePayload();
    }
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(calls, 2);
  assert.deepEqual(temps, [0.72, 0.5]);
  assert.equal(body.diagnostics.firstCode, "gemini_text_defect");
});
