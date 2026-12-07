/**
 * Socratest Sprint 05.5 — Philosophical Evidence Builder (§4, §7, §9, §21, §22)
 *
 * Consumes verified SADE dialogue state (transcript, confirmed propositions, formal findings,
 * tensions, argument mining, user corrections) and builds a strict, attribution-safe evidence bundle.
 *
 * Core Invariants:
 * - Third-party / unresolved attribution NEVER enters confirmed user positions unless explicitly endorsed.
 * - Hypothetical statements remain strictly hypothetical.
 * - Stale, retracted, or removed propositions are excluded from active evidence.
 * - Missing axis data is NEVER misrepresented as a balanced/neutral philosophical stance.
 * - Verbatim user excerpts are preserved untouched (never paraphrased as direct quotes).
 */
import { normalizeWhitespace } from "../core/model.js";
import { analyzeArgumentation, classifyAttributionTaxonomy } from "../argumentation/index.js";
import { detectTurkishTerminationRequest } from "../strategy/ontology.js";
import { MIN_TURNS_FOR_PORTRAIT_SYNTHESIS } from "../contracts/philosophical-portrait-contract.js";

const CONCEPT_LEXICON = [
  { key: "dürüstlük", labelTr: "Dürüstlük", re: /(?:dürüst|yalan|doğruyu\s+söyle|gerçeği\s+söyle|samimi)/i },
  { key: "sorumluluk", labelTr: "Sorumluluk", re: /(?:sorumlu|vebal|hesap\s+ver|üstlen)/i },
  { key: "özgürlük", labelTr: "Özgürlük", re: /(?:özgür|hürriyet|irade|seçim\s+özgürlüğü|özerk)/i },
  { key: "adalet", labelTr: "Adalet", re: /(?:adalet|adil|hakkaniyet|eşitlik|haksızlık)/i },
  { key: "güven", labelTr: "Güven", re: /(?:güven|sadakat|sözünde\s+dur)/i },
  { key: "zarar", labelTr: "Zararın Önlenmesi", re: /(?:zarar|hayat\w*\s+kurtar|yaşam\s+hakkı|can\s+güvenliği|korumak|acı\s+ver)/i },
  { key: "niyet", labelTr: "Niyet ve İlke", re: /(?:niyet|ödev|evrensel\s+ilke|ilkesel|ahlaki\s+ödev|prensip)/i },
  { key: "sonuç", labelTr: "Sonuç ve Fayda", re: /(?:sonuç|fayda|etki|çıktı|toplam\s+iyilik|refah)/i },
  { key: "güvenlik", labelTr: "Güvenlik ve Düzen", re: /(?:güvenlik|toplumsal\s+düzen|istikrar|kamu\s+düzeni|yasa)/i },
  { key: "bilgi", labelTr: "Bilgi ve Kesinlik", re: /(?:bilgi|kesinlik|kanıt|deneyim|gözlem|kuşku|hakikat|doğruluk)/i },
  { key: "toplum", labelTr: "Toplumsal Sorumluluk", re: /(?:toplum|ortak\s+iyi|dayanışma|kamusal|sözleşme)/i },
  { key: "anlam", labelTr: "Anlam ve Varoluş", re: /(?:anlam|amaç|varoluş|mutluluk|erdem|iyi\s+yaşam)/i }
];

const AXIS_META = [
  { key: "epistemology", labelTr: "Bilgi ve Akıl Yürütme", pos: "Akılcılık", neg: "Deneyimcilik" },
  { key: "ethics", labelTr: "Ahlaki Dayanak", pos: "İlke / Ödev", neg: "Sonuç / Fayda" },
  { key: "agency", labelTr: "Özgürlük ve İrade", pos: "Özgür İrade", neg: "Koşulluluk" },
  { key: "ontology", labelTr: "Varlık ve Gerçeklik", pos: "Kalıcı İlkeler", neg: "Değişim / Süreç" },
  { key: "society", labelTr: "Birey ve Toplum", pos: "Toplumsal Sorumluluk", neg: "Bireysel Özerklik" },
  { key: "meaning", labelTr: "Anlam ve Amaç", pos: "İçkin Anlam", neg: "İnşa Edilen Anlam" }
];

const JUSTIFICATION_RE = /(?:çünkü|zira|nedeniyle|sebebiyle|dolayı|bu\s+yüzden|dolayısıyla|gerekçe|temelinde)/i;
const EXCEPTION_RE = /(?:ancak|fakat|ama|ne\s+var\s+ki|istisna|koşulda|durumda|eğer\s+.*?\s+ise)/i;
const REVISION_RE = /(?:fikrimi\s+değiştirdim|yeniden\s+düşündüm|geri\s+alıyorum|düzeltiyorum|aslında\s+daha\s+çok|ilk\s+söylediğimden\s+farklı)/i;
const DUAL_VALUE_RE = /(?:ikisi\s+de\s+önemli|her\s+ikisi\s+de|denge\w*|hem\s+.*?\s+hem\s+de|birlikte\s+değerlendir)/i;

export function extractPhilosophicalConcepts(text) {
  const clean = normalizeWhitespace(text || "");
  if (!clean) return [];
  const hits = [];
  for (const item of CONCEPT_LEXICON) {
    if (item.re.test(clean)) {
      hits.push({ key: item.key, labelTr: item.labelTr });
    }
  }
  return hits;
}

/**
 * Computes honest axis coverage (§21): missing data is NEVER shown as a neutral/balanced stance.
 */
export function buildAxisCoverage(vectors = {}, transcript = []) {
  const effectsCount = {};
  for (const ax of AXIS_META) effectsCount[ax.key] = 0;

  for (const turn of transcript || []) {
    const eff = turn?.effects || {};
    for (const ax of AXIS_META) {
      if (typeof eff[ax.key] === "number" && Math.abs(eff[ax.key]) > 0) {
        effectsCount[ax.key] += 1;
      }
    }
  }

  const axes = AXIS_META.map(ax => {
    const value = typeof vectors?.[ax.key] === "number" ? vectors[ax.key] : 0;
    const evidenceTurns = effectsCount[ax.key] || 0;
    const isExplored = evidenceTurns > 0 || Math.abs(value) >= 12;
    return {
      key: ax.key,
      labelTr: ax.labelTr,
      posLabel: ax.pos,
      negLabel: ax.neg,
      value: isExplored ? value : null,
      evidenceTurns,
      status: isExplored ? "explored" : "insufficient_evidence",
      statusMessageTr: isExplored
        ? (Math.abs(value) < 15 ? "Bu eksende farklı yönler arasında dengeli bir yaklaşım belirdi." : (value > 0 ? `${ax.pos} yönünde eğilim` : `${ax.neg} yönünde eğilim`))
        : "Bu eksen henüz yeterince sorgulanmadı."
    };
  });

  const exploredCount = axes.filter(a => a.status === "explored").length;
  return {
    axes,
    exploredCount,
    totalAxes: axes.length,
    coverageRatio: Math.round((exploredCount / axes.length) * 100) / 100,
    unexploredNoticeTr: exploredCount < axes.length
      ? "Yeterince sorgulanmayan eksenler 'tarafsız' sayılmaz; veri eksikliği açıkça belirtilir."
      : null
  };
}

/**
 * Builds the verified philosophical evidence bundle from the current active dialogue state.
 */
export function buildPortraitEvidence(input = {}) {
  const dialogueId = input.dialogueId || `dlg_${Date.now().toString(36)}`;
  const reasoningRevision = Number.isFinite(input.reasoningRevision) ? input.reasoningRevision : 1;
  const topic = normalizeWhitespace(input.topic || input.domain || "Felsefi Sorgulama") || "Felsefi Sorgulama";
  const rawTranscript = Array.isArray(input.transcript) ? input.transcript : [];
  const rawProps = Array.isArray(input.confirmedPropositions) ? input.confirmedPropositions : [];
  const formalFindings = Array.isArray(input.formalFindings) ? input.formalFindings : [];
  const tensionsDetected = Array.isArray(input.tensionsDetected) ? input.tensionsDetected : [];
  const userCorrections = Array.isArray(input.userCorrections) ? input.userCorrections : [];
  const vectors = input.vectors || {};
  const consistencyReport = input.consistencyReport || null;

  const removedPropIds = new Set(
    userCorrections.filter(c => c.action === "remove_interpretation" && c.targetId).map(c => c.targetId)
  );
  const editedByTarget = new Map();
  for (const c of userCorrections) {
    if (c.action === "edit_statement" && c.targetId && c.correctedText) {
      editedByTarget.set(c.targetId, normalizeWhitespace(c.correctedText));
    }
  }

  const evidenceReferences = [];
  const confirmedUserStatements = [];
  const contextualStatements = [];
  const externalOnlyStatements = [];
  const unresolvedAttributionStatements = [];
  const hypotheticalStatements = [];
  const questionStatements = [];
  const justificationStatements = [];
  const observedConceptsMap = new Map();
  const verbatimQuotes = new Set();

  let hasRevisionBehavior = false;
  let hasCounterexampleConsideration = false;
  let hasDualValueRecognition = false;
  let terminationRequested = false;

  const registerConcepts = (text) => {
    for (const c of extractPhilosophicalConcepts(text)) {
      const existing = observedConceptsMap.get(c.key) || { ...c, count: 0 };
      existing.count += 1;
      observedConceptsMap.set(c.key, existing);
    }
  };

  // 1. Inspect transcript turns in chronological order
  rawTranscript.forEach((turn, idx) => {
    const stmtId = turn.statementId || `turn_${idx + 1}`;
    const rawUserText = normalizeWhitespace(turn.rawText || turn.userText || String(turn.chosenLabel || "").replace(/^[“"']+|[”"']+$/g, "") || turn.quote || "");
    const questionText = normalizeWhitespace(turn.question || "");
    const stageLabel = turn.stageLabel || `Aşama ${idx + 1}`;
    if (!rawUserText) return;

    if (detectTurkishTerminationRequest(rawUserText)) {
      terminationRequested = true;
      return;
    }

    verbatimQuotes.add(rawUserText);
    const tax = classifyAttributionTaxonomy(rawUserText);
    const arg = analyzeArgumentation({ text: rawUserText });
    const concepts = extractPhilosophicalConcepts(rawUserText);
    const hasJustification = JUSTIFICATION_RE.test(rawUserText);
    const hasException = EXCEPTION_RE.test(rawUserText);
    if (REVISION_RE.test(rawUserText) || turn.wasRevised) hasRevisionBehavior = true;
    if (turn.respondedToCounterexample || hasException) hasCounterexampleConsideration = true;
    if (DUAL_VALUE_RE.test(rawUserText)) hasDualValueRecognition = true;

    const ref = {
      statementId: stmtId,
      turnIndex: idx + 1,
      stageLabel,
      question: questionText,
      quote: rawUserText,
      attributionTaxonomy: tax.taxonomy,
      safeForPortraitAsUserBelief: tax.safeForPortraitAsUserBelief,
      externalClause: tax.externalClause || null,
      userClause: tax.userClause || null,
      impliesCompleteRejection: Boolean(tax.impliesCompleteRejection),
      hasJustification,
      hasException,
      concepts: concepts.map(c => c.key),
      sourceRevision: reasoningRevision,
      isConfirmed: tax.safeForPortraitAsUserBelief && !removedPropIds.has(stmtId),
      isTentative: !tax.safeForPortraitAsUserBelief || tax.taxonomy === "partial_agreement"
    };
    evidenceReferences.push(ref);

    // Strictly enforce Reasoning Integrity Gate (§3.6):
    // Never promote third-party, unresolved attribution, hypothetical, or question statements
    // into confirmed user positions.
    if (tax.taxonomy === "hypothetical_statement") {
      hypotheticalStatements.push(ref);
      return;
    }
    if (tax.taxonomy === "question") {
      questionStatements.push(ref);
      return;
    }
    if (tax.taxonomy === "unknown_external_viewpoint" || tax.taxonomy === "unresolved_interpretation") {
      unresolvedAttributionStatements.push(ref);
      return;
    }
    if (tax.taxonomy === "external_viewpoint") {
      externalOnlyStatements.push(ref);
      return;
    }

    // Safe user-attributed statement (personal_belief, full_agreement, partial_agreement, disagreement, qualification)
    const effectiveUserText = tax.userClause || rawUserText;
    verbatimQuotes.add(effectiveUserText);
    registerConcepts(effectiveUserText);

    const record = {
      ...ref,
      effectiveText: editedByTarget.get(stmtId) || effectiveUserText,
      wasUserCorrected: editedByTarget.has(stmtId),
      originalText: effectiveUserText,
      argumentComponents: arg.components
    };

    if (removedPropIds.has(stmtId)) return;

    if (hasException || tax.taxonomy === "qualification" || tax.taxonomy === "partial_agreement") {
      contextualStatements.push(record);
    }
    confirmedUserStatements.push(record);
    if (hasJustification) {
      justificationStatements.push(record);
    }
  });

  // 2. Inspect explicitly accepted SADE propositions (active only — exclude retracted/removed/stale/third-party)
  const activeConfirmedPropositions = [];
  for (const prop of rawProps) {
    if (!prop || typeof prop !== "object") continue;
    if (prop.status === "retracted" || prop.status === "removed" || prop.status === "rejected" || prop.status === "stale") continue;
    if (prop.speaker === "third_party" || prop.attribution === "third_party" || prop.isUserConfirmedBelief === false) continue;
    if (removedPropIds.has(prop.id)) continue;

    const quote = normalizeWhitespace(prop.quote || prop.statement || "");
    if (!quote) continue;
    const tax = classifyAttributionTaxonomy(quote);
    if (!tax.safeForPortraitAsUserBelief) {
      if (tax.taxonomy === "hypothetical_statement") {
        hypotheticalStatements.push({
          statementId: prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
          quote,
          attributionTaxonomy: tax.taxonomy,
          sourceRevision: prop.revision || reasoningRevision
        });
      } else {
        unresolvedAttributionStatements.push({
          statementId: prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
          quote,
          attributionTaxonomy: tax.taxonomy,
          sourceRevision: prop.revision || reasoningRevision
        });
      }
      continue;
    }

    verbatimQuotes.add(quote);
    const effective = tax.userClause || quote;
    verbatimQuotes.add(effective);
    registerConcepts(effective);

    activeConfirmedPropositions.push({
      propositionId: prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
      statementId: prop.statementId || prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
      quote,
      statement: editedByTarget.get(prop.id) || normalizeWhitespace(prop.statement || effective),
      scope: prop.scope || "genel",
      modality: prop.modality || "descriptive",
      revision: prop.revision || reasoningRevision,
      concepts: extractPhilosophicalConcepts(effective).map(c => c.key)
    });
  }

  // 3. Separate verified formal contradictions from contextual/value tensions (§11, §21)
  const verifiedFormalContradictions = formalFindings
    .filter(f => f && f.type === "contradicts")
    .map((f, i) => ({
      id: f.id || `fc_${i + 1}`,
      rationaleTr: f.rationale || "Onaylanan iki önerme aynı kapsamda birlikte doğru olamaz.",
      propA: f.propA || null,
      propB: f.propB || null
    }));

  const contextualDistinctions = formalFindings
    .filter(f => f && (f.type === "context_difference" || f.type === "scope_ambiguity"))
    .map((f, i) => ({
      id: f.id || `cd_${i + 1}`,
      type: f.type,
      rationaleTr: f.rationale || "İki ifade farklı bağlam veya kapsamlarda değerlendirildi.",
      propA: f.propA || null,
      propB: f.propB || null
    }));

  // 4. Assess evidence sufficiency (§22)
  const substantiveTurnCount = rawTranscript.filter(t => {
    const txt = normalizeWhitespace(t.rawText || t.userText || String(t.chosenLabel || "").replace(/^[“"']+|[”"']+$/g, "") || t.quote || "");
    return txt.length > 0 && !detectTurkishTerminationRequest(txt);
  }).length;
  const confirmedCount = Math.max(confirmedUserStatements.length, activeConfirmedPropositions.length);
  const conceptList = [...observedConceptsMap.values()].sort((a, b) => b.count - a.count);
  const conceptDiversity = conceptList.length;
  const isShortDialogue = substantiveTurnCount < MIN_TURNS_FOR_PORTRAIT_SYNTHESIS || confirmedCount < 2;

  let evidenceQuality = "sufficient";
  if (confirmedCount === 0) {
    evidenceQuality = "insufficient";
  } else if (isShortDialogue || (confirmedCount < 2 && conceptDiversity < 2)) {
    evidenceQuality = "limited";
  }

  const axisCoverage = buildAxisCoverage(vectors, rawTranscript);

  // 5. Honest consistency summary separating formal contradictions, tensions, heuristic score, and coverage (§21)
  const consistencySummary = {
    verifiedFormalContradictionCount: verifiedFormalContradictions.length,
    unresolvedContextualTensionCount: tensionsDetected.length + contextualDistinctions.length,
    heuristicConsistencyScore: consistencyReport && typeof consistencyReport.score === "number" ? consistencyReport.score : null,
    isHeuristicIndicator: true,
    heuristicDisclaimerTr: "Tutarlılık göstergesi sezgisel bir özettir; zekâ, ahlaki olgunluk veya bilimsel olarak kalibre edilmiş bir ölçüm değildir.",
    exploredAxesCount: axisCoverage.exploredCount,
    totalAxesCount: axisCoverage.totalAxes,
    hasInsufficientData: evidenceQuality !== "sufficient"
  };

  return {
    dialogueId,
    reasoningRevision,
    topic,
    substantiveTurnCount,
    totalTurnCount: rawTranscript.length,
    isShortDialogue,
    evidenceQuality,
    terminationRequested,
    confirmedCount,
    conceptDiversity,
    hasJustification: justificationStatements.length > 0,
    hasRevisionBehavior,
    hasCounterexampleConsideration,
    hasDualValueRecognition,
    concepts: conceptList,
    evidenceReferences,
    confirmedUserStatements,
    contextualStatements,
    activeConfirmedPropositions,
    externalOnlyStatements,
    unresolvedAttributionStatements,
    hypotheticalStatements,
    questionStatements,
    justificationStatements,
    verifiedFormalContradictions,
    contextualDistinctions,
    tensionsDetected,
    vectors,
    axisCoverage,
    consistencySummary,
    userCorrections,
    verbatimQuotes: [...verbatimQuotes],
    validStatementIds: new Set([
      ...evidenceReferences.map(r => r.statementId),
      ...activeConfirmedPropositions.map(p => p.propositionId),
      ...activeConfirmedPropositions.map(p => p.statementId)
    ])
  };
}
