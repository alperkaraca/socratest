/**
 * SADE — Independent Neuro-Symbolic Reasoning Engine Public API Type Definitions
 *
 * Project: SocraTest / SADE
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 *
 * Public API Version: 0.1.0-rc.2 (Pre-release / Release Candidate)
 *
 * Scientific Integrity Note:
 * Deterministic proof, fuzzy, and strategy replay verification confirms
 * computational integrity and tamper detection under identical inputs and rules;
 * it does not establish external empirical or philosophical truth.
 */

// ── Public API Version & Schema Constants ───────────────────────────────────

export declare const SADE_PUBLIC_API_VERSION: "0.1.0-rc.2";

export declare const SCHEMA_VERSION: 1;
export declare const SEMANTIC_SCHEMA_VERSION: 2;
export declare const MAX_ACCEPTED: 24;

export type Modality = "descriptive" | "normative" | "evaluative";
export type PropositionKind = "literal" | "rule" | "unformalized";
export type RelationType =
  | "supports"
  | "qualifies"
  | "depends_on"
  | "revises"
  | "exception_to"
  | "synthesizes";
export type EpistemicStatus =
  | "certain"
  | "uncertain"
  | "hypothetical"
  | "counterfactual"
  | "question"
  | "wish"
  | "attributed";
export type FormalizationStatus =
  | "formalized"
  | "unformalized_unsupported"
  | "unformalized_ambiguous"
  | "unformalized_attributed"
  | "unformalized_non_assertive";
export type Polarity = "affirmative" | "negative" | "uncertain";
export type SpeakerRole = "user" | "other" | "unspecified";
export type DeonticOperator = "O" | "F" | "Perm";

export declare const AST_AFFECTING_SEMANTIC_FIELDS: readonly string[];
export declare const MODALITIES: readonly Modality[];
export declare const KINDS: readonly PropositionKind[];
export declare const RELATIONS: readonly RelationType[];
export declare const EPISTEMIC_STATUSES: readonly EpistemicStatus[];
export declare const FORMALIZATION_STATUSES: readonly FormalizationStatus[];

// ── Formal AST (Discriminated Union) ────────────────────────────────────────

export interface PropositionAstNode {
  readonly type: "Proposition";
  readonly atom: string;
}

export interface ConstantAstNode {
  readonly type: "Constant";
  readonly name: string;
}

export interface VariableAstNode {
  readonly type: "Variable";
  readonly name: string;
}

export interface PredicateAstNode {
  readonly type: "Predicate";
  readonly name: string;
  readonly args: readonly FormalAstNode[];
}

export interface NegationAstNode {
  readonly type: "Negation";
  readonly operand: FormalAstNode;
}

export interface ConjunctionAstNode {
  readonly type: "Conjunction";
  readonly operands: readonly [FormalAstNode, FormalAstNode] | readonly FormalAstNode[];
}

export interface DisjunctionAstNode {
  readonly type: "Disjunction";
  readonly operands: readonly [FormalAstNode, FormalAstNode] | readonly FormalAstNode[];
}

export interface ImplicationAstNode {
  readonly type: "Implication";
  readonly antecedent: FormalAstNode;
  readonly consequent: FormalAstNode;
}

export interface UniversalAstNode {
  readonly type: "Universal";
  readonly variable: string;
  readonly body: FormalAstNode;
}

export interface ExistentialAstNode {
  readonly type: "Existential";
  readonly variable: string;
  readonly body: FormalAstNode;
}

export interface NormativeAstNode {
  readonly type: "Normative";
  readonly operator: DeonticOperator;
  readonly operand: FormalAstNode;
  readonly agent?: string;
  readonly condition?: FormalAstNode;
  readonly source?: string;
}

export interface DefeasibleRuleAstNode {
  readonly type: "DefeasibleRule";
  readonly antecedent: FormalAstNode;
  readonly consequent: FormalAstNode;
  readonly exceptions: readonly FormalAstNode[];
}

export interface ExceptionAstNode {
  readonly type: "Exception";
  readonly condition: FormalAstNode;
  readonly targetRuleId?: string;
}

export type FormalAstNode =
  | PropositionAstNode
  | ConstantAstNode
  | VariableAstNode
  | PredicateAstNode
  | NegationAstNode
  | ConjunctionAstNode
  | DisjunctionAstNode
  | ImplicationAstNode
  | UniversalAstNode
  | ExistentialAstNode
  | NormativeAstNode
  | DefeasibleRuleAstNode
  | ExceptionAstNode;

export interface NormativeAstMeta {
  agent?: string;
  condition?: FormalAstNode;
  source?: string;
}

export interface AstBuilders {
  readonly prop: (atom: string) => PropositionAstNode;
  readonly constant: (name: string) => ConstantAstNode;
  readonly variable: (name: string) => VariableAstNode;
  readonly pred: (name: string, args?: readonly FormalAstNode[]) => PredicateAstNode;
  readonly not: (operand: FormalAstNode) => NegationAstNode;
  readonly and: (left: FormalAstNode, right: FormalAstNode) => ConjunctionAstNode;
  readonly or: (left: FormalAstNode, right: FormalAstNode) => DisjunctionAstNode;
  readonly implies: (antecedent: FormalAstNode, consequent: FormalAstNode) => ImplicationAstNode;
  readonly forall: (variable: string, body: FormalAstNode) => UniversalAstNode;
  readonly exists: (variable: string, body: FormalAstNode) => ExistentialAstNode;
  readonly norm: (
    operator: DeonticOperator,
    operand: FormalAstNode,
    meta?: NormativeAstMeta
  ) => NormativeAstNode;
  readonly defeasible: (
    antecedent: FormalAstNode,
    consequent: FormalAstNode,
    exceptions?: readonly FormalAstNode[]
  ) => DefeasibleRuleAstNode;
  readonly exception: (condition: FormalAstNode, targetRuleId?: string) => ExceptionAstNode;
}

export declare const AST: Readonly<AstBuilders>;

export interface AstValidationOptions {
  context?: {
    scope: string;
    modality?: Modality;
  };
  maxDepth?: number;
}

export interface AstValidationResult {
  valid: boolean;
  errors: string[];
  warnings?: string[];
  depth?: number;
  nodeCount?: number;
}

export declare function validateAst(
  node: unknown,
  options?: AstValidationOptions
): AstValidationResult;

export declare function formatAst(node: FormalAstNode | null | undefined): string;

export declare const OPERATOR_SUPPORT_MATRIX: Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export interface ComputationalLimits {
  readonly MAX_PROPOSITIONS: number;
  readonly MAX_PREDICATES: number;
  readonly MAX_CONSTANTS: number;
  readonly MAX_PREDICATE_ARITY: number;
  readonly MAX_RULES: number;
  readonly MAX_DERIVATION_DEPTH: number;
  readonly MAX_PROOF_NODES: number;
  readonly MAX_INFERENCE_ITERATIONS: number;
  readonly MAX_AST_DEPTH: number;
  readonly MAX_FORMULA_SIZE: number;
  readonly MAX_GRAPH_SIZE: number;
  readonly MAX_REASONING_DURATION_MS: number;
  readonly [key: string]: number;
}

export declare const COMPUTATIONAL_LIMITS: Readonly<ComputationalLimits>;

// ── Proposition Drafts, Validation & Session ────────────────────────────────

export interface PropositionDraftBase {
  quote: string;
  statement: string;
  atom: string;
  kind: PropositionKind;
  negated: boolean;
  modality: Modality;
  scope?: string;
  situationalContext?: string;
  temporalContext?: string;
  polarity?: Polarity;
  negationScope?: string;
  quantifier?: string;
  speaker?: SpeakerRole;
  speechAct?: string;
  epistemicStatus?: EpistemicStatus | "committed";
  semanticCategory?: string;
  conditions?: string[];
  exceptions?: string[];
  reasons?: string[];
  values?: string[];
  formalizationStatus?: FormalizationStatus | "formalizable";
  ast?: FormalAstNode | null;
  astConfirmed?: boolean;
  confirmFormalAst?: boolean;
  formalAstCandidate?: {
    ast?: FormalAstNode;
    [key: string]: unknown;
  } | null;
  sourceText?: string;
  stage?: number;
  stageLabel?: string;
}

export interface LiteralDraftInput extends PropositionDraftBase {
  kind: "literal";
}

export interface RuleDraftInput extends PropositionDraftBase {
  kind: "rule";
  conditions: string[];
}

export interface UnformalizedDraftInput extends PropositionDraftBase {
  kind: "unformalized";
}

export type PropositionDraftInput =
  | LiteralDraftInput
  | RuleDraftInput
  | UnformalizedDraftInput;

export interface ValidatedDraft extends PropositionDraftBase {
  kind: PropositionKind;
  scope: string;
  conditions: string[];
  exceptions: string[];
  reasons: string[];
  values: string[];
  sourceSpan?: { start: number; end: number } | null;
}

export interface PropositionRecord extends ValidatedDraft {
  id: string;
  revision: number;
  status: "user_confirmed" | "derived" | string;
  origin?: string;
  formalAstConfirmed?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface RelationRecord {
  source: string;
  target: string;
  relation: RelationType;
}

export interface RejectedDraftRecord {
  quote: string;
  reason: string;
  status: "rejected";
  timestamp: number;
}

export declare function validateDraft(raw: PropositionDraftInput | unknown, source: string): ValidatedDraft;

export declare function splitIntoClaims(rawText: string): string[];
export declare function buildPropositionDraft(rawText: string): ValidatedDraft;
export declare function buildClaimDrafts(rawText: string): ValidatedDraft[];

export interface SemanticValidationResult {
  valid: boolean;
  provider?: string;
  drafts: ValidatedDraft[];
  rejected?: Array<Record<string, unknown>>;
  warnings?: string[];
  errors?: string[];
  summary?: string;
}

export declare function validateAndGroundSemanticOutput(
  rawOutput: unknown,
  sourceText: string,
  providerName?: string
): SemanticValidationResult;

// ── Proof Traces, TMS, Router & Query Evaluation ────────────────────────────

export interface ProofSequence {
  next(): string;
  peek(): number;
  reset(start?: number): void;
}

export interface ProofTrace {
  proofId: string;
  conclusionId: string;
  conclusionKey: string;
  conclusionFormula: string;
  premiseIds: string[];
  premiseRevisions: Record<string, number>;
  ruleName: string;
  ruleType: string;
  logicModule: string;
  substitutions: Record<string, unknown>;
  derivationDepth: number;
  context: {
    scope: string;
    modality: Modality;
    temporalContext: string;
    situationalContext: string;
  };
  assumptions: unknown[];
  exceptions: unknown[];
  status: string;
  invalidReason?: string;
  [key: string]: unknown;
}

export interface ProofReplayResult {
  verified: boolean;
  reason?: string;
  errors?: string[];
  proofId?: string;
  rule?: string;
}

export declare function createProofSequence(start?: number): ProofSequence;
export declare function verifyProofTrace(
  proof: ProofTrace | unknown,
  recordMap: Map<string, PropositionRecord | DerivedProposition>,
  conclusionAst: FormalAstNode
): ProofReplayResult;
export declare function explainProofTr(proof: ProofTrace): string;

export interface DerivedProposition {
  id: string;
  atom?: string;
  statement?: string;
  kind?: PropositionKind;
  negated?: boolean;
  modality?: Modality;
  scope?: string;
  ast: FormalAstNode;
  status?: string;
  proofIds?: string[];
  proof?: string[];
  ruleId?: string;
  logicModule?: string;
  derivationDepth?: number;
  derivationStatus?: string;
  revision?: number;
  [key: string]: unknown;
}

export interface ActiveDerivedProposition extends DerivedProposition {
  activeProofIds: string[];
  supportCount: number;
}

export interface RetractedDerivedProposition extends DerivedProposition {
  status: "retracted";
  retractionReason: "no_independent_grounded_support";
}

export interface TmsRetractionResult {
  grounded: Set<string>;
  activeDerived: ActiveDerivedProposition[];
  retractedDerived: RetractedDerivedProposition[];
  activeProofsByNode: Map<string, ProofTrace[]>;
}

/**
 * Truth Maintenance System state.
 * Note: `retractPremises` is a live function; therefore raw `TmsState` (and
 * `ReasoningRouterResult`) is `JSON.stringify`-safe (methods are omitted)
 * but NOT directly `structuredClone`-safe.
 */
export interface TmsState {
  cyclesDetected: string[][];
  justificationsByConclusion: Map<string, ProofTrace[]>;
  activeDerived: ActiveDerivedProposition[];
  retractedDerived: RetractedDerivedProposition[];
  retractPremises(
    retractedIds?: readonly string[],
    revisedRevisions?: Readonly<Record<string, number>>
  ): TmsRetractionResult;
}

export declare function buildTmsState(
  confirmedRecords: readonly PropositionRecord[],
  derivedRecords: readonly DerivedProposition[],
  proofs: readonly ProofTrace[]
): TmsState;

export type ReasoningModuleHandler = (
  records: readonly PropositionRecord[],
  context: Record<string, unknown>
) => Record<string, unknown>;

export interface ReasoningRegistry {
  register(name: string, handler: ReasoningModuleHandler): void;
  has(name: string): boolean;
  get(name: string): ReasoningModuleHandler | undefined;
  keys(): string[];
  list(): string[];
}

export declare function createReasoningRegistry(): ReasoningRegistry;
export declare function registerReasoningModule(name: string, handler: ReasoningModuleHandler): void;
export declare function listReasoningModules(options?: {
  extensionRegistry?: ReasoningRegistry | Map<string, ReasoningModuleHandler>;
}): string[];

export interface ReasoningRouterOptions {
  extensionRegistry?: ReasoningRegistry | Map<string, ReasoningModuleHandler>;
  proofSequence?: ProofSequence;
  fuzzyState?: Partial<FuzzyWorkspaceState> | null;
  limits?: Partial<ComputationalLimits>;
  [key: string]: unknown;
}

export type ReasoningStatus = "complete" | "resource_limit";
export type EvidenceState = "true_only" | "false_only" | "both" | "neither";

export interface ReasoningBudget {
  status: ReasoningStatus;
  exceeded: boolean;
  reason: string | null;
  iterations: number;
  proofNodes: number;
  elapsedMs: number;
  limits: ComputationalLimits;
  truncatedInput: boolean;
}

export interface EvidenceEntry {
  fullKey: string;
  scope: string;
  modality: Modality;
  formula: string;
  state: EvidenceState;
  positiveIds: string[];
  negativeIds: string[];
}

export interface ConfirmedReasoningRecord extends PropositionRecord {
  ast: FormalAstNode;
  status: "user_confirmed";
  routedModule: string;
  derivationDepth: 0;
}

export interface ReasoningRouterResult {
  status: ReasoningStatus;
  policy: "classical" | "contradiction_tolerant";
  budget: ReasoningBudget;
  modulesUsed: string[];
  confirmedRecords: ConfirmedReasoningRecord[];
  derived: ActiveDerivedProposition[];
  retracted: RetractedDerivedProposition[];
  defeated: Array<Record<string, unknown>>;
  conflictingDefaults: Array<Record<string, unknown>>;
  unresolvedExceptions: Array<Record<string, unknown>>;
  deonticFindings: Array<Record<string, unknown>>;
  contradictions: Array<{
    source: string;
    target: string;
    relation: "contradicts";
    formula: string;
    scope: string;
    modality: Modality;
    evidenceState: "both";
    affectedDerivedIds: string[];
    explanationTr: string;
  }>;
  evidenceTable: EvidenceEntry[];
  proofs: ProofTrace[];
  invalidProofs: ProofTrace[];
  proofVerifications: Array<{
    proofId: string;
    conclusionId: string;
    ruleName: string;
    verified: boolean;
    reason: string;
  }>;
  unverifiedDerived: RetractedDerivedProposition[];
  allProofsVerified: boolean;
  gatedSkips: Array<{ rule: string; reason: string; premises: string[] }>;
  arityConflicts: Array<{ recordId: string; predicate: string; expectedArity: number; actualArity: number }>;
  clarificationNeeded: Array<{ recordId: string; reason: string; messageTr: string }>;
  unsupported: Array<{ id: string; statement: string; reason: string; status: "unsupported" }>;
  validationErrors: Array<{ id: string; errors: string[] }>;
  cyclesDetected: string[][];
  tms: TmsState;
  fuzzy: FuzzyRouterResult | null;
  queryEvidenceState(queryAst: FormalAstNode, context?: QueryContext): EvidenceState;
}

export declare function runReasoningRouter(
  records?: readonly PropositionRecord[],
  options?: ReasoningRouterOptions
): ReasoningRouterResult;

export type QueryStatus = "entailed" | "contradicted" | "both" | "unknown" | "unsupported";

export interface QueryContext {
  scope?: string;
  modality?: Modality;
}

export type QueryResult =
  | { status: QueryStatus; reason: string }
  | { status: "entailed"; recordId: string; derivationStatus: string | undefined }
  | { status: "contradicted"; recordId: string };

export declare function evaluateQuery(
  routerResult: ReasoningRouterResult,
  queryAst: unknown,
  context?: QueryContext
): QueryResult;

export declare function classifyProblemType(records: readonly PropositionRecord[]): string;

// ── Fuzzy Reasoning (Experimental / Domain-Bounded) ─────────────────────────

export declare const FUZZY_SCHEMA_VERSION: 1;
export declare const FUZZY_REPLAY_CAVEAT_TR: string;
export declare const FUZZY_LIMITS: Readonly<Record<string, number>>;

export type FuzzyProvenanceType =
  | "user_confirmed"
  | "illustrative_example"
  | "hypothetical_model"
  | "system_default";

export declare const FUZZY_PROVENANCE_TYPES: readonly FuzzyProvenanceType[];

export interface FuzzyTraceSequence {
  next(): string;
  peek(): number;
  reset(start?: number): void;
}

export declare function createFuzzyTraceSequence(start?: number): FuzzyTraceSequence;

export interface FuzzyMembershipFunction {
  type: "triangular" | "trapezoidal" | "gaussian" | "singleton" | string;
  params: readonly number[];
}

export interface FuzzyMembershipResult {
  degree: number;
  valid?: boolean;
  [key: string]: unknown;
}

export declare function evaluateMembership(
  x: number,
  mf: FuzzyMembershipFunction
): number | FuzzyMembershipResult;

export interface FuzzyTrace {
  traceId: string;
  schemaVersion?: number;
  replaySnapshot?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FuzzyInferenceResult {
  outputs: Record<string, unknown>;
  trace: FuzzyTrace;
  warnings?: Array<Record<string, unknown> | string>;
  [key: string]: unknown;
}

export declare function runFuzzyInference(
  input: Record<string, unknown>,
  options?: { traceSequence?: FuzzyTraceSequence; [key: string]: unknown }
): FuzzyInferenceResult;

export interface FuzzyReplayResult {
  verified: boolean;
  reason?: string;
  diffs?: Array<Record<string, unknown>>;
  caveat?: string;
}

export declare function verifyFuzzyTraceReplay(
  trace: FuzzyTrace | unknown,
  executeInferenceFn: (snapshot: Record<string, unknown>) => FuzzyInferenceResult,
  tolerance?: number
): FuzzyReplayResult;

export interface FuzzyWorkspaceState extends Record<string, unknown> {
  schemaVersion: 1;
  revision: number;
  operatorFamily: string;
  defuzzificationMethod: string;
  concepts: Array<Record<string, unknown>>;
  sets: Array<Record<string, unknown>>;
  rules: Array<Record<string, unknown>>;
  observations: Array<Record<string, unknown>>;
  candidates: Array<Record<string, unknown>>;
}

export interface FuzzyRouterResult {
  module: "fuzzy";
  status: ReasoningStatus | "invalid";
  operatorFamily: string;
  evaluations: Array<Record<string, unknown>>;
  conflicts: Array<Record<string, unknown>>;
  candidates: Array<Record<string, unknown>>;
  pendingCandidates: Array<Record<string, unknown>>;
  followups: Array<Record<string, unknown>>;
  crispBridgeDerivatives: [];
  allTracesVerified: boolean;
}

export interface FuzzyWorkspace {
  getState(): FuzzyWorkspaceState;
  snapshot(): FuzzyWorkspaceState;
  restore(snap: unknown): void;
  clear(): void;
  [key: string]: unknown;
}

export declare function createFuzzyWorkspace(): FuzzyWorkspace;

// ── Argumentation & Socratic Strategy (Experimental / Domain-Bounded) ───────

export declare const ARGUMENTATION_SCHEMA_VERSION: 1;

export interface ArgumentationInput {
  text?: string;
  propositions?: readonly PropositionRecord[];
  relations?: readonly RelationRecord[];
  [key: string]: unknown;
}

export interface ArgumentationResult {
  schemaVersion: number;
  claims: Array<Record<string, unknown>>;
  premises: Array<Record<string, unknown>>;
  toulmin?: Record<string, unknown>;
  dung?: Record<string, unknown>;
  implicitAssumptions?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export declare function analyzeArgumentation(input?: ArgumentationInput): ArgumentationResult;

export declare const STRATEGY_SCHEMA_VERSION: 1;
export declare const STRATEGY_POLICY_VERSION: string;

export interface StrategyTraceSequence {
  next(): string;
  peek(): number;
  reset(start?: number): void;
}

export declare function createStrategyTraceSequence(start?: number): StrategyTraceSequence;

export interface DialogueStrategyState {
  snapshot(): Record<string, unknown>;
  restore(snap: unknown): void;
  clear?(): void;
  [key: string]: unknown;
}

export declare function createDialogueStrategyState(): DialogueStrategyState;

export interface StrategyTrace {
  traceId: string;
  schemaVersion?: number;
  policyVersion?: string;
  selectedStrategyId?: string;
  [key: string]: unknown;
}

export interface StrategySelectionResult {
  selected: Record<string, unknown> | null;
  candidates: Array<Record<string, unknown>>;
  trace: StrategyTrace;
  [key: string]: unknown;
}

export declare function selectSocraticStrategy(
  input: Record<string, unknown>
): StrategySelectionResult;

export interface StrategyReplayResult {
  verified: boolean;
  reason?: string;
  diffs?: Array<Record<string, unknown>>;
}

export declare function verifyStrategyTraceReplay(
  trace: StrategyTrace | unknown,
  executeStrategyFn: (input: Record<string, unknown>) => StrategySelectionResult
): StrategyReplayResult;

// ── Session Interface ───────────────────────────────────────────────────────

export interface SessionSnapshot {
  version: 1 | "1" | "sade-v1";
  sequence: number;
  propositions: PropositionRecord[];
  relations: RelationRecord[];
  /** Legacy restore accepts cloneable entries without validating their individual shape. */
  rejected: unknown[];
  fuzzyState?: FuzzyWorkspaceState;
  strategyState?: Record<string, unknown>;
}

export interface SadeSession {
  readonly fuzzy: FuzzyWorkspace;
  readonly strategyState: DialogueStrategyState;
  accept(
    draft: PropositionDraftInput,
    source: string,
    origin?: string,
    replaceId?: string
  ): PropositionRecord;
  acceptMany(
    items: ReadonlyArray<{
      draft: PropositionDraftInput;
      source: string;
      origin?: string;
      replaceId?: string;
    }>
  ): PropositionRecord[];
  revise(id: string, patch?: Partial<PropositionDraftBase>): PropositionRecord;
  reject(draft?: unknown, reason?: string): RejectedDraftRecord;
  get(id: string): PropositionRecord | null;
  list(): PropositionRecord[];
  remove(id: string): void;
  relate(source: string, target: string, relation: RelationType): void;
  unrelate(source: string, target: string, relation?: RelationType): void;
  snapshot(): SessionSnapshot;
  /**
   * Restores a session snapshot atomically.
   * Accepts `unknown` to enforce runtime validation on untrusted external payloads.
   * Passing `null`, `undefined`, or `{}` intentionally resets the session to empty.
   * Any malformed or unsupported snapshot throws without mutating prior state.
   */
  restore(snap: unknown): void;
  graph(): Record<string, unknown>;
  analyzeArguments(rawText?: string): ArgumentationResult;
  selectStrategy(options?: Record<string, unknown>): StrategySelectionResult;
  reason(options?: ReasoningRouterOptions): ReasoningRouterResult;
  multiLogicGraph(options?: ReasoningRouterOptions): Record<string, unknown>;
  clear(): void;
}

export declare function createSession(): SadeSession;
