# SADE SDK Distribution Strategy & Versioning Policy (Phase 5F)

**Project:** SocraTest / SADE  
**Creator & Lead Developer:** Alper Karaca ([https://github.com/alperkaraca](https://github.com/alperkaraca))  
**Repository:** [https://github.com/alperkaraca/socratest](https://github.com/alperkaraca/socratest)  
**Current private candidate:** `@sade-local-rc/core@0.1.0-rc.2` (48 public exports, zero third-party runtime dependencies)

**Private transfer:** `PRIVATE_TRANSFER_APPROVED` for the future private repository `alperkaraca/sadecore`. The owner authorizes closed development and internal use by authorized SADE projects. Model A, local verified tarballs shared internally, is the active model. Public distribution, npm publication and commercial licensing are closed. Public or commercial licensing retains `OWNER DECISION PENDING` status. [Owner decision](sade-licensing-decision.md)

---

## 1. Phase 5F Distribution Model Comparison (Models A–D)

| Criterion | Model A: Local Packed Tarball (`npm pack` / Private Pilot) | Model B: GitHub Release Asset / Private GitHub Packages | Model C: Monorepo Workspace Package (`packages/sade-core`) | Model D: Public npm Registry (`@alperkaraca/sade-core` or `sade-core`) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Authorization and license decisions** | Owner authorization for private local use | Separate distribution and license decision | Owner authorization for internal use | Separate public distribution and license decision |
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

## 2. Internal delivery and rollback

The owner-approved model distributes a local tarball only to authorized SADE projects. Consumers pin the candidate version and SHA-256, install offline, and retain the previous approved artifact for rollback. Record the source repo, commit, paths, hashes, author attribution and applicable third-party notices with each transfer.

The frozen research protocol continues to use the verified `@sade-local-rc/core@0.1.0-rc.1` artifact. Its reference hashes and protocol records remain tied to the original release. The historical alternatives in section 1 require separate decisions before use.

---

## 3. Versioning, RC, Changelog, Integrity & Rollback Policy

- **SemVer Discipline (`MAJOR.MINOR.PATCH[-prerelease]`):**
  - The private SDK candidate is `0.1.0-rc.2`. SocraTest application version stays `7.0.0` and the root package stays private.
  - No breaking changes to any of the 48 exported symbols in `src/sade/index.js` without incrementing the pre-release/minor version and updating `types/sade-public-api.d.ts` plus `docs/sade-api-compatibility-matrix.md`.
- **RC Promotion Criteria:** Every RC promotion requires green Node `22/24/26` CI, strict TypeScript typecheck, isolated tarball install verification, Chromium E2E, and 5/5 deterministic formal/scientific evaluation suites.
- **Integrity Verification:** Every packed tarball is verified against deterministic SHA-256 digests (`dist/index.js` and `dist/index.d.ts`) and exact 4-file tarball contents (`package.json`, `README.md`, `dist/index.js`, `dist/index.d.ts`).
- **Changelog & Rollback:** Every release candidate documents added/changed/fixed items and any schema migration notes for `session.snapshot()` / `session.restore()`. If a regression is discovered after distribution, consumers roll back to the previous verified tarball SHA-256 while the flawed version is marked deprecated (never silently overwritten).
