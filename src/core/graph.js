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
