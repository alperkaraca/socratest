/**
 * Socratest Sprint 04 — Turkish Argument Mining & Component Recognition
 *
 * Identifies: Claim, Premise, Conclusion, Reason, Assumption (as unconfirmed_assumption_candidate),
 * Evidence, Definition, Objection, Counterargument, Exception, Value statement,
 * Hypothetical example, and Attributed belief.
 *
 * Strictly NEVER attributes an unstated implicit premise or a third-party opinion to the user.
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
const ATTRIBUTION_RE = /^(?:(?:bazıları|kimi\s+insanlar|toplum|filozoflar|aristoteles|kant|platon|nietzsche|mill|locke|descartes|uzmanlar|arkadaşım|annem|babam|o)\s+(?:şöyle\s+)?(?:der|diyor|savunur|savunuyor|düşünür|düşünüyor|iddia\s+eder|iddia\s+ediyor|göre)|.*?\s+göre[,:]?\s+)/i;
const HYPOTHETICAL_RE = /(?:diyelim\s+ki|varsayalım\s+ki|farz\s+edelim|hayali\s+bir|varsayımsal\s+olarak|eğer\s+bir\s+gün)/i;
const DEFINITION_RE = /(?:demektir|anlamına\s+gelir|olarak\s+tanımlanır|tanımı\s+şudur|denir\b)/i;
const VALUE_RE = /(?:ahlaken|erdemli|yanlıştır|doğrudur|kötüdür|iyidir|değerlidir|kabul\s+edilemez|olmalıdır|olmamalıdır|gereklidir|adaletlidir|haksızdır)/i;
const EVIDENCE_RE = /(?:araştırma|veri|istatistik|deney|gözlem|tarihsel\s+kayıt|rapor|bulgu|örneğin|mesela)/i;
const OBJECTION_RE = /^(?:buna\s+katılmıyorum|hayır\b|bu\s+doğru\s+değil|itiraz\s+ediyorum|aksine\b|tam\s+tersine\b)/i;

function extractAttributionSource(text) {
  const m = text.match(/^([A-ZÇĞİÖŞÜa-zçğıöşü\s]{2,32}?)\s+(?:göre|der\s+ki|diyor\s+ki|savunur|savunuyor|düşünür|düşünüyor|iddia\s+ediyor)/i);
  return m ? normalizeWhitespace(m[1]) : "third_party";
}

function inferPotentialImplicitWarrant(claimText, reasonText) {
  const c = normalizeWhitespace(claimText);
  const r = normalizeWhitespace(reasonText);
  if (!c || !r) return null;
  // Build a conservative, non-presumptive candidate warrant describing the bridge
  const lowerC = c.toLocaleLowerCase("tr-TR");
  const lowerR = r.toLocaleLowerCase("tr-TR");
  let summary = `"${r}" gerekçesi, "${c}" sonucunu desteklemek için yeterli bir köprü kurar.`;
  let verificationQuestionTr = `"${r}" durumunun doğrudan "${c}" sonucunu gerektirdiğini mi düşünüyorsun?`;

  if (lowerC.includes("özgür") && lowerR.includes("sorumlu")) {
    summary = "Sorumluluk, özgürlüğü gerektirir.";
    verificationQuestionTr = "Bir insanın kararlarından sorumlu olabilmesi için özgür olması gerektiğini mi düşünüyorsun?";
  } else if (lowerC.includes("yalan") && lowerR.includes("güven")) {
    summary = "Güveni zedeleyen davranışlar ahlaken yanlıştır.";
    verificationQuestionTr = "Güveni zedeleyen her davranışın ahlaken yanlış olduğunu mu düşünüyorsun?";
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
 * from raw Turkish natural language or confirmed SADE propositions.
 */
export function mineArgumentsFromText(rawText, options = {}) {
  const text = normalizeWhitespace(rawText || "");
  if (!text) {
    return { components: [], arguments: [], relations: [], truncated: false };
  }

  const context = normalizeWhitespace(options.context || "genel") || "genel";
  const baseConfirmation = options.userConfirmed ? "user_confirmed" : "unconfirmed_candidate";
  const components = [];
  const args = [];
  const relations = [];
  let idx = 0;

  // Split into sentence-like segments conservatively
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map(s => normalizeWhitespace(s))
    .filter(Boolean)
    .slice(0, 12);

  for (const sent of sentences) {
    if (components.length >= ARGUMENTATION_LIMITS.MAX_ARGUMENT_NODES) break;
    const isAttributed = ATTRIBUTION_RE.test(sent);
    const speaker = isAttributed ? "third_party" : (options.speaker || "user");
    const attribution = isAttributed ? extractAttributionSource(sent) : (options.attribution || "self");
    const isHypothetical = HYPOTHETICAL_RE.test(sent);
    const isDefinition = DEFINITION_RE.test(sent);
    const isValue = VALUE_RE.test(sent);
    const isEvidence = EVIDENCE_RE.test(sent);
    const isObjection = OBJECTION_RE.test(sent);

    // Check for explicit exception / rebuttal clause first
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

      idx += 1;
      const claimNode = createArgumentNode({
        componentId: `ac_${idx}`,
        componentType: isAttributed ? "attributed_belief" : (isValue ? "value_statement" : "claim"),
        text: claimPart,
        speaker,
        attribution,
        context,
        modality: isValue ? "normative" : "descriptive",
        sourceSpan: { quote: claimPart, start: text.indexOf(claimPart) },
        confirmationStatus: isAttributed ? "attributed_external" : (isHypothetical ? "hypothetical" : baseConfirmation),
        index: idx
      });
      components.push(claimNode);

      idx += 1;
      const reasonNode = createArgumentNode({
        componentId: `ac_${idx}`,
        componentType: isEvidence ? "evidence" : "reason",
        text: reasonPart,
        speaker,
        attribution,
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
          componentId: `ac_${idx}`,
          componentType: "assumption",
          text: warrant.text,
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
          componentId: `ac_${idx}`,
          componentType: "exception",
          text: exceptionClause,
          speaker,
          attribution,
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
        argumentId: `arg_${args.length + 1}`,
        claimId: claimNode.componentId,
        premiseIds: [reasonNode.componentId],
        conclusionId: claimNode.componentId,
        assumptionCandidates,
        evidenceRefs: isEvidence ? [reasonNode.componentId] : [],
        argumentType: isValue ? "normative_reasoning" : "reason_supported_claim",
        speaker,
        attribution,
        context,
        modality: isValue ? "normative" : "descriptive",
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
        componentId: `ac_${idx}`,
        componentType: "premise",
        text: premPart,
        speaker,
        attribution,
        context,
        sourceSpan: { quote: premPart, start: text.indexOf(premPart) },
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation,
        index: idx
      });
      components.push(premNode);

      idx += 1;
      const concNode = createArgumentNode({
        componentId: `ac_${idx}`,
        componentType: "conclusion",
        text: concPart,
        speaker,
        attribution,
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
        argumentId: `arg_${args.length + 1}`,
        claimId: concNode.componentId,
        premiseIds: [premNode.componentId],
        conclusionId: concNode.componentId,
        assumptionCandidates,
        argumentType: "premise_to_conclusion",
        speaker,
        attribution,
        context,
        sourceSpan: { quote: sent, start: text.indexOf(sent) },
        confirmationStatus: isAttributed ? "attributed_external" : baseConfirmation
      }));
      continue;
    }

    // 3. Single component classification (attributed, hypothetical, definition, objection, evidence, value, claim)
    let cType = "claim";
    if (isAttributed) cType = "attributed_belief";
    else if (isHypothetical) cType = "hypothetical_example";
    else if (isObjection) cType = "objection";
    else if (isDefinition) cType = "definition";
    else if (isEvidence) cType = "evidence";
    else if (isValue) cType = "value_statement";

    idx += 1;
    const node = createArgumentNode({
      componentId: `ac_${idx}`,
      componentType: cType,
      text: mainClause,
      speaker,
      attribution,
      context,
      modality: isValue ? "normative" : "descriptive",
      sourceSpan: { quote: mainClause, start: text.indexOf(mainClause) },
      confirmationStatus: isAttributed ? "attributed_external" : (isHypothetical ? "hypothetical" : baseConfirmation),
      index: idx
    });
    components.push(node);

    if (exceptionClause) {
      idx += 1;
      const excNode = createArgumentNode({
        componentId: `ac_${idx}`,
        componentType: "exception",
        text: exceptionClause,
        speaker,
        attribution,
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
      argumentId: `arg_${args.length + 1}`,
      claimId: node.componentId,
      premiseIds: [],
      conclusionId: node.componentId,
      argumentType: cType,
      speaker,
      attribution,
      context,
      modality: isValue ? "normative" : "descriptive",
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
