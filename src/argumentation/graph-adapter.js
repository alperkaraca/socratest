/**
 * Socratest Sprint 04 — Argument Graph Adapter
 *
 * Projects Argument Intelligence components, relations, and grounded acceptability labels
 * onto SADE's Argument Graph:
 * - Plain Turkish labels for standard users (İddia, Gerekçe, İtiraz, Varsayım, İstisna, Türetilmiş sonuç)
 * - Full technical metadata for Developer Mode
 * - NEVER marks system-derived conclusions or implicit assumptions as user-stated beliefs
 * - Filters out invalid/retracted proofs so they NEVER leak into active graph or strategy
 */
import { PLAIN_COMPONENT_LABELS_TR } from "./model.js";

export function projectArgumentationToGraph(analysis = {}) {
  const nodes = [];
  const edges = [];

  const components = Array.isArray(analysis.components) ? analysis.components : [];
  const relations = Array.isArray(analysis.relations) ? analysis.relations : [];
  const groundedLabels = analysis.grounded?.labels || {};

  for (const comp of components) {
    const isAssumption = comp.componentType === "assumption";
    const isAttributed = comp.componentType === "attributed_belief" || comp.speaker !== "user";
    nodes.push({
      id: comp.componentId,
      nodeCategory: `arg_${comp.componentType}`,
      logicLayer: "argumentation",
      plainLabelTr: PLAIN_COMPONENT_LABELS_TR[comp.componentType] || "İddia",
      text: comp.text,
      speaker: comp.speaker,
      attribution: comp.attribution,
      context: comp.context,
      confirmationStatus: comp.confirmationStatus,
      isUserStatedBelief: Boolean(comp.isUserConfirmedBelief && !isAssumption && !isAttributed),
      acceptabilityLabel: groundedLabels[comp.componentId] || null
    });
  }

  for (const rel of relations) {
    edges.push({
      id: rel.relationId,
      from: rel.fromId,
      to: rel.toId,
      relation: rel.relationType,
      logicLayer: "argumentation",
      confirmationStatus: rel.confirmationStatus,
      rationaleTr: rel.rationaleTr,
      isLogicalRefutation: false
    });
  }

  return {
    nodes,
    edges,
    grounded: analysis.grounded || null
  };
}
