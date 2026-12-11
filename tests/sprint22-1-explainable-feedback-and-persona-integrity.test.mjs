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
  appendArenaDuelRound
} from "../src/experience/arena-duel.js";
import {
  PHILOSOPHER_PERSONA_CATALOG_VERSION,
  CURATED_PHILOSOPHERS,
  resolvePhilosopherById,
  selectDynamicArenaPanel
} from "../src/experience/philosophical-affinities.js";
import {
  CONSENT_SCOPES,
  ARENA_DUEL_TEXT_CONSENT_VERSION,
  ARENA_DUEL_FEEDBACK_REASON_MAX_LENGTH,
  ARENA_DUEL_TOKEN_HEADER,
  sanitizeFeedbackReason,
  buildArenaDuelLearningEvent,
  validateArenaDuelLearningUpload,
  validateArenaDuelFeedbackPatch
} from "../src/strategy/arena-duel-learning-events.js";
import { handleArenaDuelLearningRequest } from "../src/server/arena-duel-learning-api.js";
import { exportConsentEligibleDuelRecords } from "../learning/arena-duel-dataset.mjs";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

/**
 * Real temporary SQLite-backed D1 adapter using Python 3's built-in sqlite3 engine
 * so all SQL migrations (0006 + 0007 + 0008), constraints, indexes, and API queries
 * are verified against a genuine SQLite database on disk.
 */
function createRealSqliteD1Adapter(dbPath) {
  const pyHelper = `
import json, sqlite3, sys
payload = json.loads(sys.stdin.read())
conn = sqlite3.connect(payload["dbPath"])
conn.row_factory = sqlite3.Row
op = payload["op"]
try:
    if op == "exec_script":
        conn.executescript(payload["sql"])
        conn.commit()
        print(json.dumps({"ok": True}))
    elif op == "batch":
        out = []
        with conn:
            for item in payload["stmts"]:
                sql = item["sql"].strip()
                args = item["args"]
                cur = conn.execute(sql, args)
                if sql.upper().startswith("SELECT"):
                    out.append({"results": [dict(r) for r in cur.fetchall()]})
                else:
                    out.append({"meta": {"changes": cur.rowcount}})
        print(json.dumps({"ok": True, "results": out}))
    elif op == "run":
        with conn:
            cur = conn.execute(payload["sql"], payload["args"])
        print(json.dumps({"ok": True, "meta": {"changes": cur.rowcount}}))
    elif op == "first":
        cur = conn.execute(payload["sql"], payload["args"])
        row = cur.fetchone()
        print(json.dumps({"ok": True, "row": dict(row) if row is not None else None}))
    elif op == "all":
        cur = conn.execute(payload["sql"], payload["args"])
        print(json.dumps({"ok": True, "results": [dict(r) for r in cur.fetchall()]}))
finally:
    conn.close()
`;

  function runPy(payload) {
    const out = execFileSync("python3", ["-c", pyHelper], {
      input: JSON.stringify({ dbPath, ...payload }),
      encoding: "utf8"
    });
    return JSON.parse(out);
  }

  return {
    execScript(sql) {
      return runPy({ op: "exec_script", sql });
    },
    prepare(sql) {
      let args = [];
      const stmt = {
        _sql: sql,
        _args: () => args,
        bind(...b) { args = b; return stmt; },
        async run() {
          const res = runPy({ op: "run", sql, args });
          return { meta: res.meta };
        },
        async first() {
          const res = runPy({ op: "first", sql, args });
          return res.row;
        },
        async all() {
          const res = runPy({ op: "all", sql, args });
          return { results: res.results };
        }
      };
      return stmt;
    },
    async batch(stmts) {
      const res = runPy({
        op: "batch",
        stmts: stmts.map(s => ({ sql: s._sql, args: s._args() }))
      });
      return res.results;
    }
  };
}

test("K1–K7 & K16: Dinamik açıklama alanı, Türkçe karakterler, tür değiştirme, düzenleme/silme, tuş vuruşunda göndermeme ve mobil/erişilebilirlik", async () => {
  const networkCalls = [];
  const loaded = await loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async (url, opts = {}) => {
      networkCalls.push({ url: String(url), method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
      return {
        ok: true,
        status: opts.method === "POST" ? 201 : 200,
        json: async () => ({ ok: true, accessToken: "b".repeat(64) })
      };
    }
  });
  const api = loaded.exports;
  const state = api.state;
  state.privacyMode = "hybrid";
  state.engineMode = "hybrid";
  loaded.window.__socratestMockBackend = true;
  state.arenaCritiques = [
    {
      id: "al_ghazali",
      name: "Gazali",
      tradition: "Yöntemli Kuşku & İçsel Niyet",
      stance: "Kuşku ve İçsel Niyet",
      response: "Eğer her ölçüt kişinin kendi bağlamına göre değişirse, hakikatin sabit temeli nerede kalacak?"
    }
  ];

  // Ortak eğitim katkısı varsayılan olarak KAPALI
  assert.equal(state.arenaDuelTextConsent, false);
  state.view = "result";
  api.openArenaDuel(0);
  state.activeArenaDuel = appendArenaDuelRound(state.activeArenaDuel, {
    turnId: "turn_ui_1",
    userArgument: "Burada göreceliliği yok sayamayız. Bazı ölçümler ve analizler çok değerli olabilir; ancak kişinin kendi değer yargılarına dayanarak yorum yapması öznel sonuçlara yol açabilir.",
    philosopherReply: "Eğer her ölçüt kişinin kendi bağlamına göre değişirse, hakikatin sabit temeli nerede kalacak?",
    sadeMoveType: "probe_assumption",
    source: "gemini"
  });

  // K1: "Yararlı" seçildiğinde açıklama alanı açılmıyor ve zorunlu değil
  await api.sendArenaDuelFeedback(0, "helpful");
  let panelHtml = loaded.document.getElementById("appMain")?.innerHTML || "";
  assert.equal(state.activeArenaDuel.rounds[0].userFeedback, "helpful");
  assert.equal(panelHtml.includes("arena-duel-fb-explain-box"), false, "Yararlı seçilince açıklama kutusu açılmamalı");

  // K2: "Yararlı değil" seçildiğinde açıklama alanı açılıyor (K4: açıklama yazmadan oy verilebiliyor)
  await api.sendArenaDuelFeedback(0, "unhelpful");
  panelHtml = loaded.document.getElementById("appMain")?.innerHTML || "";
  assert.equal(state.activeArenaDuel.rounds[0].userFeedback, "unhelpful");
  assert.equal(panelHtml.includes("arena-duel-fb-explain-box"), true, "Yararlı değil seçilince açıklama kutusu açılmalı");
  assert.equal(panelHtml.includes("İstersen nedenini açıkla"), true);
  assert.equal(panelHtml.includes(`maxlength="${ARENA_DUEL_FEEDBACK_REASON_MAX_LENGTH}"`), true);
  assert.equal(panelHtml.includes('aria-label="İstersen nedenini açıkla"'), true, "K16: Erişilebilirlik etiketi bulunmalı");

  // K3 & K5: "Görüşümü yanlış yansıttı" seçilince açıklama alanı açık kalır, Türkçe karakterler & satır sonları korunur
  await api.sendArenaDuelFeedback(0, "misrepresented");
  assert.equal(state.activeArenaDuel.rounds[0].userFeedback, "misrepresented");
  const trReason = "Ben bütün ölçütlerin göreceli olduğunu söylemedim.\nNesnel ölçümlerin değerini kabul ediyorum: ğüşıöçĞÜŞİÖÇ.";
  api.updateArenaDuelFeedbackDraft(0, trReason);
  assert.equal(networkCalls.length, 0, "Tuş vuruşunda ve izin kapalıyken ağ çağrısı olmamalı");

  // K10: İzin kapalıyken Kaydet yalnızca cihazda saklar, sunucuya göndermez
  const saveLocal = await api.saveArenaDuelFeedbackReason(0);
  assert.equal(saveLocal.ok, true);
  assert.equal(state.activeArenaDuel.rounds[0].feedbackReason, trReason);
  assert.equal(state.activeArenaDuel.rounds[0].feedbackStatus, "Cihazda kaydedildi.");
  assert.equal(networkCalls.length, 0, "Ortak eğitim izni kapalıyken sunucuya metin gönderilmemeli");

  // K6: Tür değiştirme (misrepresented -> helpful): taslak yerel olarak korunur, aktif gerekçe temizlenir
  await api.sendArenaDuelFeedback(0, "helpful");
  assert.equal(state.activeArenaDuel.rounds[0].feedbackReason, null);
  assert.equal(state.activeArenaDuel.rounds[0].feedbackDraftReason, trReason, "Taslak kaybolmamalı");

  // K7: Geri dönüp açıklama düzenleme ve silme
  await api.sendArenaDuelFeedback(0, "misrepresented");
  await api.saveArenaDuelFeedbackReason(0, "Düzenlenmiş gerekçe: öznel yorum aşamasını kastettim.");
  assert.equal(state.activeArenaDuel.rounds[0].feedbackReason, "Düzenlenmiş gerekçe: öznel yorum aşamasını kastettim.");

  await api.deleteArenaDuelFeedbackReason(0);
  assert.equal(state.activeArenaDuel.rounds[0].feedbackReason, null);
  assert.equal(state.activeArenaDuel.rounds[0].feedbackDraftReason, "");
  assert.equal(state.activeArenaDuel.rounds[0].feedbackStatus, "Geri bildirim silindi.");
});

test("K8, K9, K11, K12, K13, K14, K15 & K20: Gerçek geçici SQLite üzerinde yetkilendirme, tekrar gönderim, eski NULL kayıtlar, Gazali referans senaryosu ve HTTP 503", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-s22-1-"));
  const dbPath = path.join(tmpDir, "arena-duel.sqlite");
  const db = createRealSqliteD1Adapter(dbPath);

  try {
    // 1. Tüm göçleri (0006 + 0007 + 0008) gerçek SQLite üzerinde uygula
    db.execScript(fs.readFileSync(path.join(REPO_ROOT, "migrations/0006_arena_duel_learning_events.sql"), "utf8"));
    db.execScript(fs.readFileSync(path.join(REPO_ROOT, "migrations/0007_arena_duel_revocations.sql"), "utf8"));

    // K15: 0008 öncesi eski gerekçesiz kayıt ekle, sonra 0008 göçünü uygula
    await db.prepare(`INSERT INTO arena_duel_learning_events (
      event_id, duel_id, turn_id, parent_turn_id, consent_scope, consent_version,
      philosopher_id, user_move_type, sade_move_type, response_source,
      review_status, user_feedback, event_json, created_at, updated_at
    ) VALUES (?, ?, ?, NULL, 'duel_text_contribution', 1, 'kant', 'distinction', 'define_concept', 'gemini', 'unreviewed', 'helpful', ?, ?, ?)`).bind(
      "legacy_ev_1",
      "legacy_duel_1",
      "legacy_ev_1",
      JSON.stringify({
        schemaVersion: "arena-duel-event-v1",
        eventId: "legacy_ev_1",
        duelId: "legacy_duel_1",
        turnId: "legacy_ev_1",
        philosopherId: "kant",
        consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: 1 },
        observation: { openingCritique: "İlke", userArgument: "Eski kayıt argümanı", philosopherReply: "Eski yanıt" },
        userFeedback: "helpful",
        review: { status: "unreviewed", reviewedRelevanceLabel: null }
      }),
      "2026-12-10T00:00:00Z",
      "2026-12-10T00:00:00Z"
    ).run();

    db.execScript(fs.readFileSync(path.join(REPO_ROOT, "migrations/0008_arena_duel_explainable_feedback.sql"), "utf8"));
    const legacyRow = await db.prepare("SELECT event_id, feedback_reason, owner_token_hash FROM arena_duel_learning_events WHERE event_id = ?").bind("legacy_ev_1").first();
    assert.equal(legacyRow.event_id, "legacy_ev_1");
    assert.equal(legacyRow.feedback_reason, null, "K15: Eski kayıt NULL gerekçeyle geçerli kalmalı");

    // K13: Eski sahipsiz kayıt üzerinde yetkisiz PATCH/DELETE fail-closed 403 dönmeli
    const env = { SOCRATEST_DB: db };
    const unauthorizedLegacyPatch = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Origin: "https://socratest.example" },
        body: JSON.stringify({ eventId: "legacy_ev_1", userFeedback: "unhelpful", feedbackReason: "Yetkisiz" })
      }),
      env
    );
    assert.equal(unauthorizedLegacyPatch.status, 403);

    // K20: Gazali referans senaryosu
    const ghazaliPersona = resolvePhilosopherById("al_ghazali");
    let ghazaliDuel = createArenaDuelSession({
      duelId: "duel_ghazali_ref",
      philosopher: ghazaliPersona,
      openingCritique: "Akıl yürütmenin kesin sandığı dayanakların yanılma payını hiç sınadın mı?",
      topic: "Görecelilik ve Ölçüm"
    });
    const userArg = "Burada göreceliliği yok sayamayız. Bazı ölçümler ve analizler çok değerli olabilir; ancak kişinin kendi değer yargılarına dayanarak yorum yapması öznel sonuçlara yol açabilir.";
    const ghazaliReply = "Eğer her ölçüt kişinin kendi bağlamına göre değişirse, hakikatin sabit temeli nerede kalacak?";
    const userReason = "Ben bütün ölçütlerin göreceli olduğunu söylemedim. Nesnel ölçümlerin değerini kabul ediyorum. Söylediğim şey, bu ölçümlerin yorumlanmasında kişinin öznel değer yargılarının etkili olabileceğiydi.";

    ghazaliDuel = appendArenaDuelRound(ghazaliDuel, {
      turnId: "turn_ghazali_1",
      userArgument: userArg,
      philosopherReply: ghazaliReply,
      sadeMoveType: "probe_assumption",
      source: "gemini",
      modelVersion: "gemini-2.5-flash",
      promptVersion: "arena-duel-v2"
    });

    const eventPayload = buildArenaDuelLearningEvent({
      eventId: "turn_ghazali_1",
      duelSession: ghazaliDuel,
      roundRecord: ghazaliDuel.rounds[0],
      consentScope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION,
      consentVersion: ARENA_DUEL_TEXT_CONSENT_VERSION
    });
    assert.equal(eventPayload.philosopherId, "al_ghazali");
    assert.equal(eventPayload.philosopherPersonaVersion, PHILOSOPHER_PERSONA_CATALOG_VERSION);

    // İlk kayıt -> 201 + accessToken
    const post1 = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://socratest.example" },
        body: JSON.stringify(eventPayload)
      }),
      env
    );
    assert.equal(post1.status, 201);
    const post1Body = await post1.json();
    const ownerToken = post1Body.accessToken;
    assert.ok(ownerToken && ownerToken.length >= 64);

    // K8: Aynı turun tekrar gönderilmesi kayıt sayısını şişirmez
    const postDup = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.example",
          [ARENA_DUEL_TOKEN_HEADER]: ownerToken
        },
        body: JSON.stringify(eventPayload)
      }),
      env
    );
    assert.equal(postDup.status, 200);
    const countAfterDup = await db.prepare("SELECT COUNT(*) as c FROM arena_duel_learning_events WHERE duel_id = ?").bind("duel_ghazali_ref").first();
    assert.equal(countAfterDup.c, 1);

    // K13: Başka kullanıcı (token yok veya yanlış token) okuyamaz (GET 405), değiştiremez (PATCH 403), silemez (DELETE 403)
    const getRes = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning?duelId=duel_ghazali_ref", {
        method: "GET",
        headers: { Origin: "https://socratest.example" }
      }),
      env
    );
    assert.equal(getRes.status, 405, "GET ile yetkisiz okuma mümkün olmamalı");

    const wrongTokenPatch = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.example",
          [ARENA_DUEL_TOKEN_HEADER]: "f".repeat(64)
        },
        body: JSON.stringify({ eventId: "turn_ghazali_1", userFeedback: "misrepresented", feedbackReason: "Saldırgan metni" })
      }),
      env
    );
    assert.equal(wrongTokenPatch.status, 403, "Yanlış belirteçle PATCH reddedilmeli");

    const wrongTokenDelete = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning?duelId=duel_ghazali_ref", {
        method: "DELETE",
        headers: { Origin: "https://socratest.example", [ARENA_DUEL_TOKEN_HEADER]: "f".repeat(64) }
      }),
      env
    );
    assert.equal(wrongTokenDelete.status, 403, "Yanlış belirteçle DELETE reddedilmeli");

    // Sahibi Gazali gerekçesini gönderir -> 200
    const ownerPatch = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.example",
          [ARENA_DUEL_TOKEN_HEADER]: ownerToken
        },
        body: JSON.stringify({
          eventId: "turn_ghazali_1",
          userFeedback: "misrepresented",
          feedbackReason: userReason
        })
      }),
      env
    );
    assert.equal(ownerPatch.status, 200);

    // K14 & K20: Kayıt doğru kullanıcı ifadesi + Gazali yanıtıyla bağlı, ancak ASLA otomatik 'reviewed' veya doğrulanmış yanlış atıf değil
    const savedRow = await db.prepare("SELECT * FROM arena_duel_learning_events WHERE event_id = ?").bind("turn_ghazali_1").first();
    assert.equal(savedRow.user_feedback, "misrepresented");
    assert.equal(savedRow.feedback_reason, userReason);
    assert.equal(savedRow.review_status, "disputed", "misrepresented otomatik 'reviewed' olmamalı");
    assert.equal(savedRow.philosopher_persona_version, PHILOSOPHER_PERSONA_CATALOG_VERSION);
    const savedJson = JSON.parse(savedRow.event_json);
    assert.equal(savedJson.observation.userArgument, userArg);
    assert.equal(savedJson.observation.philosopherReply, ghazaliReply);
    assert.equal(savedJson.review.reviewedRelevanceLabel, null, "K14: Otomatik doğrulanmış etiket üretilmemeli");
    assert.equal(savedJson.feedback.isHumanReviewed, false);
    assert.equal(savedJson.feedback.reviewStatus, "pending_review");

    // Dışa aktarımda inceleme bekleyen aday olarak kalır, requireHumanReview: true altında eğitim verisine otomatik sızmaz
    const exportedHumanOnly = exportConsentEligibleDuelRecords([savedRow], { requireHumanReview: true });
    assert.equal(exportedHumanOnly.counts.exported, 0, "K14: İncelenmemiş misrepresented kaydı insan-onaylı eğitim kümesine girmemeli");
    const exportedReviewPool = exportConsentEligibleDuelRecords([savedRow], { requireHumanReview: false });
    assert.equal(exportedReviewPool.counts.exported, 1);
    assert.equal(exportedReviewPool.records[0].feedback.reason, userReason);
    assert.equal(exportedReviewPool.records[0].philosopherPersonaVersion, PHILOSOPHER_PERSONA_CATALOG_VERSION);

    // K12: Sahibi siler -> gecikmiş yeni tur POST 410 duel_revoked alır
    const ownerDelete = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning?duelId=duel_ghazali_ref", {
        method: "DELETE",
        headers: { Origin: "https://socratest.example", [ARENA_DUEL_TOKEN_HEADER]: ownerToken }
      }),
      env
    );
    assert.equal(ownerDelete.status, 200);
    const latePost = await handleArenaDuelLearningRequest(
      new Request("https://socratest.example/api/arena-duel-learning", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://socratest.example",
          [ARENA_DUEL_TOKEN_HEADER]: ownerToken
        },
        body: JSON.stringify({ ...eventPayload, eventId: "turn_ghazali_late", turnId: "turn_ghazali_late" })
      }),
      env
    );
    assert.equal(latePost.status, 410);

    // K9 & K11: Tarayıcıda HTTP 503 başarısız sayılır; tam yerel modda sıfır ağ çağrısı yapılır
    let localModeNetworkCalls = 0;
    const loaded = await loadSocratestBrowserEngine(REPO_ROOT, {
      fetch: async () => {
        localModeNetworkCalls += 1;
        return { ok: false, status: 503, json: async () => ({ ok: false, code: "unavailable" }) };
      }
    });
    const uiApi = loaded.exports;
    uiApi.state.arenaCritiques = [
      { id: "al_ghazali", name: "Gazali", tradition: "Epistemoloji", stance: "Kuşku", response: ghazaliReply }
    ];
    uiApi.setPrivacyMode("full_local");
    uiApi.setArenaDuelTextConsent(true);
    uiApi.openArenaDuel(0);
    uiApi.state.activeArenaDuel = appendArenaDuelRound(uiApi.state.activeArenaDuel, {
      turnId: "turn_local_k11",
      userArgument: userArg,
      philosopherReply: ghazaliReply,
      source: "local"
    });
    await uiApi.sendArenaDuelFeedback(0, "misrepresented");
    await uiApi.saveArenaDuelFeedbackReason(0, userReason);
    assert.equal(localModeNetworkCalls, 0, "K11: Tam yerel modda sıfır ağ çağrısı");
    assert.equal(uiApi.state.activeArenaDuel.rounds[0].feedbackStatus, "Yalnızca yerel olarak saklandı.");

    // Şimdi hibrit + izin açıkken HTTP 503 dönünce başarı mesajı gösterilmemeli (K9)
    uiApi.setPrivacyMode("hybrid");
    loaded.window.__socratestMockBackend = true;
    uiApi.setArenaDuelTextConsent(true);
    const failRes = await uiApi.saveArenaDuelFeedbackReason(0, userReason);
    assert.equal(failRes.ok, false);
    assert.equal(uiApi.state.activeArenaDuel.rounds[0].feedbackStatus, "Gönderim başarısız.", "K9: 503 hatasında başarı mesajı gösterilmemeli");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("K17 & Persona Integrity (P1 Farabi, P2 Nietzsche, P3 Gazali, P4 Kant): Filozofların özgün kimlikleri ve Arena seçimleri korunur", () => {
  // P1 — Farabi
  const farabi = resolvePhilosopherById("farabi");
  assert.ok(farabi && farabi.id === "farabi");
  assert.equal(farabi.personaVersion, PHILOSOPHER_PERSONA_CATALOG_VERSION);
  const farabiRaw = CURATED_PHILOSOPHERS.find(p => p.id === "farabi");
  assert.ok(/erdemli|ortak iyi|toplum/i.test(`${farabiRaw.tradition} ${farabiRaw.curatedViewTr} ${farabiRaw.arenaChallengeTemplateTr}`),
    "P1: Farabi erdemli toplum ve ortak iyi eksenini korumalı");

  // P2 — Nietzsche
  const nietzsche = resolvePhilosopherById("nietzsche");
  assert.ok(nietzsche && nietzsche.id === "nietzsche");
  const nietzscheRaw = CURATED_PHILOSOPHERS.find(p => p.id === "nietzsche");
  assert.ok(/değer|perspektiv|sına|kalıp/i.test(`${nietzscheRaw.tradition} ${nietzscheRaw.curatedViewTr} ${nietzscheRaw.arenaChallengeTemplateTr}`),
    "P2: Nietzsche değerlerin yeniden değerlendirilmesi ve perspektivizm eksenini korumalı");

  // P3 — Gazali
  const ghazali = resolvePhilosopherById("al_ghazali");
  assert.ok(ghazali && ghazali.id === "al_ghazali");
  const ghazaliRaw = CURATED_PHILOSOPHERS.find(p => p.id === "al_ghazali");
  assert.ok(/kuşku|niyet|kesinlik|epistemoloji/i.test(`${ghazaliRaw.era} ${ghazaliRaw.tradition} ${ghazaliRaw.curatedViewTr} ${ghazaliRaw.arenaChallengeTemplateTr}`),
    "P3: Gazali yöntemli kuşku ve içsel niyet eksenini korumalı");

  // P4 — Kant
  const kant = resolvePhilosopherById("kant");
  assert.ok(kant && kant.id === "kant");
  const kantRaw = CURATED_PHILOSOPHERS.find(p => p.id === "kant");
  assert.ok(/ödev|evrensel|niyet|onur/i.test(`${kantRaw.era} ${kantRaw.tradition} ${kantRaw.curatedViewTr} ${kantRaw.arenaChallengeTemplateTr}`),
    "P4: Kant ödev, niyet ve evrenselleştirilebilirlik eksenini korumalı");

  // 4 filozofun temel eksen vektörleri ve itiraz çerçeveleri birbirinden belirgin biçimde ayrışmalı (tek tipleşme yok)
  const challengeSet = new Set([farabiRaw, nietzscheRaw, ghazaliRaw, kantRaw].map(p => p.arenaChallengeTemplateTr));
  assert.equal(challengeSet.size, 4, "Filozoflar tek tip karaktere indirgenmemeli");

  // Arena seçimi bozulmamış olmalı
  const panel = selectDynamicArenaPanel({ topic: "Özgürlük ve Toplumsal Düzen", vectors: { society: 50, ethics: 40 } });
  assert.equal(panel.length, 4);
  assert.equal(panel[0].id, "socrates");

  // Güvenlik: 500 karakter üstü gerekçe strict doğrulamada reddedilir
  assert.equal(sanitizeFeedbackReason("a".repeat(501), { strict: true }), undefined);
  assert.equal(validateArenaDuelFeedbackPatch({ eventId: "ev_1234", userFeedback: "misrepresented", feedbackReason: "a".repeat(501) }), null);
  assert.equal(validateArenaDuelLearningUpload({ schemaVersion: "arena-duel-event-v1" }), null);
});
