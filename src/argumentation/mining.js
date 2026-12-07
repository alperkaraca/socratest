/**
 * Socratest Sprint 04.1 — Turkish Argument Mining, Attribution Safety & Provenance Preservation
 *
 * Identifies: Claim, Premise, Conclusion, Reason, Assumption (as unconfirmed_assumption_candidate),
 * Evidence (strictly as unverified evidence claim), Definition, Objection, Counterargument,
 * Exception, Value statement, Hypothetical example, and Attributed belief.
 *
 * Core Safety Invariants:
 * - Reported belief is NEVER personal belief (supports Turkish SOV clause-final reporting verbs).
 * - User disagreement/endorsement with a third-party view is represented as separate semantic records.
 * - Unresolved attribution triggers a clarification question instead of assuming user belief.
 * - Evidence claims are NEVER marked as verified empirical evidence.
 * - Confirmed proposition records preserve full semantic provenance without flat-text concatenation.
 */
import { normalizeWhitespace } from "../core/model.js";
import {
  ARGUMENTATION_LIMITS,
  createArgumentNode,
  createArgumentRecord,
  createArgumentRelation
} from "./model.js";

const BECAUSE_RE = /\s+(?:çünkü|zira|nedeniyle|sebebiyle|dolayı)\s+/i;
const THEREFORE_RE = /\s+(?:bu\s+yüzden|dolayısıyla|o\s+halde|sonuç\s+olarak|demek\s+ki)\s+/i;
const EXCEPTION_RE = /(?:[,;]\s*|\s+)(?:ancak|fakat|ama|ne\s+var\s+ki|şu\s+koşulda|istisna\s+olarak|hariç)\s+/i;

// Evidence cues checked BEFORE generic "... göre" attribution so "Verilere göre..." is evidence, not third-party belief
const EVIDENCE_GORE_RE = /^(?:(?:son|yeni|yakın\s+tarihli|son\s+dönem|akademik|bağımsız|saha|uluslararası|klinik|tarihsel|ampirik|bilimsel|deneysel|resmi|güncel)\s+)?(?:verilere|araştırmalara|istatistiklere|bulgulara|deney\s+sonuçlarına|raporlara|gözlemlere|kayıtlara|anketlere|ölçümlere)\s+göre\b/i;
const EVIDENCE_RE = /(?:verilere\s+göre|araştırmalara\s+göre|istatistiklere\s+göre|klinik\s+çalışma|çalışma\s+sonuçları|araştırma\s+sonuçları|deney\s+sonuçları|deneysel\s+(?:veri|bulgu|sonuç)|deneyle|ampirik|araştırma|veri(?:ler|lere|si)?|istatistik|gözlem|tarihsel\s+kayıt|rapor|bulgu|anket|ölçüm|örneğin|mesela)/i;
const ANECDOTE_RE = /(?:kendi\s+deneyimim|benim\s+başıma\s+gelen|geçen\s+gün\s+gördüm|tanıdığım\s+bir)/i;
const AUTHORITY_CITE_RE = /(?:uzmanlara\s+göre|bilim\s+insanlarına\s+göre|profesör\w*\s+göre|akademisyenlere\s+göre|hukukçulara\s+göre|doktorlara\s+göre)/i;

// General Turkish attribution patterns (clause-initial, SOV clause-final, passive reporting, quoted)
const ATTRIBUTION_SUBJECT_START_RE = /^(?:bazıları|bazı\s+\S+|kimi\s+\S+|birçok\s+\S+|pek\s+çok\s+\S+|çoğu\s+\S+|insanların\s+(?:bir\s+kısmı|çoğu)|toplum|filozoflar|düşünürler|uzmanlar|arkadaşım|annem|babam|öğretmenim|hocalarım|karşıt\s+görüş|eleştirmenler|[A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,24}(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,24})?)/;
const SOV_REPORTING_VERB_RE = /(?:düşünüyor|düşünür|savunuyor|savunur|ileri\s+sürüyor|ileri\s+sürer|öne\s+sürüyor|öne\s+sürer|iddia\s+ediyor|iddia\s+eder|inanıyor|inanır|söylüyor|söyler|belirtiyor|belirtir|diyor|der|görüşünde|kanaatinde|savında|zorunlu\s+görüyor|görüyor|görür|odaklanıyor|odaklanır|yaklaşıyor|benimsiyor|kabul\s+ediyor|merkeze\s+alıyor)[.!?]?$/i;
const PREFIX_ATTRIBUTION_RE = /^(?:(?:uzmanlara|bir\s+görüşe|kimi\s+görüşlere|bazı\s+görüşlere|farklı\s+bir\s+yaklaşıma)\s+göre|[^\s,]{2,28}(?:['’](?:in|ın|un|ün|nin|nın|nun|nün))?\s+(?:görüşüne|yaklaşımına|düşüncesine|savına)\s+göre|şöyle\s+bir\s+görüş\s+var\s*:?)/i;
const GENERIC_GORE_PERSON_RE = /^([A-ZÇĞİÖŞÜa-zçğıöşü\s'’]{2,34}?)\s+göre[,:]?\s+/i;
const PASSIVE_REPORTING_RE = /(?:(?:dığı|diği|duğu|düğü|tığı|tiği|tuğu|tüğü|acağı|eceği)\s+(?:(?:sıkça|genellikle|yaygın\s+olarak|çoğunlukla)\s+)?(?:söyleniyor|iddia\s+ediliyor|ileri\s+sürülüyor|öne\s+sürülüyor|dile\s+getiriliyor|dile\s+getirilir|vurgulanıyor|düşünülüyor|savunuluyor|kabul\s+ediliyor|belirtiliyor|ifade\s+ediliyor|inanılıyor)|deniliyor|söylenir|dile\s+getiriliyor|dile\s+getirilir|iddia\s+ediliyor|öne\s+sürülüyor|ileri\s+sürülüyor|düşünülüyor|savunuluyor|kabul\s+ediliyor|belirtiliyor|ifade\s+ediliyor|inanılıyor)[.!?]?$/i;
const QUOTED_STATEMENT_RE = /["“”«»][^"“”«»]{4,}["“”«»]/;

const USER_DISAGREEMENT_SPLIT_RE = /\s*(?:[,;]|\s)\s*(?:ama|fakat|ancak|lakin)\s+(?:ben\s+)?(?:buna\s+)?(?:katılmıyorum|böyle\s+düşünmüyorum|aynı\s+fikirde\s+değilim|doğru\s+bulmuyorum|reddediyorum).*$/i;
const USER_ENDORSEMENT_SPLIT_RE = /\s*(?:[,;]|\s)\s*(?:ve\s+)?(?:ben\s+de\s+(?:(?:buna|bu\s+yaklaşıma|bu\s+görüşe|bu\s+düşünceye|bu\s+fikre|bunu)\s+)?(?:katılıyorum|aynı\s+fikirdeyim|destekliyorum|böyle\s+düşünüyorum|onaylıyorum|benimsiyorum)).*$/i;
const USER_PARTIAL_AGREEMENT_SPLIT_RE = /\s*(?:[,;]|\s)\s*(?:ama|fakat|ancak|ve)?\s*(?:ben\s+(?:de\s+)?)?(?:kısmen|bir\s+ölçüde|belli\s+ölçüde)\s+(?:katılıyorum|hak\s+veriyorum|destekliyorum).*$/i;
const USER_CONTRASTIVE_STANCE_SPLIT_RE = /\s*(?:[,;]|\s)\s*(?:ama|fakat|ancak|lakin)\s+(?:ben(?:\s+de)?|bence|bana\s+göre)\s+.+$/i;

const HYPOTHETICAL_RE = /(?:diyelim\s+ki|varsayalım\s+ki|farz\s+edelim|hayali\s+bir|varsayımsal\s+olarak|eğer\s+bir\s+gün)/i;
const DEFINITION_RE = /(?:demektir|anlamına\s+gelir|olarak\s+tanımlanır|tanımı\s+şudur|denir\b)|(?:yalnızca|sadece)\s+\S+(?:\s+\S+){0,3}(?:maktır|mektir|dır|dir|tur|tür)/i;

// Value statement vs epistemic/methodological claim distinction
// General Turkish value predicates
const EXPLICIT_VALUE_RE = /(?:ahlaken|ahlaki(?:\s+olarak|\s+bir\s+değer|\s+açıdan)?|etik(?:\s+olarak|\s+bir\s+değer)?|erdemli|yanlıştır|kötüdür|iyidir|üstündür|değerlidir|en\s+önemli\s+değer|temel\s+değer\w*|asli\s+değer\w*|en\s+yüce\s+değer\w*|merkezinde\s+yer\s+alır|bir\s+değerdir|kabul\s+edilemez|adaletlidir|haksızdır|saygınlık|onur)|vazgeçilmez\s+değer|değer(?:i)?dir\b|daha\s+önemlidir/i;
const NORMATIVE_DEONTIC_RE = /(?:korunmalıdır|saygı\s+gösterilmelidir|savunulmalıdır|yasaklanmalıdır|olmamalıdır|olmalıdır|gereklidir)\b/i;
const VALUE_CONCEPT_RE = /(?:eşitlik|dayanışma|adalet|özgürlük|dürüstlük|insan\s+hakları|merhamet|ahlak|vicdan|onur|erdem|barış|saygı|hakkaniyet)/i;
const METHODOLOGICAL_EPISTEMIC_RE = /(?:bilimsel\s+yöntem|sınanabilir|yanlışlanabilir|aksi\s+halde\s+bilgi|epistemik|hipotez|teori|deneysel\s+yöntem|ölçülebilir)/i;

const OBJECTION_RE = /^(?:buna\s+katılmıyorum|hayır\b|bu\s+doğru\s+değil|itiraz\s+ediyorum|aksine\b|tam\s+tersine\b|ben\s+(?:buna\s+)?katılmıyorum)/i;

export const UNRESOLVED_ATTRIBUTION_QUESTION_TR =
  "Bu senin de benimsediğin bir görüş mü, yoksa yalnızca başkalarının düşüncesini mi aktarıyorsun?";

/**
 * General Turkish attribution detector handling SOV verb-final syntax, passive reporting,
 * quoted statements, and explicit user disagreement/endorsement splits.
 */
export function detectTurkishAttribution(sentence) {
  const sent = normalizeWhitespace(sentence || "");
  if (!sent) {
    return { isAttributed: false, attributionCategory: "user_belief", source: "self", clarificationQuestionTr: null };
  }

  // Evidence citations ("Verilere göre...", "İstatistiklere göre...") are NOT third-party beliefs
  const lowerTr = sent.toLocaleLowerCase("tr-TR");
  if (EVIDENCE_GORE_RE.test(lowerTr)) {
    return { isAttributed: false, attributionCategory: "user_belief", source: "self", clarificationQuestionTr: null };
  }

  // Check for explicit user disagreement, partial agreement, contrastive qualification, or endorsement appended to a third-party view
  const disMatch = sent.match(USER_DISAGREEMENT_SPLIT_RE);
  const partialMatch = !disMatch ? sent.match(USER_PARTIAL_AGREEMENT_SPLIT_RE) : null;
  const endMatch = (!disMatch && !partialMatch) ? sent.match(USER_ENDORSEMENT_SPLIT_RE) : null;
  const contrastiveMatch = (!disMatch && !partialMatch && !endMatch) ? sent.match(USER_CONTRASTIVE_STANCE_SPLIT_RE) : null;
  const activeSplit = disMatch || partialMatch || endMatch || contrastiveMatch;
  const baseClause = activeSplit
    ? normalizeWhitespace(sent.slice(0, activeSplit.index))
    : sent;
  const userStanceClause = activeSplit
    ? normalizeWhitespace(activeSplit[0].replace(/^[,;\s]+(?:ama|fakat|ancak|lakin|ve)\s+/i, ""))
    : null;
  const derivedStanceType = disMatch
    ? "user_disagreement_with_view"
    : (partialMatch
      ? "user_endorsement_of_view"
      : (endMatch
        ? "user_endorsement_of_view"
        : (contrastiveMatch ? "user_disagreement_with_view" : null)));
  const derivedStanceTaxonomy = disMatch
    ? "disagreement"
    : (partialMatch
      ? "partial_agreement"
      : (endMatch
        ? "full_agreement"
        : (contrastiveMatch ? "qualification" : null)));
  const impliesCompleteRejection = Boolean(disMatch);

  // Quoted statement
  if (QUOTED_STATEMENT_RE.test(baseClause) && (SOV_REPORTING_VERB_RE.test(baseClause) || /\b(?:demiş|dedi|diyor|der|söylüyor)\b/i.test(baseClause))) {
    const src = extractAttributionSource(baseClause);
    return {
      isAttributed: true,
      attributionCategory: "quoted_statement",
      source: src,
      baseClause,
      userStanceClause,
      userStanceType: derivedStanceType,
      userStanceTaxonomy: derivedStanceTaxonomy,
      impliesCompleteRejection,
      clarificationQuestionTr: !activeSplit ? UNRESOLVED_ATTRIBUTION_QUESTION_TR : null
    };
  }

  // Prefix attribution ("Uzmanlara göre...", "X'in görüşüne göre...", "Bir görüşe göre...", "Şöyle bir görüş var:")
  if (PREFIX_ATTRIBUTION_RE.test(baseClause)) {
    const src = extractAttributionSource(baseClause);
    const isPassiveOrGeneric = /^(?:bir\s+görüşe|şöyle\s+bir\s+görüş)/i.test(baseClause);
    return {
      isAttributed: true,
      attributionCategory: isPassiveOrGeneric && !activeSplit ? "unresolved_attribution" : "reported_third_party",
      source: src,
      baseClause,
      userStanceClause,
      userStanceType: derivedStanceType,
      userStanceTaxonomy: derivedStanceTaxonomy,
      impliesCompleteRejection,
      clarificationQuestionTr: !activeSplit ? UNRESOLVED_ATTRIBUTION_QUESTION_TR : null
    };
  }

  // Generic "... göre" (excluding evidence citations already filtered above and "bana göre")
  const goreMatch = baseClause.match(GENERIC_GORE_PERSON_RE);
  if (goreMatch && !/^bana$/i.test(normalizeWhitespace(goreMatch[1]))) {
    return {
      isAttributed: true,
      attributionCategory: "reported_third_party",
      source: normalizeWhitespace(goreMatch[1]),
      baseClause,
      userStanceClause,
      userStanceType: derivedStanceType,
      userStanceTaxonomy: derivedStanceTaxonomy,
      impliesCompleteRejection,
      clarificationQuestionTr: !activeSplit ? UNRESOLVED_ATTRIBUTION_QUESTION_TR : null
    };
  }

  // Turkish SOV clause-final reporting verb with third-party subject
  // Guard against first-person subject ("Ben ... düşünüyorum")
  const isFirstPerson = /^(?:ben\b|bence\b|bana\s+göre\b|biz\b)/i.test(baseClause) || /(?:düşünüyorum|savunuyorum|inanıyorum|söylüyorum|diyorum)[.!?]?$/i.test(baseClause);
  if (!isFirstPerson && SOV_REPORTING_VERB_RE.test(baseClause)) {
    const subjMatch = baseClause.match(ATTRIBUTION_SUBJECT_START_RE);
    if (subjMatch || /^[^\s,]{2,24},\s+/.test(baseClause)) {
      const src = extractAttributionSource(baseClause);
      return {
        isAttributed: true,
        attributionCategory: "reported_third_party",
        source: src,
        baseClause,
        userStanceClause,
        userStanceType: derivedStanceType,
        userStanceTaxonomy: derivedStanceTaxonomy,
        impliesCompleteRejection,
        clarificationQuestionTr: !activeSplit ? UNRESOLVED_ATTRIBUTION_QUESTION_TR : null
      };
    }
  }

  // Passive reporting ("... olduğu söyleniyor", "... deniliyor") -> unresolved attribution
  if (!isFirstPerson && PASSIVE_REPORTING_RE.test(baseClause)) {
    return {
      isAttributed: true,
      attributionCategory: "unresolved_attribution",
      source: "unspecified_third_party",
      baseClause,
      userStanceClause,
      userStanceType: derivedStanceType,
      userStanceTaxonomy: derivedStanceTaxonomy,
      impliesCompleteRejection,
      clarificationQuestionTr: !activeSplit ? UNRESOLVED_ATTRIBUTION_QUESTION_TR : null
    };
  }

  return { isAttributed: false, attributionCategory: "user_belief", source: "self", clarificationQuestionTr: null };
}

function extractAttributionSource(text) {
  const clean = normalizeWhitespace(text || "");
  const gore = clean.match(/^([A-ZÇĞİÖŞÜa-zçğıöşü\s'’]{2,34}?)\s+(?:görüşüne\s+göre|yaklaşımına\s+göre|düşüncesine\s+göre|göre)/i);
  if (gore) return normalizeWhitespace(gore[1]);
  const commaSubj = clean.match(/^([A-ZÇĞİÖŞÜa-zçğıöşü\s]{2,28}?),\s+/);
  if (commaSubj) return normalizeWhitespace(commaSubj[1]);
  const subj = clean.match(ATTRIBUTION_SUBJECT_START_RE);
  if (subj) return normalizeWhitespace(subj[0]);
  return "third_party";
}

function classifyEvidenceStatus(text, isInSupportClause = false) {
  if (ANECDOTE_RE.test(text)) return "user_provided_anecdote";
  if (AUTHORITY_CITE_RE.test(text)) return "authority_citation";
  if (isInSupportClause) return "claimed_supporting_evidence";
  return "evidence_claim";
}

function isValueStatementClause(text) {
  if (METHODOLOGICAL_EPISTEMIC_RE.test(text)) return false;
  if (EXPLICIT_VALUE_RE.test(text)) return true;
  if (NORMATIVE_DEONTIC_RE.test(text) && VALUE_CONCEPT_RE.test(text)) return true;
  // Also catch clear normative obligations without methodological/epistemic framing
  if (/(?:korunmalıdır|yasaklanmalıdır|olmamalıdır)\b/i.test(text)) return true;
  return false;
}

function inferPotentialImplicitWarrant(claimText, reasonText) {
  const c = normalizeWhitespace(claimText);
  const r = normalizeWhitespace(reasonText);
  if (!c || !r) return null;
  const lowerC = c.toLocaleLowerCase("tr-TR");
  const lowerR = r.toLocaleLowerCase("tr-TR");
  let summary = `"${r}" gerekçesi, "${c}" sonucunu desteklemek için bir köprü kurar.`;
  let verificationQuestionTr =
    `"${r}" gerekçesinin "${c}" sonucunu desteklediğini mi düşünüyorsun, yoksa sonucu zorunlu kıldığını mı?`;

  if (lowerC.includes("özgür") && lowerR.includes("sorumlu")) {
    summary = "Sorumluluk, özgürlüğü gerektirir.";
    verificationQuestionTr = "Bir insanın kararlarından sorumlu olabilmesi için özgür olması gerektiğini mi düşünüyorsun, yoksa bu iki kavramı birbirini destekleyen unsurlar olarak mı görüyorsun?";
  } else if (lowerC.includes("yalan") && lowerR.includes("güven")) {
    summary = "Güveni zedeleyen davranışlar ahlaken yanlıştır.";
    verificationQuestionTr = "Güveni zedeleyen davranışların her zaman ahlaken yanlış olduğunu mu düşünüyorsun, yoksa bunu güçlü bir gerekçe olarak mı görüyorsun?";
  }

  return {
    assumptionId: `asm_${c.length}_${r.length}`,
    text: summary,
    confirmationStatus: "unconfirmed_assumption_candidate",
    isUserConfirmedBelief: false,
    provenance: "system_suggestion",
    verificationQuestionTr
  };
}

/**
 * Mines argument components, relations, and unconfirmed implicit assumption candidates
 * from raw Turkish natural language.
 */
export function mineArgumentsFromText(rawText, options = {}) {
  const text = normalizeWhitespace(rawText || "");
  if (!text) {
    return { components: [], arguments: [], relations: [], truncated: false };
  }

  const context = normalizeWhitespace(options.context || "genel") || "genel";
  const baseConfirmation = options.userConfirmed ? "user_confirmed" : "unconfirmed_candidate";
  const idPrefix = options.idPrefix || "ac";
  const argPrefix = options.argPrefix || "arg";
  const sourcePropositionId = options.sourcePropositionId || null;
  const sourcePropositionRevision = options.sourcePropositionRevision || null;
  const stage = typeof options.stage === "number" ? options.stage : null;
  const forcedSpeaker = options.speaker || null;
  const forcedAttribution = options.attribution || null;
  const forcedEpistemicStatus = options.epistemicStatus || null;
  const forcedSpeechAct = options.speechAct || null;

  const components = [];
  const args = [];
  const relations = [];
  let idx = 0;

  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map(s => normalizeWhitespace(s))
    .filter(Boolean)
    .slice(0, 12);

  for (const sent of sentences) {
    if (components.length >= ARGUMENTATION_LIMITS.MAX_ARGUMENT_NODES) break;

    const attrInfo = detectTurkishAttribution(sent);
    const propForcedExternal =
      (forcedSpeaker && forcedSpeaker !== "user") ||
      (forcedAttribution && forcedAttribution !== "self") ||
      forcedEpistemicStatus === "reported";

    const isAttributed = propForcedExternal || attrInfo.isAttributed;
    const speaker = isAttributed ? (forcedSpeaker && forcedSpeaker !== "user" ? forcedSpeaker : "third_party") : "user";
    const attribution = isAttributed
      ? (forcedAttribution && forcedAttribution !== "self" ? forcedAttribution : attrInfo.source)
      : "self";
    const attributionCategory = propForcedExternal
      ? "reported_third_party"
      : attrInfo.attributionCategory;

    // Special case: third-party view + explicit user disagreement or endorsement -> 2 separate semantic records
    if (attrInfo.isAttributed && attrInfo.userStanceClause && attrInfo.userStanceType) {
      idx += 1;
      const extNode = createArgumentNode({
        componentId: `${idPrefix}_${idx}`,
        componentType: "attributed_belief",
        text: attrInfo.baseClause,
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker: "third_party",
        attribution: attrInfo.source,
        attributionCategory: "reported_third_party",
        epistemicStatus: "reported",
        speechAct: forcedSpeechAct || "report",
        context,
        modality: "descriptive",
        sourceSpan: { quote: attrInfo.baseClause, start: text.indexOf(attrInfo.baseClause) },
        confirmationStatus: "attributed_external",
        index: idx
      });
      components.push(extNode);

      const isDisagreement = attrInfo.userStanceType === "user_disagreement_with_view";
      const isQualification = attrInfo.userStanceTaxonomy === "qualification";
      idx += 1;
      const userNode = createArgumentNode({
        componentId: `${idPrefix}_${idx}`,
        componentType: (isDisagreement && !isQualification) ? "objection" : "claim",
        text: attrInfo.userStanceClause,
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker: "user",
        attribution: "self",
        attributionCategory: attrInfo.userStanceType,
        epistemicStatus: "asserted",
        speechAct: isDisagreement ? "objection" : "assertion",
        context,
        modality: "descriptive",
        sourceSpan: { quote: attrInfo.userStanceClause, start: text.indexOf(attrInfo.userStanceClause) },
        confirmationStatus: baseConfirmation,
        index: idx
      });
      components.push(userNode);

      userNode.attributionTaxonomy = attrInfo.userStanceTaxonomy || (isDisagreement ? "disagreement" : "full_agreement");
      userNode.impliesCompleteRejection = Boolean(attrInfo.impliesCompleteRejection);
      extNode.attributionTaxonomy = "external_viewpoint";
      relations.push(createArgumentRelation({
        fromId: userNode.componentId,
        toId: extNode.componentId,
        relationType: isQualification ? "qualifies" : (isDisagreement ? "attacks" : "supports"),
        context,
        confirmationStatus: baseConfirmation,
        rationaleTr: isQualification
          ? `Kullanıcı "${attrInfo.source}" kaynağına atfedilen görüşü aktardıktan sonra kendi nitelendiren görüşünü ayrıca ifade etmiştir; bu ifade dış görüşün toptan reddi olarak yorumlanmaz.`
          : (isDisagreement
            ? `Kullanıcı "${attrInfo.source}" kaynağına atfedilen görüşe açıkça katılmadığını belirtmiştir.`
            : `Kullanıcı "${attrInfo.source}" kaynağına atfedilen görüşü ayrıca benimsediğini belirtmiştir.`)
      }));

      args.push(createArgumentRecord({
        argumentId: `${argPrefix}_${args.length + 1}`,
        claimId: userNode.componentId,
        premiseIds: isDisagreement ? [] : [extNode.componentId],
        conclusionId: userNode.componentId,
        argumentType: isDisagreement ? "objection" : "endorsed_claim",
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker: "user",
        attribution: "self",
        context,
        sourceSpan: { quote: sent, start: text.indexOf(sent) },
        confirmationStatus: baseConfirmation
      }));
      continue;
    }

    const isHypothetical = HYPOTHETICAL_RE.test(sent);
    const isDefinition = DEFINITION_RE.test(sent);
    const isValue = isValueStatementClause(sent);
    const isEvidence = EVIDENCE_RE.test(sent.toLocaleLowerCase("tr-TR")) || ANECDOTE_RE.test(sent.toLocaleLowerCase("tr-TR"));
    const isObjection = OBJECTION_RE.test(sent);

    let mainClause = sent;
    let exceptionClause = "";
    const excMatch = sent.match(EXCEPTION_RE);
    if (excMatch && excMatch.index > 5) {
      mainClause = normalizeWhitespace(sent.slice(0, excMatch.index));
      exceptionClause = normalizeWhitespace(sent.slice(excMatch.index + excMatch[0].length));
    }

    // 1. Claim BECAUSE Reason
    const becauseMatch = mainClause.match(BECAUSE_RE);
    if (becauseMatch && becauseMatch.index > 3) {
      const claimPart = normalizeWhitespace(mainClause.slice(0, becauseMatch.index));
      const reasonPart = normalizeWhitespace(mainClause.slice(becauseMatch.index + becauseMatch[0].length));
      const claimIsValue = isValueStatementClause(claimPart);
      const reasonIsEvidence = EVIDENCE_RE.test(reasonPart) || ANECDOTE_RE.test(reasonPart);

      idx += 1;
      const claimType = isAttributed ? "attributed_belief" : (claimIsValue ? "value_statement" : "claim");
      const claimSecondary = claimType === "value_statement" ? ["claim"] : [];
      const claimNode = createArgumentNode({
        componentId: `${idPrefix}_${idx}`,
        componentType: claimType,
        secondaryRoles: claimSecondary,
        text: claimPart,
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker,
        attribution,
        attributionCategory,
        attributionClarificationQuestionTr: attrInfo.clarificationQuestionTr,
        epistemicStatus: forcedEpistemicStatus || (isAttributed ? "reported" : "asserted"),
        speechAct: forcedSpeechAct || (claimIsValue ? "evaluation" : "assertion"),
        context,
        modality: claimIsValue ? "normative" : (options.modality || "descriptive"),
        sourceSpan: { quote: claimPart, start: text.indexOf(claimPart) },
        confirmationStatus: isAttributed ? "attributed_external" : (isHypothetical ? "hypothetical" : baseConfirmation),
        index: idx
      });
      components.push(claimNode);

      idx += 1;
      const reasonNode = createArgumentNode({
        componentId: `${idPrefix}_${idx}`,
        componentType: reasonIsEvidence ? "evidence" : "reason",
        secondaryRoles: reasonIsEvidence ? ["reason"] : [],
        evidenceStatus: reasonIsEvidence ? classifyEvidenceStatus(reasonPart, true) : null,
        text: reasonPart,
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker,
        attribution,
        attributionCategory,
        epistemicStatus: forcedEpistemicStatus || (isAttributed ? "reported" : "asserted"),
        speechAct: forcedSpeechAct || "assertion",
        context,
        modality: "descriptive",
        sourceSpan: { quote: reasonPart, start: text.indexOf(reasonPart) },
        confirmationStatus: isAttributed ? "attributed_external" : (isHypothetical ? "hypothetical" : baseConfirmation),
        index: idx
      });
      components.push(reasonNode);

      relations.push(createArgumentRelation({
        fromId: reasonNode.componentId,
        toId: claimNode.componentId,
        relationType: "supports",
        context,
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
        rationaleTr: `"${reasonPart}" ifadesi "${claimPart}" iddiası için gerekçe olarak sunulmuştur.`
      }));

      const assumptionCandidates = [];
      const warrant = inferPotentialImplicitWarrant(claimPart, reasonPart);
      if (warrant && !isAttributed) {
        assumptionCandidates.push(warrant);
        idx += 1;
        const asmNode = createArgumentNode({
          componentId: `${idPrefix}_${idx}`,
          componentType: "assumption",
          text: warrant.text,
          sourcePropositionId,
          sourcePropositionRevision,
          stage,
          speaker: "system",
          attribution: "implicit_candidate",
          context,
          isImplicit: true,
          confirmationStatus: "unconfirmed_assumption_candidate",
          provenance: "system_suggestion",
          index: idx
        });
        components.push(asmNode);
        relations.push(createArgumentRelation({
          fromId: claimNode.componentId,
          toId: asmNode.componentId,
          relationType: "assumes",
          context,
          confirmationStatus: "unconfirmed_assumption_candidate",
          rationaleTr: "Gerekçe ile iddia arasındaki olası örtük bağlantı henüz kullanıcı tarafından onaylanmadı."
        }));
      }

      if (exceptionClause) {
        idx += 1;
        const excNode = createArgumentNode({
          componentId: `${idPrefix}_${idx}`,
          componentType: "exception",
          text: exceptionClause,
          sourcePropositionId,
          sourcePropositionRevision,
          stage,
          speaker,
          attribution,
          attributionCategory,
          context,
          sourceSpan: { quote: exceptionClause, start: text.indexOf(exceptionClause) },
          confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
          index: idx
        });
        components.push(excNode);
        relations.push(createArgumentRelation({
          fromId: excNode.componentId,
          toId: claimNode.componentId,
          relationType: "exception_to",
          context,
          confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
          rationaleTr: `"${exceptionClause}" ifadesi ana iddiaya istisna/sınır getirir; klasik mantıksal çelişki değildir.`
        }));
      }

      args.push(createArgumentRecord({
        argumentId: `${argPrefix}_${args.length + 1}`,
        claimId: claimNode.componentId,
        premiseIds: [reasonNode.componentId],
        conclusionId: claimNode.componentId,
        assumptionCandidates,
        evidenceRefs: reasonIsEvidence ? [reasonNode.componentId] : [],
        argumentType: claimIsValue ? "normative_reasoning" : "reason_supported_claim",
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker,
        attribution,
        context,
        modality: claimIsValue ? "normative" : (options.modality || "descriptive"),
        sourceSpan: { quote: sent, start: text.indexOf(sent) },
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation
      }));
      continue;
    }

    // 2. Premise THEREFORE Conclusion
    const thereforeMatch = mainClause.match(THEREFORE_RE);
    if (thereforeMatch && thereforeMatch.index > 3) {
      const premPart = normalizeWhitespace(mainClause.slice(0, thereforeMatch.index));
      const concPart = normalizeWhitespace(mainClause.slice(thereforeMatch.index + thereforeMatch[0].length));

      idx += 1;
      const premNode = createArgumentNode({
        componentId: `${idPrefix}_${idx}`,
        componentType: "premise",
        text: premPart,
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker,
        attribution,
        attributionCategory,
        epistemicStatus: forcedEpistemicStatus || (isAttributed ? "reported" : "asserted"),
        speechAct: forcedSpeechAct || "assertion",
        context,
        sourceSpan: { quote: premPart, start: text.indexOf(premPart) },
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
        index: idx
      });
      components.push(premNode);

      idx += 1;
      const concNode = createArgumentNode({
        componentId: `${idPrefix}_${idx}`,
        componentType: "conclusion",
        text: concPart,
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker,
        attribution,
        attributionCategory,
        epistemicStatus: forcedEpistemicStatus || (isAttributed ? "reported" : "asserted"),
        speechAct: forcedSpeechAct || "assertion",
        context,
        sourceSpan: { quote: concPart, start: text.indexOf(concPart) },
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
        index: idx
      });
      components.push(concNode);

      relations.push(createArgumentRelation({
        fromId: premNode.componentId,
        toId: concNode.componentId,
        relationType: "supports",
        context,
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
        rationaleTr: `"${premPart}" öncülü "${concPart}" sonucunu desteklemek için sunulmuştur.`
      }));

      const assumptionCandidates = [];
      const warrant = inferPotentialImplicitWarrant(concPart, premPart);
      if (warrant && !isAttributed) assumptionCandidates.push(warrant);

      args.push(createArgumentRecord({
        argumentId: `${argPrefix}_${args.length + 1}`,
        claimId: concNode.componentId,
        premiseIds: [premNode.componentId],
        conclusionId: concNode.componentId,
        assumptionCandidates,
        argumentType: "premise_to_conclusion",
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker,
        attribution,
        context,
        sourceSpan: { quote: sent, start: text.indexOf(sent) },
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation
      }));
      continue;
    }

    // 3. Single component classification with primary + secondary roles
    let cType = "claim";
    const secondaryRoles = [];
    if (isAttributed) cType = "attributed_belief";
    else if (isHypothetical) cType = "hypothetical_example";
    else if (isObjection) cType = "objection";
    else if (isDefinition) cType = "definition";
    else if (isEvidence) cType = "evidence";
    else if (isValue) {
      cType = "value_statement";
      secondaryRoles.push("claim");
    }

    idx += 1;
    const node = createArgumentNode({
      componentId: `${idPrefix}_${idx}`,
      componentType: cType,
      secondaryRoles,
      evidenceStatus: cType === "evidence" ? classifyEvidenceStatus(mainClause, false) : null,
      text: mainClause,
      sourcePropositionId,
      sourcePropositionRevision,
      stage,
      speaker,
      attribution,
      attributionCategory,
      attributionClarificationQuestionTr: attrInfo.clarificationQuestionTr,
      epistemicStatus: forcedEpistemicStatus || (isAttributed ? "reported" : "asserted"),
      speechAct: forcedSpeechAct || (cType === "value_statement" ? "evaluation" : "assertion"),
      context,
      modality: isValue ? "normative" : (options.modality || "descriptive"),
      sourceSpan: { quote: mainClause, start: text.indexOf(mainClause) },
      confirmationStatus: isAttributed ? "attributed_external" : (isHypothetical ? "hypothetical" : baseConfirmation),
      index: idx
    });
    components.push(node);

    if (exceptionClause) {
      idx += 1;
      const excNode = createArgumentNode({
        componentId: `${idPrefix}_${idx}`,
        componentType: "exception",
        text: exceptionClause,
        sourcePropositionId,
        sourcePropositionRevision,
        stage,
        speaker,
        attribution,
        attributionCategory,
        context,
        sourceSpan: { quote: exceptionClause, start: text.indexOf(exceptionClause) },
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
        index: idx
      });
      components.push(excNode);
      relations.push(createArgumentRelation({
        fromId: excNode.componentId,
        toId: node.componentId,
        relationType: "exception_to",
        context,
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
        rationaleTr: `"${exceptionClause}" ifadesi "${mainClause}" iddiasına sınır/istisna getirir.`
      }));
    }

    args.push(createArgumentRecord({
      argumentId: `${argPrefix}_${args.length + 1}`,
      claimId: node.componentId,
      premiseIds: [],
      conclusionId: node.componentId,
      evidenceRefs: cType === "evidence" ? [node.componentId] : [],
      argumentType: cType,
      sourcePropositionId,
      sourcePropositionRevision,
      stage,
      speaker,
      attribution,
      context,
      modality: isValue ? "normative" : (options.modality || "descriptive"),
      sourceSpan: { quote: sent, start: text.indexOf(sent) },
      confirmationStatus: isAttributed ? "attributed_external" : (isHypothetical ? "hypothetical" : baseConfirmation)
    }));
  }

  return {
    components,
    arguments: args,
    relations,
    truncated: components.length >= ARGUMENTATION_LIMITS.MAX_ARGUMENT_NODES
  };
}

/**
 * Mines arguments directly from confirmed structured SADE proposition records,
 * preserving speaker, attribution, epistemicStatus, speechAct, modality, sourceSpan,
 * context, propositionId, revision, stage, and confirmationStatus without concatenating
 * distinct propositions into a flat text string.
 */
export function mineArgumentsFromPropositions(propositions = [], options = {}) {
  const list = Array.isArray(propositions) ? propositions : [];
  const components = [];
  const args = [];
  const relations = [];
  let truncated = false;

  for (const prop of list) {
    if (!prop || typeof prop !== "object") continue;
    if (components.length >= ARGUMENTATION_LIMITS.MAX_ARGUMENT_NODES) {
      truncated = true;
      break;
    }
    const text = normalizeWhitespace(prop.quote || prop.statement || "");
    if (!text) continue;

    const propId = prop.id || `p_${args.length + 1}`;
    const propRev = Number.isInteger(prop.revision) && prop.revision >= 1 ? prop.revision : 1;
    const propSpeaker = prop.speaker || "user";
    const propAttribution = prop.attribution || (propSpeaker === "user" ? "self" : "third_party");
    const propEpistemic = prop.epistemicStatus || "asserted";
    const propContext = normalizeWhitespace(prop.situationalContext || prop.scope || options.context || "genel") || "genel";
    const isExternal = propSpeaker !== "user" || propAttribution !== "self" || propEpistemic === "reported";
    const isUserConfirmed = prop.status === "user_confirmed" && !isExternal;

    const sub = mineArgumentsFromText(text, {
      context: propContext,
      speaker: propSpeaker,
      attribution: propAttribution,
      epistemicStatus: propEpistemic,
      speechAct: prop.speechAct || "assertion",
      modality: prop.modality || "descriptive",
      userConfirmed: isUserConfirmed,
      sourcePropositionId: propId,
      sourcePropositionRevision: propRev,
      stage: typeof prop.stage === "number" ? prop.stage : null,
      idPrefix: `ac_${propId}`,
      argPrefix: `arg_${propId}`
    });

    for (const c of sub.components) {
      if (components.length >= ARGUMENTATION_LIMITS.MAX_ARGUMENT_NODES) {
        truncated = true;
        break;
      }
      if (prop.sourceSpan && !c.sourceSpan) {
        c.sourceSpan = structuredClone(prop.sourceSpan);
      }
      components.push(c);
    }
    for (const a of sub.arguments) args.push(a);
    for (const r of sub.relations) {
      if (relations.length < ARGUMENTATION_LIMITS.MAX_ARGUMENT_RELATIONS) relations.push(r);
    }
    if (sub.truncated) truncated = true;
  }

  return {
    components,
    arguments: args,
    relations,
    truncated,
    analysisMode: "confirmed_semantic_records"
  };
}


export const ATTRIBUTION_TAXONOMY = Object.freeze([
  "external_viewpoint",
  "unknown_external_viewpoint",
  "personal_belief",
  "partial_agreement",
  "full_agreement",
  "disagreement",
  "qualification",
  "hypothetical_statement",
  "question",
  "unresolved_interpretation"
]);

/**
 * Classifies a Turkish sentence into the 10-category Sprint 05.5 attribution taxonomy (§3.1)
 * so portrait generation never promotes third-party or hypothetical statements to confirmed user beliefs.
 */
export function classifyAttributionTaxonomy(sentence) {
  const sent = normalizeWhitespace(sentence || "");
  if (!sent) return { taxonomy: "unresolved_interpretation", safeForPortraitAsUserBelief: false, attrInfo: null };
  if (/\?\s*$/.test(sent)) return { taxonomy: "question", safeForPortraitAsUserBelief: false, attrInfo: null };
  if (HYPOTHETICAL_RE.test(sent)) return { taxonomy: "hypothetical_statement", safeForPortraitAsUserBelief: false, attrInfo: null };
  const attrInfo = detectTurkishAttribution(sent);
  if (attrInfo.isAttributed) {
    if (attrInfo.userStanceTaxonomy) {
      return {
        taxonomy: attrInfo.userStanceTaxonomy,
        safeForPortraitAsUserBelief: true,
        externalClause: attrInfo.baseClause,
        userClause: attrInfo.userStanceClause,
        impliesCompleteRejection: Boolean(attrInfo.impliesCompleteRejection),
        attrInfo
      };
    }
    if (attrInfo.attributionCategory === "unresolved_attribution") {
      return { taxonomy: "unknown_external_viewpoint", safeForPortraitAsUserBelief: false, attrInfo };
    }
    return { taxonomy: "external_viewpoint", safeForPortraitAsUserBelief: false, attrInfo };
  }
  return { taxonomy: "personal_belief", safeForPortraitAsUserBelief: true, attrInfo };
}
