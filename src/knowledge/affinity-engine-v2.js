/**
 * Socratest Sprint 07 (v7.0.0) — Advanced Philosophical Affinity Engine V2 (§29–§31 + Pre-Merge Review §9)
 *
 * Proposition & stance-level comparison grounded in verified sources and structured user evidence:
 *  - Preserves structured user statements (`statementId`, `confirmationStatus`, `attribution`, `status`).
 *  - Strictly rejects:
 *      * External quotations without endorsement
 *      * Rejected, retracted, deleted, or superseded positions
 *      * Hypothetical scenarios ("diyelim ki", "varsayalım", `isHypothetical: true`)
 *      * Unresolved / unconfirmed interpretations
 *      * Negated or contextually hedged/ambiguous claims misclassified by regex
 *  - Separates `primaryWorks` vs `secondaryReferences` cleanly (never labels SEP as a primary work).
 *  - ZERO calibrated-looking percentages (never outputs "87% Kantçı" etc.).
 */

import { PHILOSOPHERS_CATALOG, getSourcesByPhilosopher, SOURCE_BY_ID } from "./source-registry.js";
import { PHILOSOPHICAL_KNOWLEDGE_UNITS } from "./philosophical-corpus.js";
import { PhilosophicalOntology } from "../ontology/philosophical-ontology.js";
import { verifyCitationSupport } from "./citation-engine.js";

export const AFFINITY_ENGINE_V2_VERSION = "7.0.0";

const HYPOTHETICAL_FRAMING_RE = /(?:^\s*(?:diyelim\s+ki|varsayalım|farz\s+edelim|bir\s+an\s+için|hipotetik\s+olarak|eğer\s+.+olsaydı)|olsaydı\s+ne\s+olurdu|varsayımsal\s+olarak)/i;
const EXTERNAL_QUOTATION_RE = /(?:(?:\b(?:kant|platon|sokrates|aristoteles|spinoza|hume|mill|bentham|nietzsche|sartre|arendt|epiktetos|epikuros|descartes|farabi|bir\s+filozof|bazıları|kimileri)\b).{0,25}(?:der\s+ki|diyor\s+ki|göre|savunur|iddia\s+eder|söylemiş)|[“"][^”"]{8,}[”"]\s*(?:denir|derler|demiş|sözü))/i;
const EXPLICIT_ENDORSEMENT_RE = /\b(buna\s+katılıyorum|bunu\s+ben\s+de\s+savunuyorum|ben\s+de\s+böyle\s+düşünüyorum|benim\s+görüşüm\s+de\s+bu|kesinlikle\s+katılıyorum)\b/i;
const STANCE_NEGATION_OR_REJECTION_RE = /\b(katılmıyorum|savunmuyorum|doğru\s+bulmuyorum|kabul\s+etmiyorum|reddediyorum|sanmıyorum|böyle\s+düşünmüyorum|aksine\s+düşünüyorum|yanlış\s+buluyorum|geçerli\s+değil)\b/i;
const STANCE_HEDGE_OR_AMBIGUITY_RE = /\b(emin\s+değilim|kararsızım|bilmiyorum|bir\s+yandan\b.+\bdiğer\s+yandan|hem\s+doğru\s+hem\s+yanlış|tam\s+karar\s+veremedim|belki\s+de)\b/i;

/**
 * Evaluate whether a user statement (structured object or raw string) is eligible
 * as confirmed personal philosophical evidence for Affinity V2.
 */
export function evaluateStatementEligibility(stmt, index = 0) {
  if (stmt === null || stmt === undefined) {
    return { eligible: false, reason: "empty_statement", statementId: null, text: "" };
  }

  const isObj = typeof stmt === "object";
  const text = String(
    isObj ? (stmt.effectiveText || stmt.originalText || stmt.text || stmt.answerText || "") : stmt
  ).trim();
  const statementId = isObj ? (stmt.statementId || stmt.id || `stmt_${index + 1}`) : `raw_stmt_${index + 1}`;

  if (!text) {
    return { eligible: false, reason: "empty_text", statementId, text: "" };
  }

  if (isObj) {
    if (stmt.confirmed === false || stmt.confirmationStatus === "unconfirmed" || stmt.confirmationStatus === "rejected" || stmt.confirmationStatus === "pending") {
      return { eligible: false, reason: "unconfirmed_or_rejected_position", statementId, text };
    }
    const status = String(stmt.status || "").toLowerCase();
    if (["rejected", "retracted", "deleted", "superseded", "unresolved", "pending_confirmation", "draft"].includes(status)) {
      return { eligible: false, reason: `ineligible_status:${status}`, statementId, text };
    }
    if (stmt.retracted === true || stmt.deleted === true || Boolean(stmt.supersededBy)) {
      return { eligible: false, reason: "retracted_deleted_or_superseded", statementId, text };
    }
    if (stmt.isHypothetical === true || stmt.epistemicCategory === "hypothetical" || stmt.scope === "hypothetical") {
      return { eligible: false, reason: "hypothetical_scenario", statementId, text };
    }
    if (stmt.isQuotation === true || (stmt.attribution && stmt.attribution !== "user" && stmt.attribution !== "user_confirmed")) {
      return { eligible: false, reason: "external_quotation_or_non_user_attribution", statementId, text };
    }
  }

  // Textual guards for hypothetical framing and unendorsed external quotations
  if (HYPOTHETICAL_FRAMING_RE.test(text)) {
    return { eligible: false, reason: "hypothetical_framing_detected", statementId, text };
  }
  if (EXTERNAL_QUOTATION_RE.test(text) && !EXPLICIT_ENDORSEMENT_RE.test(text)) {
    return { eligible: false, reason: "external_quotation_without_endorsement", statementId, text };
  }

  return {
    eligible: true,
    reason: null,
    statementId,
    text,
    confirmationStatus: isObj ? (stmt.confirmationStatus || (stmt.confirmed ? "confirmed" : "implicit_dialogue_statement")) : "raw_string_input"
  };
}

/**
 * Proposition-level stance detectors aligned 1-to-1 with `philosophical-corpus.js` stanceAxis & stanceDirection.
 */
const STANCE_AXIS_DETECTORS = Object.freeze([
  {
    axis: "deontology_vs_consequentialism",
    rules: [
      {
        direction: "deontology",
        re: /(?:ahlaki\s+ödev\s+(?:sonuç\w*\s+üstün|esastır|temeldir)|ödev\s+sonuç\w*\s+üstün|niyet\s+(?:belirler|önemlidir|esastır)|evrensel\s+ilke\s+(?:esastır|bağlayıcıdır)|koşulsuz\s+(?:ahlak|buyruk)|insan\s+onuru\s+(?:asla\s+)?araçsallaştır\w*|sonuç\w*\s+ne\s+olursa\s+olsun\s+doğru)/i
      },
      {
        direction: "consequentialism",
        re: /(?:yalnızca\s+sonuç|sonuçlar\s+(?:belirler|önemlidir|ölçüttür)|toplam\s+fayda|çoğunluğun\s+mutluluğu|ödev\s+anlamsız|mutlak\s+kural\w*\s+(?:yok|yanlış)|fayda\s+en\s+yüksek\s+ölçüt)/i
      }
    ]
  },
  {
    axis: "human_dignity",
    rules: [
      { direction: "pro", re: /(?:insan\s+onuru\s+(?:asla\s+)?araçsallaştır\w*\s*(?:lamaz|yanlış|olmaz|kabul\s+edilemez)?|insan\s+kendi\s+başına\s+amaç)/i },
      { direction: "contra", re: /(?:insan\s+onuru\s+ikincildir|birey\s+çoğunluk\s+için\s+araç\s+olabilir)/i }
    ]
  },
  {
    axis: "absolute_honesty",
    rules: [
      { direction: "pro", re: /(?:yalan\s+(?:her\s+koşulda|asla|hiçbir\s+zaman)\s+(?:yanlış|söylenmemeli|meşru\s+değil)|dürüstlük\s+mutlak\s+ödev)/i },
      { direction: "contra", re: /(?:masum\w*\s+korumak\s+için\s+yalan|zarar\w*\s+önlemek\s+için\s+yalan|yalan\s+bazen\s+(?:gerekli|haklı|meşru))/i }
    ]
  },
  {
    axis: "harm_principle",
    rules: [
      { direction: "pro", re: /(?:başkasına\s+zarar\s+vermediği\s+sürece|zarar\s+ilkesi\s+gereği|bireysel\s+özgürlük\s+korunmalı|devlet\s+müdahale\s+etmemeli)/i },
      { direction: "contra", re: /(?:devlet\s+her\s+alana\s+müdahale\s+etmeli|bireysel\s+özgürlük\s+ikincildir|zarar\s+vermese\s+de\s+yasaklanmalı)/i }
    ]
  },
  {
    axis: "free_will_vs_determinism",
    rules: [
      { direction: "radical_freedom", re: /(?:özgür\s+irade\s+(?:vardır|gerçektir)|kendi\s+seçimlerimizle\s+kendimizi\s+kurarız|seçim\s+özgürlüğümüz\s+var|özgürlüğe\s+mahk[uû]m|varoluş\s+özden\s+önce)/i },
      { direction: "determinist", re: /(?:özgür\s+irade\s+(?:yok|yanılsama|imk[aâ]nsız)|her\s+şey\s+önceden\s+belirlenmiştir|katı\s+belirlenimcilik|kader\s+her\s+şeyi\s+belirler|nedensellik\s+zinciri\s+her\s+şeyi\s+belirler)/i }
    ]
  },
  {
    axis: "compatibilism",
    rules: [
      { direction: "pro", re: /(?:nedensellik\s+ile\s+sorumluluk\s+uzlaşabilir|belirlenimcilik\s+ve\s+özgürlük\s+birlikte\s+mümkün|bağdaşırcılık\s+(?:doğru|tutarlı|savun))/i }
    ]
  },
  {
    axis: "rational_epistemology",
    rules: [
      { direction: "pro", re: /(?:bilgi\s+(?:saf\s+)?akıldan\s+gelir|akıl\s+duyulardan\s+üstündür|doğuştan\s+gelen\s+ilkeler\s+vardır|kesin\s+bilgi\s+akılla)/i },
      { direction: "contra", re: /(?:bilgi\s+deneyimden\s+gelir|gözlem\s+ve\s+deney\s+olmadan\s+bilgi\s+olmaz|deneyim\s+temeldir|tümevarım\s+kesin\s+değildir)/i }
    ]
  },
  {
    axis: "virtue_ethics",
    rules: [
      { direction: "pro", re: /(?:karakter\s+ve\s+erdem|pratik\s+bilgelik|altın\s+orta|ölçülülük\s+ve\s+denge|iyi\s+yaşam\s+erdemle)/i },
      { direction: "contra", re: /(?:erdem\s+anlamsız|ölçülülük\s+gereksiz)/i }
    ]
  },
  {
    axis: "stoic_control",
    rules: [
      { direction: "pro", re: /(?:kontrol\s+edemediğimiz\s+olaylar|kendi\s+tepkilerimizden\s+sorumluyuz|içsel\s+dinginlik|yargılarımızı\s+yönetmek)/i },
      { direction: "contra", re: /(?:kendi\s+tepkilerimizden\s+sorumlu\s+değiliz|dış\s+olaylar\s+tepkilerimizi\s+zorunlu\s+kılar)/i }
    ]
  },
  {
    axis: "individual_judgment",
    rules: [
      { direction: "pro", re: /(?:kör\s+itaat\s+yanlıştır|otorite\s+sorgulanmalı|bireysel\s+yargı\s+sorumluluğu|emir\s+altında\s+olmak\s+sorumluluğu\s+kaldırmaz)/i },
      { direction: "contra", re: /(?:kör\s+itaat\s+doğrudur|bireyin\s+yargı\s+sorumluluğu\s+yoktur|otoriteye\s+sorgusuz\s+itaat)/i }
    ]
  },
  {
    axis: "epistemic_humility",
    rules: [
      { direction: "pro", re: /(?:bilmediğimi\s+biliyorum|kesinlikten\s+kuşku\s+duyarım|sürekli\s+sorgulamak\s+gerekir|yanılabiliriz)/i },
      { direction: "contra", re: /(?:her\s+şey\s+mutlak\s+kesindir|kuşku\s+duymak\s+gereksizdir)/i }
    ]
  },
  {
    axis: "authenticity_vs_bad_faith",
    rules: [
      { direction: "pro", re: /(?:kötü\s+niyet|bahanelerin\s+arkasına\s+saklanmak|otantik\s+yaşam|seçim\s+yapmamak\s+da\s+bir\s+seçim)/i }
    ]
  },
  {
    axis: "perspectivism",
    rules: [
      { direction: "pro", re: /(?:mutlak\s+hakikat\s+yoktur\s+yalnızca\s+yorumlar|her\s+ahlak\s+tarihsel\s+ve\s+perspektiftir)/i }
    ]
  },
  {
    axis: "virtuous_community",
    rules: [
      { direction: "pro", re: /(?:erdemli\s+toplum|ortak\s+iyi\s+ve\s+iş\s+birliği|adil\s+toplumsal\s+düzen\s+olmadan\s+olgunluk\s+olmaz)/i }
    ]
  }
]);

/**
 * Extract directional stances from eligible user statements.
 * Strictly guards against negation, rejection framing, hedging, ambiguity, and pure questions.
 */
export function extractUserStances(eligibleStatements = []) {
  const stances = new Map(); // axis -> { direction, statementText, statementId }
  const ambiguousMatches = [];

  for (const item of eligibleStatements) {
    const text = typeof item === "string" ? item : (item.text || "");
    const stmtId = typeof item === "object" ? (item.statementId || null) : null;
    if (!text.trim()) continue;

    // Pure questions or hedged/ambiguous statements do not establish a directional stance
    if (text.trim().endsWith("?") && !/[.!]/.test(text.slice(0, -1))) {
      ambiguousMatches.push({ statementId: stmtId, reason: "interrogative_not_assertion" });
      continue;
    }
    if (STANCE_HEDGE_OR_AMBIGUITY_RE.test(text)) {
      ambiguousMatches.push({ statementId: stmtId, reason: "hedged_or_ambiguous_stance" });
      continue;
    }

    const lowerTr = text.toLocaleLowerCase("tr-TR");
    // Reject negated endorsement framing ("... fikrine katılmıyorum", "... savunmuyorum")
    if (STANCE_NEGATION_OR_REJECTION_RE.test(lowerTr)) {
      ambiguousMatches.push({ statementId: stmtId, reason: "negated_or_rejected_framing" });
      continue;
    }

    for (const det of STANCE_AXIS_DETECTORS) {
      const matched = det.rules.filter(r => r.re.test(lowerTr));
      if (matched.length === 1) {
        stances.set(det.axis, { direction: matched[0].direction, statementText: text, statementId: stmtId });
      } else if (matched.length > 1) {
        ambiguousMatches.push({ statementId: stmtId, axis: det.axis, reason: "conflicting_regex_directions_in_same_statement" });
      }
    }
  }
  return { stances, ambiguousMatches };
}

/**
 * Qualitative Turkish affinity band label — strictly NO percentages or identity labels.
 */
function qualitativeBandTr(stanceRelation, alignedCount, contrastingCount, sharedConceptCount) {
  if (stanceRelation === "contrasting") {
    return "Aynı kavram, karşıt felsefi konum";
  }
  if (stanceRelation === "partial_tension") {
    return "Kısmi kavramsal yakınlık ve ilkesel gerilim";
  }
  if (stanceRelation === "aligned" && (alignedCount >= 2 || sharedConceptCount >= 2)) {
    return "Kaynak destekli belirgin düşünsel yakınlık";
  }
  if (stanceRelation === "aligned") {
    return "Bu konudaki yaklaşımınla tutarlı felsefi paralellik";
  }
  if (stanceRelation === "topic_mention_only") {
    return "Ortak kavram teması (tutum henüz doğrulanmadı)";
  }
  return "Yetersiz veri";
}

/**
 * §29–§31 + Pre-Merge Review §9: Run Advanced Philosophical Affinity Engine V2.
 */
export function analyzePhilosophicalAffinitiesV2(userStatements = [], options = {}) {
  const ontology = options.ontology || new PhilosophicalOntology();
  const maxCards = Math.min(5, Math.max(1, options.maxCards || 3));

  const eligibleStatements = [];
  const rejectedStatements = [];

  (userStatements || []).forEach((s, idx) => {
    const check = evaluateStatementEligibility(s, idx);
    if (check.eligible) {
      eligibleStatements.push(check);
    } else {
      rejectedStatements.push({ statementId: check.statementId, reason: check.reason });
    }
  });

  if (eligibleStatements.length === 0) {
    return {
      version: AFFINITY_ENGINE_V2_VERSION,
      epistemicDisclosureTr: "Yeterli doğrulanmış kullanıcı ifadesi bulunmadığı için filozof karşılaştırması oluşturulmadı.",
      eligibleStatementCount: 0,
      rejectedStatements,
      ambiguousStances: [],
      detectedConcepts: [],
      detectedStances: [],
      comparisons: []
    };
  }

  const combinedText = eligibleStatements.map(s => s.text).join(" ");
  const detectedConcepts = ontology.detectConceptsInText(combinedText);
  const userConceptSet = new Set(detectedConcepts.map(c => c.conceptId));
  const { stances: userStances, ambiguousMatches } = extractUserStances(eligibleStatements);

  const scored = [];

  for (const phil of PHILOSOPHERS_CATALOG) {
    const philName = phil.name || phil.nameTr || phil.philosopherId;
    const philEra = phil.era || phil.eraTr || "";
    const philSchool = phil.school || phil.traditionTr || "";
    const philUnits = PHILOSOPHICAL_KNOWLEDGE_UNITS.filter(u => u.philosopherId === phil.philosopherId);
    const philSources = getSourcesByPhilosopher(phil.philosopherId);

    const sharedConcepts = [];
    const seenConcept = new Set();
    for (const u of philUnits) {
      for (const cid of u.concepts || []) {
        if (userConceptSet.has(cid) && !seenConcept.has(cid)) {
          seenConcept.add(cid);
          sharedConcepts.push(cid);
        }
      }
    }

    const alignedClaims = [];
    const contrastingClaims = [];

    for (const u of philUnits) {
      if (!u.stanceAxis || !userStances.has(u.stanceAxis)) continue;
      const userStance = userStances.get(u.stanceAxis);
      if (userStance.direction === u.stanceDirection) {
        alignedClaims.push({ unit: u, userStance });
      } else {
        contrastingClaims.push({ unit: u, userStance });
      }
    }

    if (sharedConcepts.length === 0 && alignedClaims.length === 0 && contrastingClaims.length === 0) {
      continue;
    }

    let stanceRelation = "topic_mention_only";
    if (alignedClaims.length > 0 && contrastingClaims.length > 0) {
      stanceRelation = "partial_tension";
    } else if (contrastingClaims.length > 0 && alignedClaims.length === 0) {
      stanceRelation = "contrasting";
    } else if (alignedClaims.length > 0) {
      stanceRelation = "aligned";
    }

    const rankScore =
      alignedClaims.length * 4.5 +
      sharedConcepts.length * 1.4 +
      (stanceRelation === "partial_tension" ? 1.5 : 0) +
      (stanceRelation === "contrasting" ? 0.5 : 0);

    const anchorUnit = alignedClaims[0]?.unit || contrastingClaims[0]?.unit ||
      philUnits.find(u => (u.concepts || []).some(c => userConceptSet.has(c))) || philUnits[0];

    // Fail-closed citation check for the anchor unit
    const anchorSrc = anchorUnit ? SOURCE_BY_ID[anchorUnit.sourceId] : null;
    const anchorVerification = anchorUnit && anchorSrc
      ? verifyCitationSupport({
          claimText: anchorUnit.statement,
          sourceId: anchorSrc.sourceId,
          passageId: anchorUnit.passageId,
          unitId: anchorUnit.unitId,
          claimedAuthor: anchorUnit.attributedAuthor,
          claimedUrl: anchorSrc.canonicalUrl,
          requireExactStructuredMatch: true
        })
      : { verified: false };

    if (!anchorVerification.verified) {
      continue;
    }

    const sharedConceptLabelsTr = sharedConcepts
      .map(cid => ontology.getConcept(cid)?.labelTr || cid);

    const primaryWorks = philSources
      .filter(s => s.sourceType === "primary_philosophical_work")
      .slice(0, 2)
      .map(s => ({
        sourceId: s.sourceId,
        sourceType: s.sourceType,
        titleTr: s.titleTr,
        titleOriginal: s.title,
        publicationDate: s.publicationDate,
        canonicalUrl: s.canonicalUrl
      }));

    const secondaryReferences = philSources
      .filter(s => s.sourceType !== "primary_philosophical_work")
      .slice(0, 2)
      .map(s => ({
        sourceId: s.sourceId,
        sourceType: s.sourceType,
        titleTr: s.titleTr,
        titleOriginal: s.title,
        referencedPrimaryWork: s.referencedPrimaryWork || null,
        publicationDate: s.publicationDate,
        canonicalUrl: s.canonicalUrl
      }));

    const evidenceStatementIds = [...new Set([
      ...alignedClaims.map(x => x.userStance.statementId),
      ...contrastingClaims.map(x => x.userStance.statementId)
    ].filter(Boolean))];

    let comparisonSummaryTr = "";
    if (stanceRelation === "aligned") {
      comparisonSummaryTr = `${philName} (${philSchool}), bu diyalogda dile getirdiğin konumla aynı eksende kesişen bir çerçeve sunar: ${anchorUnit?.statement || ""}`;
    } else if (stanceRelation === "contrasting") {
      comparisonSummaryTr = `${philName} ile aynı kavram alanını konuşuyorsun; ancak senin ifaden ${philName}'in temel yaklaşımından belirgin biçimde ayrışıyor. ${anchorUnit?.statement || ""}`;
    } else if (stanceRelation === "partial_tension") {
      comparisonSummaryTr = `${philName} ile bazı eksenlerde ortak bir çizgi paylaşırken başka bir ilkede belirgin bir gerilim yaşıyorsun; bu durum düşüncenin tek bir okula indirgenemeyeceğini gösterir.`;
    } else {
      comparisonSummaryTr = `${sharedConceptLabelsTr.join(", ")} kavramları üzerinden ${philName}'in eserleriyle ortak bir tartışma zemini görünüyor; ancak bu kavramlara dair kesin tutumun henüz doğrulanmış değil.`;
    }

    scored.push({
      rankScore,
      philosopherId: phil.philosopherId,
      philosopherNameTr: philName,
      eraTr: philEra,
      traditionTr: philSchool,
      epistemicCategory: "source_grounded_philosophical_comparison",
      stanceRelation,
      affinityBandTr: qualitativeBandTr(stanceRelation, alignedClaims.length, contrastingClaims.length, sharedConcepts.length),
      sharedConcepts,
      sharedConceptLabelsTr,
      alignedAxes: [...new Set(alignedClaims.map(x => x.unit.stanceAxis))],
      contrastingAxes: [...new Set(contrastingClaims.map(x => x.unit.stanceAxis))],
      evidenceStatementIds,
      anchorUnitId: anchorUnit?.unitId || null,
      anchorStatementTr: anchorUnit?.statement || null,
      anchorVerified: true,
      primaryWorks,
      secondaryReferences,
      comparisonSummaryTr,
      cautionTr: "Bu karşılaştırma kalıcı bir kimlik etiketi değil; doğrulanmış kullanıcı ifadelerin ile felsefi kaynaklar arasındaki geçici ve nitel bir karşılaştırmadır."
    });
  }

  const relationPriority = { aligned: 3, partial_tension: 2, contrasting: 1, topic_mention_only: 1 };
  scored.sort((a, b) =>
    (relationPriority[b.stanceRelation] || 0) - (relationPriority[a.stanceRelation] || 0) ||
    b.rankScore - a.rankScore ||
    a.philosopherId.localeCompare(b.philosopherId)
  );

  const comparisons = scored.slice(0, maxCards).map(({ rankScore, ...rest }) => rest);

  return {
    version: AFFINITY_ENGINE_V2_VERSION,
    epistemicDisclosureTr: "Felsefi yakınlık değerlendirmesi yüzde skoru veya kişilik etiketi üretmez; yalnızca doğrulanmış ve reddedilmemiş ifadelerini birincil eserler ve açıkça ayrılmış ikincil referanslarla nitel olarak karşılaştırır.",
    eligibleStatementCount: eligibleStatements.length,
    rejectedStatements,
    ambiguousStances: ambiguousMatches,
    detectedConcepts: detectedConcepts.map(c => ({ conceptId: c.conceptId, labelTr: c.labelTr })),
    detectedStances: Array.from(userStances.entries()).map(([axis, info]) => ({
      axis,
      direction: info.direction,
      statementId: info.statementId
    })),
    comparisons
  };
}
