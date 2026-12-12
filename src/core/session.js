import { acceptDraft, MAX_ACCEPTED, RELATIONS, SCHEMA_VERSION, normalizeWhitespace } from "./model.js";
export { MAX_ACCEPTED };
import { buildGraph, buildMultiLogicGraph } from "./graph.js";
import { runReasoningRouter } from "../reasoning/router.js";
import { AST, validateAst } from "../reasoning/ast.js";
import { buildFormalAstCandidate } from "../semantic/semantic-to-ast.js";
import { createFuzzyWorkspace } from "../reasoning/fuzzy/router-adapter.js";
import { analyzeArgumentation } from "../argumentation/index.js";
import { createDialogueStrategyState, selectSocraticStrategy } from "../strategy/index.js";
import { createStrategyTraceSequence } from "../strategy/trace.js";

/**
 * Sprint 03.5 Pre-flight 3.3 — All semantic fields whose modification alters logical meaning
 * and MUST invalidate prior formal AST confirmation unless explicitly re-confirmed by the user.
 */
export const AST_AFFECTING_SEMANTIC_FIELDS = Object.freeze([
  "subject",
  "predicate",
  "object",
  "arguments",
  "quantifier",
  "polarity",
  "negationScope",
  "modality",
  "semanticCategory",
  "conditions",
  "exceptions",
  "temporalContext",
  "situationalContext",
  "attribution",
  "speaker",
  "epistemicStatus",
  "atom",
  "kind"
]);

function semanticFieldChanged(prevVal, nextVal) {
  if (Array.isArray(prevVal) || Array.isArray(nextVal)) {
    const a = Array.isArray(prevVal) ? prevVal : [];
    const b = Array.isArray(nextVal) ? nextVal : [];
    if (a.length !== b.length) return true;
    return a.some((v, i) => v !== b[i]);
  }
  return prevVal !== nextVal;
}

// Session implementation of the boundary a future D1 repository can load/save.
export function createSession() {
  let sequence = 0;
  const records = new Map();
  let relations = [];
  let rejected = [];
  const fuzzyWorkspace = createFuzzyWorkspace();
  const strategyState = createDialogueStrategyState();
  let strategyTraceSequence = createStrategyTraceSequence(0);

  return {
    accept(draft, source, origin, replaceId) {
      const previous = replaceId ? records.get(replaceId) : null;
      if (replaceId && !previous) throw new Error("Önerme artık oturumda bulunmuyor.");
      if (!previous && records.size >= MAX_ACCEPTED) throw new Error("Oturumda en fazla 24 önerme tutulabilir.");
      const id = previous?.id || `p${sequence + 1}`;
      const nextRevision = previous ? previous.revision + 1 : 1;
      const record = acceptDraft(draft, source, id, origin, nextRevision);
      record.sourceText = normalizeWhitespace(source || draft?.sourceText || record.quote);
      if (draft && typeof draft.stage === "number") record.stage = draft.stage;
      if (draft && typeof draft.stageLabel === "string") record.stageLabel = draft.stageLabel;
      let candidateAst = draft && draft.ast && typeof draft.ast === "object" ? draft.ast : null;
      if (!candidateAst && draft && draft.confirmFormalAst && draft.formalAstCandidate?.ast) {
        candidateAst = draft.formalAstCandidate.ast;
      }
      if (candidateAst) {
        const astCheck = validateAst(candidateAst, {
          context: { scope: record.scope || "genel", modality: record.modality || "descriptive" }
        });
        if (!astCheck.valid) {
          throw new Error(`Geçersiz biçimsel AST yapısı: ${astCheck.errors.join(", ")}`);
        }
        record.ast = structuredClone(candidateAst);
        record.formalAstConfirmed = true;
        if (record.scope === "belirsiz" && ["Universal", "DefeasibleRule", "Normative"].includes(candidateAst.type)) {
          record.scope = "genel";
        }
      }
      if (draft && draft.formalAstCandidate && typeof draft.formalAstCandidate === "object") {
        record.formalAstCandidate = structuredClone(draft.formalAstCandidate);
      }
      if (draft && draft.astReconfirmationRequired === true && !candidateAst) {
        record.ast = null;
        record.astReconfirmationRequired = true;
        record.formalAstConfirmed = false;
        if (Array.isArray(draft.astInvalidatedFields)) {
          record.astInvalidatedFields = [...draft.astInvalidatedFields];
        }
      } else if (candidateAst) {
        record.astReconfirmationRequired = false;
      }
      if (draft && (draft.defeasible || (draft.confirmFormalAst && draft.formalAstCandidate?.logicType === "defeasible"))) {
        record.defeasible = true;
      }
      if (draft && draft.fuzzyCandidate && typeof draft.fuzzyCandidate === "object") {
        record.fuzzyCandidate = structuredClone(draft.fuzzyCandidate);
        if (draft.fuzzyCandidate.isFuzzyCandidate && !previous) {
          fuzzyWorkspace.registerNaturalLanguageFuzzyCandidate(draft.fuzzyCandidate, {
            propositionId: id,
            propositionRevision: nextRevision,
            sourceText: record.quote || draft.quote || "",
            contextId: record.situationalContext || record.scope || "genel"
          });
        }
      }
      if (!previous) sequence++;
      records.set(id, record);
      return record;
    },
    acceptMany(items) {
      if (!Array.isArray(items) || items.length === 0) return [];
      const newCount = items.filter(it => !it?.replaceId).length;
      if (records.size + newCount > MAX_ACCEPTED) {
        throw new Error(`Oturumda en fazla ${MAX_ACCEPTED} önerme tutulabilir.`);
      }
      const before = this.snapshot();
      const accepted = [];
      try {
        for (const item of items) {
          if (!item || typeof item !== "object") {
            throw new TypeError("Geçersiz önerme taslağı.");
          }
          const rec = this.accept(item.draft, item.source, item.origin, item.replaceId);
          accepted.push(rec);
        }
        return accepted;
      } catch (err) {
        this.restore(before);
        throw err;
      }
    },
    revise(id, patch = {}) {
      const previous = records.get(id);
      if (!previous) throw new Error("Revize edilecek önerme oturumda bulunamadı.");

      const nextModality = patch.modality !== undefined ? patch.modality : previous.modality;
      const nextNegated = patch.negated !== undefined ? Boolean(patch.negated) : previous.negated;
      const nextKind = patch.kind !== undefined ? patch.kind : previous.kind;

      // Keep semanticCategory & speechAct consistent when modality changes
      const basicModalityCategories = new Set(["descriptive_assertion", "normative_obligation", "evaluative_judgment"]);
      const basicSpeechActs = new Set(["assertion", "norm", "evaluation"]);
      let nextSemanticCategory = patch.semanticCategory !== undefined ? patch.semanticCategory : previous.semanticCategory;
      let nextSpeechAct = patch.speechAct !== undefined ? patch.speechAct : previous.speechAct;
      if (patch.modality !== undefined && patch.modality !== previous.modality) {
        if (patch.semanticCategory === undefined && basicModalityCategories.has(previous.semanticCategory)) {
          nextSemanticCategory = nextModality === "normative"
            ? "normative_obligation"
            : (nextModality === "evaluative" ? "evaluative_judgment" : "descriptive_assertion");
        }
        if (patch.speechAct === undefined && basicSpeechActs.has(previous.speechAct)) {
          nextSpeechAct = nextModality === "normative"
            ? "norm"
            : (nextModality === "evaluative" ? "evaluation" : "assertion");
        }
      }

      // Keep polarity & negationScope consistent when negated changes
      let nextPolarity = patch.polarity !== undefined ? patch.polarity : previous.polarity;
      let nextNegationScope = patch.negationScope !== undefined ? patch.negationScope : previous.negationScope;
      if (patch.negated !== undefined && Boolean(patch.negated) !== Boolean(previous.negated)) {
        if (patch.polarity === undefined && nextKind !== "unformalized") {
          nextPolarity = nextNegated ? "negative" : "affirmative";
        }
        if (patch.negationScope === undefined && (previous.negationScope === "none" || previous.negationScope === "predicate")) {
          nextNegationScope = nextNegated ? "predicate" : "none";
        }
      }

      const merged = {
        quote: previous.quote,
        sourceText: previous.sourceText || previous.quote,
        statement: patch.statement !== undefined ? patch.statement : previous.statement,
        subject: patch.subject !== undefined ? patch.subject : previous.subject,
        predicate: patch.predicate !== undefined ? patch.predicate : previous.predicate,
        object: patch.object !== undefined ? patch.object : previous.object,
        arguments: patch.arguments !== undefined ? patch.arguments : previous.arguments,
        concept: patch.concept !== undefined ? patch.concept : previous.concept,
        modality: nextModality,
        semanticCategory: nextSemanticCategory,
        polarity: nextPolarity,
        negationScope: nextNegationScope,
        quantifier: patch.quantifier !== undefined ? patch.quantifier : previous.quantifier,
        temporalContext: patch.temporalContext !== undefined ? patch.temporalContext : previous.temporalContext,
        situationalContext: patch.situationalContext !== undefined ? patch.situationalContext : previous.situationalContext,
        scope: patch.scope !== undefined ? patch.scope : previous.scope,
        speaker: patch.speaker !== undefined ? patch.speaker : previous.speaker,
        attribution: patch.attribution !== undefined ? patch.attribution : previous.attribution,
        epistemicStatus: patch.epistemicStatus !== undefined ? patch.epistemicStatus : previous.epistemicStatus,
        speechAct: nextSpeechAct,
        kind: nextKind,
        atom: patch.atom !== undefined ? patch.atom : previous.atom,
        negated: nextNegated,
        conditions: patch.conditions !== undefined ? patch.conditions : previous.conditions,
        exceptions: patch.exceptions !== undefined ? patch.exceptions : previous.exceptions,
        reasons: patch.reasons !== undefined ? patch.reasons : previous.reasons,
        values: patch.values !== undefined ? patch.values : previous.values,
        formalizationStatus: patch.formalizationStatus !== undefined ? patch.formalizationStatus : previous.formalizationStatus,
        formalizationReason: patch.formalizationReason !== undefined ? patch.formalizationReason : previous.formalizationReason,
        relationCandidates: patch.relationCandidates !== undefined ? patch.relationCandidates : previous.relationCandidates,
        stage: previous.stage,
        stageLabel: previous.stageLabel,
        defeasible: patch.defeasible !== undefined ? Boolean(patch.defeasible) : Boolean(previous.defeasible)
      };

      // Sprint 03.5 Pre-flight 3.3 — Full AST Revision Integrity across all 16 semantic fields
      const explicitSemanticChanges = AST_AFFECTING_SEMANTIC_FIELDS.filter(
        field => patch[field] !== undefined && semanticFieldChanged(previous[field], merged[field])
      );

      if (patch.ast === null) {
        merged.ast = null;
        merged.formalAstConfirmed = false;
        merged.astReconfirmationRequired = false;
      } else if (patch.ast && typeof patch.ast === "object") {
        merged.ast = patch.ast;
        merged.confirmFormalAst = true;
      } else if (previous.ast && typeof previous.ast === "object") {
        const onlyDirectNegationFlip =
          explicitSemanticChanges.length === 0 &&
          patch.negated !== undefined &&
          Boolean(patch.negated) !== Boolean(previous.negated) &&
          ["Proposition", "Predicate", "Negation"].includes(previous.ast.type);

        if (explicitSemanticChanges.length === 0 && !onlyDirectNegationFlip) {
          merged.ast = structuredClone(previous.ast);
        } else if (onlyDirectNegationFlip) {
          merged.ast = previous.ast.type === "Negation"
            ? structuredClone(previous.ast.operand)
            : AST.not(structuredClone(previous.ast));
        } else {
          const rebuilt = buildFormalAstCandidate(merged, merged.sourceText);
          merged.formalAstCandidate = rebuilt || null;
          if (patch.confirmFormalAst === true && rebuilt && rebuilt.ast) {
            merged.ast = rebuilt.ast;
            merged.confirmFormalAst = true;
            if (rebuilt.logicType === "defeasible") merged.defeasible = true;
          } else {
            merged.ast = null;
            merged.formalAstConfirmed = false;
            merged.astReconfirmationRequired = true;
            merged.astInvalidatedFields = explicitSemanticChanges;
          }
        }
      } else if (explicitSemanticChanges.length > 0) {
        const rebuilt = buildFormalAstCandidate(merged, merged.sourceText);
        if (rebuilt) merged.formalAstCandidate = rebuilt;
        if (patch.confirmFormalAst === true && rebuilt && rebuilt.ast) {
          merged.ast = rebuilt.ast;
          merged.confirmFormalAst = true;
        }
      }

      // Ground against original full sourceText so sourceSpan is preserved accurately across revisions
      const updated = this.accept(merged, previous.sourceText || previous.quote, previous.origin, id);
      strategyState.invalidateOnRevision();
      if (typeof fuzzyWorkspace.invalidateForProposition === "function") {
        fuzzyWorkspace.invalidateForProposition(id, { reason: "proposition_revised", revision: updated.revision });
      }
      return updated;
    },
    reject(draft, reason = "user_rejected") {
      if (rejected.length >= 48) rejected.shift();
      const entry = {
        quote: draft && typeof draft.quote === "string" ? draft.quote : "",
        reason,
        status: "rejected",
        timestamp: Date.now()
      };
      rejected.push(entry);
      return entry;
    },
    get(id) {
      const item = records.get(id);
      return item ? structuredClone(item) : null;
    },
    list() {
      return [...records.values()].map(item => structuredClone(item));
    },
    remove(id) {
      records.delete(id);
      relations = relations.filter(edge => edge.source !== id && edge.target !== id);
      strategyState.invalidateOnRevision();
      if (typeof fuzzyWorkspace.invalidateForProposition === "function") {
        fuzzyWorkspace.invalidateForProposition(id, { reason: "proposition_removed", removeDependents: true });
      }
    },
    relate(source, target, relation) {
      if (source === target || !records.has(source) || !records.has(target) || !RELATIONS.includes(relation)) {
        throw new Error("İlişki için iki farklı doğrulanmış önerme seç.");
      }
      if (relations.some(edge => edge.source === source && edge.target === target && edge.relation === relation)) return;
      if (relations.length >= 48) throw new Error("Oturumda en fazla 48 kullanıcı ilişkisi kurulabilir.");
      relations.push({ source, target, relation });
    },
    unrelate(source, target, relation) {
      relations = relations.filter(edge => edge.source !== source || edge.target !== target || edge.relation !== relation);
    },
    snapshot() {
      return structuredClone({
        version: SCHEMA_VERSION,
        sequence,
        propositions: [...records.values()],
        relations,
        rejected,
        fuzzyState: fuzzyWorkspace.snapshot(),
        strategyState: strategyState.snapshot()
      });
    },
    restore(snap) {
      sequence = 0;
      records.clear();
      relations = [];
      rejected = [];
      if (!snap || typeof snap !== "object") return;
      const props = Array.isArray(snap.propositions) ? snap.propositions : [];
      for (const item of props) {
        if (!item || typeof item.id !== "string") continue;
        records.set(item.id, structuredClone(item));
        const num = Number.parseInt(item.id.replace(/^p/, ""), 10);
        if (Number.isFinite(num) && num > sequence) sequence = num;
      }
      if (Number.isInteger(snap.sequence) && snap.sequence > sequence) {
        sequence = snap.sequence;
      }
      const rels = Array.isArray(snap.relations) ? snap.relations : [];
      for (const edge of rels) {
        if (edge && records.has(edge.source) && records.has(edge.target) && RELATIONS.includes(edge.relation)) {
          relations.push({ source: edge.source, target: edge.target, relation: edge.relation });
        }
      }
      if (Array.isArray(snap.rejected)) {
        rejected = structuredClone(snap.rejected.slice(-48));
      }
      fuzzyWorkspace.restore(snap.fuzzyState || null);
      strategyState.restore(snap.strategyState || null);
    },
    graph() { return buildGraph([...records.values()], relations); },
    fuzzy: fuzzyWorkspace,
    strategyState,
    analyzeArguments(rawText = "") {
      if (rawText) {
        return analyzeArgumentation({ text: rawText, userConfirmed: false });
      }
      const props = this.list();
      return analyzeArgumentation({ propositions: props, userConfirmed: true });
    },
    selectStrategy(options = {}) {
      const reasoning = this.reason();
      const props = this.list();
      const argumentation = options.argumentation || this.analyzeArguments(options.rawText || "");
      const fState = fuzzyWorkspace.getState();
      const mergedFuzzy = {
        ...(reasoning.fuzzy || {}),
        concepts: fState.concepts || [],
        observations: fState.observations || [],
        pendingCandidates: typeof fuzzyWorkspace.listCandidates === "function" ? fuzzyWorkspace.listCandidates() : (fState.pendingCandidates || [])
      };
      return selectSocraticStrategy({
        argumentation,
        reasoning,
        fuzzy: mergedFuzzy,
        propositions: props,
        dialogueState: strategyState.getState(),
        activeTopic: options.activeTopic || strategyState.getState().activeTopic,
        userRequestedTermination: Boolean(options.userRequestedTermination),
        userWantsToEndDialogue: Boolean(options.userWantsToEndDialogue),
        userMessage: options.userMessage || "",
        dialogueTurnId: options.dialogueTurnId || `turn_${props.length}`,
        reasoningSnapshotRevision: fuzzyWorkspace.getState().revision + strategyState.getRevision(),
        includeSynthesisCandidate: Boolean(options.includeSynthesisCandidate),
        traceSequence: options.traceSequence || strategyTraceSequence
      });
    },
    reason(options = {}) {
      const fState = options.fuzzyState || fuzzyWorkspace.getState();
      return runReasoningRouter([...records.values()], { ...options, fuzzyState: fState });
    },
    multiLogicGraph(options = {}) {
      const fState = options.fuzzyState || fuzzyWorkspace.getState();
      return buildMultiLogicGraph([...records.values()], relations, { ...options, fuzzyState: fState });
    },
    clear() { sequence = 0; records.clear(); relations = []; rejected = []; fuzzyWorkspace.clear(); strategyState.clear(); strategyTraceSequence = createStrategyTraceSequence(0); }
  };
}
