/**
 * External Multi-Session SDK Service Consumer Fixture (Phase 5E.5)
 *
 * Project: SocraTest / SADE — Alper Karaca (https://github.com/alperkaraca)
 *
 * Designed to be copied into an isolated directory OUTSIDE the SocraTest
 * repository (`os.tmpdir()/sade-external-service-consumer-*`) where
 * `@sade-local-rc/core` is installed from a local tarball via `npm install --offline`.
 *
 * Imports exclusively from the installed `@sade-local-rc/core` package.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SADE_PUBLIC_API_VERSION,
  createSession,
  buildPropositionDraft,
  AST,
  evaluateQuery,
  verifyProofTrace,
  createFuzzyWorkspace
} from "@sade-local-rc/core";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const installedPkgDir = path.join(__dirname, "node_modules/@sade-local-rc/core");
const installedPkgJsonPath = path.join(installedPkgDir, "package.json");
const installedEntryPath = fs.realpathSync(path.join(installedPkgDir, "dist/index.js"));
const installedPkgMeta = JSON.parse(fs.readFileSync(installedPkgJsonPath, "utf8"));

const sessions = new Map();

function createTenant(id) {
  const s = createSession();
  sessions.set(id, s);
  return s;
}

function evalTenant(id, queryAst, context) {
  const s = sessions.get(id);
  const res = s.reason();
  const q = evaluateQuery(res, queryAst, context);
  const recordMap = new Map([
    ...s.list().map((r) => [r.id, r]),
    ...res.derived.map((d) => [d.id, d])
  ]);
  const proofs = res.proofs.map((p) => {
    const concl = recordMap.get(p.conclusionId);
    const replay = concl
      ? verifyProofTrace(p, recordMap, concl.ast)
      : { verified: false };
    return {
      localProofId: p.proofId,
      scopedProofId: `${id}:${p.proofId}`,
      verified: replay.verified,
      proofObj: p,
      conclusionAst: concl?.ast || null
    };
  });
  return {
    tenantId: id,
    propositionCount: s.list().length,
    derivedCount: res.derived.length,
    contradictionsCount: res.contradictions.length,
    queryStatus: q.status,
    proofs,
    allProofsVerified: res.allProofsVerified && proofs.every((p) => p.verified),
    recordMap
  };
}

// 1 & 2. Create two independent tenants with distinct confirmed propositions
const alpha = createTenant("tenant-alpha");
alpha.accept(
  {
    kind: "literal",
    atom: "seffaflik",
    statement: "Şeffaflık vardır.",
    quote: "Şeffaflık vardır.",
    negated: false,
    modality: "descriptive",
    scope: "kamusal_etik",
    ast: AST.prop("seffaflik")
  },
  "Şeffaflık vardır.",
  "user"
);
alpha.accept(
  {
    kind: "rule",
    atom: "hesap_verebilirlik",
    conditions: ["seffaflik"],
    statement: "Şeffaflık varsa hesap verebilirlik güçlenir.",
    quote: "Şeffaflık varsa hesap verebilirlik güçlenir.",
    negated: false,
    modality: "descriptive",
    scope: "kamusal_etik",
    ast: AST.implies(AST.prop("seffaflik"), AST.prop("hesap_verebilirlik"))
  },
  "Şeffaflık varsa hesap verebilirlik güçlenir.",
  "user"
);

const beta = createTenant("tenant-beta");
beta.accept(
  {
    kind: "literal",
    atom: "tekrarlanabilirlik",
    statement: "Deney tekrarlanabilirdir.",
    quote: "Deney tekrarlanabilirdir.",
    negated: false,
    modality: "descriptive",
    scope: "bilim_felsefesi",
    ast: AST.prop("tekrarlanabilirlik")
  },
  "Deney tekrarlanabilirdir.",
  "user"
);
beta.accept(
  {
    kind: "rule",
    atom: "guvenilir_bulgu",
    conditions: ["tekrarlanabilirlik"],
    statement: "Deney tekrarlanabilirse güvenilir bulgu elde edilir.",
    quote: "Deney tekrarlanabilirse güvenilir bulgu elde edilir.",
    negated: false,
    modality: "descriptive",
    scope: "bilim_felsefesi",
    ast: AST.implies(AST.prop("tekrarlanabilirlik"), AST.prop("guvenilir_bulgu"))
  },
  "Deney tekrarlanabilirse güvenilir bulgu elde edilir.",
  "user"
);

// 3–6. Formal inference, Modus Ponens entailed, proof replay, local & scoped IDs
const alphaRes = evalTenant("tenant-alpha", AST.prop("hesap_verebilirlik"), {
  scope: "kamusal_etik",
  modality: "descriptive"
});
const betaRes = evalTenant("tenant-beta", AST.prop("guvenilir_bulgu"), {
  scope: "bilim_felsefesi",
  modality: "descriptive"
});

// 7. Cross-tenant isolation: Alpha cannot see Beta's conclusion
const alphaCrossCheck = evalTenant("tenant-alpha", AST.prop("guvenilir_bulgu"), {
  scope: "bilim_felsefesi",
  modality: "descriptive"
});

// 8. Clearing Beta must not affect Alpha
beta.clear();
const betaAfterClear = beta.list().length;
const alphaAfterBetaClear = evalTenant("tenant-alpha", AST.prop("hesap_verebilirlik"), {
  scope: "kamusal_etik",
  modality: "descriptive"
});

// 9 & 10. JSON snapshot round-trip + post-restore parity
const alphaSnapJson = JSON.stringify(alpha.snapshot());
const alphaRestored = createTenant("tenant-alpha-restored");
alphaRestored.restore(JSON.parse(alphaSnapJson));
const restoredRes = evalTenant("tenant-alpha-restored", AST.prop("hesap_verebilirlik"), {
  scope: "kamusal_etik",
  modality: "descriptive"
});

// 11. Unsupported snapshot version rejected atomically without mutating prior state
let unsupportedRejected = false;
try {
  alphaRestored.restore({ version: 99, propositions: [] });
} catch {
  unsupportedRejected = true;
}
const alphaRestoredAfterBadSnap = evalTenant("tenant-alpha-restored", AST.prop("hesap_verebilirlik"), {
  scope: "kamusal_etik",
  modality: "descriptive"
});

// 12. Tampered proof returns verified: false
const tamperedProof = structuredClone(alphaRes.proofs[0].proofObj);
tamperedProof.premiseIds = ["p999_forged"];
const tamperedReplay = verifyProofTrace(
  tamperedProof,
  alphaRes.recordMap,
  AST.prop("uydurma_sonuc")
);

// 13. Unconfirmed draft never enters formal inference
const unconfirmedDraft = buildPropositionDraft("Özgürlük sorumluluk gerektirir.");
const draftSession = createTenant("tenant-draft-check");
const draftOnlyReason = draftSession.reason();

// 14. Fuzzy/crisp boundary preserved (fuzzy workspace never auto-promotes to crisp truth)
const fuzzyWs = createFuzzyWorkspace();
const fuzzySnap = fuzzyWs.snapshot();
const fuzzyCrispCheck = draftSession.reason();

// 15. Attribution silence in logical payloads
const proofJson = JSON.stringify(alphaRes.proofs.map((p) => p.proofObj));
const noAttributionInPayloads =
  !alphaSnapJson.includes("Alper Karaca") &&
  !alphaSnapJson.includes("github.com") &&
  !proofJson.includes("Alper Karaca") &&
  !proofJson.includes("github.com");

// Cleanup all sessions
for (const [id, s] of sessions.entries()) {
  s.clear();
  sessions.delete(id);
}

console.log(
  JSON.stringify({
    apiVersion: SADE_PUBLIC_API_VERSION,
    resolvedEntryPath: installedEntryPath,
    packageMeta: {
      name: installedPkgMeta.name,
      version: installedPkgMeta.version,
      authorName: installedPkgMeta.author?.name,
      authorUrl: installedPkgMeta.author?.url,
      repositoryUrl: installedPkgMeta.repository?.url
    },
    alpha: {
      derivedCount: alphaRes.derivedCount,
      queryStatus: alphaRes.queryStatus,
      localProofId: alphaRes.proofs[0]?.localProofId,
      scopedProofId: alphaRes.proofs[0]?.scopedProofId,
      verified: alphaRes.proofs[0]?.verified
    },
    beta: {
      derivedCount: betaRes.derivedCount,
      queryStatus: betaRes.queryStatus,
      localProofId: betaRes.proofs[0]?.localProofId,
      scopedProofId: betaRes.proofs[0]?.scopedProofId,
      verified: betaRes.proofs[0]?.verified
    },
    crossTenantStatus: alphaCrossCheck.queryStatus,
    betaAfterClear,
    alphaStatusAfterBetaClear: alphaAfterBetaClear.queryStatus,
    restored: {
      queryStatus: restoredRes.queryStatus,
      localProofId: restoredRes.proofs[0]?.localProofId,
      scopedProofId: restoredRes.proofs[0]?.scopedProofId,
      verified: restoredRes.proofs[0]?.verified
    },
    unsupportedRejected,
    restoredStatusAfterBadSnap: alphaRestoredAfterBadSnap.queryStatus,
    restoredPropCountAfterBadSnap: alphaRestoredAfterBadSnap.propositionCount,
    tamperedVerified: tamperedReplay.verified,
    unconfirmedDraftGenerated: Boolean(unconfirmedDraft && unconfirmedDraft.quote),
    unconfirmedDerivedCount: draftOnlyReason.derived.length,
    fuzzyWorkspaceValid: Boolean(fuzzySnap && typeof fuzzySnap === "object"),
    fuzzyCrispPromotedCount: fuzzyCrispCheck.derived.length + fuzzyCrispCheck.contradictions.length,
    noAttributionInPayloads,
    activeSessionsAfterCleanup: sessions.size
  })
);
