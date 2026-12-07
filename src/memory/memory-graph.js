/**
 * Socratest Sprint 06 — Lightweight Personal Philosophical Knowledge Graph (§14)
 *
 * Separates observed relations from inferred relations.
 * Preserves provenance, evidence, context, and verification status on every edge.
 * Graph proximity NEVER establishes logical entailment; shared concepts NEVER imply agreement.
 */
import { GRAPH_NODE_TYPES, GRAPH_RELATION_TYPES } from "./memory-model.js";

export function buildPersonalPhilosophicalGraph({ dialogues = [], memories = [], revisions = [], crossDialogueRelations = [] } = {}) {
  const nodesMap = new Map();
  const edges = [];
  const edgeKeys = new Set();

  const addNode = (id, type, label, metadata = {}) => {
    if (!id || !GRAPH_NODE_TYPES.includes(type)) return;
    if (!nodesMap.has(id)) {
      nodesMap.set(id, { id, type, label, ...metadata });
    }
  };

  const addEdge = (from, to, relationType, {
    observationKind = "observed",
    supportingEvidenceIds = [],
    derivationMethod = "direct_record",
    epistemicStatus = "verified_record",
    context = "genel",
    sourceRevision = 1,
    verified = true
  } = {}) => {
    if (!from || !to || !GRAPH_RELATION_TYPES.includes(relationType)) return;
    const key = `${from}|${relationType}|${to}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      edgeId: `edge_${edges.length + 1}`,
      from,
      to,
      relationType,
      observationKind,
      supportingEvidenceIds: [...new Set(supportingEvidenceIds)],
      derivationMethod,
      epistemicStatus,
      context,
      sourceRevision,
      verified
    });
  };

  // 1. Dialogues & parent->child journey edges
  for (const dlg of dialogues || []) {
    if (!dlg || dlg.status === "deleted") continue;
    const dId = `dlg:${dlg.dialogueId}`;
    addNode(dId, "dialogue", dlg.topic || "Felsefi Diyalog", {
      dialogueId: dlg.dialogueId,
      date: dlg.date
    });
    if (dlg.parentDialogueId) {
      const pId = `dlg:${dlg.parentDialogueId}`;
      addNode(pId, "dialogue", "Önceki Diyalog", { dialogueId: dlg.parentDialogueId });
      addEdge(dId, pId, "originates_from", {
        observationKind: "observed",
        supportingEvidenceIds: [dlg.dialogueId],
        derivationMethod: "continuity_seed"
      });
    }
    for (const q of dlg.unresolvedQuestions || []) {
      const qId = `q:${dlg.dialogueId}:${q.slice(0, 24)}`;
      addNode(qId, "unresolved_question", q, { dialogueId: dlg.dialogueId });
      addEdge(qId, dId, "remains_unresolved", {
        observationKind: "observed",
        supportingEvidenceIds: [dlg.dialogueId]
      });
    }
  }

  // 2. Semantic memory positions, concepts, contexts
  for (const mem of memories || []) {
    if (!mem || mem.status === "deleted") continue;
    const mId = `mem:${mem.memoryId}`;
    addNode(mId, "position", mem.position || mem.originalUserWording, {
      memoryId: mem.memoryId,
      status: mem.status,
      context: mem.context,
      confirmationStatus: mem.confirmationStatus
    });

    if (mem.originatingDialogueId) {
      const dId = `dlg:${mem.originatingDialogueId}`;
      addNode(dId, "dialogue", "Felsefi Diyalog", { dialogueId: mem.originatingDialogueId });
      addEdge(mId, dId, "explored_in", {
        observationKind: "observed",
        supportingEvidenceIds: mem.supportingStatementIds || [],
        context: mem.context,
        sourceRevision: mem.reasoningRevision || 1
      });
    }

    const cId = `ctx:${mem.context || "genel"}`;
    addNode(cId, "context", mem.context || "genel");
    addEdge(mId, cId, "shares_context", {
      observationKind: "observed",
      supportingEvidenceIds: mem.supportingStatementIds || [],
      context: mem.context || "genel"
    });

    const conceptKeys = [mem.concept, ...(mem.concepts || [])].filter(Boolean);
    for (const c of new Set(conceptKeys)) {
      const conceptNodeId = `concept:${c}`;
      addNode(conceptNodeId, "concept", c);
      addEdge(mId, conceptNodeId, "mentions_concept", {
        observationKind: "observed",
        supportingEvidenceIds: mem.supportingStatementIds || [],
        context: mem.context || "genel"
      });
    }
  }

  // 3. Temporal revisions
  for (const rev of revisions || []) {
    if (!rev || !rev.priorMemoryId || !rev.nextMemoryId) continue;
    const from = `mem:${rev.nextMemoryId}`;
    const to = `mem:${rev.priorMemoryId}`;
    let relType = "revises";
    if (rev.transitionKind === "retraction") relType = "retracts";
    else if (rev.supersedesPrior) relType = "supersedes";
    else if (rev.transitionKind === "qualification") relType = "qualifies_position";
    else if (rev.transitionKind === "exception_introduction") relType = "introduces_exception";
    else if (rev.transitionKind === "different_context") relType = "differs_by_context";
    else if (rev.transitionKind === "unresolved_tension") relType = "potential_value_tension";

    addEdge(from, to, relType, {
      observationKind: "inferred",
      supportingEvidenceIds: [rev.priorMemoryId, rev.nextMemoryId],
      derivationMethod: "temporal_belief_classifier",
      epistemicStatus: rev.supersedesPrior ? "temporal_revision" : "tentative_relation",
      verified: Boolean(rev.supersedesPrior)
    });
  }

  // 4. Cross-dialogue inferred relations
  for (const rel of crossDialogueRelations || []) {
    if (!rel || !rel.memoryIdA || !rel.memoryIdB) continue;
    const relType = GRAPH_RELATION_TYPES.includes(rel.graphRelationType)
      ? rel.graphRelationType
      : "potential_value_tension";
    addEdge(`mem:${rel.memoryIdA}`, `mem:${rel.memoryIdB}`, relType, {
      observationKind: "inferred",
      supportingEvidenceIds: [rel.memoryIdA, rel.memoryIdB],
      derivationMethod: "cross_dialogue_reasoning",
      epistemicStatus: rel.relationKind || "tentative_relation",
      context: rel.context || "genel",
      verified: rel.relationKind === "verified_formal_incompatibility"
    });
  }

  return {
    schemaVersion: "1.0.0",
    graphProximityEstablishesEntailment: false,
    sharedConceptImpliesAgreement: false,
    nodeCount: nodesMap.size,
    edgeCount: edges.length,
    nodes: [...nodesMap.values()],
    edges
  };
}
