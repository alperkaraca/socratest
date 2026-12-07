/**
 * Socratest Sprint 04.1 — Controlled Fallacy Detection & Logical Risk Analysis
 *
 * Strictly separates:
 * - Verified formal errors (structural/AST/inference violations) -> status: "verified_formal_error"
 * - Context-dependent informal patterns -> NEVER auto-classified as proven logical errors;
 *   returns "potential_argumentative_risk" or "clarification_required" with non-accusatory
 *   Socratic questions, conditions, and alternative interpretations.
 *
 * Explicitly guards against overdiagnosis on valid:
 * - Domain expert citations
 * - Statistical generalizations
 * - Causal explanations with mechanisms
 * - Reasonable analogies
 * - Multi-step risk evaluations with explicit intermediate steps or conditions
 */
import { normalizeWhitespace } from "../core/model.js";

export const FORMAL_FALLACY_PATTERNS = Object.freeze([
  "affirming_the_consequent",
  "denying_the_antecedent",
  "invalid_universal_generalization",
  "invalid_existential_inference",
  "circular_inference"
]);

export const INFORMAL_FALLACY_PATTERNS = Object.freeze([
  "ad_hominem",
  "straw_man",
  "false_dilemma",
  "hasty_generalization",
  "slippery_slope",
  "equivocation",
  "appeal_to_authority",
  "appeal_to_popularity",
  "post_hoc",
  "unsupported_causal",
  "begging_the_question"
]);

export function detectFormalFallacy(formalAttempt = null) {
  if (!formalAttempt || typeof formalAttempt !== "object") return null;
  const kind = formalAttempt.pattern || "";
  if (!FORMAL_FALLACY_PATTERNS.includes(kind)) return null;

  const map = {
    affirming_the_consequent: {
      labelTr: "Sonucu Onaylama (Affirming the Consequent)",
      rationaleTr: "P → Q ve Q öncüllerinden P sonucunu zorunlu olarak çıkarmak klasik mantıkta geçersizdir.",
      socraticQuestionTr: "Bu sonuca yol açabilecek başka bir neden veya öncül de mümkün olabilir mi?"
    },
    denying_the_antecedent: {
      labelTr: "Öncülü Yadsıma (Denying the Antecedent)",
      rationaleTr: "P → Q ve ¬P öncüllerinden ¬Q sonucunu zorunlu olarak çıkarmak klasik mantıkta geçersizdir.",
      socraticQuestionTr: "İlk koşul gerçekleşmese bile aynı sonucun başka bir yolla ortaya çıkması mümkün mü?"
    },
    invalid_universal_generalization: {
      labelTr: "Geçersiz Evrensel Genelleme",
      rationaleTr: "Tekil bir örnekten (P(a)) tüm evrene (∀x P(x)) zorunlu çıkarım yapılamaz.",
      socraticQuestionTr: "Tekil bir durumun bütün benzer durumlar için zorunlu olarak geçerli olduğunu gösteren ek bir ilke var mı?"
    },
    invalid_existential_inference: {
      labelTr: "Geçersiz Varlıksal Özelleme",
      rationaleTr: "Varlıksal bir önermeden (∃x P(x)) belirli bir birey için (P(a)) zorunlu çıkarım yapılamaz.",
      socraticQuestionTr: "Bazı durumlar için geçerli olan bu özelliğin özellikle bu örnek için de geçerli olduğunu nereden biliyoruz?"
    },
    circular_inference: {
      labelTr: "Döngüsel Çıkarım (Circular Inference)",
      rationaleTr: "Çıkarım zinciri sonucun kendisini doğrudan veya dolaylı olarak öncül olarak kullanıyor.",
      socraticQuestionTr: "Bu iddiayı kendi kendisinden bağımsız bir gerekçe ile destekleyebilir miyiz?"
    }
  };

  const info = map[kind];
  return {
    findingId: `ff_${kind}`,
    pattern: kind,
    category: "formal",
    status: "verified_formal_error",
    labelTr: info.labelTr,
    sourceReferences: formalAttempt.sourceReferences || [],
    affectedArgumentId: formalAttempt.argumentId || null,
    detectionRationaleTr: info.rationaleTr,
    relevantConditionsTr: "Klasik önermeler/yüklem mantığı geçerlilik kurallarına göre değerlendirildi.",
    alternativeInterpretationsTr: [
      "Kullanıcı zorunlu tümdengelim değil, olası açıklama (abduction) kastetmiş olabilir."
    ],
    confirmationStatus: "verified_by_formal_rules",
    socraticQuestionTr: info.socraticQuestionTr
  };
}

// Overdiagnosis guards for legitimate reasoning
const VALID_EXPERT_CONTEXT_RE = /(?:kendi\s+uzmanlık\s+alanında|hakemli|klinik\s+çalışma|tıp\s+uzman\w*\s+sağlık|iklim\s+bilimciler\w*\s+iklim|hukukçular\s+hukuk|fizikçiler\s+fizik|ekonomistler\s+ekonomi|araştırma\s+verilerine\s+dayanarak|meta-analiz|uzmanlık\s+rapor)/i;
const VALID_ANALOGY_CUE_RE = /(?:benzer\s+bir\s+yapı|karşılaştırılabilir|ortak\s+ilke\s+bakımından|yapısal\s+olarak\s+benzer)/i;
const VALID_STATISTICAL_RE = /(?:örneklem|istatistiksel\s+olarak|ankete\s+göre|genel\s+eğilim|yüzde\s+\d+|%\d+)/i;
const VALID_CAUSAL_MECHANISM_RE = /(?:kontrol\s+grubu|nedensel\s+mekanizma|deneysel\s+olarak\s+göster|aracılığıyla\s+etkiler|biyolojik\s+mekanizma|ekonomik\s+mekanizma)/i;
const INTERMEDIATE_STEPS_OR_HEDGED_RE = /(?:ara\s+adımlar|birinci\s+aşamada|ikinci\s+aşamada|olası\s+bir\s+risk\s+olarak|önlem\s+alınmazsa\s+risk\s+artabilir|alternatif\s+etkenler)/i;

const INFORMAL_RULES = [
  {
    pattern: "ad_hominem",
    re: /(?:sen\s+(?:zaten\s+)?(?:cahil|aptal|saçma|ikiyüzlü|taraflı)|(?:bu\s+(?:öneriyi|iddia\w*|görüşü|fikri|tezi|argümanı)|onu)\s+(?:savunan|söyleyen|ileri\s+süren|öne\s+süren)\s+kişi\s+(?:zaten\s+)?(?:cahil|aptal|taraflı|tutarsız|güvenilmez|çıkarcı)|kişiliği\s+bozuk\s+olduğu\s+için\s+dediği\s+yanlış|kim\s+olduğunu\s+biliyoruz\s+bu\s+yüzden\s+yanlış)/i,
    rationaleTr: "İddianın içeriği yerine konuşmacının kişiliğine veya niteliğine odaklanan bir eleştiri seziliyor.",
    conditionsTr: "Konuşmacının güvenilirliği iddianın konusuyla doğrudan ilgili değilse tartışma riski doğar.",
    alternativesTr: ["Kullanıcı kaynağın güvenilirliği veya çıkar çatışması konusundaki meşru bir kaygıya dikkat çekmek istemiş olabilir."],
    socraticQuestionTr: "Bu düşünceyi kimin söylediğinden bağımsız olarak ele alsak, iddianın kendisi hakkında ne düşünürsün?"
  },
  {
    pattern: "false_dilemma",
    re: /(?:ya\s+.*?\s+ya\s+da\s+.*?(?:başka\s+(?:seçenek|yol)\s+yok|üçüncü\s+bir\s+yol\s+yok|tamamen\s+karşı)|ya\s+(?:sınırsız|her\s+kurala|tamamen|mutlak)\s+.*?\s+ya\s+da\s+(?:tam\s+baskı|kaos|hiçbir|tamamen)|ya\s+bizdensin\s+ya\s+düşmansın)/i,
    rationaleTr: "Durum yalnızca iki zıt seçenekle sınırlandırılmış görünüyor.",
    conditionsTr: "Gerçekten yalnızca iki karşılıklı dışlayıcı seçenek varsa ikilem geçerli olabilir.",
    alternativesTr: ["Kullanıcı belirli bir kural gereği iki seçenekli bir bağlamdan söz ediyor olabilir."],
    socraticQuestionTr: "Bu iki uç seçenek dışında orta bir yol veya farklı bir alternatif düşünülebilir mi?"
  },
  {
    pattern: "hasty_generalization",
    re: /(?:bir\s+(?:kere|kez|kişi|örnek)\s+.*?(?:hepsi|bütün|herkes|tüm)|tanıdığım\s+(?:iki|birkaç)\s+kişi\s+.*?(?:hepsi|bütün|herkes))/i,
    rationaleTr: "Sınırlı sayıda örnekten geniş bir genellemeye ulaşıldığı görülüyor.",
    conditionsTr: "Örneklem temsil edici değilse genelleme zayıflar.",
    alternativesTr: ["Kullanıcı kişisel gözlemini kesin kural değil, eğilim olarak paylaşıyor olabilir."],
    socraticQuestionTr: "Bu örneğin bütün benzer durumlar için geçerli olduğunu düşünmemizi sağlayan gerekçe nedir?"
  },
  {
    pattern: "slippery_slope",
    re: /(?:eğer\s+.*?(?:yakında|sonunda|en\s+sonunda|kaçınılmaz\s+olarak)\s+.*?(?:çöker|yok\s+olur|felaket|her\s+şey\s+biter|yıkılır|kaos|düşünemez\s+hale\s+gelir)|bir\s+kez\s+başlarsa\s+durmaz\s+ve\s+.*?yıkılır)/i,
    rationaleTr: "Ara nedensel adımlar açıklanmadan ilk adımdan aşırı bir sonuca kaçınılmaz olarak geçildiği seziliyor.",
    conditionsTr: "Ara nedensel adımlar ve tetikleyici koşullar destekleniyorsa zincirleme risk analizi makul olabilir.",
    alternativesTr: ["Kullanıcı olası bir risk senaryosuna dikkat çekiyor olabilir."],
    socraticQuestionTr: "İlk adımdan bu son noktaya uzanan ara bağlantıların kaçınılmaz olduğunu gösteren nedir?"
  },
  {
    pattern: "appeal_to_popularity",
    re: /(?:herkes\s+(?:böyle\s+|bu\s+\S+\s+)?(?:düşünüyor|inanıyor|yapıyor|kabul\s+ediyor|benimsiyor).*?(?:demek\s+ki\s+(?:kesin\w*\s+)?doğru|o\s+halde\s+(?:kesin\w*\s+)?doğru|yanlış\s+olamaz)|(?:çoğunluk|milyonlarca\s+insan)\s+.*?(?:kabul\s+ettiği\s+için|seçtiğine\s+göre|destek\s+verdiğine\s+göre|desteklediğine\s+göre|benimsediğine\s+göre|inandığına\s+göre|dediğine\s+göre).*?(?:kesin\w*\s+)?(?:doğru|hakikat))/i,
    rationaleTr: "Bir görüşün yaygınlığı onun doğruluğunun gerekçesi olarak sunulmuş görünüyor.",
    conditionsTr: "Toplumsal uzlaşı bazı uzlaşımsal kurallar için geçerli olabilir, ancak olgusal veya ahlaki doğruluğu tek başına kanıtlamaz.",
    alternativesTr: ["Kullanıcı demokratik veya kültürel bir uzlaşıya atıfta bulunuyor olabilir."],
    socraticQuestionTr: "Bir görüşü çok sayıda insanın benimsemesi, onun haklı veya doğru olduğunu göstermek için yeterli midir?"
  },
  {
    pattern: "appeal_to_authority",
    re: /(?:ünlü\s+.*?\s+söylediği\s+için\s+kesin\s+doğrudur|otorite\s+dediyse\s+tartışılmaz|sırf\s+.*?\s+dedi\s+diye\s+doğru)/i,
    rationaleTr: "İddianın gerekçesi yerine yalnızca bir otoritenin/ünlü kişinin sözüne dayanıldığı görülüyor.",
    conditionsTr: "Konunun gerçek uzmanına ve gerekçelerine başvurmak meşru bir destektir; sorun uzmanlık dışı veya sorgulanamaz otorite iddiasında ortaya çıkar.",
    alternativesTr: ["Kullanıcı konunun yetkin bir uzmanına atıf yapıyor olabilir."],
    socraticQuestionTr: "Bu kişinin görüşünün arkasındaki temel gerekçe nedir; aynı alanda farklı düşünen uzmanlar var mı?"
  },
  {
    pattern: "post_hoc",
    re: /(?:hemen\s+ardından\s+olduğu\s+için\s+kesin\s+sebebi|ondan\s+sonra\s+oldu\s+demek\s+ki\s+o\s+yüzden|önce\s+.*?\s+sonra\s+.*?\s+olduğuna\s+göre\s+nedeni\s+odur|(?:ertesi\s+(?:gün|ay|hafta)|sonraki\s+(?:gün|hafta|ay)|çıktıktan\s+hemen\s+sonra|hemen\s+sonra|ardından|sonrasında)\s+.*?(?:demek\s+ki\s+(?:kesin\w*\s+)?(?:bu\s+yüzden|sebebi|onun\s+yüzünden)|kesin\s+bundan\s+dolayı|sebebi\s+kesin\s+budur))/i,
    rationaleTr: "Zamansal ardışıklık doğrudan ve kesin nedensellik olarak yorumlanmış görünüyor.",
    conditionsTr: "Zaman sırası nedensellik için gereklidir ama tek başına yeterli değildir; alternatif etkenler değerlendirilmelidir.",
    alternativesTr: ["Kullanıcı daha derin bir nedensel mekanizmayı kısaca özetlemiş olabilir."],
    socraticQuestionTr: "İki olayın art arda gerçekleşmesi dışında, birinin diğerine yol açtığını gösteren başka bir bağ var mı?"
  },
  {
    pattern: "straw_man",
    re: /(?:yani\s+sen\s+tamamen\s+.*?\s+savunuyorsun|demek\s+ki\s+hiçbir\s+kural\s+olmasın\s+diyorsun)/i,
    rationaleTr: "Karşı görüşün olduğundan daha uç veya dar bir biçimde yeniden ifade edildiği seziliyor.",
    conditionsTr: "Karşı taraf gerçekten bu uç görüşü savunmuyorsa temsil kayması oluşur.",
    alternativesTr: ["Kullanıcı karşı görüşün olası bir sonucunu netleştirmeye çalışıyor olabilir."],
    socraticQuestionTr: "Karşı görüşü, onu savunan kişinin de onaylayacağı en güçlü haliyle nasıl özetleyebiliriz?"
  },
  {
    pattern: "begging_the_question",
    re: /(?:çünkü\s+zaten\s+(?:öyle|doğrudur|açıktır|tartışılmaz)|doğru\s+olduğu\s+için\s+doğrudur)/i,
    rationaleTr: "Gerekçe, kanıtlanmak istenen iddiayı farklı sözcüklerle tekrarlıyor gibi görünüyor.",
    conditionsTr: "İddia ile gerekçe aynı varsayımı paylaşıyorsa bağımsız destek eksiktir.",
    alternativesTr: ["Kullanıcı kendince temel bir aksiyomu ifade ediyor olabilir."],
    socraticQuestionTr: "Bu iddiayı kabul etmeyen birine, iddianın kendisinden bağımsız hangi gerekçeyi sunabilirsin?"
  },
  {
    pattern: "equivocation",
    re: /(?:aynı\s+kelime\s+.*?\s+farklı\s+anlam|özgürlük\s+hem\s+.*?\s+hem\s+de\s+.*?demektir\s+o\s+halde)/i,
    rationaleTr: "Aynı terimin farklı anlamlarda kullanılma ihtimali bulunuyor.",
    conditionsTr: "Kavramın hangi anlamda kullanıldığı netleştirilmezse çıkarım bulanıklaşır.",
    alternativesTr: ["Kullanıcı kavramın iki yönünü bilinçli olarak ilişkilendiriyor olabilir."],
    socraticQuestionTr: "Bu kavramı her iki cümlede de tam olarak aynı anlamda mı kullanıyorsun?"
  },
  {
    pattern: "unsupported_causal",
    re: /(?:kesinlikle\s+tek\s+nedeni\s+budur|bütün\s+sorunların\s+sebebi\s+yalnızca)/i,
    rationaleTr: "Karmaşık bir olgu tek bir nedene kesin biçimde bağlanmış görünüyor.",
    conditionsTr: "Tekil neden iddiası güçlü ek kanıt gerektirir.",
    alternativesTr: ["Kullanıcı en baskın gördüğü etkeni vurgulamak istemiş olabilir."],
    socraticQuestionTr: "Bu sonuçta etkili olabilecek başka faktörler de rol oynuyor olabilir mi?"
  }
];

const STOPWORDS_TR = new Set(["bu", "bir", "ve", "ile", "için", "olan", "çok", "daha", "gibi", "ise", "her", "tüm", "şey", "çünkü", "taşır", "taşıyan", "sahip", "sahiptir", "vardır", "bulunur", "içerir", "özelliği", "niteliği", "demektir", "sayılır", "olduğu", "yasadır", "eylemdir", "durumdur", "bunu", "gerektirir", "gösterir", "kanıtlar", "barındıran", "barındırır", "taşıdığı"]);

function trContentStems(clause) {
  return normalizeWhitespace(clause || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[.,;:!?()"'’]/g, " ")
    .split(/\s+/)
    .filter(w => w.length >= 4 && !STOPWORDS_TR.has(w))
    .map(w => {
      // Normalize common Turkish root alternations (adil / adalet -> adal/adil shared 3-char root handled below)
      if (w.startsWith("adil") || w.startsWith("adalet")) return "adal";
      if (w.startsWith("doğru") || w.startsWith("dogru")) return "doğru";
      if (w.startsWith("haklı") || w.startsWith("hakli")) return "haklı";
      if (w.startsWith("güven")) return "güven";
      if (w.startsWith("özgür")) return "özgür";
      if (w.startsWith("erdem")) return "erdem";
      return w.slice(0, 5);
    });
}

function detectCircularBecauseTautology(text) {
  const m = text.match(/^(.+?)\s+çünkü\s+(.+)$/i);
  if (!m) return false;
  const claimStems = trContentStems(m[1]);
  const reasonStems = trContentStems(m[2]);
  if (claimStems.length === 0 || reasonStems.length === 0 || reasonStems.length > 4) return false;
  const overlap = reasonStems.filter(rs =>
    claimStems.some(cs => rs === cs || rs.startsWith(cs) || cs.startsWith(rs))
  );
  // If every content stem in the reason merely repeats the claim's stems -> circular
  return overlap.length > 0 && overlap.length === reasonStems.length;
}

/**
 * Analyzes text and/or formal inference attempts for logical risks without overdiagnosing.
 */
export function analyzeFallacyRisks(input = {}) {
  const text = normalizeWhitespace(input.text || "");
  const findings = [];

  if (input.formalAttempt) {
    const formal = detectFormalFallacy(input.formalAttempt);
    if (formal) findings.push(formal);
  }

  if (text) {
    const hasValidExpertContext = VALID_EXPERT_CONTEXT_RE.test(text);
    const hasValidAnalogyCue = VALID_ANALOGY_CUE_RE.test(text);
    const hasValidStatistical = VALID_STATISTICAL_RE.test(text);
    const hasValidCausalMechanism = VALID_CAUSAL_MECHANISM_RE.test(text);
    const hasIntermediateSteps = INTERMEDIATE_STEPS_OR_HEDGED_RE.test(text);

    for (const rule of INFORMAL_RULES) {
      if (rule.pattern === "appeal_to_authority" && hasValidExpertContext) continue;
      if (rule.pattern === "hasty_generalization" && hasValidStatistical) continue;
      if ((rule.pattern === "post_hoc" || rule.pattern === "unsupported_causal") && hasValidCausalMechanism) continue;
      if (rule.pattern === "slippery_slope" && hasIntermediateSteps) continue;

      const m = text.match(rule.re);
      if (m) {
        findings.push({
          findingId: `ir_${rule.pattern}`,
          pattern: rule.pattern,
          category: "informal",
          status: hasValidAnalogyCue ? "clarification_required" : "potential_argumentative_risk",
          sourceReferences: [{ quote: m[0] }],
          affectedArgumentId: input.argumentId || null,
          detectionRationaleTr: rule.rationaleTr,
          relevantConditionsTr: rule.conditionsTr,
          alternativeInterpretationsTr: rule.alternativesTr,
          confirmationStatus: "unconfirmed_candidate",
          isProvenLogicalError: false,
          socraticQuestionTr: rule.socraticQuestionTr
        });
      }
    }

    // Structural circularity check for begging_the_question ("Bu yasa adildir çünkü adaletli bir yasadır.")
    if (!findings.some(f => f.pattern === "begging_the_question") && detectCircularBecauseTautology(text)) {
      findings.push({
        findingId: "ir_begging_the_question",
        pattern: "begging_the_question",
        category: "informal",
        status: "potential_argumentative_risk",
        sourceReferences: [{ quote: text }],
        affectedArgumentId: input.argumentId || null,
        detectionRationaleTr: "Gerekçe bölümü, iddia edilen niteliği bağımsız bir dayanak eklemeden benzer terimlerle yineliyor görünüyor.",
        relevantConditionsTr: "İddia ile gerekçe aynı tanımı paylaşıyorsa bağımsız destek eksiktir.",
        alternativeInterpretationsTr: ["Kullanıcı belirli bir kavramsal tanımı veya temel ilkeyi vurgulamaya çalışıyor olabilir."],
        confirmationStatus: "unconfirmed_candidate",
        isProvenLogicalError: false,
        socraticQuestionTr: "Bu iddiayı kabul etmeyen birine, iddianın kendisini tekrarlamadan hangi bağımsız gerekçeyi sunabilirsin?"
      });
    }
  }

  if (findings.length === 0) {
    return {
      status: "no_detected_issue",
      findings: []
    };
  }

  const hasFormal = findings.some(f => f.status === "verified_formal_error");
  return {
    status: hasFormal ? "verified_formal_error" : findings[0].status,
    findings
  };
}
