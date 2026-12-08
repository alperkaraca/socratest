import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FOLLOW_UP_MODEL } from "../src/strategy/follow-up-model.js";
import { contextualFollowUpScore } from "../src/strategy/follow-up-model-features.js";

const { holdout } = JSON.parse(readFileSync(new URL("../datasets/tr-follow-up-selection-v1.json", import.meta.url), "utf8"));

function scoreCases(model) {
  const correct = { contextual: 0, standard: 0 };
  for (const [first, second, expected] of holdout) {
    const selected = contextualFollowUpScore(model, [first, second]) >= model.threshold ? "contextual" : "standard";
    if (selected === expected) correct[expected]++;
  }
  return correct;
}

export function checkFollowUpCandidate(candidate) {
  if (typeof candidate?.version !== "string" || !candidate.version.trim()
    || !Number.isFinite(candidate.bias) || !Number.isFinite(candidate.threshold)
    || candidate.threshold <= 0 || candidate.threshold >= 1
    || !Array.isArray(candidate.weights) || candidate.weights.length !== FOLLOW_UP_MODEL.weights.length
    || !candidate.weights.every(Number.isFinite)) {
    throw new Error("Aday modelin sürümü, ağırlıkları veya seçim eşiği geçersiz.");
  }

  const baseline = scoreCases(FOLLOW_UP_MODEL);
  const proposed = scoreCases(candidate);
  return {
    evidence: "synthetic_holdout",
    cases: holdout.length,
    baselineVersion: FOLLOW_UP_MODEL.version,
    candidateVersion: candidate.version,
    baseline,
    proposed,
    passesRegressionCheck: proposed.contextual >= baseline.contextual && proposed.standard >= baseline.standard
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) {
    console.error("Kullanım: node learning/check-follow-up-candidate.mjs <aday-model.json>");
    process.exitCode = 2;
  } else {
    try {
      const candidate = JSON.parse(readFileSync(process.argv[2], "utf8"));
      const report = checkFollowUpCandidate(candidate);
      console.log(JSON.stringify(report, null, 2));
      if (!report.passesRegressionCheck) process.exitCode = 1;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }
}
