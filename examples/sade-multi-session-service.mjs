/**
 * SADE — Multi-Session Service Architecture Example (Phase 5E)
 *
 * Project: SocraTest / SADE
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 *
 * Demonstrates a tenant-isolated multi-session reasoning service using only
 * the independent SADE public API (`src/sade/index.js`):
 *   - Independent per-tenant session lifecycle (create, explicit consent, reason,
 *     proof replay, JSON snapshot/restore, cleanup)
 *   - Strict isolation of session-local proof IDs (`${tenantId}:${proofId}`)
 *   - Zero leakage between concurrent/interleaved tenant sessions
 *   - Atomic rollback protection against malformed external snapshots
 *
 * Usage:
 *   node examples/sade-multi-session-service.mjs
 */

import {
  SADE_PUBLIC_API_VERSION,
  createSession,
  AST,
  formatAst,
  evaluateQuery,
  verifyProofTrace
} from "../src/sade/index.js";

export function createMultiSessionReasoningService() {
  const sessions = new Map();

  function getOrCreate(tenantSessionId) {
    if (!sessions.has(tenantSessionId)) {
      sessions.set(tenantSessionId, createSession());
    }
    return sessions.get(tenantSessionId);
  }

  return {
    createTenantSession(tenantSessionId) {
      if (typeof tenantSessionId !== "string" || !tenantSessionId.trim()) {
        throw new TypeError("tenantSessionId must be a non-empty string.");
      }
      const session = createSession();
      sessions.set(tenantSessionId, session);
      return tenantSessionId;
    },

    acceptConfirmed(tenantSessionId, draft, source) {
      const session = getOrCreate(tenantSessionId);
      return session.accept(draft, source, "user");
    },

    evaluateAndVerify(tenantSessionId, queryAst, context) {
      const session = getOrCreate(tenantSessionId);
      const result = session.reason();
      const query = evaluateQuery(result, queryAst, context);
      const recordMap = new Map([
        ...session.list().map((r) => [r.id, r]),
        ...result.derived.map((d) => [d.id, d])
      ]);
      const verifiedProofs = result.proofs.map((proof) => {
        const conclusion = recordMap.get(proof.conclusionId);
        const replay = conclusion
          ? verifyProofTrace(proof, recordMap, conclusion.ast)
          : { verified: false, reason: "missing_conclusion" };
        return {
          scopedProofId: `${tenantSessionId}:${proof.proofId}`,
          localProofId: proof.proofId,
          verified: replay.verified
        };
      });
      return {
        tenantSessionId,
        propositionCount: session.list().length,
        derivedCount: result.derived.length,
        queryStatus: query.status,
        verifiedProofs,
        allProofsVerified:
          result.allProofsVerified && verifiedProofs.every((p) => p.verified)
      };
    },

    exportSnapshotJson(tenantSessionId) {
      const session = getOrCreate(tenantSessionId);
      return JSON.stringify(session.snapshot());
    },

    restoreSnapshotJson(tenantSessionId, snapshotJson) {
      const session = getOrCreate(tenantSessionId);
      const parsed = JSON.parse(snapshotJson);
      session.restore(parsed);
      return session.list().length;
    },

    destroyTenantSession(tenantSessionId) {
      const session = sessions.get(tenantSessionId);
      if (session) {
        session.clear();
        sessions.delete(tenantSessionId);
        return true;
      }
      return false;
    },

    activeSessionCount() {
      return sessions.size;
    }
  };
}

// Run demonstration when invoked directly
const isDirectRun =
  process.argv[1] && process.argv[1].endsWith("sade-multi-session-service.mjs");

if (isDirectRun) {
  console.log(`=== SADE Multi-Session Service Demo (API v${SADE_PUBLIC_API_VERSION}) ===`);
  console.log("Project: SocraTest / SADE | Lead Developer: Alper Karaca (https://github.com/alperkaraca)");

  const service = createMultiSessionReasoningService();
  service.createTenantSession("tenant-alpha");
  service.createTenantSession("tenant-beta");

  // Tenant Alpha: Public ethics domain
  service.acceptConfirmed(
    "tenant-alpha",
    {
      kind: "literal",
      atom: "acik_veri",
      statement: "Açık veri politikası uygulanıyor.",
      quote: "Açık veri politikası uygulanıyor.",
      negated: false,
      modality: "descriptive",
      scope: "kamu_yonetimi",
      ast: AST.prop("acik_veri")
    },
    "Açık veri politikası uygulanıyor."
  );
  service.acceptConfirmed(
    "tenant-alpha",
    {
      kind: "rule",
      atom: "denetlenebilirlik",
      conditions: ["acik_veri"],
      statement: "Açık veri politikası uygulanıyorsa denetlenebilirlik artar.",
      quote: "Açık veri politikası uygulanıyorsa denetlenebilirlik artar.",
      negated: false,
      modality: "descriptive",
      scope: "kamu_yonetimi",
      ast: AST.implies(AST.prop("acik_veri"), AST.prop("denetlenebilirlik"))
    },
    "Açık veri politikası uygulanıyorsa denetlenebilirlik artar."
  );

  // Tenant Beta: Philosophy of science domain
  service.acceptConfirmed(
    "tenant-beta",
    {
      kind: "literal",
      atom: "yanlislanabilirlik",
      statement: "Kuram yanlışlanabilir öngörüler sunar.",
      quote: "Kuram yanlışlanabilir öngörüler sunar.",
      negated: false,
      modality: "descriptive",
      scope: "bilim_felsefesi",
      ast: AST.prop("yanlislanabilirlik")
    },
    "Kuram yanlışlanabilir öngörüler sunar."
  );
  service.acceptConfirmed(
    "tenant-beta",
    {
      kind: "rule",
      atom: "bilimsel_sinanabilirlik",
      conditions: ["yanlislanabilirlik"],
      statement: "Kuram yanlışlanabilir öngörüler sunuyorsa bilimsel sınanabilirlik sağlanır.",
      quote: "Kuram yanlışlanabilir öngörüler sunuyorsa bilimsel sınanabilirlik sağlanır.",
      negated: false,
      modality: "descriptive",
      scope: "bilim_felsefesi",
      ast: AST.implies(AST.prop("yanlislanabilirlik"), AST.prop("bilimsel_sinanabilirlik"))
    },
    "Kuram yanlışlanabilir öngörüler sunuyorsa bilimsel sınanabilirlik sağlanır."
  );

  const alphaReport = service.evaluateAndVerify(
    "tenant-alpha",
    AST.prop("denetlenebilirlik"),
    { scope: "kamu_yonetimi", modality: "descriptive" }
  );
  const betaReport = service.evaluateAndVerify(
    "tenant-beta",
    AST.prop("bilimsel_sinanabilirlik"),
    { scope: "bilim_felsefesi", modality: "descriptive" }
  );
  const crossCheck = service.evaluateAndVerify(
    "tenant-alpha",
    AST.prop("bilimsel_sinanabilirlik"),
    { scope: "bilim_felsefesi", modality: "descriptive" }
  );

  console.log("[Tenant Alpha]", JSON.stringify(alphaReport));
  console.log("[Tenant Beta]", JSON.stringify(betaReport));
  console.log("[Cross-Tenant Isolation] Alpha querying Beta's conclusion:", crossCheck.queryStatus);

  // Snapshot -> Restore into fresh Tenant Alpha Restored
  const alphaSnapJson = service.exportSnapshotJson("tenant-alpha");
  service.createTenantSession("tenant-alpha-restored");
  service.restoreSnapshotJson("tenant-alpha-restored", alphaSnapJson);
  const restoredReport = service.evaluateAndVerify(
    "tenant-alpha-restored",
    AST.prop("denetlenebilirlik"),
    { scope: "kamu_yonetimi", modality: "descriptive" }
  );
  const localParity =
    restoredReport.verifiedProofs[0]?.localProofId === alphaReport.verifiedProofs[0]?.localProofId;
  console.log(
    `[Tenant Alpha Restored] Query: ${restoredReport.queryStatus} | Local Proof ID parity: ${localParity} | Scoped ID: ${restoredReport.verifiedProofs[0]?.scopedProofId} | AST: ${formatAst(AST.prop("denetlenebilirlik"))}`
  );

  // Cleanup
  service.destroyTenantSession("tenant-alpha");
  service.destroyTenantSession("tenant-beta");
  service.destroyTenantSession("tenant-alpha-restored");
  console.log(`[Cleanup] Active sessions remaining: ${service.activeSessionCount()}`);
}
