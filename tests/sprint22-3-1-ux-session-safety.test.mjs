import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createBrowserSadeAdapter, buildPropositionDraft } from "../src/adapters/browser-engine.js";
import { createArenaDuelSession, appendArenaDuelRound, computeArenaDuelVerdict } from "../src/experience/arena-duel.js";
import path from "node:path";

import {
  SESSION_CHECKPOINT_SCHEMA_VERSION,
  SESSION_CHECKPOINT_SESSION_KEY,
  SESSION_CHECKPOINT_PERSISTENT_KEY,
  SESSION_CHECKPOINT_MAX_AGE_MS,
  evaluateNavigationGuard,
  buildSessionCheckpoint,
  validateSessionCheckpoint,
  saveSessionCheckpoint,
  loadSessionCheckpoint,
  clearSessionCheckpoint,
  describeCheckpointSummaryTr
} from "../src/experience/session-safety.js";

import * as browserEngine from "../src/adapters/browser-engine.js";

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const INDEX_HTML = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
const STYLES_CSS = fs.existsSync(path.join(REPO_ROOT, "styles/socratest.css"))
  ? fs.readFileSync(path.join(REPO_ROOT, "styles/socratest.css"), "utf8")
  : "";
const INDEX_AND_STYLES = INDEX_HTML + "\n" + STYLES_CSS;

function createMemoryStorage({ throwOnSet = false, corruptOnRead = false } = {}) {
  const store = new Map();
  return {
    getItem(k) {
      if (corruptOnRead && store.has(k)) return "{not-valid-json";
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      if (throwOnSet) throw new Error("QuotaExceededError");
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    _map: store
  };
}

test("1. Welcome screen and safely completed result screen do not trigger unnecessary navigation warnings", () => {
  const welcomeGuard = evaluateNavigationGuard({ view: "welcome", transcript: [] });
  assert.equal(welcomeGuard.shouldWarn, false);

  const completedResultGuard = evaluateNavigationGuard({
    view: "result",
    transcript: [{ stage: 1, q: "Soru", a: "Yanıt" }],
    activeArenaDuel: null,
    isLoading: false,
    unsavedDraftText: ""
  });
  assert.equal(completedResultGuard.shouldWarn, false);
});

test("2. Active dialogue in progress triggers navigation guard with Turkish explanation", () => {
  const guard = evaluateNavigationGuard({
    view: "dialogue",
    stage: 2,
    transcript: [{ stage: 1, q: "Özgürlük nedir?", a: "Seçim yapabilmektir." }],
    isLoading: false
  });
  assert.equal(guard.shouldWarn, true);
  assert.ok(guard.reasonTr && guard.reasonTr.length > 10);
  assert.ok(guard.detailTr && guard.detailTr.length > 10);
});

test("3. Active Arena Duel (<3 rounds) warns; completed 3-round duel with no draft or loading does not warn", () => {
  const midDuelGuard = evaluateNavigationGuard({
    view: "result",
    activeArenaDuel: {
      duelId: "duel_1",
      philosopher: { id: "socrates", name: "Sokrates" },
      rounds: [{ round: 1, userReply: "Tezim bu", philosopherReply: "Peki ya şu?" }],
      isLoading: false
    }
  });
  assert.equal(midDuelGuard.shouldWarn, true);

  const finishedDuelGuard = evaluateNavigationGuard({
    view: "result",
    activeArenaDuel: {
      duelId: "duel_1",
      philosopher: { id: "socrates", name: "Sokrates" },
      rounds: [
        { round: 1, userReply: "1", philosopherReply: "A" },
        { round: 2, userReply: "2", philosopherReply: "B" },
        { round: 3, userReply: "3", philosopherReply: "C" }
      ],
      isLoading: false
    },
    unsavedDraftText: ""
  });
  assert.equal(finishedDuelGuard.shouldWarn, false);
});

test("4. Unsaved draft text triggers navigation guard even on welcome or completed result", () => {
  const draftGuard = evaluateNavigationGuard({
    view: "result",
    activeArenaDuel: null,
    unsavedDraftText: "Henüz göndermediğim uzun bir felsefi itiraz..."
  });
  assert.equal(draftGuard.shouldWarn, true);
});

test("5. In-flight request (dialogue loading, duel loading, reflective review or corrective dialogue loading) triggers guard", () => {
  assert.equal(evaluateNavigationGuard({ view: "dialogue", isLoading: true }).shouldWarn, true);
  assert.equal(
    evaluateNavigationGuard({
      view: "result",
      activeArenaDuel: { duelId: "d1", rounds: [], isLoading: true }
    }).shouldWarn,
    true
  );
  assert.equal(
    evaluateNavigationGuard({
      view: "result",
      activeArenaDuel: {
        duelId: "d1",
        rounds: [
          { round: 1, reflectiveReviewLoading: false },
          { round: 2, correctiveDialogueLoading: true },
          { round: 3 }
        ]
      }
    }).shouldWarn,
    true
  );
});

test("6. saveSessionCheckpoint verifies read-back and loadSessionCheckpoint restores accurately", () => {
  const storage = createMemoryStorage();
  const sampleState = {
    view: "dialogue",
    stage: 2,
    dialogueMode: "classic",
    activeDomainLabel: "Etik",
    openingTopicLabel: "Adalet ve Ödev",
    transcript: [
      { stage: 1, q: "Adalet nedir?", a: "Herkese hakkını vermektir." }
    ],
    axioms: ["deontology"],
    vectors: { ethics: 2, epistemology: 1 }
  };

  const saved = saveSessionCheckpoint(storage, sampleState, SESSION_CHECKPOINT_PERSISTENT_KEY, {
    storageScope: "persistent"
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.verified, true);

  const loaded = loadSessionCheckpoint(storage, SESSION_CHECKPOINT_PERSISTENT_KEY);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.checkpoint.schemaVersion, SESSION_CHECKPOINT_SCHEMA_VERSION);
  assert.equal(loaded.checkpoint.payload.stage, 2);
  assert.equal(loaded.checkpoint.payload.transcript.length, 1);
  assert.equal(loaded.checkpoint.payload.transcript[0].a, "Herkese hakkını vermektir.");

  const summary = describeCheckpointSummaryTr(loaded.checkpoint);
  assert.ok(summary.includes("Adalet") || summary.includes("Etik") || summary.includes("2"));
});

test("7. Storage write error or read-back mismatch never falsely claims saved", () => {
  const failingStorage = createMemoryStorage({ throwOnSet: true });
  const res1 = saveSessionCheckpoint(failingStorage, { view: "dialogue", stage: 1 }, SESSION_CHECKPOINT_PERSISTENT_KEY);
  assert.equal(res1.ok, false);
  assert.equal(res1.verified, false);

  const corruptStorage = createMemoryStorage({ corruptOnRead: true });
  const res2 = saveSessionCheckpoint(corruptStorage, { view: "dialogue", stage: 1 }, SESSION_CHECKPOINT_PERSISTENT_KEY);
  assert.equal(res2.ok, false);
  assert.equal(res2.verified, false);
});

test("8. Multi-turn Arena Duel with Reflective Review and Corrective Dialogue round-trips cleanly", () => {
  const storage = createMemoryStorage();
  const stateWithCorrective = {
    view: "result",
    stage: 3,
    transcript: [
      { stage: 1, q: "Q1", a: "A1" },
      { stage: 2, q: "Q2", a: "A2" },
      { stage: 3, q: "Q3", a: "A3" }
    ],
    activeArenaDuel: {
      duelId: "duel_s223",
      philosopher: { id: "kant", name: "Immanuel Kant", tradition: "Deontoloji" },
      rounds: [
        {
          round: 1,
          turnId: "turn_1",
          userReply: "Ödev yalnızca sonuçla ölçülmez.",
          philosopherReply: "Sonuçları tamamen yok saydığını iddia ediyorsun.",
          userFeedback: "misread_my_claim",
          feedbackReason: "Sonuçları tamamen yok saymadım, yalnızca ölçüt değildir dedim.",
          reflectiveReview: { verdict: "supported_misreading", confidence: 0.88 },
          correctiveDialogue: {
            correctionTextTr: "Haklısın, sonuçları tamamen dışladığını söylemem fazla geniş bir yorumdu; ancak ödevin temeli yine de koşulsuz buyrukta kalır.",
            personaPreserved: true
          }
        }
      ]
    }
  };

  const saved = saveSessionCheckpoint(storage, stateWithCorrective, SESSION_CHECKPOINT_SESSION_KEY);
  assert.equal(saved.ok, true);
  const loaded = loadSessionCheckpoint(storage, SESSION_CHECKPOINT_SESSION_KEY);
  assert.equal(loaded.ok, true);
  const round1 = loaded.checkpoint.payload.activeArenaDuel.rounds[0];
  assert.equal(round1.reflectiveReview.verdict, "supported_misreading");
  assert.equal(round1.correctiveDialogue.personaPreserved, true);
  assert.ok(round1.correctiveDialogue.correctionTextTr.includes("koşulsuz buyruk"));
});

test("9. Deleted or withdrawn feedback is never resurrected from a resynced checkpoint", () => {
  const storage = createMemoryStorage();
  const initialState = {
    view: "result",
    activeArenaDuel: {
      duelId: "duel_del",
      philosopher: { id: "socrates", name: "Sokrates" },
      rounds: [
        {
          round: 1,
          turnId: "t1",
          userFeedback: "misread_my_claim",
          feedbackReason: "Beni yanlış anladın.",
          reflectiveReview: { verdict: "supported_misreading" },
          correctiveDialogue: { correctionTextTr: "Düzeltme metni" }
        }
      ]
    }
  };
  saveSessionCheckpoint(storage, initialState, SESSION_CHECKPOINT_PERSISTENT_KEY);

  // User deletes/withdraws feedback and app resyncs checkpoint
  initialState.activeArenaDuel.rounds[0].userFeedback = null;
  initialState.activeArenaDuel.rounds[0].feedbackReason = null;
  initialState.activeArenaDuel.rounds[0].reflectiveReview = null;
  initialState.activeArenaDuel.rounds[0].correctiveDialogue = null;
  saveSessionCheckpoint(storage, initialState, SESSION_CHECKPOINT_PERSISTENT_KEY);

  const loaded = loadSessionCheckpoint(storage, SESSION_CHECKPOINT_PERSISTENT_KEY);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.checkpoint.payload.activeArenaDuel.rounds[0].userFeedback, null);
  assert.equal(loaded.checkpoint.payload.activeArenaDuel.rounds[0].feedbackReason, null);
  assert.equal(loaded.checkpoint.payload.activeArenaDuel.rounds[0].reflectiveReview, null);
  assert.equal(loaded.checkpoint.payload.activeArenaDuel.rounds[0].correctiveDialogue, null);
});

test("10. Checkpoint strips secrets/tokens and NEVER grants cloud learning or training consent", () => {
  const dirtyState = {
    view: "dialogue",
    stage: 2,
    apiKey: "sk-secret-123",
    authorization: "Bearer xyz",
    clientDuelToken: "tok_abc",
    turnstileToken: "cf_turnstile_999",
    arenaDuelTextConsent: true,
    followUpLearningRequested: true,
    transcript: [{ stage: 1, q: "Soru", a: "Yanıt", secret: "must-strip" }]
  };
  const cp = buildSessionCheckpoint(dirtyState);
  const serialized = JSON.stringify(cp);
  assert.equal(serialized.includes("sk-secret-123"), false);
  assert.equal(serialized.includes("Bearer xyz"), false);
  assert.equal(serialized.includes("tok_abc"), false);
  assert.equal(serialized.includes("cf_turnstile_999"), false);
  assert.equal(serialized.includes("must-strip"), false);
  assert.equal(cp.arenaDuelTextConsent, undefined);
  assert.equal(cp.followUpLearningRequested, undefined);
  const RECOVERY_CTRL_JS = fs.readFileSync(path.join(REPO_ROOT, "src/controllers/session-recovery-controller.js"), "utf8");
  assert.ok((INDEX_HTML + "\n" + RECOVERY_CTRL_JS).includes("state.arenaDuelTextConsent = false;"));
  assert.ok((INDEX_HTML + "\n" + RECOVERY_CTRL_JS).includes("state.followUpLearningRequested = false;"));
});

test("11. Corrupt, tampered, legacy-schema, secret-bearing, or expired checkpoints are rejected and auto-cleaned", () => {
  const storage = createMemoryStorage();

  // Corrupt JSON
  storage.setItem(SESSION_CHECKPOINT_SESSION_KEY, "{broken");
  const r1 = loadSessionCheckpoint(storage, SESSION_CHECKPOINT_SESSION_KEY);
  assert.equal(r1.ok, false);
  assert.equal(storage.getItem(SESSION_CHECKPOINT_SESSION_KEY), null);

  // Tampered checksum
  const valid = buildSessionCheckpoint({ view: "dialogue", stage: 2, transcript: [{ stage: 1, q: "Q", a: "A" }] });
  const tampered = { ...valid, payload: { ...valid.payload, stage: 99 } };
  storage.setItem(SESSION_CHECKPOINT_SESSION_KEY, JSON.stringify(tampered));
  const r2 = loadSessionCheckpoint(storage, SESSION_CHECKPOINT_SESSION_KEY);
  assert.equal(r2.ok, false);
  assert.equal(storage.getItem(SESSION_CHECKPOINT_SESSION_KEY), null);

  // Legacy schema
  const legacy = { ...valid, schemaVersion: "v0-old" };
  assert.equal(validateSessionCheckpoint(legacy).ok, false);

  // Expired (> 7 days)
  const expiredNow = Date.now() + SESSION_CHECKPOINT_MAX_AGE_MS + 60_000;
  assert.equal(validateSessionCheckpoint(valid, expiredNow).ok, false);

  // Clear helper
  saveSessionCheckpoint(storage, { view: "dialogue", stage: 1 }, SESSION_CHECKPOINT_SESSION_KEY);
  clearSessionCheckpoint(storage, SESSION_CHECKPOINT_SESSION_KEY);
  assert.equal(storage.getItem(SESSION_CHECKPOINT_SESSION_KEY), null);
});

test("12. Sticky navbar root-cause fix: overflow-x: clip on html/body, sticky header (not fixed), scroll shadow", () => {
  assert.equal(INDEX_HTML.includes("overflow-x-hidden"), false, "body must not use overflow-x-hidden which breaks position: sticky");
  assert.equal(/html,\s*body\s*\{[^}]*overflow-x:\s*hidden/.test(INDEX_AND_STYLES), false, "html, body must not use overflow-x: hidden");
  assert.ok(INDEX_AND_STYLES.includes("overflow-x: clip;"), "CSS must use overflow-x: clip");
  assert.ok(INDEX_HTML.includes("overflow-x-clip"), "body class must use overflow-x-clip");
  assert.ok(INDEX_HTML.includes('id="siteHeader" class="site-header sticky top-0 z-30'), "header must remain position: sticky top-0 z-30");
  assert.ok(INDEX_AND_STYLES.includes("header.site-header.is-scrolled"), "sticky header must define subtle scroll shadow");
});

test("13. Single-row desktop navbar and preserved mobile menu (<640px)", () => {
  assert.ok(INDEX_HTML.includes('class="site-header-inner max-w-6xl'), "header inner container widened for desktop single-row layout");
  assert.ok(INDEX_HTML.includes('id="appMain" class="max-w-3xl'), "main reading column remains compact max-w-3xl");
  assert.ok(INDEX_HTML.includes('<nav class="flex min-w-0 flex-nowrap items-center justify-end'), "desktop nav uses flex-nowrap");
  assert.ok(INDEX_HTML.includes('id="mobileNavMenu" class="sm:hidden hidden'), "mobile menu (<640px) preserved");
  assert.ok(INDEX_HTML.includes('id="openHistoryBtn"') && INDEX_HTML.includes('<span class="hidden md:inline">Arşiv</span>'), "Archive label uses responsive md:inline breakpoint");
});

test("14. Unified accessible Navigation Guard modal, popstate/beforeunload wiring, and Welcome recovery banner", () => {
  assert.ok(INDEX_HTML.includes('id="navGuardModal"'));
  assert.ok(INDEX_HTML.includes('role="dialog" aria-modal="true" aria-labelledby="navGuardTitle" aria-describedby="navGuardDesc"'));
  assert.ok(INDEX_HTML.includes("Diyaloğa devam et"));
  assert.ok(INDEX_HTML.includes("Kaydet ve ayrıl"));
  assert.ok(INDEX_HTML.includes("Kaydetmeden ayrıl"));
  const RECOVERY_VIEW_JS = fs.readFileSync(path.join(REPO_ROOT, "src/ui/session-recovery-view.js"), "utf8");
  const NAV_GUARD_JS = fs.readFileSync(path.join(REPO_ROOT, "src/controllers/navigation-guard-controller.js"), "utf8");
  const BOOTSTRAP_JS = fs.readFileSync(path.join(REPO_ROOT, "src/adapters/browser-bootstrap.js"), "utf8");
  const PHASE4C_COMBINED = [INDEX_HTML, RECOVERY_VIEW_JS, NAV_GUARD_JS, BOOTSTRAP_JS].join("\n");
  assert.ok(PHASE4C_COMBINED.includes("Yarım kalan düşünsel yolculuğun bulundu. Devam etmek ister misin?"));
  assert.ok(PHASE4C_COMBINED.includes('requestSafeNavigationToHome({ trigger: "brandHomeBtn" })'));
  assert.ok(PHASE4C_COMBINED.includes('requestSafeNavigationToHome({ trigger: "backHomeBtn" })'));
  assert.ok(/\b(?:window|win)\.addEventListener\(["']popstate["']/.test(PHASE4C_COMBINED));
  assert.ok(/\b(?:window|win)\.addEventListener\(["']beforeunload["'],\s*handleBeforeUnloadEvent\)/.test(PHASE4C_COMBINED));
  assert.ok(/\b(?:window|win)\.removeEventListener\(["']beforeunload["'],\s*handleBeforeUnloadEvent\)/.test(PHASE4C_COMBINED));
});

test("15. browser-engine.js re-exports all session-safety helpers cleanly", () => {
  const expected = [
    "SESSION_CHECKPOINT_SCHEMA_VERSION",
    "SESSION_CHECKPOINT_SESSION_KEY",
    "SESSION_CHECKPOINT_PERSISTENT_KEY",
    "evaluateNavigationGuard",
    "buildSessionCheckpoint",
    "validateSessionCheckpoint",
    "saveSessionCheckpoint",
    "loadSessionCheckpoint",
    "clearSessionCheckpoint",
    "describeCheckpointSummaryTr"
  ];
  for (const name of expected) {
    assert.ok(name in browserEngine, `browser-engine.js must export ${name}`);
  }
});


// =============================================================================
// SPRINT 22.3.1 CLOSURE — SESSION RECOVERY INTEGRITY TESTS (16–21)
// =============================================================================

test("16. Full SADE symbolic snapshot round-trip produces identical inferences after reload", () => {
  const storage = createMemoryStorage();
  const d1 = buildPropositionDraft("Adalet eşitliktir.");
  const d2 = buildPropositionDraft("Eşitlik özgürlüktür.");
  const d3 = buildPropositionDraft("Adalet özgürlük değildir.");

  // Continuous (un-reloaded) control session
  const control = createBrowserSadeAdapter();
  control.accept(d1, "Adalet eşitliktir.", "user");
  control.accept(d2, "Eşitlik özgürlüktür.", "user");

  // Checkpointed session up to stage 2
  const preReload = createBrowserSadeAdapter();
  preReload.accept(d1, "Adalet eşitliktir.", "user");
  preReload.accept(d2, "Eşitlik özgürlüktür.", "user");

  const saved = saveSessionCheckpoint(storage, {
    view: "dialogue",
    dialogueId: "dlg_sade_integrity_01",
    stage: 3,
    maxSteps: 5,
    activeDomainLabel: "Adalet ve Özgürlük",
    axiomSources: { egalitarian: { stage: 1, quote: "Adalet eşitliktir." } },
    confirmedPropositions: preReload.analyze().propositions,
    derivedInferences: preReload.analyze().inferences,
    formalFindings: [{ type: "implication", summary: "adalet -> özgürlük" }],
    tensionsDetected: [{ id: "t1", label: "Kapsam gerilimi" }],
    fallaciesDetected: [],
    customDraft: "Henüz göndermediğim 3. aşama taslağı",
    portraitResult: { archetypeName: "Diyalektik Araştırmacı" },
    sadeSnapshot: preReload.snapshot(),
    transcript: [
      { stage: 1, question: "S1", chosenLabel: "Adalet eşitliktir." },
      { stage: 2, question: "S2", chosenLabel: "Eşitlik özgürlüktür." }
    ],
    currentNode: { question: "S3: Özgürlük sınırsız olabilir mi?", options: [] }
  });

  assert.equal(saved.ok, true);
  assert.equal(saved.verified, true);

  const loaded = loadSessionCheckpoint(storage);
  assert.equal(loaded.ok, true);
  const cp = loaded.checkpoint.payload;
  assert.equal(cp.dialogueId, "dlg_sade_integrity_01");
  assert.equal(cp.customDraft, "Henüz göndermediğim 3. aşama taslağı");
  assert.equal(cp.axiomSources.egalitarian.stage, 1);
  assert.equal(cp.formalFindings.length, 1);
  assert.equal(cp.tensionsDetected.length, 1);
  assert.equal(cp.portraitResult.archetypeName, "Diyalektik Araştırmacı");
  assert.ok(cp.sadeSnapshot && Array.isArray(cp.sadeSnapshot.propositions));
  assert.equal(cp.sadeSnapshot.propositions.length, 2);

  // Restore into a brand-new SADE instance and add stage 3 claim to both
  const recovered = createBrowserSadeAdapter();
  recovered.restore(cp.sadeSnapshot);

  control.accept(d3, "Adalet özgürlük değildir.", "user");
  recovered.accept(d3, "Adalet özgürlük değildir.", "user");

  const controlAnalysis = control.analyze();
  const recoveredAnalysis = recovered.analyze();
  assert.equal(recoveredAnalysis.propositions.length, controlAnalysis.propositions.length);
  assert.deepEqual(
    recoveredAnalysis.propositions.map(x => ({ id: x.id, quote: x.quote, polarity: x.polarity })),
    controlAnalysis.propositions.map(x => ({ id: x.id, quote: x.quote, polarity: x.polarity }))
  );
  assert.deepEqual(recoveredAnalysis.inferences, controlAnalysis.inferences);
  assert.deepEqual(recoveredAnalysis.relations, controlAnalysis.relations);
});

test("17. Corrupt sadeSnapshot inside checkpoint is rejected cleanly", () => {
  const storage = createMemoryStorage();
  const saved = saveSessionCheckpoint(storage, {
    view: "dialogue",
    stage: 2,
    maxSteps: 5,
    transcript: [{ stage: 1, chosenLabel: "A" }],
    sadeSnapshot: { version: "sade-v1", sequence: 1, propositions: [], relations: [], rejected: [] }
  });
  assert.equal(saved.ok, true);

  const tampered = JSON.parse(storage.getItem(SESSION_CHECKPOINT_SESSION_KEY));
  tampered.payload.sadeSnapshot = { version: "sade-v1", sequence: -5, propositions: "not-an-array" };
  const check = validateSessionCheckpoint(tampered);
  assert.equal(check.valid, false);
  assert.equal(check.reason, "invalid_sade_snapshot");
});

test("18. Arena Duel 2+1 round recovery preserves exact scores, evidence, tags, versions, and final verdict", () => {
  const storage = createMemoryStorage();
  const baseParams = {
    philosopher: {
      id: "kant",
      name: "Immanuel Kant",
      tradition: "Deontoloji",
      stance: "Ödev ahlakı",
      personaVersion: "kant-v2.1"
    },
    openingCritique: "Yalnızca sonuçlara bakarak ahlaki ilke kurulamaz; ödev evrensel olmalıdır.",
    topic: "Ahlaki ödev ve sonuççuluk",
    userThesis: "Bağlamsal Sorumluluk",
    axioms: ["İnsan onuru araçsallaştırılamaz", "Acıyı azaltmak önemlidir"],
    maxRounds: 3
  };

  const r1Input = {
    turnId: "turn_r1",
    userArgument: "Örneğin bir masumun hayatını kurtarmak için yalan söylemek gerektiğinde katı kural sonuçları görmezden gelir; burada istisna sınırı gerekir.",
    philosopherReply: "İstisna kapısı açıldığında evrensel yasa çöker; peki hangi ölçüt keyfiliği önler?",
    philosopherConceded: false,
    sadeMoveType: "probe_assumption",
    sadeNote: "Somut karşı-örnek ile katı ödev sınırını sorguladın.",
    source: "gemini",
    modelVersion: "gemini-2.5-flash",
    promptVersion: "duel-p22-3"
  };
  const r2Input = {
    turnId: "turn_r2",
    userArgument: "Ödev ile sonuç arasında ayrım yapıyorum: temel hakları koruyan bir eşik koşulu koyduğumuzda keyfilik önlenir ve zarar azaltılır.",
    philosopherReply: "Temel hak eşiği ilginç bir sınır çiziyor; ancak hakların kendisi de bir ödev ilkesine dayanmaz mı?",
    philosopherConceded: false,
    sadeMoveType: "clarify_distinction",
    sadeNote: "Kavramsal ayrım ve eşik koşulu ile iddiayı daralttın.",
    source: "gemini",
    modelVersion: "gemini-2.5-flash",
    promptVersion: "duel-p22-3"
  };
  const r3Input = {
    turnId: "turn_r3",
    userArgument: "Haklısın, temel hak eşiği ödev ilkesinden tamamen bağımsız değil; fakat uygulama düzeyinde somut zararı önleyen istisna kuralı dar kapsamda zorunludur.",
    philosopherReply: "Uygulama düzeyindeki bu dar sınırda haklılık payın var; yine de evrensel ödev ilkesinin temeli korunmalıdır.",
    philosopherConceded: true,
    concededScope: "Uygulama düzeyinde temel hakları koruyan dar istisna sınırı",
    sadeMoveType: "narrow_concession",
    sadeNote: "Filozof dar kapsamlı uygulama sınırını kabul etti.",
    source: "gemini",
    modelVersion: "gemini-2.5-flash",
    promptVersion: "duel-p22-3"
  };

  // Control path: 3 rounds continuously without reload
  let controlDuel = createArenaDuelSession(baseParams);
  controlDuel = appendArenaDuelRound(controlDuel, r1Input);
  controlDuel = appendArenaDuelRound(controlDuel, r2Input);
  const controlFinal = appendArenaDuelRound(controlDuel, r3Input);

  // Reload path: 2 rounds -> checkpoint -> restore -> round 3
  let preReloadDuel = createArenaDuelSession(baseParams);
  preReloadDuel.duelId = controlDuel.duelId;
  preReloadDuel = appendArenaDuelRound(preReloadDuel, r1Input);
  preReloadDuel = appendArenaDuelRound(preReloadDuel, r2Input);
  preReloadDuel.rounds[0].philosopherPersonaVersion = "kant-v2.1";
  preReloadDuel.rounds[0].feedbackStatus = "saved";

  const saved = saveSessionCheckpoint(storage, {
    view: "result",
    stage: 5,
    maxSteps: 5,
    transcript: [{ stage: 1, chosenLabel: "Ödev ve sonuç" }],
    activeArenaDuel: preReloadDuel,
    arenaDuelDraft: "3. tur taslağı"
  });
  assert.equal(saved.ok, true);

  const loaded = loadSessionCheckpoint(storage);
  assert.equal(loaded.ok, true);
  const restoredDuel = loaded.checkpoint.payload.activeArenaDuel;

  // Verify round 1 & 2 contract fields survived checkpoint untouched
  assert.equal(restoredDuel.userThesis, "Bağlamsal Sorumluluk");
  assert.equal(restoredDuel.rounds[0].dialecticalActivityScore, preReloadDuel.rounds[0].dialecticalActivityScore);
  assert.equal(restoredDuel.rounds[0].moveScore, preReloadDuel.rounds[0].moveScore);
  assert.deepEqual(restoredDuel.rounds[0].moveTags, preReloadDuel.rounds[0].moveTags);
  assert.deepEqual(restoredDuel.rounds[0].moveLabels, preReloadDuel.rounds[0].moveLabels);
  assert.equal(restoredDuel.rounds[0].userMoveType, preReloadDuel.rounds[0].userMoveType);
  assert.equal(restoredDuel.rounds[0].sadeNote, preReloadDuel.rounds[0].sadeNote);
  assert.equal(restoredDuel.rounds[0].modelVersion, "gemini-2.5-flash");
  assert.equal(restoredDuel.rounds[0].promptVersion, "duel-p22-3");
  assert.equal(restoredDuel.rounds[0].philosopherPersonaVersion, "kant-v2.1");
  assert.equal(restoredDuel.rounds[0].feedbackStatus, "saved");
  assert.equal(loaded.checkpoint.payload.arenaDuelDraft, "3. tur taslağı");

  // Play round 3 after recovery and compare final verdicts
  const recoveredFinal = appendArenaDuelRound(restoredDuel, r3Input);
  assert.equal(recoveredFinal.status, "finished");
  assert.equal(recoveredFinal.verdict.outcome, controlFinal.verdict.outcome);
  assert.equal(recoveredFinal.verdict.dialecticalActivityScore, controlFinal.verdict.dialecticalActivityScore);
  assert.equal(recoveredFinal.verdict.relevantRoundCount, controlFinal.verdict.relevantRoundCount);
  assert.equal(recoveredFinal.verdict.philosopherConceded, controlFinal.verdict.philosopherConceded);
  assert.deepEqual(recoveredFinal.verdict.movesUsed, controlFinal.verdict.movesUsed);
  assert.deepEqual(recoveredFinal.verdict.evidenceQuotes, controlFinal.verdict.evidenceQuotes);
  assert.deepEqual(computeArenaDuelVerdict(recoveredFinal), computeArenaDuelVerdict(controlFinal));
});

test("19. Revoked duel reflectiveReview & correctiveDialogue are scrubbed at checkpoint build time", () => {
  const cp = buildSessionCheckpoint({
    view: "result",
    stage: 5,
    maxSteps: 5,
    transcript: [],
    arenaDuelRevokedDuels: { duel_revoked_99: true },
    activeArenaDuel: {
      duelId: "duel_revoked_99",
      philosopher: { id: "socrates", name: "Sokrates" },
      status: "active",
      maxRounds: 3,
      rounds: [
        {
          round: 1,
          turnId: "t1",
          userArgument: "Ben bunu söylemedim.",
          philosopherReply: "Öyleyse açıklayalım.",
          reflectiveReview: { verdict: "supported_error" },
          correctiveDialogue: { revisedReply: "Düzeltilmiş yanıt" }
        }
      ]
    }
  });
  assert.equal(cp.payload.activeArenaDuel.rounds[0].reflectiveReview, null);
  assert.equal(cp.payload.activeArenaDuel.rounds[0].correctiveDialogue, null);
});

test("20. clientDuelToken and arenaDuelAccessTokens are stripped on save and rejected if tampered", () => {
  const storage = createMemoryStorage();
  const saved = saveSessionCheckpoint(storage, {
    view: "result",
    stage: 5,
    maxSteps: 5,
    transcript: [],
    arenaDuelAccessTokens: { duel_1: "super-secret-hex-token" },
    clientDuelToken: "another-secret-token",
    activeArenaDuel: {
      duelId: "duel_1",
      clientToken: "nested-secret",
      philosopher: { id: "kant", name: "Kant" },
      status: "active",
      rounds: []
    }
  });
  assert.equal(saved.ok, true);
  const raw = storage.getItem(SESSION_CHECKPOINT_SESSION_KEY);
  assert.ok(!raw.includes("super-secret-hex-token"));
  assert.ok(!raw.includes("another-secret-token"));
  assert.ok(!raw.includes("nested-secret"));

  const tampered = JSON.parse(raw);
  tampered.payload.clientDuelToken = "injected";
  const check = validateSessionCheckpoint(tampered);
  assert.equal(check.valid, false);
  assert.equal(check.reason, "forbidden_sensitive_key_detected");
});

test("21. index.html closure wiring restores full SADE state, drafts, and honest post-reload token boundary", () => {
  const html = INDEX_HTML;
  const recoveryCtrl = fs.readFileSync("src/controllers/session-recovery-controller.js", "utf8");
  const combined = html + "\n" + recoveryCtrl;
  assert.match(html, /function buildCheckpointStateSnapshot\(\)/);
  assert.match(combined, /sade\.restore\(cp\.sadeSnapshot\)/);
  assert.match(combined, /state\.dialogueId\s*=\s*cp\.dialogueId/);
  assert.match(combined, /state\.axiomSources\s*=/);
  assert.match(combined, /state\.customDraft\s*=\s*typeof cp\.customDraft/);
  const learningCtrl = fs.readFileSync("src/controllers/arena-learning-controller.js", "utf8");
  assert.match(combined, /scrubRevokedDuelLocalData/);
  assert.match(learningCtrl, /function scrubRevokedDuelLocalData\(duelId\)/);
  assert.match(learningCtrl, /missing_in_memory_token_after_reload/);
});
