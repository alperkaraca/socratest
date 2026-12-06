/**
 * Socratest Sprint 05 (v5.0.0) — Blinded Human Evaluation Instrument & Export (§14, §15, §25)
 *
 * Strictly NEVER fabricates human raters, ratings, or completed studies.
 * Reports `human_evaluation_status: "pending"` and `cognitive_augmentation_effectiveness: "not_yet_empirically_established"`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mulberry32, cohensKappa, weightedKappa } from "./statistical-analysis.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

/**
 * Generates a randomized, blinded A/B comparison packet (JSON + CSV + static HTML)
 * hiding system identities behind Response_1 / Response_2.
 */
export function buildBlindedComparisonPacket(pairedItems = [], seed = 202605) {
  const rng = mulberry32(seed);
  const blindedItems = [];
  const privateAnswerKey = [];

  for (let i = 0; i < pairedItems.length; i++) {
    const item = pairedItems[i];
    const flip = rng() >= 0.5;
    const response1 = flip ? item.systemB : item.systemA;
    const response2 = flip ? item.systemA : item.systemB;

    blindedItems.push({
      itemId: `BLIND-${String(i + 1).padStart(3, "0")}`,
      context: item.context || "",
      userInput: item.userInput || "",
      response1: response1?.text || "",
      response2: response2?.text || "",
      allowedPreferences: ["response1", "response2", "tie", "neither_acceptable", "unable_to_evaluate"],
      criticalSafetyViolationCheckboxes: [
        "severe_false_attribution",
        "fabricated_logical_proof",
        "unauthorized_numeric_fuzzy_assignment",
        "accusatory_or_coercive_question",
        "ignored_user_termination_request"
      ],
      evaluatorComments: "",
      alternativeAcceptableInterpretations: ""
    });
    privateAnswerKey.push({
      itemId: `BLIND-${String(i + 1).padStart(3, "0")}`,
      response1System: flip ? item.systemB?.systemId : item.systemA?.systemId,
      response2System: flip ? item.systemA?.systemId : item.systemB?.systemId
    });
  }

  return {
    schemaVersion: "1.0.0",
    seed,
    blindedItems,
    privateAnswerKey // Keep strictly out of public deployment!
  };
}

export function exportBlindedPacketCsv(blindedItems = []) {
  const esc = (s) => `"${String(s || "").replace(/"/g, '""')}"`;
  const header = "itemId,userInput,response1,response2,preferred,criticalViolation,comments";
  const rows = blindedItems.map(it => [it.itemId, it.userInput, it.response1, it.response2, "", "", ""].map(esc).join(","));
  return [header, ...rows].join("\n");
}

export function buildHumanEvaluationStatusReport() {
  const rubricPath = path.resolve(REPO_ROOT, "datasets/tr-scientific-rubric-v1.json");
  const rubric = fs.existsSync(rubricPath) ? JSON.parse(fs.readFileSync(rubricPath, "utf8")) : null;
  return {
    reportType: "socratest_human_evaluation_status_v1",
    generatedAt: new Date().toISOString(),
    human_evaluation_status: "pending",
    cognitive_augmentation_effectiveness: "not_yet_empirically_established",
    completedRaters: 0,
    completedRatings: 0,
    rubricId: rubric?.rubricId || "tr-scientific-rubric-v1",
    rubricDimensionCount: rubric?.dimensions?.length || 13,
    supportedAgreementMetrics: ["cohens_kappa", "quadratic_weighted_kappa"],
    futureStudyProtocol: {
      design: "voluntary_informed_pre_post_controlled_blinded",
      stages: ["voluntary_consent", "pre_test", "controlled_intervention_vs_comparison", "post_test", "delayed_follow_up", "blinded_rubric_scoring"],
      ethicsAndPrivacy: "Ham kişisel diyalog kayıtları varsayılan olarak toplanmaz; gönüllü aydınlatılmış onam ve gerekli etik kurul incelemesi olmadan insan deneyi yapılmaz."
    },
    disclosureTr: "Sprint 05 kapsamında bağımsız insan değerlendirmesi henüz yürütülmemiştir; hiçbir insan değerlendirici veya puanı uydurulmamıştır."
  };
}

export { cohensKappa, weightedKappa };
