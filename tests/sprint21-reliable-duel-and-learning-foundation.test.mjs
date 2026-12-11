import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { hasTurkishTypoDefect } from "../functions/api/socratest.js";
import {
  createArenaDuelSession,
  evaluateUserDuelMove,
  buildLocalDuelReply,
  appendArenaDuelRound
} from "../src/experience/arena-duel.js";
import {
  resolvePhilosopherById,
  selectDynamicArenaPanel
} from "../src/experience/philosophical-affinities.js";
import { analyzeLocalCustomAnswer } from "../src/strategy/custom-answer-analysis.js";
import { detectLongRangeTension } from "../src/strategy/dialectical-tension.js";
import {
  CONSENT_SCOPES,
  ARENA_DUEL_TEXT_CONSENT_VERSION,
  buildArenaDuelLearningEvent,
  validateArenaDuelLearningUpload
} from "../src/strategy/arena-duel-learning-events.js";
import { handleArenaDuelLearningRequest } from "../src/server/arena-duel-learning-api.js";
import {
  exportConsentEligibleDuelRecords,
  splitDuelDatasetByDuelId,
  evaluateRelevanceBenchmark
} from "../learning/arena-duel-dataset.mjs";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

// Lightweight in-memory D1 mock for testing handleArenaDuelLearningRequest (K8, K9, K11)
function createMockDuelDb() {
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
            const deleted = rows.delete(args[0]) ? 1 : 0;
            return { meta: { changes: deleted } };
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
            for (const k of args) {
              if (revocations.has(k)) return revocations.get(k);
            }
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
            for (const k of args) {
              if (revocations.has(k)) hits.push(revocations.get(k));
            }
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

test("K1: Anlamsız 'muzlar/çaydanlıklar' metni 3 tekrar ve sıfır taviz altında üstünlük veya mat üretmez", () => {
  const nonsense = "Örneğin muzlar bugün mavi ayakkabılar giyiyor çünkü çaydanlıklar farklı bağlam içinde dans ediyor. O halde senin ölçütün kendi içinde çelişir; bu açıklama hem masa hem sandalye için birlikte geçerlidir.";
  const eval1 = evaluateUserDuelMove(nonsense, {
    topic: "Adalet",
    openingCritique: "Adil bir ilke herkese uygulanmalıdır."
  });
  assert.equal(eval1.relevanceLabel, "ilgisiz", "Anlamsız metin 'ilgisiz' sınıflanmalı");
  assert.equal(eval1.groundingSufficient, false);
  assert.ok(eval1.dialecticalActivityScore <= 25, `Skor 25 altında kalmalı, gelen: ${eval1.dialecticalActivityScore}`);
  assert.equal(eval1.assessment.relevantToClaim, "hayir");

  let session = createArenaDuelSession({
    philosopher: { id: "kant", name: "Immanuel Kant", tradition: "18. yy", stance: "Ödev Etiği" },
    openingCritique: "Adil bir ilke herkese uygulanmalıdır.",
    topic: "Adalet"
  });
  for (let i = 0; i < 3; i += 1) {
    const localReply = buildLocalDuelReply(session, nonsense);
    assert.equal(localReply.philosopherConceded, false, "Yerel yedek anlamsız metinde taviz vermemeli");
    session = appendArenaDuelRound(session, {
      userArgument: nonsense,
      philosopherReply: "Açılış itirazıyla bağ kurmayan bir ifade sundun; temel iddiam ayakta.",
      philosopherConceded: false,
      source: "gemini"
    });
  }
  assert.equal(session.status, "finished");
  assert.equal(session.verdict.outcome, "yetersiz_dayanak");
  assert.notEqual(session.verdict.outcome, "mat");
  assert.notEqual(session.verdict.outcome, "ustunluk");
  assert.equal(session.verdict.sufficientEvidence, false);
});

test("K2: Kısmi kabul yalnızca kabul edilen dar iddia kapsamında raporlanır (Konfüçyüs senaryosu)", () => {
  let session = createArenaDuelSession({
    philosopher: { id: "confucius", name: "Konfüçyüs", tradition: "Antik Çin · Erdem ve Toplumsal Uyum", stance: "İlişkisel Sorumluluk (Ren & Li)" },
    openingCritique: "Aile içi ahlaki sorumluluk ve erdem olmadan toplumsal düzen kurulamaz.",
    topic: "Aile Sorumluluğu ve Eğitim Hakkı"
  });
  const arg = "Aile içi ahlaki sorumluluk ile hukuken zorlanabilecek davranış arasındaki farkı ayırıyorum. Aile içinde erdemli davranış gerçekleşmediğinde gencin eğitim hakkı hukuki güvenceyle nasıl korunacak?";
  session = appendArenaDuelRound(session, {
    userArgument: arg,
    philosopherReply: "Aile içinde erdem işlemediğinde gencin eğitim hakkı için asgari hukuki güvence gerektiğini kabul ediyorum; yine de toplumsal bağın ahlaki temeli önemini korur.",
    philosopherConceded: true,
    concededScope: "Aile erdemi işlemediğinde gencin eğitim hakkı için asgari hukuki güvence",
    sadeMoveType: "none",
    source: "gemini"
  });
  assert.equal(session.status, "finished");
  assert.equal(session.verdict.outcome, "kismi_uzlasi");
  assert.ok(session.verdict.summaryTr.includes("bütün felsefesinin çürütüldüğü anlamına gelmez"));
  assert.ok(session.verdict.concededScopeTr.includes("eğitim hakkı"));
  assert.ok(session.verdict.evidenceQuotes.length >= 1 && arg.includes(session.verdict.evidenceQuotes[0].replace(/…$/, "")));
});

test("K3: Rawls ve Konfüçyüs tek kaynaktan doğru başlık, dönem ve içerikle çözülür; bilinmeyen kimlik Spinoza'ya düşmez", async () => {
  const rawls = resolvePhilosopherById("rawls");
  assert.ok(rawls);
  assert.equal(rawls.id, "rawls");
  assert.equal(rawls.name, "John Rawls");
  assert.ok(rawls.tradition.includes("Adalet") || rawls.era.includes("Adalet"));

  const confucius = resolvePhilosopherById("confucius");
  assert.ok(confucius);
  assert.equal(confucius.id, "confucius");
  assert.equal(confucius.name, "Konfüçyüs");

  assert.equal(resolvePhilosopherById("olmayan_filozof_xyz"), null, "Bilinmeyen kimlik başka filozofa düşmemeli");

  // Browser runtime check on openPhilosopherModal
  const loaded = await loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async () => ({ ok: false, status: 500, json: async () => ({}) })
  });
  const api = loaded.exports;
  loaded.document.getElementById("philosopherModal");
  const titleEl = loaded.document.getElementById("philosopherModalTitle");
  loaded.document.getElementById("philosopherModalSub");
  loaded.document.getElementById("philosopherModalContent");
  await api.openPhilosopherModal("rawls");
  assert.equal(titleEl.textContent, "John Rawls");
  assert.notEqual(titleEl.textContent, "Baruch Spinoza");

  await api.openPhilosopherModal("confucius");
  assert.equal(titleEl.textContent, "Konfüçyüs");

  await api.openPhilosopherModal("bilinmeyen_filozof_999");
  assert.equal(titleEl.textContent, "Filozof kaydı bulunamadı");
});

test("K4: Geciken Kant yanıtı, kapatılıp açılmış Mill düellosunu veya taslağını değiştirmez", async () => {
  let resolveKantFetch;
  const mockFetch = async () => new Promise(resolve => {
    resolveKantFetch = () => resolve({
      ok: true,
      json: async () => ({
        ok: true,
        source: "gemini",
        model: "gemini-test",
        reply: {
          philosopherReply: "Kant'ın geç gelen yanıtı — asla Mill oturumuna sızmamalı.",
          philosopherConceded: false,
          concededScope: "",
          sadeMoveType: "probe_assumption",
          refereeNote: "Geç gelen not"
        }
      })
    });
  });

  const loaded = await loadSocratestBrowserEngine(REPO_ROOT, { fetch: mockFetch });
  const api = loaded.exports;
  const state = api.state;
  state.privacyMode = "hybrid";
  state.engineMode = "hybrid";
  loaded.window.__socratestMockBackend = true;
  state.arenaCritiques = [
    { id: "kant", name: "Immanuel Kant", tradition: "18. yy", stance: "Ödev Etiği", response: "Evrensel yasa koşulsuzdur." },
    { id: "mill", name: "John Stuart Mill", tradition: "19. yy", stance: "Faydacılık", response: "Zarar ilkesi temeldir." }
  ];

  // 1. Kant düellosunu aç ve gecikecek isteği başlat
  api.openArenaDuel(0);
  const kantPromise = api.submitArenaDuelArgument("Örneğin somut bir zarar doğuyorsa evrensel yasa nasıl esner?");
  assert.equal(state.isLoadingArenaDuel, true);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(typeof resolveKantFetch, "function", "Kant fetch isteği havada olmalı");

  // 2. Yanıt gelmeden Kant düellosunu kapat
  api.closeArenaDuel();
  assert.equal(state.activeArenaDuel, null);
  assert.equal(state.isLoadingArenaDuel, false);

  // 3. Mill düellosunu aç ve taslak yaz
  api.openArenaDuel(1);
  state.arenaDuelDraft = "Mill için yazdığım yeni taslak.";

  // 4. Kant'ın geciken yanıtını çöz
  resolveKantFetch();
  await kantPromise;

  // Mill etkin kalmalı, Kant yanıtı sızmamış olmalı
  assert.equal(state.activeArenaDuel.philosopher.id, "mill");
  assert.equal(state.activeArenaDuel.rounds.length, 0);
  assert.equal(state.arenaDuelDraft, "Mill için yazdığım yeni taslak.");
  assert.equal(state.isLoadingArenaDuel, false);
});

test("K5 & K6: Türkçe yazım koruması doğru 'tamamlıyor/tamamlıyoruz/tamamlayan' biçimlerini geçirir, 'gerğek' ve bozuk biçimleri yakalar", () => {
  // K5: Doğru biçimler reddedilmemeli
  assert.equal(hasTurkishTypoDefect("Bu iki gerekçe birbirini tamamlıyor."), false);
  assert.equal(hasTurkishTypoDefect("Bu diyalogu tamamlıyoruz."), false);
  assert.equal(hasTurkishTypoDefect("Ödevini tamamlıyor ve eve dönüyor."), false);
  assert.equal(hasTurkishTypoDefect("Aynı ilkenin birbirini tamamlayan iki yönü vardır."), false);

  // Bozuk biçimler yakalanmalı
  assert.equal(hasTurkishTypoDefect("Bu gerğek bir durumdur."), true);
  assert.equal(hasTurkishTypoDefect("Sosyal bağlardan tamaml ile kopmak imkânsız."), true);
  assert.equal(hasTurkishTypoDefect("Hakikatin tekil bir merkeze indirgenağamayacağını savunuyorsun."), true);

  // K6: Önceden düzeltilmiş 'beklemiyorum', 'nedenim', 'tamamlayan' regresyonları geri gelmemeli
  const b1 = analyzeLocalCustomAnswer("Başkalarından özel bir karşılık beklemiyorum.");
  assert.ok(!b1.axioms.includes("constructed_meaning"), "'beklemiyorum' anlam inşası tetiklememeli");
  const b2 = analyzeLocalCustomAnswer("Bunu seçmemin temel nedenim arkadaşımın güvenini korumaktır.");
  assert.ok(!b2.axioms.includes("causal_determinism"), "'nedenim' otomatik determinizm üretmemeli");
  const tCheck = detectLongRangeTension({ transcript: [
    { stage: 1, rawText: "Dürüstlük ilkesi her koşulda korunmalıdır." },
    { stage: 2, rawText: "Aynı ilkenin birbirini tamamlayan iki yönü vardır." }
  ] });
  assert.equal(tCheck, null, "'tamamlayan' sahte istisna üretmemeli (gerçek çıktı null olmalı)");
});

test("K7: Olumlu/olumsuz özgür irade zıt yöne atanır; 'kanıt' saf akıl üretmez; istisna tanımama sahte istisna üretmez", () => {
  const ev = analyzeLocalCustomAnswer("Güvenilir kanıt ve nedensel bağlantı gerekir.");
  assert.ok(!ev.axioms.includes("mind_over_senses"), "'Güvenilir kanıt...' mind_over_senses üretmemeli");

  const posFw = analyzeLocalCustomAnswer("Özgür iradeye inanıyorum.");
  const negFw = analyzeLocalCustomAnswer("Özgür iradeye inanmıyorum.");
  assert.ok(posFw.effects.agency > 0 && posFw.axioms.includes("radical_freedom"));
  assert.ok(negFw.effects.agency < 0 && !negFw.axioms.includes("radical_freedom"));

  const t1 = detectLongRangeTension({ transcript: [
    { stage: 1, rawText: "Yalan söyleme ilkesi her zaman geçerlidir." },
    { stage: 2, rawText: "Yalan söyleme ilkesine hiçbir istisna tanımam." }
  ] });
  const t2 = detectLongRangeTension({ transcript: [
    { stage: 1, rawText: "Yalan söyleme ilkesi her zaman geçerlidir." },
    { stage: 2, rawText: "Yalan söyleme ilkesine istisna tanımıyorum." }
  ] });
  assert.equal(t1, null, "'hiçbir istisna tanımam' sahte istisna üretmemeli (gerçek çıktı null olmalı)");
  assert.equal(t2, null, "'istisna tanımıyorum' sahte istisna üretmemeli (gerçek çıktı null olmalı)");
});

test("K8, K9, K10, K11: İzin olmadan kayıt yok, tekrar/oy güncelleme şişirmez, userMoveType/sadeMoveType ayrı, review her zaman unreviewed", async () => {
  const db = createMockDuelDb();
  const env = { SOCRATEST_DB: db };

  // K8: İzin kapsamı olmadan reddedilmeli
  const unconsentedReq = new Request("https://socratest.example/api/arena-duel-learning", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://socratest.example" },
    body: JSON.stringify({
      schemaVersion: "arena-duel-event-v1",
      eventId: "ev_unconsented",
      duelId: "duel_1",
      turnId: "turn_1",
      philosopherId: "kant",
      consent: { scope: CONSENT_SCOPES.PERSONAL_HISTORY, version: 1 },
      observation: { openingCritique: "İlke", userArgument: "Cevap metni", philosopherReply: "Filozof yanıtı" },
      userMoveType: "distinction",
      sadeMoveType: "define_concept",
      provenance: { responseSource: "gemini" },
      automaticEvaluation: { relevanceLabel: "ilgili", dialecticalActivityScore: 60 }
    })
  });
  const unconsentedRes = await handleArenaDuelLearningRequest(unconsentedReq, env);
  assert.equal(unconsentedRes.status, 400);
  assert.equal(db.rows.size, 0);

  // K10 & K11: Geçerli izinli olay — istemci 'reviewed' göndermeye çalışsa bile sunucu 'unreviewed' zorlar
  let session = createArenaDuelSession({
    duelId: "duel_k9",
    philosopher: { id: "confucius", name: "Konfüçyüs", tradition: "Antik Çin", stance: "Ren & Li" },
    openingCritique: "Aile içi ahlak düzenin temelidir.",
    topic: "Aile ve Eğitim"
  });
  session = appendArenaDuelRound(session, {
    turnId: "turn_k9_1",
    userArgument: "Aile içi ahlak ile hukuki zorunluluk arasında ayrım yapıyorum; eğitim hakkı korunmalıdır.",
    philosopherReply: "Bu ayrımı anlıyorum; peki sınır nerede çizilecek?",
    sadeMoveType: "define_concept",
    source: "gemini"
  });
  const eventPayload = buildArenaDuelLearningEvent({
    eventId: "ev_k9_1",
    duelSession: session,
    roundRecord: session.rounds[0],
    consentScope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION,
    consentVersion: ARENA_DUEL_TEXT_CONSENT_VERSION
  });
  // K10: userMoveType ve sadeMoveType ayrı alanlar
  assert.equal(eventPayload.userMoveType, "distinction");
  assert.equal(eventPayload.sadeMoveType, "define_concept");

  // K11: İstemci review.status = "reviewed" enjekte etmeye çalışsın
  const tampered = { ...eventPayload, review: { status: "reviewed", reviewedRelevanceLabel: "ilgili" } };
  const validated = validateArenaDuelLearningUpload(tampered);
  assert.equal(validated.review.status, "unreviewed");
  assert.equal(validated.review.reviewedRelevanceLabel, null);

  // K9: Aynı olayın 2 kez gönderilmesi satır sayısını şişirmez (201 -> 200 already_recorded)
  const post1 = await handleArenaDuelLearningRequest(new Request("https://socratest.example/api/arena-duel-learning", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://socratest.example" },
    body: JSON.stringify(tampered)
  }), env);
  assert.equal(post1.status, 201);
  const post1Body = await post1.json();
  const ownerToken = post1Body.accessToken;
  assert.ok(ownerToken && ownerToken.length >= 32, "İlk kayıt sahiplik belirteci üretmeli");
  assert.equal(db.rows.size, 1);

  const post2 = await handleArenaDuelLearningRequest(new Request("https://socratest.example/api/arena-duel-learning", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://socratest.example", "X-Arena-Duel-Token": ownerToken },
    body: JSON.stringify(tampered)
  }), env);
  assert.equal(post2.status, 200);
  assert.equal(db.rows.size, 1);

  // K9: Oy değiştirme ve geri alma yeni tur oluşturmaz
  const patch1 = await handleArenaDuelLearningRequest(new Request("https://socratest.example/api/arena-duel-learning", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "Origin": "https://socratest.example", "X-Arena-Duel-Token": ownerToken },
    body: JSON.stringify({ eventId: "ev_k9_1", userFeedback: "helpful" })
  }), env);
  assert.equal(patch1.status, 200);
  assert.equal(db.rows.size, 1);
  assert.equal(db.rows.get("ev_k9_1").user_feedback, "helpful");

  const patchUndo = await handleArenaDuelLearningRequest(new Request("https://socratest.example/api/arena-duel-learning", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "Origin": "https://socratest.example", "X-Arena-Duel-Token": ownerToken },
    body: JSON.stringify({ eventId: "ev_k9_1", userFeedback: null })
  }), env);
  assert.equal(patchUndo.status, 200);
  assert.equal(db.rows.size, 1);
  assert.equal(db.rows.get("ev_k9_1").user_feedback, null);

  // K8: Tamamen yerel modda tarayıcıdan dışarıya hiçbir aktarım oluşmaz
  let fetchCalledInFullLocal = false;
  const loaded = await loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async () => { fetchCalledInFullLocal = true; return { ok: true, json: async () => ({}) }; }
  });
  const api = loaded.exports;
  const state = api.state;
  api.setPrivacyMode("full_local");
  api.setArenaDuelTextConsent(true);
  state.arenaCritiques = [
    { id: "kant", name: "Immanuel Kant", tradition: "18. yy", stance: "Ödev Etiği", response: "İlke geneldir." }
  ];
  api.openArenaDuel(0);
  await api.submitArenaDuelArgument("Örneğin somut bir koşulda bu ilke nasıl uygulanır?");
  assert.equal(fetchCalledInFullLocal, false, "Tam yerel modda dış ağ çağrısı yapılmamalı");
  assert.equal(state.activeArenaDuel.rounds[0].source, "local");
});

test("K12 & K13: Eğitim/test bölünmesinde düello veya kopya sızıntısı olmaz; izinsiz/geri çekilmiş kayıtlar dışa aktarılmaz", () => {
  const mk = (eventId, duelId, arg, scope = CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, gold = "ilgili") => ({
    eventId,
    duelId,
    turnId: eventId,
    topic: "Adalet",
    philosopherId: "rawls",
    consent: { scope, version: 1 },
    observation: { openingCritique: "Adalet hakkaniyettir.", userArgument: arg, philosopherReply: "Yanıt" },
    review: { status: "reviewed", reviewedRelevanceLabel: gold }
  });

  const raw = [
    mk("e1", "d1", "Adalet eşit fırsat gerektirir."),
    mk("e2", "d1", "Fırsat eşitliği olmadan hakkaniyet eksiktir."),
    mk("e3", "d2", "Adalet eşit fırsat gerektirir."), // d1 ile aynı metin kopyası!
    mk("e4", "d3", "Hukuki güvence en dezavantajlıyı korumalıdır."),
    mk("e5", "d4", "İzinsiz kayıt örneği.", CONSENT_SCOPES.PERSONAL_HISTORY),
    mk("e6", "d5", "Geri çekilmiş düello kaydı.")
  ];

  // K13: İzinsiz (d4) ve geri çekilmiş (d5) dışarıda kalmalı
  const exported = exportConsentEligibleDuelRecords(raw, {
    requireHumanReview: true,
    withdrawnDuelIds: new Set(["d5"])
  });
  assert.equal(exported.counts.missingConsent, 1);
  assert.equal(exported.counts.withdrawn, 1);
  assert.ok(exported.records.every(r => r.duelId !== "d4" && r.duelId !== "d5"));

  // K12: Aynı duelId iki tarafta birden olamaz ve kopya metin temizlenir
  const split = splitDuelDatasetByDuelId(exported.records, { testRatio: 0.5 });
  assert.equal(split.stats.duplicatesRemoved, 1, "Kopya örnek çıkarılmalı");
  const trainDuels = new Set(split.train.map(r => r.duelId));
  const testDuels = new Set(split.test.map(r => r.duelId));
  for (const d of trainDuels) {
    assert.ok(!testDuels.has(d), `Düello sızıntısı: ${d} hem train hem test içinde`);
  }

  // Değerlendirme aracı hata türlerini ölçer
  const bench = evaluateRelevanceBenchmark([
    {
      eventId: "b1", duelId: "bd1", topic: "Adalet", errorProbeTag: "nonsense_cue_words",
      observation: { openingCritique: "Adil ilke herkese uygulanır.", userArgument: "Örneğin muzlar mavi ayakkabı giyiyor çünkü çaydanlıklar dans ediyor." },
      goldRelevanceLabel: "ilgisiz"
    }
  ]);
  assert.equal(bench.accuracy, 1);
  assert.equal(bench.errorModes.nonsenseWithCueWordsHighScore, 0);
});

test("K14 & K15: Yeni SQL göçü eklemelidir; Arena seçimi, rotasyon ve 3 turluk düello akışı korunur", () => {
  const migSql = fs.readFileSync(path.join(REPO_ROOT, "migrations/0006_arena_duel_learning_events.sql"), "utf8");
  assert.ok(migSql.includes("CREATE TABLE IF NOT EXISTS arena_duel_learning_events"));
  assert.ok(!/DROP\s+TABLE/i.test(migSql), "Göç mevcut tabloları silmemeli");

  const p1 = selectDynamicArenaPanel({ topic: "Adalet ve Hukuk", vectors: { society: 60, ethics: 40 } });
  assert.equal(p1.length, 4);
  assert.equal(p1[0].id, "socrates");
  const p2 = selectDynamicArenaPanel({
    topic: "Adalet ve Hukuk",
    vectors: { society: 60, ethics: 40 },
    excludeIds: p1.slice(1).map(p => p.id)
  });
  assert.equal(p2.length, 4);
  assert.equal(p2[0].id, "socrates");
  assert.notDeepEqual(p1.slice(1).map(p => p.id), p2.slice(1).map(p => p.id), "Rotasyon farklı filozoflar getirmeli");
});
