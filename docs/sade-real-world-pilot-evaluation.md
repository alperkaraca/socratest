# SADE Real-World Pilot Evaluation (Phase 5F)

**Project:** SocraTest / SADE  
**Creator & Lead Developer:** Alper Karaca ([https://github.com/alperkaraca](https://github.com/alperkaraca))  
**Repository:** [https://github.com/alperkaraca/socratest](https://github.com/alperkaraca/socratest)  
**Pilot Application:** `SADE İddia Atölyesi` (`pilots/sade-argument-workbench`)  
**SDK Under Test:** `@sade-local-rc/core@0.1.0-rc.1` (48 public exports, offline tarball install)  
**Baseline Verified CI:** Commit `af36281` — GitHub Actions Run `49056062262` ([link](https://github.com/alperkaraca/socratest/actions/runs/49056062262)) — Node 22/24/26 `533/533 PASS`, `0 annotations`, Chromium E2E PASS, 5/5 evaluations PASS  
**Phase 5F CI Status:** `PENDING NEW CI VERIFICATION` (verified locally on Linux sandbox; awaiting push to GitHub Actions)

---

## 1. Executive Summary & Three Separate Verdicts

| Evaluation Dimension | Status Verdict | Basis |
| :--- | :--- | :--- |
| **Pilot Product Engineering** | `READY FOR CONTROLLED USER PILOT` | Independent browser product installed from packed tarball (`@sade-local-rc/core@0.1.0-rc.1`), zero SocraTest UI/Worker/D1/LLM dependencies, 100% pass across automated Node & real Headless Chromium E2E (`P5F-UX-01..18`). |
| **Human Pilot Evidence** | `HUMAN PILOT NOT CONDUCTED` | No external human participants have run usability sessions yet. Zero fabricated human metrics are reported. Section 5 defines the privacy-first 3–5 volunteer protocol. |
| **Public Distribution & Licensing** | `OWNER DECISION PENDING` | No `LICENSE` file exists in repository root. Public release, npm publication, and licensing remain gated on Alper Karaca's explicit decision. |

---

## 2. Measured Performance & Resource Footprint

All timings below were measured directly via `node --input-type=module` against the real offline-installed `@sade-local-rc/core@0.1.0-rc.1` tarball on the sandbox environment (`Linux x64`, `2 vCPU`, `Node v18.20.4`; CI matrix verifies `Node 22/24/26`):

| Metric | Measured Value | Notes |
| :--- | :--- | :--- |
| Isolated SDK build + `npm pack` + offline `npm install` + pilot staging | `1,010.89 ms` | Full clean stage outside `REPO_ROOT` |
| ESM bundle dynamic import (`dist/index.js`) | `9.66 ms` | Single self-contained ESM file, zero runtime dependencies |
| 2-premise Modus Ponens (`accept` x2 + `reason()` + `evaluateQuery()`) | `6.48 ms` | Deterministic `entailed`, 1 replay-verified proof |
| Session `snapshot()` + clean `restore()` roundtrip | `1.27 ms` | JSON-serializable state with atomic rollback on malformed input |
| Real Headless Chromium E2E full 18-step lifecycle (`P5F-UX-01..18`) | `1,911.03 ms` | Zero console errors, zero page errors, zero external network requests |
| Installed SDK bundle (`vendor/sade-core/index.js`) | `459,105 bytes` (`105,673 bytes` gzip) | SHA-256 `69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc` |
| Pilot frontend (`index.html` + `app.js` + `styles.css`) | `34,050 bytes` total | `10,617 B` HTML + `16,872 B` JS + `6,561 B` CSS; zero external CDN |

---

## 3. Developer Integration Effort & API Friction Log

Building `SADE İddia Atölyesi` strictly against the installed `@sade-local-rc/core@0.1.0-rc.1` tarball (zero imports from `src/`) revealed concrete integration realities:

1. **Integration Complexity (Low–Moderate):** A standalone browser application requires only an `<script type="importmap">` entry pointing `"@sade-local-rc/core"` to the staged `dist/index.js` bundle, ~490 lines of vanilla ESM UI code (`app.js`), and zero build toolchain or backend services.
2. **Observed API Friction Points (Candidate Improvements for Future `0.2.0` — NOT Altered in `0.1.0-rc.1`):**
   - **Structured Draft Boilerplate:** Constructing a structured proposition record requires passing `kind`, `atom`, `conditions` (for rules), `statement`, `quote`, `negated`, `modality`, `scope`, and `ast` together. A small ergonomic helper like `createLiteralDraft()` / `createRuleDraft()` in a future minor release would cut consumer boilerplate without changing core semantics.
   - **Query Evaluation Requires Calling `session.reason()` First:** Consumers pass the result of `session.reason()` into `evaluateQuery(reasonRes, ast, opts)`. While explicit and side-effect-free, documenting this two-step pattern prominently in consumer quickstarts prevents confusion.
   - **Proof Replay `recordMap` Assembly:** Calling `verifyProofTrace(proof, recordMap, conclusion.ast)` requires the host app to merge `session.list()` and `reasonRes.derived` into a `Map`. A convenience wrapper on `session` (e.g., `session.verifyProof(proof)`) would simplify UI Proof Inspectors in a future release.
   - **Conservative Free-Text Extraction:** `buildPropositionDraft(rawText)` intentionally abstains (`unformalized`) on vague or hedged natural language. This is a **safety strength**, not a bug, but UI copy must explain to end users *why* a free-text sentence was not automatically formalized.

---

## 4. Scientific Integrity & Epistemic Transparency Check

The pilot product enforces all SADE formal reasoning invariants directly in the UI:

- **Explicit User Consent Gate:** Both structured and free-text inputs generate a visible draft review card first. Unconfirmed or rejected drafts never enter `session.list()` or `session.reason()`.
- **Conditional Entailment Framing:** Every `entailed` result and verified proof explicitly states: *"Bu sonuç, seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir"* — never claiming absolute real-world truth.
- **Paraconsistent Contradiction Handling:** Conflicting premises (`P` and `¬P`) surface `both` while unrelated queries remain `unknown` (Principle of Explosion prevented).
- **TMS Revision & Stale Proof Retraction:** Flipping or removing a supporting premise immediately recomputes derivations and removes invalidated proofs from the Proof Inspector.
- **Experimental Strategy Isolation:** `session.selectStrategy(...)` is strictly optional, user-triggered, and labeled `[Experimental · <strategy>]`.

---

## 5. Human Usability Pilot Protocol (`NOT_CONDUCTED — HUMAN PILOT PENDING`)

**Current Status:** `NOT_CONDUCTED — HUMAN PILOT PENDING`  
No human user trials have been executed yet. Before promoting SADE beyond private local tarball distribution, run a controlled, privacy-first human pilot:

- **Cohort:** 3–5 volunteer participants (mix of non-technical thinkers, students, and 1–2 developers) running locally on `http://127.0.0.1`.
- **Privacy Guard:** Zero telemetry, zero cloud sync, zero personal data collection; participants may export/discard local JSON snapshots at will.
- **Structured 5-Task Script (15–20 minutes per participant):**
  1. Add a conditional rule and a supporting fact, confirm both via the draft review gate, and query the derived conclusion.
  2. Open the Proof Inspector and explain in their own words what the system proved and what it did *not* prove.
  3. Enter an ambiguous free-text sentence and observe the conservative `unformalized` warning.
  4. Introduce a contradictory premise, observe `both` vs. `unknown`, then revise or remove a premise to watch the proof retract.
  5. Export a JSON snapshot, reset the session, and re-import the snapshot.
- **Go/No-Go Thresholds for Next Phase:**
  - `>= 80%` unassisted completion of Tasks 1, 4, and 5.
  - `100%` participant comprehension that `entailed` means conditional derivation from confirmed premises (zero false belief in "AI objective truth").
  - Zero unhandled UI errors or data-loss events.
