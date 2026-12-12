import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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
  assert.ok(INDEX_HTML.includes("state.arenaDuelTextConsent = false;"));
  assert.ok(INDEX_HTML.includes("state.followUpLearningRequested = false;"));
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
  assert.equal(/html,\s*body\s*\{[^}]*overflow-x:\s*hidden/.test(INDEX_HTML), false, "html, body must not use overflow-x: hidden");
  assert.ok(INDEX_HTML.includes("overflow-x: clip;"), "CSS must use overflow-x: clip");
  assert.ok(INDEX_HTML.includes("overflow-x-clip"), "body class must use overflow-x-clip");
  assert.ok(INDEX_HTML.includes('id="siteHeader" class="site-header sticky top-0 z-30'), "header must remain position: sticky top-0 z-30");
  assert.ok(INDEX_HTML.includes("header.site-header.is-scrolled"), "sticky header must define subtle scroll shadow");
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
  assert.ok(INDEX_HTML.includes("Yarım kalan düşünsel yolculuğun bulundu. Devam etmek ister misin?"));
  assert.ok(INDEX_HTML.includes('requestSafeNavigationToHome({ trigger: "brandHomeBtn" })'));
  assert.ok(INDEX_HTML.includes('requestSafeNavigationToHome({ trigger: "backHomeBtn" })'));
  assert.ok(INDEX_HTML.includes('window.addEventListener("popstate"'));
  assert.ok(INDEX_HTML.includes("window.addEventListener('beforeunload', handleBeforeUnloadEvent)"));
  assert.ok(INDEX_HTML.includes("window.removeEventListener('beforeunload', handleBeforeUnloadEvent)"));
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
