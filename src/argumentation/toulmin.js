/**
 * Socratest Sprint 04 — Stephen Toulmin Structural Argument Analyzer
 *
 * Components: Claim, Grounds, Warrant, Backing, Qualifier, Rebuttal.
 *
 * Scientific invariants:
 * - Missing warrant, backing, or grounds is NEVER classified as a logical error;
 *   it is surfaced as a structural inquiry target.
 * - Toulmin completeness is NOT formal proof validity.
 * - Explicit rebuttals / exceptions (e.g. "ancak bir insanın hayatını kurtarmak için...")
 *   are NEVER misclassified as classical contradictions.
 */
import { normalizeWhitespace } from "../core/model.js";

const QUALIFIER_PATTERNS = [
  { re: /\b(?:her\s+zaman|kesinlikle|mutlaka|hiçbir\s+koşulda|asla)\b/i, label: "mutlak / evrensel" },
  { re: /\b(?:genellikle|çoğunlukla|çoğu\s+durumda|büyük\s+ölçüde)\b/i, label: "genel eğilim" },
  { re: /\b(?:bazen|kısmen|bazı\s+durumlarda|çoğu\s+zaman)\b/i, label: "sınırlı / kısmi" },
  { re: /\b(?:muhtemelen|olabilir|belki)\b/i, label: "olasılıksal / belirsiz" }
];

const BACKING_RE = /(?:araştırma|istatistik|deney|hukuk|anayasa|etik\s+ilke|bilimsel|tarihsel|çalışma)/i;

/**
 * Builds an explainable Toulmin representation for a mined argument + its component map.
 */
export function buildToulminAnalysis(argumentRecord, components = [], relations = []) {
  const byId = new Map(components.map(c => [c.componentId, c]));
  const claimComp = byId.get(argumentRecord.claimId) || null;
  const groundsComps = (argumentRecord.premiseIds || []).map(id => byId.get(id)).filter(Boolean);
  const rebuttalRels = relations.filter(
    r => r.toId === argumentRecord.claimId && (r.relationType === "exception_to" || r.relationType === "rebuts")
  );
  const rebuttalComps = rebuttalRels.map(r => byId.get(r.fromId)).filter(Boolean);

  const fullText = [
    claimComp?.text || "",
    ...groundsComps.map(g => g.text),
    ...rebuttalComps.map(r => r.text)
  ].join(" ");

  let qualifier = null;
  for (const qp of QUALIFIER_PATTERNS) {
    const m = fullText.match(qp.re);
    if (m) {
      qualifier = { phrase: m[0], category: qp.label };
      break;
    }
  }

  const warrantCandidates = (argumentRecord.assumptionCandidates || []).map(w => ({
    text: w.text,
    confirmationStatus: w.confirmationStatus || "unconfirmed_assumption_candidate",
    verificationQuestionTr: w.verificationQuestionTr || ""
  }));

  const backing = groundsComps.filter(g => g.componentType === "evidence" || BACKING_RE.test(g.text)).map(g => ({
    componentId: g.componentId,
    text: g.text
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
    isFormalProofValidity: false, // Toulmin completeness is NOT formal proof validity
    isClassicalContradiction: false, // Rebuttal / exception is NOT a classical contradiction
    inquiryTargets,
    summaryTr: normalizeWhitespace(
      [
        claimComp ? `İddia: ${claimComp.text}` : "",
        groundsComps.length ? `Gerekçe: ${groundsComps.map(g => g.text).join("; ")}` : "",
        rebuttalComps.length ? `İstisna/İtiraz: ${rebuttalComps.map(r => r.text).join("; ")}` : ""
      ].filter(Boolean).join(" | ")
    )
  };
}
