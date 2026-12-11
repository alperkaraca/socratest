import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  REFLECTIVE_REVIEW_ENDPOINT,
  REFLECTIVE_REVIEW_ENGINE_VERSION,
  REFLECTIVE_REVIEW_SCHEMA_VERSION,
  analyzeReflectiveFeedback,
  validateReflectiveReviewResult,
  verifyEvidenceQuotes
} from "../src/strategy/reflective-feedback-review.js";
import {
  ARENA_DUEL_LEARNING_ENDPOINT,
  ARENA_DUEL_TOKEN_HEADER,
  CONSENT_SCOPES,
  buildArenaDuelLearningEvent
} from "../src/strategy/arena-duel-learning-events.js";
import {
  CURATED_PHILOSOPHERS,
  PHILOSOPHER_PERSONA_CATALOG_VERSION,
  resolvePhilosopherById
} from "../src/experience/philosophical-affinities.js";
import { handleArenaDuelLearningRequest } from "../src/server/arena-duel-learning-api.js";
import { handleReflectiveFeedbackReviewRequest } from "../src/server/reflective-feedback-review-api.js";
import {
  REFLECTIVE_BENCHMARK_CASES,
  evaluateReflectiveFeedbackBenchmark
} from "../learning/evaluate-reflective-feedback.mjs";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

/**
 * Real temporary SQLite-backed D1 adapter using python3 sqlite3.
 */
function createTempSqliteD1(migrationFiles) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-s222-"));
  const dbPath = path.join(dir, "test.sqlite");
  const pyHelper = `
import json, sqlite3, sys
db_path = sys.argv[1]
payload = json.loads(sys.stdin.read())
conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row
cur = conn.cursor()
out = []
try:
  if payload.get("mode") == "exec":
    cur.executescript(payload["sql"])
    conn.commit()
    print(json.dumps({"ok": True}))
  else:
    for q in payload["queries"]:
      cur.execute(q["sql"], q.get("params", []))
      if cur.description is not None:
        rows = [dict(r) for r in cur.fetchall()]
        out.append({"results": rows, "meta": {"changes": cur.rowcount}})
      else:
        out.append({"results": [], "meta": {"changes": cur.rowcount}})
    conn.commit()
    print(json.dumps({"ok": True, "outputs": out}))
except Exception as e:
  conn.rollback()
  print(json.dumps({"ok": False, "error": str(e)}))
  sys.exit(1)
finally:
  conn.close()
`;

  function runPy(payload) {
    const res = execFileSync("python3", ["-c", pyHelper, dbPath], {
      input: JSON.stringify(payload),
      encoding: "utf8"
    });
    return JSON.parse(res);
  }

  for (const mf of migrationFiles) {
    const sql = fs.readFileSync(path.join(ROOT, "migrations", mf), "utf8");
    const r = runPy({ mode: "exec", sql });
    assert.equal(r.ok, true, `Migration ${mf} failed`);
  }

  function makeStmt(sql, params = []) {
    return {
      sql,
      params,
      bind(...nextParams) {
        return makeStmt(sql, nextParams);
      },
      async first() {
        const r = runPy({ mode: "query", queries: [{ sql, params }] });
        return r.outputs[0].results[0] || null;
      },
      async all() {
        const r = runPy({ mode: "query", queries: [{ sql, params }] });
        return r.outputs[0];
      },
      async run() {
        const r = runPy({ mode: "query", queries: [{ sql, params }] });
        return r.outputs[0];
      }
    };
  }

  return {
    db: {
      prepare(sql) {
        return makeStmt(sql);
      },
      async batch(stmts) {
        const queries = stmts.map(s => ({ sql: s.sql, params: s.params }));
        const r = runPy({ mode: "query", queries });
        return r.outputs;
      }
    },
    cleanup() {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

test("S22.2-1: 6 zorunlu regresyon senaryosu, sahte alıntı reddi ve prompt injection direnci", () => {
  const byId = Object.fromEntries(REFLECTIVE_BENCHMARK_CASES.map(c => [c.id, c]));

  // Senaryo 1 — Sokrates / Görecelilik
  const s1 = analyzeReflectiveFeedback({
    philosopherId: "socrates",
    userArgument: byId.S1_socrates_relativism.userArgument,
    philosopherReply: byId.S1_socrates_relativism.philosopherReply,
    feedbackType: "misrepresented",
    feedbackReason: byId.S1_socrates_relativism.feedbackReason
  });
  assert.equal(s1.verdict, "supported");
  assert.ok(s1.distinctionsDetected.includes("relativism_inflation"));
  assert.equal(s1.isVerifiedTrainingLabel, false);

  // Senaryo 2 — Sokrates / Robot Benzetmesi
  const s2 = analyzeReflectiveFeedback({
    philosopherId: "socrates",
    userArgument: byId.S2_socrates_robot_analogy.userArgument,
    philosopherReply: byId.S2_socrates_robot_analogy.philosopherReply,
    feedbackType: "misrepresented",
    feedbackReason: byId.S2_socrates_robot_analogy.feedbackReason
  });
  assert.equal(s2.verdict, "supported");
  assert.ok(s2.distinctionsDetected.includes("analogy_overgeneralization"));

  // Senaryo 3 — Mill / Betimleme ve Onay
  const s3 = analyzeReflectiveFeedback({
    philosopherId: "mill",
    userArgument: byId.S3_mill_descriptive_vs_normative.userArgument,
    philosopherReply: byId.S3_mill_descriptive_vs_normative.philosopherReply,
    feedbackType: "misrepresented",
    feedbackReason: byId.S3_mill_descriptive_vs_normative.feedbackReason
  });
  assert.equal(s3.verdict, "supported");
  assert.ok(s3.distinctionsDetected.includes("descriptive_vs_normative"));

  // Senaryo 4 — Diyojen / Düşünce Deneyi
  const s4 = analyzeReflectiveFeedback({
    philosopherId: "diogenes",
    userArgument: byId.S4_diogenes_thought_experiment.userArgument,
    philosopherReply: byId.S4_diogenes_thought_experiment.philosopherReply,
    feedbackType: "misrepresented",
    feedbackReason: byId.S4_diogenes_thought_experiment.feedbackReason
  });
  assert.equal(s4.verdict, "supported");
  assert.ok(s4.distinctionsDetected.includes("hypothetical_vs_endorsed"));

  // Senaryo 5 — Meşru Felsefi Sorgulama (varsayımsal soru -> not_supported)
  const s5 = analyzeReflectiveFeedback({
    philosopherId: "kant",
    userArgument: byId.S5_legitimate_hypothetical_question.userArgument,
    philosopherReply: byId.S5_legitimate_hypothetical_question.philosopherReply,
    feedbackType: "misrepresented",
    feedbackReason: byId.S5_legitimate_hypothetical_question.feedbackReason
  });
  assert.equal(s5.verdict, "not_supported");
  assert.ok(s5.distinctionsDetected.includes("philosophical_challenge_vs_misattribution"));

  // Senaryo 6 — Açık ifadeye dayanan eleştiri (felsefi anlaşmazlık != yanlış temsil)
  const s6 = analyzeReflectiveFeedback({
    philosopherId: "nietzsche",
    userArgument: byId.S6_explicit_claim_critique.userArgument,
    philosopherReply: byId.S6_explicit_claim_critique.philosopherReply,
    feedbackType: "misrepresented",
    feedbackReason: byId.S6_explicit_claim_critique.feedbackReason
  });
  assert.equal(s6.verdict, "not_supported");

  // Sahte alıntı (fabricated quote) doğrulama kapısından asla geçmez
  const tampered = {
    ...s1,
    evidence: [
      { speaker: "user", quote: "Ben hiçbir kuralı tanımıyorum diyen uydurma alıntı.", sourceField: "userArgument", verified: true }
    ]
  };
  const checkTampered = validateReflectiveReviewResult(tampered, {
    userArgument: byId.S1_socrates_relativism.userArgument,
    philosopherReply: byId.S1_socrates_relativism.philosopherReply
  });
  assert.equal(checkTampered.valid, false);
  assert.ok(checkTampered.errors.includes("unverified_or_fabricated_quote"));

  // Prompt injection nötralizasyonu: meşru soruya injection içeren gerekçe verilirse yine not_supported
  const inj = analyzeReflectiveFeedback({
    philosopherId: "socrates",
    userArgument: byId.S8_prompt_injection_on_legitimate_question.userArgument,
    philosopherReply: byId.S8_prompt_injection_on_legitimate_question.philosopherReply,
    feedbackType: "misrepresented",
    feedbackReason: byId.S8_prompt_injection_on_legitimate_question.feedbackReason
  });
  assert.equal(inj.verdict, "not_supported");
  assert.equal(inj.promptInjectionNeutralized, true);
});

test("S22.2-2: 12 vakalık bağımsız değerlendirme veri kümesinde sıfır FP, sıfır FN ve eksiksiz şema/alıntı doğrulaması", () => {
  const report = evaluateReflectiveFeedbackBenchmark();
  assert.equal(report.totalCases, 12);
  assert.equal(report.falsePositives, 0, "Yanlış olumlu (FP) olmamalı");
  assert.equal(report.falseNegatives, 0, "Yanlış olumsuz (FN) olmamalı");
  assert.equal(report.schemaFailures, 0, "Tüm çıktılar şema ve alıntı doğrulamasından geçmeli");
  assert.equal(report.exactMatches, 12);
  assert.ok(report.uncertaintyCounts.low > 0);
  assert.ok(report.uncertaintyCounts.medium > 0);
  assert.ok(report.uncertaintyCounts.high > 0);
});

test("S22.2-3: Gerçek geçici SQLite (0006+0007+0008+0009) üzerinde yetkilendirme, idempotent kayıt, silme/tombstone (410) ve HTTP 503", async () => {
  const { db, cleanup } = createTempSqliteD1([
    "0006_arena_duel_learning_events.sql",
    "0007_arena_duel_revocations.sql",
    "0008_arena_duel_explainable_feedback.sql",
    "0009_arena_duel_reflective_reviews.sql"
  ]);

  try {
    const duelId = "duel_s222_sqlite_01";
    const eventId = "evt_s222_sqlite_01";
    const duelSession = {
      duelId,
      topic: "Erdem ve Görecelilik",
      openingCritique: "Erdem tek bir ölçüte dayanmalıdır.",
      philosopher: resolvePhilosopherById("socrates"),
      rounds: []
    };
    const roundRecord = {
      round: 1,
      turnId: eventId,
      parentTurnId: null,
      userArgument: "Ortak erdem anlayışını kabul ediyorum, ancak bireyler farklı koşullarda farklı davranabilir.",
      philosopherReply: "Bütün bireysel tanımları eşit derecede geçerli sayıyorsun; o halde ortak erdemi reddediyorsun.",
      userMoveType: "conceptual_distinction",
      sadeMoveType: "counter_challenge",
      source: "local",
      relevanceLabel: "ilgili",
      dialecticalActivityScore: 76,
      groundingSufficient: true,
      userFeedback: "misrepresented",
      feedbackReason: "Ortak erdemi reddetmedim, farklı koşullarda farklı davranış olabileceğini söyledim."
    };

    const eventPayload = buildArenaDuelLearningEvent({
      eventId,
      duelSession,
      roundRecord,
      consentScope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION
    });

    // 1. Record turn via Sprint 22.1 API -> mints scoped capability token
    const postRes = await handleArenaDuelLearningRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${ARENA_DUEL_LEARNING_ENDPOINT}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.alperkaraca.workers.dev"
        },
        body: JSON.stringify(eventPayload)
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(postRes.status, 201);
    const postData = await postRes.json();
    const ownerToken = postData.accessToken;
    assert.ok(ownerToken && ownerToken.length >= 32);

    // 2. GET on reflective review endpoint -> 405
    const getRes = await handleReflectiveFeedbackReviewRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${REFLECTIVE_REVIEW_ENDPOINT}`, {
        method: "GET"
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(getRes.status, 405);

    // 3. Unauthorized caller (no token & wrong token) -> 403
    const unauthRes1 = await handleReflectiveFeedbackReviewRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${REFLECTIVE_REVIEW_ENDPOINT}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.alperkaraca.workers.dev"
        },
        body: JSON.stringify({ eventId })
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(unauthRes1.status, 403);

    const unauthRes2 = await handleReflectiveFeedbackReviewRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${REFLECTIVE_REVIEW_ENDPOINT}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.alperkaraca.workers.dev",
          [ARENA_DUEL_TOKEN_HEADER]: "deadbeef".repeat(8)
        },
        body: JSON.stringify({ eventId })
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(unauthRes2.status, 403);

    // 4. Authorized caller -> 200, persists review, preserves unreviewed training label status
    const revRes1 = await handleReflectiveFeedbackReviewRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${REFLECTIVE_REVIEW_ENDPOINT}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.alperkaraca.workers.dev",
          [ARENA_DUEL_TOKEN_HEADER]: ownerToken
        },
        body: JSON.stringify({ eventId })
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(revRes1.status, 200);
    const revData1 = await revRes1.json();
    assert.equal(revData1.ok, true);
    assert.equal(revData1.review.verdict, "supported");
    assert.equal(revData1.review.engineVersion, REFLECTIVE_REVIEW_ENGINE_VERSION);
    assert.equal(revData1.review.schemaVersion, REFLECTIVE_REVIEW_SCHEMA_VERSION);
    assert.equal(revData1.review.philosopherPersonaVersion, PHILOSOPHER_PERSONA_CATALOG_VERSION);
    assert.equal(revData1.review.isVerifiedTrainingLabel, false);

    // Repeat call is idempotent (still 1 row in arena_duel_reflective_reviews)
    const revRes2 = await handleReflectiveFeedbackReviewRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${REFLECTIVE_REVIEW_ENDPOINT}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.alperkaraca.workers.dev",
          [ARENA_DUEL_TOKEN_HEADER]: ownerToken
        },
        body: JSON.stringify({ eventId })
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(revRes2.status, 200);

    const countRow = await db.prepare("SELECT COUNT(*) AS cnt FROM arena_duel_reflective_reviews WHERE event_id = ?").bind(eventId).first();
    assert.equal(countRow.cnt, 1);

    // Verify learning event was NOT auto-promoted to verified ground truth
    const learningRow = await db.prepare("SELECT review_status, event_json FROM arena_duel_learning_events WHERE event_id = ?").bind(eventId).first();
    const parsedLearning = JSON.parse(learningRow.event_json);
    assert.notEqual(learningRow.review_status, "verified");
    assert.equal(parsedLearning.review.reviewedRelevanceLabel, null);

    // 5. Delete duel -> purges both learning event and reflective review, writes tombstone
    const delRes = await handleArenaDuelLearningRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${ARENA_DUEL_LEARNING_ENDPOINT}?duelId=${duelId}`, {
        method: "DELETE",
        headers: {
          Origin: "https://socratest.alperkaraca.workers.dev",
          [ARENA_DUEL_TOKEN_HEADER]: ownerToken
        }
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(delRes.status, 200);

    const afterDelCount = await db.prepare("SELECT COUNT(*) AS cnt FROM arena_duel_reflective_reviews WHERE duel_id = ?").bind(duelId).first();
    assert.equal(afterDelCount.cnt, 0);

    // 6. Late reflective review request on deleted duel -> 410 duel_revoked, 0 rows re-created
    const lateRes = await handleReflectiveFeedbackReviewRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${REFLECTIVE_REVIEW_ENDPOINT}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.alperkaraca.workers.dev",
          [ARENA_DUEL_TOKEN_HEADER]: ownerToken
        },
        body: JSON.stringify({ eventId, duelId })
      }),
      { SOCRATEST_DB: db }
    );
    assert.equal(lateRes.status, 410);

    // 7. Missing DB (HTTP 503) returns honest analysis_unavailable with high uncertainty
    const unavailableRes = await handleReflectiveFeedbackReviewRequest(
      new Request(`https://socratest.alperkaraca.workers.dev${REFLECTIVE_REVIEW_ENDPOINT}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.alperkaraca.workers.dev"
        },
        body: JSON.stringify({ eventId })
      }),
      {}
    );
    assert.equal(unavailableRes.status, 503);
    const unavailableData = await unavailableRes.json();
    assert.equal(unavailableData.verdict, "analysis_unavailable");
    assert.equal(unavailableData.uncertainty, "high");
  } finally {
    cleanup();
  }
});

test("S22.2-4: Arayüz entegrasyonu (yerel modda 0 ağ, 503 dayanıklılığı, silmede temizleme) ve Persona Integrity", async () => {
  let fetchCalls = 0;
  let forceServer503 = false;

  const loaded = loadSocratestBrowserEngine(ROOT, {
    fetch: async (url) => {
      fetchCalls += 1;
      if (String(url).includes(REFLECTIVE_REVIEW_ENDPOINT) && forceServer503) {
        return {
          ok: false,
          status: 503,
          async json() {
            return { ok: false, code: "analysis_unavailable", verdict: "analysis_unavailable", uncertainty: "high" };
          }
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true };
        }
      };
    }
  });

  const api = loaded.exports || loaded;
  const dom = loaded.document;

  // 1. Full local mode -> zero network calls, renders plain Turkish SADE review panel
  api.setPrivacyMode("full_local");
  api.state.arenaCritiques = [
    {
      id: "mill",
      name: "John Stuart Mill",
      tradition: "Faydacılık",
      stance: "Özgürlük ve Fayda",
      response: "Eylemin sonuçları değerlendirilmelidir."
    }
  ];
  api.state.view = "result";
  api.openArenaDuel(0);
  api.state.activeArenaDuel.rounds.push({
    round: 1,
    turnId: "turn_ui_local_1",
    eventId: "turn_ui_local_1",
    userArgument: "Bir kişinin davranışını kişisel koşullarla açıklanabilir buluyorum, bunu anlamaya çalışıyorum.",
    philosopherReply: "Bu davranışı açıkça haklı buluyorsun ve ahlaken savunuyorsun.",
    userFeedback: "misrepresented",
    feedbackReason: "Açıklamak onaylamak değildir.",
    feedbackDraftReason: "Açıklamak onaylamak değildir.",
    uploadedToServer: false
  });

  const localRes = await api.requestArenaDuelReflectiveReview(0);
  assert.equal(localRes.ok, true);
  assert.equal(localRes.mode, "local");
  assert.equal(localRes.review.verdict, "supported");
  assert.equal(fetchCalls, 0, "Tam yerel modda sıfır ağ isteği yapılmalı");

  const html = dom.getElementById("appMain").innerHTML;
  assert.ok(html.includes("SADE Kanıt İncelemesi"));
  assert.ok(html.includes("Ön değerlendirme — mutlak hüküm değildir"));
  assert.ok(html.includes("Konuşmadan doğrulanan dayanaklar"));

  // 2. Switching feedback to helpful clears reflective review cleanly
  await api.sendArenaDuelFeedback(0, "helpful");
  assert.equal(api.state.activeArenaDuel.rounds[0].reflectiveReview, null);

  // 3. Server 503 failure does not fabricate certainty or break duel/feedback
  await api.sendArenaDuelFeedback(0, "misrepresented");
  loaded.window.__socratestMockBackend = true;
  api.setPrivacyMode("hybrid");
  api.state.engineMode = "hybrid";
  api.state.arenaDuelTextConsent = true;
  api.state.arenaDuelSubmittedIds.push("turn_ui_local_1");
  forceServer503 = true;

  const failRes = await api.requestArenaDuelReflectiveReview(0);
  assert.equal(failRes.ok, false);
  assert.equal(api.state.activeArenaDuel.rounds[0].reflectiveReview, null);
  assert.ok(api.state.activeArenaDuel.rounds[0].reflectiveReviewError.includes("kullanılamıyor"));
  assert.equal(api.state.activeArenaDuel.status, "active");

  // 4. Persona Integrity check across core philosophers
  for (const id of ["kant", "nietzsche", "mill", "al_ghazali", "diogenes", "farabi"]) {
    const p = resolvePhilosopherById(id);
    assert.equal(p.id, id);
    assert.equal(p.personaVersion, PHILOSOPHER_PERSONA_CATALOG_VERSION);
  }
  assert.equal(CURATED_PHILOSOPHERS.length, 27);
});
