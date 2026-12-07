/**
 * Socratest Sprint 06 — Temporal Belief Model & Truth Maintenance Integration (§6.4, §12, §13)
 *
 * Core Invariants:
 * - A newer statement does NOT automatically invalidate an older statement.
 * - Distinguishes 10 temporal transition kinds:
 *   reaffirmation, clarification, qualification, scope_restriction, exception_introduction,
 *   value_reprioritization, explicit_belief_revision, retraction, unresolved_tension, different_context.
 * - Preserves original statements, valid-time and recorded-time.
 * - Integrates with TMS: superseding or retracting a belief invalidates dependent conclusions
 *   and excludes superseded beliefs from active reasoning while keeping historical evolution visible.
 */
import { normalizeWhitespace } from "../core/model.js";
import { generateMemoryId } from "./memory-model.js";

const EXPLICIT_REVISION_RE = /(?:fikrimi\s+değiştirdim|artık\s+öyle\s+düşünmüyorum|eskiden\s+.*?\s+şimdi|yanılmışım|görüşümü\s+değiştirdim|yeniden\s+değerlendirdim)/i;
const RETRACTION_RE = /(?:geri\s+alıyorum|artık\s+savunmuyorum|bu\s+düşünceyi\s+bıraktım|bunu\s+reddediyorum)/i;
const EXCEPTION_RE = /(?:istisna|hayat\w*\s+kurtar|zarar\w*\s+önle|olağanüstü|acil\s+durum|bazı\s+durumlarda|gerektiğinde|için\s+yalan\s+söylenebilir)/i;
const QUALIFICATION_RE = /(?:(?:^|[\s,;])(?:ancak|fakat|ama)(?=[\s,;]|$)|koşuluyla|şartıyla|dengelenebilir|sınır\w*\s+içinde|temel\s+bir\s+ilke\s+olmalı\s*,?\s*ancak)/i;
const SCOPE_RESTRICTION_RE = /(?:yalnızca|sadece|sırf|belli\s+durumlarda|özel\s+hayatta|kamusal\s+alanda|iş\s+ortamında)/i;
const VALUE_REPRIORITIZATION_RE = /(?:daha\s+önemli|öncelik\w*|üstün\s+tutarım|tercih\s+ederim|ağır\s+basar)/i;
const NEGATION_RE = /(?:değildir|değil|yanlıştır|asla|hiçbir\s+zaman|kabul\s+edilemez|olamaz)/i;

function tokenOverlapRatio(a, b) {
  const tok = s => new Set(
    normalizeWhitespace(s || "").toLocaleLowerCase("tr-TR")
      .replace(/[^a-zçğıöşü0-9\s]/g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 4)
  );
  const sA = tok(a);
  const sB = tok(b);
  if (sA.size === 0 || sB.size === 0) return 0;
  let shared = 0;
  for (const w of sA) {
    if (sB.has(w)) shared++;
  }
  return shared / Math.min(sA.size, sB.size);
}

/**
 * Classifies how a new memory relates temporally to an existing memory on a shared concept (§12).
 */
export function classifyTemporalRelation(priorMemory, nextMemory) {
  const priorText = normalizeWhitespace(priorMemory?.position || priorMemory?.originalUserWording || "");
  const nextText = normalizeWhitespace(nextMemory?.position || nextMemory?.originalUserWording || "");
  const priorCtx = normalizeWhitespace(priorMemory?.context || "genel").toLocaleLowerCase("tr-TR");
  const nextCtx = normalizeWhitespace(nextMemory?.context || "genel").toLocaleLowerCase("tr-TR");

  if (RETRACTION_RE.test(nextText) || nextMemory?.status === "retracted") {
    return {
      transitionKind: "retraction",
      supersedesPrior: true,
      explanationTr: "Önceki konumunu artık savunmadığını açıkça belirttin; tarihsel kayıt korundu ancak aktif çıkarımdan çıkarıldı."
    };
  }

  if (EXPLICIT_REVISION_RE.test(nextText)) {
    return {
      transitionKind: "explicit_belief_revision",
      supersedesPrior: true,
      explanationTr: "Önceki görüşünü bilinçli biçimde yeniden değerlendirip güncelledin."
    };
  }

  // Distinct explicit non-general contexts coexist without invalidation (§12, §13)
  if (priorCtx !== "genel" && nextCtx !== "genel" && priorCtx !== nextCtx) {
    return {
      transitionKind: "different_context",
      supersedesPrior: false,
      explanationTr: `İki düşünce farklı bağlamlara (${priorMemory.context} ve ${nextMemory.context}) ait olduğu için çelişki sayılmadan birlikte korunur.`
    };
  }

  if (QUALIFICATION_RE.test(nextText)) {
    return {
      transitionKind: "qualification",
      supersedesPrior: false,
      explanationTr: "Temel ilkeyi korurken hangi koşullarda istisna veya denge gerektiğini daha açık ifade ettin."
    };
  }

  if (EXCEPTION_RE.test(nextText)) {
    return {
      transitionKind: "exception_introduction",
      supersedesPrior: false,
      explanationTr: "Önceki ilkeni tamamen reddetmeden belirli bir istisna durumu tanımladın."
    };
  }

  if (SCOPE_RESTRICTION_RE.test(nextText)) {
    return {
      transitionKind: "scope_restriction",
      supersedesPrior: false,
      explanationTr: "Önceki düşüncenin hangi kapsamda geçerli olduğunu daraltarak netleştirdin."
    };
  }

  if (VALUE_REPRIORITIZATION_RE.test(nextText)) {
    return {
      transitionKind: "value_reprioritization",
      supersedesPrior: false,
      explanationTr: "İlgili değerler arasındaki öncelik sırasını yeniden çerçeveledin."
    };
  }

  const overlap = tokenOverlapRatio(priorText, nextText);
  const priorNeg = NEGATION_RE.test(priorText);
  const nextNeg = NEGATION_RE.test(nextText);

  if (overlap >= 0.45 && priorNeg === nextNeg) {
    return {
      transitionKind: "reaffirmation",
      supersedesPrior: false,
      explanationTr: "Daha önce ifade ettiğin bu yaklaşımı yeni bir diyalogda yeniden doğruladın."
    };
  }

  if (priorNeg !== nextNeg && overlap >= 0.25) {
    return {
      transitionKind: "unresolved_tension",
      supersedesPrior: false,
      explanationTr: "Önceki ifaden ile yeni ifaden arasında henüz çözümlenmemiş bir gerilim görünüyor; bu otomatik bir mantık hatası değil, netleştirme fırsatıdır."
    };
  }

  return {
    transitionKind: "clarification",
    supersedesPrior: false,
    explanationTr: "Önceki düşünceni yeni bir açıdan netleştirdin."
  };
}

/**
 * §13 Belief Revision & Truth Maintenance Manager for Temporal Memory.
 * Applies a new memory against existing memories, creating revision entries,
 * invalidating dependent conclusions when superseded/retracted, and supporting undo.
 */
export function applyTemporalBeliefUpdate(existingMemories = [], incomingMemory, dependentConclusions = []) {
  const memories = existingMemories.map(m => ({ ...m }));
  const revisions = [];
  const invalidatedConclusionIds = [];
  const now = new Date().toISOString();

  const incomingConcepts = new Set([incomingMemory.concept, ...(incomingMemory.concepts || [])].filter(Boolean));
  const relatedActive = memories.filter(m =>
    m.memoryId !== incomingMemory.memoryId &&
    (m.status === "confirmed" || m.status === "tentative") &&
    ([m.concept, ...(m.concepts || [])].some(c => incomingConcepts.has(c)))
  );

  let nextMemory = { ...incomingMemory };

  for (const prior of relatedActive) {
    const rel = classifyTemporalRelation(prior, nextMemory);
    const revEntry = {
      revisionId: generateMemoryId("rev"),
      priorMemoryId: prior.memoryId,
      nextMemoryId: nextMemory.memoryId,
      transitionKind: rel.transitionKind,
      supersedesPrior: rel.supersedesPrior,
      explanationTr: rel.explanationTr,
      recordedAt: now
    };
    revisions.push(revEntry);

    if (rel.supersedesPrior) {
      prior.status = rel.transitionKind === "retraction" ? "retracted" : "superseded";
      prior.revisionStatus = rel.transitionKind === "retraction" ? "retracted" : "superseded";
      prior.supersededByMemoryId = nextMemory.memoryId;
      prior.updatedAt = now;
      nextMemory.supersedesMemoryId = prior.memoryId;

      // Invalidate dependent conclusions that relied solely on the superseded/retracted memory (§13)
      for (const dep of dependentConclusions || []) {
        const supportSets = Array.isArray(dep.independentSupportSets)
          ? dep.independentSupportSets
          : [dep.dependsOnMemoryIds || []];
        const remainingValidSets = supportSets.filter(set => !set.includes(prior.memoryId));
        if (remainingValidSets.length === 0) {
          invalidatedConclusionIds.push(dep.conclusionId || dep.id);
        }
      }
    } else if (rel.transitionKind === "reaffirmation") {
      prior.lastReaffirmedAt = now;
      prior.updatedAt = now;
    }
  }

  memories.push(nextMemory);
  return {
    memories,
    revisions,
    invalidatedConclusionIds: [...new Set(invalidatedConclusionIds)],
    activeMemories: memories.filter(m => m.status === "confirmed" || m.status === "tentative")
  };
}

/**
 * Undoes a temporal supersession cleanly (§13 Undo test).
 */
export function undoTemporalRevision(memories = [], revisionRecord) {
  if (!revisionRecord) return memories;
  return memories.map(m => {
    if (m.memoryId === revisionRecord.priorMemoryId && m.supersededByMemoryId === revisionRecord.nextMemoryId) {
      return {
        ...m,
        status: m.confirmationStatus === "user_confirmed" ? "confirmed" : "tentative",
        revisionStatus: "current",
        supersededByMemoryId: null,
        updatedAt: new Date().toISOString()
      };
    }
    return m;
  }).filter(m => m.memoryId !== revisionRecord.nextMemoryId);
}
