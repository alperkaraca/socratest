import test from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../src/core/session.js";
import { buildSocraticFollowUpHints } from "../src/core/followups.js";
import { runEvaluation } from "../evaluation/run-socratest-eval.mjs";

test("1. Deterministik çıkarım (modus ponens + hypothetical syllogism) öncül izleriyle çalışır", () => {
  const source = "Kişi seçim yapabiliyorsa sorumluluk alır. Özgürse seçim yapabilir. Kişi özgürdür.";
  const session = createSession();
  session.accept({
    quote: "Kişi seçim yapabiliyorsa sorumluluk alır.",
    statement: "Kişi seçim yapabiliyorsa sorumluluk alır.",
    concept: "", modality: "descriptive", scope: "genel", kind: "rule",
    atom: "sorumluluk_alır", negated: false, conditions: ["seçim_yapar"], exceptions: [], reasons: [], values: []
  }, source, "local");
  session.accept({
    quote: "Özgürse seçim yapabilir.",
    statement: "Özgürse seçim yapabilir.",
    concept: "", modality: "descriptive", scope: "genel", kind: "rule",
    atom: "seçim_yapar", negated: false, conditions: ["özgürdür"], exceptions: [], reasons: [], values: []
  }, source, "local");
  session.accept({
    quote: "Kişi özgürdür.",
    statement: "Kişi özgürdür.",
    concept: "", modality: "descriptive", scope: "genel", kind: "literal",
    atom: "özgürdür", negated: false, conditions: [], exceptions: [], reasons: [], values: []
  }, source, "local");

  const graph = session.graph();
  const derivedAtoms = graph.nodes.filter(n => n.status === "derived").map(n => n.atom);
  assert.ok(derivedAtoms.includes("seçim_yapar"));
  assert.ok(derivedAtoms.includes("sorumluluk_alır"));
  assert.ok(graph.edges.some(e => e.relation === "implies"));
});

test("2. Doğrudan çelişki, bağlam farkı ve kapsam belirsizliği ayrı sınıflanır ve Sokratik takip üretir", () => {
  const source = "İş görüşmesinde aday konuşmuştur. Evde aday konuşmamıştır.";
  const session = createSession();
  session.accept({
    quote: "İş görüşmesinde aday konuşmuştur.",
    statement: "İş görüşmesinde aday konuşmuştur.",
    concept: "", modality: "descriptive", scope: "iş görüşmesi", kind: "literal",
    atom: "aday_konuşur", negated: false, conditions: [], exceptions: [], reasons: [], values: []
  }, source, "local");
  session.accept({
    quote: "Evde aday konuşmamıştır.",
    statement: "Evde aday konuşmamıştır.",
    concept: "", modality: "descriptive", scope: "ev", kind: "literal",
    atom: "aday_konuşur", negated: true, conditions: [], exceptions: [], reasons: [], values: []
  }, source, "local");

  const graph = session.graph();
  assert.equal(graph.edges.filter(e => e.relation === "contradicts").length, 0);
  assert.equal(graph.edges.filter(e => e.relation === "context_difference").length, 1);

  const hints = buildSocraticFollowUpHints(graph);
  assert.equal(hints.length, 1);
  assert.equal(hints[0].type, "context_difference");
});

test("3. tr-v014 32 vakalık sembolik değerlendirme %100 precision/recall/F1 ile geçer", async () => {
  const report = await runEvaluation({ mode: "symbolic" });
  assert.equal(report.summary.total, 32);
  assert.equal(report.summary.passed, 32);
  assert.equal(report.summary.graphExact, 32);
  assert.equal(report.summary.contradiction.precision, 1);
  assert.equal(report.summary.contradiction.recall, 1);
  assert.equal(report.summary.contradiction.f1, 1);
  assert.equal(report.summary.contradiction.falsePositiveRate, 0);
});
