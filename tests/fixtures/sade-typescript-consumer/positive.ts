/**
 * Positive TypeScript Consumer Contract Verification (Phase 5E)
 * Verifies all primary SADE public API types under strict mode.
 */
import {
  SADE_PUBLIC_API_VERSION,
  SCHEMA_VERSION,
  SEMANTIC_SCHEMA_VERSION,
  MAX_ACCEPTED,
  AST_AFFECTING_SEMANTIC_FIELDS,
  MODALITIES,
  KINDS,
  RELATIONS,
  EPISTEMIC_STATUSES,
  FORMALIZATION_STATUSES,
  createSession,
  validateDraft,
  splitIntoClaims,
  buildPropositionDraft,
  buildClaimDrafts,
  validateAndGroundSemanticOutput,
  AST,
  validateAst,
  formatAst,
  OPERATOR_SUPPORT_MATRIX,
  COMPUTATIONAL_LIMITS,
  runReasoningRouter,
  evaluateQuery,
  listReasoningModules,
  registerReasoningModule,
  createReasoningRegistry,
  classifyProblemType,
  verifyProofTrace,
  createProofSequence,
  explainProofTr,
  buildTmsState,
  FUZZY_SCHEMA_VERSION,
  FUZZY_LIMITS,
  FUZZY_PROVENANCE_TYPES,
  FUZZY_REPLAY_CAVEAT_TR,
  createFuzzyWorkspace,
  evaluateMembership,
  runFuzzyInference,
  verifyFuzzyTraceReplay,
  createFuzzyTraceSequence,
  ARGUMENTATION_SCHEMA_VERSION,
  analyzeArgumentation,
  STRATEGY_SCHEMA_VERSION,
  STRATEGY_POLICY_VERSION,
  createDialogueStrategyState,
  selectSocraticStrategy,
  verifyStrategyTraceReplay,
  createStrategyTraceSequence,
  type FormalAstNode,
  type PropositionDraftInput,
  type QueryStatus,
  type SadeSession,
  type SessionSnapshot
} from "@sade-local-rc/core";

// 1. Version and schema constants
export const apiVersion: "0.1.0-rc.1" = SADE_PUBLIC_API_VERSION;
export const schemaMeta = {
  schema: SCHEMA_VERSION,
  semantic: SEMANTIC_SCHEMA_VERSION,
  maxAccepted: MAX_ACCEPTED,
  astFields: AST_AFFECTING_SEMANTIC_FIELDS,
  modalities: MODALITIES,
  kinds: KINDS,
  relations: RELATIONS,
  epistemic: EPISTEMIC_STATUSES,
  formalization: FORMALIZATION_STATUSES,
  operators: OPERATOR_SUPPORT_MATRIX,
  limits: COMPUTATIONAL_LIMITS
};

// 2. Discriminated Union AST construction & formatting
const propNode: FormalAstNode = AST.prop("seffaflik");
const ruleNode: FormalAstNode = AST.implies(AST.prop("seffaflik"), AST.prop("guven"));
const normNode: FormalAstNode = AST.norm("O", AST.prop("hesap_verebilirlik"), { agent: "kurum" });
const defNode: FormalAstNode = AST.defeasible(AST.prop("kural"), AST.prop("sonuc"), [AST.prop("istisna")]);
export const astValid = validateAst(ruleNode, { context: { scope: "kamusal_etik", modality: "descriptive" } });
export const astText: string = formatAst(normNode) + formatAst(defNode);

// 3. Local semantic draft boundary (candidate-only)
export const claims: string[] = splitIntoClaims("Şeffaflık önemlidir. Güven zamanla oluşur.");
export const singleDraft = buildPropositionDraft("Şeffaflık hesap verebilirliği sağlar.");
export const manyDrafts = buildClaimDrafts("Şeffaflık önemlidir.");
export const semanticCheck = validateAndGroundSemanticOutput({ claims: [singleDraft] }, "Şeffaflık hesap verebilirliği sağlar.");

// 4. Session lifecycle, explicit acceptance, formal inference, proof replay & TMS
const session: SadeSession = createSession();
const p1Draft: PropositionDraftInput = {
  kind: "literal",
  atom: "seffaflik",
  statement: "Şeffaflık vardır.",
  quote: "Şeffaflık vardır.",
  negated: false,
  modality: "descriptive",
  scope: "kamusal_etik",
  ast: propNode
};
const validated = validateDraft(p1Draft, "Şeffaflık vardır.");
const p1 = session.accept(p1Draft, "Şeffaflık vardır.", "user");
const p2 = session.accept(
  {
    kind: "rule",
    atom: "guven",
    conditions: ["seffaflik"],
    statement: "Şeffaflık varsa güven oluşur.",
    quote: "Şeffaflık varsa güven oluşur.",
    negated: false,
    modality: "descriptive",
    scope: "kamusal_etik",
    ast: ruleNode
  },
  "Şeffaflık varsa güven oluşur.",
  "user"
);
session.relate(p1.id, p2.id, "supports");

const registry = createReasoningRegistry();
const proofSeq = createProofSequence(0);
const routerResult = runReasoningRouter(session.list(), {
  extensionRegistry: registry,
  proofSequence: proofSeq
});
const problemType: string = classifyProblemType(session.list());
const modules: string[] = listReasoningModules({ extensionRegistry: registry });
const query = evaluateQuery(routerResult, AST.prop("guven"), { scope: "kamusal_etik", modality: "descriptive" });
const status: QueryStatus = query.status;

const recordMap = new Map([...session.list().map((r) => [r.id, r] as const)]);
const proof0 = routerResult.proofs[0];
const replay = proof0 ? verifyProofTrace(proof0, recordMap, AST.prop("guven")) : { verified: false };
const explanation = proof0 ? explainProofTr(proof0) : "";
const tms = buildTmsState(session.list(), routerResult.derived, routerResult.proofs);
const retracted = tms.retractPremises([p1.id]);

// 5. Snapshot & atomic restore with untrusted `unknown` JSON payload
const snap: SessionSnapshot = session.snapshot();
const parsedUnknown: unknown = JSON.parse(JSON.stringify(snap));
const restored = createSession();
restored.restore(parsedUnknown);

// 6. Experimental Fuzzy, Argumentation & Strategy surfaces
const fuzzyWs = createFuzzyWorkspace();
const fuzzySeq = createFuzzyTraceSequence(0);
const membership = evaluateMembership(0.5, { type: "triangular", params: [0, 0.5, 1] });
const fuzzyRes = runFuzzyInference({ rules: [] }, { traceSequence: fuzzySeq });
const fuzzyReplay = verifyFuzzyTraceReplay(fuzzyRes.trace, (s) => runFuzzyInference(s));

const argRes = analyzeArgumentation({ propositions: session.list(), relations: snap.relations });
const stratState = createDialogueStrategyState();
const stratSeq = createStrategyTraceSequence(0);
const stratRes = selectSocraticStrategy({ argumentation: argRes, reasoning: routerResult, state: stratState, traceSequence: stratSeq });
const stratReplay = verifyStrategyTraceReplay(stratRes.trace, (i) => selectSocraticStrategy(i));

export const verificationSummary = {
  validated,
  problemType,
  modules,
  status,
  replay,
  explanation,
  retracted,
  fuzzyMeta: [FUZZY_SCHEMA_VERSION, FUZZY_LIMITS, FUZZY_PROVENANCE_TYPES, FUZZY_REPLAY_CAVEAT_TR, fuzzyWs, membership, fuzzyReplay],
  argMeta: [ARGUMENTATION_SCHEMA_VERSION, argRes],
  strategyMeta: [STRATEGY_SCHEMA_VERSION, STRATEGY_POLICY_VERSION, stratReplay],
  registerRef: registerReasoningModule
};
