// Propositional truth functions. Application inference below uses signed Horn-style rules.
export const operators = Object.freeze({
  NOT: p => !p,
  AND: (p, q) => p && q,
  OR: (p, q) => p || q,
  IMPLIES: (p, q) => !p || q,
  IFF: (p, q) => p === q
});

export function truthTable(operator) {
  if (!Object.hasOwn(operators, operator)) throw new TypeError("Bilinmeyen mantık işleci.");
  const values = [false, true];
  return values.flatMap(p => (operator === "NOT" ? [null] : values)
    .map(q => ({ p, q, result: operators[operator](p, q) })));
}

const LIMIT = 96;
export const sameContext = (a, b) => a.scope === b.scope && a.modality === b.modality && a.scope !== "belirsiz";
const contextKey = p => JSON.stringify([p.scope, p.modality]);
const literalKey = p => JSON.stringify([p.atom, p.negated]);
const ruleKey = p => JSON.stringify([[...p.conditions].sort(), p.atom, p.negated]);
const key = p => JSON.stringify([contextKey(p), p.kind, p.kind === "literal" ? literalKey(p) : ruleKey(p)]);
const formal = p => p.kind !== "unformalized" && p.scope !== "belirsiz";

export function infer(records) {
  const accepted = records.filter(p => p.status === "user_confirmed" && formal(p));
  // Exceptions are evaluated against explicit positive, unconditional facts in the exact context.
  const evidence = accepted.filter(p => p.kind === "literal" && !p.negated && p.exceptions.length === 0);
  const blocked = accepted.flatMap(p => p.exceptions.flatMap(exception =>
    evidence.filter(fact => fact.atom === exception && sameContext(p, fact))
      .map(fact => ({ rule: p.id, fact: fact.id, exception }))));
  const blockedIds = new Set(blocked.map(item => item.rule));
  const active = accepted.filter(p => !blockedIds.has(p.id));
  const facts = new Map();
  const rules = new Map();
  const known = new Set();
  const derived = [];
  for (const p of active) {
    if (p.exceptions.length === 0) known.add(key(p));
    if (p.kind === "literal" && p.exceptions.length === 0) facts.set(key(p), p);
    if (p.kind === "rule" && p.exceptions.length === 0) rules.set(key(p), p);
  }
  let truncated = false;
  function add(template, kind, conditions, proof, ruleId) {
    const { atom, scope, modality, negated, concept } = template;
    const next = { atom, scope, modality, negated, concept, kind, conditions, exceptions: [],
      reasons: [], values: [], status: "derived", proof, ruleId,
      statement: `${conditions.length ? conditions.join(" ∧ ") + " → " : ""}${negated ? "¬" : ""}${atom}` };
    const signature = key(next);
    if (known.has(signature)) return;
    if (derived.length >= LIMIT) { truncated = true; return; }
    if (kind === "rule" && !negated && conditions.length === 1 && conditions[0] === atom) return;
    next.id = `i${derived.length + 1}`;
    known.add(signature);
    derived.push(next);
    (kind === "literal" ? facts : rules).set(signature, next);
  }
  for (let previous = -1; previous !== derived.length && !truncated;) {
    previous = derived.length;
    const snapshot = [...rules.values()];
    for (const rule of snapshot) {
      const premises = rule.conditions.map(atom => facts.get(key({ ...rule, kind: "literal", atom, negated: false })));
      if (premises.every(Boolean)) add(rule, "literal", [], [rule.id, ...premises.map(p => p.id)], "modus_ponens");
      if (rule.conditions.length !== 1) continue;
      for (const first of snapshot) {
        if (first.conditions.length === 1 && !first.negated && first.atom === rule.conditions[0] && sameContext(first, rule)) {
          add(rule, "rule", first.conditions, [first.id, rule.id], "hypothetical_syllogism");
        }
      }
    }
  }
  return { derived, blocked, truncated };
}
