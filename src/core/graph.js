import { runReasoningRouter } from "../reasoning/router.js";
import { COMPUTATIONAL_LIMITS } from "../reasoning/limits.js";
import { infer } from "./logic.js";
import { detectTensions } from "./tension.js";
import { RELATIONS, SCHEMA_VERSION } from "./model.js";

export function buildGraph(records, relations = []) {
  const accepted = records.filter(p => p.status === "user_confirmed");
  const { derived, blocked, truncated } = infer(accepted);
  const propositions = [...accepted, ...derived];
  const nodes = [...propositions];
  const edges = [];
  const acceptedIds = new Set(accepted.map(p => p.id));
  function edge(source, target, relation, status, detail = "") {
    edges.push({ source, target, relation, status, detail });
  }
  for (const p of accepted) {
    for (const [field, relation] of [["conditions", "qualifies"], ["exceptions", "exception_to"], ["reasons", "supports"]]) {
      p[field].forEach((statement, index) => {
        const id = `${p.id}-${field}-${index + 1}`;
        nodes.push({ id, statement, kind: field, status: "user_confirmed" });
        edge(id, p.id, relation, "user_confirmed");
      });
    }
  }
  for (const p of derived) p.proof.forEach(id => edge(id, p.id, "implies", "derived", p.ruleId));
  for (const item of blocked) edge(item.fact, item.rule, "blocks", "derived", item.exception);
  for (const item of detectTensions(propositions, blocked)) {
    edge(item.source, item.target, item.relation, "derived");
  }
  for (const item of relations) {
    if (item.source !== item.target && acceptedIds.has(item.source) &&
        acceptedIds.has(item.target) && RELATIONS.includes(item.relation)) {
      edge(item.source, item.target, item.relation, "user_confirmed");
    }
  }
  return { version: SCHEMA_VERSION, nodes, edges, truncated };
}

export const MULTI_LOGIC_RELATIONS = Object.freeze([
  "entails",
  "contradicts",
  "supports",
  "qualifies",
  "exception_to",
  "defeats",
  "derives",
  "normative_conflict",
  "context_difference",
  "depends_on",
  "underdetermined",
  "has_dimension",
  "evaluated_by",
  "membership_of",
  "activates_rule",
  "graded_support",
  "graded_tension",
  "definition_mismatch"
]);

export function buildMultiLogicGraph(records, relations = [], options = {}) {
  const base = buildGraph(records, relations);
  const reasoning = runReasoningRouter(records, options);
  const maxNodes = options.limits?.MAX_GRAPH_SIZE || COMPUTATIONAL_LIMITS.MAX_GRAPH_SIZE;

  const nodes = [];
  const nodeIds = new Set();
  const edges = [];
  const edgeKeys = new Set();

  function addNode(n) {
    if (!n || !n.id || nodeIds.has(n.id) || nodes.length >= maxNodes) return;
    nodeIds.add(n.id);
    nodes.push(n);
  }
  function addEdge(source, target, relation, status, detail = "") {
    if (!source || !target) return;
    const k = `${source}->${target}:${relation}:${detail}`;
    if (edgeKeys.has(k)) return;
    edgeKeys.add(k);
    edges.push({ source, target, relation, status, detail });
  }

  for (const r of reasoning.confirmedRecords) addNode({ ...r, nodeCategory: "user_confirmed" });
  for (const u of reasoning.unsupported) addNode({ ...u, nodeCategory: "unsupported_expression", status: "unsupported" });
  for (const d of reasoning.derived) {
    addNode({ ...d, nodeCategory: d.status === "defeasible" ? "defeasible_conclusion" : "derived_conclusion" });
  }
  for (const ret of reasoning.retracted) addNode({ ...ret, nodeCategory: "retracted_conclusion", status: "retracted" });

  const activeIds = new Set([...reasoning.confirmedRecords.map(r => r.id), ...reasoning.derived.map(d => d.id)]);
  for (const pr of reasoning.proofs) {
    if (pr.status === "invalid" || !activeIds.has(pr.conclusionId)) continue;
    for (const pid of pr.premiseIds || []) {
      addEdge(pid, pr.conclusionId, pr.ruleType === "defeasible" ? "derives" : "entails", "derived", pr.ruleName);
      addEdge(pr.conclusionId, pid, "depends_on", "derived", pr.proofId);
    }
  }
  for (const def of reasoning.defeated) addEdge(def.defeatedBy, def.ruleId, "defeats", "derived", def.defeatReason);
  for (const c of reasoning.contradictions) addEdge(c.source, c.target, "contradicts", "derived", c.scope);
  for (const df of reasoning.deonticFindings) addEdge(df.source, df.target, df.relation, "derived", df.subtype || "");
  for (const cd of reasoning.conflictingDefaults) addEdge(cd.ruleA, cd.ruleB, "underdetermined", "unresolved_conflict", "conflicting_defaults");

  for (const e of base.edges) {
    if (["supports", "qualifies", "exception_to", "context_difference", "contradicts"].includes(e.relation)) {
      addEdge(e.source, e.target, e.relation, e.status, e.detail || "");
    }
  }

  // Sprint 03.5 Argument Graph Integration: visually & semantically distinct fuzzy nodes & edges
  const fState = options.fuzzyState;
  const fRes = reasoning.fuzzy;
  if (fState && fRes) {
    for (const c of fState.concepts || []) {
      addNode({ id: `fc:${c.conceptId}`, label: c.label, nodeCategory: "fuzzy_concept", logicLayer: "fuzzy", status: c.userConfirmed ? "user_confirmed" : "draft", data: c });
      for (const dim of c.dimensions || []) {
        const dimNodeId = `fdim:${c.conceptId}:${dim.dimensionId}`;
        addNode({ id: dimNodeId, label: dim.label, nodeCategory: "user_defined_criterion", logicLayer: "fuzzy", status: c.userConfirmed ? "user_confirmed" : "draft" });
        addEdge(`fc:${c.conceptId}`, dimNodeId, "has_dimension", "fuzzy", dim.label);
      }
    }
    for (const s of fState.sets || []) {
      addNode({ id: `fmf:${s.setId}`, label: `${s.label} (${s.membershipFunctionType})`, nodeCategory: "membership_function", logicLayer: "fuzzy", status: s.userConfirmed ? "user_confirmed" : "draft", data: s });
      addEdge(`fc:${s.conceptId}`, `fmf:${s.setId}`, "evaluated_by", "fuzzy", s.membershipFunctionType);
    }
    for (const obs of fState.observations || []) {
      addNode({ id: `fobs:${obs.observationId}`, label: `${obs.conceptId}: ${obs.observationValue ?? obs.membershipDegree?.value ?? "bilinmiyor"}`, nodeCategory: "fuzzy_observation", logicLayer: "fuzzy", status: obs.userConfirmed ? "user_confirmed" : "draft", data: obs });
      addEdge(`fobs:${obs.observationId}`, `fc:${obs.conceptId}`, "membership_of", "fuzzy", obs.context?.contextId || "genel");
    }
    for (const r of fState.rules || []) {
      addNode({ id: `frule:${r.ruleId}`, label: r.label || r.ruleId, nodeCategory: "fuzzy_rule", logicLayer: "fuzzy", status: r.userConfirmed ? "user_confirmed" : "draft", data: r });
      for (const ant of r.antecedents || []) {
        addEdge(`fmf:${ant.setId}`, `frule:${r.ruleId}`, "activates_rule", "fuzzy", r.connector);
      }
    }
    for (const ev of fRes.evaluations || []) {
      if (ev.status === "complete" && ev.trace) {
        const concId = `fconc:${ev.trace.inferenceId}`;
        addNode({
          id: concId,
          label: `${ev.conceptId} çıktısı: ${ev.outputValue !== null ? ev.outputValue : "üyelik profili"}`,
          nodeCategory: "fuzzy_conclusion",
          logicLayer: "fuzzy",
          status: "fuzzy_inferred", // NEVER marked user_confirmed!
          isUserStatedBelief: false,
          outputValue: ev.outputValue,
          traceId: ev.trace.inferenceId
        });
        for (const act of ev.activatedRules || []) {
          addEdge(`frule:${act.ruleId}`, concId, "graded_support", "fuzzy_inferred", `α=${act.activationDegree}`);
        }
      }
    }
    for (const conf of fRes.conflicts || []) {
      if (conf.conflictType === "graded_tension" && conf.observationIds?.length === 2) {
        addEdge(`fobs:${conf.observationIds[0]}`, `fobs:${conf.observationIds[1]}`, "graded_tension", "fuzzy", `Δ=${conf.difference}`);
      } else if (conf.conflictType === "definition_mismatch" && conf.setIds?.length === 2) {
        addEdge(`fmf:${conf.setIds[0]}`, `fmf:${conf.setIds[1]}`, "definition_mismatch", "fuzzy", conf.conceptId);
      }
    }
  }

  return {
    version: SCHEMA_VERSION,
    nodes,
    edges,
    truncated: base.truncated || reasoning.status === "resource_limit" || nodes.length >= maxNodes,
    reasoningStatus: reasoning.status,
    allProofsVerified: reasoning.allProofsVerified,
    reasoning
  };
}
