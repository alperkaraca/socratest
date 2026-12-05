/**
 * Socratest Sprint 03 — Truth Maintenance System (TMS)
 *
 * Tracks full derivation justifications per derived conclusion:
 * - Multi-proof support: retracting one premise does NOT retract a conclusion that still has
 *   an independent grounded proof.
 * - Cascading retraction: when a premise is retracted or revised and no independent grounded
 *   proof remains, dependent derived conclusions transition cleanly to status="retracted".
 * - Cycle detection: detects circular proof dependencies (P -> Q -> P) so cycles NEVER count
 *   as grounded support.
 * - Never scores user belief revision as logical failure.
 */

export function buildTmsState(confirmedRecords, derivedRecords, proofs) {
  const confirmedIds = new Set(
    confirmedRecords
      .filter(r => r && r.status === "user_confirmed")
      .map(r => r.id)
  );
  const activeRevisionMap = new Map(
    confirmedRecords.map(r => [r.id, r.revision || 1])
  );

  // Map conclusionId -> Proof[]
  const justificationsByConclusion = new Map();
  for (const p of proofs) {
    if (!justificationsByConclusion.has(p.conclusionId)) {
      justificationsByConclusion.set(p.conclusionId, []);
    }
    justificationsByConclusion.get(p.conclusionId).push(p);
  }

  // Detect cycles in proof dependency graph
  const cyclesDetected = [];
  const visiting = new Set();
  const visited = new Set();

  function dfsCycle(nodeId, stack) {
    if (visiting.has(nodeId)) {
      const idx = stack.indexOf(nodeId);
      cyclesDetected.push(stack.slice(idx).concat(nodeId));
      return true;
    }
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    stack.push(nodeId);
    const jList = justificationsByConclusion.get(nodeId) || [];
    for (const pr of jList) {
      for (const pid of pr.premiseIds || []) {
        if (!confirmedIds.has(pid)) {
          dfsCycle(pid, stack);
        }
      }
    }
    stack.pop();
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  }

  for (const d of derivedRecords) {
    dfsCycle(d.id, []);
  }

  /**
   * Computes grounded support iteratively (least fixpoint from active confirmed premises).
   * Circular derivations without external confirmed grounding are NOT grounded.
   */
  function evaluateGrounded(activeConfirmedSet, revisionMap) {
    const grounded = new Set(activeConfirmedSet);
    const activeProofsByNode = new Map();

    let changed = true;
    while (changed) {
      changed = false;
      for (const d of derivedRecords) {
        if (d.status === "defeated") continue;
        const jList = justificationsByConclusion.get(d.id) || [];
        const validProofs = jList.filter(pr => {
          if (pr.status === "retracted" || pr.status === "invalid") return false;
          return (pr.premiseIds || []).every(pid => {
            if (!grounded.has(pid)) return false;
            if (pr.premiseRevisions && pr.premiseRevisions[pid] !== undefined &&
                revisionMap.has(pid) && revisionMap.get(pid) !== pr.premiseRevisions[pid]) {
              return false;
            }
            return true;
          });
        });
        if (validProofs.length > 0) {
          activeProofsByNode.set(d.id, validProofs);
          if (!grounded.has(d.id)) {
            grounded.add(d.id);
            changed = true;
          }
        }
      }
    }

    const activeDerived = [];
    const retractedDerived = [];
    for (const d of derivedRecords) {
      if (grounded.has(d.id)) {
        activeDerived.push({
          ...d,
          activeProofIds: (activeProofsByNode.get(d.id) || []).map(p => p.proofId),
          supportCount: (activeProofsByNode.get(d.id) || []).length
        });
      } else {
        retractedDerived.push({
          ...d,
          status: "retracted",
          retractionReason: "no_independent_grounded_support"
        });
      }
    }

    return { grounded, activeDerived, retractedDerived, activeProofsByNode };
  }

  const initial = evaluateGrounded(confirmedIds, activeRevisionMap);

  return {
    cyclesDetected,
    justificationsByConclusion,
    activeDerived: initial.activeDerived,
    retractedDerived: initial.retractedDerived,
    /**
     * Simulates retracting one or more premise IDs (or bumping a premise's revision)
     * and returns which derived conclusions survive via independent proofs vs. get retracted.
     */
    retractPremises(retractedIds = [], revisedRevisions = {}) {
      const nextConfirmed = new Set(confirmedIds);
      for (const rid of retractedIds) nextConfirmed.delete(rid);
      const nextRev = new Map(activeRevisionMap);
      for (const [id, rev] of Object.entries(revisedRevisions)) {
        nextRev.set(id, rev);
      }
      return evaluateGrounded(nextConfirmed, nextRev);
    }
  };
}
