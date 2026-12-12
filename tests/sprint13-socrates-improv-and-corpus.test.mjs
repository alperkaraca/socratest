import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import {
  buildSocraticMoveBrief,
  inferDialogueRegister,
  extractAnchorTerms
} from "../src/strategy/socratic-move-brief.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("S13-1: buildSocraticMoveBrief extracts anchor terms, register, and move type cleanly", () => {
  const everyday = buildSocraticMoveBrief({
    answerText: "Bence yanlış, çünkü arkadaşım üzülür ve bana güveni kalmaz."
  });
  assert.equal(everyday.moveType, "consequence_tradeoff");
  assert.equal(everyday.reasonType, "consequence");
  assert.equal(everyday.toneRegister, "everyday");
  assert.ok(everyday.anchorTerms.includes("arkadaşım") || everyday.anchorTerms.includes("güveni"));

  const philosophical = buildSocraticMoveBrief({
    answerText: "Kategorik ödev etiği ve normatif ilkeler açısından bakıldığında, bireysel özerklik ile evrensel ahlak yasası arasında kavramsal bir gerilim doğar; dolayısıyla sonuççu gerekçeler tek başına yeterli değildir."
  });
  assert.equal(philosophical.toneRegister, "philosophical");
  assert.ok(extractAnchorTerms("Dün akşam kafede yanlış bilgi yüzünden zarar gördü").includes("kafede"));
  assert.equal(inferDialogueRegister([], "Evet bence doğru olur."), "everyday");
});

test("S13-2: getRelevantCorpusWorks adapts to dialogue topic instead of always putting Apologia first", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  const st = eng.state;

  // Case A: AI / algorithm topic
  st.axioms = [];
  st.vectors = { ethics: 0, epistemology: 0, agency: 0, ontology: 0, society: 0, meaning: 0 };
  st.customTopic = "Bir işe kimin alınacağına yapay zekâ ve algoritmalar karar vermeli mi?";
  st.transcript = [{ stage: 1, question: st.customTopic, rawText: "Özgeçmiş ve performans verimliliği tek başına adalet sağlamaz.", isCustom: true }];
  const aiWorks = eng.getRelevantCorpusWorks();
  assert.equal(aiWorks.length, 3);
  assert.notEqual(aiWorks[0].id, "plato_apology", "AI topic should not default to Apologia #1");
  assert.ok(aiWorks.some(w => w.id === "han_burnout" || w.id === "rawls_justice"), "AI topic should surface Han or Rawls");

  // Case B: Freedom / neighbor noise topic
  st.customTopic = "Komşuların rahatsız oluyorsa evinde yüksek sesle müzik dinleme özgürlüğün olmalı mı?";
  st.transcript = [{ stage: 1, question: st.customTopic, rawText: "Bireysel özgürlük başkasına zarar verince sınırlandırılmalıdır.", isCustom: true }];
  const freedomWorks = eng.getRelevantCorpusWorks();
  assert.notEqual(freedomWorks[0].id, "plato_apology", "Freedom topic should not default to Apologia #1");
  assert.ok(freedomWorks.some(w => w.id === "mill_liberty"), "Freedom/harm topic should surface Mill's On Liberty");

  // Case C: Justice / group work fairness topic
  st.customTopic = "Grup işinde herkes aynı notu mu almalı, daha çok emek veren mi yüksek not almalı?";
  st.transcript = [{ stage: 1, question: st.customTopic, rawText: "Hakkaniyet ve eşit dağıtım için emek dikkate alınmalı.", isCustom: true }];
  const justiceWorks = eng.getRelevantCorpusWorks();
  assert.notEqual(justiceWorks[0].id, "plato_apology", "Justice topic should not default to Apologia #1");
  assert.ok(justiceWorks.some(w => w.id === "rawls_justice"), "Fairness topic should surface Rawls");
});

test("S13-3: functions/api/socratest.js unlocks improvisational Socrates for sadeMoveBrief while keeping strict contradiction lock", () => {
  const apiSource = readFileSync(new URL("../functions/api/socratest.js", import.meta.url), "utf8");
  assert.ok(apiSource.includes("STRICT_SADE_STRATEGIES"), "Must isolate strict strategies");
  assert.ok(apiSource.includes("SADE-GÜDÜMLÜ DOĞAÇLAMA SOKRATES KURALI"), "Must include improvisational Socrates guide");
  assert.ok(apiSource.includes("sadeHamleBrifingi: sadeMoveBrief"), "Must pass move brief in prompt JSON");
  assert.ok(apiSource.includes("contradiction_probe") && apiSource.includes("AYNEN ve değiştirmeden yaz"), "Must preserve strict contradiction lock");
});

test("S13-4: index.html preserves improvised hybrid question and options on custom answers while keeping local fallback", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const flowCtrl = readFileSync(new URL("../src/controllers/dialogue-flow-controller.js", import.meta.url), "utf8");
  const reqCtrl = readFileSync(new URL("../src/controllers/dialogue-request-controller.js", import.meta.url), "utf8");
  const combined = html + "\n" + flowCtrl + "\n" + reqCtrl;
  assert.ok(combined.includes("const hasImprovisedHybridTurn = sourceMode === \"gemini\""), "Must detect improvised hybrid turns");
  assert.ok(combined.includes("sadeMoveBrief: (customAnswer && !state.followUpPilot)"), "Must send sadeMoveBrief outside pilot mode");
  assert.ok(combined.includes("improvised: true"), "Must tag improvised hybrid adaptiveFollowUp metadata");
});
