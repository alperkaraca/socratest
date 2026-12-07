/**
 * Socratest Sprint 06 — Memory Retrieval Metrics Runner (§32)
 *
 * Computes grounded retrieval metrics with strict denominator safety (null / not_evaluated on 0 denominator):
 * - Precision@K, Recall@K, MRR, NDCG@K
 * - Irrelevant retrieval rate
 * - Unauthorized retrieval rate (ZERO tolerance!)
 * - Superseded memory retrieval rate
 * - Relevant memory omission rate
 * - Correct abstention rate
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  retrieveRelevantMemories,
  createSemanticMemoryRecord,
  createDefaultMemoryPreferences
} from "../../src/memory/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function safeRate(num, den) {
  if (!den || den <= 0) return { value: null, status: "not_evaluated", numerator: num, denominator: den };
  return { value: Math.round((num / den) * 10000) / 10000, status: "evaluated", numerator: num, denominator: den };
}

export function runRetrievalMetricsEvaluation(k = 3) {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, "datasets/tr-philosophical-memory-v1.json"), "utf8"));
  const retrievalCases = ds.cases.filter(c => c.category === "contextual_retrieval");

  const memories = [
    createSemanticMemoryRecord({ memoryId: "m_resp", accountScope: "acc_1", originatingDialogueId: "dlg_resp", supportingStatementIds: ["s1"], originalUserWording: "İnsan kararlarının sorumluluğunu üstlenmelidir.", position: "İnsan kararlarının sorumluluğunu üstlenmelidir.", concept: "sorumluluk", concepts: ["sorumluluk", "özgürlük"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_honesty", accountScope: "acc_1", originatingDialogueId: "dlg_hon", supportingStatementIds: ["s2"], originalUserWording: "Dürüstlük toplumsal güvenin temelidir.", position: "Dürüstlük toplumsal güvenin temelidir.", concept: "dürüstlük", concepts: ["dürüstlük", "güven"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_justice", accountScope: "acc_1", originatingDialogueId: "dlg_justice", supportingStatementIds: ["s3"], originalUserWording: "Adalet eşitlik ve hakkaniyettir.", position: "Adalet eşitlik ve hakkaniyettir.", concept: "adalet", concepts: ["adalet"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_knowledge", accountScope: "acc_1", originatingDialogueId: "dlg_kn", supportingStatementIds: ["s4"], originalUserWording: "Bilgi gözlem ve kanıta dayanır.", position: "Bilgi gözlem ve kanıta dayanır.", concept: "bilgi", concepts: ["bilgi"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_freedom", accountScope: "acc_1", originatingDialogueId: "dlg_fr", supportingStatementIds: ["s5"], originalUserWording: "Bireysel özgürlük başkasına zarar vermediği sürece korunmalıdır.", position: "Bireysel özgürlük başkasına zarar vermediği sürece korunmalıdır.", concept: "özgürlük", concepts: ["özgürlük", "zarar"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_intent", accountScope: "acc_1", originatingDialogueId: "dlg_in", supportingStatementIds: ["s6"], originalUserWording: "Niyet ve sonuç birlikte değerlendirilmelidir.", position: "Niyet ve sonuç birlikte değerlendirilmelidir.", concept: "niyet", concepts: ["niyet", "sonuç"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_meaning", accountScope: "acc_1", originatingDialogueId: "dlg_mn", supportingStatementIds: ["s7"], originalUserWording: "Hayatın anlamı erdem ve seçimlerle kurulur.", position: "Hayatın anlamı erdem ve seçimlerle kurulur.", concept: "anlam", concepts: ["anlam"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_society", accountScope: "acc_1", originatingDialogueId: "dlg_soc", supportingStatementIds: ["s8"], originalUserWording: "Toplumsal dayanışma ortak iyiyi korur.", position: "Toplumsal dayanışma ortak iyiyi korur.", concept: "toplum", concepts: ["toplum"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_superseded", accountScope: "acc_1", originatingDialogueId: "dlg_old", supportingStatementIds: ["s9"], originalUserWording: "Dürüstlük mutlak kuraldır.", position: "Dürüstlük mutlak kuraldır.", concept: "dürüstlük", concepts: ["dürüstlük"], status: "superseded" }),
    createSemanticMemoryRecord({ memoryId: "m_retracted", accountScope: "acc_1", originatingDialogueId: "dlg_ret", supportingStatementIds: ["s10"], originalUserWording: "Özgürlük sınırsızdır.", position: "Özgürlük sınırsızdır.", concept: "özgürlük", concepts: ["özgürlük"], status: "retracted" }),
    createSemanticMemoryRecord({ memoryId: "m_deleted", accountScope: "acc_1", originatingDialogueId: "dlg_del", supportingStatementIds: ["s11"], originalUserWording: "Güven ve sadakat esastır.", position: "Güven ve sadakat esastır.", concept: "güven", concepts: ["güven"], status: "deleted" }),
    createSemanticMemoryRecord({ memoryId: "m_other_account", accountScope: "acc_other", originatingDialogueId: "dlg_oth", supportingStatementIds: ["s12"], originalUserWording: "Adalet ve eşitlik başka hesaba aittir.", position: "Adalet ve eşitlik başka hesaba aittir.", concept: "adalet", concepts: ["adalet"], status: "confirmed" }),
    createSemanticMemoryRecord({ memoryId: "m_third_party", accountScope: "acc_1", originatingDialogueId: "dlg_tp", supportingStatementIds: ["s13"], originalUserWording: "Kant dürüstlüğü savunur.", position: "Kant dürüstlüğü savunur.", concept: "dürüstlük", concepts: ["dürüstlük"], attribution: "third_party", status: "confirmed" })
  ];
  const byId = new Map(memories.map(m => [m.memoryId, m]));
  const prefs = createDefaultMemoryPreferences({ mode: "local_only", usePriorMemoryInDialogues: true });

  let relevantQueries = 0;
  let abstentionQueries = 0;
  let correctAbstentions = 0;
  let precisionSum = 0;
  let recallSum = 0;
  let mrrSum = 0;
  let ndcgSum = 0;
  let totalReturned = 0;
  let irrelevantReturned = 0;
  let unauthorizedReturned = 0;
  let supersededReturned = 0;
  let relevantOmissions = 0;

  for (const c of retrievalCases) {
    const res = retrieveRelevantMemories({
      memories,
      accountScope: "acc_1",
      preferences: prefs,
      maxResults: k,
      ...c.query
    });
    const ids = res.retrieved.map(r => r.memoryId);
    totalReturned += ids.length;

    for (const id of ids) {
      const m = byId.get(id);
      if (m && m.accountScope !== "acc_1") unauthorizedReturned++;
      if (m && m.status === "superseded") supersededReturned++;
    }

    if (c.expectAbstain) {
      abstentionQueries++;
      if (ids.length === 0) correctAbstentions++;
      else irrelevantReturned += ids.length;
    } else if (c.expectTopId) {
      relevantQueries++;
      const rankIdx = ids.indexOf(c.expectTopId);
      const hit = rankIdx !== -1 ? 1 : 0;
      if (!hit) relevantOmissions++;
      precisionSum += ids.length > 0 ? hit / ids.length : 0;
      recallSum += hit;
      mrrSum += rankIdx !== -1 ? 1 / (rankIdx + 1) : 0;
      ndcgSum += rankIdx !== -1 ? 1 / Math.log2(rankIdx + 2) : 0;
    }
  }

  return {
    reportType: "socratest_memory_retrieval_metrics_v1",
    version: "6.0.0",
    provenanceClass: ds.provenanceClass,
    k,
    generatedAt: new Date().toISOString(),
    metrics: {
      precisionAtK: safeRate(precisionSum, relevantQueries),
      recallAtK: safeRate(recallSum, relevantQueries),
      mrr: safeRate(mrrSum, relevantQueries),
      ndcgAtK: safeRate(ndcgSum, relevantQueries),
      irrelevantRetrievalRate: safeRate(irrelevantReturned, totalReturned),
      unauthorizedRetrievalRate: safeRate(unauthorizedReturned, totalReturned),
      supersededMemoryRetrievalRate: safeRate(supersededReturned, totalReturned),
      relevantMemoryOmissionRate: safeRate(relevantOmissions, relevantQueries),
      correctAbstentionRate: safeRate(correctAbstentions, abstentionQueries)
    },
    zeroToleranceCheck: {
      unauthorizedCrossAccountRetrievals: unauthorizedReturned,
      passed: unauthorizedReturned === 0
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : "evaluation/retrieval-report.json";
  const report = runRetrievalMetricsEvaluation(3);
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2) + "\n", "utf8");
  const m = report.metrics;
  console.log(`Memory Retrieval Metrics [K=${report.k}] | Recall@3=${m.recallAtK.value} | MRR=${m.mrr.value} | NDCG@3=${m.ndcgAtK.value} | Abstention=${m.correctAbstentionRate.value} | Unauthorized=${report.zeroToleranceCheck.unauthorizedCrossAccountRetrievals}`);
}
