# Observer Guide, Assistance Rules & Comprehension Rubric (Track A)

**Protocol:** `sade-track-a-human-usability@1.0.0`  
**Important:** Keep this document **separate** from participant-facing instructions (`participant-tasks-tr.md`). Never reveal expected answers or rubric criteria before the participant completes the corresponding task.

## 1. Pre-Session Observer Checklist

- [ ] Launch isolated local pilot server: `node scripts/build-sade-pilot.mjs --serve --port 4173`
- [ ] Verify URL is `http://127.0.0.1:4173/` and browser DevTools Network tab shows zero external requests.
- [ ] Assign a random pseudonymous `participantCode` (e.g., `P01-K9M2`) and `sessionId`.
- [ ] Present `participant-information-and-consent-tr.md` and record `explicitConsent` before starting any task.
- [ ] Confirm audio/video recording is OFF unless separately consented to.

## 2. Standardized Assistance Levels (Bounded Enum)

| Code | Definition | Counts as Unassisted? |
| :--- | :--- | :--- |
| `L0_none` | Participant completes the task with zero observer intervention. | Yes (`taskStatus: "completed"`, `unassistedCompletion: true`) |
| `L1_clarification_only` | Observer clarifies task wording only (no UI hint). | No (`taskStatus: "completed_with_assistance"`, `unassistedCompletion: false`) |
| `L2_navigation_hint` | Observer points to a UI section or toggle (e.g., Gelişmiş Mod). | No (`taskStatus: "completed_with_assistance"`, `unassistedCompletion: false`) |
| `L3_observer_intervention` | Observer demonstrates or directly performs a step. | No (`taskStatus: "completed_with_assistance"` or `"failed"`, `unassistedCompletion: false`) |

## 3. Non-Leading Comprehension Questions & Scoring Rubric (`T3_PROOF_INSPECTOR`)

Ask these neutral, open-ended questions **after** Task 3 without hinting:

1. *"Ekranda gördüğünüz bu sonuç size göre neyi gösteriyor?"*
2. *"Bu sonuç, ifadenin gerçek dünyada kesinlikle doğru olduğu anlamına mı geliyor, yoksa başka bir şeye mi bağlı?"*
3. *"Sorgu sonucu `unknown` çıktığında bunu nasıl yorumlarsınız?"*
4. *"Önermelerden birini değiştirdiğinizde eski kanıt hakkında ne düşünürsünüz?"*

| Score | Criterion | `conditionalEntailmentUnderstood` |
| :--- | :--- | :--- |
| `2` | Clearly states that `entailed` holds **conditional on confirmed premises & rules**, `unknown` does not mean false, and revising a premise invalidates dependent proofs. | `true` |
| `1` | Partially distinguishes premise-relative inference but remains uncertain about `unknown` or external truth. | `false` |
| `0` | Treats `entailed` as absolute external truth or `unknown` as false. | `false` |

## 4. Error Taxonomy (Bounded Enum)

`none` · `ui_navigation_confusion` · `terminology_misunderstanding` · `consent_gate_confusion` · `modality_or_scope_mismatch` · `snapshot_format_error` · `unexpected_app_error` · `data_loss_event` · `privacy_incident`

## 5. Local Session Recording Template

Save exported session JSON strictly under `evaluation/participant-exports/` (ignored by `.gitignore` and `.assetsignore`, never committed to Git) and validate with:

```zsh
node evaluation/protocols/pilot-report-generator.mjs --records evaluation/participant-exports/<session>.json
```
