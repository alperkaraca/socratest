import {
  AST, createSession, evaluateQuery, runReasoningRouter,
  type FormalAstNode, type FuzzyWorkspace, type Modality, type PropositionDraftInput,
  type PropositionRecord, type QueryResult, type QueryStatus, type ReasoningRouterResult,
  type RejectedDraftRecord, type SadeSession, type SessionSnapshot
} from "@sade-local-rc/core";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
  ? true : false;
type Expect<T extends true> = T;

export type ContractChecks = [
  Expect<Equal<ReturnType<SadeSession["get"]>, PropositionRecord | null>>,
  Expect<Equal<SadeSession["fuzzy"], FuzzyWorkspace>>,
  Expect<Equal<Extract<keyof SadeSession, "fuzzyWorkspace">, never>>,
  Expect<Equal<ReturnType<SadeSession["remove"]>, void>>,
  Expect<Equal<ReturnType<SadeSession["unrelate"]>, void>>,
  Expect<Equal<ReturnType<SadeSession["relate"]>, void>>,
  Expect<Equal<ReturnType<SadeSession["reject"]>, RejectedDraftRecord>>,
  Expect<Equal<RejectedDraftRecord, { quote: string; reason: string; status: "rejected"; timestamp: number }>>,
  Expect<Equal<SessionSnapshot["rejected"], unknown[]>>,
  Expect<Equal<ReasoningRouterResult["status"], "complete" | "resource_limit">>,
  Expect<Equal<Parameters<typeof evaluateQuery>[1], unknown>>,
  Expect<Equal<QueryStatus, "entailed" | "contradicted" | "both" | "unknown" | "unsupported">>,
  Expect<Equal<QueryResult, { status: QueryStatus; reason: string }
    | { status: "entailed"; recordId: string; derivationStatus: string | undefined }
    | { status: "contradicted"; recordId: string }>>
];

const routerKeys = {
  status: true, policy: true, budget: true, modulesUsed: true, confirmedRecords: true,
  derived: true, retracted: true, defeated: true, conflictingDefaults: true,
  unresolvedExceptions: true, deonticFindings: true, contradictions: true, evidenceTable: true,
  proofs: true, invalidProofs: true, proofVerifications: true, unverifiedDerived: true,
  allProofsVerified: true, gatedSkips: true, arityConflicts: true, clarificationNeeded: true,
  unsupported: true, validationErrors: true, cyclesDetected: true, tms: true, fuzzy: true,
  queryEvidenceState: true
} satisfies Record<keyof ReasoningRouterResult, true>;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function equal(actual: unknown, expected: unknown, message: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
}

function throws(action: () => void, message: RegExp) {
  try {
    action();
  } catch (error) {
    check(error instanceof Error && message.test(error.message), `Unexpected error: ${String(error)}`);
    return;
  }
  throw new Error(`Expected error matching ${message}`);
}

function accept(
  session: SadeSession,
  atom: string,
  ast: FormalAstNode = AST.prop(atom),
  modality: Modality = "descriptive"
) {
  const draft: PropositionDraftInput = { kind: "literal", atom, statement: atom,
    quote: atom, negated: false, scope: "genel", modality, ast };
  return session.accept(draft, atom);
}

export const runtimeContracts = {
  "get returns a clone or null": () => {
    const session = createSession();
    equal(session.get("missing"), null, "Missing record");
    const record = accept(session, "kayit");
    const found = session.get(record.id);
    check(found, "Existing record");
    equal(found, record, "Record value");
    found.statement = "local edit";
    equal(session.get(record.id)?.statement, record.statement, "get must clone records");
    session.remove(record.id);
    equal(session.get(record.id), null, "Removed record");
  },

  "session.fuzzy is a distinct workspace per session": () => {
    const session = createSession();
    const other = createSession();
    const workspace: FuzzyWorkspace = session.fuzzy;
    check(!Object.hasOwn(session, "fuzzyWorkspace"), "Legacy declaration has no runtime alias");
    check(workspace !== other.fuzzy, "No shared fuzzy workspace");
    const state = workspace.getState();
    workspace.restore({ ...state, revision: 3 });
    equal(session.snapshot().fuzzyState?.revision, 3, "Session uses its workspace");
    equal(other.fuzzy.getState().revision, state.revision, "No cross-session state changes");
    session.restore(null);
    equal(workspace.getState(), state, "Reset clears the same workspace");
  },

  "relations and removals return void on success and no-op paths": () => {
    const session = createSession();
    const records = Array.from({ length: 8 }, (_, i) => accept(session, `kayit_${i}`));
    const [a, b] = records;
    equal(session.remove("missing"), undefined, "No-op remove");
    equal(session.relate(a.id, b.id, "supports"), undefined, "New relation");
    equal(session.relate(a.id, b.id, "supports"), undefined, "Duplicate relation");
    equal(session.snapshot().relations.length, 1, "Duplicate was not appended");
    equal(session.unrelate(a.id, b.id, "qualifies"), undefined, "Unmatched relation");
    equal(session.unrelate(a.id, b.id, "supports"), undefined, "Matching relation removed");
    equal(session.snapshot().relations, [], "No remaining relations");
    throws(() => session.relate(a.id, a.id, "supports"), /iki farklı/);
    throws(() => session.relate(a.id, "missing", "supports"), /iki farklı/);

    const pairs = records.flatMap(source => records.filter(target => target !== source)
      .map(target => [source.id, target.id] as const));
    for (const [source, target] of pairs.slice(0, 48)) session.relate(source, target, "supports");
    equal(session.relate(a.id, b.id, "supports"), undefined, "Duplicate at the limit");
    const [source, target] = pairs[48];
    throws(() => session.relate(source, target, "supports"), /en fazla 48/);
    equal(session.unrelate(a.id, b.id), undefined, "Omitted relation still returns void");
    equal(session.remove(a.id), undefined, "Existing record removed");
    check(session.snapshot().relations.every(edge => edge.source !== a.id && edge.target !== a.id),
      "Removing a record clears its edges");
  },

  "reject returns and stores the actual record shape": () => {
    const session = createSession();
    const before = Date.now();
    const rejected = session.reject({ quote: "Örnek" });
    equal(Object.keys(rejected).sort(), ["quote", "reason", "status", "timestamp"], "Rejected keys");
    equal(rejected.quote, "Örnek", "Rejected quote");
    equal(rejected.reason, "user_rejected", "Default reason");
    equal(rejected.status, "rejected", "Rejected status");
    check(rejected.timestamp >= before && rejected.timestamp <= Date.now(), "Epoch timestamp");
    equal(session.reject({ quote: 4 }, "custom").quote, "", "Non-text quote is empty");
    equal(session.reject(null, "custom").reason, "custom", "Custom reason");
    equal(session.snapshot().rejected[0], rejected, "Rejected entry in snapshot");
    for (let i = 0; i < 48; i++) session.reject({ quote: `ret_${i}` });
    equal(session.snapshot().rejected.length, 48, "Retained rejection limit");
    session.restore({ rejected: [{ legacy: true }, null] });
    equal(session.snapshot().rejected, [{ legacy: true }, null], "Cloneable legacy entries");
  },

  "router exposes its full result in complete and limited runs": () => {
    const session = createSession();
    const a = accept(session, "a");
    accept(session, "a_b", AST.implies(AST.prop("a"), AST.prop("b")));
    const result = session.reason({ policy: "classical" });
    equal(Object.keys(result).sort(), Object.keys(routerKeys).sort(), "Complete result shape");
    equal(result.status, "complete", "Complete status");
    equal(result.policy, "classical", "Selected policy");
    equal(result.fuzzy, null, "No fuzzy input");
    equal(result.confirmedRecords[0].routedModule, "propositional", "Confirmed module");
    equal(result.confirmedRecords[0].derivationDepth, 0, "Confirmed depth");
    equal(result.queryEvidenceState(AST.prop("b")), "true_only", "Live evidence lookup");
    equal(result.evidenceTable.find(entry => entry.positiveIds.includes(a.id))?.state, "true_only",
      "Evidence row");
    equal(result.proofs[0].ruleName, "modus_ponens", "Proof rule");
    check(result.proofs[0].premiseIds.includes(a.id), "Proof premises");
    equal(result.proofVerifications[0].verified, true, "Replay verified");
    equal(result.tms.retractPremises([a.id]).retractedDerived[0].status, "retracted", "TMS object");
    const limited = session.reason({ limits: { MAX_PROPOSITIONS: 1 } });
    equal(Object.keys(limited).sort(), Object.keys(routerKeys).sort(), "Limited result shape");
    equal(limited.status, "resource_limit", "Truncated input status");
    equal(limited.budget.truncatedInput, true, "Truncation flag");
    equal(limited.budget.limits.MAX_PROPOSITIONS, 1, "Effective budget");
    equal(limited.policy, "contradiction_tolerant", "Default policy");
    const exceeded = session.reason({ limits: { MAX_PROOF_NODES: 0 } });
    equal(exceeded.budget.exceeded, true, "Computation budget exceeded");
    equal(exceeded.status, "resource_limit", "Computation limit status");

    const fuzzy = runReasoningRouter([], { fuzzyState: { concepts: [{ conceptId: "fuzzy" }] } }).fuzzy;
    check(fuzzy, "Non-empty fuzzy state has its own result");
    equal(fuzzy.module, "fuzzy", "Fuzzy module result");
    equal(fuzzy.crispBridgeDerivatives, [], "No implicit fuzzy-to-crisp promotion");
  },

  "queries return all five statuses and both reason and record payloads": () => {
    const session = createSession();
    const pos = AST.prop("pos");
    const neg = AST.prop("neg");
    const both = AST.prop("both");
    accept(session, "pos", pos);
    accept(session, "neg", AST.not(neg));
    accept(session, "both_pos", both);
    accept(session, "both_neg", AST.not(both));
    const norm = AST.norm("O", AST.prop("dur"));
    const normRecord = accept(session, "norm", norm, "normative");
    const result = session.reason();
    const context = { scope: "genel", modality: "normative" } as const;
    equal(evaluateQuery(result, null), { status: "unsupported", reason: "empty_query" }, "Empty query");
    equal(evaluateQuery(result, "raw"), { status: "unsupported", reason: "empty_query" }, "Non-AST input");
    const invalid = evaluateQuery(result, AST.prop(""));
    check(invalid.status === "unsupported" && "reason" in invalid && invalid.reason.length > 0,
      "Invalid AST returns reason");
    equal(evaluateQuery(result, pos), { status: "entailed", reason: "positive_evidence_in_kb" }, "Positive");
    equal(evaluateQuery(result, neg), { status: "contradicted", reason: "negative_evidence_in_kb" }, "Negative");
    equal(evaluateQuery(result, both), { status: "both", reason: "contradictory_evidence_in_kb" }, "Both");
    equal(evaluateQuery(result, AST.prop("missing")), { status: "unknown", reason: "not_entailed_in_context" },
      "Unknown");
    equal(evaluateQuery(result, norm, context),
      { status: "entailed", recordId: normRecord.id, derivationStatus: "user_confirmed" }, "Exact record");
    equal(evaluateQuery(result, AST.not(norm), context),
      { status: "contradicted", recordId: normRecord.id }, "Opposite record");
  }
};
