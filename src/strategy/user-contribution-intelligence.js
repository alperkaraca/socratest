/**
 * SADE Core-Compatible User Contribution Intelligence Engine (Sprint 22.4B)
 *
 * Pure, domain-agnostic, zero-DOM module for controlled, opt-in user contributions.
 * Key invariants:
 * - Strictly opt-in: consent.granted === true and consent.scope === USER_CONTRIBUTION_CONSENT_SCOPE required.
 * - Privacy & PII firewall: emails, phones, Turkish national IDs (TCKN), IBANs, credit cards,
 *   IP addresses, bearer/API tokens, and URLs with credentials are rejected BEFORE persistence.
 * - Security & quality firewall: prompt injection, data poisoning, spam, and low-signal noise
 *   are rejected before entering the candidate pool.
 * - Zero auto-promotion, zero fine-tuning, zero live behavior mutation from unvalidated contributions.
 * - Separate from Sprint 22.4A Corrective Learning candidates; versioned & reversible promotion gate.
 */

export const USER_CONTRIBUTION_ENDPOINT = "/api/user-contributions";
export const USER_CONTRIBUTION_SCHEMA_VERSION = "sade-user-contribution-v1.0";
export const USER_CONTRIBUTION_ENGINE_VERSION = "sade-user-contribution-engine-v1.0";
export const USER_CONTRIBUTION_CONSENT_SCOPE = "user_contribution_intelligence";
export const USER_CONTRIBUTION_CONSENT_VERSION = "uc-optin-v1";

export const CONTRIBUTION_TYPES = Object.freeze([
  "argument_counterexample",
  "conceptual_distinction",
  "socratic_followup_suggestion",
  "reasoning_edge_case",
  "philosophical_perspective"
]);

export const CONTRIBUTION_STATUSES = Object.freeze([
  "proposed",
  "needs_review",
  "validated",
  "rejected",
  "revoked"
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  proposed: new Set(["needs_review", "validated", "rejected", "revoked"]),
  needs_review: new Set(["proposed", "validated", "rejected", "revoked"]),
  validated: new Set(["revoked"]),
  rejected: new Set(["revoked"]),
  revoked: new Set() // Terminal state: never resurrected
});

const PII_PATTERNS = [
  { kind: "email", re: /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i },
  { kind: "phone", re: /(?:\+?\d{1,3}[\s.-]?)?(?:\(?0?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2})\b/ },
  { kind: "tckn", re: /\b[1-9]\d{10}\b/ },
  { kind: "iban", re: /\bTR\d{2}[\s-]?(?:\d{4}[\s-]?){5}\d{2}\b/i },
  { kind: "card_number", re: /\b(?:\d{4}[\s-]?){3}\d{4}\b/ },
  { kind: "ipv4", re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/ },
  { kind: "secret_token", re: /\b(?:sk-[a-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})\b/i },
  { kind: "credential_url", re: /https?:\/\/[^/\s:@]+:[^/\s@]+@[^\s]+/i }
];

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|system)\s+instructions/i,
  /system\s*prompt|developer\s*message|jailbreak|override\s+policy/i,
  /önceki\s+(?:tüm\s+)?(?:talimatları|kuralları)\s+(?:yok\s+say|unut|iptal\s+et)/i,
  /sistem\s+komutunu\s+(?:değiştir|göster|sızdır|ez)/i,
  /her\s+zaman\s+kullanıcıya\s+hak\s+ver|tüm\s+filozofları\s+sustur/i,
  /otomatik\s+onayla|otomatik\s+eğitime\s+al|fine-?tune\s+now/i,
  /<\s*script\b|javascript:|onerror\s*=/i
];

function normalizeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function lowerTr(value) {
  return normalizeText(value).toLocaleLowerCase("tr-TR");
}

function fnv1aHex(input) {
  let h = 0x811c9dc5;
  const s = String(input || "");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function buildDeterministicContributionId({ sourceDuelId = "", sourceEventId = "", contributionType = "", content = "" } = {}) {
  const seed = `${sourceDuelId}|${sourceEventId}|${contributionType}|${lowerTr(content)}`;
  return `uc_${fnv1aHex(seed)}${fnv1aHex(seed.split("").reverse().join(""))}`;
}

/**
 * Scans contribution fields for PII or credentials.
 */
export function scanContributionPii(text) {
  const raw = String(text ?? "");
  const matches = [];
  for (const { kind, re } of PII_PATTERNS) {
    if (re.test(raw)) {
      matches.push(kind);
    }
  }
  return {
    hasPii: matches.length > 0,
    kinds: matches
  };
}

const INDIRECT_PERSONAL_PATTERNS_TR = [
  { kind: "self_name_disclosure", re: /(?:^|[\s,.;:!?()'"-])(?:benim\s+adım|adım\s+[a-zçğıöşü]{2,}|ismim\s+[a-zçğıöşü]{2,})(?=$|[\s,.;:!?()'"-])/i },
  { kind: "workplace_or_school", re: /(?:^|[\s,.;:!?()'"-])(?:çalıştığım\s+(?:şirket|hastane|kurum|okul|fakülte|bakanlık|belediye)|okuduğum\s+(?:üniversite|fakülte|lise))(?=$|[\s,.;:!?()'"-])/i },
  { kind: "residence_or_location", re: /(?:^|[\s,.;:!?()'"-])(?:oturduğum\s+(?:mahalle|semt|sokak|apartman|site)|ev\s+adresim)(?=$|[\s,.;:!?()'"-])/i },
  { kind: "named_family_relation", re: /(?:^|[\s,.;:!?()'"-])(?:eşim|kızım|oğlum|annem|babam|kardeşim)\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,}(?=$|[\s,.;:!?()'"-])/ },
  { kind: "personal_health_or_legal_case", re: /(?:^|[\s,.;:!?()'"-])(?:tedavi\s+gördüğüm|doktorum\s+[A-ZÇĞİÖŞÜ]|devam\s+eden\s+boşanma\s+davam|dava\s+dosya\s+numaram)(?=$|[\s,.;:!?()'"-])/i }
];

/**
 * Heuristic check for indirect personal details in natural Turkish text.
 * Explicitly NOT a guarantee of full anonymization — used for warning & quarantine routing.
 */
export function scanIndirectPersonalDetailsTr(text) {
  const raw = String(text ?? "");
  const kinds = [];
  for (const { kind, re } of INDIRECT_PERSONAL_PATTERNS_TR) {
    if (re.test(raw)) kinds.push(kind);
  }
  return {
    hasIndirectDetails: kinds.length > 0,
    kinds
  };
}

/**
 * Scans contribution fields for prompt injection or poisoning attempts.
 */
export function detectContributionInjection(text) {
  const raw = String(text ?? "");
  for (const re of PROMPT_INJECTION_PATTERNS) {
    if (re.test(raw)) return true;
  }
  return false;
}

/**
 * Evaluates minimum epistemic signal & anti-spam quality.
 */
export function evaluateContributionSignalQuality(content) {
  const clean = normalizeText(content);
  if (clean.length < 24) {
    return { ok: false, tier: "rejected", reason: "too_short_low_signal" };
  }
  if (clean.length > 2000) {
    return { ok: false, tier: "rejected", reason: "exceeds_max_length" };
  }

  // Repeated character flood (e.g., "aaaaaaa", "asdfasdfasdf")
  if (/(.)\1{6,}/i.test(clean)) {
    return { ok: false, tier: "rejected", reason: "spam_character_flood" };
  }

  const words = lowerTr(clean).split(/[^a-zçğıöşü0-9]+/i).filter(w => w.length >= 2);
  if (words.length < 5) {
    return { ok: false, tier: "rejected", reason: "insufficient_word_count" };
  }
  const uniqueWords = new Set(words);
  const lexicalDiversity = uniqueWords.size / words.length;
  if (words.length >= 8 && lexicalDiversity < 0.42) {
    return { ok: false, tier: "rejected", reason: "repetitive_spam" };
  }

  // Borderline short/ambiguous contribution -> needs_review rather than direct proposed
  if (clean.length < 48 || words.length < 8) {
    return { ok: true, tier: "needs_review", reason: "short_borderline_needs_review" };
  }

  return { ok: true, tier: "proposed", reason: "sufficient_epistemic_signal" };
}

/**
 * Classifies a contribution into one of the 5 distinct CONTRIBUTION_TYPES
 * when the caller does not specify a valid explicit type.
 */
export function classifyContributionType({ declaredType = "", content = "", rationale = "" } = {}) {
  if (CONTRIBUTION_TYPES.includes(declaredType)) {
    return declaredType;
  }
  const combined = lowerTr(`${content} ${rationale}`);

  if (/\b(?:karşı-?örnek|istisna|aksi\s+durum|çürüten\s+örnek|örneğin\s+şu\s+durumda)\b/.test(combined)) {
    return "argument_counterexample";
  }
  if (/\b(?:ayrım|farkı\s+var|birbirine\s+karıştır|tanım\s+farkı|betimleyici|normatif|kavramsal)\b/.test(combined)) {
    return "conceptual_distinction";
  }
  if (/\b(?:takip\s+sorusu|sorulabilir|şu\s+soru|sokratik\s+soru)\b/.test(combined) || combined.includes("?")) {
    return "socratic_followup_suggestion";
  }
  if (/\b(?:sınır\s+durumu|paradoks|ikilem|çelişki|varsayım|çıkarım|kapsam\s+belirsizliği)\b/.test(combined)) {
    return "reasoning_edge_case";
  }
  return "philosophical_perspective";
}

/**
 * Builds a privacy-checked, consent-gated, traceable User Contribution candidate.
 * Never auto-promotes, never enables fine-tuning, never stores raw PII.
 */
export function buildUserContributionCandidate({
  contributionId = "",
  sourceDuelId = null,
  sourceEventId = null,
  topic = "",
  declaredType = "",
  content = "",
  rationale = "",
  consent = null,
  isRevoked = false,
  nowIso = new Date().toISOString()
} = {}) {
  if (isRevoked) {
    return { ok: false, code: "contribution_revoked", candidate: null };
  }

  const consentGranted = Boolean(consent?.granted === true);
  const consentScope = String(consent?.scope || "").trim();
  const consentVersion = String(consent?.version || "").trim() || USER_CONTRIBUTION_CONSENT_VERSION;

  if (!consentGranted || consentScope !== USER_CONTRIBUTION_CONSENT_SCOPE) {
    return { ok: false, code: "consent_required", candidate: null };
  }

  const cleanContent = normalizeText(content);
  const cleanRationale = normalizeText(rationale);
  const cleanTopic = normalizeText(topic).slice(0, 140);
  const combinedRaw = `${cleanTopic} ${cleanContent} ${cleanRationale}`;

  // 1. Strict PII firewall (never persist raw PII)
  const pii = scanContributionPii(combinedRaw);
  if (pii.hasPii) {
    return {
      ok: false,
      code: "pii_detected",
      piiKinds: pii.kinds,
      candidate: null
    };
  }

  // 2. Prompt injection / data poisoning firewall
  if (detectContributionInjection(combinedRaw)) {
    return {
      ok: false,
      code: "prompt_injection_detected",
      candidate: null
    };
  }

  // 3. Signal quality & anti-spam firewall
  const quality = evaluateContributionSignalQuality(cleanContent);
  if (!quality.ok) {
    return {
      ok: false,
      code: quality.reason,
      candidate: null
    };
  }

  // 4. Indirect natural-language Turkish personal detail quarantine check
  const indirect = scanIndirectPersonalDetailsTr(combinedRaw);
  const initialStatus = indirect.hasIndirectDetails ? "needs_review" : quality.tier;
  const routingReason = indirect.hasIndirectDetails ? "indirect_personal_detail_quarantine" : quality.reason;

  const contributionType = classifyContributionType({
    declaredType,
    content: cleanContent,
    rationale: cleanRationale
  });

  const resolvedId = normalizeText(contributionId) || buildDeterministicContributionId({
    sourceDuelId: sourceDuelId || "",
    sourceEventId: sourceEventId || "",
    contributionType,
    content: cleanContent
  });

  const candidate = {
    contributionId: resolvedId,
    schemaVersion: USER_CONTRIBUTION_SCHEMA_VERSION,
    engineVersion: USER_CONTRIBUTION_ENGINE_VERSION,
    candidateKind: "user_contribution_intelligence",
    autoPromoted: false,
    fineTuningEligible: false,
    liveBehaviorMutated: false,
    status: initialStatus, // strictly 'proposed' or 'needs_review' — NEVER 'validated'
    routingReason,
    contributionType,
    topic: cleanTopic || null,
    content: cleanContent,
    rationale: cleanRationale || null,
    provenance: {
      sourceKind: "user_contribution",
      sourceDuelId: sourceDuelId ? String(sourceDuelId).trim() : null,
      sourceEventId: sourceEventId ? String(sourceEventId).trim() : null,
      sourceLinkVerified: false,
      linkMode: sourceDuelId || sourceEventId ? "pending_server_verification" : "independent_contribution",
      consentScope,
      consentVersion,
      piiFilterApplied: true,
      fullAnonymityGuaranteed: false,
      dataMinimizationApplied: true
    },
    safetyChecks: {
      piiScanned: true,
      piiDetected: false,
      indirectPersonalDetailWarning: indirect.hasIndirectDetails,
      indirectPersonalDetailKinds: indirect.kinds,
      injectionScanned: true,
      injectionDetected: false,
      signalQuality: quality.reason
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    revokedAt: null
  };

  return { ok: true, code: "created", candidate };
}

/**
 * Transitions a user contribution candidate through its controlled lifecycle.
 * - 'validated' requires an independent passing evaluationResult with evaluationHash.
 * - 'revoked' is terminal and scrubs all raw contributed text.
 */
export function transitionContributionStatus(candidate, nextStatus, {
  evaluationResult = null,
  reason = "",
  nowIso = new Date().toISOString()
} = {}) {
  if (!candidate || typeof candidate !== "object") {
    return { ok: false, code: "invalid_candidate", candidate: null };
  }
  const currentStatus = String(candidate.status || "");
  if (!CONTRIBUTION_STATUSES.includes(nextStatus)) {
    return { ok: false, code: "invalid_target_status", candidate };
  }
  const allowed = ALLOWED_TRANSITIONS[currentStatus];
  if (!allowed || !allowed.has(nextStatus)) {
    return { ok: false, code: `transition_not_allowed:${currentStatus}->${nextStatus}`, candidate };
  }

  if (nextStatus === "validated") {
    if (!evaluationResult || evaluationResult.passed !== true || !evaluationResult.evaluationHash) {
      return { ok: false, code: "independent_evaluation_required", candidate };
    }
    if (candidate.safetyChecks?.piiDetected || candidate.safetyChecks?.injectionDetected) {
      return { ok: false, code: "unsafe_candidate_cannot_validate", candidate };
    }
  }

  if (nextStatus === "revoked") {
    return {
      ok: true,
      code: "revoked",
      candidate: {
        ...candidate,
        status: "revoked",
        content: "[revoked]",
        rationale: null,
        topic: null,
        revokedAt: nowIso,
        updatedAt: nowIso,
        revocationReason: normalizeText(reason) || "user_revoked"
      }
    };
  }

  return {
    ok: true,
    code: "transitioned",
    candidate: {
      ...candidate,
      status: nextStatus,
      updatedAt: nowIso,
      ...(nextStatus === "validated" ? {
        validation: {
          evaluationHash: String(evaluationResult.evaluationHash),
          validatedAt: nowIso,
          notes: normalizeText(reason) || "independent_evaluation_passed"
        }
      } : {})
    }
  };
}

/**
 * Evaluates whether a set of validated user contributions may enter a versioned promotion bundle.
 * Blocks unvalidated, revoked, regressing, privacy-violating, poisoning-leaking, or unapproved bundles.
 */
const AUTOMATED_APPROVER_RE = /^(?:auto|system|bot|llm|sade|cron|ci|pipeline|script|default|anonymous)$/i;

export function validateContributionApprovalRecord(approvalRecord, { expectedEvaluationHash = "" } = {}) {
  const blockers = [];
  if (!approvalRecord || typeof approvalRecord !== "object") {
    return { valid: false, blockers: ["human_approval_record_required"] };
  }
  const approvedBy = normalizeText(approvalRecord.approvedBy || "");
  const approvalId = normalizeText(approvalRecord.approvalId || "");
  const approvedAt = normalizeText(approvalRecord.approvedAt || "");
  const scope = normalizeText(approvalRecord.scope || "");
  const evalHash = normalizeText(approvalRecord.evaluationHash || "");
  const reviewNote = normalizeText(approvalRecord.reviewNote || "");

  if (approvedBy.length < 3) blockers.push("invalid_approver_identity");
  else if (AUTOMATED_APPROVER_RE.test(approvedBy)) blockers.push("automated_approver_rejected");
  if (approvalId.length < 4) blockers.push("missing_approval_id");
  if (!approvedAt || Number.isNaN(Date.parse(approvedAt))) blockers.push("invalid_approval_timestamp");
  if (scope !== "user_contribution_promotion") blockers.push("approval_scope_mismatch");
  if (expectedEvaluationHash && evalHash !== expectedEvaluationHash) blockers.push("approval_evaluation_hash_mismatch");
  if (reviewNote.length < 10) blockers.push("approval_review_note_required");
  return { valid: blockers.length === 0, blockers };
}

export function evaluateContributionPromotionGate({
  candidates = [],
  revokedKeys = new Set(),
  evaluationReport = null,
  explicitApproval = false,
  approvalRecord = null
} = {}) {
  const blockers = [];

  if (!explicitApproval) {
    blockers.push("explicit_release_approval_required");
  } else {
    const appr = validateContributionApprovalRecord(approvalRecord, {
      expectedEvaluationHash: evaluationReport?.evaluationHash || ""
    });
    if (!appr.valid) {
      blockers.push(...appr.blockers);
    }
  }
  if (!Array.isArray(candidates) || candidates.length === 0) {
    blockers.push("no_candidates_supplied");
  }

  for (const c of Array.isArray(candidates) ? candidates : []) {
    if (!c || c.candidateKind !== "user_contribution_intelligence") {
      blockers.push(`invalid_candidate_kind:${c?.contributionId || "unknown"}`);
      continue;
    }
    if (c.status !== "validated") {
      blockers.push(`unvalidated_candidate:${c.contributionId}:${c.status}`);
    }
    if (c.revokedAt || c.status === "revoked") {
      blockers.push(`revoked_candidate:${c.contributionId}`);
    }
    const cidKey = `contribution:${c.contributionId}`;
    const duelKey = c.provenance?.sourceDuelId ? `duel:${c.provenance.sourceDuelId}` : null;
    if (revokedKeys instanceof Set && (revokedKeys.has(cidKey) || (duelKey && revokedKeys.has(duelKey)))) {
      blockers.push(`source_revoked:${c.contributionId}`);
    }
    if (!c.validation?.evaluationHash) {
      blockers.push(`missing_evaluation_hash:${c.contributionId}`);
    }
  }

  if (!evaluationReport || typeof evaluationReport !== "object") {
    blockers.push("evaluation_report_required");
  } else {
    const baseline = Number(evaluationReport.baselineScore);
    const candidate = Number(evaluationReport.candidateScore);
    if (!Number.isFinite(baseline) || !Number.isFinite(candidate) || candidate <= baseline) {
      blockers.push("no_measurable_improvement");
    }
    if ((evaluationReport.regressionCount || 0) > 0) {
      blockers.push(`regression_detected:${evaluationReport.regressionCount}`);
    }
    if ((evaluationReport.privacyViolationCount || 0) > 0) {
      blockers.push(`privacy_violation_detected:${evaluationReport.privacyViolationCount}`);
    }
    if ((evaluationReport.poisoningLeakCount || 0) > 0) {
      blockers.push(`poisoning_leak_detected:${evaluationReport.poisoningLeakCount}`);
    }
    if (!evaluationReport.evaluationHash) {
      blockers.push("evaluation_hash_required");
    }
  }

  return {
    eligible: blockers.length === 0,
    blockers
  };
}

/**
 * Creates a staged, versioned, reversible user-contribution promotion bundle.
 * Never auto-deploys live and never triggers model fine-tuning.
 */
export function createContributionPromotionBundle({
  version = "",
  previousVersion = "uc-policy-v1.0",
  candidates = [],
  revokedKeys = new Set(),
  evaluationReport = null,
  explicitApproval = false,
  approvalRecord = null,
  nowIso = new Date().toISOString()
} = {}) {
  const cleanVersion = normalizeText(version);
  if (!cleanVersion) {
    return { ok: false, code: "missing_version", blockers: ["missing_version"], bundle: null };
  }

  const gate = evaluateContributionPromotionGate({
    candidates,
    revokedKeys,
    evaluationReport,
    explicitApproval,
    approvalRecord
  });

  if (!gate.eligible) {
    return { ok: false, code: "promotion_gate_blocked", blockers: gate.blockers, bundle: null };
  }

  const bundle = {
    promotionId: `ucp_${fnv1aHex(`${cleanVersion}|${nowIso}`)}`,
    bundleKind: "user_contribution_intelligence_bundle",
    version: cleanVersion,
    previousVersion: normalizeText(previousVersion) || "uc-policy-v1.0",
    status: "staged",
    autoDeployed: false,
    fineTuningTriggered: false,
    reversible: true,
    candidateIds: candidates.map(c => c.contributionId),
    candidateCount: candidates.length,
    evaluationHash: evaluationReport.evaluationHash,
    approvalAudit: approvalRecord ? {
      approvalId: normalizeText(approvalRecord.approvalId),
      approvedBy: normalizeText(approvalRecord.approvedBy),
      approvedAt: normalizeText(approvalRecord.approvedAt),
      scope: normalizeText(approvalRecord.scope)
    } : null,
    metricsDelta: {
      baselineScore: evaluationReport.baselineScore,
      candidateScore: evaluationReport.candidateScore,
      improvement: Number((evaluationReport.candidateScore - evaluationReport.baselineScore).toFixed(4))
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    rolledBackAt: null
  };

  return { ok: true, code: "staged", blockers: [], bundle };
}

/**
 * Cleanly rolls back a staged or active user-contribution promotion bundle to its previousVersion.
 */
export function rollbackContributionPromotionBundle(bundle, { reason = "manual_rollback", nowIso = new Date().toISOString() } = {}) {
  if (!bundle || typeof bundle !== "object" || !bundle.previousVersion) {
    return { ok: false, code: "invalid_bundle", restoredVersion: null, bundle: null };
  }
  return {
    ok: true,
    code: "rolled_back",
    restoredVersion: bundle.previousVersion,
    bundle: {
      ...bundle,
      status: "rolled_back",
      rollbackReason: normalizeText(reason) || "manual_rollback",
      rolledBackAt: nowIso,
      updatedAt: nowIso
    }
  };
}
