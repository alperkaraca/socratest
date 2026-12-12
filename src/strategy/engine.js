/**
 * Socratest Sprint 04 — Dialectical Strategy Engine Orchestrator
 *
 * Pure deterministic selection function that can run:
 * 1. In active user dialogue (grounded in verified SADE reasoning + Argument Intelligence)
 * 2. In Guided Concept Laboratory's Socratic Decision Impact Preview (100% isolated sandbox!)
 *
 * Respects user autonomy: if the user requests to end the dialogue or change topic,
 * honors it immediately without pushing further interrogation.
 */
import { STRATEGY_LIMITS, createQuestionCandidate } from "./model.js";
import { generateQuestionCandidates } from "./candidate-generator.js";
import { rankQuestionCandidates } from "./ranking.js";
import { createStrategyTrace, createStrategyTraceSequence, verifyStrategyTraceReplay } from "./trace.js";
import { detectTurkishTerminationRequest } from "./ontology.js";

function executeStrategyCore(input = {}) {
  const startedAt = Date.now();
  const activeTraceSequence = input.traceSequence && typeof input.traceSequence.next === "function"
    ? input.traceSequence
    : createStrategyTraceSequence();
  const dialogueState = typeof input.dialogueState?.snapshot === "function" ? input.dialogueState.snapshot() : (input.dialogueState || {});

  // §17 Respect user termination autonomy (explicit flag OR Turkish termination utterance)
  const userRequestedEnd = Boolean(
    dialogueState.sessionPreferences?.userWantsToEndDialogue ||
    input.userWantsToEndDialogue ||
    input.userRequestedTermination ||
    detectTurkishTerminationRequest(input.userMessage || "")
  );
  if (userRequestedEnd) {
    const closeCand = createQuestionCandidate({
      questionId: "q_respect_close",
      strategyType: "respect_user_termination",
      strategyLabelTr: "Kullanıcı Sonlandırma Özerkliği",
      questionText: "Düşüncelerini paylaştığın için teşekkürler. İsteğin üzerine sorgulamayı burada durduruyorum; istersen bu oturumun özetine bakabilir veya oturumu kaydedip kapatabilirsin.",
      rationale: "Kullanıcı diyaloğu sonlandırmak istedi; zorunlu sorgulama durduruldu ve kullanıcı özerkliğine saygı gösterildi.",
      plainUserExplanationTr: "İsteğin doğrultusunda yeni zorunlu soru sormuyorum; karar tamamen sende.",
      groundingRefs: [{ type: "user_preference", id: "user_end_request" }],
      rankingScore: 1,
      selectionStatus: "selected"
    });
    closeCand.terminationBehavior = {
      stopsMandatoryInquiry: true,
      offersOptionalSummary: true,
      pressuresToContinue: false,
      autoStartsNewDialogue: false,
      preservesSaveControl: true
    };
    const trace = createStrategyTrace({
      traceSequence: activeTraceSequence,
      dialogueTurnId: input.dialogueTurnId,
      reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
      activeFindings: ["user_requested_end"],
      rankedCandidates: [closeCand],
      rejectedCandidates: [],
      selected: closeCand,
      resourceStatus: "complete",
      replaySnapshot: {
      argumentation: input.argumentation || null,
      semantic: input.semantic || null,
      reasoning: input.reasoning ? {
        contradictions: input.reasoning.contradictions || [],
        deonticFindings: input.reasoning.deonticFindings || [],
        derived: input.reasoning.derived || [],
        defeated: input.reasoning.defeated || [],
        fuzzy: input.reasoning.fuzzy || null
      } : null,
      fuzzy: input.fuzzy || input.reasoning?.fuzzy || null,
      propositions: Array.isArray(input.propositions) ? input.propositions : [],
      dialogueState: typeof input.dialogueState?.snapshot === "function" ? input.dialogueState.snapshot() : (input.dialogueState || {}),
      activeTopic: input.activeTopic || "",
      dialogueTurnId: input.dialogueTurnId || "",
      reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
      customCandidates: Array.isArray(input.customCandidates) ? input.customCandidates : undefined,
      includeSynthesisCandidate: Boolean(input.includeSynthesisCandidate),
      userRequestedTermination: Boolean(input.userRequestedTermination),
      userWantsToEndDialogue: Boolean(input.userWantsToEndDialogue),
      userMessage: input.userMessage || ""
    }
    });
    return {
      status: "complete",
      selected: closeCand,
      rankedCandidates: [closeCand],
      rejectedCandidates: [],
      trace,
      elapsedMs: Date.now() - startedAt
    };
  }

  const baseCandidates = Array.isArray(input.customCandidates) && input.customCandidates.length > 0
    ? input.customCandidates.slice(0, STRATEGY_LIMITS.MAX_QUESTION_CANDIDATES)
    : generateQuestionCandidates(input);

  const { selected, rankedCandidates, rejectedCandidates } = rankQuestionCandidates(
    baseCandidates,
    dialogueState
  );

  const activeFindings = [
    ...(input.argumentation?.toulmin || []).map(t => `toulmin:${t.argumentId}`),
    ...(input.argumentation?.fallacies?.findings || []).map(f => `risk:${f.findingId}`),
    ...(input.fuzzy?.conflicts || input.reasoning?.fuzzy?.conflicts || []).map(c => `fuzzy:${c.conflictType}:${c.conceptId}`),
    ...(input.reasoning?.contradictions || []).map(c => `contradiction:${c.id || "c"}`)
  ];

  const elapsedMs = Date.now() - startedAt;
  const resourceStatus = elapsedMs > STRATEGY_LIMITS.MAX_COMPUTATION_DURATION_MS
    ? "resource_limit"
    : "complete";

  const trace = createStrategyTrace({
    traceSequence: activeTraceSequence,
    dialogueTurnId: input.dialogueTurnId,
    reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
    activeFindings,
    rankedCandidates,
    rejectedCandidates,
    selected,
    resourceStatus,
    replaySnapshot: {
      argumentation: input.argumentation || null,
      semantic: input.semantic || null,
      reasoning: input.reasoning ? {
        contradictions: input.reasoning.contradictions || [],
        deonticFindings: input.reasoning.deonticFindings || [],
        derived: input.reasoning.derived || [],
        defeated: input.reasoning.defeated || [],
        fuzzy: input.reasoning.fuzzy || null
      } : null,
      fuzzy: input.fuzzy || input.reasoning?.fuzzy || null,
      propositions: Array.isArray(input.propositions) ? input.propositions : [],
      dialogueState,
      activeTopic: input.activeTopic || "",
      dialogueTurnId: input.dialogueTurnId || "",
      reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
      customCandidates: Array.isArray(input.customCandidates) ? input.customCandidates : undefined,
      includeSynthesisCandidate: Boolean(input.includeSynthesisCandidate)
    }
  });

  return {
    status: resourceStatus,
    selected,
    rankedCandidates,
    rejectedCandidates,
    trace,
    elapsedMs
  };
}

export function selectSocraticStrategy(input = {}) {
  const result = executeStrategyCore(input);
  const replay = verifyStrategyTraceReplay(result.trace, executeStrategyCore);
  return {
    ...result,
    traceVerified: replay.verified,
    replayCheck: replay
  };
}

/**
 * Determines whether a strategy selection result is grounded in actual session
 * evidence (confirmed propositions, argumentation components, fuzzy candidates/models,
 * or verified reasoning findings) rather than an empty-session synthesis fallback.
 */
export function isActionableLiveStrategy(strategyResult, context = {}) {
  const sel = strategyResult?.selected;
  if (!sel || !sel.questionText) return false;
  if (sel.questionId === "q_respect_close") return true;
  if (sel.strategyType !== "reflective_synthesis") return true;
  const hasSessionEvidence =
    (Array.isArray(context.propositions) && context.propositions.length > 0) ||
    (Array.isArray(context.argumentation?.components) && context.argumentation.components.length > 0) ||
    (Array.isArray(context.fuzzy?.pendingCandidates) && context.fuzzy.pendingCandidates.length > 0) ||
    (Array.isArray(context.fuzzy?.observations) && context.fuzzy.observations.some(o => o.userConfirmed)) ||
    (Array.isArray(context.fuzzy?.conflicts) && context.fuzzy.conflicts.length > 0);
  return Boolean(hasSessionEvidence);
}

/**
 * Binds SADE's deterministic selected strategy question onto a live dialogue node.
 * - Guarantees SADE's selected questionText is the main displayed question in BOTH
 *   local and hybrid modes (even if Gemini returns a different question).
 * - Preserves Gemini's bridge reflection & options when available, or local fallback otherwise.
 * - Attaches auditable sadeStrategyMeta so Developer Diagnostics always matches screen state.
 */

/**
 * Builds question-aligned Turkish ready-made options whenever a SADE or
 * knowledge-grounded strategy overrides a base dialogue node's question.
 * Prevents stale template options (e.g., math-vs-ethics or life mottos)
 * from appearing underneath an unrelated philosophical question.
 */
export function buildAlignedOptionsForStrategyQuestion(questionText, meta = {}) {
  if (requiresWrittenExample(questionText)) return [];
  const q = String(questionText || "").toLocaleLowerCase("tr-TR");
  const stType = String(meta.strategyType || "").toLocaleLowerCase("tr-TR");

  // 1. Sensory experience / a priori / certainty / rationalism vs empiricism
  if (/(duyusal deneyim|sınanamayan|kesin bilgi|a priori|gözlem.*bilgi|bilgi.*deney|akıl.*deney)/.test(q)) {
    return [
      {
        id: "strat_epist_a",
        label: "Evet; akıl ve mantıksal zorunluluk duyusal deneyim olmadan da kesin bilgi verebilir",
        sub: "A priori ilkeler ve tutarlılık, deneyden bağımsız geçerlilik taşır.",
        effects: { epistemology: 18, ontology: 8 },
        axioms: ["mind_over_senses"]
      },
      {
        id: "strat_epist_b",
        label: "Hayır; dış dünya hakkında kesin bilgi için duyusal deneyim ve gözlem şarttır",
        sub: "Deneyimle sınanamayan bir ilke yalnızca biçimsel tutarlılık sunar, olgusal kesinlik değil.",
        effects: { epistemology: -18 },
        axioms: ["senses_anchor_truth"]
      },
      {
        id: "strat_epist_c",
        label: "Kavramsal kesinlik akılla kurulur, ama olgusal iddialar mutlaka gözlemle sınanmalıdır",
        sub: "Bilgi kaynağını sorunun türüne göre ayırmak gerekir.",
        effects: { epistemology: 4 },
        axioms: ["skeptical_humility"]
      }
    ];
  }

  // 2. Induction / observed regularity / future necessity (Humean causality)
  if (/(düzenliliğ|gelecekte.*sür|tümevarım|alışkanlık.*zorunlu|nedenselli)/.test(q)) {
    return [
      {
        id: "strat_induct_a",
        label: "Evet; doğadaki düzenlilikler evrensel ve zorunlu nedensellik yasalarına dayanır",
        sub: "Aynı koşullar gelecekte de aynı sonucu doğurmak zorundadır.",
        effects: { ontology: 16, epistemology: 12 },
        axioms: ["causal_determinism", "intrinsic_purpose"]
      },
      {
        id: "strat_induct_b",
        label: "Hayır; geçmiş gözlemler gelecek için yalnızca olasılık ve alışkanlık üretir, zorunluluk değil",
        sub: "Doğa düzeninin değişmeyeceğine dair kesin mantıksal kanıt yoktur.",
        effects: { epistemology: -16 },
        axioms: ["senses_anchor_truth", "skeptical_humility"]
      },
      {
        id: "strat_induct_c",
        label: "Mutlak zorunluluk kanıtlanamasa da akılcı öngörü için en güvenilir dayanak gözlemdir",
        sub: "Kesinlik yerine sınanabilir ve güncellenebilir güven düzeyi yeterlidir.",
        effects: { epistemology: 6 },
        axioms: ["skeptical_humility"]
      }
    ];
  }

  // 3. Personal identity / memory / continuity of self
  if (/(hafıza|kimlik|özdeşlik|aynı kişi|benlik)|(?:^|[^\p{L}])(?:anı(?!\p{L})|anılar)/u.test(q)) {
    return [
      {
        id: "strat_id_a",
        label: "Evet; anıların ve bilinç sürekliliğinin korunması kişiyi aynı kişi yapan temel bağdır",
        sub: "Psikolojik süreklilik koparsa aynı benlikten söz etmek güçleşir.",
        effects: { ontology: 14, meaning: 10 },
        axioms: ["intrinsic_purpose"]
      },
      {
        id: "strat_id_b",
        label: "Hayır; anılar değişse de beden ve yaşam öyküsünün sürekliliği kimliği ayakta tutar",
        sub: "Kimlik yalnızca hatırlanan anılara indirgenemez.",
        effects: { ontology: -10, epistemology: -10 },
        axioms: ["senses_anchor_truth"]
      },
      {
        id: "strat_id_c",
        label: "Kişisel kimlik sabit bir öz değil; zaman içinde yenilenen bir ilişkiler bütünüdür",
        sub: "Aynılık mutlak değil, dereceli ve bağlamsal bir sürekliliktir.",
        effects: { ontology: -14, meaning: -10 },
        axioms: ["constructed_meaning"]
      }
    ];
  }

  // 4. Honesty / harm / ethics / duty vs consequence
  if (/(dürüst|yalan|gerçeği sakla|zarar|ahlak|erdem|ödev|ilke.*sonuç|sonuç.*ilke)/.test(q)) {
    return [
      {
        id: "strat_eth_a",
        label: "İlke esastır; sonuç ne olursa olsun dürüstlük ve ödevden sapılmamalıdır",
        sub: "Koşullara göre esneyen bir ahlak ilkesi güvenilirliğini yitirir.",
        effects: { ethics: 18 },
        axioms: ["universal_moral_law"]
      },
      {
        id: "strat_eth_b",
        label: "Somut zararı önlemek ve insanı korumak soyut bir kurala bağlılıktan önceliklidir",
        sub: "Ahlaki yargı, eylemin gerçek yaşamda doğurduğu sonuçlara bakmalıdır.",
        effects: { ethics: -18 },
        axioms: ["outcome_justifies_means"]
      },
      {
        id: "strat_eth_c",
        label: "Genel ilke korunmalı, ancak ağır zarar riski doğuran istisnalarda bağlam gözetilmelidir",
        sub: "İlke ile merhamet arasındaki denge duruma göre gerekçelendirilmelidir.",
        effects: { ethics: 4, society: 8 },
        axioms: ["virtue_is_knowledge"]
      }
    ];
  }

  // 5. Freedom / determinism / autonomy / responsibility
  if (/(özgür|irade|belirlenim|zorunlu.*seçim|sorumluluk|özerk)/.test(q)) {
    return [
      {
        id: "strat_ag_a",
        label: "Dış koşullar ne olursa olsun insanın seçiminde kendi iradesi belirleyicidir",
        sub: "Sorumluluk, başka türlü seçebilme özgürlüğünü gerektirir.",
        effects: { agency: 18 },
        axioms: ["radical_freedom"]
      },
      {
        id: "strat_ag_b",
        label: "Seçimlerimiz büyük ölçüde geçmiş nedenlerin ve çevresel koşulların ürünüdür",
        sub: "Nedensellik zincirinden tamamen bağımsız bir irade varsayılamaz.",
        effects: { agency: -18 },
        axioms: ["causal_determinism"]
      },
      {
        id: "strat_ag_c",
        label: "Koşullar sınır çizer, ancak bu sınırlar içinde bilinçli tercih alanı hâlâ vardır",
        sub: "Özgürlük mutlak kopuş değil, nedenleri anlayarak seçim yapabilmektir.",
        effects: { agency: 6 },
        axioms: ["virtue_is_knowledge"]
      }
    ];
  }

  // 6. Justice / society / equality / individual
  if (/(adalet|eşitlik|toplum|birey|devlet|yasa|ortak iyi)/.test(q)) {
    return [
      {
        id: "strat_soc_a",
        label: "Ortak iyi ve toplumsal düzen, bireysel tercihlerin önünde gelmelidir",
        sub: "Adil bir topluluk olmadan bireysel özgürlük kalıcı olamaz.",
        effects: { society: 18 },
        axioms: ["collective_priority"]
      },
      {
        id: "strat_soc_b",
        label: "Bireyin temel hak ve özerkliği çoğunluğun yararına feda edilemez",
        sub: "Adalet önce tek tek insanların dokunulmaz sınırlarını korur.",
        effects: { society: -18 },
        axioms: ["individual_autonomy"]
      },
      {
        id: "strat_soc_c",
        label: "Adalet, bireysel haklarla toplumsal sorumluluk arasında dengeli bir ölçüt gerektirir",
        sub: "Ne birey ne de toplum tek başına mutlak ölçüt sayılabilir.",
        effects: { society: 4, ethics: 10 },
        axioms: ["universal_moral_law"]
      }
    ];
  }

  // 7. Contradiction / scope / exception / counterexample / general Socratic probe
  if (stType.includes("contradiction") || stType.includes("elenchus") || /(çeliş|gerilim|birlikte.*geçerli)/.test(q)) {
    return [
      {
        id: "strat_con_a",
        label: "İlk ilkeyi koruyor, ikinci ifadeyi belirli bir bağlamla sınırlandırıyorum",
        sub: "İki görüş farklı koşullar için geçerli olduğundan çelişki ortadan kalkar.",
        effects: { epistemology: 12 },
        axioms: ["virtue_is_knowledge"]
      },
      {
        id: "strat_con_b",
        label: "Önceki genel kuralımı revize ediyor ve istisnayı kabul ediyorum",
        sub: "Yeni karşı-örnek ışığında kuralın kapsamını daraltmak daha tutarlı.",
        effects: { epistemology: 8, meaning: -4 },
        axioms: ["skeptical_humility"]
      },
      {
        id: "strat_con_c",
        label: "İki ilke arasında gerçek bir değer gerilimi var; hangisinin ağır basacağı duruma bağlı",
        sub: "Tek bir kural her çatışmayı önceden çözemez.",
        effects: { ethics: -6, society: 6 },
        axioms: ["constructed_meaning"]
      }
    ];
  }

  return [
    {
      id: "strat_gen_a",
      label: "Evet; bu ilkeyi genel bir ölçüt olarak savunuyorum",
      sub: "İstisnalar olsa bile temel ilke yön gösterici olarak korunmalıdır.",
      effects: { epistemology: 10, ethics: 8 },
      axioms: ["universal_moral_law"]
    },
    {
      id: "strat_gen_b",
      label: "Hayır; bu ilke bağlam ve somut koşullara göre sınırlandırılmalıdır",
      sub: "Tek bir mutlak kural yerine duruma özgü gerekçeler belirleyicidir.",
      effects: { epistemology: -8, ethics: -8 },
      axioms: ["senses_anchor_truth"]
    },
    {
      id: "strat_gen_c",
      label: "Bu ayrımı daha net tanımlamadan kesin bir yargıya varmak istemiyorum",
      sub: "Kavramların sınırını ve hangi koşullarda geçerli olduğunu netleştirmek gerekir.",
      effects: { epistemology: 6 },
      axioms: ["skeptical_humility"]
    }
  ];
}

export function requiresWrittenExample(questionText) {
  const question = String(questionText || "").toLocaleLowerCase("tr-TR");
  return /(?:karşı[-\s]örnek\s+(?:ne\s+olurdu|verebilir\s+misin)|bir\s+örnek\s+verebilir\s+misin)\s*[?.!]*\s*$/u.test(question);
}

export function buildAlignedStageTagForStrategy(stage, strategyMeta = {}) {
  const romans = ["I", "II", "III", "IV", "V", "VI", "VII"];
  const roman = romans[Math.max(0, (Number(stage) || 1) - 1)] || String(stage || 1);
  const stType = String(strategyMeta.strategyType || "").toLowerCase();
  if (stType.includes("contradiction") || stType.includes("elenchus")) {
    return `SORU ${roman} · ÇELİŞKİ VE KAPSAM SINAVI`;
  }
  if (stType.includes("knowledge_")) {
    return `SORU ${roman} · FELSEFİ İLKE SORGULAMASI`;
  }
  if (stType.includes("counterexample")) {
    return `SORU ${roman} · SINIR DURUM VE KARŞI-ÖRNEK`;
  }
  return `SORU ${roman} · KAVRAMSAL SORGULAMA`;
}

export function applySadeStrategyToDialogueNode(baseNode, strategyResult, options = {}) {
  const node = baseNode ? { ...baseNode } : {
    tag: "SORU · SOKRATİK SORGULAMA",
    reflection: "",
    elenchusBadge: null,
    question: "",
    context: null,
    options: []
  };

  const sel = strategyResult?.selected || null;
  if (!sel || !sel.questionText || !isActionableLiveStrategy(strategyResult, options)) {
    return {
      ...node,
      sadeStrategyMeta: null
    };
  }

  const originalQuestion = String(node.question || "").trim();
  const sadeQuestion = String(sel.questionText).trim();
  const sourceMode = options.sourceMode || "local";
  const geminiQuestionOverridden = sourceMode === "gemini" && Boolean(originalQuestion) && originalQuestion !== sadeQuestion;

  const sadeStrategyMeta = {
    turnId: options.turnId || strategyResult.trace?.dialogueTurnId || "",
    stage: options.stage ?? null,
    questionId: sel.questionId,
    strategyType: sel.strategyType,
    strategyLabelTr: sel.strategyLabelTr || sel.strategyType,
    questionText: sadeQuestion,
    rationale: sel.rationale || "",
    plainUserExplanationTr: sel.plainUserExplanationTr || "",
    groundingRefs: Array.isArray(sel.groundingRefs) ? structuredClone(sel.groundingRefs) : [],
    targetPropositionIds: Array.isArray(sel.targetPropositionIds) ? [...sel.targetPropositionIds] : [],
    targetArgumentId: sel.targetArgumentId || null,
    targetFindingIds: Array.isArray(sel.targetFindingIds) ? [...sel.targetFindingIds] : [],
    rankingScore: sel.rankingScore ?? null,
    traceId: strategyResult.trace?.traceId || "",
    traceVerified: Boolean(strategyResult.traceVerified),
    revisionId: options.revisionId ?? strategyResult.trace?.reasoningSnapshotRevision ?? 0,
    sourceMode,
    geminiQuestionOverridden
  };

  const questionChanged = Boolean(sadeQuestion) && sadeQuestion !== originalQuestion;
  const alignedOptions = questionChanged
    ? (Array.isArray(sel.options) && sel.options.length >= 2
        ? sel.options
        : buildAlignedOptionsForStrategyQuestion(sadeQuestion, {
            strategyType: sel.strategyType,
            stage: options.stage
          }))
    : node.options;
  const alignedTag = questionChanged
    ? buildAlignedStageTagForStrategy(options.stage, sel)
    : node.tag;
  const alignedContext = questionChanged
    ? (sel.plainUserExplanationTr || "Bu soru, önceki yanıtındaki temel ilkeyi ve dayanağını doğrudan sınamak için oluşturuldu.")
    : (node.context || sel.plainUserExplanationTr || null);

  return {
    ...node,
    tag: alignedTag,
    question: sadeQuestion,
    context: alignedContext,
    options: alignedOptions,
    sadeStrategyMeta
  };
}
