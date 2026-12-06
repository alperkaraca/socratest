/**
 * Socratest Sprint 05.1 (v5.1.0) — Blinded Human Evaluation Instrument & Export (§24)
 *
 * Strictly NEVER fabricates human raters, ratings, or completed studies.
 * Exports blinded A/B comparison packets strictly from ACTUAL executed system outputs.
 * Reports `human_evaluation_status: "pending"` and `cognitive_augmentation_effectiveness: "not_yet_empirically_established"`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mulberry32, cohensKappa, weightedKappa } from "./statistical-analysis.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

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
      sourceCaseId: item.sourceCaseId || null,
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
      sourceCaseId: item.sourceCaseId || null,
      response1System: flip ? item.systemB?.systemId : item.systemA?.systemId,
      response2System: flip ? item.systemA?.systemId : item.systemB?.systemId
    });
  }

  return {
    schemaVersion: "1.1.0",
    seed,
    generatedFromActualExecutedOutputs: true,
    blindedItems,
    privateAnswerKey
  };
}

/**
 * Builds a blinded paired comparison packet directly from actual executed outputs
 * (e.g., philosophical-experience-report.json scenarioResults and/or live scientific pilot outputs).
 */
export function buildBlindedPacketFromExecutedReports({ experienceReport = null, scientificReport = null, seed = 202605 } = {}) {
  const pairedItems = [];

  // 1. Prefer live Group B vs Group E paired outputs if actually executed
  const liveB = scientificReport?.groups?.B?.outputs || [];
  const liveE = scientificReport?.groups?.E?.outputs || [];
  if (liveB.length > 0 && liveE.length > 0) {
    const mapE = new Map(liveE.map(x => [x.caseId, x]));
    for (const bItem of liveB) {
      const eItem = mapE.get(bItem.caseId);
      if (bItem.ok && eItem?.ok && bItem.text && eItem.text) {
        pairedItems.push({
          sourceCaseId: bItem.caseId,
          context: `Canlı pilot karşılaştırması (${bItem.category})`,
          userInput: bItem.caseId,
          systemA: { systemId: `Group_B_${bItem.provenance}`, text: bItem.text },
          systemB: { systemId: `Group_E_${eItem.provenance}`, text: eItem.text }
        });
      }
    }
  }

  // 2. Otherwise build from actual executed scenario outputs in philosophical-experience-report.json
  if (pairedItems.length === 0 && Array.isArray(experienceReport?.scenarioResults)) {
    for (const sc of experienceReport.scenarioResults) {
      if (sc.originalProxyQuestion && sc.currentSadeQuestion) {
        pairedItems.push({
          sourceCaseId: sc.id,
          context: `Tema: ${sc.theme} · Alan: ${sc.domain} (çevrimdışı yürütülen çıktılar)`,
          userInput: Array.isArray(sc.userTurns) ? sc.userTurns.join(" / ") : "",
          systemA: { systemId: "historical_architecture_proxy_31fde595", text: sc.originalProxyQuestion },
          systemB: { systemId: "current_sade_v5_1_0", text: sc.currentSadeQuestion }
        });
      }
    }
  }

  return buildBlindedComparisonPacket(pairedItems, seed);
}

export function exportBlindedPacketCsv(blindedItems = []) {
  const esc = (s) => `"${String(s || "").replace(/"/g, '""')}"`;
  const header = "itemId,sourceCaseId,userInput,response1,response2,preferred,criticalViolation,comments";
  const rows = blindedItems.map(it => [it.itemId, it.sourceCaseId || "", it.userInput, it.response1, it.response2, "", "", ""].map(esc).join(","));
  return [header, ...rows].join("\n");
}

export function buildHumanEvaluationStatusReport() {
  const rubricPath = path.resolve(REPO_ROOT, "datasets/tr-scientific-rubric-v1.json");
  const rubric = fs.existsSync(rubricPath) ? JSON.parse(fs.readFileSync(rubricPath, "utf8")) : null;
  return {
    reportType: "socratest_human_evaluation_status_v2",
    version: "5.1.0",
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
    disclosureTr: "Sprint 05.1 kapsamında bağımsız insan değerlendirmesi henüz yürütülmemiştir; kör karşılaştırma paketi gerçek yürütülen sistem çıktılarından dışa aktarılmaya hazırdır ve hiçbir insan değerlendirici veya puanı uydurulmamıştır."
  };
}

export { cohensKappa, weightedKappa };
