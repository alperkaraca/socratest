import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createEmptySadeExperienceStore,
  recordSadeMoveSignal,
  recommendSadeMoveFromExperience,
  getSadeExperienceSummary
} from "../src/strategy/sade-experience-store.js";
import { buildSocraticMoveBrief } from "../src/strategy/socratic-move-brief.js";
import { onRequestPost } from "../functions/api/socratest.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("S14-1: SADE experience store records text-free signals, learns hints, and never stores raw user text", () => {
  let store = createEmptySadeExperienceStore();
  store = recordSadeMoveSignal(store, {
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    preference: "deep",
    feedback: "helpful",
    rawUserText: "Bu gizli metin asla kaydedilmemeli"
  });
  store = recordSadeMoveSignal(store, {
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    feedback: "helpful"
  });
  store = recordSadeMoveSignal(store, {
    moveType: "consequence_tradeoff",
    toneRegister: "everyday",
    sourceMode: "local",
    feedback: "not_helpful"
  });

  const serialized = JSON.stringify(store);
  assert.ok(!serialized.includes("gizli metin"), "Raw user text must never enter experience store");
  assert.equal(store.totalInteractions, 3);
  assert.equal(store.hybridTurns, 2);
  assert.equal(store.localTurns, 1);

  const hint = recommendSadeMoveFromExperience(store);
  assert.ok(hint, "Hint should activate after 3+ interactions");
  assert.equal(hint.dominantRegister, "balanced");
  assert.equal(hint.preferredStyle, "deep");
  assert.equal(hint.topPerformingMove, "assumption_probe");

  const summary = getSadeExperienceSummary(store);
  assert.equal(summary.totalInteractions, 3);
  assert.equal(summary.topPerformingMove, "assumption_probe");
});

test("S14-2: buildSocraticMoveBrief handles substantive unmarked answers and guided preferences", () => {
  const brief = buildSocraticMoveBrief({
    answerText: "İki farklı karar mekanizması ile alınacak kararın daha güçlü bir karar biçimine bürüneceğini düşünüyorum.",
    domain: "Yapay Zekâ ve Kararlar",
    guidedPreference: "deep"
  });
  assert.equal(brief.moveType, "assumption_probe", "Substantive multi-concept answer without 'çünkü' should trigger assumption_probe");
  assert.equal(brief.guidedPreference, "deep");
  assert.ok(brief.anchorTerms.includes("karar") || brief.anchorTerms.includes("mekanizması"));
  assert.match(brief.logicalTension, /derinleştirmek|örtük varsayım/);
});

test("S14-3: functions/api/socratest.js portrait_synthesis returns unique hybrid portrait and rejects forbidden clinical labels", async () => {
  // Valid unique hybrid portrait
  const validFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              portraitTitle: "Çift Mekanizmalı Doğrulama Arayan Düşünür",
              portraitSummary: "Yapay zekâ ve insan muhakemesini birbirini tamamlayan iki ayrı sağlama mekanizması olarak konumlandırdın. Tek bir otoriteye yaslanmak yerine çapraz kontrolü kararın güvencesi saydın.",
              maieuticSynthesis: "İlk adımda iki mekanizmanın kararı güçlendireceğini savundun; ardından bunun temelinin birbirini tamamlayan sağlama düşüncesi olduğunu netleştirdin.",
              closingQuestion: "İki farklı karar mekanizması aynı kör noktayı paylaştığında, bu sağlama gerçekten güvenilir kalır mı?"
            })
          }]
        }
      }]
    })
  });

  const req = new Request("https://socratest.alperkaraca.workers.dev/api/socratest", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.14" },
    body: JSON.stringify({
      mode: "portrait_synthesis",
      topic: "Yapay Zekâ ve Kararlar",
      dialogueMode: "guided",
      toneRegister: "balanced",
      confirmedStatements: ["İki farklı karar mekanizması kararı güçlendirir."],
      concepts: ["karar", "sağlama"],
      transcript: [
        { question: "Bir işe kimin alınacağına yapay zekâ karar vermeli mi?", rawText: "İki farklı karar mekanizması ile alınacak kararın daha güçlü olacağını düşünüyorum." }
      ]
    })
  });

  const res = await onRequestPost({
    request: req,
    env: { GEMINI_API_KEY: "test-key" },
    _fetch: validFetch
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.portrait.portraitTitle, "Çift Mekanizmalı Doğrulama Arayan Düşünür");
  assert.ok(body.portrait.closingQuestion.includes("kör noktayı"));

  // Forbidden diagnostic label must be rejected with fallback: true
  const unsafeFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              portraitTitle: "Üstün Zekalı Analitik Kişilik",
              portraitSummary: "Yüksek IQ ve zeka puanı gösteren bu yanıtların senin kişilik bozukluğu taşımadığını gösteriyor.",
              maieuticSynthesis: "Çok yüksek zekâ sergiledin.",
              closingQuestion: "Bunun hakkında ne düşünüyorsun?"
            })
          }]
        }
      }]
    })
  });

  const req2 = new Request("https://socratest.alperkaraca.workers.dev/api/socratest", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.15" },
    body: JSON.stringify({
      mode: "portrait_synthesis",
      topic: "Yapay Zekâ ve Kararlar",
      transcript: [{ question: "Soru", rawText: "Cevap metni." }]
    })
  });

  const res2 = await onRequestPost({
    request: req2,
    env: { GEMINI_API_KEY: "test-key" },
    _fetch: unsafeFetch
  });
  assert.equal(res2.status, 502);
  const body2 = await res2.json();
  assert.equal(body2.ok, false);
  assert.equal(body2.fallback, true);
});

test("S14-4: index.html unlocks hybrid guided dialogue & portrait synthesis while strictly preserving full_local privacy", () => {
  const html = readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const flowCtrl = readFileSync(path.join(repoRoot, "src/controllers/dialogue-flow-controller.js"), "utf8");
  const reqCtrl = readFileSync(path.join(repoRoot, "src/controllers/dialogue-request-controller.js"), "utf8");
  const combined = html + "\n" + flowCtrl + "\n" + reqCtrl;
  assert.ok(!html.includes('state.privacyMode === "full_local" || (state.guidedDialogue && state.view !== "welcome")'),
    "canReachBackend must no longer hard-block guidedDialogue");
  assert.ok(html.includes('if (state.privacyMode === "full_local") return false;'),
    "full_local privacy guard must remain strictly enforced");
  assert.ok(combined.includes("fetchHybridPortraitSynthesis(portraitRes)"),
    "finishDialogue must trigger hybrid portrait synthesis when backend is reachable");
  assert.ok(combined.includes("portraitSourceBadge"),
    "Result hero must show transparent SADE/Gemini provenance badge");
  assert.ok(combined.includes("recordSadeMoveSignal"),
    "index.html must record text-free SADE experience signals");
});
