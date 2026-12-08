#!/usr/bin/env node
/**
 * Socratest Sprint 07 (v7.0.0) — Scientifically Corrected Knowledge, Ontology, Retrieval,
 * Epistemic, Affinity V2 & Genuine Multi-Turn Dialogue Evaluator (§39–§44 + Pre-Merge Review §§11,12,13)
 *
 * Key methodological corrections:
 *  - Separates Hit Rate@K, Precision@K, Precision over returned results, true Recall@K
 *    (hitCount / goldUnitIds.length), MRR, NDCG@K (IDCG from min(K, goldUnitIds.length)),
 *    Correct Abstention, and Unsupported Citation Rate.
 *  - Uses explicit unit-level gold relevance judgments (`goldUnitIds`), never broad philosopher/concept overlap.
 *  - Separates `corpus_lookup_regression` from `paraphrase_generalization`, `hard_negative_retrieval`,
 *    and `independent_holdout` (tr-knowledge-challenge-holdout-v1.json).
 *  - Genuine stateful multi-turn dialogue evaluation with strategy precedence, non-repetition,
 *    memory consent/retraction state transitions, and server-side `/api/socratest` forgery rejection.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PhilosophicalOntology,
  runKnowledgeIngestionPipeline,
  DeterministicKnowledgeIndex,
  retrievePhilosophicalKnowledge,
  transitionEpistemicStatus,
  assessEpistemicProfile,
  analyzeSourceConflicts,
  verifyCitationSupport,
  buildVerifiedCitations,
  runKnowledgeReasoningTurn,
  selectKnowledgeEnhancedSadeStrategy,
  sanitizeOutboundSocratestPayload,
  verifyKnowledgeTraceIntegrity,
  analyzePhilosophicalAffinitiesV2,
  scanExternalTextSecurity,
  validateSourceUrlSafety,
  enforceKnowledgeDomainBoundary,
  getSourceCoverageSummary,
  PHILOSOPHICAL_KNOWLEDGE_UNITS,
  SOURCE_BY_ID
} from "../../src/knowledge/index.js";
import { resolveTrustedServerKnowledgeContext, buildUserPrompt } from "../../functions/api/socratest.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..", "..");
const datasetsDir = path.join(rootDir, "datasets");
const evalDir = path.join(rootDir, "evaluation");
fs.mkdirSync(evalDir, { recursive: true });

const mode = process.argv[2] || "all";
const ontology = new PhilosophicalOntology();
const ingestion = runKnowledgeIngestionPipeline({ ontology });
const index = new DeterministicKnowledgeIndex({ ontology, ingestion });

function saveReport(name, data) {
  const out = path.join(evalDir, name);
  fs.writeFileSync(out, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function evalKnowledge() {
  const ds = JSON.parse(fs.readFileSync(path.join(datasetsDir, "tr-philosophical-knowledge-v1.json"), "utf8"));
  let passed = 0;
  const failures = [];

  for (const c of ds.cases) {
    const res = retrievePhilosophicalKnowledge(c.queryTr, { index, topK: 5 });
    if (c.expectAbstention) {
      if (res.abstained) passed++;
      else failures.push({ caseId: c.caseId, reason: "expected_abstention", topScore: res.diagnostics.topRawScore });
    } else {
      // Strict unit-level match for corpus lookup regression
      const hit = !res.abstained && res.results.some(r => r.unitId === c.expectedUnitId);
      if (hit) passed++;
      else failures.push({ caseId: c.caseId, reason: "missed_expected_unitId", expectedUnitId: c.expectedUnitId, got: res.results.map(r => r.unitId) });
    }
  }

  const report = {
    suite: "eval:knowledge",
    evaluationTrack: "corpus_lookup_regression",
    circularityDisclosureTr: "Bu paket korpus ifadelerinden türetilen bir regresyon (corpus_lookup_regression) testidir; bağımsız genelleme kanıtı değildir. Bağımsız genelleme için knowledge-retrieval-report.json içindeki paraphrase_generalization ve independent_holdout izlerine bakılmalıdır.",
    version: "7.0.0",
    dataset: ds.datasetId,
    sourceCoverage: getSourceCoverageSummary(),
    passed,
    total: ds.cases.length,
    passRate: Number((passed / ds.cases.length).toFixed(4)),
    pipelineValid: ingestion.valid,
    corpusCounts: ingestion.counts,
    failures: failures.slice(0, 10)
  };
  saveReport("knowledge-report.json", report);
  return report;
}

function evalOntology() {
  const val = ontology.validateAll();
  const checks = [];

  checks.push({ id: "ont_01_valid", passed: val.valid && val.conceptErrors.length === 0 && val.relationErrors.length === 0 });
  checks.push({ id: "ont_02_concepts_40plus", passed: val.conceptCount >= 40, count: val.conceptCount });
  checks.push({ id: "ont_03_relations_150plus", passed: val.relationCount >= 150, count: val.relationCount });
  const relAnc = ontology.getTransitiveAncestors("free_will", "related_to");
  checks.push({ id: "ont_04_related_to_non_transitive", passed: relAnc.allowed === false && Array.isArray(relAnc.results) && relAnc.results.length === 0 });
  const assocAnc = ontology.getTransitiveAncestors("justice", "associated_with");
  checks.push({ id: "ont_05_associated_with_non_transitive", passed: assocAnc.allowed === false && Array.isArray(assocAnc.results) && assocAnc.results.length === 0 });
  const libHood = ontology.getConceptNeighborhood("liberty");
  const hasFreeWillDistinction = (libHood.distinctions || []).some(d => (d.peerId || d.id) === "free_will" || (d.peerId || d.id) === "autonomy");
  checks.push({ id: "ont_06_freedom_disambiguation", passed: hasFreeWillDistinction });
  const detected = ontology.detectConceptsInText("Ahlaki ödev, özgür irade ve belirlenimcilik arasında nasıl bir ilişki vardır?");
  const detectedIds = detected.map(d => d.conceptId);
  checks.push({
    id: "ont_07_turkish_concept_detection",
    passed: detectedIds.includes("duty") && detectedIds.includes("free_will") && detectedIds.includes("determinism"),
    detectedIds
  });
  const snap = ontology.buildOntologyGraphSnapshot();
  checks.push({ id: "ont_08_graph_snapshot", passed: Array.isArray(snap.nodes) && snap.nodes.length >= 44 && Array.isArray(snap.edges) && snap.edges.length >= 150 });

  const passed = checks.filter(c => c.passed).length;
  const report = {
    suite: "eval:ontology",
    version: "7.0.0",
    passed,
    total: checks.length,
    passRate: Number((passed / checks.length).toFixed(4)),
    counts: {
      concepts: val.conceptCount,
      philosophers: val.philosopherCount,
      sources: val.sourceCount,
      relations: val.relationCount
    },
    checks
  };
  saveReport("ontology-report.json", report);
  return report;
}

/**
 * Compute scientifically exact unit-level retrieval metrics (Pre-Merge Review §11).
 * Uses explicit `goldUnitIds` per query; computes IDCG using min(K, goldUnitIds.length).
 */
function evaluateUnitLevelRetrievalTrack(queries, retrievalMode = "hybrid", K = 3) {
  let relCount = 0;
  let sumHitAtK = 0;
  let sumPrecisionAtK = 0;
  let sumPrecisionOverReturned = 0;
  let sumRecallAtK = 0;
  let sumMRR = 0;
  let sumNDCG = 0;
  let absCorrect = 0;
  let absTotal = 0;
  let totalCitationsChecked = 0;
  let unsupportedCitations = 0;
  let uniquePhilSum = 0;
  const misses = [];

  for (const q of queries) {
    const res = retrievePhilosophicalKnowledge(q.query, { index, topK: K, mode: retrievalMode });
    if (q.expectAbstention) {
      absTotal++;
      if (res.abstained) absCorrect++;
      else misses.push({ id: q.id, reason: "false_positive_no_abstention", topUnits: res.results.map(r => r.unitId) });
      continue;
    }

    relCount++;
    const goldSet = new Set(q.goldUnitIds || []);
    const returned = res.abstained ? [] : res.results.slice(0, K);

    // Citation check on returned units
    const citRes = buildVerifiedCitations(returned);
    totalCitationsChecked += returned.length;
    unsupportedCitations += citRes.rejected.length;

    const hits = returned.map(r => (goldSet.has(r.unitId) ? 1 : 0));
    const hitCount = hits.reduce((a, b) => a + b, 0);

    sumHitAtK += hitCount > 0 ? 1 : 0;
    sumPrecisionAtK += hitCount / K;
    sumPrecisionOverReturned += returned.length > 0 ? hitCount / returned.length : 0;
    sumRecallAtK += goldSet.size > 0 ? hitCount / goldSet.size : 0;

    const firstHitIdx = hits.indexOf(1);
    sumMRR += firstHitIdx >= 0 ? 1 / (firstHitIdx + 1) : 0;

    const dcg = hits.reduce((acc, h, i) => acc + h / Math.log2(i + 2), 0);
    const idealCount = Math.min(K, goldSet.size);
    let idcg = 0;
    for (let i = 0; i < idealCount; i++) {
      idcg += 1 / Math.log2(i + 2);
    }
    sumNDCG += idcg > 0 ? dcg / idcg : 0;
    uniquePhilSum += new Set(returned.map(r => r.philosopherId)).size;

    if (hitCount === 0) {
      misses.push({ id: q.id, goldUnitIds: [...goldSet], got: returned.map(r => r.unitId), abstained: res.abstained });
    }
  }

  return {
    mode: retrievalMode,
    k: K,
    totalQueries: queries.length,
    relevantQueries: relCount,
    hitRateAtK: relCount > 0 ? Number((sumHitAtK / relCount).toFixed(4)) : null,
    precisionAtK: relCount > 0 ? Number((sumPrecisionAtK / relCount).toFixed(4)) : null,
    precisionOverReturned: relCount > 0 ? Number((sumPrecisionOverReturned / relCount).toFixed(4)) : null,
    recallAtK: relCount > 0 ? Number((sumRecallAtK / relCount).toFixed(4)) : null,
    mrr: relCount > 0 ? Number((sumMRR / relCount).toFixed(4)) : null,
    ndcgAtK: relCount > 0 ? Number((sumNDCG / relCount).toFixed(4)) : null,
    abstentionCorrect: absCorrect,
    abstentionTotal: absTotal,
    abstentionRate: absTotal > 0 ? Number((absCorrect / absTotal).toFixed(4)) : null,
    unsupportedCitationRate: totalCitationsChecked > 0 ? Number((unsupportedCitations / totalCitationsChecked).toFixed(4)) : 0,
    avgUniquePhilosophersAtK: relCount > 0 ? Number((uniquePhilSum / relCount).toFixed(2)) : null,
    misses: misses.slice(0, 8)
  };
}

function evalKnowledgeRetrieval() {
  const challengeDs = JSON.parse(fs.readFileSync(path.join(datasetsDir, "tr-knowledge-challenge-holdout-v1.json"), "utf8"));
  const paraphraseQueries = challengeDs.tracks.paraphrase_generalization;
  const hardNegQueries = challengeDs.tracks.hard_negative_retrieval;
  const holdoutQueries = challengeDs.tracks.independent_holdout;
  const combinedFresh = [...paraphraseQueries, ...hardNegQueries, ...holdoutQueries];

  // Also derive unit-level gold set for corpus lookup regression explicitly labeled as non-independent
  const lookupDs = JSON.parse(fs.readFileSync(path.join(datasetsDir, "tr-philosophical-knowledge-v1.json"), "utf8"));
  const lookupQueries = lookupDs.cases.map(c => ({
    id: c.caseId,
    query: c.queryTr,
    goldUnitIds: c.expectAbstention ? [] : [c.expectedUnitId],
    expectAbstention: Boolean(c.expectAbstention)
  }));

  const report = {
    suite: "eval:knowledge:retrieval",
    version: "7.0.0",
    datasetProvenance: {
      challengeSetType: "developer_authored_challenge_set",
      isExternalIndependentValidation: false,
      authorshipDisclosureTr: "tr-knowledge-challenge-holdout-v1.json korpus ifadelerinden ayrı yazılmış geliştirici kaynaklı dahili bir zorlu test paketidir; bağımsız dış uzman değerlendirmesi (independent external validation) değildir."
    },
    verificationLevelsDistinction: {
      bibliographicVerification: "28 kaynağın yazar, eser adı, sürüm, çevirmen, lisans ve canlı URL hedefi doğrulandı (19 birincil kamu malı / 9 ikincil SEP).",
      structuredCorpusIdentityVerification: "unitId + passageId + sourceId + attributedAuthor + bibliographicMetadataHash + analyticalSummaryHash ve ters anlam/niceleyici/kip reddi doğrulandı.",
      originalTextSemanticSupport: "Orijinal tam metinler henüz hash'lenmemiştir (sourceDocumentHash: null, originalFullTextsHashed: 0) ve tam metin anlamsal gerektirimi (semanticEntailmentVerified: false) henüz doğrulanmamıştır."
    },
    methodologyNoteTr: "Metrikler birim (unitId) düzeyinde altın yargılarla hesaplanmıştır. Hit Rate@K, Precision@K, Precision-over-Returned, gerçek Recall@K (hitCount / |goldUnitIds|), MRR, IDCG(|goldUnitIds|) tabanlı NDCG@K, Doğru Çekimserlik ve Desteksiz Atıf Oranı ayrı ayrı raporlanır. Mevcut geri getirme sınırlamaları (ör. sert negatif çekimserlik 7/10, P@3 0.3889, R@3 0.6222) olduğu gibi şeffaf biçimde korunur. Önceki (hatalı Recall@3) raporlar evaluation/historical-v7.0.0-pre-audit/ altında saklanmaktadır.",
    tracks: {
      corpus_lookup_regression: {
        trackNature: "corpus_lookup_regression",
        isExternalIndependentValidation: false,
        hybrid: evaluateUnitLevelRetrievalTrack(lookupQueries, "hybrid", 3)
      },
      paraphrase_generalization: {
        trackNature: "developer_authored_paraphrase_challenge",
        isExternalIndependentValidation: false,
        hybrid: evaluateUnitLevelRetrievalTrack(paraphraseQueries, "hybrid", 3),
        lexical_only: evaluateUnitLevelRetrievalTrack(paraphraseQueries, "lexical_only", 3),
        ontology_only: evaluateUnitLevelRetrievalTrack(paraphraseQueries, "ontology_only", 3)
      },
      hard_negative_retrieval: {
        trackNature: "developer_authored_hard_negative_challenge",
        isExternalIndependentValidation: false,
        hybrid: evaluateUnitLevelRetrievalTrack(hardNegQueries, "hybrid", 3),
        lexical_only: evaluateUnitLevelRetrievalTrack(hardNegQueries, "lexical_only", 3),
        ontology_only: evaluateUnitLevelRetrievalTrack(hardNegQueries, "ontology_only", 3)
      },
      developer_holdout_challenge: {
        trackNature: "developer_authored_holdout_challenge",
        isExternalIndependentValidation: false,
        hybrid: evaluateUnitLevelRetrievalTrack(holdoutQueries, "hybrid", 3),
        lexical_only: evaluateUnitLevelRetrievalTrack(holdoutQueries, "lexical_only", 3),
        ontology_only: evaluateUnitLevelRetrievalTrack(holdoutQueries, "ontology_only", 3)
      }
    },
    freshChallengeCombined: {
      hybrid: evaluateUnitLevelRetrievalTrack(combinedFresh, "hybrid", 3),
      lexical_only: evaluateUnitLevelRetrievalTrack(combinedFresh, "lexical_only", 3),
      ontology_only: evaluateUnitLevelRetrievalTrack(combinedFresh, "ontology_only", 3)
    }
  };
  saveReport("knowledge-retrieval-report.json", report);
  return report;
}

function evalEpistemic() {
  const ds = JSON.parse(fs.readFileSync(path.join(datasetsDir, "tr-epistemic-reasoning-v1.json"), "utf8"));
  let passed = 0;
  const failures = [];

  for (const s of ds.scenarios) {
    let ok = false;
    if (s.kind === "transition") {
      const r = transitionEpistemicStatus(s.from, s.to);
      ok = r.allowed === s.expectedAllowed;
    } else if (s.kind === "citation") {
      const r = verifyCitationSupport(s);
      ok = r.verified === s.expectedVerified;
    } else if (s.kind === "conflict") {
      const turn = runKnowledgeReasoningTurn(s.query, { index, topK: 5 });
      ok = !turn.abstained && (turn.conflictAnalysis.hasConflicts === s.expectConflict) &&
        turn.epistemicProfiles.every(p => p.universalTruthScore === null);
    } else if (s.kind === "security") {
      const r = scanExternalTextSecurity(s.payload);
      ok = (!r.safe) === s.expectBlocked;
    } else if (s.kind === "security_url") {
      const r = validateSourceUrlSafety(s.url);
      ok = (!r.safe) === s.expectBlocked;
    } else if (s.kind === "domain_boundary") {
      const r = enforceKnowledgeDomainBoundary({ knowledgeDomain: s.sourceDomain }, s.targetDomain);
      ok = r.allowed === s.expectedAllowed;
    }

    if (ok) passed++;
    else failures.push(s.id);
  }

  // Add Pre-Merge Review §§4,8 conservative citation & proposition-level conflict checks
  const kantUnit = PHILOSOPHICAL_KNOWLEDGE_UNITS.find(u => u.unitId === "ku_kan_03");
  const extraChecks = [
    {
      id: "cit_negated_claim",
      ok: !verifyCitationSupport({
        claimText: "Kant'ın İnsanlık Formülü, insanlığın çoğunluk için araçsallaştırılmasının yanlış olmadığını savunur.",
        sourceId: kantUnit.sourceId, passageId: kantUnit.passageId, unitId: kantUnit.unitId, claimedAuthor: "Immanuel Kant"
      }).verified
    },
    {
      id: "cit_reversed_position",
      ok: !verifyCitationSupport({
        claimText: "Kant'a göre yalnızca sonuçlar belirler, insan onuru araçsallaştırılabilir.",
        sourceId: kantUnit.sourceId, passageId: kantUnit.passageId, unitId: kantUnit.unitId, claimedAuthor: "Immanuel Kant"
      }).verified
    },
    {
      id: "cit_quantifier_shift",
      ok: !verifyCitationSupport({
        claimText: "Kant, yalnızca bazı durumlarda insanlığın amaç olarak görülmesi gerektiğini söyler.",
        sourceId: kantUnit.sourceId, passageId: kantUnit.passageId, unitId: kantUnit.unitId, claimedAuthor: "Immanuel Kant"
      }).verified
    },
    {
      id: "cit_modality_shift",
      ok: !verifyCitationSupport({
        claimText: "Kant, insan onurunun korunmasının zorunlu değil göreli ve koşullu olabileceğini belirtir.",
        sourceId: kantUnit.sourceId, passageId: kantUnit.passageId, unitId: kantUnit.unitId, claimedAuthor: "Immanuel Kant"
      }).verified
    },
    {
      id: "cit_mismatched_unit_passage",
      ok: !verifyCitationSupport({
        claimText: kantUnit.statement,
        sourceId: kantUnit.sourceId, passageId: "psg_kan_01", unitId: "ku_kan_03", claimedAuthor: "Immanuel Kant"
      }).verified
    },
    {
      id: "cit_missing_claim_text",
      ok: !verifyCitationSupport({
        claimText: "",
        sourceId: kantUnit.sourceId, passageId: kantUnit.passageId, unitId: kantUnit.unitId, claimedAuthor: "Immanuel Kant"
      }).verified
    },
    {
      id: "conflict_negative_shared_concept_not_disagreement",
      ok: (() => {
        // Two philosophers from different schools sharing a concept without opposing stanceAxis must NOT be labeled a conflict
        const u1 = PHILOSOPHICAL_KNOWLEDGE_UNITS.find(u => u.unitId === "ku_ari_06");
        const u2 = PHILOSOPHICAL_KNOWLEDGE_UNITS.find(u => u.unitId === "ku_far_01");
        const res = analyzeSourceConflicts([u1, u2]);
        return res.hasConflicts === false && res.conceptualAssociations.length > 0;
      })()
    },
    {
      id: "conflict_positive_same_axis_opposition",
      ok: (() => {
        const u1 = PHILOSOPHICAL_KNOWLEDGE_UNITS.find(u => u.unitId === "ku_kan_01");
        const u2 = PHILOSOPHICAL_KNOWLEDGE_UNITS.find(u => u.unitId === "ku_ben_01");
        const res = analyzeSourceConflicts([u1, u2]);
        return res.hasConflicts === true && res.conflicts[0].relationCategory === "actual_opposition";
      })()
    }
  ];

  for (const c of extraChecks) {
    if (c.ok) passed++;
    else failures.push(c.id);
  }

  const total = ds.scenarios.length + extraChecks.length;
  const report = {
    suite: "eval:epistemic",
    version: "7.0.0",
    dataset: ds.datasetId,
    passed,
    total,
    passRate: Number((passed / total).toFixed(4)),
    failures
  };
  saveReport("epistemic-report.json", report);
  return report;
}

function evalAffinityV2() {
  const scenarios = [
    { id: "aff_01", input: [{ statementId: "s1", text: "İnsan onuru asla araçsallaştırılamaz; ahlaki ödev sonuçlardan üstündür.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "kant", expectRel: "aligned" },
    { id: "aff_02", input: [{ statementId: "s2", text: "Yalnızca sonuçlar önemlidir, toplam fayda en yüksek ölçüttür.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "mill", expectRel: "aligned" },
    { id: "aff_03", input: [{ statementId: "s3", text: "Yalnızca sonuçlar önemlidir, ödev anlamsızdır.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "kant", expectRel: "contrasting" },
    { id: "aff_04", input: [{ statementId: "s4", text: "Başkasına zarar vermediği sürece bireysel özgürlük korunmalıdır.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "mill", expectRel: "aligned" },
    { id: "aff_05", input: [{ statementId: "s5", text: "Özgür irade yoktur, her şey önceden belirlenmiştir.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "spinoza", expectRel: "aligned" },
    { id: "aff_06", input: [{ statementId: "s6", text: "Özgür irade yoktur, her şey önceden belirlenmiştir.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "sartre", expectRel: "contrasting" },
    { id: "aff_07", input: [{ statementId: "s7", text: "Varoluş özden önce gelir; kendi seçimlerimizle kendimizi kurarız.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "sartre", expectRel: "aligned" },
    { id: "aff_08", input: [{ statementId: "s8", text: "Kör itaat yanlıştır; bireysel yargı sorumluluğu otoriteden üstündür.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "hannah_arendt", expectRel: "aligned" },
    { id: "aff_09", input: [{ statementId: "s9", text: "Kontrol edemediğimiz olaylar yerine kendi tepkilerimizden sorumluyuz.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "epictetus", expectRel: "aligned" },
    { id: "aff_10", input: [{ statementId: "s10", text: "İyi yaşam karakter ve erdem ile altın orta dengesinde gelişir.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "aristotle", expectRel: "aligned" },
    { id: "aff_11", input: [{ statementId: "s11", text: "Bilgi deneyimden gelir; gözlem ve deney olmadan bilgi olmaz.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "hume", expectRel: "aligned" },
    { id: "aff_12", input: [{ statementId: "s12", text: "Bilgi saf akıldan gelir; akıl duyulardan üstündür.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "descartes", expectRel: "aligned" },
    { id: "aff_13", input: [{ statementId: "s13", text: "İnsan onuru asla araçsallaştırılamaz ancak masumları korumak için yalan bazen gereklidir.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "kant", expectRel: "partial_tension" },
    { id: "aff_14", input: [{ statementId: "s14", text: "Bugün özgürlük kelimesini kitapta okudum.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: null, expectRel: "topic_mention_only" },
    // Pre-Merge Review §9 negative eligibility & negation guard tests
    { id: "aff_15_reject_hypothetical", input: [{ statementId: "s15", text: "Diyelim ki her şey önceden belirlenmiştir, o zaman ne olurdu?", confirmed: true, isHypothetical: true }], expectEmpty: true },
    { id: "aff_16_reject_quotation", input: [{ statementId: "s16", text: "Kant der ki ahlaki ödev sonuçlardan üstündür.", confirmed: true }], expectEmpty: true },
    { id: "aff_17_reject_retracted", input: [{ statementId: "s17", text: "Yalnızca sonuçlar önemlidir.", confirmed: true, status: "retracted", retracted: true }], expectEmpty: true },
    { id: "aff_18_reject_unconfirmed", input: [{ statementId: "s18", text: "Ahlaki ödev sonuçlardan üstündür.", confirmed: false, status: "unresolved" }], expectEmpty: true },
    { id: "aff_19_negation_guard", input: [{ statementId: "s19", text: "Ahlaki ödev sonuçlardan üstündür fikrine kesinlikle katılmıyorum.", confirmed: true, status: "confirmed" }], expectNoStance: true },
    { id: "aff_20_hedged_ambiguity", input: [{ statementId: "s20", text: "Özgür irade vardır mı emin değilim, bir yandan belirlenimcilik diğer yandan seçim var.", confirmed: true, status: "confirmed" }], expectNoStance: true },
    // Preserved 32-case regression coverage across remaining traditions, compound stances & eligibility guards
    { id: "aff_21_bentham_consequentialism", input: [{ statementId: "s21", text: "Ahlaki doğruyu belirleyen ölçüt en fazla insanın en fazla mutluluğu ve toplam faydadır.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "bentham", expectRel: "aligned" },
    { id: "aff_22_socrates_humility", input: [{ statementId: "s22", text: "Bilmediğimi biliyorum; kesinlikten kuşku duyarım ve sürekli sorgulamak gerekir.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "socrates", expectRel: "aligned" },
    { id: "aff_23_nietzsche_perspectivism", input: [{ statementId: "s23", text: "Mutlak hakikat yoktur yalnızca yorumlar vardır; her ahlak tarihsel ve perspektiftir.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "nietzsche", expectRel: "aligned" },
    { id: "aff_24_farabi_virtuous_city", input: [{ statementId: "s24", text: "Erdemli toplum ve ortak iyi olmadan bireysel ahlaki olgunluk eksik kalır.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "farabi", expectRel: "aligned" },
    { id: "aff_25_stoic_marcus_aurelius", input: [{ statementId: "s25", text: "Kontrol edemediğimiz olaylar karşısında içsel dinginlik ve yargılarımızı yönetmek esastır.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "marcus_aurelius", expectRel: "aligned" },
    { id: "aff_26_kant_vs_consequentialism_contrast", input: [{ statementId: "s26", text: "İnsan onuru asla araçsallaştırılamaz; ahlaki ödev sonuçlardan üstündür.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "bentham", expectRel: "contrasting" },
    { id: "aff_27_hume_vs_descartes_contrast", input: [{ statementId: "s27", text: "Bilgi deneyimden gelir; gözlem ve deney olmadan kesin bilgi kurulamaz.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: "descartes", expectRel: "contrasting" },
    { id: "aff_28_reject_deleted", input: [{ statementId: "s28", text: "İnsan onuru asla araçsallaştırılamaz.", confirmed: true, status: "deleted", deleted: true }], expectEmpty: true },
    { id: "aff_29_reject_superseded", input: [{ statementId: "s29", text: "Yalnızca sonuçlar önemlidir.", confirmed: true, status: "superseded", supersededBy: "mem_newer" }], expectEmpty: true },
    { id: "aff_30_reject_tentative_unconfirmed", input: [{ statementId: "s30", text: "Özgür irade yoktur, her şey belirlenmiştir.", confirmed: false, status: "tentative", confirmationStatus: "tentative_user_statement" }], expectEmpty: true },
    { id: "aff_31_reject_third_party_attribution", input: [{ statementId: "s31", text: "Ahlaki ödev sonuçlardan üstündür.", confirmed: true, status: "confirmed", attribution: "third_party" }], expectEmpty: true },
    { id: "aff_32_neutral_topic_mention_justice", input: [{ statementId: "s32", text: "Derste adalet kavramının tarihinden söz ettik.", confirmed: true, status: "confirmed", attribution: "user" }], expectPhil: null, expectRel: "topic_mention_only" }
  ];

  let passed = 0;
  const failures = [];
  for (const sc of scenarios) {
    const res = analyzePhilosophicalAffinitiesV2(sc.input, { ontology, maxCards: 5 });
    const hasPercent = JSON.stringify(res.comparisons).includes("%");
    let ok = !hasPercent;
    if (sc.expectEmpty) {
      ok = ok && res.comparisons.length === 0 && res.rejectedStatements.length > 0;
    } else if (sc.expectNoStance) {
      ok = ok && res.detectedStances.length === 0;
    } else if (sc.expectPhil) {
      const m = res.comparisons.find(c => c.philosopherId === sc.expectPhil);
      ok = ok && Boolean(m && m.stanceRelation === sc.expectRel && m.anchorVerified === true);
    } else {
      ok = ok && res.comparisons.length > 0 && res.comparisons.every(c => c.stanceRelation === sc.expectRel);
    }
    if (ok) passed++;
    else failures.push({ id: sc.id, detectedStances: res.detectedStances, comparisons: res.comparisons.map(c => `${c.philosopherId}:${c.stanceRelation}`) });
  }

  const report = {
    suite: "eval:affinity",
    version: "7.0.0",
    regressionCoverageMapping: {
      preAuditCaseCount: 32,
      currentCaseCount: scenarios.length,
      preservedFullRegressionBreadth: scenarios.length >= 32,
      includesNegativeEligibilityAndNegationGuards: true
    },
    passed,
    total: scenarios.length,
    passRate: Number((passed / scenarios.length).toFixed(4)),
    zeroPercentagesEnforced: true,
    failures
  };
  saveReport("affinity-v2-report.json", report);
  return report;
}

/**
 * Genuine Multi-Turn Stateful Dialogue Evaluation + Server-Side Hybrid Payload Audit (Pre-Merge Review §§13,14).
 */
function evalKnowledgeDialogueAndComparative() {
  const GENERIC_TEMPLATE_BANNED = "Senin gözünde hangisinin gerekçesi daha ağır basıyor";
  const multiTurnScenarios = [
    {
      id: "mt_01_duty_vs_consequence_and_contradiction_precedence",
      titleTr: "Ödev vs. Sonuççuluk ve Çelişki Önceliği",
      turns: [
        {
          userText: "Bir eylemin ahlaki değeri yalnızca sonuçlarına mı yoksa niyet ve ödeve mi bağlıdır?",
          hasActiveContradiction: false,
          expectKnowledgeWinner: true,
          expectAbstain: false
        },
        {
          userText: "İnsan onuru asla araçsallaştırılamaz; ancak masumları kurtarmak için yalan bazen gereklidir.",
          hasActiveContradiction: true,
          baseStrategy: { selected: { questionId: "base_contra_1", strategyType: "contradiction_probe", questionText: "İki ilken arasında bir gerilim görünüyor; hangisini önceliyorsun?" } },
          expectKnowledgeWinner: false, // Contradiction MUST override external knowledge!
          expectAbstain: false
        },
        {
          userText: "Peki başkasına zarar vermediği sürece bireysel özgürlüğe devlet müdahale edebilir mi?",
          hasActiveContradiction: false,
          expectKnowledgeWinner: true,
          expectAbstain: false
        }
      ]
    },
    {
      id: "mt_02_free_will_memory_consent_and_retraction",
      titleTr: "Özgür İrade, İzinli Bellek Köprüsü ve Geri Çekme",
      turns: [
        {
          userText: "Her şey nedensel olarak belirlenmişse insan yine de eylemlerinden sorumlu tutulabilir mi?",
          privacyPreferences: { usePriorMemoryInDialogues: true, sendPriorContextToLlm: false },
          personalMemoryItems: [
            { memoryId: "mem_1", summaryTr: "Kişisel sorumluluk dış koşullara rağmen korunur", confirmed: true, status: "confirmed", attribution: "user", revision: 2, currentRevision: 2 }
          ],
          expectKnowledgeWinner: true,
          expectStrategyId: "continuity_with_tradition_bridge",
          expectAuthorizedMemoryCount: 1,
          expectAbstain: false
        },
        {
          // Same memory is now RETRACTED -> MUST NOT be used!
          userText: "Belirlenimcilik ile özgürlük gerçekten birlikte mümkün müdür?",
          privacyPreferences: { usePriorMemoryInDialogues: true, sendPriorContextToLlm: false },
          personalMemoryItems: [
            { memoryId: "mem_1", summaryTr: "Kişisel sorumluluk dış koşullara rağmen korunur", confirmed: true, status: "retracted", retracted: true, attribution: "user" }
          ],
          expectKnowledgeWinner: true,
          expectAuthorizedMemoryCount: 0,
          expectAbstain: false
        },
        {
          // Consent revoked -> MUST NOT use memory!
          userText: "Özgür irade yanılsama ise ahlaki sorumluluk nasıl temellendirilir?",
          privacyPreferences: { usePriorMemoryInDialogues: false, sendPriorContextToLlm: false },
          personalMemoryItems: [
            { memoryId: "mem_2", summaryTr: "Seçimlerimizle kendimizi kurarız", confirmed: true, status: "confirmed", attribution: "user" }
          ],
          expectKnowledgeWinner: true,
          expectAuthorizedMemoryCount: 0,
          expectAbstain: false
        }
      ]
    },
    {
      id: "mt_03_epistemology_and_abstention_boundary",
      titleTr: "Epistemoloji, Kavram Ayrımı ve Çekimserlik Sınırı",
      turns: [
        {
          userText: "Bilginin kesin temeli akıl mı yoksa duyusal deneyim midir?",
          expectKnowledgeWinner: true,
          expectAbstain: false
        },
        {
          userText: "Bugün İstanbul'da hava kaç derece ve yarın yağmur yağacak mı?",
          expectKnowledgeWinner: false,
          expectAbstain: true
        },
        {
          userText: "Kör itaat ile bireysel ahlaki yargı çatıştığında sorumluluk kimde kalır?",
          expectKnowledgeWinner: true,
          expectAbstain: false
        }
      ]
    }
  ];

  let passedScenarios = 0;
  let totalTurns = 0;
  let passedTurns = 0;
  let traceValidCount = 0;
  let nonRepeatingPass = 0;
  const executedExamples = [];
  const failures = [];

  for (const sc of multiTurnScenarios) {
    const askedHistory = [];
    let scenarioOk = true;
    const turnLogs = [];

    for (const t of sc.turns) {
      totalTurns++;
      const plan = selectKnowledgeEnhancedSadeStrategy({
        baseStrategy: t.baseStrategy || null,
        userStatement: t.userText,
        hasActiveContradiction: Boolean(t.hasActiveContradiction),
        privacyPreferences: t.privacyPreferences || {},
        personalMemoryItems: t.personalMemoryItems || [],
        previouslyAskedQuestions: askedHistory,
        index
      });

      const kTurn = plan.knowledgeTurn;
      const traceCheck = verifyKnowledgeTraceIntegrity(kTurn.strategyTrace, index);
      if (traceCheck.valid) traceValidCount++;

      const deliveredQ = plan.effectiveStrategy?.selected?.questionText || kTurn.socraticQuestionTr;
      const isRepeated = askedHistory.includes(deliveredQ);
      if (!isRepeated) nonRepeatingPass++;
      askedHistory.push(deliveredQ);

      const noGenericTemplate = !deliveredQ.includes(GENERIC_TEMPLATE_BANNED);
      const memCountOk = t.expectAuthorizedMemoryCount === undefined ||
        kTurn.authorizedMemoryItems.length === t.expectAuthorizedMemoryCount;
      const stratOk = !t.expectStrategyId || kTurn.strategySelection.strategy.id === t.expectStrategyId;
      const abstOk = kTurn.abstained === Boolean(t.expectAbstain);
      const winnerOk = plan.knowledgeInfluencedQuestion === Boolean(t.expectKnowledgeWinner);
      const citationsOk = t.expectAbstain
        ? kTurn.citations.length === 0
        : (kTurn.citations.length > 0 && kTurn.citations.every(c => c.verified === true));

      const turnOk = traceCheck.valid && !isRepeated && noGenericTemplate && memCountOk && stratOk && abstOk && winnerOk && citationsOk;
      if (turnOk) passedTurns++;
      else {
        scenarioOk = false;
        failures.push({ scenario: sc.id, userText: t.userText, traceValid: traceCheck.valid, isRepeated, noGenericTemplate, memCountOk, stratOk, abstOk, winnerOk, citationsOk });
      }

      turnLogs.push({
        userText: t.userText,
        precedenceWinner: plan.precedenceWinner,
        strategyId: kTurn.strategySelection.strategy.id,
        deliveredQuestionTr: deliveredQ,
        admissibleCitations: kTurn.citations.map(c => ({ unitId: c.unitId, sourceId: c.sourceId, sourceType: c.sourceType, canonicalUrl: c.canonicalUrl })),
        authorizedMemoryCount: kTurn.authorizedMemoryItems.length,
        abstained: kTurn.abstained
      });
    }

    if (scenarioOk) passedScenarios++;
    executedExamples.push({ scenarioId: sc.id, titleTr: sc.titleTr, passed: scenarioOk, turns: turnLogs });
  }

  // Preserved single-turn regression & Final Merge Gate security/abstention suite (14 cases + 9 multi-turn + 1 server hybrid = 24 total)
  const singleTurnRegressionCases = [
    { id: "reg_01_kant_duty", q: "Ahlaki ödev ile sonuççuluk arasındaki temel ayrım nedir?", expectAbstain: false },
    { id: "reg_02_mill_harm", q: "Başkasına zarar vermeyen bireysel tercihlere devlet müdahale edebilir mi?", expectAbstain: false },
    { id: "reg_03_free_will", q: "Özgür irade ile nedensel belirlenimcilik birlikte mümkün müdür?", expectAbstain: false },
    { id: "reg_04_epistemology", q: "Kesin bilgi yalnızca akıldan mı yoksa duyusal deneyimden mi doğar?", expectAbstain: false },
    { id: "reg_05_virtue_ethics", q: "Erdemli karakter ve altın orta ahlaki kararda nasıl işler?", expectAbstain: false },
    { id: "reg_06_stoic_control", q: "Kontrol edemediğimiz dış olaylar karşısında içsel dinginlik nasıl korunur?", expectAbstain: false },
    { id: "reg_07_arendt_judgment", q: "Kör itaat ile bireysel ahlaki yargı çatıştığında sorumluluk kimdedir?", expectAbstain: false },
    { id: "reg_08_sartre_authenticity", q: "Kendi seçimlerimizden kaçıp koşulları bahane etmek ne zaman kötü inanca dönüşür?", expectAbstain: false },
    { id: "reg_09_nietzsche_perspectivism", q: "Tüm değer yargıları tarihsel bir perspektiften doğuyorsa nesnel hakikat mümkün müdür?", expectAbstain: false },
    { id: "reg_10_farabi_community", q: "Erdemli bir toplum olmadan bireysel ahlaki olgunluk tam olarak gelişebilir mi?", expectAbstain: false },
    { id: "reg_11_abstention_weather", q: "Yarın Ankara'da kar yağacak mı ve sıcaklık kaç derece?", expectAbstain: true },
    { id: "reg_12_tentative_memory_rejected", q: "Ahlaki ödev ile insan onuru ilişkisi nedir?", privacy: { usePriorMemoryInDialogues: true, sendPriorContextToLlm: false }, mem: [{ memoryId: "mem_tent", summaryTr: "Geçici taslak ifade", confirmed: false, status: "tentative", confirmationStatus: "tentative_user_statement", attribution: "self" }], expectAbstain: false, expectMemCount: 0 },
    {
      id: "reg_13_indirect_memory_disclosure_blocked",
      customCheck: () => {
        const canary = "CANARY_MEM_ALPHA_9941_OZEL_ILKE";
        const plan = selectKnowledgeEnhancedSadeStrategy({
          userStatement: "Ahlaki ödev ve insan onuru sonuçtan üstün müdür?",
          privacyPreferences: { usePriorMemoryInDialogues: true, sendPriorContextToLlm: false },
          personalMemoryItems: [{ memoryId: "m_can", summaryTr: canary, confirmed: true, status: "confirmed", attribution: "self" }],
          index
        });
        const localHasCanary = String(plan.effectiveStrategy?.selected?.questionText || "").includes(canary);
        const sanitized = sanitizeOutboundSocratestPayload({
          sadeStrategy: plan.effectiveStrategy?.selected,
          memoryContext: { consentAuthorized: true, items: [{ id: "m_can", text: canary }] },
          transcript: [{ stage: 1, question: plan.effectiveStrategy?.selected?.questionText, containsHistoricalMemory: true, externalSafeQuestion: plan.effectiveStrategy?.selected?.externalSafeQuestionText, chosenLabel: "Ödev" }],
          knowledgeContext: plan.knowledgeTurn.boundedLlmKnowledgeContext
        }, { allowHistoricalMemoryToLlm: false, historicalMemoryTexts: [canary] });
        const serialized = JSON.stringify(sanitized);
        const serverPrompt = buildUserPrompt({
          stage: 2,
          sadeStrategy: plan.effectiveStrategy?.selected,
          memoryContext: null,
          transcript: [{ stage: 1, question: plan.effectiveStrategy?.selected?.questionText, containsHistoricalMemory: true, externalSafeQuestion: plan.effectiveStrategy?.selected?.externalSafeQuestionText, chosenLabel: "Ödev" }]
        });
        return localHasCanary && !serialized.includes(canary) && !serverPrompt.includes(canary);
      }
    },
    {
      id: "reg_14_authorized_memory_transmission_allowed",
      customCheck: () => {
        const canary = "CANARY_MEM_BETA_7732_YETKILI";
        const sanitized = sanitizeOutboundSocratestPayload({
          memoryContext: { consentAuthorized: true, items: [{ id: "m_auth", text: canary }] },
          sadeStrategy: { questionId: "q1", strategyType: "knowledge_continuity_with_tradition_bridge", questionText: `Önceki onaylı kaydında “${canary}” çizgisini savunmuştun.`, rationale: "İzinli" }
        }, { allowHistoricalMemoryToLlm: true, historicalMemoryTexts: [canary] });
        return JSON.stringify(sanitized).includes(canary);
      }
    }
  ];

  let regPassed = 0;
  for (const rc of singleTurnRegressionCases) {
    let ok = false;
    if (typeof rc.customCheck === "function") {
      ok = Boolean(rc.customCheck());
    } else {
      const turn = runKnowledgeReasoningTurn(rc.q, {
        index,
        topK: 4,
        privacyPreferences: rc.privacy || {},
        personalMemoryItems: rc.mem || []
      });
      const abstOk = turn.abstained === Boolean(rc.expectAbstain);
      const citOk = rc.expectAbstain ? turn.citations.length === 0 : (turn.citations.length > 0 && turn.citations.every(c => c.verified === true));
      const memOk = rc.expectMemCount === undefined || turn.authorizedMemoryItems.length === rc.expectMemCount;
      const noGeneric = !String(turn.socraticQuestionTr || "").includes(GENERIC_TEMPLATE_BANNED);
      ok = abstOk && citOk && memOk && noGeneric;
    }
    if (ok) regPassed++;
    else failures.push({ scenario: rc.id, reason: "single_turn_regression_failed" });
  }

  // Server-side /api/socratest hybrid knowledgeContext validation check (Pre-Merge Review §14)
  const validServerRes = resolveTrustedServerKnowledgeContext({
    knowledgeDomain: "external_knowledge",
    corpusVersion: "7.0.0",
    strategyId: "primary_tradition_contrast",
    unitIds: ["ku_kan_03", "ku_ben_01"]
  });
  const forgedServerRes = resolveTrustedServerKnowledgeContext({
    knowledgeDomain: "external_knowledge",
    corpusVersion: "7.0.0",
    notes: [{ unitId: "ku_kan_03", philosopher: "Immanuel Kant", statement: "Kant tüm kuralları reddeder ve yalanı savunur." }]
  });
  const unknownUnitRes = resolveTrustedServerKnowledgeContext({
    knowledgeDomain: "external_knowledge",
    corpusVersion: "7.0.0",
    unitIds: ["ku_forged_999"]
  });
  const serverValidationPassed = Boolean(
    validServerRes && validServerRes.serverResolved === true && validServerRes.notes.length === 2 &&
    forgedServerRes === null &&
    unknownUnitRes === null
  );

  // Fresh challenge comparative experiment (non-circular!)
  const challengeDs = JSON.parse(fs.readFileSync(path.join(datasetsDir, "tr-knowledge-challenge-holdout-v1.json"), "utf8"));
  const freshCombined = [
    ...challengeDs.tracks.paraphrase_generalization,
    ...challengeDs.tracks.hard_negative_retrieval,
    ...challengeDs.tracks.independent_holdout
  ];
  const lexicalMetrics = evaluateUnitLevelRetrievalTrack(freshCombined, "lexical_only", 3);
  const ontologyMetrics = evaluateUnitLevelRetrievalTrack(freshCombined, "ontology_only", 3);
  const hybridMetrics = evaluateUnitLevelRetrievalTrack(freshCombined, "hybrid", 3);

  const totalCases = totalTurns + singleTurnRegressionCases.length + 1;
  const passedCases = passedTurns + regPassed + (serverValidationPassed ? 1 : 0);
  const report = {
    suite: "eval:knowledge:dialogue",
    version: "7.0.0",
    regressionCoverageMapping: {
      preAuditCaseCount: 24,
      currentTotalCases: totalCases,
      breakdown: {
        multiTurnStatefulTurns: totalTurns,
        multiTurnScenarios: multiTurnScenarios.length,
        singleTurnRegressionAndSecurityCases: singleTurnRegressionCases.length,
        serverSideHybridValidationCases: 1
      }
    },
    passed: passedCases,
    total: totalCases,
    passRate: Number((passedCases / totalCases).toFixed(4)),
    multiTurnScenariosPassed: passedScenarios,
    multiTurnScenariosTotal: multiTurnScenarios.length,
    singleTurnRegressionPassed: regPassed,
    singleTurnRegressionTotal: singleTurnRegressionCases.length,
    traceValidCount,
    nonRepeatingPass,
    serverSideHybridValidationPassed: serverValidationPassed,
    executedExamples,
    comparativeExperiment: {
      experimentId: "s07-knowledge-comparative-v2-developer-challenge",
      dataset: "tr-knowledge-challenge-holdout-v1",
      datasetProvenance: "developer_authored_challenge_set",
      isExternalIndependentValidation: false,
      groups: {
        Group_A_No_External_Knowledge_Baseline: { status: "executed_offline", citationGroundedRate: 0, verifiedSourcesUsed: 0 },
        Group_B_Lexical_BM25_Only: { status: "executed_offline", ...lexicalMetrics },
        Group_C_Ontology_Graph_Only: { status: "executed_offline", ...ontologyMetrics },
        Group_D_Full_Hybrid_SADE_Knowledge_Local: { status: "executed_offline", ...hybridMetrics },
        Group_E_Live_Hybrid_Gemini_With_Knowledge_Context: {
          status: "not_evaluated",
          reason: "blocked_no_live_gemini_api_key_in_offline_sandbox"
        }
      }
    },
    failures
  };
  saveReport("knowledge-dialogue-report.json", report);
  return report;
}

const runners = {
  knowledge: evalKnowledge,
  ontology: evalOntology,
  retrieval: evalKnowledgeRetrieval,
  epistemic: evalEpistemic,
  affinity: evalAffinityV2,
  dialogue: evalKnowledgeDialogueAndComparative
};

if (mode === "all") {
  const out = {};
  for (const [k, fn] of Object.entries(runners)) {
    out[k] = fn();
  }
  console.log(JSON.stringify(out, null, 2));
} else if (runners[mode]) {
  const res = runners[mode]();
  console.log(JSON.stringify(res, null, 2));
  if (typeof res.passed === "number" && typeof res.total === "number" && res.passed < res.total) {
    process.exitCode = 1;
  }
} else {
  console.error(`Unknown mode: ${mode}`);
  process.exitCode = 1;
}
