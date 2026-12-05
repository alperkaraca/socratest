/**
 * Socratest Sprint 03.5 — Grounded Socratic Dialogue Follow-ups for Fuzzy Reasoning
 *
 * Generates concise, philosophical Turkish follow-up questions strictly grounded in
 * user-confirmed fuzzy evaluations, dimensional tensions, definition mismatches,
 * and partial membership degrees. Never attributes unconfirmed views to the user.
 */

export function generateFuzzyFollowups(fuzzyResult = {}, options = {}) {
  const hints = [];
  if (!fuzzyResult || typeof fuzzyResult !== "object") return hints;

  const conflicts = Array.isArray(fuzzyResult.conflicts) ? fuzzyResult.conflicts : [];
  const observations = Array.isArray(fuzzyResult.observations)
    ? fuzzyResult.observations
    : (fuzzyResult.trace?.inputObservations || []);

  // 1. Multi-dimensional / graded tension follow-up
  for (const c of conflicts) {
    if (c.conflictType === "graded_tension") {
      const conceptLabel = c.conceptId || "bu kavram";
      hints.push({
        type: "fuzzy_graded_tension",
        conceptId: c.conceptId,
        promptTr: `"${conceptLabel}" için aynı bağlamda farklı derecelendirmeler (${(c.degrees || []).join(" ve ")}) ortaya çıktı. Bu kavramın karşılanması için bütün boyutların aynı anda sağlanması mı gerekir, yoksa bazı boyutlar diğerlerinden daha mı belirleyicidir?`,
        grounding: c
      });
    } else if (c.conflictType === "definition_mismatch") {
      hints.push({
        type: "fuzzy_definition_mismatch",
        conceptId: c.conceptId,
        promptTr: `"${c.conceptId}" için birden fazla üyelik tanımı kullanılmış görünüyor. Hangi kavramsal sınır tanımının kendi ölçütünü daha iyi yansıttığını düşünüyorsun?`,
        grounding: c
      });
    } else if (c.conflictType === "context_dependent_evaluation") {
      hints.push({
        type: "fuzzy_context_evaluation",
        conceptId: c.conceptId,
        promptTr: `"${c.conceptId}" kavramını ${(c.contexts || []).join(" ve ")} bağlamlarında ayrı değerlendirdin. Bu iki bağlam arasında kavramsal ölçütün nasıl değişiyor?`,
        grounding: c
      });
    }
  }

  // 2. Partial membership exploration (0 < μ < 1) on confirmed observations
  for (const obs of observations) {
    if (!obs || !obs.userConfirmed) continue;
    const mu = obs.membershipDegree?.value;
    if (typeof mu === "number" && mu > 0.15 && mu < 0.85) {
      if (obs.conceptId === "adalet") {
        hints.push({
          type: "fuzzy_partial_boundary",
          conceptId: obs.conceptId,
          promptTr: `Bu durumu kısmen adil (${mu}) olarak değerlendirdin. Bunu tamamen adil kabul edebilmen için hangi koşulların değişmesi gerekirdi?`,
          grounding: { observationId: obs.observationId, membershipDegree: mu }
        });
      } else if (obs.conceptId === "cesaret") {
        hints.push({
          type: "fuzzy_partial_boundary",
          conceptId: obs.conceptId,
          promptTr: `Cesaret değerlendirmende (${mu}) sence belirleyici olan korkunun az olması mı, yoksa korkuya rağmen doğru bildiğini yapabilmek mi?`,
          grounding: { observationId: obs.observationId, membershipDegree: mu }
        });
      } else if (obs.conceptId === "özgürlük") {
        hints.push({
          type: "fuzzy_partial_boundary",
          conceptId: obs.conceptId,
          promptTr: `Özgürlüğü kısmi bir derecede (${mu}) değerlendirdin. Bir insanın özgür sayılabilmesi için özgürlüğün bütün boyutlarının karşılanması mı gerekir, yoksa bazı boyutlar diğerlerinden daha mı önemlidir?`,
          grounding: { observationId: obs.observationId, membershipDegree: mu }
        });
      } else {
        hints.push({
          type: "fuzzy_partial_boundary",
          conceptId: obs.conceptId,
          promptTr: `"${obs.conceptId}" için ara bir üyelik derecesi (${mu}) belirledin. Bu kavramı tam olarak karşılanmış sayman için hangi sınırın aşılması gerekirdi?`,
          grounding: { observationId: obs.observationId, membershipDegree: mu }
        });
      }
    }
  }

  // 3. No activated rule / boundary gap
  if (fuzzyResult.status === "no_activated_rule" && (fuzzyResult.trace?.ruleIds || []).length > 0) {
    hints.push({
      type: "fuzzy_boundary_gap",
      conceptId: fuzzyResult.conceptId || "",
      promptTr: "Tanımladığın mevcut kuralların hiçbiri bu gözlemle etkinleşmedi. Kavram sınırlarında tanımlanmamış bir ara bölge olabilir mi?",
      grounding: { status: "no_activated_rule" }
    });
  }

  // Deduplicate by promptTr and cap at 4
  const seen = new Set();
  return hints.filter(h => {
    if (seen.has(h.promptTr)) return false;
    seen.add(h.promptTr);
    return true;
  }).slice(0, options.maxHints || 4);
}
