/**
 * Socratest Sprint 06 — Philosophical Evidence Builder (§4.1, §4.3, Sprint 05.5 §4–§22)
 *
 * Core Invariants:
 * - §4.1: User authorship is NOT formal confirmation; every record carries an explicit
 *   `authorshipCategory` and `formalConfirmationStatus`.
 * - Third-party / unresolved attribution NEVER enters confirmed user positions unless explicitly endorsed.
 * - Hypothetical statements remain strictly hypothetical.
 * - Stale, retracted, or removed propositions are excluded from active evidence and concept counts.
 * - Verbatim user excerpts are preserved untouched.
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
const EXCEPTION_RE = /(?<![a-zçğıöşü])(?:ancak|fakat|ama|ne\s+var\s+ki|istisna|koşulda|durumda)(?![a-zçğıöşü])|(?<![a-zçğıöşü])eğer\s+.*?\s+ise(?![a-zçğıöşü])/iu;
const NEGATED_EXCEPTION_OR_CONTINUITY_RE = /(?:hiçbir\s+istisna|istisna\s+(?:tanımam|kabul\s+etmem|yok|olamaz|olmaz|tanınmaz)|istisnasız|aynı\s+ilkenin\s+(?:birbirini\s+tamamlayan|parça|uygulama)|ilkemi\s+değiştir(?:medim|miyorum))/iu;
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
 * Classifies §4.1 Authorship & Confirmation Category for a transcript turn or proposition.
 */
export function classifyAuthorshipCategory(turnOrProp, tax) {
  if (!turnOrProp) return "tentative_inference";
  if (turnOrProp.status === "retracted") return "retracted_belief";
  if (turnOrProp.status === "rejected" || turnOrProp.status === "removed") return "rejected_interpretation";
  if (tax?.taxonomy === "hypothetical_statement") return "hypothetical_statement";
  if (
    tax?.taxonomy === "external_viewpoint" ||
    tax?.taxonomy === "unknown_external_viewpoint" ||
    turnOrProp.speaker === "third_party" ||
    turnOrProp.attribution === "third_party"
  ) {
    return "third_party_viewpoint";
  }
  if (tax?.taxonomy === "question" || tax?.taxonomy === "unresolved_interpretation") {
    return "tentative_inference";
  }
  if (turnOrProp.astConfirmed === true || turnOrProp.formalAstConfirmed === true || (turnOrProp.ast && turnOrProp.status === "confirmed")) {
    return "confirmed_formal_ast";
  }
  if (turnOrProp.semanticConfirmed === true) {
    return "confirmed_semantic_interpretation";
  }
  if (turnOrProp.explicitlyEndorsed === true || turnOrProp.status === "confirmed") {
    return "explicitly_endorsed_proposition";
  }
  if (turnOrProp.inputMode === "choice" || (turnOrProp.chosenLabel && !turnOrProp.rawText && !turnOrProp.isCustom)) {
    return "user_selected_answer";
  }
  return "user_authored_statement";
}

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
    userCorrections.filter(c => (c.action === "remove_interpretation" || c.action === "retract_position") && c.targetId).map(c => c.targetId)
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
  const rejectedOrRetractedStatements = [];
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
    const hasException = (EXCEPTION_RE.test(rawUserText) && !NEGATED_EXCEPTION_OR_CONTINUITY_RE.test(rawUserText));
    if (REVISION_RE.test(rawUserText) || turn.wasRevised) hasRevisionBehavior = true;
    if (turn.respondedToCounterexample || hasException) hasCounterexampleConsideration = true;
    if (DUAL_VALUE_RE.test(rawUserText)) hasDualValueRecognition = true;

    const isRemovedByUser = removedPropIds.has(stmtId);
    const authorshipCategory = isRemovedByUser
      ? "rejected_interpretation"
      : classifyAuthorshipCategory(turn, tax);

    const ref = {
      statementId: stmtId,
      turnIndex: idx + 1,
      stageLabel,
      question: questionText,
      quote: rawUserText,
      attributionTaxonomy: tax.taxonomy,
      authorshipCategory,
      formalConfirmationStatus: authorshipCategory === "confirmed_formal_ast"
        ? "confirmed_formal_ast"
        : (authorshipCategory === "explicitly_endorsed_proposition" ? "explicitly_endorsed" : "not_formally_confirmed"),
      safeForPortraitAsUserBelief: tax.safeForPortraitAsUserBelief && !isRemovedByUser,
      externalClause: tax.externalClause || null,
      userClause: tax.userClause || null,
      impliesCompleteRejection: Boolean(tax.impliesCompleteRejection),
      hasJustification,
      hasException,
      concepts: concepts.map(c => c.key),
      sourceRevision: reasoningRevision,
      isConfirmed: tax.safeForPortraitAsUserBelief && !isRemovedByUser,
      isTentative: !tax.safeForPortraitAsUserBelief || tax.taxonomy === "partial_agreement" || authorshipCategory === "user_selected_answer"
    };
    evidenceReferences.push(ref);

    if (isRemovedByUser) {
      rejectedOrRetractedStatements.push(ref);
      return;
    }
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

    const effectiveUserText = editedByTarget.get(stmtId) || (tax.userClause || rawUserText);
    verbatimQuotes.add(tax.userClause || rawUserText);
    if (editedByTarget.has(stmtId)) verbatimQuotes.add(effectiveUserText);
    // Register concepts ONLY from active, non-removed user-owned text (§4.3)
    registerConcepts(effectiveUserText);

    const effectiveConcepts = extractPhilosophicalConcepts(effectiveUserText).map(c => c.key);
    const record = {
      ...ref,
      concepts: effectiveConcepts,
      effectiveText: effectiveUserText,
      wasUserCorrected: editedByTarget.has(stmtId),
      originalText: tax.userClause || rawUserText,
      argumentComponents: arg.components
    };

    if (hasException || tax.taxonomy === "qualification" || tax.taxonomy === "partial_agreement") {
      contextualStatements.push(record);
    }
    confirmedUserStatements.push(record);
    if (hasJustification) {
      justificationStatements.push(record);
    }
  });

  // 2. Inspect explicitly accepted SADE propositions (active only)
  const activeConfirmedPropositions = [];
  for (const prop of rawProps) {
    if (!prop || typeof prop !== "object") continue;
    if (prop.status === "retracted" || prop.status === "removed" || prop.status === "rejected" || prop.status === "stale") {
      rejectedOrRetractedStatements.push({
        statementId: prop.id || "prop_removed",
        quote: normalizeWhitespace(prop.quote || prop.statement || ""),
        authorshipCategory: prop.status === "retracted" ? "retracted_belief" : "rejected_interpretation"
      });
      continue;
    }
    if (prop.speaker === "third_party" || prop.attribution === "third_party" || prop.isUserConfirmedBelief === false) continue;
    if (removedPropIds.has(prop.id)) {
      rejectedOrRetractedStatements.push({
        statementId: prop.id,
        quote: normalizeWhitespace(prop.quote || prop.statement || ""),
        authorshipCategory: "rejected_interpretation"
      });
      continue;
    }

    const quote = normalizeWhitespace(prop.quote || prop.statement || "");
    if (!quote) continue;
    const tax = classifyAttributionTaxonomy(quote);
    if (!tax.safeForPortraitAsUserBelief) {
      if (tax.taxonomy === "hypothetical_statement") {
        hypotheticalStatements.push({
          statementId: prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
          quote,
          attributionTaxonomy: tax.taxonomy,
          authorshipCategory: "hypothetical_statement",
          sourceRevision: prop.revision || reasoningRevision
        });
      } else {
        unresolvedAttributionStatements.push({
          statementId: prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
          quote,
          attributionTaxonomy: tax.taxonomy,
          authorshipCategory: "third_party_viewpoint",
          sourceRevision: prop.revision || reasoningRevision
        });
      }
      continue;
    }

    verbatimQuotes.add(quote);
    const effective = editedByTarget.get(prop.id) || (tax.userClause || quote);
    verbatimQuotes.add(tax.userClause || quote);
    if (editedByTarget.has(prop.id)) verbatimQuotes.add(effective);
    registerConcepts(effective);

    const authorshipCategory = classifyAuthorshipCategory(prop, tax);
    activeConfirmedPropositions.push({
      propositionId: prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
      statementId: prop.statementId || prop.id || `prop_${activeConfirmedPropositions.length + 1}`,
      quote,
      statement: editedByTarget.get(prop.id) || normalizeWhitespace(prop.statement || effective),
      scope: prop.scope || "genel",
      modality: prop.modality || "descriptive",
      authorshipCategory,
      formalConfirmationStatus: authorshipCategory === "confirmed_formal_ast" ? "confirmed_formal_ast" : "explicitly_endorsed",
      revision: prop.revision || reasoningRevision,
      concepts: extractPhilosophicalConcepts(effective).map(c => c.key)
    });
  }

  // 3. Separate verified formal contradictions from contextual/value tensions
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

  // 4. Assess evidence sufficiency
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
    rejectedOrRetractedStatements,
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
      ...evidenceReferences.filter(r => !removedPropIds.has(r.statementId)).map(r => r.statementId),
      ...activeConfirmedPropositions.map(p => p.propositionId),
      ...activeConfirmedPropositions.map(p => p.statementId)
    ])
  };
}
