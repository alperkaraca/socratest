/**
 * Socratest Sprint 04.1 — Stephen Toulmin Structural Argument Analyzer
 *
 * Components: Claim, Grounds, Warrant, Backing, Qualifier, Rebuttal.
 *
 * Scientific invariants:
 * - Missing warrant, backing, or grounds is NEVER classified as a logical error;
 *   it is surfaced as a structural inquiry target.
 * - Toulmin completeness is NOT formal proof validity.
 * - Explicit rebuttals / exceptions are NEVER misclassified as classical contradictions.
 * - Turkish Unicode word boundaries are respected (avoiding ASCII \b failure on Ç/Ö/Ş/Ü/İ/Ğ).
 * - Qualifiers like "Çoğunlukla" NEVER auto-generate numeric probabilities or fuzzy degrees.
 * - Grounds and Backing are kept distinct (grounds are not duplicated into backing by keyword alone).
 */
import { normalizeWhitespace } from "../core/model.js";

const TR_BOUNDARY_START = `(?:^|[\\s,;:(["'«“])`;
const TR_BOUNDARY_END = `(?=$|[\\s.,;:!?)\\]"'»”])`;

function trPhraseRe(alternatives) {
  return new RegExp(`${TR_BOUNDARY_START}(${alternatives})${TR_BOUNDARY_END}`, "i");
}

const QUALIFIER_PATTERNS = [
  {
    re: trPhraseRe("her\\s+zaman\\s+değil"),
    label: "sınırlı / istisnalı",
    qualifierKind: "defeasible_condition"
  },
  {
    re: trPhraseRe("her\\s+zaman|kesinlikle|mutlaka|hiçbir\\s+koşulda|asla|istisnasız"),
    label: "mutlak / evrensel",
    qualifierKind: "universal_quantifier"
  },
  {
    re: trPhraseRe("genellikle|çoğunlukla|çoğu\\s+durumda|büyük\\s+ölçüde|olağan\\s+koşullarda"),
    label: "genel eğilim",
    qualifierKind: "general_tendency"
  },
  {
    re: trPhraseRe("bazen|kısmen|bazı\\s+durumlarda|bazı\\s+koşullarda|belirli\\s+şartlarda|çoğu\\s+zaman"),
    label: "sınırlı / koşullu",
    qualifierKind: "defeasible_condition"
  },
  {
    re: trPhraseRe("muhtemelen|olabilir|belki|büyük\\s+ihtimalle"),
    label: "epistemik belirsizlik",
    qualifierKind: "epistemic_uncertainty"
  }
];

/**
 * Builds an explainable Toulmin representation for a mined argument + its component map.
 */
export function buildToulminAnalysis(argumentRecord, components = [], relations = []) {
  const byId = new Map(components.map(c => [c.componentId, c]));
  const claimComp = byId.get(argumentRecord.claimId) || null;
  const groundsComps = (argumentRecord.premiseIds || []).map(id => byId.get(id)).filter(Boolean);
  const groundIds = new Set(groundsComps.map(g => g.componentId));

  const rebuttalRels = relations.filter(
    r => r.toId === argumentRecord.claimId && (r.relationType === "exception_to" || r.relationType === "rebuts")
  );
  const rebuttalComps = rebuttalRels.map(r => byId.get(r.fromId)).filter(Boolean);

  // Separate Backing from Grounds: only components that explicitly support a ground or warrant
  // (never duplicating the same ground into backing merely because it mentions "deney"/"veri")
  const backingRels = relations.filter(
    r => r.relationType === "supports" && groundIds.has(r.toId) && !groundIds.has(r.fromId)
  );
  const backing = backingRels
    .map(r => byId.get(r.fromId))
    .filter(Boolean)
    .map(b => ({ componentId: b.componentId, text: b.text, evidenceStatus: b.evidenceStatus || "claimed_supporting_evidence" }));

  const fullText = [
    claimComp?.text || "",
    ...groundsComps.map(g => g.text),
    ...rebuttalComps.map(r => r.text)
  ].join(" ");

  let qualifier = null;
  for (const qp of QUALIFIER_PATTERNS) {
    const m = fullText.match(qp.re);
    if (m && m[1]) {
      qualifier = {
        phrase: normalizeWhitespace(m[1]),
        category: qp.label,
        qualifierKind: qp.qualifierKind,
        generatesNumericDegree: false,
        isFuzzyMembership: false,
        isNumericProbability: false
      };
      break;
    }
  }

  const warrantCandidates = (argumentRecord.assumptionCandidates || []).map(w => ({
    text: w.text,
    confirmationStatus: w.confirmationStatus || "unconfirmed_assumption_candidate",
    verificationQuestionTr:
      w.verificationQuestionTr ||
      "Bu gerekçenin sonucu desteklediğini mi düşünüyorsun, yoksa sonucu zorunlu kıldığını mı?"
  }));

  const inquiryTargets = [];
  if (groundsComps.length === 0) {
    inquiryTargets.push({ target: "grounds", reasonTr: "İddianın dayandığı gerekçe henüz belirtilmedi." });
  }
  if (warrantCandidates.length > 0) {
    inquiryTargets.push({ target: "warrant", reasonTr: "Gerekçe ile iddia arasındaki köprü (warrant) henüz açıkça onaylanmadı." });
  }
  if (backing.length === 0 && groundsComps.length > 0) {
    inquiryTargets.push({ target: "backing", reasonTr: "Bağlantıyı destekleyen ek dayanak veya örnek henüz belirtilmedi." });
  }
  if (rebuttalComps.length > 0) {
    inquiryTargets.push({ target: "rebuttal_priority", reasonTr: "İstisna / itiraz koşulu belirtilmiş; değer önceliği netleştirilebilir." });
  }

  return {
    argumentId: argumentRecord.argumentId,
    claim: claimComp ? { componentId: claimComp.componentId, text: claimComp.text } : null,
    grounds: groundsComps.map(g => ({ componentId: g.componentId, text: g.text })),
    warrant: warrantCandidates.length > 0 ? warrantCandidates[0] : null,
    warrantCandidates,
    backing,
    qualifier,
    rebuttal: rebuttalComps.map(r => ({ componentId: r.componentId, text: r.text })),
    isFormalProofValidity: false,
    isClassicalContradiction: false,
    inquiryTargets,
    summaryTr: normalizeWhitespace(
      [
        claimComp ? `İddia: ${claimComp.text}` : "",
        groundsComps.length ? `Gerekçe: ${groundsComps.map(g => g.text).join("; ")}` : "",
        qualifier ? `Niteleyici: ${qualifier.phrase} (${qualifier.category})` : "",
        rebuttalComps.length ? `İstisna/İtiraz: ${rebuttalComps.map(r => r.text).join("; ")}` : ""
      ].filter(Boolean).join(" | ")
    )
  };
}
