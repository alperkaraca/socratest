# SADE SDK Distribution Strategy & Versioning Policy (Phase 5F)

**Project:** SocraTest / SADE  
**Creator & Lead Developer:** Alper Karaca ([https://github.com/alperkaraca](https://github.com/alperkaraca))  
**Repository:** [https://github.com/alperkaraca/socratest](https://github.com/alperkaraca/socratest)  
**Current SDK Version:** `@sade-local-rc/core@0.1.0-rc.1` (48 public exports, zero third-party runtime dependencies)  
**Distribution Decision Status:** `OWNER DECISION PENDING` (no public registry publish, no GitHub Release/tag, and no new repository created in Phase 5F)

---

## 1. Distribution Model Comparison Matrix (Models A–D)

| Criterion | Model A: Local Packed Tarball (`npm pack` / Private Pilot) | Model B: GitHub Release Asset / Private GitHub Packages | Model C: Monorepo Workspace Package (`packages/sade-core`) | Model D: Public npm Registry (`@alperkaraca/sade-core` or `sade-core`) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Current Legal / License Readiness** | **Ready now** (no public license required for private local trials) | Requires license decision before public release | Internal-safe now; public publish still requires license | **Blocked** until `LICENSE` file is chosen and committed by owner |
| **2. Maintenance & Operational Overhead** | Very low (`scripts/build-sade-sdk.mjs` already deterministic) | Low–Medium (release tagging, SHA-256 release notes, checksums) | Medium (workspace refactor, CI path filters, Cloudflare `.assetsignore` care) | Medium–High (2FA, provenance, deprecation policy, issue triage) |
| **3. External Developer Ergonomics** | Low (manual `.tgz` copy + `npm install --offline`) | Medium (`npm install <release-tarball-url>` or GitHub registry auth) | Medium for internal apps; still needs tarball/publish for external repos | **Highest** (`npm install <pkg>`, standard SemVer resolution) |
| **4. Supply-Chain & Reproducibility Control** | **Maximum** (bit-for-bit verified SHA-256, zero registry exposure) | High (immutable release assets + SHA-256 checksums) | High inside monorepo | High if paired with npm Trusted Publishing / OIDC provenance |
| **5. API Stability & Breaking-Change Risk** | Safe for `0.1.0-rc.x` iteration without public lock-in | Moderate (pinned tags immutable once cut) | Safe while private | High irreversibility (npm unpublish restricted after 72h) |
| **6. Attribution & Brand Identity** | Clear in `package.json` & `README.md` | Clear on GitHub Releases under `alperkaraca/socratest` | Clear inside repo | Strongest public discoverability under owner scope |
| **7. SocraTest App Isolation Risk** | **Zero** (stages strictly outside `REPO_ROOT`, `pilots/` ignored) | Zero | Low–Medium (requires careful Wrangler asset boundary checks) | Zero once published from isolated build |
| **8. Offline & Browser-Only Support** | **Verified** (`dist/index.js` works via `<script type="importmap">`) | Verified | Verified | Verified (plus CDN mirrors if public) |
| **9. Rollback & Revocation Simplicity** | Instant (stop sharing `.tgz`) | Easy (mark pre-release/retract notes) | Easy (git revert) | Constrained (`npm deprecate`, cannot overwrite versions) |
| **10. Readiness Against Phase 5F Gates** | **Ready Today** | Ready after Human Pilot + License Decision | Optional post-pilot refactor | Ready only after Human Pilot + License Decision + `1.0.0` or `0.1.0` sign-off |

---

## 2. Concrete Recommendation

**Recommended Immediate Model: Model A (Local Packed Tarball — `@sade-local-rc/core@0.1.0-rc.1`)** until two owner-controlled gates close:

1. **Controlled Human Pilot Completion:** Complete the 3–5 volunteer protocol in `docs/sade-real-world-pilot-evaluation.md` and incorporate any ergonomics findings (e.g., draft builder helpers or `session.verifyProof`) into `0.1.0-rc.2` or `0.2.0` before locking a public registry version.
2. **Explicit License & Ownership Decision:** Finalize and commit the owner-selected `LICENSE` file per `docs/sade-licensing-decision.md`.

**Recommended Progression Path (Owner-Gated):**
- **Now (Phase 5F):** **Model A** (local `.tgz` + isolated pilot staging via `scripts/build-sade-pilot.mjs`).
- **Post-Human-Pilot & License Selection:** **Model B** (immutable GitHub Release pre-release tarball with SHA-256 manifest under `alperkaraca/socratest`) for early external adopters.
- **Public General Availability:** **Model D** (public npm under an owner-controlled scope, published only via CI with OIDC provenance once API stability reaches `0.1.0` / `1.0.0`).

---

## 3. Versioning, RC, Changelog, Integrity & Rollback Policy

- **SemVer Discipline (`MAJOR.MINOR.PATCH[-prerelease]`):**
  - Current release candidate remains `0.1.0-rc.1` (SocraTest application version remains `7.0.0`; root `package.json` remains `"private": true`).
  - No breaking changes to any of the 48 exported symbols in `src/sade/index.js` without incrementing the pre-release/minor version and updating `types/sade-public-api.d.ts` plus `docs/sade-api-compatibility-matrix.md`.
- **RC Promotion Criteria:** Every RC promotion requires green Node `22/24/26` CI, strict TypeScript typecheck, isolated tarball install verification, Chromium E2E, and 5/5 deterministic formal/scientific evaluation suites.
- **Integrity Verification:** Every packed tarball is verified against deterministic SHA-256 digests (`dist/index.js` and `dist/index.d.ts`) and exact 4-file tarball contents (`package.json`, `README.md`, `dist/index.js`, `dist/index.d.ts`).
- **Changelog & Rollback:** Every release candidate documents added/changed/fixed items and any schema migration notes for `session.snapshot()` / `session.restore()`. If a regression is discovered after distribution, consumers roll back to the previous verified tarball SHA-256 while the flawed version is marked deprecated (never silently overwritten).
