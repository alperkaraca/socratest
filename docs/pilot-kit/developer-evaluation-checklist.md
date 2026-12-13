# Independent Developer Evaluation Checklist (Track B)

**Protocol:** `sade-track-b-developer-eval@1.0.0`  
**SDK Under Evaluation:** `@sade-local-rc/core@0.1.0-rc.1` (offline packed tarball)

## 1. Strict Consumer Boundary Rule

The evaluator MUST work in a fresh directory **outside** the SocraTest repository and install `@sade-local-rc/core` strictly from the packed `.tgz` file (`npm install --offline --ignore-scripts ./sade-local-rc-core-0.1.0-rc.1.tgz`). Importing `../src/` or any internal repository module invalidates boundary compliance.

## 2. Evaluation Tasks (`D1`–`D7`)

- [ ] **D1 (`D1_OFFLINE_INSTALL`):** Pack and install `@sade-local-rc/core@0.1.0-rc.1` offline in an external project directory.
- [ ] **D2 (`D2_TYPESCRIPT_SETUP`):** Import public symbols in a `strict: true` TypeScript file and verify `tsc --noEmit` passes.
- [ ] **D3 (`D3_SESSION_PROPOSITIONS`):** Create a session (`createSession`) and accept a confirmed literal and conditional rule.
- [ ] **D4 (`D4_QUERY_EVALUATION`):** Run `session.reason()` and `evaluateQuery(...)` with explicit `{ scope, modality }`.
- [ ] **D5 (`D5_PROOF_VERIFICATION`):** Verify generated proof with `verifyProofTrace(...)` and format with `explainProofTr(...)`.
- [ ] **D6 (`D6_SNAPSHOT_RESTORE`):** Export `session.snapshot()`, restore into a new session, and verify atomic rollback on a malformed payload.
- [ ] **D7 (`D7_MULTISESSION_ISOLATION`):** Run two independent sessions concurrently and verify zero cross-session state or proof ID leakage.

## 3. Quantitative & Structured Qualitative Metrics

- **Offline install succeeded:** `true / false`
- **Time to first successful inference (ms / min):** `________`
- **Unassisted tasks completed (`0–7`):** `________`
- **Documentation clarity (`1–5`):** `________`
- **Integration errors encountered:** `________`
- **API friction notes (optional, separately consented, no personal identifiers):** `________`
