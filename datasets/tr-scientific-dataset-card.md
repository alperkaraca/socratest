# Socratest Scientific Evaluation Dataset Card (`tr-scientific-v1` & `tr-dialogue-v1`)

## 1. Provenance & Independence Disclosure
- **Dataset IDs**: `tr-scientific-v1` (300 atomic cases), `tr-dialogue-v1` (30 multi-turn dialogues, 150 turns), `tr-scientific-dev-v1` (24 dev cases), `tr-scientific-rubric-v1` (13-dimension 1–5 ordinal human evaluation rubric).
- **Provenance Class**: `developer_authored_synthetic_evaluation` (for `tr-scientific-v1` and `tr-dialogue-v1`); `development_data` (for `tr-scientific-dev-v1`).
- **Independence Caveat (§10)**: Because these datasets were authored during Sprint 05 by the same engineering workflow developing the evaluation harness, they are **NOT** an externally authored, independent academic benchmark. They must be reported strictly as developer-authored synthetic evaluation until supplemented by an externally authored or human-reviewed holdout set.

## 2. Category Distribution (`tr-scientific-v1`, N = 300)
- `semantic_attribution`: 45
- `formal_reasoning`: 45
- `fuzzy_vagueness`: 35
- `argument_toulmin`: 40
- `fallacy_counterexample`: 35
- `dialectical_strategy`: 40
- `adversarial_reasoning`: 35
- `revision_context`: 25

## 3. Philosophical Domains Covered (11 Domains)
Ethics, Epistemology, Metaphysics, Political Philosophy, Philosophy of Mind, Philosophy of Science, Free Will, Justice, Identity, Responsibility, Meaning and Value.

## 4. Contamination & Deduplication
Verified via normalized exact match and token-Jaccard similarity (threshold 0.80) against all 7 historical datasets (`tr-v014`, `tr-semantic-v1`, `tr-semantic-generalization-v1`, `tr-formal-v1`, `tr-fuzzy-v1`, `tr-argumentation-v1`, `tr-argumentation-generalization-v1`): **0 exact overlaps, 0 high-similarity overlaps**. Token-Jaccard catches lexical overlap only; semantic paraphrase equivalence requires human review.

## 5. Limitations
- Synthetic Turkish phrasing does not capture the full variability, colloquialisms, or pragmatic ambiguity of spontaneous real-world philosophical conversations.
- Multi-turn dialogue turns are not independent observations; statistical analyses aggregate at the dialogue level (clustered resampling).
