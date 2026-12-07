/**
 * Socratest Sprint 07 (v7.0.0) — Advanced Philosophical Affinity Engine V2 (§29–§31)
 *
 * Proposition & stance-level comparison grounded in verified primary works and structured corpus claims:
 *  - Explicitly separates: `aligned`, `contrasting`, `partial_tension`, `topic_mention_only`, `unknown`.
 *  - ZERO calibrated-looking percentages (never outputs "87% Kantçı" etc.).
 *  - Anchors every philosopher comparison to verified works, chapters, canonical URLs, and specific claims.
 *  - Preserves user authorship & intellectual autonomy (never labels the user permanently).
 */

import { PHILOSOPHERS_CATALOG, getSourcesByPhilosopher } from "./source-registry.js";
import { PHILOSOPHICAL_KNOWLEDGE_UNITS } from "./philosophical-corpus.js";
import { PhilosophicalOntology } from "../ontology/philosophical-ontology.js";

export const AFFINITY_ENGINE_V2_VERSION = "7.0.0";

/**
 * Proposition-level stance detectors aligned 1-to-1 with `philosophical-corpus.js` stanceAxis & stanceDirection.
 */
const STANCE_AXIS_DETECTORS = Object.freeze([
  {
    axis: "deontology_vs_consequentialism",
    rules: [
      {
        direction: "deontology",
        re: /(?:ahlaki\s+ödev|ödev\s+sonuç\w*\s+üstün|niyet\s+(?:belirler|önemlidir|esastır)|evrensel\s+ilke|koşulsuz\s+(?:ahlak|buyruk)|insan\s+onuru\s+(?:asla\s+)?araçsallaştır\w*|sonuç\w*\s+ne\s+olursa\s+olsun\s+doğru)/i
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
      { direction: "pro", re: /(?:insan\s+onuru|araçsallaştır\w*\s+(?:yanlış|olmaz|kabul\s+edilemez)|insan\s+kendi\s+başına\s+amaç)/i },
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
      { direction: "pro", re: /(?:başkasına\s+zarar\s+vermediği\s+sürece|zarar\s+ilkesi|bireysel\s+özgürlük\s+korunmalı|devlet\s+müdahale\s+etmemeli)/i },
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
      { direction: "pro", re: /(?:nedensellik\s+ile\s+sorumluluk\s+uzlaşabilir|belirlenimcilik\s+ve\s+özgürlük\s+birlikte\s+mümkün|bağdaşırcılık)/i }
    ]
  },
  {
    axis: "rational_epistemology",
    rules: [
      { direction: "pro", re: /(?:bilgi\s+(?:saf\s+)?akıldan\s+gelir|akıl\s+duyulardan\s+üstündür|doğuştan\s+gelen\s+ilkeler|kesin\s+bilgi\s+akılla)/i },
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
      { direction: "pro", re: /(?:kötü\s+niyet|bahanelerin\s+arkasına\s+saklanmak|özgünlük|otantik\s+yaşam|seçim\s+yapmamak\s+da\s+bir\s+seçim)/i }
    ]
  },
  {
    axis: "perspectivism",
    rules: [
      { direction: "pro", re: /(?:mutlak\s+hakikat\s+yoktur\s+yalnızca\s+yorumlar|perspektivizm|her\s+ahlak\s+tarihsel\s+ve\s+perspektiftir)/i }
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
 * Extract user directional stances from confirmed user statements.
 */
export function extractUserStances(userStatements = []) {
  const stances = new Map(); // axis -> { direction, statementText, statementId }
  for (const stmt of userStatements) {
    const text = typeof stmt === "string"
      ? stmt
      : (stmt.effectiveText || stmt.originalText || stmt.text || "");
    if (!text.trim()) continue;
    const stmtId = typeof stmt === "object" ? (stmt.statementId || null) : null;

    for (const det of STANCE_AXIS_DETECTORS) {
      const lowerTr = text.toLocaleLowerCase("tr-TR");
      const matched = det.rules.filter(r => r.re.test(lowerTr));
      if (matched.length === 1) {
        stances.set(det.axis, { direction: matched[0].direction, statementText: text, statementId: stmtId });
      }
    }
  }
  return stances;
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
 * §29–§31 Run Advanced Philosophical Affinity Engine V2.
 */
export function analyzePhilosophicalAffinitiesV2(userStatements = [], options = {}) {
  const ontology = options.ontology || new PhilosophicalOntology();
  const maxCards = Math.min(5, Math.max(1, options.maxCards || 3));

  const validStatements = (userStatements || []).filter(s => {
    const txt = typeof s === "string" ? s : (s.effectiveText || s.originalText || s.text || "");
    return txt.trim().length > 0;
  });

  if (validStatements.length === 0) {
    return {
      version: AFFINITY_ENGINE_V2_VERSION,
      epistemicDisclosureTr: "Yeterli doğrulanmış kullanıcı ifadesi bulunmadığı için filozof karşılaştırması oluşturulmadı.",
      detectedConcepts: [],
      detectedStances: [],
      comparisons: []
    };
  }

  const combinedText = validStatements
    .map(s => (typeof s === "string" ? s : (s.effectiveText || s.originalText || s.text || "")))
    .join(" ");

  const detectedConcepts = ontology.detectConceptsInText(combinedText);
  const userConceptSet = new Set(detectedConcepts.map(c => c.conceptId));
  const userStances = extractUserStances(validStatements);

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

    const sharedConceptLabelsTr = sharedConcepts
      .map(cid => ontology.getConcept(cid)?.labelTr || cid);

    const primaryWorks = philSources
      .filter(s => s.sourceType === "primary_philosophical_work")
      .slice(0, 2)
      .map(s => ({
        sourceId: s.sourceId,
        titleTr: s.titleTr,
        titleOriginal: s.title,
        publicationDate: s.publicationDate,
        canonicalUrl: s.canonicalUrl
      }));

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
      anchorUnitId: anchorUnit?.unitId || null,
      anchorStatementTr: anchorUnit?.statement || null,
      primaryWorks,
      comparisonSummaryTr,
      cautionTr: "Bu karşılaştırma kalıcı bir kimlik etiketi değil; mevcut diyalogdaki ifadelerin ile doğrulanmış felsefi metinler arasındaki geçici bir karşılaştırmadır."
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
    epistemicDisclosureTr: "Felsefi yakınlık değerlendirmesi yüzde skoru veya kişilik etiketi üretmez; ifadelerinizi doğrulanmış birincil felsefi eserlerdeki konumlarla nitel olarak karşılaştırır.",
    detectedConcepts: detectedConcepts.map(c => ({ conceptId: c.conceptId, labelTr: c.labelTr })),
    detectedStances: Array.from(userStances.entries()).map(([axis, info]) => ({
      axis,
      direction: info.direction,
      statementId: info.statementId
    })),
    comparisons
  };
}
