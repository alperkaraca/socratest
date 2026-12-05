import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SCHEMA_QUANTIFIERS,
  UNSUPPORTED_QUANTIFIERS,
  normalizeQuantifier,
  canonicalQuantifierClass,
  SEMANTIC_SCHEMA
} from "../src/core/model.js";
import { createSession } from "../src/core/session.js";
import { LocalSemanticProvider } from "../src/semantic/local-semantic-provider.js";
import {
  validateAndGroundSemanticOutput,
  canonicalizeSemanticAtom,
  alignSemanticScope
} from "../src/semantic/validation-pipeline.js";
import { SEMANTIC_SYSTEM_INSTRUCTION } from "../functions/api/semantic-extract.js";
import { evaluateCases, evaluateSplitWithCache } from "../evaluation/run-semantic-eval.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function makeGeminiRaw(overrides) {
  return {
    quote: "Adalet evrenseldir.",
    statement: "Adalet evrenseldir.",
    subject: "adalet",
    predicate: "evrenseldir",
    object: "",
    concept: "adalet",
    modality: "descriptive",
    semanticCategory: "descriptive_assertion",
    polarity: "affirmative",
    negationScope: "none",
    quantifier: "no_quantifier",
    temporalContext: "genel",
    situationalContext: "genel",
    scope: "genel",
    speaker: "user",
    attribution: "",
    epistemicStatus: "certain",
    speechAct: "assertion",
    kind: "literal",
    atom: "adalet_evrenseldir",
    negated: false,
    conditions: [],
    exceptions: [],
    reasons: [],
    values: [],
    ...overrides
  };
}

test("S02.2-01. Niceleyici ayrımı: no_quantifier desteklenir, negative_universal/universal/existential/ambiguous engellenir, legacy none körlemesine açılmaz", () => {
  assert.ok(SCHEMA_QUANTIFIERS.includes("no_quantifier"));
  assert.ok(SCHEMA_QUANTIFIERS.includes("negative_universal"));
  assert.ok(!SCHEMA_QUANTIFIERS.includes("none"));
  assert.deepEqual(SEMANTIC_SCHEMA.properties.drafts.items.properties.quantifier.enum, SCHEMA_QUANTIFIERS);

  assert.equal(normalizeQuantifier("no_quantifier", "Adalet evrenseldir."), "unspecified");
  assert.equal(normalizeQuantifier("unspecified", "Adalet evrenseldir."), "unspecified");
  assert.equal(normalizeQuantifier("negative_universal", "Hiçbir insan özgür değildir."), "negative_universal");
  assert.equal(normalizeQuantifier("none", "Hiçbir insan özgür değildir."), "negative_universal");
  // Legacy "none" without negative quantifier cue MUST NOT be blindly flipped to "unspecified"
  assert.equal(normalizeQuantifier("none", "Adalet evrenseldir."), "none");
  assert.ok(UNSUPPORTED_QUANTIFIERS.has("none"));
  assert.ok(UNSUPPORTED_QUANTIFIERS.has("negative_universal"));

  // "evrensel" as predicate adjective is NOT universal quantification
  const localSimple = LocalSemanticProvider.extract("Adalet evrenseldir.");
  assert.equal(localSimple.drafts[0].quantifier, "unspecified");
  assert.equal(localSimple.drafts[0].kind, "literal");

  const localNegQuant = LocalSemanticProvider.extract("Hiçbir insan özgür değildir.");
  assert.equal(localNegQuant.drafts[0].quantifier, "negative_universal");
  assert.equal(localNegQuant.drafts[0].kind, "unformalized");

  const localAmbig = LocalSemanticProvider.extract("Her insan özgür değildir.");
  assert.equal(localAmbig.drafts[0].quantifier, "ambiguous");
  assert.equal(localAmbig.drafts[0].kind, "unformalized");

  assert.equal(canonicalQuantifierClass("no_quantifier"), canonicalQuantifierClass("unspecified"));
  assert.equal(canonicalQuantifierClass("negative_universal"), canonicalQuantifierClass("none"));
});

test("S02.2-02. Kanonik atom ve bağlam hizalaması: DC-03, CTX-03 ve HRN-03 gerçekçi Gemini çıktılarıyla SADE'de doğru sonuç verir", () => {
  // DC-03: inflected + negated atom forms align to identical positive canonical atom
  const dc1 = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({ quote: "Adalet evrenseldir.", atom: "adalet_evrenseldir", negated: false })]
  }, "Adalet evrenseldir.", "gemini");
  const dc2 = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({
      quote: "Adalet evrensel değildir.",
      statement: "Adalet evrensel değildir.",
      atom: "adalet_evrensel_degil",
      negated: true,
      polarity: "negative",
      negationScope: "predicate"
    })]
  }, "Adalet evrensel değildir.", "gemini");
  assert.equal(dc1.drafts[0].kind, "literal");
  assert.equal(dc2.drafts[0].kind, "literal");
  assert.equal(dc1.drafts[0].atom, "adalet_evrensel");
  assert.equal(dc2.drafts[0].atom, "adalet_evrensel");

  const sDc = createSession();
  sDc.acceptMany([
    { draft: dc1.drafts[0], source: "Adalet evrenseldir.", origin: "gemini" },
    { draft: dc2.drafts[0], source: "Adalet evrensel değildir.", origin: "gemini" }
  ]);
  assert.ok(sDc.graph().edges.some(e => e.relation === "contradicts"));

  // CTX-03: implicit pro-drop subject="ben" + locative prefix in atom + scope alignment
  const ctx1 = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({
      quote: "Evde sessiz kalırım.",
      statement: "Evde sessiz kalırım.",
      subject: "ben",
      predicate: "sessiz kalmak",
      situationalContext: "ev",
      scope: "genel",
      atom: "evde_sessiz_kalirim",
      negated: false
    })]
  }, "Evde sessiz kalırım.", "gemini");
  const ctx2 = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({
      quote: "Toplantıda sessiz kalmam.",
      statement: "Toplantıda sessiz kalmam.",
      subject: "ben",
      predicate: "sessiz kalmak",
      situationalContext: "toplantı",
      scope: "genel",
      atom: "toplantida_sessiz_kalmam",
      negated: true,
      polarity: "negative",
      negationScope: "predicate"
    })]
  }, "Toplantıda sessiz kalmam.", "gemini");
  assert.equal(ctx1.drafts[0].kind, "literal");
  assert.equal(ctx2.drafts[0].kind, "literal");
  assert.equal(ctx1.drafts[0].atom, "sessiz_kal");
  assert.equal(ctx2.drafts[0].atom, "sessiz_kal");
  assert.equal(ctx1.drafts[0].scope, "ev");
  assert.equal(ctx2.drafts[0].scope, "toplantı");

  const sCtx = createSession();
  sCtx.acceptMany([
    { draft: ctx1.drafts[0], source: "Evde sessiz kalırım.", origin: "gemini" },
    { draft: ctx2.drafts[0], source: "Toplantıda sessiz kalmam.", origin: "gemini" }
  ]);
  assert.ok(sCtx.graph().edges.some(e => e.relation === "context_difference"));

  // HRN-03: rule condition and standalone fact share identical controlled canonicalization -> Modus Ponens
  const hrn1 = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({
      quote: "Eğer bilgi doğrulanmış ise güvenilirdir.",
      statement: "Eğer bilgi doğrulanmış ise güvenilirdir.",
      subject: "bilgi",
      predicate: "güvenilirdir",
      kind: "rule",
      conditions: ["bilgi_doğrulanmış"],
      atom: "güvenilirdir",
      negated: false
    })]
  }, "Eğer bilgi doğrulanmış ise güvenilirdir.", "gemini");
  const hrn2 = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({
      quote: "Bilgi doğrulanmıştır.",
      statement: "Bilgi doğrulanmıştır.",
      subject: "bilgi",
      predicate: "doğrulanmıştır",
      kind: "literal",
      atom: "bilgi_dogrulanmistir",
      negated: false
    })]
  }, "Bilgi doğrulanmıştır.", "gemini");
  assert.equal(hrn1.drafts[0].conditions[0], "bilgi_dogrulanmis");
  assert.equal(hrn2.drafts[0].atom, "bilgi_dogrulanmis");

  const sHrn = createSession();
  sHrn.acceptMany([
    { draft: hrn1.drafts[0], source: "Eğer bilgi doğrulanmış ise güvenilirdir.", origin: "gemini" },
    { draft: hrn2.drafts[0], source: "Bilgi doğrulanmıştır.", origin: "gemini" }
  ]);
  assert.ok(sHrn.graph().nodes.some(n => n.status === "derived" && n.atom === "guvenilir"));
});

test("S02.2-03. Güvenlik sınırları korunur: farklı özneler birleşmez, deontik/niceleyici/atıf vakaları unformalized kalır", () => {
  const a1 = canonicalizeSemanticAtom("deniz_erken_uyandi", { foldAscii: true, quote: "Deniz erken uyandı." });
  const a2 = canonicalizeSemanticAtom("mert_erken_uyanmadi", { foldAscii: true, negated: true, quote: "Mert erken uyanmadı." });
  assert.notEqual(a1, a2);
  assert.equal(alignSemanticScope("genel", "kütüphane", "genel"), "kütüphane");

  const deo = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({
      quote: "Vatandaş oy vermek zorunda değil.",
      modality: "normative",
      semanticCategory: "normative_permission",
      negationScope: "obligation",
      kind: "literal",
      atom: "vatandas_oy_ver",
      negated: true
    })]
  }, "Vatandaş oy vermek zorunda değil.", "gemini");
  assert.equal(deo.drafts[0].kind, "unformalized");
  assert.ok(deo.drafts[0].triggeredGuards.some(g => g.startsWith("unsupported_negation_or_category_guard")));

  const attr = validateAndGroundSemanticOutput({
    drafts: [makeGeminiRaw({
      quote: "Bazıları devletin her zaman haklı olduğunu iddia ediyor.",
      speaker: "other",
      attribution: "bazıları",
      semanticCategory: "attributed_belief",
      epistemicStatus: "attributed",
      kind: "literal",
      atom: "devlet_hakli"
    })]
  }, "Bazıları devletin her zaman haklı olduğunu iddia ediyor.", "gemini");
  assert.equal(attr.drafts[0].kind, "unformalized");
  assert.ok(attr.drafts[0].triggeredGuards.some(g => g.startsWith("speaker_attribution_guard")));
});

test("S02.2-04. Benchmark bütünlüğü: TP+FP=0 tanımsız precision raporlar, sıfır formalizasyon başarı sayılmaz ve diagnostics üretilir", () => {
  const ds = JSON.parse(fs.readFileSync(path.join(repoRoot, "datasets/tr-semantic-v1.json"), "utf8"));
  const smokeIds = new Set(["DC-03", "CTX-03", "DEO-03", "QNT-03", "ATTR-03", "HRN-03"]);
  const smokeCases = ds.cases.filter(c => smokeIds.has(c.id));

  // Simulate broken "all unformalized" parser (like pre-calibration quantifier="none")
  const allUnformalized = evaluateCases("B_broken_unformalized", smokeCases, (_tc, _idx, turnText) => ({
    ok: true,
    drafts: [{
      quote: turnText,
      statement: turnText,
      kind: "unformalized",
      atom: "",
      negated: false,
      scope: "genel",
      modality: "descriptive",
      semanticCategory: "descriptive_assertion",
      quantifier: "none",
      negationScope: "none",
      speaker: "user",
      attribution: "",
      epistemicStatus: "certain",
      speechAct: "assertion",
      conditions: [],
      exceptions: [],
      reasons: [],
      values: [],
      triggeredGuards: ["unsupported_quantifier_guard:none"]
    }]
  }));

  assert.equal(allUnformalized.metrics.formalizationCoverage, 0);
  assert.equal(allUnformalized.metrics.contradictionPrecision, null);
  assert.equal(allUnformalized.metrics.contradictionPrecisionStatus, "undefined_no_positive_predictions");
  assert.equal(allUnformalized.metrics.formalizationSafetySummary.isTrivialAbstention, true);
  assert.equal(allUnformalized.metrics.formalizationSafetySummary.passesSafetyAndCoverage, false);
  assert.equal(allUnformalized.caseDiagnostics.length, 6);
  assert.ok(allUnformalized.caseDiagnostics[0].propositions[0].triggeredGuards.includes("unsupported_quantifier_guard:none"));
});

test("S02.2-05. Gemini prompt kalibrasyonu ve 12 vakalık bağımsız genelleme seti doğrulaması", () => {
  assert.ok(SEMANTIC_SYSTEM_INSTRUCTION.includes("no_quantifier"));
  assert.ok(SEMANTIC_SYSTEM_INSTRUCTION.includes("negative_universal"));
  assert.ok(SEMANTIC_SYSTEM_INSTRUCTION.includes("evrensel"));

  const genDs = JSON.parse(fs.readFileSync(path.join(repoRoot, "datasets/tr-semantic-generalization-v1.json"), "utf8"));
  assert.equal(genDs.cases.length, 12);

  const res = evaluateSplitWithCache(genDs.cases, null);
  assert.equal(res.D_gold_sade.passedCases, 12);
  assert.equal(res.D_gold_sade.metrics.formalizationCoverage, 1);
  assert.equal(res.D_gold_sade.metrics.overFormalizationRate, 0);
  assert.equal(res.D_gold_sade.metrics.confusionMatrix.fp, 0);
  assert.equal(res.D_gold_sade.metrics.falseAttributionCount, 0);
  assert.equal(res.D_gold_sade.metrics.formalizationSafetySummary.passesSafetyAndCoverage, true);
});
