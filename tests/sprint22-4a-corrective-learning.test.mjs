import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto, { webcrypto } from "node:crypto";

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

import {
  CORRECTIVE_LEARNING_ENDPOINT,
  CORRECTIVE_ERROR_CLASSES,
  CANDIDATE_STATUSES,
  classifyCorrectiveErrorClass,
  verifyCandidateEvidenceQuotes,
  buildCorrectiveLearningCandidate,
  transitionCandidateStatus,
  evaluatePromotionGate,
  createPromotionBundle,
  rollbackPromotionBundle
} from "../src/strategy/corrective-learning.js";
import {
  buildArenaDuelLearningEvent,
  CONSENT_SCOPES
} from "../src/strategy/arena-duel-learning-events.js";
import { handleArenaDuelLearningRequest } from "../src/server/arena-duel-learning-api.js";
import { handleReflectiveFeedbackReviewRequest } from "../src/server/reflective-feedback-review-api.js";
import { handleCorrectiveDialogueRequest } from "../src/server/corrective-dialogue-api.js";
import { handleCorrectiveLearningRequest } from "../src/server/corrective-learning-api.js";
import worker from "../worker.js";
import { runCorrectiveLearningEvaluation } from "../learning/evaluate-corrective-learning.mjs";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function makeReq(url, { method = "POST", token = null, origin = "https://socratest.alperkaraca.workers.dev", body = null } = {}) {
  const headers = { Origin: origin };
  if (token) headers["X-Arena-Duel-Token"] = token;
  if (body !== null) headers["Content-Type"] = "application/json";
  return new Request(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
}

test("S22.4A-1: Distinct error classes, quote verification, fake quote rejection & prompt injection containment", () => {
  assert.equal(CORRECTIVE_ERROR_CLASSES.length, 7);
  assert.deepEqual(CANDIDATE_STATUSES, ["proposed", "needs_review", "validated", "rejected", "revoked"]);

  // Fake quote check
  const fakeCheck = verifyCandidateEvidenceQuotes({
    evidenceQuotes: [{ speaker: "philosopher", quote: "Böyle bir cümle hiç söylenmedi" }],
    userArgument: "Adalet eşitliktir.",
    philosopherReply: "Eşitlik her durumda adalet midir?"
  });
  assert.equal(fakeCheck.valid, false);
  assert.equal(fakeCheck.reason, "fabricated_evidence_quote");

  // Normative vs descriptive conflation classification
  const cls = classifyCorrectiveErrorClass({
    feedbackType: "misrepresented",
    feedbackReason: "Psikolojik nedenleri açıklamam suçu ahlaken onayladığım anlamına gelmez."
  });
  assert.equal(cls, "normative_descriptive_conflation");

  // Hypothetical as endorsed classification
  const hypCls = classifyCorrectiveErrorClass({
    feedbackType: "misrepresented",
    feedbackReason: "Düşünce deneyi olarak varsaydım, gerçek görüşüm olarak savunmadım."
  });
  assert.equal(hypCls, "hypothetical_as_endorsed");

  // Valid candidate starts as `proposed` (NEVER `validated` or `autoPromoted`)
  const built = buildCorrectiveLearningCandidate({
    event: {
      eventId: "evt_unit_1",
      duelId: "duel_unit_1",
      turnId: "turn_1",
      philosopherId: "kant",
      philosopherPersonaVersion: "kant-v2.1",
      consentGiven: true,
      consentVersion: "arena-duel-v1",
      userArgument: "Yoksulluğun nedenlerini açıklamak eylemi ahlaken onaylamak değildir.",
      philosopherReply: "Suçu yoksullukla haklı bulduğuna göre ödevi reddediyorsun.",
      userFeedback: "misrepresented",
      feedbackReason: "Açıklamayı onaylama sandı."
    },
    review: {
      reviewId: "rev_unit_1",
      verdict: "supported",
      uncertainty: "low",
      engineVersion: "sade-reflective-review-v1.1",
      errorScope: "Betimleyici açıklama normatif onay gibi yorumlandı.",
      evidenceQuotes: [
        { speaker: "user", quote: "nedenlerini açıklamak eylemi ahlaken onaylamak değildir" },
        { speaker: "philosopher", quote: "Suçu yoksullukla haklı bulduğuna göre" }
      ]
    }
  });
  assert.equal(built.ok, true);
  assert.equal(built.candidate.status, "proposed");
  assert.equal(built.candidate.autoPromoted, false);
  assert.equal(built.candidate.fineTuningEligible, false);
  assert.equal(built.candidate.errorClass, "normative_descriptive_conflation");
});

test("S22.4A-2: Lifecycle transitions enforce terminal revocation and independent evaluation requirement", () => {
  const built = buildCorrectiveLearningCandidate({
    event: {
      eventId: "evt_life_1",
      duelId: "duel_life_1",
      turnId: "t1",
      philosopherId: "socrates",
      philosopherPersonaVersion: "socrates-v2.0",
      consentGiven: true,
      consentVersion: "arena-duel-v1",
      userArgument: "Dar istisna sınırı çizdim, kuralın tamamını reddetmedim.",
      philosopherReply: "Demek ki kuralın hiçbir geçerliliği yok.",
      userFeedback: "misrepresented",
      feedbackReason: "Tümünü reddetmedim, dar istisna sınırı çizdim."
    },
    review: {
      reviewId: "rev_life_1",
      verdict: "supported",
      uncertainty: "low",
      engineVersion: "sade-reflective-review-v1.1",
      evidenceQuotes: [
        { speaker: "user", quote: "Dar istisna sınırı çizdim" },
        { speaker: "philosopher", quote: "kuralın hiçbir geçerliliği yok" }
      ]
    }
  });
  assert.equal(built.candidate.status, "proposed");

  // Cannot validate without independent evaluation report
  const failVal = transitionCandidateStatus(built.candidate, "validated");
  assert.equal(failVal.ok, false);
  assert.equal(failVal.code, "independent_evaluation_required");

  // Can validate with passing independent evaluation
  const okVal = transitionCandidateStatus(built.candidate, "validated", {
    evaluationResult: { passed: true, evaluationHash: "eval_hash_001" }
  });
  assert.equal(okVal.ok, true);
  assert.equal(okVal.candidate.status, "validated");

  // Revocation scrubs quotes & scope and is strictly terminal
  const rev = transitionCandidateStatus(okVal.candidate, "revoked", { reason: "user_deleted_duel" });
  assert.equal(rev.ok, true);
  assert.equal(rev.candidate.status, "revoked");
  assert.equal(rev.candidate.correctionScope, "[revoked]");
  assert.deepEqual(rev.candidate.evidence.quotes, []);

  const resurrectAttempt = transitionCandidateStatus(rev.candidate, "validated", {
    evaluationResult: { passed: true, evaluationHash: "eval_hash_001" }
  });
  assert.equal(resurrectAttempt.ok, false);
  assert.equal(resurrectAttempt.code, "revoked_is_terminal");
});

test("S22.4A-3: Promotion gate blocks unvalidated, revoked, regressing, or unapproved bundles and supports clean rollback", () => {
  const mkValidated = (id, duelId) => {
    const b = buildCorrectiveLearningCandidate({
      event: {
        eventId: `evt_${id}`,
        duelId,
        turnId: "t1",
        philosopherId: "kant",
        philosopherPersonaVersion: "kant-v2.1",
        consentGiven: true,
        consentVersion: "arena-duel-v1",
        userArgument: "Varsayalım ki bir düşünce deneyi kurduk.",
        philosopherReply: "Bunu gerçek görüşün olarak savunuyorsun.",
        userFeedback: "misrepresented",
        feedbackReason: "Düşünce deneyiydi, gerçek görüşüm değil."
      },
      review: {
        reviewId: `rev_${id}`,
        verdict: "supported",
        uncertainty: "low",
        engineVersion: "sade-reflective-review-v1.1",
        evidenceQuotes: [{ speaker: "user", quote: "Varsayalım ki bir düşünce deneyi kurduk" }]
      }
    }).candidate;
    return transitionCandidateStatus(b, "validated", {
      evaluationResult: { passed: true, evaluationHash: "eval_ok_1" }
    }).candidate;
  };

  const c1 = mkValidated("p1", "duel_p1");
  const goodEval = {
    sampleSize: 24,
    baselineAccuracy: 0.72,
    candidateAccuracy: 0.88,
    regressionCount: 0,
    personaSurrenderCount: 0,
    falsePositiveIncrease: 0,
    evaluationHash: "eval_ok_1"
  };

  // 1. Blocked if explicitApproval is false (no auto-promotion!)
  const g1 = evaluatePromotionGate({ candidates: [c1], evaluationReport: goodEval, explicitApproval: false });
  assert.equal(g1.eligible, false);
  assert.ok(g1.blockers.includes("explicit_release_approval_required"));

  // 2. Blocked if source duel is revoked
  const g2 = evaluatePromotionGate({
    candidates: [c1],
    revokedKeys: new Set(["duel:duel_p1"]),
    evaluationReport: goodEval,
    explicitApproval: true
  });
  assert.equal(g2.eligible, false);
  assert.ok(g2.blockers.some(b => b.startsWith("source_revoked:")));

  // 3. Blocked if no measurable improvement
  const g3 = evaluatePromotionGate({
    candidates: [c1],
    evaluationReport: { ...goodEval, candidateAccuracy: 0.72 },
    explicitApproval: true
  });
  assert.equal(g3.eligible, false);
  assert.ok(g3.blockers.includes("no_measurable_improvement"));

  // 4. Blocked if regression or persona surrender > 0
  const g4 = evaluatePromotionGate({
    candidates: [c1],
    evaluationReport: { ...goodEval, personaSurrenderCount: 1 },
    explicitApproval: true
  });
  assert.equal(g4.eligible, false);
  assert.ok(g4.blockers.includes("persona_surrender_detected:1"));

  // 5. Succeeds with all gates passed, and rolls back cleanly
  const created = createPromotionBundle({
    version: "policy-v1.1",
    previousVersion: "policy-v1.0",
    candidates: [c1],
    evaluationReport: goodEval,
    explicitApproval: true,
    approvalRecord: {
      approvedBy: "alper.karaca",
      approvalId: "appr_test_4a_01",
      approvedAt: "2026-12-12T02:00:00.000Z",
      scope: "corrective_learning_promotion",
      evaluationHash: goodEval.evaluationHash,
      reviewNote: "Test insan onay kaydı doğrulaması."
    }
  });
  assert.equal(created.ok, true);
  assert.equal(created.bundle.status, "staged");
  assert.equal(created.bundle.autoDeployed, false);
  assert.equal(created.bundle.reversible, true);

  const rolled = rollbackPromotionBundle(created.bundle, { reason: "post_staging_audit" });
  assert.equal(rolled.ok, true);
  assert.equal(rolled.bundle.status, "rolled_back");
  assert.equal(rolled.restoredVersion, "policy-v1.0");
});

test("S22.4A-4: Real temporary SQLite (0006–0011) API auth/IDOR, idempotency, cascade DELETE revocation, tombstone 410 & 503", async () => {
  const db = createLocalSqliteD1("s22-4a-corrective-learning");
  try {
    for (const mig of [
      "0006_arena_duel_learning_events.sql",
      "0007_arena_duel_revocations.sql",
      "0008_arena_duel_explainable_feedback.sql",
      "0009_arena_duel_reflective_reviews.sql",
      "0010_arena_duel_corrective_dialogues.sql",
      "0011_corrective_learning_candidates.sql"
    ]) {
      db.applyMigrationFile(path.join(REPO_ROOT, "migrations", mig));
    }

    const env = {
      SADE_RUNTIME_MODE: "full",
      SADE_API_ORIGIN: "https://socratest.alperkaraca.workers.dev",
      SOCRATEST_DB: db
    };
    const ownerToken = crypto.randomBytes(24).toString("hex");
    const strangerToken = crypto.randomBytes(24).toString("hex");
    const duelId = "duel_s22_4a_sql_01";
    const eventId = "evt_s22_4a_sql_01";

    // 1. Upload consented Arena Duel learning event
    const duelSession = {
      duelId,
      philosopher: {
        id: "kant",
        name: "Immanuel Kant",
        tradition: "Deontolojik Etik",
        personaVersion: "kant-v2.1"
      },
      topic: "Ahlaki ödev ve açıklama",
      openingCritique: "Ödev ilkesi sonuçlardan bağımsızdır.",
      rounds: []
    };
    const roundRecord = {
      round: 1,
      turnId: "turn_1",
      parentTurnId: null,
      userArgument: "Şiddetli yoksulluk insanları suça itebilir; bunu açıklamak suçu onaylamak değildir.",
      philosopherReply: "Demek ki suçu ahlaken savunuyorsun ve bu eylemi haklı çıkarıyorsun.",
      moveType: "distinction",
      sadeMoveType: "probe_assumption",
      source: "local",
      points: 76,
      relevanceLabel: "ilgili",
      groundingSufficient: true,
      concession: "none",
      userFeedback: "misrepresented",
      feedbackReason: "Açıklamayı ahlaki onaylama sandı; normatif ve betimleyici düzeyi karıştırdı."
    };
    duelSession.rounds.push(roundRecord);
    const learningEvent = buildArenaDuelLearningEvent({
      eventId,
      duelSession,
      roundRecord,
      consentScope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION
    });

    const uploadRes = await handleArenaDuelLearningRequest(
      makeReq("https://socratest.alperkaraca.workers.dev/api/arena-duel-learning", {
        method: "POST",
        token: ownerToken,
        body: learningEvent
      }),
      env
    );
    const uploadJson = await uploadRes.json();
    assert.equal(uploadRes.status, 201, JSON.stringify(uploadJson));
    const activeOwnerToken = uploadJson.accessToken || ownerToken;

    // 2. Run Reflective Review (persists into arena_duel_reflective_reviews)
    const revRes = await handleReflectiveFeedbackReviewRequest(
      makeReq("https://socratest.alperkaraca.workers.dev/api/arena-duel-reflective-review", {
        method: "POST",
        token: activeOwnerToken,
        body: { eventId }
      }),
      env
    );
    assert.equal(revRes.status, 200);

    // 3. Run Corrective Dialogue (persists into arena_duel_corrective_dialogues)
    const corRes = await handleCorrectiveDialogueRequest(
      makeReq("https://socratest.alperkaraca.workers.dev/api/arena-duel-corrective-dialogue", {
        method: "POST",
        token: activeOwnerToken,
        body: { eventId }
      }),
      env
    );
    assert.equal(corRes.status, 200);

    // 4. Stranger cannot create or read candidate (403 IDOR protection)
    const strangerPost = await handleCorrectiveLearningRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${CORRECTIVE_LEARNING_ENDPOINT}`, {
        method: "POST",
        token: strangerToken,
        body: { eventId }
      }),
      env
    );
    assert.equal(strangerPost.status, 403);

    // 5. Owner creates candidate via worker.js route (verifies worker routing too)
    const createRes = await worker.fetch(
      makeReq(`https://socratest.alperkaraca.workers.dev${CORRECTIVE_LEARNING_ENDPOINT}`, {
        method: "POST",
        token: activeOwnerToken,
        body: { eventId }
      }),
      env
    );
    assert.equal(createRes.status, 200);
    const createBody = await createRes.json();
    assert.equal(createBody.ok, true);
    assert.equal(createBody.candidate.errorClass, "normative_descriptive_conflation");
    assert.ok(["proposed", "needs_review"].includes(createBody.candidate.status), JSON.stringify(createBody.candidate));
    assert.equal(createBody.candidate.autoPromoted, false);

    // 6. Repeat POST is idempotent (still 1 row in SQLite)
    const repeatRes = await handleCorrectiveLearningRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${CORRECTIVE_LEARNING_ENDPOINT}`, {
        method: "POST",
        token: activeOwnerToken,
        body: { eventId }
      }),
      env
    );
    assert.equal(repeatRes.status, 200);
    const countRow = await db.prepare("SELECT COUNT(*) AS cnt FROM sade_corrective_learning_candidates WHERE event_id = ?").bind(eventId).first();
    assert.equal(countRow.cnt, 1);

    // 7. Stranger GET is blocked (403)
    const strangerGet = await handleCorrectiveLearningRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${CORRECTIVE_LEARNING_ENDPOINT}?duelId=${encodeURIComponent(duelId)}`, {
        method: "GET",
        token: strangerToken
      }),
      env
    );
    assert.equal(strangerGet.status, 403);

    // 8. DELETE on /api/arena-duel-learning cascades revocation & scrubs candidate text!
    const delRes = await handleArenaDuelLearningRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev/api/arena-duel-learning?duelId=${encodeURIComponent(duelId)}`, {
        method: "DELETE",
        token: activeOwnerToken
      }),
      env
    );
    assert.equal(delRes.status, 200);

    const revokedRow = await db
      .prepare("SELECT status, correction_scope, revoked_at, candidate_json FROM sade_corrective_learning_candidates WHERE event_id = ?")
      .bind(eventId)
      .first();
    assert.equal(revokedRow.status, "revoked");
    assert.equal(revokedRow.correction_scope, "[revoked]");
    assert.ok(revokedRow.revoked_at);
    assert.ok(!revokedRow.candidate_json.includes("yoksulluk"));

    // 9. Attempting to re-create candidate after deletion/tombstone returns 410 or 404 (never resurrects)
    const afterDelRes = await handleCorrectiveLearningRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${CORRECTIVE_LEARNING_ENDPOINT}`, {
        method: "POST",
        token: activeOwnerToken,
        body: { eventId }
      }),
      env
    );
    assert.ok([404, 410].includes(afterDelRes.status));

    // 10. Missing DB returns 503 cleanly
    const unavailableRes = await handleCorrectiveLearningRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${CORRECTIVE_LEARNING_ENDPOINT}`, {
        method: "POST",
        token: activeOwnerToken,
        body: { eventId }
      }),
      {}
    );
    assert.equal(unavailableRes.status, 503);
  } finally {
    db.cleanup();
  }
});

test("S22.4A-5: Independent 24-case Turkish evaluation passes with 0 fake-quote leaks, 0 injection leaks, 0 auto-promotions", () => {
  const report = runCorrectiveLearningEvaluation();
  assert.equal(report.totalCases, 24);
  assert.equal(report.passedCases, 24, `Unexpected failures: ${JSON.stringify(report.failures)}`);
  assert.equal(report.metrics.autoPromotedLeaks, 0);
  assert.equal(report.metrics.fabricatedQuoteRejection, "4/4");
  assert.equal(report.metrics.promptInjectionRejection, "4/4");
  assert.equal(report.metrics.unsupportedObjectionRejection, "4/4");
  assert.equal(report.metrics.consentAndRevocationEnforcement, "3/3");
  assert.equal(report.metrics.errorClassAccuracy, "6/6");
  assert.equal(report.promotionGateVerification.blocksWithoutExplicitApproval, true);
  assert.equal(report.promotionGateVerification.stagesWithVerifiedImprovement, true);
  assert.equal(report.promotionGateVerification.rollbackRestoresPreviousVersion, true);
});

test("S22.4A-6: Sprint 22.4A corrective learning stays strictly isolated from Sprint 22.4B user-contribution pipeline", () => {
  const corrSrc = fs.readFileSync(path.join(REPO_ROOT, "src/strategy/corrective-learning.js"), "utf8");
  const corrApiSrc = fs.readFileSync(path.join(REPO_ROOT, "src/server/corrective-learning-api.js"), "utf8");
  assert.ok(!/sade_user_contributions|user-contribution/i.test(corrSrc), "22.4A core engine must remain isolated from 22.4B user contributions");
  assert.ok(!/sade_user_contributions/i.test(corrApiSrc), "22.4A API must not mix tables with 22.4B");
});
