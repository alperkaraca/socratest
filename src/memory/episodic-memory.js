/**
 * Socratest Sprint 06 — Episodic Memory & Legacy Local Archive Migration (§6.2, §21)
 */
import { createEpisodicMemoryRecord } from "./memory-model.js";
import { canPersistEpisodic, canPersistFullTranscript } from "./memory-consent.js";
import { extractPhilosophicalConcepts } from "../experience/portrait-evidence.js";

/**
 * Builds an authorized Episodic Memory record from a completed dialogue & portrait.
 */
export function buildEpisodicMemoryFromDialogue(dialogueInput = {}, preferences = null, accountScope = "local_device") {
  if (preferences && !canPersistEpisodic(preferences)) {
    return { authorized: false, reason: "consent_not_granted_for_episodic_memory", record: null };
  }

  const portrait = dialogueInput.portrait || null;
  const transcript = Array.isArray(dialogueInput.transcript) ? dialogueInput.transcript : [];
  const includeTranscript = Boolean(preferences && canPersistFullTranscript(preferences));

  const relevantUserStatements = (portrait?.confirmedPositions || []).map(p => ({
    statementId: p.statementId || p.claimId,
    quote: p.supportingQuote || p.textTr,
    context: p.relevantContext || "genel",
    authorshipCategory: p.authorshipCategory || "user_authored_statement"
  }));

  const conceptKeys = new Set();
  for (const s of relevantUserStatements) {
    for (const c of extractPhilosophicalConcepts(s.quote)) conceptKeys.add(c.key);
  }
  if (dialogueInput.topic) {
    for (const c of extractPhilosophicalConcepts(dialogueInput.topic)) conceptKeys.add(c.key);
  }

  const record = createEpisodicMemoryRecord({
    dialogueId: dialogueInput.dialogueId || portrait?.dialogueId,
    accountScope,
    date: dialogueInput.date || portrait?.createdAt || new Date().toISOString(),
    topic: dialogueInput.topic || dialogueInput.domain || portrait?.topic || "Felsefi Sorgulama",
    summaryTr: portrait?.portraitSummary || dialogueInput.summaryTr || "",
    relevantUserStatements,
    portraitSummary: portrait ? {
      portraitId: portrait.portraitId,
      portraitTitle: portrait.portraitTitle,
      portraitSummary: portrait.portraitSummary,
      evidenceQuality: portrait.evidenceQuality,
      userVerificationStatus: portrait.userVerificationStatus
    } : null,
    portraitId: portrait?.portraitId || null,
    unresolvedQuestions: (portrait?.unresolvedIssues || []).map(u => u.textTr).filter(Boolean),
    concepts: [...conceptKeys],
    parentDialogueId: dialogueInput.parentDialogueId || null,
    originatingQuestionId: dialogueInput.originatingQuestionId || null,
    originatingQuestionText: dialogueInput.originatingQuestionText || null,
    fullTranscriptIncluded: includeTranscript,
    transcript: includeTranscript ? transcript : null,
    consentEventId: dialogueInput.consentEventId || preferences?.latestConsentEventId || null,
    reasoningRevision: dialogueInput.reasoningRevision || portrait?.reasoningRevision || 1,
    sourceOrigin: dialogueInput.sourceOrigin || "socratest_v6"
  });

  return { authorized: true, reason: null, record };
}

/**
 * §21 Backward-Compatible Legacy Archive Migration Preview.
 * Detects legacy LocalStorage entries without mutating original data or fabricating confirmation.
 */
export function previewLegacyArchiveMigration(legacyEntries = [], existingDialogueIds = new Set()) {
  const entries = Array.isArray(legacyEntries) ? legacyEntries : [];
  const existingSet = existingDialogueIds instanceof Set ? existingDialogueIds : new Set(existingDialogueIds || []);

  const previewItems = [];
  let validCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;

  for (let i = 0; i < entries.length; i++) {
    const raw = entries[i];
    if (!raw || typeof raw !== "object") {
      invalidCount++;
      continue;
    }
    const dialogueId = String(raw.dialogueId || raw.id || `legacy_${i + 1}`);
    const isDuplicate = existingSet.has(dialogueId);
    const topic = String(raw.domain || raw.topic || "Geçmiş Felsefi Diyalog").trim();
    const date = raw.date || raw.createdAt || null;
    const hasPortrait = Boolean(raw.portrait && typeof raw.portrait === "object");
    const candidatePositionsCount = hasPortrait && Array.isArray(raw.portrait.confirmedPositions)
      ? raw.portrait.confirmedPositions.length
      : (Array.isArray(raw.transcript) ? raw.transcript.length : 0);

    if (isDuplicate) duplicateCount++;
    else validCount++;

    previewItems.push({
      dialogueId,
      idempotencyKey: `legacy_import:${dialogueId}`,
      topic,
      date,
      isDuplicate,
      hasPortrait,
      candidatePositionsCount,
      provenanceNoteTr: hasPortrait
        ? "Önceki portre verisi mevcut; içe aktarılan konumlar yeniden gözden geçirilene kadar 'geçici / tarihsel' olarak işaretlenir."
        : "Eski arşiv kaydı (eksik köken bilgisi); konumlar kesin onaylı sayılmaz, tarihsel taslak olarak aktarılır."
    });
  }

  return {
    detectedLegacyVersion: entries.length > 0 ? (entries.some(e => e?.portrait) ? "v5.5_archive" : "v4_legacy_archive") : "empty",
    totalEntries: entries.length,
    eligibleNewCount: validCount,
    duplicateCount,
    invalidCount,
    preservesOriginalArchive: true,
    items: previewItems,
    explanationTr: "Bu cihazdaki önceki diyalogların orijinal arşivi korunur. Seçtiğin kayıtlar yeni felsefi hafızaya kopyalanır; eksik onay bilgisi olan eski kayıtlar otomatik olarak 'kesin onaylı' sayılmaz."
  };
}
