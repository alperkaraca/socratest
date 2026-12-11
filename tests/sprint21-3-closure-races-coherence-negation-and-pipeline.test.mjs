import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  createArenaDuelSession,
  evaluateUserDuelMove,
  buildLocalDuelReply,
  appendArenaDuelRound
} from "../src/experience/arena-duel.js";
import { analyzeLocalCustomAnswer } from "../src/strategy/custom-answer-analysis.js";
import { detectLongRangeTension } from "../src/strategy/dialectical-tension.js";
import {
  CONSENT_SCOPES,
  ARENA_DUEL_TEXT_CONSENT_VERSION,
  buildArenaDuelLearningEvent
} from "../src/strategy/arena-duel-learning-events.js";
import { handleArenaDuelLearningRequest } from "../src/server/arena-duel-learning-api.js";
import {
  exportConsentEligibleDuelRecords,
  parseRevocationList,
  evaluateRelevanceBenchmark
} from "../learning/arena-duel-dataset.mjs";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function createMockDuelDbWithRevocations() {
  const rows = new Map();
  const revocations = new Map();
  return {
    rows,
    revocations,
    prepare(sql) {
      const trimmed = sql.trim();
      let args = [];
      const stmt = {
        _sql: trimmed,
        bind(...b) { args = b; return stmt; },
        async run() {
          if (trimmed.startsWith("INSERT INTO arena_duel_revocations")) {
            revocations.set(args[0], { target_key: args[0], target_type: args[1], revoked_at: args[2] });
            return { meta: { changes: 1 } };
          }
          if (trimmed.startsWith("INSERT INTO arena_duel_learning_events")) {
            const eventId = args[0];
            const duelKey = args[19];
            const eventKey = args[20];
            if ((duelKey && revocations.has(duelKey)) || (eventKey && revocations.has(eventKey))) {
              return { meta: { changes: 0 } };
            }
            if (rows.has(eventId)) return { meta: { changes: 0 } };
            rows.set(eventId, {
              event_id: args[0],
              duel_id: args[1],
              turn_id: args[2],
              parent_turn_id: args[3],
              consent_scope: args[4],
              consent_version: args[5],
              philosopher_id: args[6],
              philosopher_persona_version: args[7],
              user_move_type: args[8],
              sade_move_type: args[9],
              response_source: args[10],
              review_status: "unreviewed",
              user_feedback: args[11],
              feedback_id: args[12],
              feedback_reason: args[13],
              feedback_updated_at: args[14],
              owner_token_hash: args[15],
              event_json: args[16]
            });
            return { meta: { changes: 1 } };
          }
          if (trimmed.startsWith("UPDATE arena_duel_learning_events")) {
            const [fb, fbId, fbReason, fbUpdatedAt, status, json, _updatedAt, eventId] = args;
            const r = rows.get(eventId);
            if (!r) return { meta: { changes: 0 } };
            r.user_feedback = fb;
            r.feedback_id = fbId;
            r.feedback_reason = fbReason;
            r.feedback_updated_at = fbUpdatedAt;
            r.review_status = status;
            r.event_json = json;
            return { meta: { changes: 1 } };
          }
          if (trimmed.startsWith("DELETE FROM arena_duel_learning_events WHERE event_id =")) {
            return { meta: { changes: rows.delete(args[0]) ? 1 : 0 } };
          }
          if (trimmed.startsWith("DELETE FROM arena_duel_learning_events WHERE duel_id =")) {
            let deleted = 0;
            for (const [k, v] of rows.entries()) {
              if (v.duel_id === args[0]) { rows.delete(k); deleted += 1; }
            }
            return { meta: { changes: deleted } };
          }
          return { meta: { changes: 0 } };
        },
        async first() {
          if (trimmed.includes("FROM arena_duel_revocations")) {
            for (const k of args) if (revocations.has(k)) return revocations.get(k);
            return null;
          }
          if (trimmed.includes("WHERE duel_id = ?")) {
            for (const v of rows.values()) {
              if (v.duel_id === args[0] && (!trimmed.includes("owner_token_hash IS NOT NULL") || v.owner_token_hash)) {
                return v;
              }
            }
            return null;
          }
          if (trimmed.includes("WHERE event_id = ?")) return rows.get(args[0]) || null;
          return null;
        },
        async all() {
          if (trimmed.includes("FROM arena_duel_revocations")) {
            const hits = [];
            for (const k of args) if (revocations.has(k)) hits.push(revocations.get(k));
            return { results: hits };
          }
          if (trimmed.includes("WHERE event_id = ?")) {
            const hit = rows.get(args[0]);
            return { results: hit ? [hit] : [] };
          }
          return { results: [...rows.values()] };
        }
      };
      return stmt;
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) {
        if (s._sql.startsWith("SELECT")) out.push(await s.all());
        else out.push(await s.run());
      }
      return out;
    }
  };
}

test("P1-1: Gecikmiş POST, silinmiş düello kaydını sunucuda asla yeniden diriltmez (410 duel_revoked)", async () => {
  const db = createMockDuelDbWithRevocations();
  const env = { SOCRATEST_DB: db };

  let session = createArenaDuelSession({
    duelId: "duel_race_delete",
    philosopher: { id: "socrates", name: "Sokrates", tradition: "Antik Yunan", stance: "Sokratik Sorgulama" },
    openingCritique: "Adil bir ilke herkese uygulanmalıdır.",
    topic: "Adalet"
  });
  session = appendArenaDuelRound(session, {
    turnId: "turn_race_1",
    userArgument: "Aynı bilgiyi meşru bir amaçla paylaşmakla zarar vermek isteyen birine vermek ahlaken aynı değildir.",
    philosopherReply: "Bu ayrımı hangi ölçüt belirler?",
    sadeMoveType: "define_concept",
    source: "gemini"
  });

  const payload = buildArenaDuelLearningEvent({
    eventId: "turn_race_1",
    duelSession: session,
    roundRecord: session.rounds[0],
    consentScope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION,
    consentVersion: ARENA_DUEL_TEXT_CONSENT_VERSION
  });

  // 1. Kullanıcı silme isteğini tamamlar (DELETE)
  const delRes = await handleArenaDuelLearningRequest(
    new Request("https://socratest.example/api/arena-duel-learning?duelId=duel_race_delete", {
      method: "DELETE",
      headers: { Origin: "https://socratest.example", "X-Arena-Duel-Token": "a".repeat(64) }
    }),
    env
  );
  assert.equal(delRes.status, 200);
  assert.equal(db.rows.size, 0);

  // 2. Önceden başlamış gecikmeli yükleme (POST) sonradan sunucuya ulaşır
  const latePostRes = await handleArenaDuelLearningRequest(
    new Request("https://socratest.example/api/arena-duel-learning", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://socratest.example" },
      body: JSON.stringify(payload)
    }),
    env
  );
  assert.equal(latePostRes.status, 410, "Silinen düelloya geç gelen POST 410 ile reddedilmeli");
  const lateBody = await latePostRes.json();
  assert.equal(lateBody.code, "duel_revoked");
  assert.equal(db.rows.size, 0, "Veritabanında silinen düello kaydı 0 kalmalı");
});

test("P1-2: HTTP 503 silme hatası başarı diye gösterilmez; izin kapatılınca yükleme durumu takılı kalmaz", async () => {
  let resolveSlowReply;
  const toasts = [];
  const mockFetch = async (url, opts = {}) => {
    if (String(url).includes("/api/arena-duel-learning") && opts.method === "DELETE") {
      return { ok: false, status: 503, json: async () => ({ ok: false, code: "unavailable" }) };
    }
    return new Promise((resolve, reject) => {
      if (opts.signal) {
        opts.signal.addEventListener("abort", () => reject(new Error("aborted")));
      }
      resolveSlowReply = () => resolve({
        ok: true,
        json: async () => ({
          ok: true,
          source: "gemini",
          reply: { philosopherReply: "Geciken yanıt", philosopherConceded: false, sadeMoveType: "probe_assumption" }
        })
      });
    });
  };

  const loaded = await loadSocratestBrowserEngine(REPO_ROOT, { fetch: mockFetch });
  const api = loaded.exports;
  const state = api.state;
  state.privacyMode = "hybrid";
  state.engineMode = "hybrid";
  loaded.window.__socratestMockBackend = true;
  state.arenaCritiques = [
    { id: "kant", name: "Immanuel Kant", tradition: "18. yy", stance: "Ödev Etiği", response: "Evrensel yasa koşulsuzdur." }
  ];

  // 1. Filozof yanıtı beklenirken izin kapatılınca isLoadingArenaDuel temizlenmeli
  api.setArenaDuelTextConsent(true);
  api.openArenaDuel(0);
  const inFlight = api.submitArenaDuelArgument("Örneğin somut bir zarar doğuyorsa evrensel yasa nasıl esner?");
  assert.equal(state.isLoadingArenaDuel, true);
  await new Promise(r => setTimeout(r, 10));

  api.setArenaDuelTextConsent(false);
  assert.equal(state.isLoadingArenaDuel, false, "İzin kapatılınca isLoadingArenaDuel temizlenmeli");
  await inFlight;
  assert.equal(state.isLoadingArenaDuel, false);

  // 2. Silme isteği 503 döndüğünde başarı mesajı göstermemeli
  const delOutcome = await api.withdrawArenaDuelTextData(state.activeArenaDuel.duelId);
  assert.equal(delOutcome.ok, false);
  assert.equal(delOutcome.status, 503);
  const toastEl = loaded.document.getElementById("toast");
  if (toastEl && toastEl.textContent) {
    assert.ok(!toastEl.textContent.includes("kayıtları silindi"), "503 yanıtında 'kayıtları silindi' gösterilmemeli");
  }
});

test("P1-3: İlk yükleme bitmeden verilen 'Yararlı' oyu sırada tutulur ve kayıt sonrası veritabanına işlenir", async () => {
  const db = createMockDuelDbWithRevocations();
  const env = { SOCRATEST_DB: db };
  let releaseInitialPost;
  let patchCountBeforePost = 0;
  let postDone = false;

  const mockFetch = async (url, opts = {}) => {
    const reqUrl = String(url).startsWith("http") ? String(url) : `https://socratest.example${url}`;
    const method = (opts.method || "GET").toUpperCase();
    if (reqUrl.includes("/api/arena-duel-learning")) {
      if (method === "POST") {
        await new Promise(resolve => { releaseInitialPost = resolve; });
        const res = await handleArenaDuelLearningRequest(
          new Request(reqUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: "https://socratest.example", ...(opts.headers || {}) },
            body: opts.body
          }),
          env
        );
        postDone = true;
        return res;
      }
      if (method === "PATCH") {
        if (!postDone) patchCountBeforePost += 1;
        return handleArenaDuelLearningRequest(
          new Request(reqUrl, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Origin: "https://socratest.example", ...(opts.headers || {}) },
            body: opts.body
          }),
          env
        );
      }
    }
    return { ok: false, status: 500, json: async () => ({}) };
  };

  const loaded = await loadSocratestBrowserEngine(REPO_ROOT, { fetch: mockFetch });
  const api = loaded.exports;
  const state = api.state;
  state.privacyMode = "hybrid";
  state.engineMode = "hybrid";
  loaded.window.__socratestMockBackend = true;
  state.arenaCritiques = [
    { id: "socrates", name: "Sokrates", tradition: "Antik Yunan", stance: "Sokratik Sorgulama", response: "Adalet nedir?" }
  ];

  api.setArenaDuelTextConsent(true);
  api.openArenaDuel(0);
  // Yerel bir tur ekleyelim ve gecikmeli POST başlatalım
  state.activeArenaDuel = appendArenaDuelRound(state.activeArenaDuel, {
    turnId: "turn_vote_race_1",
    userArgument: "Aynı bilgiyi meşru amaçla paylaşmak ile zarar vermek isteyen birine vermek ahlaken aynı değildir.",
    philosopherReply: "Bu ayrımı hangi ölçüt belirler?",
    sadeMoveType: "define_concept",
    source: "gemini"
  });

  const uploadPromise = api.uploadArenaDuelTurnIfConsented(state.activeArenaDuel, state.activeArenaDuel.rounds[0]);
  await new Promise(r => setTimeout(r, 10));

  // İlk POST henüz bitmeden kullanıcı "Yararlı"ya basıyor
  const voteRes = await api.sendArenaDuelFeedback(0, "helpful");
  assert.equal(voteRes?.queued, true, "İlk yükleme havadayken oy sırada tutulmalı");
  assert.equal(patchCountBeforePost, 0, "İlk kayıt bitmeden 404 alacak PATCH atılmamalı");

  // İlk POST tamamlansın
  releaseInitialPost();
  await uploadPromise;

  // Hem arayüz hem veritabanı "helpful" olmalı!
  assert.equal(state.activeArenaDuel.rounds[0].userFeedback, "helpful");
  assert.equal(db.rows.size, 1);
  assert.equal(db.rows.get("turn_vote_race_1").user_feedback, "helpful");
});

test("P2: Konu sözcükleri eklenmiş anlamsız metinler 'yeterli dayanak' ve otomatik taviz üretemez; gerçek karşı-örnekler geçer", () => {
  const ctx = {
    topic: "Adalet",
    openingCritique: "Adil bir ilke herkese uygulanmalıdır."
  };
  const topicStuffedGibberish = [
    "Örneğin adalet ve ilke, mor çaydanlıkların ay ışığında yediği kare çorbadır çünkü uçan masalar denizde şarkı söylüyor.",
    "Adil bir ilke, turuncu bulutların cebindeki sessiz limondur; farklı bir bağlamda salyangozlar matematiksel ayakkabıları alkışlar.",
    "Örneğin adalet, konuşan patateslerin görünmez sandalyeye bindirdiği rüzgârdır; bu ayrım yüzünden yıldızlar çatal biçiminde yüzmeye başlar."
  ];

  let session = createArenaDuelSession({
    philosopher: { id: "kant", name: "Immanuel Kant", tradition: "18. yy", stance: "Ödev Etiği" },
    openingCritique: ctx.openingCritique,
    topic: ctx.topic
  });

  for (const text of topicStuffedGibberish) {
    const ev = evaluateUserDuelMove(text, ctx);
    assert.notEqual(ev.relevanceLabel, "ilgili", `Konu doldurmalı anlamsız metin 'ilgili' olmamalı: ${text}`);
    assert.equal(ev.groundingSufficient, false, "Yeterli dayanak false olmalı");
    assert.ok(ev.dialecticalActivityScore <= 25, `Skor <= 25 olmalı, gelen: ${ev.dialecticalActivityScore}`);

    const localReply = buildLocalDuelReply(session, text);
    assert.equal(localReply.philosopherConceded, false, "Yerel yedek anlamsız metinde taviz vermemeli");
    session = appendArenaDuelRound(session, {
      userArgument: text,
      philosopherReply: localReply.philosopherReply,
      philosopherConceded: localReply.philosopherConceded,
      sadeMoveType: localReply.sadeMoveType,
      source: "local"
    });
  }

  assert.equal(session.status, "finished");
  assert.equal(session.verdict.outcome, "yetersiz_dayanak", "3 anlamsız tur sonunda kısmi kabul değil yetersiz_dayanak çıkmalı");
  assert.equal(session.verdict.sufficientEvidence, false);

  // Pozitif kontrol: gerçek felsefi ayrım + somut ambulans/saldırgan karşı-örneği
  const real1 = evaluateUserDuelMove(
    "Aynı bilgiyi meşru bir amaçla paylaşmakla, zarar vermek isteyen birine vermek ahlaken aynı eylem sayılmayabilir.",
    { topic: "Dürüstlük ve Zarar", openingCritique: "Doğruyu söylemek her koşulda ahlaki bir ödevdir." }
  );
  assert.equal(real1.relevanceLabel, "ilgili");
  assert.equal(real1.groundingSufficient, true);

  const real2 = evaluateUserDuelMove(
    "Örneğin aynı adresi ambulans görevlisine vermek ile saldırgana vermek ahlaken aynı değildir; birinde hayat kurtarılır, diğerinde zarar doğar.",
    { topic: "Dürüstlük ve Zarar", openingCritique: "Doğruyu söylemek her koşulda ahlaki bir ödevdir." }
  );
  assert.equal(real2.relevanceLabel, "ilgili");
  assert.equal(real2.groundingSufficient, true);
});

test("P3: Olumsuzlama genellenir ('hiç inanmıyorum', 'varlığına inanmıyorum', 'saf akıl ... vermez') ve görüş yönü değişimi tekrar sayılmaz", () => {
  const fw1 = analyzeLocalCustomAnswer("Özgür iradeye hiç inanmıyorum.");
  assert.ok(fw1.effects.agency < 0, "'hiç inanmıyorum' negatif agency vermeli");
  assert.ok(!fw1.axioms.includes("radical_freedom"), "'hiç inanmıyorum' radical_freedom üretmemeli");

  const fw2 = analyzeLocalCustomAnswer("Özgür iradenin varlığına inanmıyorum.");
  assert.ok(fw2.effects.agency < 0, "'varlığına inanmıyorum' negatif agency vermeli");
  assert.ok(!fw2.axioms.includes("radical_freedom"), "'varlığına inanmıyorum' radical_freedom üretmemeli");

  const ratNeg = analyzeLocalCustomAnswer("Saf akıl tek başına güvenilir bilgi vermez.");
  assert.ok(!ratNeg.axioms.includes("mind_over_senses"), "'Saf akıl tek başına güvenilir bilgi vermez' mind_over_senses üretmemeli");
  assert.ok(ratNeg.effects.epistemology <= 0);

  // Yakın tekrar kontrolü: uzun cümlenin sonunda "buluyorum" -> "bulmuyorum" görüş değişimidir, tekrar değildir!
  const turn1 = "Bireyin toplumsal sorumluluğu ile hukuki zorunluluğu arasında keskin bir sınır çizilmesini her durumda doğru buluyorum.";
  const turn2 = "Bireyin toplumsal sorumluluğu ile hukuki zorunluluğu arasında keskin bir sınır çizilmesini her durumda doğru bulmuyorum.";
  const ev2 = evaluateUserDuelMove(turn2, {
    topic: "Hukuk ve Ahlak",
    openingCritique: "Toplumsal sorumluluk ile hukuki zorunluluk ayrı düzeylerdir.",
    priorUserArguments: [turn1]
  });
  assert.equal(ev2.isDuplicate, false, "'doğru buluyorum' -> 'doğru bulmuyorum' yakın tekrar sayılmamalı");
  assert.equal(ev2.relevanceLabel, "ilgili", "Görüş yönü değişimi 'yetersiz'e düşürülmemeli");
});

test("P4: D1 event_json açılır; priorTurns, errorProbeTag, consentVersion ve --revoked filtrelemesi uçtan uca korunur; gerilim testi pozitif kontrollüdür", () => {
  const sampleEvent = {
    schemaVersion: "arena-duel-event-v1",
    eventId: "ev_d1_1",
    duelId: "duel_d1_1",
    turnId: "ev_d1_1",
    topic: "Adalet",
    philosopherId: "kant",
    errorProbeTag: "nonsense_cue_words",
    consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: ARENA_DUEL_TEXT_CONSENT_VERSION },
    observation: {
      openingCritique: "Adil bir ilke herkese uygulanmalıdır.",
      priorTurns: [{ round: 1, userArgument: "Önceki bağlam cümlesi.", philosopherReply: "Filozofun önceki sorusu." }],
      userArgument: "Örneğin adalet ve ilke, mor çaydanlıkların ay ışığında yediği kare çorbadır çünkü uçan masalar denizde şarkı söylüyor.",
      philosopherReply: "Açılış itirazıyla bağ kurmuyor."
    },
    review: { status: "reviewed", reviewedRelevanceLabel: "ilgisiz" }
  };

  const wrongConsentVersionEvent = {
    ...sampleEvent,
    eventId: "ev_bad_ver",
    duelId: "duel_bad_ver",
    consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: 99 }
  };

  const revokedEvent = {
    ...sampleEvent,
    eventId: "ev_revoked",
    duelId: "duel_revoked"
  };

  // Standart `wrangler d1 execute --json` çıktısı formatı
  const d1Dump = [
    {
      success: true,
      results: [
        { event_id: "ev_d1_1", duel_id: "duel_d1_1", event_json: JSON.stringify(sampleEvent) },
        { event_id: "ev_bad_ver", duel_id: "duel_bad_ver", event_json: JSON.stringify(wrongConsentVersionEvent) },
        { event_id: "ev_revoked", duel_id: "duel_revoked", event_json: JSON.stringify(revokedEvent) }
      ]
    }
  ];

  const revocationsDump = [
    { success: true, results: [{ target_key: "duel:duel_revoked", target_type: "duel" }] }
  ];
  const parsedRev = parseRevocationList(revocationsDump);
  assert.ok(parsedRev.duelIds.has("duel_revoked"));

  const exported = exportConsentEligibleDuelRecords(d1Dump, {
    requireHumanReview: true,
    withdrawnDuelIds: parsedRev.duelIds,
    withdrawnEventIds: parsedRev.eventIds
  });

  assert.equal(exported.counts.exported, 1, "Yalnızca geçerli izin sürümüne sahip, geri çekilmemiş kayıt dışa aktarılmalı");
  assert.equal(exported.counts.invalidConsentVersion, 1, "Yanlış izin sürümü dışlanmalı");
  assert.equal(exported.counts.withdrawn, 1, "Geri çekilmiş düello dışlanmalı");
  assert.equal(exported.records[0].observation.priorTurns.length, 1, "priorTurns dışa aktarımda korunmalı");
  assert.equal(exported.records[0].errorProbeTag, "nonsense_cue_words", "errorProbeTag dışa aktarımda korunmalı");

  // Kontrollü yanlış tahminciyle errorProbeTag sayacının dışa aktarılmış kayıtta körleşmediğini doğrula
  const buggyEval = evaluateRelevanceBenchmark(exported.records, {
    predictor: () => ({ relevanceLabel: "ilgili", dialecticalActivityScore: 80, moveTags: [] })
  });
  assert.equal(buggyEval.errorModes.nonsenseWithCueWordsHighScore, 1, "Dışa aktarılmış kayıtta hata sayacı 1 olmalı");

  // CLI --input + --revoked uçtan uca doğrulama
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-eval-"));
  const inputFile = path.join(tmpDir, "d1-events.json");
  const revokedFile = path.join(tmpDir, "d1-revocations.json");
  fs.writeFileSync(inputFile, JSON.stringify(d1Dump));
  fs.writeFileSync(revokedFile, JSON.stringify(revocationsDump));
  try {
    const stdout = execFileSync(
      process.execPath,
      [path.join(REPO_ROOT, "learning/evaluate-arena-duel.mjs"), "--input", inputFile, "--revoked", revokedFile],
      { encoding: "utf8" }
    );
    const report = JSON.parse(stdout);
    assert.equal(report.sourceMode, "external_input_file");
    assert.equal(report.revokedFilterApplied, true);
    assert.equal(report.exportCounts.exported, 1);
    assert.equal(report.exportCounts.withdrawn, 1);
    assert.equal(report.exportCounts.invalidConsentVersion, 1);
    assert.equal(report.evaluation.evaluatedCount, 1);
    assert.equal(report.evaluation.accuracy, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Pozitif gerilim kontrolü: gerçek istisna gevşemesi null değil, geçerli gerilim nesnesi döndürür
  const realTension = detectLongRangeTension({
    transcript: [
      { stage: 1, rawText: "Yalan söyleme ilkesi her zaman ve koşulsuz geçerlidir." },
      { stage: 2, rawText: "Bazen istisnai durumlarda birini korumak için yalan söylenebilir." }
    ]
  });
  assert.ok(realTension !== null && typeof realTension === "object" && typeof realTension.kind === "string",
    "Gerçek istisna gevşemesi non-null gerilim nesnesi döndürmeli");

  // 0007 göç dosyası mevcut ve eklemeli olmalı
  const mig0007 = fs.readFileSync(path.join(REPO_ROOT, "migrations/0007_arena_duel_revocations.sql"), "utf8");
  assert.ok(mig0007.includes("CREATE TABLE IF NOT EXISTS arena_duel_revocations"));
  assert.ok(!/DROP\s+TABLE/i.test(mig0007));
});
