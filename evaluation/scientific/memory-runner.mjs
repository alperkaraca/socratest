/**
 * Socratest Sprint 06 — Philosophical Memory Benchmark Runner (§30)
 * Evaluates 100 cases across 7 categories from datasets/tr-philosophical-memory-v1.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluateMemoryEligibility,
  classifyTemporalRelation,
  retrieveRelevantMemories,
  analyzeCrossDialogueRelation,
  buildPersonalPhilosophicalGraph,
  createSemanticMemoryRecord,
  createDefaultMemoryPreferences,
  updateMemoryPreferences,
  canPersistSemantic,
  canSendMemoryToLlm,
  canSyncToCloud,
  PhilosophicalMemoryRepository,
  createInMemoryStorage
} from "../../src/memory/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function buildRetrievalFixture() {
  return [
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
}

export function runMemoryEvaluation() {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, "datasets/tr-philosophical-memory-v1.json"), "utf8"));
  const results = [];
  const byCategory = {};
  const fixture = buildRetrievalFixture();
  const activePrefs = createDefaultMemoryPreferences({ mode: "local_only", savePhilosophicalPositions: true, usePriorMemoryInDialogues: true });

  for (const c of ds.cases) {
    let passed = false;
    let detail = {};

    if (c.category === "memory_eligibility" || c.category === "attribution_safety") {
      const res = evaluateMemoryEligibility(c.candidate, { preferences: activePrefs, dialogueId: "dlg_eval" });
      passed = res.eligible === c.expectEligible && (!c.expectStatus || res.recommendedStatus === c.expectStatus);
      detail = { eligible: res.eligible, status: res.recommendedStatus, reasons: res.reasons };
    } else if (c.category === "temporal_belief_revision") {
      const res = classifyTemporalRelation(c.prior, c.next);
      passed = res.transitionKind === c.expectTransition && res.supersedesPrior === c.expectSupersedes;
      detail = res;
    } else if (c.category === "contextual_retrieval") {
      const res = retrieveRelevantMemories({
        memories: fixture,
        accountScope: "acc_1",
        preferences: activePrefs,
        ...c.query
      });
      const ids = res.retrieved.map(r => r.memoryId);
      const excludedOk = (c.excludeIds || []).every(eid => !ids.includes(eid));
      if (c.expectAbstain) {
        passed = res.abstained === true && ids.length === 0 && excludedOk;
      } else {
        passed = !res.abstained && ids[0] === c.expectTopId && excludedOk;
      }
      detail = { topId: ids[0] || null, abstained: res.abstained, excludedOk };
    } else if (c.category === "cross_dialogue_reasoning") {
      const res = analyzeCrossDialogueRelation(c.prior, c.current, c.currentContext || "genel");
      passed = res.relationKind === c.expectRelation && res.isFormalContradiction === c.expectFormalContradiction;
      detail = { relationKind: res.relationKind, strategy: res.recommendedStrategy };
    } else if (c.category === "consent_and_deletion") {
      const repo = new PhilosophicalMemoryRepository({ storage: createInMemoryStorage(), accountScope: "acc_test" });
      if (c.action === "mode_off_blocks_save") {
        const saved = repo.recordCompletedDialogue({ dialogueId: "d1", topic: "Dürüstlük", candidates: [{ originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s1"] }] });
        passed = saved.saved === false;
      } else if (c.action === "local_only_allows_local_blocks_cloud") {
        const { preferences } = updateMemoryPreferences(null, { mode: "local_only" });
        passed = canPersistSemantic(preferences) && !canSyncToCloud(preferences, { authenticated: true, accountId: "a1" });
      } else if (c.action === "cloud_sync_does_not_auto_enable_llm_transfer") {
        const { preferences } = updateMemoryPreferences(null, { mode: "account_cloud", syncAcrossDevices: true });
        passed = !canSendMemoryToLlm(preferences, "hybrid");
      } else if (c.action === "full_local_privacy_blocks_llm_memory_transfer") {
        const { preferences } = updateMemoryPreferences(null, { mode: "local_only", sendPriorContextToLlm: true });
        passed = !canSendMemoryToLlm(preferences, "full_local");
      } else if (c.action === "revoke_consent_blocks_retrieval") {
        repo.setPreferences({ mode: "local_only" });
        repo.recordCompletedDialogue({ dialogueId: "d1", topic: "Dürüstlük", candidates: [{ originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s1"], explicitConfirmation: true }] });
        repo.revokeConsent();
        const ret = repo.retrieve({ currentTopic: "Dürüstlük", currentText: "Dürüstlük" });
        passed = ret.retrieved.length === 0;
      } else if (c.action === "delete_position_removes_from_retrieval") {
        repo.setPreferences({ mode: "local_only" });
        const rec = repo.recordCompletedDialogue({ dialogueId: "d1", topic: "Dürüstlük", candidates: [{ originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s1"], explicitConfirmation: true }] });
        repo.deletePosition(rec.acceptedMemories[0].memoryId);
        const ret = repo.retrieve({ currentTopic: "Dürüstlük", currentText: "Dürüstlük" });
        passed = ret.retrieved.length === 0;
      } else if (c.action === "delete_dialogue_cascades_to_positions") {
        repo.setPreferences({ mode: "local_only" });
        repo.recordCompletedDialogue({ dialogueId: "d1", topic: "Dürüstlük", candidates: [{ originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s1"], explicitConfirmation: true }] });
        repo.deleteDialogue("d1");
        passed = repo.getState().memories.length === 0;
      } else if (c.action === "delete_all_clears_dialogues_and_positions") {
        repo.setPreferences({ mode: "local_only" });
        repo.recordCompletedDialogue({ dialogueId: "d1", topic: "Dürüstlük", candidates: [{ originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s1"], explicitConfirmation: true }] });
        repo.deleteAllMemory();
        passed = repo.getState().memories.length === 0 && repo.getState().dialogues.length === 0;
      } else if (c.action === "disable_memory_preserves_existing_records") {
        repo.setPreferences({ mode: "local_only" });
        repo.recordCompletedDialogue({ dialogueId: "d1", topic: "Dürüstlük", candidates: [{ originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s1"], explicitConfirmation: true }] });
        repo.setPreferences({ mode: "off" });
        passed = repo.getState().memories.length === 1;
      } else if (c.action === "export_excludes_deleted_records") {
        repo.setPreferences({ mode: "local_only" });
        const rec = repo.recordCompletedDialogue({ dialogueId: "d1", topic: "Dürüstlük", candidates: [{ originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s1"], explicitConfirmation: true }] });
        repo.deletePosition(rec.acceptedMemories[0].memoryId);
        const exp = repo.exportData();
        passed = exp.memories.length === 0;
      }
    } else if (c.category === "graph_relationship_integrity") {
      const g = buildPersonalPhilosophicalGraph({
        dialogues: [
          { dialogueId: "d1", topic: "Dürüstlük", unresolvedQuestions: ["İstisna sınırı nedir?"], status: "active" },
          { dialogueId: "d2", topic: "Sorumluluk", parentDialogueId: "d1", status: "active" }
        ],
        memories: [
          createSemanticMemoryRecord({ memoryId: "m1", originatingDialogueId: "d1", supportingStatementIds: ["s1"], originalUserWording: "Dürüstlük önemlidir.", concept: "dürüstlük", context: "genel", status: "superseded" }),
          createSemanticMemoryRecord({ memoryId: "m2", originatingDialogueId: "d2", supportingStatementIds: ["s2"], originalUserWording: "Fikrimi değiştirdim.", concept: "dürüstlük", context: "genel", status: "confirmed" }),
          createSemanticMemoryRecord({ memoryId: "m3", originatingDialogueId: "d2", supportingStatementIds: ["s3"], originalUserWording: "Silinmiş kayıt", concept: "adalet", status: "deleted" })
        ],
        revisions: [
          { priorMemoryId: "m1", nextMemoryId: "m2", transitionKind: "explicit_belief_revision", supersedesPrior: true },
          { priorMemoryId: "m2", nextMemoryId: "m1", transitionKind: "retraction", supersedesPrior: true }
        ]
      });
      if (c.check === "graph_proximity_never_entails") passed = g.graphProximityEstablishesEntailment === false;
      else if (c.check === "shared_concept_never_implies_agreement") passed = g.sharedConceptImpliesAgreement === false;
      else if (c.check === "observed_vs_inferred_separated") passed = g.edges.some(e => e.observationKind === "observed") && g.edges.some(e => e.observationKind === "inferred");
      else if (c.check === "parent_child_dialogue_edge") passed = g.edges.some(e => e.relationType === "originates_from");
      else if (c.check === "concept_mention_edge") passed = g.edges.some(e => e.relationType === "mentions_concept");
      else if (c.check === "context_edge") passed = g.edges.some(e => e.relationType === "shares_context");
      else if (c.check === "supersedes_edge_on_revision") passed = g.edges.some(e => e.relationType === "supersedes");
      else if (c.check === "retracts_edge_on_retraction") passed = g.edges.some(e => e.relationType === "retracts");
      else if (c.check === "deleted_memory_excluded_from_graph") passed = !g.nodes.some(n => n.id === "mem:m3");
      else if (c.check === "unresolved_question_edge") passed = g.edges.some(e => e.relationType === "remains_unresolved");
    }

    byCategory[c.category] = byCategory[c.category] || { passed: 0, total: 0 };
    byCategory[c.category].total += 1;
    if (passed) byCategory[c.category].passed += 1;
    results.push({ id: c.id, category: c.category, passed, detail });
  }

  const totalPassed = results.filter(r => r.passed).length;
  return {
    reportType: "socratest_philosophical_memory_evaluation_v1",
    version: "6.0.0",
    provenanceClass: ds.provenanceClass,
    generatedAt: new Date().toISOString(),
    summary: {
      totalPassed,
      total: results.length,
      byCategory
    },
    failedIds: results.filter(r => !r.passed).map(r => r.id),
    results
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : "evaluation/memory-report.json";
  const report = runMemoryEvaluation();
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`Philosophical Memory Eval [tr-philosophical-memory-v1, N=${report.summary.total}] | Total=${report.summary.totalPassed}/${report.summary.total} | Failed=${report.failedIds.length}`);
}
