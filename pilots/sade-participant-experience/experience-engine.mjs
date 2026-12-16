/**
 * SADE Participant Experience Engine — Real SDK Adapter (Phase 5G.2.5.3-R2.1)
 *
 * Wraps the real local `@sade-local-rc/core` SDK behind plain, everyday Turkish
 * interactions so non-technical participants never encounter logic or software
 * jargon (Atom, AST, Literal, Modus Ponens, Entailment, Replay, Snapshot, JSON).
 *
 * Privacy & Scientific Integrity:
 * - All participant statements live strictly in ephemeral in-memory session state
 *   and are NEVER persisted into research records or exported bundles.
 * - Both UX1 and UX2 pass through the same conservative SDK-backed semantic
 *   boundary (`buildPropositionDraft`) — opaque atom fabrication never overrides
 *   an SDK `unformalized` decision, normative clauses cannot silently become
 *   descriptive rules, and negated statements are never conflated with positive
 *   counterparts.
 * - Bounded, zero-raw-text task action evidence flags are derived strictly from
 *   real SDK calls to enforce objective task completion prerequisites without
 *   ever auto-recording observer success.
 */

import {
  AST,
  SCHEMA_VERSION,
  createSession,
  buildPropositionDraft,
  evaluateQuery,
  verifyProofTrace
} from "@sade-local-rc/core";

export const PLAIN_STATUS_LABELS_TR = Object.freeze({
  entailed: {
    icon: "✓",
    label: "Girdiğin bilgilere göre bu sonuca ulaşılıyor",
    detail:
      "Bu sonuç yalnızca senin onayladığın cümlelere dayanır; dış dünyadaki mutlak doğruluğu kanıtlamaz."
  },
  contradicted: {
    icon: "✕",
    label: "Girdiğin bilgiler bu cümlenin tersini destekliyor",
    detail:
      "Onayladığın cümleler bu ifadenin aksi yönünde sonuç veriyor; yine yalnızca verdiğin bilgilere bağlıdır."
  },
  both: {
    icon: "⚖",
    label: "İki farklı yönde bilgi var",
    detail:
      "Girdiğin bilgiler bu cümleyi hem destekliyor hem de ona karşı çıkıyor. Uygulama bu çelişkiyi gizlemez ve ilgisiz konulara taşımaz."
  },
  unknown: {
    icon: "?",
    label: "Elimizdeki bilgilerle buna karar verilemiyor",
    detail:
      "Bu cümle için yeterli bağlantı yok. Karar verilememesi cümlenin yanlış olduğu anlamına gelmez."
  },
  unformalized: {
    icon: "…",
    label: "Bu cümle birden fazla şekilde yorumlanabilir",
    detail:
      "Bu nedenle uygulama şimdilik kesin bir sonuç çıkarmadı."
  }
});

const QUESTION_PARTICLE_RE = /\b(mı|mi|mu|mü)\s*[.!?]?$/i;
const NORMATIVE_RE = /\b(gerekir|gerekli|zorunda|olmalı|yapmalı|etmeli|yasak|meli|malı|alınmalı|olmamalı)\b/i;
const AMBIGUOUS_RE = /\b(belki|bazen|sanırım|galiba|muhtemelen|olabilir|kimi zaman|biraz|herhalde|sanki)\b/i;
const NEGATION_RE = /\b(değil|değildir|yok|yoktur|hiç|asla)\b/i;

export function validateBackupStructure(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { ok: false, reason: "invalid_object" };
  }
  if (!Array.isArray(candidate.propositions)) {
    return { ok: false, reason: "missing_propositions" };
  }
  if (
    candidate.schemaVersion !== undefined &&
    candidate.schemaVersion !== SCHEMA_VERSION &&
    candidate.schemaVersion !== String(SCHEMA_VERSION)
  ) {
    return { ok: false, reason: "unsupported_schema_version" };
  }
  return { ok: true };
}

function stripVolatileTimingFields(value) {
  if (Array.isArray(value)) {
    return value.map(stripVolatileTimingFields);
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "elapsedMs") continue;
      out[k] = stripVolatileTimingFields(v);
    }
    return out;
  }
  return value;
}

function canonicalStateFingerprint(session) {
  return {
    snapshotJson: JSON.stringify(session.snapshot()),
    reasonJson: JSON.stringify(stripVolatileTimingFields(session.reason()))
  };
}

function extractProofPremiseIds(proof) {
  if (!proof || typeof proof !== "object") return [];
  if (Array.isArray(proof.premiseIds)) return proof.premiseIds;
  if (Array.isArray(proof.premises)) return proof.premises;
  return [];
}

function buildConclusionKey({ atomId, conclusionNegated, modality, scope }) {
  return `${modality || "descriptive"}::${scope || "genel"}::${conclusionNegated ? "NOT" : "POS"}::${atomId || "unknown"}`;
}

function buildProofSignature(proof, conclusionAtom, conclusionNegated, modality, scope, recordMap) {
  const premiseIds = extractProofPremiseIds(proof);
  const depParts = premiseIds
    .map((pid) => {
      const rec = recordMap.get(pid);
      const rev = proof?.premiseRevisions?.[pid] ?? rec?.revision ?? 1;
      return `${pid}@r${rev}`;
    })
    .sort();
  return `${buildConclusionKey({ atomId: conclusionAtom, conclusionNegated, modality, scope })}<-[${depParts.join(",")}]`;
}

function createInitialTaskEvidence() {
  return {
    UX1_ADD_THOUGHT: {
      confirmed_premise_added: false
    },
    UX2_CONNECT_THOUGHTS: {
      conditional_connection_added: false,
      related_inference_queried: false
    },
    UX3_UNDERSTAND_RESULT: {
      verified_explanation_inspected: false
    },
    UX4_AMBIGUOUS_PHRASE: {
      ambiguity_evaluation_executed: false
    },
    UX5_REVISE_THOUGHT: {
      contradiction_tested: false,
      unrelated_query_after_contradiction_checked: false,
      thought_revised: false,
      dependent_proof_retraction_verified: false,
      independent_proof_preservation_verified: false
    },
    UX6_SAVE_AND_RESTORE: {
      checkpoint_saved_with_active_proof: false,
      corrupted_backup_sdk_rejected: false,
      workspace_cleared_for_restore: false,
      checkpoint_restored_verified: false
    }
  };
}

export function createParticipantExperienceEngine() {
  const session = createSession();
  let savedCheckpoint = null; // In-memory session-only SDK snapshot
  let lastQueryAtomId = null; // Latest queried concept in this session
  const atomMetaById = new Map(); // canonical SDK atomId -> { positiveLabel, negatedLabel, modality, scope }
  let taskEvidence = createInitialTaskEvidence();

  function registerAtomMeta(atomId, { statement, negated = false, modality = "descriptive", scope = "genel" }) {
    const existing = atomMetaById.get(atomId) || {
      atomId,
      positiveLabel: null,
      negatedLabel: null,
      modality,
      scope
    };
    if (negated) {
      if (!existing.negatedLabel) existing.negatedLabel = statement;
    } else {
      existing.positiveLabel = statement;
    }
    if (!existing.modality) existing.modality = modality;
    if (!existing.scope || existing.scope === "genel") existing.scope = scope;
    atomMetaById.set(atomId, existing);
    return existing;
  }

  function getThoughtLabel(atomId) {
    const meta = atomMetaById.get(atomId);
    if (!meta) return "Seçili düşünce";
    if (meta.positiveLabel) return meta.positiveLabel;
    if (meta.negatedLabel) return `(${meta.negatedLabel} — olumlu karşılığı)`;
    return "Seçili düşünce";
  }

  function getAtomQueryContext(atomId) {
    const meta = atomMetaById.get(atomId);
    return {
      modality: meta?.modality || "descriptive",
      scope: meta?.scope || "genel"
    };
  }

  /**
   * Shared conservative semantic boundary used by BOTH UX1 and UX2.
   * Respects the real SDK `buildPropositionDraft()` formalization decision —
   * never fabricates opaque atoms to bypass `unformalized`.
   */
  function analyzeEverydayClause(rawText, { allowNormative = false, allowNegated = true } = {}) {
    const statement = String(rawText || "").trim();
    if (!statement) {
      return { ok: false, rejectedReason: "empty", error: "Lütfen kısa bir cümle yaz." };
    }
    if (statement.length > 180) {
      return {
        ok: false,
        rejectedReason: "too_long",
        error: "Lütfen daha kısa bir cümle yaz (en fazla 180 karakter)."
      };
    }
    if (statement.endsWith("?") || QUESTION_PARTICLE_RE.test(statement)) {
      return {
        ok: false,
        rejectedReason: "question",
        error:
          "Bu bir soru cümlesi görünüyor. Uygulama soruları kesin bir bilgi olarak eklemez; denemek için kısa bir durum cümlesi yazabilirsin (örneğin: \"Yağmur yağıyor.\")."
      };
    }
    if (AMBIGUOUS_RE.test(statement)) {
      return {
        ok: false,
        rejectedReason: "ambiguous",
        error:
          "Bu cümle belirsiz veya yoruma açık bir ifade içeriyor. Uygulama bunu kesin bir bilgiymiş gibi dönüştürmedi; daha net bir durum cümlesi yazabilirsin (örneğin: \"Yağmur yağıyor.\")."
      };
    }

    const probe = buildPropositionDraft(statement);
    const hasNormative = NORMATIVE_RE.test(statement) || probe?.modality === "normative";
    const hasNegation = NEGATION_RE.test(statement) || Boolean(probe?.negated);

    // Never override SDK's conservative unformalized decision
    if (!probe || probe.kind === "unformalized" || !probe.atom || probe.scope === "belirsiz") {
      return {
        ok: false,
        rejectedReason: "unformalized",
        error:
          "Uygulama bu cümleyi güvenle tek bir kesin önermeye dönüştüremedi (serbest günlük dilin tamamını otomatik olarak anlamaz). Daha kısa ve açık bir durum cümlesi yazabilirsin (örneğin: \"Yağmur yağıyor.\")."
      };
    }
    if (probe.kind === "rule") {
      return {
        ok: false,
        rejectedReason: "compound_clause",
        error:
          "Bu cümle kendi içinde zaten bir koşul içeriyor. Lütfen her alana tek bir kısa durum cümlesi yaz."
      };
    }
    if (!allowNormative && hasNormative) {
      return {
        ok: false,
        rejectedReason: "normative_in_descriptive_rule",
        error:
          "Bu cümlede gereklilik veya kural anlamı bulunuyor. Uygulama gereklilik ifadelerini doğrudan olgusal bir \"Eğer ... ise ...\" sonucuna dönüştürmez; lütfen olgusal bir durum cümlesi yaz."
      };
    }
    if (!allowNegated && hasNegation) {
      return {
        ok: false,
        rejectedReason: "negated_in_simple_connection",
        error:
          "Bu cümlede olumsuzlama ifadesi bulunuyor. Yanlış anlam eşleşmesini önlemek için bağlantı kurarken lütfen olumlu ve net bir durum cümlesi yaz."
      };
    }

    return {
      ok: true,
      statement,
      atomId: probe.atom,
      modality: hasNormative ? "normative" : "descriptive",
      negated: hasNegation,
      scope: probe.scope || "genel",
      semanticFlags: {
        hasNormative,
        hasAmbiguity: false,
        hasNegation
      }
    };
  }

  function listThoughts() {
    const items = session.list();
    return items.map((rec) => {
      const isTrialExample = rec.origin === "trial_example";
      if (rec.kind === "rule" || rec.ast?.type === "implies") {
        const leftAtom = rec.ast?.left?.atom || rec.ast?.left?.name || rec.conditions?.[0] || null;
        const rightAtom = rec.ast?.right?.atom || rec.ast?.right?.name || rec.atom || null;
        return {
          id: rec.id,
          kind: "connection",
          origin: rec.origin || "user",
          isTrialExample,
          revision: rec.revision ?? 1,
          modality: rec.modality || "descriptive",
          scope: rec.scope || "genel",
          statement: rec.statement,
          ifAtomId: leftAtom,
          thenAtomId: rightAtom,
          ifText: getThoughtLabel(leftAtom),
          thenText: getThoughtLabel(rightAtom)
        };
      }
      const isNeg = Boolean(rec.negated || rec.ast?.type === "not");
      const baseAtom =
        rec.atom || rec.ast?.operand?.atom || rec.ast?.atom || rec.ast?.operand?.name || rec.ast?.name || null;
      return {
        id: rec.id,
        kind: "thought",
        origin: rec.origin || "user",
        isTrialExample,
        revision: rec.revision ?? 1,
        modality: rec.modality || "descriptive",
        scope: rec.scope || "genel",
        atomId: baseAtom,
        negated: isNeg,
        statement: rec.statement
      };
    });
  }

  function listQueryableConcepts() {
    const seen = new Set();
    const out = [];
    for (const rec of session.list()) {
      if (rec.kind === "rule" || rec.ast?.type === "implies") {
        const sides = [
          rec.ast?.left?.atom || rec.ast?.left?.name || rec.conditions?.[0],
          rec.ast?.right?.atom || rec.ast?.right?.name || rec.atom
        ];
        for (const side of sides) {
          if (side && !seen.has(side)) {
            seen.add(side);
            out.push({ atomId: side, text: getThoughtLabel(side), modality: rec.modality || "descriptive", scope: rec.scope || "genel" });
          }
        }
      } else {
        const atomId =
          rec.atom || rec.ast?.operand?.atom || rec.ast?.atom || rec.ast?.operand?.name || rec.ast?.name;
        if (atomId && !seen.has(atomId)) {
          seen.add(atomId);
          out.push({
            atomId,
            text: getThoughtLabel(atomId),
            modality: rec.modality || "descriptive",
            scope: rec.scope || "genel",
            negated: Boolean(rec.negated || rec.ast?.type === "not")
          });
        }
      }
    }
    return out;
  }

  // UX1: Draft & explicitly confirm an everyday thought with conservative SDK-backed semantic boundaries
  function createThoughtDraft(rawText) {
    const analyzed = analyzeEverydayClause(rawText, { allowNormative: true, allowNegated: true });
    if (!analyzed.ok) {
      return analyzed;
    }

    const { statement, atomId, modality, negated, scope, semanticFlags } = analyzed;
    const boundaryNotes = [
      "Bu cümle yalnızca senin verdiğin bir başlangıç varsayımı olarak eklenecek; uygulama cümlenin gerçek hayattaki doğruluğunu doğrulamaz ve serbest günlük dilin tamamını otomatik olarak anlamaz."
    ];
    if (semanticFlags.hasNormative) {
      boundaryNotes.push(
        "Not: Cümlede kural veya gereklilik ifadesi bulunuyor; uygulama bunu olgusal bir durum değil, ayrı bir gereklilik varsayımı olarak tutar."
      );
    }
    if (semanticFlags.hasNegation) {
      boundaryNotes.push(
        "Not: Cümlede olumsuzlama ifadesi bulunuyor; uygulama bunu olumlu bir duruma çevirmez, olumsuz varsayım olarak kaydeder."
      );
    }

    const proposition = {
      kind: "literal",
      atom: atomId,
      statement,
      quote: statement,
      negated,
      modality,
      scope,
      ast: negated ? AST.not(AST.prop(atomId)) : AST.prop(atomId)
    };
    return {
      ok: true,
      draft: {
        kind: "thought",
        statement,
        atomId,
        modality,
        negated,
        scope,
        proposition,
        semanticFlags,
        honestNote: boundaryNotes.join(" ")
      }
    };
  }

  function findDuplicateConfirmedConnection({ ifAtomId, thenAtomId, modality = "descriptive", scope = "genel", negated = false }) {
    return (
      session.list().find((r) => {
        if (r.kind !== "rule" && r.ast?.type !== "implies") return false;
        const rCond = Array.isArray(r.conditions) ? r.conditions : [];
        const rIf = rCond[0] || r.ast?.antecedent?.atom || r.ast?.antecedent?.name || null;
        const rThen = r.atom || r.ast?.consequent?.atom || r.ast?.consequent?.name || null;
        const rMod = r.modality || "descriptive";
        const rScope = r.scope || "genel";
        const rNeg = Boolean(r.negated);
        return (
          rIf === ifAtomId &&
          rThen === thenAtomId &&
          rMod === modality &&
          rScope === scope &&
          rNeg === Boolean(negated)
        );
      }) || null
    );
  }

  function extractVerifiedProofDependencies(conclusions) {
    const list = Array.isArray(conclusions?.results) ? conclusions.results : [];
    return list
      .map((p) => ({
        conclusionKey: p.conclusionKey || buildConclusionKey(p),
        ruleName: p.ruleName || "",
        premiseIds: [...(p.premiseIds || [])].sort(),
        proofSignature: p.proofSignature || ""
      }))
      .sort((a, b) => a.proofSignature.localeCompare(b.proofSignature));
  }

  function confirmDraft(draft) {
    if (!draft || !draft.proposition) {
      return { ok: false, error: "Onaylanacak bir taslak bulunamadı." };
    }
    if (draft.kind === "connection") {
      const dup = findDuplicateConfirmedConnection({
        ifAtomId: draft.ifAtomId,
        thenAtomId: draft.thenAtomId,
        modality: draft.modality || "descriptive",
        scope: draft.scope || "genel",
        negated: false
      });
      if (dup) {
        return {
          ok: false,
          duplicateConnection: true,
          rejectedReason: "duplicate_connection",
          existingRecordId: dup.id,
          error:
            "Bu koşullu bağlantı zaten ekli. Aynı öncül ve sonuca sahip bağlantıyı tekrar eklemeye gerek yok; farklı bir başlangıç düşüncesinden aynı sonuca giden alternatif bir bağlantı kurabilirsin."
        };
      }
    }
    const added = session.accept(draft.proposition, draft.statement, "user");
    if (draft.kind === "thought") {
      registerAtomMeta(draft.atomId, {
        statement: draft.statement,
        negated: draft.negated,
        modality: draft.modality,
        scope: draft.scope
      });
      taskEvidence.UX1_ADD_THOUGHT.confirmed_premise_added = true;
    } else if (draft.kind === "connection") {
      registerAtomMeta(draft.ifAtomId, {
        statement: draft.ifText,
        negated: false,
        modality: draft.modality || "descriptive",
        scope: draft.scope || "genel"
      });
      registerAtomMeta(draft.thenAtomId, {
        statement: draft.thenText,
        negated: false,
        modality: draft.modality || "descriptive",
        scope: draft.scope || "genel"
      });
      taskEvidence.UX2_CONNECT_THOUGHTS.conditional_connection_added = true;
    }
    return {
      ok: true,
      recordId: added.id,
      thoughts: listThoughts()
    };
  }

  // UX2: Create an everyday "Eğer ... ise ..." connection with full conservative semantic safety
  function createConnectionDraft({ ifAtomId = null, ifText = "", thenText = "" }) {
    let resolvedIfAtom = null;
    let resolvedIfText = "";
    let resolvedIfScope = "genel";

    if (ifAtomId) {
      // Inspect existing confirmed thought record(s) so UX1's semantic boundaries cannot be bypassed in UX2!
      const matchingThoughts = session.list().filter((r) => {
        if (r.kind === "rule" || r.ast?.type === "implies") return false;
        const a = r.atom || r.ast?.operand?.atom || r.ast?.atom;
        return a === ifAtomId;
      });
      const existingRec = matchingThoughts[0] || null;
      const meta = atomMetaById.get(ifAtomId);
      if (!existingRec && !meta) {
        return { ok: false, rejectedReason: "missing_if", error: "Seçilen başlangıç düşüncesi bulunamadı." };
      }
      const effModality = existingRec?.modality || meta?.modality || "descriptive";
      const effNegated = Boolean(existingRec?.negated || existingRec?.ast?.type === "not");
      if (effModality !== "descriptive") {
        return {
          ok: false,
          rejectedReason: "normative_in_descriptive_rule",
          error:
            "Seçtiğin başlangıç düşüncesi bir gereklilik/kural ifadesi. Uygulama gereklilik ifadelerini doğrudan olgusal neden-sonuç bağlantısına dönüştürmez; lütfen olgusal bir durum cümlesi seç."
        };
      }
      if (effNegated) {
        return {
          ok: false,
          rejectedReason: "negated_in_simple_connection",
          error:
            "Seçtiğin düşünce olumsuz biçimde kayıtlı. Yanlış anlam eşleşmesini önlemek için bağlantı kurarken lütfen olumlu bir durum cümlesi seç."
        };
      }
      resolvedIfAtom = ifAtomId;
      resolvedIfText = getThoughtLabel(ifAtomId);
      resolvedIfScope = existingRec?.scope || meta?.scope || "genel";
    } else {
      const cleanIf = String(ifText || "").trim();
      if (!cleanIf) {
        return { ok: false, rejectedReason: "empty_if", error: "Lütfen 'Eğer' kısmına bir düşünce seç veya kısa bir cümle yaz." };
      }
      const ifAnalyzed = analyzeEverydayClause(cleanIf, { allowNormative: false, allowNegated: false });
      if (!ifAnalyzed.ok) {
        return ifAnalyzed;
      }
      resolvedIfAtom = ifAnalyzed.atomId;
      resolvedIfText = ifAnalyzed.statement;
      resolvedIfScope = ifAnalyzed.scope;
    }

    const cleanThen = String(thenText || "").trim();
    if (!cleanThen) {
      return { ok: false, rejectedReason: "empty_then", error: "Lütfen 'ise' kısmına beklenen sonucu yaz." };
    }
    const thenAnalyzed = analyzeEverydayClause(cleanThen, { allowNormative: false, allowNegated: false });
    if (!thenAnalyzed.ok) {
      return thenAnalyzed;
    }

    if (
      resolvedIfAtom === thenAnalyzed.atomId ||
      resolvedIfText.toLocaleLowerCase("tr-TR") === thenAnalyzed.statement.toLocaleLowerCase("tr-TR")
    ) {
      return { ok: false, rejectedReason: "identical_sides", error: "Bağlantının iki tarafı birbirinden farklı olmalı." };
    }

    // Preserve premise scope when connecting with a general consequent so SDK reasoning respects scope faithfully
    const ruleScope =
      resolvedIfScope !== "genel" && thenAnalyzed.scope === "genel"
        ? resolvedIfScope
        : thenAnalyzed.scope !== "genel" && resolvedIfScope === "genel"
          ? thenAnalyzed.scope
          : resolvedIfScope === thenAnalyzed.scope
            ? resolvedIfScope
            : null;

    if (ruleScope === null) {
      return {
        ok: false,
        rejectedReason: "scope_mismatch",
        error:
          "Bağlantının iki tarafı farklı zaman veya bağlam kapsayıcısı içeriyor. Uygulama farklı bağlamları sessizce birleştirmez; lütfen uyumlu kapsamda kısa cümleler yaz."
      };
    }

    const thenAtomId = thenAnalyzed.atomId;
    const duplicateExisting = findDuplicateConfirmedConnection({
      ifAtomId: resolvedIfAtom,
      thenAtomId,
      modality: "descriptive",
      scope: ruleScope,
      negated: false
    });
    if (duplicateExisting) {
      return {
        ok: false,
        duplicateConnection: true,
        rejectedReason: "duplicate_connection",
        existingRecordId: duplicateExisting.id,
        error:
          "Bu koşullu bağlantı zaten ekli. Aynı öncül ve sonuca sahip bağlantıyı tekrar eklemeye gerek yok; farklı bir başlangıç düşüncesinden aynı sonuca giden alternatif bir bağlantı kurabilirsin."
      };
    }
    const statement = `Eğer "${resolvedIfText}" doğru kabul edilirse, "${thenAnalyzed.statement}" sonucu çıkar.`;
    const proposition = {
      kind: "rule",
      atom: thenAtomId,
      conditions: [resolvedIfAtom],
      statement,
      quote: statement,
      negated: false,
      modality: "descriptive",
      scope: ruleScope,
      ast: AST.implies(AST.prop(resolvedIfAtom), AST.prop(thenAtomId))
    };

    return {
      ok: true,
      draft: {
        kind: "connection",
        statement,
        ifAtomId: resolvedIfAtom,
        thenAtomId,
        ifText: resolvedIfText,
        thenText: thenAnalyzed.statement,
        modality: "descriptive",
        scope: ruleScope,
        proposition
      }
    };
  }

  function resolveVerifiedProofs(reasonRes, confirmed) {
    const recordMap = new Map([
      ...confirmed.map((r) => [r.id, r]),
      ...(reasonRes.derived || []).map((d) => [d.id, d])
    ]);
    const verifiedProofs = [];
    let replayMismatchDetected = false;

    for (const proof of reasonRes.proofs || []) {
      const conclusion = (reasonRes.derived || []).find((d) => d.id === proof.conclusionId);
      const replay = conclusion
        ? verifyProofTrace(proof, recordMap, conclusion.ast)
        : { verified: false, reason: "missing_conclusion" };
      if (!replay.verified) {
        replayMismatchDetected = true;
        continue;
      }
      const conclusionNegated = Boolean(conclusion?.negated || conclusion?.ast?.type === "not");
      const targetAtom =
        conclusion?.ast?.atom ||
        conclusion?.ast?.operand?.atom ||
        conclusion?.atom ||
        conclusion?.ast?.name ||
        null;
      const modality = conclusion?.modality || getAtomQueryContext(targetAtom).modality || "descriptive";
      const scope = conclusion?.scope || getAtomQueryContext(targetAtom).scope || "genel";

      const premiseIds = extractProofPremiseIds(proof);
      const premiseDetails = [];
      for (const pid of premiseIds) {
        const rec = recordMap.get(pid);
        if (!rec) continue;
        const isConn = rec.kind === "rule" || rec.ast?.type === "implies";
        premiseDetails.push({
          id: rec.id,
          origin: rec.origin || "user",
          isTrialExample: rec.origin === "trial_example",
          revision: proof?.premiseRevisions?.[pid] ?? rec.revision ?? 1,
          kind: isConn ? "connection" : "thought",
          statement: rec.statement
        });
      }

      const proofSignature = buildProofSignature(proof, targetAtom, conclusionNegated, modality, scope, recordMap);
      verifiedProofs.push({
        proofId: proof.id || proofSignature,
        proofSignature,
        conclusionKey: buildConclusionKey({ atomId: targetAtom, conclusionNegated, modality, scope }),
        atomId: targetAtom,
        conclusionNegated,
        modality,
        scope,
        ast: conclusion?.ast || (conclusionNegated ? AST.not(AST.prop(targetAtom)) : AST.prop(targetAtom)),
        conclusionText: getThoughtLabel(targetAtom),
        premiseIds: [...premiseIds],
        premiseRevisions: { ...(proof.premiseRevisions || {}) },
        premiseDetails,
        premiseStatements: premiseDetails.map((p) => p.statement),
        isTrialExample: premiseDetails.some((p) => p.isTrialExample),
        verified: true
      });
    }

    return { verifiedProofs, replayMismatchDetected };
  }

  // UX2 & UX3: Real SDK query + genuine verified proof trace explanation
  function askAboutThought(atomId, { recordUx2Evidence = true } = {}) {
    if (!atomId) {
      return { ok: false, error: "Lütfen sormak istediğin cümleyi seç." };
    }
    lastQueryAtomId = atomId;
    const reasonRes = session.reason();
    const confirmed = session.list();
    const ctx = getAtomQueryContext(atomId);
    const qRes = evaluateQuery(reasonRes, AST.prop(atomId), {
      modality: ctx.modality,
      scope: ctx.scope
    });
    const status = qRes?.status || "unknown";
    const plain = PLAIN_STATUS_LABELS_TR[status] || PLAIN_STATUS_LABELS_TR.unknown;
    const { verifiedProofs, replayMismatchDetected } = resolveVerifiedProofs(reasonRes, confirmed);

    // Filter strictly to proofs that conclude this queried atomId (matching modality & scope)
    const matchingProofs = verifiedProofs.filter(
      (p) => p.atomId === atomId && p.modality === ctx.modality && p.scope === ctx.scope
    );

    const directSupportingThoughts = confirmed
      .filter((r) => {
        if (r.kind === "rule" || r.ast?.type === "implies") return false;
        const rAtom = r.atom || r.ast?.operand?.atom || r.ast?.atom || r.ast?.operand?.name || r.ast?.name;
        return rAtom === atomId;
      })
      .map((r) => ({
        id: r.id,
        revision: r.revision ?? 1,
        origin: r.origin || "user",
        isTrialExample: r.origin === "trial_example",
        negated: Boolean(r.negated || r.ast?.type === "not"),
        statement: r.statement
      }));

    if (recordUx2Evidence && !replayMismatchDetected) {
      const involvesConnection = confirmed.some(
        (r) =>
          (r.kind === "rule" || r.ast?.type === "implies") &&
          (r.atom === atomId || (Array.isArray(r.conditions) && r.conditions.includes(atomId)))
      );
      if (involvesConnection || matchingProofs.length > 0) {
        taskEvidence.UX2_CONNECT_THOUGHTS.related_inference_queried = true;
      }
    }

    return {
      ok: true,
      atomId,
      modality: ctx.modality,
      scope: ctx.scope,
      targetText: getThoughtLabel(atomId),
      status,
      icon: plain.icon,
      headline: plain.label,
      detail: plain.detail,
      proofs: matchingProofs,
      directSupportingThoughts,
      replayMismatchDetected
    };
  }

  function getLatestQueryExplanation({ markInspected = false } = {}) {
    let result;
    if (lastQueryAtomId && atomMetaById.has(lastQueryAtomId)) {
      result = askAboutThought(lastQueryAtomId, { recordUx2Evidence: false });
    } else {
      const { results, replayMismatchDetected } = listAllVerifiedPlainConclusions();
      if (results.length > 0) {
        result = askAboutThought(results[0].atomId, { recordUx2Evidence: false });
      } else {
        result = {
          ok: true,
          atomId: null,
          targetText: null,
          status: "unknown",
          icon: PLAIN_STATUS_LABELS_TR.unknown.icon,
          headline: "Henüz doğrulanmış bir çıkarım sonucu yok",
          detail:
            "Önceki adımda bir başlangıç düşüncesi, buna bağlı bir \"Eğer ... ise ...\" bağlantısı ekleyip soru sorduğunda, uygulamanın o sonuca nasıl ulaştığı burada sade bir dille gösterilir.",
          proofs: [],
          directSupportingThoughts: [],
          replayMismatchDetected
        };
      }
    }
    const hasDerivedVerifiedProof = Boolean(
      Array.isArray(result.proofs) &&
        result.proofs.length > 0 &&
        result.proofs.every((p) => p.verified === true)
    );
    const isDirectPremiseOnly = Boolean(
      !hasDerivedVerifiedProof &&
        Array.isArray(result.directSupportingThoughts) &&
        result.directSupportingThoughts.length > 0
    );
    result.hasDerivedVerifiedProof = hasDerivedVerifiedProof;
    result.isDirectPremiseOnly = isDirectPremiseOnly;
    // R2.2: Viewing an explanation without a genuine derived & replay-verified proof NEVER counts as UX3 evidence!
    if (markInspected && result.ok && result.targetText && !result.replayMismatchDetected && hasDerivedVerifiedProof) {
      taskEvidence.UX3_UNDERSTAND_RESULT.verified_explanation_inspected = true;
    }
    return result;
  }

  function listAllVerifiedPlainConclusions() {
    const reasonRes = session.reason();
    const confirmed = session.list();
    const { verifiedProofs, replayMismatchDetected } = resolveVerifiedProofs(reasonRes, confirmed);
    return { results: verifiedProofs, reasonRes, replayMismatchDetected };
  }

  // R2.1: Composite (modality + scope + polarity + atom) proof diffing using REAL SDK evaluateQuery status
  function diffConclusions(beforeProofs, afterProofs, afterReasonRes = null) {
    const effectiveReasonRes = afterReasonRes || session.reason();
    const beforeSigMap = new Map(beforeProofs.map((p) => [p.proofSignature, p]));
    const afterSigSet = new Set(afterProofs.map((p) => p.proofSignature));

    const invalidatedProofs = beforeProofs.filter((p) => !afterSigSet.has(p.proofSignature));
    const preservedProofs = afterProofs.filter((p) => beforeSigMap.has(p.proofSignature));

    const beforeByKey = new Map();
    for (const p of beforeProofs) {
      const key = p.conclusionKey || buildConclusionKey(p);
      if (!beforeByKey.has(key)) beforeByKey.set(key, []);
      beforeByKey.get(key).push(p);
    }
    const afterByKey = new Map();
    for (const p of afterProofs) {
      const key = p.conclusionKey || buildConclusionKey(p);
      if (!afterByKey.has(key)) afterByKey.set(key, []);
      afterByKey.get(key).push(p);
    }

    const retractedConclusions = [];
    const preservedIndependentConclusions = [];
    const partiallyInvalidatedPreservedConclusions = [];

    for (const [cKey, prevProofList] of beforeByKey.entries()) {
      const rep = prevProofList[0];
      const nextProofList = afterByKey.get(cKey) || [];
      const queryAst = rep.ast || (rep.conclusionNegated ? AST.not(AST.prop(rep.atomId)) : AST.prop(rep.atomId));
      const realQuery = evaluateQuery(effectiveReasonRes, queryAst, {
        modality: rep.modality || "descriptive",
        scope: rep.scope || "genel"
      });
      const actualStatusAfter = realQuery?.status || "unknown";

      if (nextProofList.length === 0) {
        // Never misreport directly supported conclusions as retracted!
        if (actualStatusAfter === "entailed" || actualStatusAfter === "both") {
          const preservedEntry = {
            conclusionKey: cKey,
            atomId: rep.atomId,
            conclusionNegated: rep.conclusionNegated,
            modality: rep.modality || "descriptive",
            scope: rep.scope || "genel",
            conclusionText: rep.conclusionText,
            survivingProofCount: 0,
            preservedByDirectPremise: true,
            invalidatedProofCount: prevProofList.length,
            statusAfter: actualStatusAfter
          };
          preservedIndependentConclusions.push(preservedEntry);
          partiallyInvalidatedPreservedConclusions.push(preservedEntry);
        } else {
          retractedConclusions.push({
            conclusionKey: cKey,
            atomId: rep.atomId,
            conclusionNegated: rep.conclusionNegated,
            modality: rep.modality || "descriptive",
            scope: rep.scope || "genel",
            conclusionText: rep.conclusionText,
            invalidatedProofCount: prevProofList.length,
            statusAfter: actualStatusAfter
          });
        }
      } else {
        const survivingPrior = nextProofList.filter((p) => beforeSigMap.has(p.proofSignature));
        const lostPrior = prevProofList.filter((p) => !afterSigSet.has(p.proofSignature));
        if (survivingPrior.length > 0 || actualStatusAfter === "entailed" || actualStatusAfter === "both") {
          const entry = {
            conclusionKey: cKey,
            atomId: rep.atomId,
            conclusionNegated: rep.conclusionNegated,
            modality: rep.modality || "descriptive",
            scope: rep.scope || "genel",
            conclusionText: nextProofList[0].conclusionText,
            survivingProofCount: survivingPrior.length,
            preservedByDirectPremise: false,
            invalidatedProofCount: lostPrior.length,
            statusAfter: actualStatusAfter
          };
          preservedIndependentConclusions.push(entry);
          if (lostPrior.length > 0) {
            partiallyInvalidatedPreservedConclusions.push(entry);
          }
        }
      }
    }

    const preservedIndependentProofConclusions = preservedIndependentConclusions.filter(
      (c) => !c.preservedByDirectPremise && Number(c.survivingProofCount) > 0
    );
    const preservedByDirectPremiseConclusions = preservedIndependentConclusions.filter(
      (c) => c.preservedByDirectPremise === true && Number(c.survivingProofCount) === 0
    );

    return {
      invalidatedProofs,
      preservedProofs,
      retractedConclusions,
      preservedIndependentConclusions,
      preservedIndependentProofConclusions,
      preservedByDirectPremiseConclusions,
      partiallyInvalidatedPreservedConclusions
    };
  }

  // UX4: Real SDK conservative ambiguity handling via buildPropositionDraft
  function tryAmbiguousPhrase(rawText) {
    const text = String(rawText || "").trim();
    if (!text) {
      return { ok: false, error: "Lütfen denemek istediğin kısa bir cümle yaz." };
    }
    const candidate = buildPropositionDraft(text);
    taskEvidence.UX4_AMBIGUOUS_PHRASE.ambiguity_evaluation_executed = true;
    const isFormalized = Boolean(
      candidate &&
        candidate.kind !== "unformalized" &&
        candidate.scope !== "belirsiz" &&
        !AMBIGUOUS_RE.test(text) &&
        candidate.atom
    );
    if (!isFormalized) {
      return {
        ok: true,
        formalized: false,
        icon: PLAIN_STATUS_LABELS_TR.unformalized.icon,
        headline: PLAIN_STATUS_LABELS_TR.unformalized.label,
        detail: PLAIN_STATUS_LABELS_TR.unformalized.detail
      };
    }
    return {
      ok: true,
      formalized: true,
      icon: "ℹ",
      headline: "Bu cümle açık bir yapı içeriyor",
      detail:
        "Uygulama bu cümlede açık bir yapı buldu; ancak senin açık onayın olmadan listene eklemez. Yoruma daha açık gündelik bir cümleyle (örneğin: \"Belki yarın hava açar.\") tekrar deneyebilirsin."
    };
  }

  // UX5: Add an explicitly labeled trial example independent chain using SDK origin="trial_example" (NEVER "user"!)
  function addTrialExampleIndependentChain() {
    const exIfText = "Örnek: Güneş açıyor.";
    const exThenText = "Örnek: Hava aydınlık olur.";
    const ifProbe = buildPropositionDraft("Güneş açıyor.");
    const thenProbe = buildPropositionDraft("Hava aydınlık olur.");
    const ifAtom = ifProbe?.atom || "ornek_gunes_aciyor";
    const thenAtom = thenProbe?.atom || "ornek_hava_aydinlik_olur";

    registerAtomMeta(ifAtom, { statement: exIfText, negated: false, modality: "descriptive", scope: "genel" });
    registerAtomMeta(thenAtom, { statement: exThenText, negated: false, modality: "descriptive", scope: "genel" });

    const existingList = session.list();
    const hasIf = existingList.some((r) => r.kind === "literal" && r.atom === ifAtom);
    if (!hasIf) {
      session.accept(
        {
          kind: "literal",
          atom: ifAtom,
          statement: exIfText,
          quote: exIfText,
          negated: false,
          modality: "descriptive",
          scope: "genel",
          ast: AST.prop(ifAtom)
        },
        exIfText,
        "trial_example"
      );
    }

    const connStatement = `Örnek bağlantı: Eğer "${exIfText}" doğru kabul edilirse, "${exThenText}" sonucu çıkar.`;
    const hasConn = existingList.some(
      (r) => r.kind === "rule" && r.atom === thenAtom && Array.isArray(r.conditions) && r.conditions[0] === ifAtom
    );
    if (!hasConn) {
      session.accept(
        {
          kind: "rule",
          atom: thenAtom,
          conditions: [ifAtom],
          statement: connStatement,
          quote: connStatement,
          negated: false,
          modality: "descriptive",
          scope: "genel",
          ast: AST.implies(AST.prop(ifAtom), AST.prop(thenAtom))
        },
        connStatement,
        "trial_example"
      );
    }

    const conclusions = listAllVerifiedPlainConclusions();
    return {
      ok: true,
      origin: "trial_example",
      ifAtomId: ifAtom,
      thenAtomId: thenAtom,
      thoughts: listThoughts(),
      conclusions,
      replayMismatchDetected: conclusions.replayMismatchDetected
    };
  }

  // UX5: Revise an existing thought with composite proof-dependency diffing + real SDK status checks
  function reviseThoughtFlip(propId) {
    const rec = session.list().find((r) => r.id === propId);
    if (!rec || rec.kind === "rule" || rec.ast?.type === "implies") {
      return { ok: false, error: "Değiştirilecek düşünce bulunamadı." };
    }
    const beforeConclusions = listAllVerifiedPlainConclusions();
    const nextNeg = !Boolean(rec.negated);
    const baseText = getThoughtLabel(rec.atom);
    const nextStatement = nextNeg ? `"${baseText}" — geçerli değil olarak işaretlendi` : baseText;
    session.revise(rec.id, {
      negated: nextNeg,
      statement: nextStatement,
      ast: nextNeg ? AST.not(AST.prop(rec.atom)) : AST.prop(rec.atom)
    });
    const afterConclusions = listAllVerifiedPlainConclusions();
    const diff = diffConclusions(beforeConclusions.results, afterConclusions.results, afterConclusions.reasonRes);

    if (!afterConclusions.replayMismatchDetected) {
      taskEvidence.UX5_REVISE_THOUGHT.thought_revised = true;
      if (diff.invalidatedProofs.length > 0) {
        taskEvidence.UX5_REVISE_THOUGHT.dependent_proof_retraction_verified = true;
      }
      // R2.2: Direct premise support NEVER counts as independent inference proof preservation!
      if (diff.preservedIndependentProofConclusions.length > 0 && diff.preservedProofs.length > 0) {
        taskEvidence.UX5_REVISE_THOUGHT.independent_proof_preservation_verified = true;
      }
    }

    return {
      ok: true,
      revisedId: rec.id,
      revisedAtomId: rec.atom,
      revisedLabel: baseText,
      negated: nextNeg,
      thoughts: listThoughts(),
      conclusions: afterConclusions,
      invalidatedProofs: diff.invalidatedProofs,
      preservedProofs: diff.preservedProofs,
      retractedConclusions: diff.retractedConclusions,
      preservedIndependentConclusions: diff.preservedIndependentConclusions,
      preservedIndependentProofConclusions: diff.preservedIndependentProofConclusions,
      preservedByDirectPremiseConclusions: diff.preservedByDirectPremiseConclusions,
      partiallyInvalidatedPreservedConclusions: diff.partiallyInvalidatedPreservedConclusions,
      replayMismatchDetected: afterConclusions.replayMismatchDetected
    };
  }

  // UX5: Add contradicting thought AND run genuine SDK query on an unrelated/independent conclusion
  function addContradictingThought(atomId) {
    if (!atomId || !atomMetaById.has(atomId)) {
      return { ok: false, error: "Karşıt bilgi eklenecek düşünce bulunamadı." };
    }
    const beforeConclusions = listAllVerifiedPlainConclusions();
    const ctx = getAtomQueryContext(atomId);
    const baseText = getThoughtLabel(atomId);
    const statement = `"${baseText}" ifadesine karşıt bilgi eklendi.`;
    const draft = {
      kind: "literal",
      atom: atomId,
      statement,
      quote: statement,
      negated: true,
      modality: ctx.modality,
      scope: ctx.scope,
      ast: AST.not(AST.prop(atomId))
    };
    const added = session.accept(draft, statement, "user");
    const afterConclusions = listAllVerifiedPlainConclusions();
    const diff = diffConclusions(beforeConclusions.results, afterConclusions.results, afterConclusions.reasonRes);
    const queryResult = askAboutThought(atomId, { recordUx2Evidence: false });

    // Paraconsistent isolation check: run real SDK evaluateQuery on an unrelated conclusion!
    let unrelatedQueryResult = null;
    const unrelatedProof = afterConclusions.results.find(
      (p) => p.atomId !== atomId && !p.premiseIds.includes(added.id) && p.premiseDetails.every((pd) => pd.statement !== baseText)
    );
    if (unrelatedProof) {
      unrelatedQueryResult = askAboutThought(unrelatedProof.atomId, { recordUx2Evidence: false });
    } else {
      const otherConcept = listQueryableConcepts().find((c) => c.atomId !== atomId);
      if (otherConcept) {
        unrelatedQueryResult = askAboutThought(otherConcept.atomId, { recordUx2Evidence: false });
      }
    }

    const replayMismatch = Boolean(
      queryResult.replayMismatchDetected ||
        afterConclusions.replayMismatchDetected ||
        unrelatedQueryResult?.replayMismatchDetected
    );

    if (!replayMismatch) {
      if (queryResult.status === "both" || queryResult.status === "contradicted") {
        taskEvidence.UX5_REVISE_THOUGHT.contradiction_tested = true;
      }
      if (unrelatedQueryResult && unrelatedQueryResult.status !== "both") {
        taskEvidence.UX5_REVISE_THOUGHT.unrelated_query_after_contradiction_checked = true;
      }
    }

    return {
      ok: true,
      recordId: added.id,
      queryResult,
      unrelatedQueryResult,
      thoughts: listThoughts(),
      conclusions: afterConclusions,
      invalidatedProofs: diff.invalidatedProofs,
      preservedProofs: diff.preservedProofs,
      retractedConclusions: diff.retractedConclusions,
      preservedIndependentConclusions: diff.preservedIndependentConclusions,
      partiallyInvalidatedPreservedConclusions: diff.partiallyInvalidatedPreservedConclusions,
      replayMismatchDetected: replayMismatch
    };
  }

  // UX6: Real SDK snapshot, genuine SDK restore rejection (passing structural precheck), & full-state verified restore
  function saveSessionCheckpoint() {
    const snap = session.snapshot();
    const state = canonicalStateFingerprint(session);
    const conclusions = listAllVerifiedPlainConclusions();
    const metaCopy = new Map();
    for (const [k, v] of atomMetaById.entries()) {
      metaCopy.set(k, { ...v });
    }
    const proofDependencies = extractVerifiedProofDependencies(conclusions);
    savedCheckpoint = {
      snapshot: snap,
      snapshotJson: state.snapshotJson,
      reasonJson: state.reasonJson,
      proofDependenciesJson: JSON.stringify(proofDependencies),
      atomMeta: metaCopy,
      itemCount: session.list().length,
      verifiedProofCount: conclusions.results.length,
      savedAtLocalTime: new Date().toLocaleTimeString("tr-TR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      })
    };
    if (!conclusions.replayMismatchDetected && savedCheckpoint.verifiedProofCount >= 1) {
      taskEvidence.UX6_SAVE_AND_RESTORE.checkpoint_saved_with_active_proof = true;
    }
    return {
      ok: true,
      itemCount: savedCheckpoint.itemCount,
      verifiedProofCount: savedCheckpoint.verifiedProofCount,
      savedAtLocalTime: savedCheckpoint.savedAtLocalTime,
      sessionOnlyNotice:
        "Çalışman yalnızca bu oturum içinde geçici olarak kaydedildi. Tarayıcı kapatıldığında bu geçici kayıt silinir; kalıcı bir yedekleme değildir."
    };
  }

  function tryCorruptedBackupRestore() {
    const beforeState = canonicalStateFingerprint(session);
    const beforeCount = session.list().length;
    const beforeConclusions = listAllVerifiedPlainConclusions();
    const beforeProofCount = beforeConclusions.results.length;
    const beforeProofDepsJson = JSON.stringify(extractVerifiedProofDependencies(beforeConclusions));

    const sdkInvalidBackup = {
      version: SCHEMA_VERSION,
      schemaVersion: SCHEMA_VERSION,
      sequence: 1,
      propositions: [
        {
          id: "p999",
          kind: "literal",
          statement: "Bozuk yedek kaydi",
          atom: "bozuk_kayit",
          modality: "descriptive",
          scope: "genel",
          revision: 1,
          ast: { type: "corrupted_invalid_ast_node" }
        }
      ],
      relations: [],
      rejected: []
    };

    const structuralCheck = validateBackupStructure(sdkInvalidBackup);
    if (!structuralCheck.ok) {
      return {
        ok: false,
        structuralPrecheckPassed: false,
        sdkRestoreInvoked: false,
        sdkRejected: false,
        fullStateIntact: true,
        error: "Kontrollü bozuk kayıt örneği ön kontrolü geçemedi."
      };
    }

    let sdkRestoreInvoked = false;
    let sdkRejected = false;
    let sdkErrorCode = null;
    try {
      sdkRestoreInvoked = true;
      session.restore(sdkInvalidBackup);
      sdkRejected = false;
    } catch (expectedErr) {
      sdkRejected = true;
      sdkErrorCode = expectedErr?.code || "restore_error";
    }

    const afterState = canonicalStateFingerprint(session);
    const afterConclusions = listAllVerifiedPlainConclusions();
    const afterProofCount = afterConclusions.results.length;
    const afterProofDepsJson = JSON.stringify(extractVerifiedProofDependencies(afterConclusions));
    const fullStateIntact =
      beforeState.snapshotJson === afterState.snapshotJson &&
      beforeState.reasonJson === afterState.reasonJson &&
      beforeProofCount === afterProofCount &&
      beforeProofDepsJson === afterProofDepsJson;

    if (!sdkRejected) {
      return {
        ok: false,
        structuralPrecheckPassed: true,
        sdkRestoreInvoked,
        sdkRejected: false,
        fullStateIntact,
        preservedCount: session.list().length,
        preservedProofCount: afterProofCount,
        dataLossDetected: !fullStateIntact,
        error: "Beklenmeyen durum: Bozuk kayıt örneği reddedilmedi."
      };
    }

    if (!fullStateIntact) {
      return {
        ok: false,
        structuralPrecheckPassed: true,
        sdkRestoreInvoked,
        sdkRejected: true,
        sdkErrorCode,
        fullStateIntact: false,
        preservedCount: session.list().length,
        preservedProofCount: afterProofCount,
        dataLossDetected: true,
        error: "Bozuk kayıt reddedildi ancak mevcut çalışma durumu tam olarak korunamadı."
      };
    }

    taskEvidence.UX6_SAVE_AND_RESTORE.corrupted_backup_sdk_rejected = true;

    return {
      ok: true,
      structuralPrecheckPassed: true,
      sdkRestoreInvoked,
      sdkRejected: true,
      sdkErrorCode,
      fullStateIntact: true,
      preservedCount: beforeCount,
      preservedProofCount: beforeProofCount,
      icon: "🛡",
      headline: "Bozuk kayıt güvenli biçimde reddedildi",
      detail:
        "Uygulama bozuk kayıt örneğini yüklemedi; mevcut düşüncelerin, bağlantıların ve ulaşılan sonuçlar eksiksiz biçimde korundu.",
      thoughts: listThoughts()
    };
  }

  function clearCurrentThoughtsForDemo() {
    session.clear();
    taskEvidence.UX6_SAVE_AND_RESTORE.workspace_cleared_for_restore = true;
    return {
      ok: true,
      thoughts: listThoughts(),
      conclusions: listAllVerifiedPlainConclusions()
    };
  }

  function restoreSessionCheckpoint() {
    if (!savedCheckpoint) {
      return { ok: false, error: "Önce çalışmanı kaydetmelisin." };
    }
    const check = validateBackupStructure(savedCheckpoint.snapshot);
    if (!check.ok) {
      return { ok: false, error: "Kayıt bütünlüğü doğrulanamadı." };
    }
    session.restore(savedCheckpoint.snapshot);
    atomMetaById.clear();
    for (const [k, v] of savedCheckpoint.atomMeta.entries()) {
      atomMetaById.set(k, { ...v });
    }
    const afterState = canonicalStateFingerprint(session);
    const conclusions = listAllVerifiedPlainConclusions();
    const afterProofDepsJson = JSON.stringify(extractVerifiedProofDependencies(conclusions));
    const fullStateVerified =
      afterState.snapshotJson === savedCheckpoint.snapshotJson &&
      afterState.reasonJson === savedCheckpoint.reasonJson &&
      conclusions.results.length === savedCheckpoint.verifiedProofCount &&
      afterProofDepsJson === savedCheckpoint.proofDependenciesJson;

    if (!fullStateVerified) {
      return {
        ok: false,
        fullStateVerified: false,
        dataLossDetected: true,
        error: "Geri yüklenen çalışma kaydedilen durumla birebir eşleşmedi."
      };
    }
    if (!conclusions.replayMismatchDetected) {
      taskEvidence.UX6_SAVE_AND_RESTORE.checkpoint_restored_verified = true;
    }
    return {
      ok: true,
      fullStateVerified: true,
      restoredCount: session.list().length,
      restoredProofCount: conclusions.results.length,
      thoughts: listThoughts(),
      conclusions,
      replayMismatchDetected: conclusions.replayMismatchDetected
    };
  }

  function getCanonicalSnapshotJson() {
    return canonicalStateFingerprint(session);
  }

  function hasSavedCheckpoint() {
    return Boolean(savedCheckpoint);
  }

  function getTaskEvidence(taskId) {
    const flags = taskEvidence[taskId] ? { ...taskEvidence[taskId] } : {};
    const missingCriteria = Object.entries(flags)
      .filter(([, val]) => val !== true)
      .map(([key]) => key);
    return {
      taskId,
      flags,
      missingCriteria,
      satisfied: missingCriteria.length === 0
    };
  }

  function getAllTaskEvidence() {
    const out = {};
    for (const tid of Object.keys(taskEvidence)) {
      out[tid] = getTaskEvidence(tid);
    }
    return out;
  }

  function reset() {
    session.clear();
    savedCheckpoint = null;
    lastQueryAtomId = null;
    atomMetaById.clear();
    taskEvidence = createInitialTaskEvidence();
  }

  return {
    analyzeEverydayClause,
    listThoughts,
    listQueryableConcepts,
    createThoughtDraft,
    confirmDraft,
    createConnectionDraft,
    askAboutThought,
    getLatestQueryExplanation,
    listAllVerifiedPlainConclusions,
    diffConclusions,
    tryAmbiguousPhrase,
    addTrialExampleIndependentChain,
    reviseThoughtFlip,
    addContradictingThought,
    saveSessionCheckpoint,
    tryCorruptedBackupRestore,
    clearCurrentThoughtsForDemo,
    restoreSessionCheckpoint,
    getCanonicalSnapshotJson,
    hasSavedCheckpoint,
    getTaskEvidence,
    getAllTaskEvidence,
    reset
  };
}
