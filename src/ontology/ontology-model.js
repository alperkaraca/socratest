/**
 * Socratest Sprint 07 (v7.0.0) — Domain-Independent Ontology & Knowledge Graph Model (§10–§12, §45)
 *
 * Reusable across SADE domains (Socratest, Kalorimetre, Küçük Çiftlik, SADE Research/Verifier).
 * Enforces typed directed relationships, non-transitivity safety, duplicate prevention,
 * and provenance separation between curated and inferred graph edges.
 */

export const ONTOLOGY_SCHEMA_VERSION = "7.0.0";

export const NODE_TYPES = Object.freeze([
  "concept",
  "philosopher",
  "school",
  "work",
  "claim",
  "argument",
  "criticism",
  "interpretation",
  "source",
  "passage"
]);

/**
 * 18 core typed ontology & knowledge-graph relation definitions (§11).
 * Explicitly defines directionality, symmetry, and safe transitivity rules.
 * `related_to` and `associated_with` are NEVER transitive and NEVER imply logical entailment.
 */
export const RELATION_TYPES = Object.freeze({
  is_a: Object.freeze({
    id: "is_a",
    labelTr: "bir türüdür",
    directional: true,
    symmetric: false,
    transitive: true,
    allowTransitiveInference: true,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "school", "argument"],
    rangeTypes: ["concept", "school", "argument"]
  }),
  broader_than: Object.freeze({
    id: "broader_than",
    labelTr: "daha geniştir",
    directional: true,
    symmetric: false,
    transitive: true,
    allowTransitiveInference: true,
    impliesLogicalEntailment: false,
    inverse: "narrower_than",
    domainTypes: ["concept", "school"],
    rangeTypes: ["concept", "school"]
  }),
  narrower_than: Object.freeze({
    id: "narrower_than",
    labelTr: "daha dardır",
    directional: true,
    symmetric: false,
    transitive: true,
    allowTransitiveInference: true,
    impliesLogicalEntailment: false,
    inverse: "broader_than",
    domainTypes: ["concept", "school"],
    rangeTypes: ["concept", "school"]
  }),
  related_to: Object.freeze({
    id: "related_to",
    labelTr: "ilişkilidir",
    directional: false,
    symmetric: true,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "school", "claim", "work", "philosopher"],
    rangeTypes: ["concept", "school", "claim", "work", "philosopher"]
  }),
  distinguishes_from: Object.freeze({
    id: "distinguishes_from",
    labelTr: "şundan ayrılır",
    directional: false,
    symmetric: true,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "school", "claim"],
    rangeTypes: ["concept", "school", "claim"]
  }),
  historically_influenced_by: Object.freeze({
    id: "historically_influenced_by",
    labelTr: "tarihsel olarak etkilenmiştir",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["philosopher", "school", "work", "concept"],
    rangeTypes: ["philosopher", "school", "work", "concept"]
  }),
  developed_by: Object.freeze({
    id: "developed_by",
    labelTr: "tarafından geliştirilmiştir",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "school", "argument", "claim"],
    rangeTypes: ["philosopher", "school"]
  }),
  defended_by: Object.freeze({
    id: "defended_by",
    labelTr: "tarafından savunulur",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["claim", "concept", "argument", "school"],
    rangeTypes: ["philosopher", "school"]
  }),
  criticized_by: Object.freeze({
    id: "criticized_by",
    labelTr: "tarafından eleştirilir",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["claim", "concept", "argument", "school", "philosopher"],
    rangeTypes: ["philosopher", "school", "claim", "criticism"]
  }),
  discussed_in: Object.freeze({
    id: "discussed_in",
    labelTr: "şu eserde ele alınır",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "claim", "argument"],
    rangeTypes: ["work", "source", "passage"]
  }),
  presupposes: Object.freeze({
    id: "presupposes",
    labelTr: "önvarsayar",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "claim", "argument", "school"],
    rangeTypes: ["concept", "claim"]
  }),
  qualifies: Object.freeze({
    id: "qualifies",
    labelTr: "koşula bağlar / sınırlar",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["claim", "concept", "argument"],
    rangeTypes: ["claim", "concept", "argument"]
  }),
  challenges: Object.freeze({
    id: "challenges",
    labelTr: "sorgular / meydan okur",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["claim", "argument", "criticism", "philosopher", "school", "concept"],
    rangeTypes: ["claim", "argument", "concept", "school"]
  }),
  supports: Object.freeze({
    id: "supports",
    labelTr: "destekler",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["claim", "argument", "passage", "concept"],
    rangeTypes: ["claim", "argument", "concept", "school"]
  }),
  opposes: Object.freeze({
    id: "opposes",
    labelTr: "karşı çıkar",
    directional: false,
    symmetric: true,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "school", "claim", "argument"],
    rangeTypes: ["concept", "school", "claim", "argument"]
  }),
  alternative_to: Object.freeze({
    id: "alternative_to",
    labelTr: "alternatifidir",
    directional: false,
    symmetric: true,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["school", "concept", "claim", "argument"],
    rangeTypes: ["school", "concept", "claim", "argument"]
  }),
  interpretation_of: Object.freeze({
    id: "interpretation_of",
    labelTr: "yorumudur",
    directional: true,
    symmetric: false,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["interpretation", "claim"],
    rangeTypes: ["work", "claim", "concept", "philosopher"]
  }),
  associated_with: Object.freeze({
    id: "associated_with",
    labelTr: "bağlantılıdır",
    directional: false,
    symmetric: true,
    transitive: false,
    allowTransitiveInference: false,
    impliesLogicalEntailment: false,
    domainTypes: ["concept", "philosopher", "school", "work", "claim"],
    rangeTypes: ["concept", "philosopher", "school", "work", "claim"]
  })
});

export function validateConceptNode(node) {
  const errors = [];
  if (!node || typeof node !== "object") {
    return { valid: false, errors: ["concept_not_object"] };
  }
  if (!node.conceptId || typeof node.conceptId !== "string") errors.push("missing_conceptId");
  if (!node.labelTr || typeof node.labelTr !== "string") errors.push("missing_labelTr");
  if (!node.labelEn || typeof node.labelEn !== "string") errors.push("missing_labelEn");
  if (!node.definitionTr || typeof node.definitionTr !== "string") errors.push("missing_definitionTr");
  if (!node.domain || typeof node.domain !== "string") errors.push("missing_domain");
  if (!Array.isArray(node.alternativeTerms)) errors.push("missing_alternativeTerms");
  if (!Array.isArray(node.sourceReferences) || node.sourceReferences.length === 0) {
    errors.push("missing_sourceReferences");
  }
  return { valid: errors.length === 0, errors };
}

export function validateOntologyRelation(rel, nodeTypeMap = null) {
  const errors = [];
  if (!rel || typeof rel !== "object") {
    return { valid: false, errors: ["relation_not_object"] };
  }
  const spec = RELATION_TYPES[rel.relationType];
  if (!spec) {
    errors.push(`unknown_relationType:${String(rel.relationType)}`);
    return { valid: false, errors };
  }
  if (!rel.sourceId || typeof rel.sourceId !== "string") errors.push("missing_sourceId");
  if (!rel.targetId || typeof rel.targetId !== "string") errors.push("missing_targetId");
  if (rel.sourceId && rel.targetId && rel.sourceId === rel.targetId) {
    errors.push("self_loop_not_allowed");
  }
  if (!rel.provenance || typeof rel.provenance !== "object" || !rel.provenance.sourceIds?.length) {
    errors.push("missing_provenance_sourceIds");
  }
  if (nodeTypeMap && rel.sourceId && rel.targetId) {
    const srcType = rel.sourceType || nodeTypeMap.get(rel.sourceId);
    const tgtType = rel.targetType || nodeTypeMap.get(rel.targetId);
    if (srcType && !spec.domainTypes.includes(srcType)) {
      errors.push(`invalid_domainType:${srcType}_for_${rel.relationType}`);
    }
    if (tgtType && !spec.rangeTypes.includes(tgtType)) {
      errors.push(`invalid_rangeType:${tgtType}_for_${rel.relationType}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function deduplicateRelations(relations = []) {
  const seen = new Set();
  const out = [];
  for (const rel of relations) {
    const spec = RELATION_TYPES[rel.relationType];
    if (!spec) continue;
    const key = spec.symmetric
      ? [rel.relationType, ...[rel.sourceId, rel.targetId].sort()].join("::")
      : `${rel.relationType}::${rel.sourceId}::${rel.targetId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(rel);
  }
  return out;
}
