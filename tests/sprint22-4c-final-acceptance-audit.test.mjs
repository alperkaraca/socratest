import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto, { webcrypto } from "node:crypto";

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

import {
  buildCorrectiveLearningCandidate,
  transitionCandidateStatus,
  evaluatePromotionGate,
  createPromotionBundle,
  rollbackPromotionBundle
} from "../src/strategy/corrective-learning.js";
import {
  USER_CONTRIBUTION_ENDPOINT,
  USER_CONTRIBUTION_CONSENT_SCOPE,
  USER_CONTRIBUTION_CONSENT_VERSION,
  scanIndirectPersonalDetailsTr,
  buildUserContributionCandidate,
  transitionContributionStatus,
  evaluateContributionPromotionGate,
  createContributionPromotionBundle,
  rollbackContributionPromotionBundle
} from "../src/strategy/user-contribution-intelligence.js";
import {
  UC_CAPABILITY_COOKIE_NAME,
  UC_CSRF_INTENT_HEADER,
  UC_CSRF_INTENT_VALUE,
  UC_REVOCATION_CODE_HEADER,
  handleUserContributionRequest
} from "../src/server/user-contribution-api.js";
import { buildArenaDuelLearningEvent, CONSENT_SCOPES } from "../src/strategy/arena-duel-learning-events.js";
import { handleArenaDuelLearningRequest } from "../src/server/arena-duel-learning-api.js";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const VALID_UC_CONSENT = {
  granted: true,
  scope: USER_CONTRIBUTION_CONSENT_SCOPE,
  version: USER_CONTRIBUTION_CONSENT_VERSION
};

function makeReq(url, {
  method = "POST",
  token = null,
  cookie = null,
  csrf = false,
  revCode = null,
  origin = "https://socratest.alperkaraca.workers.dev",
  body = null
} = {}) {
  const headers = {};
  if (origin !== null) headers.Origin = origin;
  if (token) headers["X-Arena-Duel-Token"] = token;
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers[UC_CSRF_INTENT_HEADER] = UC_CSRF_INTENT_VALUE;
  if (revCode) headers[UC_REVOCATION_CODE_HEADER] = revCode;
  if (body !== null) headers["Content-Type"] = "application/json";
  return new Request(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
}

test("S22.4C-1 (Aşama 3): Honest non-anonymity contract, indirect Turkish PII quarantine, and no false anonymity UI labels", () => {
  const uiCombined = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8")
    + "\n" + fs.readFileSync(path.join(REPO_ROOT, "src/ui/user-contribution-view.js"), "utf8")
    + "\n" + fs.readFileSync(path.join(REPO_ROOT, "src/controllers/arena-learning-controller.js"), "utf8");
  assert.ok(!uiCombined.includes("Anonim Katkı Öner"), "UI must NOT promise false anonymity");
  assert.ok(!uiCombined.includes("anonim inceleme adayı"), "UI status must NOT claim full anonymity");
  assert.ok(uiCombined.includes("Gönüllü Düşünsel Katkı"), "UI must use honest 'Gönüllü Düşünsel Katkı' label");
  assert.ok(uiCombined.includes("tam anonimlik garanti etmez"), "UI must honestly disclose regex/heuristic PII limits");

  // Candidate provenance must honestly declare fullAnonymityGuaranteed: false
  const clean = buildUserContributionCandidate({
    topic: "Adalet",
    content: "Fırsat eşitliği ile sonuç eşitliği arasında açık bir kavramsal ayrım vardır.",
    consent: VALID_UC_CONSENT
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.candidate.provenance.fullAnonymityGuaranteed, false);
  assert.equal(clean.candidate.provenance.piiFilterApplied, true);

  // Indirect Turkish natural-language PII without email/phone/TCKN routes to quarantine ('needs_review')
  const indirectText = "Benim adım Ahmet ve çalıştığım hastane etik kurulunda benzer bir ikilemle karşılaştık, ödev ilkesi burada zorlanıyor.";
  const scan = scanIndirectPersonalDetailsTr(indirectText);
  assert.equal(scan.hasIndirectDetails, true);
  assert.ok(scan.kinds.includes("self_name_disclosure"));
  assert.ok(scan.kinds.includes("workplace_or_school"));

  const quarantined = buildUserContributionCandidate({
    topic: "Etik",
    content: indirectText,
    consent: VALID_UC_CONSENT
  });
  assert.equal(quarantined.ok, true);
  assert.equal(quarantined.candidate.status, "needs_review");
  assert.equal(quarantined.candidate.routingReason, "indirect_personal_detail_quarantine");
  assert.equal(quarantined.candidate.safetyChecks.indirectPersonalDetailWarning, true);
});

test("S22.4C-2 (Aşama 4): Cross-user sourceDuelId/sourceEventId hijack blocked (403), atomic late-POST blocked (410), concurrent double-DELETE idempotent", async () => {
  const db = createLocalSqliteD1("s22-4c-ownership-audit");
  try {
    for (const mig of [
      "0006_arena_duel_learning_events.sql",
      "0007_arena_duel_revocations.sql",
      "0008_arena_duel_explainable_feedback.sql",
      "0009_arena_duel_reflective_reviews.sql",
      "0010_arena_duel_corrective_dialogues.sql",
      "0011_corrective_learning_candidates.sql",
      "0012_user_contribution_intelligence.sql"
    ]) {
      db.applyMigrationFile(path.join(REPO_ROOT, "migrations", mig));
    }
    // Verify idempotent re-application of 0011 and 0012 (Aşama 8)
    db.applyMigrationFile(path.join(REPO_ROOT, "migrations", "0011_corrective_learning_candidates.sql"));
    db.applyMigrationFile(path.join(REPO_ROOT, "migrations", "0012_user_contribution_intelligence.sql"));

    const env = { SOCRATEST_DB: db };
    const aliceToken = crypto.randomBytes(24).toString("hex");
    const malloryToken = crypto.randomBytes(24).toString("hex");
    const duelId = "duel_alice_audit_01";
    const eventId = "evt_alice_audit_01";

    // Alice records a real Arena Duel event
    const duelSession = {
      duelId,
      philosopher: { id: "kant", name: "Immanuel Kant", tradition: "Deontolojik Etik", personaVersion: "kant-v2.1" },
      topic: "Ödev ve İstisna",
      openingCritique: "Ödev ilkesi sonuçlardan bağımsızdır.",
      rounds: []
    };
    const roundRecord = {
      round: 1,
      turnId: "turn_a1",
      parentTurnId: null,
      userArgument: "Şiddetli yoksulluk insanları suça itebilir; bunu açıklamak suçu onaylamak değildir.",
      philosopherReply: "Demek ki suçu ahlaken savunuyorsun.",
      moveType: "distinction",
      sadeMoveType: "probe_assumption",
      source: "local",
      points: 72,
      relevanceLabel: "ilgili",
      groundingSufficient: true,
      concession: "none",
      userFeedback: "misrepresented",
      feedbackReason: "Açıklamayı onaylama sandı."
    };
    duelSession.rounds.push(roundRecord);
    const ev = buildArenaDuelLearningEvent({
      eventId,
      duelSession,
      roundRecord,
      consentScope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION
    });
    const upRes = await handleArenaDuelLearningRequest(
      makeReq("https://socratest.alperkaraca.workers.dev/api/arena-duel-learning", {
        method: "POST",
        token: aliceToken,
        body: ev
      }),
      env
    );
    assert.equal(upRes.status, 201);

    // 1. Mallory tries to attach a contribution to Alice's sourceDuelId -> BLOCKED 403!
    const hijackDuelRes = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}`, {
        method: "POST",
        token: malloryToken,
        body: {
          sourceDuelId: duelId,
          topic: "Ödev",
          content: "Başka bir kullanıcının düello kimliğine yetkisiz biçimde bağlanmaya çalışan katkı.",
          consent: VALID_UC_CONSENT
        }
      }),
      env
    );
    assert.equal(hijackDuelRes.status, 403);
    assert.equal((await hijackDuelRes.json()).code, "unauthorized_source_owner");

    // 2. Mallory tries to attach a contribution to Alice's sourceEventId -> BLOCKED 403!
    const hijackEventRes = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}`, {
        method: "POST",
        token: malloryToken,
        body: {
          sourceEventId: eventId,
          topic: "Ödev",
          content: "Başka bir kullanıcının olay kimliğine yetkisiz biçimde bağlanmaya çalışan katkı.",
          consent: VALID_UC_CONSENT
        }
      }),
      env
    );
    assert.equal(hijackEventRes.status, 403);
    assert.equal((await hijackEventRes.json()).code, "unauthorized_source_owner");

    // 3. Non-existent sourceEventId is rejected with 404 (never falsely bound)
    const fakeEventRes = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}`, {
        method: "POST",
        token: aliceToken,
        body: {
          sourceEventId: "evt_does_not_exist_999",
          topic: "Ödev",
          content: "Var olmayan bir olay kimliğine bağlanmaya çalışan katkı reddedilmelidir.",
          consent: VALID_UC_CONSENT
        }
      }),
      env
    );
    assert.equal(fakeEventRes.status, 404);

    // 4. Alice legitimately links her own contribution to her verified duel/event -> 201 with sourceLinkVerified: true
    const alicePayload = {
      sourceDuelId: duelId,
      sourceEventId: eventId,
      topic: "Ödev ve İstisna",
      content: "Betimleyici nedensel açıklama ile ahlaki meşrulaştırma arasında açık bir kavramsal ayrım vardır.",
      consent: VALID_UC_CONSENT
    };
    const aliceRes = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}`, {
        method: "POST",
        token: aliceToken,
        body: alicePayload
      }),
      env
    );
    assert.equal(aliceRes.status, 201);
    const aliceBody = await aliceRes.json();
    assert.equal(aliceBody.contribution.provenance.sourceLinkVerified, true);
    assert.equal(aliceBody.contribution.provenance.linkMode, "verified_duel_link");
    const cid = aliceBody.contribution.contributionId;

    // 5. Concurrent double-DELETE is cleanly idempotent (both return 200, no crash)
    const [del1, del2] = await Promise.all([
      handleUserContributionRequest(
        makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}?contributionId=${encodeURIComponent(cid)}`, {
          method: "DELETE",
          token: aliceToken
        }),
        env
      ),
      handleUserContributionRequest(
        makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}?contributionId=${encodeURIComponent(cid)}`, {
          method: "DELETE",
          token: aliceToken
        }),
        env
      )
    ]);
    assert.equal(del1.status, 200);
    assert.equal(del2.status, 200);

    // 6. Late POST retry after DELETE is atomically blocked with 410 (never resurrects)
    const latePost = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}`, {
        method: "POST",
        token: aliceToken,
        body: alicePayload
      }),
      env
    );
    assert.equal(latePost.status, 410);
  } finally {
    db.cleanup();
  }
});

test("S22.4C-3 (Aşama 5): Anonymous user survives page reload via HttpOnly+SameSite=Strict cookie (with CSRF guard) AND can revoke via one-time revocationCode if cookies wiped", async () => {
  const db = createLocalSqliteD1("s22-4c-reload-revocation");
  try {
    db.applyMigrationFile(path.join(REPO_ROOT, "migrations", "0012_user_contribution_intelligence.sql"));
    const env = { SOCRATEST_DB: db };

    // 1. Anonymous user (no token, no cookie) submits contribution #1
    const res1 = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}`, {
        method: "POST",
        csrf: true,
        body: {
          topic: "Özgürlük",
          content: "Negatif özgürlük ile pozitif özgürlük arasında temel bir kavramsal ayrım vardır.",
          consent: VALID_UC_CONSENT
        }
      }),
      env
    );
    assert.equal(res1.status, 201);
    const setCookie = res1.headers.get("Set-Cookie") || "";
    assert.ok(setCookie.includes(`${UC_CAPABILITY_COOKIE_NAME}=`), "Must set HttpOnly capability cookie");
    assert.ok(setCookie.includes("HttpOnly"), "Cookie must be HttpOnly");
    assert.ok(setCookie.includes("SameSite=Strict"), "Cookie must be SameSite=Strict");
    assert.ok(setCookie.includes("Secure"), "Cookie must be Secure on HTTPS");
    assert.ok(setCookie.includes("Path=/api/user-contributions"), "Cookie must be path-scoped");

    const body1 = await res1.json();
    const cid1 = body1.contribution.contributionId;
    const revCode1 = body1.revocationCode;
    assert.ok(revCode1 && revCode1.startsWith("uc_rev_"), "Must return one-time revocationCode");
    assert.equal(body1.contribution.ownership, undefined, "Must NEVER expose revocationCodeHash in API response");

    const cookiePair = setCookie.split(";")[0];

    // 2. Simulate page reload (in-memory token GONE, only HttpOnly cookie remains):
    //    CSRF check: DELETE with cookie WITHOUT X-Socratest-Intent header is BLOCKED (403)!
    const csrfBlocked = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}?contributionId=${encodeURIComponent(cid1)}`, {
        method: "DELETE",
        cookie: cookiePair,
        csrf: false
      }),
      env
    );
    assert.equal(csrfBlocked.status, 403);
    assert.equal((await csrfBlocked.json()).code, "csrf_header_required");

    // 3. Same-origin DELETE with HttpOnly cookie + CSRF intent header SUCCEEDS after reload (200)!
    const reloadDelOk = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}?contributionId=${encodeURIComponent(cid1)}`, {
        method: "DELETE",
        cookie: cookiePair,
        csrf: true
      }),
      env
    );
    assert.equal(reloadDelOk.status, 200);

    // 4. Submit contribution #2, then simulate ALL cookies & tokens wiped -> revoke via one-time revocationCode!
    const res2 = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}`, {
        method: "POST",
        cookie: cookiePair,
        csrf: true,
        body: {
          topic: "Bilgi",
          content: "Gerekçelendirilmiş doğru inanç Gettier örnekleriyle ciddi bir sınır durumu sergiler.",
          consent: VALID_UC_CONSENT
        }
      }),
      env
    );
    assert.equal(res2.status, 201);
    const body2 = await res2.json();
    const cid2 = body2.contribution.contributionId;
    const revCode2 = body2.revocationCode;

    // Wrong revocation code without cookie -> 403
    const badCodeRes = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}?contributionId=${encodeURIComponent(cid2)}`, {
        method: "DELETE",
        revCode: "uc_rev_wrong000000000000000000000000"
      }),
      env
    );
    assert.equal(badCodeRes.status, 403);

    // Correct one-time revocation code without ANY cookie or token -> 200 & text scrubbed!
    const goodCodeRes = await handleUserContributionRequest(
      makeReq(`https://socratest.alperkaraca.workers.dev${USER_CONTRIBUTION_ENDPOINT}?contributionId=${encodeURIComponent(cid2)}`, {
        method: "DELETE",
        revCode: revCode2
      }),
      env
    );
    assert.equal(goodCodeRes.status, 200);
    const scrubbed2 = await db.prepare("SELECT status, contribution_json FROM sade_user_contributions WHERE contribution_id = ?").bind(cid2).first();
    assert.equal(scrubbed2.status, "revoked");
    assert.ok(!scrubbed2.contribution_json.includes("Gettier"));
  } finally {
    db.cleanup();
  }
});

test("S22.4C-4 (Aşama 6): Promotion gates reject bare explicitApproval:true, automated approvers, and hash mismatches in BOTH 22.4A and 22.4B", () => {
  // 22.4A Corrective Learning Promotion Gate
  const c4a = transitionCandidateStatus(
    buildCorrectiveLearningCandidate({
      event: {
        eventId: "evt_g_1",
        duelId: "duel_g_1",
        turnId: "t1",
        philosopherId: "kant",
        philosopherPersonaVersion: "kant-v2.1",
        userArgument: "Varsayalım ki bir düşünce deneyi kurduk",
        philosopherReply: "Bunu savunduğuna göre çelişiyorsun.",
        userFeedback: "misrepresented",
        feedbackReason: "Varsayımı benimsenmiş görüş sandı.",
        consentGiven: true,
        consentVersion: "1"
      },
      review: {
        reviewId: "rev_g_1",
        verdict: "supported",
        uncertainty: "low",
        engineVersion: "sade-reflective-review-v1.1",
        evidenceQuotes: [{ speaker: "user", quote: "Varsayalım ki bir düşünce deneyi kurduk" }]
      }
    }).candidate,
    "validated",
    { evaluationResult: { passed: true, evaluationHash: "eval_4a_hash" } }
  ).candidate;

  const rep4a = {
    sampleSize: 24,
    baselineAccuracy: 0.72,
    candidateAccuracy: 0.88,
    regressionCount: 0,
    personaSurrenderCount: 0,
    falsePositiveIncrease: 0,
    evaluationHash: "eval_4a_hash"
  };

  // Bare explicitApproval: true MUST FAIL
  const bare4a = evaluatePromotionGate({ candidates: [c4a], evaluationReport: rep4a, explicitApproval: true });
  assert.equal(bare4a.eligible, false);
  assert.ok(bare4a.blockers.includes("human_approval_record_required"));

  // Automated approver ("system") MUST FAIL
  const bot4a = evaluatePromotionGate({
    candidates: [c4a],
    evaluationReport: rep4a,
    explicitApproval: true,
    approvalRecord: {
      approvedBy: "system",
      approvalId: "appr_bot_1",
      approvedAt: "2026-12-12T02:00:00.000Z",
      scope: "corrective_learning_promotion",
      evaluationHash: "eval_4a_hash",
      reviewNote: "Otomatik sistem onayı deneniyor."
    }
  });
  assert.equal(bot4a.eligible, false);
  assert.ok(bot4a.blockers.includes("automated_approver_rejected"));

  // Mismatched evaluationHash MUST FAIL
  const mismatch4a = evaluatePromotionGate({
    candidates: [c4a],
    evaluationReport: rep4a,
    explicitApproval: true,
    approvalRecord: {
      approvedBy: "alper.karaca",
      approvalId: "appr_mis_1",
      approvedAt: "2026-12-12T02:00:00.000Z",
      scope: "corrective_learning_promotion",
      evaluationHash: "wrong_hash",
      reviewNote: "Yanlış değerlendirme hash'i ile onay denemesi."
    }
  });
  assert.equal(mismatch4a.eligible, false);
  assert.ok(mismatch4a.blockers.includes("approval_evaluation_hash_mismatch"));

  // 22.4B User Contribution Promotion Gate
  const c4b = transitionContributionStatus(
    buildUserContributionCandidate({
      topic: "Adalet",
      content: "Fırsat eşitliği ile sonuç eşitliği arasında temel bir kavramsal ayrım vardır.",
      consent: VALID_UC_CONSENT
    }).candidate,
    "validated",
    { evaluationResult: { passed: true, evaluationHash: "eval_4b_hash" } }
  ).candidate;

  const rep4b = {
    sampleSize: 24,
    baselineScore: 0.72,
    candidateScore: 0.85,
    regressionCount: 0,
    privacyViolationCount: 0,
    poisoningLeakCount: 0,
    evaluationHash: "eval_4b_hash"
  };

  // Bare explicitApproval: true MUST FAIL
  const bare4b = evaluateContributionPromotionGate({ candidates: [c4b], evaluationReport: rep4b, explicitApproval: true });
  assert.equal(bare4b.eligible, false);
  assert.ok(bare4b.blockers.includes("human_approval_record_required"));

  // Valid human approvalRecord stages cleanly & rolls back
  const ok4b = createContributionPromotionBundle({
    version: "uc-policy-v1.2",
    previousVersion: "uc-policy-v1.1",
    candidates: [c4b],
    evaluationReport: rep4b,
    explicitApproval: true,
    approvalRecord: {
      approvedBy: "alper.karaca",
      approvalId: "appr_4b_human_1",
      approvedAt: "2026-12-12T02:00:00.000Z",
      scope: "user_contribution_promotion",
      evaluationHash: "eval_4b_hash",
      reviewNote: "İnsan incelemesi ve bağımsız değerlendirme raporu doğrulandı."
    }
  });
  assert.equal(ok4b.ok, true);
  assert.equal(ok4b.bundle.approvalAudit.approvedBy, "alper.karaca");
  const rb4b = rollbackContributionPromotionBundle(ok4b.bundle, { reason: "audit_drill" });
  assert.equal(rb4b.ok, true);
  assert.equal(rb4b.restoredVersion, "uc-policy-v1.1");
});
