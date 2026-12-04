import { sameContext } from "./logic.js";

// P and ¬P can conflict only if their declared meaning, modality and scope match.
export function detectTensions(nodes, blocked = []) {
  const disabled = new Set(blocked.map(item => item.rule));
  const formal = nodes.filter(p => p.kind !== "unformalized" && !disabled.has(p.id));
  const findings = [];
  for (const [index, a] of formal.entries()) {
    for (const b of formal.slice(index + 1)) {
      const opposing = a.atom === b.atom && a.negated !== b.negated;
      const sameConditions = JSON.stringify([...a.conditions].sort()) === JSON.stringify([...b.conditions].sort());
      if (opposing && sameContext(a, b) && sameConditions && a.kind === b.kind) {
        const strict = a.kind === "literal" && !a.exceptions.length && !b.exceptions.length;
        findings.push({ source: a.id, target: b.id, relation: strict ? "contradicts" : "conditional_tension" });
      } else if (opposing) {
        const unknownScope = a.scope === "belirsiz" || b.scope === "belirsiz";
        const relation = unknownScope && a.modality === b.modality ? "scope_uncertain" : "context_difference";
        findings.push({ source: a.id, target: b.id, relation });
      } else if (sameContext(a, b) && a.concept && a.concept === b.concept &&
          a.atom !== b.atom && a.values.length && b.values.length &&
          !a.values.some(value => b.values.includes(value))) {
        findings.push({ source: a.id, target: b.id, relation: "value_tension" });
      }
    }
  }
  return findings;
}
