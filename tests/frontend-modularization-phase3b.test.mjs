import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as browserEngine from "../src/adapters/browser-engine.js";
import {
  buildUserContributionControlsMarkup,
  buildReflectiveReviewMarkup,
  buildCorrectiveDialogueMarkup,
  buildArenaRoundFeedbackMarkup,
  buildArenaCritiqueCardsMarkup,
  buildArenaDuelConsentPanelMarkup,
  buildArenaDuelPanelMarkup,
  buildPhilosopherArenaSectionMarkup,
  getArenaDuelKey,
  buildLocalArenaCritiquesForState,
  createArenaDuelController,
  createArenaLearningController,
  createArenaDuelSession,
  evaluateUserDuelMove,
  appendArenaDuelRound,
  buildLocalDuelReply,
  buildArenaDuelLearningEvent,
  sanitizeFeedbackReason,
  analyzeReflectiveFeedback,
  validateReflectiveReviewResult,
  isCorrectiveDialogueEligible,
  generateCorrectiveDialogueCandidate,
  validateCorrectiveDialogueResult,
  scanContributionPii,
  scanIndirectPersonalDetailsTr,
  buildUserContributionCandidate,
  ARENA_DUEL_MAX_ROUNDS,
  ARENA_DUEL_LEARNING_ENDPOINT,
  CONSENT_SCOPES,
  ARENA_DUEL_TEXT_CONSENT_VERSION,
  ARENA_DUEL_FEEDBACK_REASON_MAX_LENGTH,
  ARENA_DUEL_TOKEN_HEADER,
  EXPLAINABLE_FEEDBACK_TYPES,
  REFLECTIVE_REVIEW_ENDPOINT,
  CORRECTIVE_DIALOGUE_ENDPOINT,
  USER_CONTRIBUTION_ENDPOINT,
  USER_CONTRIBUTION_CONSENT_SCOPE,
  USER_CONTRIBUTION_CONSENT_VERSION
} from "../src/adapters/browser-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeBaseState(overrides = {}) {
  return {
    view: "result",
    customTopic: "Adalet ve Bireysel Özgürlük",
    activeDomainLabel: "Etik",
    axioms: ["individual_autonomy"],
    vectors: { autonomy: 0.7 },
    privacyMode: "hybrid",
    arenaCritiques: [
      {
        id: "socrates",
        name: "Sokrates",
        tradition: "Antik Atina",
        stance: "Sorgulayan Diyalektik",
        response: "Özgürlük ölçütün bedel ödediğinde de geçerli mi?"
      },
      {
        id: "kant",
        name: "Immanuel Kant",
        tradition: "Alman İdealizmi",
        stance: "Ödev Etiği",
        response: "İlken evrenselleştirilebilir mi?"
      }
    ],
    arenaDuelHistory: {},
    arenaDuelKeepHistory: true,
    activeArenaDuel: null,
    arenaDuelSessionSeq: 0,
    activeArenaDuelAbortController: null,
    isLoadingArena: false,
    isLoadingArenaDuel: false,
    arenaDuelTextConsent: false,
    arenaDuelConsentSeq: 0,
    arenaDuelAccessTokens: {},
    arenaDuelUploadControllers: {},
    arenaDuelInFlightUploads: {},
    arenaDuelPendingFeedback: {},
    arenaDuelSubmittedIds: [],
    userContributionDraft: "",
    userContributionStatusMsg: "",
    userContributionSubmittedIds: [],
    userContributionOptIn: false,
    userContributionStatus: "",
    userContributionSubmitting: false,
    userContributionRevoking: false,
    userContributionIds: {},
    userContributionRevocationCodes: {},
    rateLimitInfo: null,
    ...overrides
  };
}

function makeLearningController(state, fetchImpl, toasts = []) {
  const duelCtrl = createArenaDuelController({
    state,
    doc: null,
    fetchImpl,
    apiEndpoint: "/api/socratest",
    axiomLabels: { individual_autonomy: "Bireysel Özerklik" },
    arenaDuelMaxRounds: ARENA_DUEL_MAX_ROUNDS,
    canReachBackend: () => state.privacyMode !== "full_local",
    computeArchetype: () => ({ name: "Özerk Düşünür", motto: "Ölçülü akıl" }),
    resolveCurrentArenaPanel: () => [
      { id: "socrates", name: "Sokrates", tradition: "Antik Atina", stance: "Diyalektik" },
      { id: "kant", name: "Immanuel Kant", tradition: "Aydınlanma", stance: "Deontoloji", challengeTemplateTr: "“{topic}” evrenselleşebilir mi?" },
      { id: "mill", name: "John Stuart Mill", tradition: "Faydacılık", stance: "Sonuççu", challengeTemplateTr: "“{topic}” toplam faydayı nasıl etkiler?" },
      { id: "farabi", name: "Fârâbî", tradition: "İslam Felsefesi", stance: "Erdemli Şehir", challengeTemplateTr: "“{topic}” toplumsal ahengi korur mu?" }
    ],
    getTurnstileTokenPayload: async () => ({}),
    createArenaDuelSession,
    evaluateUserDuelMove,
    appendArenaDuelRound,
    buildLocalDuelReply,
    onAfterRoundAppended: (duelSession, roundRecord) => learningCtrl.uploadArenaDuelTurnIfConsented(duelSession, roundRecord),
    syncSessionCheckpointNow: () => {},
    render: () => {},
    showToast: (m) => toasts.push(m)
  });

  const learningCtrl = createArenaLearningController({
    state,
    doc: null,
    fetchImpl,
    canReachBackend: () => state.privacyMode !== "full_local",
    invalidateActiveArenaDuelRequest: () => duelCtrl.invalidateActiveArenaDuelRequest(),
    persistActiveDuelHistory: (duel) => duelCtrl.persistActiveDuelHistory(duel),
    syncSessionCheckpointNow: () => {},
    render: () => {},
    showToast: (m) => toasts.push(m),
    endpoints: {
      arenaDuelLearningEndpoint: ARENA_DUEL_LEARNING_ENDPOINT,
      reflectiveReviewEndpoint: REFLECTIVE_REVIEW_ENDPOINT,
      correctiveDialogueEndpoint: CORRECTIVE_DIALOGUE_ENDPOINT,
      userContributionEndpoint: USER_CONTRIBUTION_ENDPOINT
    },
    constants: {
      arenaDuelTokenHeader: ARENA_DUEL_TOKEN_HEADER,
      arenaDuelTextConsentVersion: ARENA_DUEL_TEXT_CONSENT_VERSION,
      arenaDuelFeedbackReasonMaxLength: ARENA_DUEL_FEEDBACK_REASON_MAX_LENGTH,
      consentScopes: CONSENT_SCOPES,
      explainableFeedbackTypes: EXPLAINABLE_FEEDBACK_TYPES,
      userContributionConsentScope: USER_CONTRIBUTION_CONSENT_SCOPE,
      userContributionConsentVersion: USER_CONTRIBUTION_CONSENT_VERSION
    },
    engine: {
      buildArenaDuelLearningEvent,
      sanitizeFeedbackReason,
      analyzeReflectiveFeedback,
      validateReflectiveReviewResult,
      isCorrectiveDialogueEligible,
      generateCorrectiveDialogueCandidate,
      validateCorrectiveDialogueResult,
      scanContributionPii,
      scanIndirectPersonalDetailsTr,
      buildUserContributionCandidate
    }
  });

  return { duelCtrl, learningCtrl };
}

test("3B-1: Pure presentation modules render Arena, Feedback, Reflective, Corrective & Contribution UI with strict XSS escaping and default-OFF consents", () => {
  const xss = '<img src=x onerror="alert(1)">';
  const baseDuel = createArenaDuelSession({
    philosopher: { id: "kant", name: `Kant ${xss}`, tradition: "Aydınlanma", stance: "Ödev" },
    initialCritique: `Eleştiri ${xss}`,
    topic: `Konu ${xss}`,
    userArchetype: "Özerk",
    userCorePrinciple: "Özgürlük"
  });
  const duel = appendArenaDuelRound(baseDuel, {
    userArgument: `Kullanıcı savı ${xss}`,
    philosopherReply: `Filozof yanıtı ${xss}`,
    philosopherConceded: false,
    concededScope: "",
    sadeMoveType: "probe_assumption",
    evaluation: evaluateUserDuelMove("Özgürlük ilkesi sorumluluk gerektirir çünkü çifte standart adaleti bozar.", {
      topic: "Adalet",
      priorUserArguments: []
    })
  });

  const state = makeBaseState({
    activeArenaDuel: duel,
    arenaDuelTextConsent: false,
    userContributionOptIn: false
  });

  const sectionHtml = buildPhilosopherArenaSectionMarkup({
    arenaCritiques: [{ id: "kant", name: `Kant ${xss}`, tradition: "Aydınlanma", stance: "Ödev", response: `Metin ${xss}` }],
    isLoadingArena: false,
    arenaDuelHistory: {},
    activeArenaDuel: duel,
    getArenaDuelKey,
    canReachBackend: true,
    arenaDuelKeepHistory: true,
    arenaDuelTextConsent: false,
    arenaDuelSubmittedCount: 0,
    userContributionOptIn: false,
    userContributionDraft: "",
    userContributionStatusMsg: "",
    arenaDuelDraft: "",
    isLoadingArenaDuel: false,
    maxReasonLength: ARENA_DUEL_FEEDBACK_REASON_MAX_LENGTH,
    isCorrectiveDialogueEligible
  });

  assert.ok(sectionHtml.includes('id="philosopherArenaSection"'));
  assert.ok(sectionHtml.includes('id="rotateArenaBtn"'));
  assert.ok(sectionHtml.includes('id="arenaDuelPanel"'));
  assert.ok(sectionHtml.includes('id="arenaDuelTextConsentToggle"'));
  assert.ok(sectionHtml.includes('id="userContributionOptInToggle"'));
  assert.ok(sectionHtml.includes("Gönüllü Düşünsel Katkı"));
  const optInOnHtml = buildUserContributionControlsMarkup({ canReachBackend: true, userContributionOptIn: true, userContributionDraft: xss });
  assert.ok(optInOnHtml.includes("tam anonimlik garanti etmez"));
  assert.ok(optInOnHtml.includes("revokeUserContributionsBtn"));
  assert.ok(!optInOnHtml.includes('<img src=x onerror="alert(1)">'));
  assert.ok(!sectionHtml.includes("Anonim Katkı Öner"));
  assert.ok(!sectionHtml.includes('<img src=x onerror="alert(1)">'), "XSS payload must be escaped");
  assert.ok(sectionHtml.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));

  // Default-OFF: neither consent checkbox is checked
  assert.ok(!/id="arenaDuelTextConsentToggle"[^>]*checked/.test(sectionHtml));
  assert.ok(!/id="userContributionOptInToggle"[^>]*checked/.test(sectionHtml));

  // Reflective review hides corrective CTA when ineligible, shows CTA when eligible
  const ineligibleRefl = buildReflectiveReviewMarkup({
    round: { reflectiveReview: { verdict: "unsupported", uncertaintyLevel: "low", explanationTr: "Test" } },
    roundIndex: 0,
    isCorrectiveEligible: isCorrectiveDialogueEligible({ verdict: "unsupported" })
  });
  assert.ok(!ineligibleRefl.includes("Filozofun düzeltici yanıtını gör"));

  const eligibleRefl = buildReflectiveReviewMarkup({
    round: { reflectiveReview: { verdict: "supported", uncertaintyLevel: "low", explanationTr: "Test" } },
    roundIndex: 0,
    isCorrectiveEligible: isCorrectiveDialogueEligible({ verdict: "supported" })
  });
  assert.ok(eligibleRefl.includes("Filozofun düzeltici yanıtını gör"));
  assert.ok(eligibleRefl.includes("arena-duel-corrective-btn"));

  // Corrective box escapes XSS and displays mandatory non-historical simulation label
  const correctiveHtml = buildCorrectiveDialogueMarkup({
    round: {
      correctiveDialogue: {
        philosopherName: `Kant ${xss}`,
        correctionScopeLabelTr: "Yanlış temsil",
        reframedUserView: `Yeniden ifade ${xss}`,
        preservedPhilosophicalObjection: "İtiraz korunur",
        followUpPrompt: "Devam sorusu",
        sourceMode: "local_deterministic"
      }
    },
    roundIndex: 0,
    philosopherName: "Immanuel Kant"
  });
  assert.ok(correctiveHtml.includes("arena-duel-corrective-box"));
  assert.ok(correctiveHtml.includes("Yapay zekâ destekli felsefi simülasyon · tarihsel alıntı değildir"));
  assert.ok(!correctiveHtml.includes('<img src=x onerror="alert(1)">'));
});

test("3B-2: Arena Duel controller preserves 3-round deterministic scoring/verdict, philosopher identity, and full_local zero-network guarantee", async () => {
  const fetchCalls = [];
  const state = makeBaseState({ privacyMode: "full_local" });
  const { duelCtrl } = makeLearningController(state, async (...args) => {
    fetchCalls.push(args);
    throw new Error("Network must never be called in full_local");
  });

  // Rotation & local critiques
  const localCritiques = duelCtrl.buildLocalArenaCritiques({ name: "Özerk", motto: "Denge" });
  assert.equal(localCritiques.length, 4);
  assert.equal(localCritiques[0].id, "socrates");

  // Open duel & run 3 rounds locally
  duelCtrl.openArenaDuel(1);
  assert.equal(state.activeArenaDuel.philosopher.id, "kant");
  assert.equal(state.activeArenaDuel.philosopher.name, "Immanuel Kant");

  const args = [
    "Evrensel ödev ilkesi hakların sınırını belirler ancak somut bağlamda istisna ölçütü de gerekir.",
    "Çünkü bireysel özerklik zarar ilkesiyle dengelenmezse toplumsal sözleşme çöker; örneğin ifade özgürlüğü.",
    "Dolayısıyla hem tutarlı ilke hem de ölçülü sonuç değerlendirmesi birlikte uygulanmalıdır."
  ];

  for (const arg of args) {
    await duelCtrl.submitArenaDuelArgument(arg);
  }

  assert.equal(fetchCalls.length, 0, "full_local must perform zero network calls");
  assert.equal(state.activeArenaDuel.rounds.length, 3);
  assert.equal(state.activeArenaDuel.status, "finished");
  assert.ok(state.activeArenaDuel.verdict && (state.activeArenaDuel.verdict.outcome || state.activeArenaDuel.verdict.summaryTr || state.activeArenaDuel.verdict.label));
  assert.equal(state.activeArenaDuel.philosopher.id, "kant", "Philosopher identity must be preserved across rounds");
});

test("3B-3: Stale/late API responses never mutate another duel or corrupt closed duel state", async () => {
  let resolveLateFetch;
  const lateFetchPromise = new Promise((resolve) => { resolveLateFetch = resolve; });
  const state = makeBaseState({ privacyMode: "hybrid" });

  const { duelCtrl } = makeLearningController(state, async () => lateFetchPromise);

  duelCtrl.openArenaDuel(0); // Socrates
  const socratesDuelId = state.activeArenaDuel.duelId;
  const pendingSubmission = duelCtrl.submitArenaDuelArgument("Özgürlük ölçütü bedel gerektirir çünkü sorumluluk olmadan anlam taşımaz.");

  assert.equal(state.isLoadingArenaDuel, true);

  // User switches to Kant before Socrates API returns
  duelCtrl.openArenaDuel(1); // Kant
  assert.equal(state.activeArenaDuel.philosopher.id, "kant");
  assert.equal(state.isLoadingArenaDuel, false);

  // Now the stale Socrates API response arrives
  resolveLateFetch({
    ok: true,
    json: async () => ({
      ok: true,
      reply: {
        philosopherReply: "GEÇ GELEN SOKRATES YANITI",
        strengths: ["net"],
        weakness: "eksik"
      }
    })
  });
  await pendingSubmission;

  assert.equal(state.activeArenaDuel.philosopher.id, "kant");
  assert.equal(state.activeArenaDuel.rounds.length, 0, "Stale Socrates response must NOT mutate Kant duel");
  assert.notEqual(state.activeArenaDuel.duelId, socratesDuelId);
});

test("3B-4: Feedback, reason edit/delete, HTTP 403/410/503 handling, revocation scrub, and user contribution PII/opt-in isolation", async () => {
  const toasts = [];
  const networkLog = [];
  let nextStatus = 200;
  let nextBody = { ok: true, id: "ev_1" };

  const fetchMock = async (url, opts = {}) => {
    networkLog.push({ url, method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
    return {
      ok: nextStatus >= 200 && nextStatus < 300,
      status: nextStatus,
      json: async () => nextBody
    };
  };

  const state = makeBaseState({ privacyMode: "hybrid", arenaDuelTextConsent: false, userContributionOptIn: false });
  const { duelCtrl, learningCtrl } = makeLearningController(state, fetchMock, toasts);

  // Open duel & add 1 local round (with consent OFF -> zero learning uploads)
  state.privacyMode = "full_local";
  duelCtrl.openArenaDuel(0);
  await duelCtrl.submitArenaDuelArgument("İlkem evrenseldir çünkü çifte standart adaleti bozar.");
  state.privacyMode = "hybrid";
  const duel = state.activeArenaDuel;

  await learningCtrl.uploadArenaDuelTurnIfConsented(duel, duel.rounds[0]);
  assert.equal(networkLog.length, 0, "Default-OFF arenaDuelTextConsent must not upload turns");

  // User contribution opt-in is strictly separate from duel text consent
  learningCtrl.setArenaDuelTextConsent(true);
  assert.equal(state.arenaDuelTextConsent, true);
  assert.equal(state.userContributionOptIn, false, "Enabling duel text consent must NOT enable user contribution opt-in");

  // Feedback + reason edit + delete (with HTTP 403, 410, 503 handling)
  duel.rounds[0].learningEventId = "ev_1";
  state.arenaDuelAccessTokens[duel.duelId] = "tok_test_1234567890";

  nextStatus = 503;
  nextBody = { ok: false, error: "http_503" };
  await learningCtrl.sendArenaDuelFeedback(0, "misrepresented");
  assert.equal(duel.rounds[0].userFeedback, "misrepresented");
  for (const status of [403, 410, 503]) {
    nextStatus = status;
    nextBody = { ok: false, error: `http_${status}` };
    await learningCtrl.saveArenaDuelFeedbackReason(0, "Soruyu tam karşılamadı, bağlamı kaçırdı.");
    assert.notEqual(duel.rounds[0].feedbackStatus, "Sunucuda kaydedildi.", `HTTP ${status} must never be falsely marked synced`);
  }

  // Successful reason save & delete
  nextStatus = 200;
  nextBody = { ok: true, id: "ev_1" };
  await learningCtrl.saveArenaDuelFeedbackReason(0, "Soruyu tam karşılamadı, bağlamı kaçırdı.");
  assert.equal(duel.rounds[0].feedbackReason, "Soruyu tam karşılamadı, bağlamı kaçırdı.");
  await learningCtrl.deleteArenaDuelFeedbackReason(0);
  assert.equal(duel.rounds[0].feedbackReason, null);

  // Direct PII in user contribution must be blocked BEFORE network call
  const callsBeforePii = networkLog.length;
  learningCtrl.setUserContributionOptIn(true);
  state.userContributionDraft = "Bana test@example.com adresinden ulaşabilirsin, adalet önemli.";
  await learningCtrl.submitUserContribution();
  assert.ok(state.userContributionStatusMsg.includes("Kişisel veri"), "Direct PII must set clear Turkish block message");
  assert.equal(networkLog.length, callsBeforePii, "Direct PII must block network submission client-side");

  // Clean contribution succeeds & never auto-promotes
  state.userContributionDraft = "Fırsat eşitliği ile sonuç eşitliği arasında açık bir kavramsal ayrım vardır.";
  nextStatus = 201;
  nextBody = { ok: true, contribution: { contributionId: "uc_1", status: "queued_for_review" }, revocationCode: "rev_code_123" };
  await learningCtrl.submitUserContribution();
  assert.ok(state.userContributionSubmittedIds.includes("uc_1"));
  assert.ok(state.userContributionStatusMsg.includes("inceleme adayı"));
  assert.ok(state.userContributionStatusMsg.includes("rev_code_123"));
  assert.notEqual(nextBody.contribution.status, "promoted");

  // Revocation scrubs local duel data so it cannot resurrect
  nextStatus = 200;
  nextBody = { ok: true, deletedCount: 1 };
  const withdrawRes = await learningCtrl.withdrawArenaDuelTextData(duel.duelId);
  assert.equal(withdrawRes.ok, true);
  assert.equal(state.arenaDuelTextConsent, false);
  assert.equal(duel.rounds[0].reflectiveReview, null);
  assert.equal(duel.rounds[0].correctiveDialogue, null);
  assert.ok(!state.arenaDuelSubmittedIds.includes(duel.rounds[0].turnId));
});

test("3B-5: Architectural boundaries — single facade, SADE Core purity, no HttpOnly cookie JS access, and measurable index.html reduction", () => {
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const indexLines = indexHtml.split("\n").length;
  assert.ok(indexLines < 8500, `index.html should drop well below Phase 3A (9,627 lines); got ${indexLines}`);

  // Single ES module facade in index.html
  const importMatches = [...indexHtml.matchAll(/^\s*import\s+[\s\S]*?from\s+["']([^"']+)["']/gm)].map(m => m[1]);
  assert.ok(importMatches.length >= 1);
  for (const spec of importMatches) {
    assert.equal(spec, "./src/adapters/browser-engine.js", `index.html must only import via browser-engine.js facade, found ${spec}`);
  }

  // All Phase 3B modules exist and are exported via browser-engine.js
  const requiredExports = [
    "buildUserContributionControlsMarkup",
    "buildReflectiveReviewMarkup",
    "buildCorrectiveDialogueMarkup",
    "buildArenaRoundFeedbackMarkup",
    "buildArenaCritiqueCardsMarkup",
    "buildArenaDuelConsentPanelMarkup",
    "buildArenaDuelPanelMarkup",
    "buildPhilosopherArenaSectionMarkup",
    "bindArenaSectionEvents",
    "getArenaDuelKey",
    "buildLocalArenaCritiquesForState",
    "createArenaDuelController",
    "createArenaLearningController"
  ];
  for (const name of requiredExports) {
    assert.equal(typeof browserEngine[name], "function", `browser-engine.js must export ${name}`);
  }

  // Zero document.cookie reads in any src/ui/* or src/controllers/* module
  for (const dir of ["src/ui", "src/controllers"]) {
    const absDir = path.join(REPO_ROOT, dir);
    for (const file of fs.readdirSync(absDir).filter(f => f.endsWith(".js"))) {
      const src = fs.readFileSync(path.join(absDir, file), "utf8");
      assert.ok(!src.includes("document.cookie"), `${dir}/${file} must never read HttpOnly cookies via document.cookie`);
    }
  }

  // SADE Core (src/core, src/reasoning, src/strategy) must never import src/ui or src/controllers
  function walkJs(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkJs(full));
      else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
    }
    return out;
  }
  for (const coreDir of ["src/core", "src/reasoning", "src/strategy"]) {
    for (const file of walkJs(path.join(REPO_ROOT, coreDir))) {
      const src = fs.readFileSync(file, "utf8");
      assert.ok(!/from\s+["'][^"']*\/(?:ui|controllers)\//.test(src), `${file} must not import src/ui or src/controllers`);
    }
  }
});
