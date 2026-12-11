// =============================================================================
// SOCRATEST — INTERACTIVE PHILOSOPHER ARENA DUEL ENGINE (Sprint 20 → Sprint 21.3)
// Pure deterministic dialectical referee & local duel responder (zero DOM/fetch)
// =============================================================================

export const ARENA_DUEL_MAX_ROUNDS = 3;
export const ARENA_DUEL_REFEREE_VERSION = "sade-duel-referee-v2.2";

export const USER_MOVE_TYPES = Object.freeze([
  "counterexample",
  "distinction",
  "justification",
  "objection",
  "clarification",
  "revision",
  "unclear"
]);

export const SADE_MOVE_TYPES = Object.freeze([
  "ask_evidence",
  "define_concept",
  "probe_assumption",
  "edge_case",
  "connect_prior_view",
  "none"
]);

const MOVE_PATTERNS = [
  {
    id: "clarification",
    labelTr: "Görüş düzeltmesi / netleştirme",
    re: /(?<![a-zçğıöşü])(ben\s+bunu\s+söylemedim|bunu\s+söylemedim|böyle\s+demedim|kastettiğim\s+bu\s+değil|yanlış\s+anladın|söylemediğim|öyle\s+demiyorum|onu\s+kastetmedim|önemsemediğimi\s+söylemedim)/i
  },
  {
    id: "revision",
    labelTr: "Gerekçeli görüş güncellemesi",
    re: /(?<![a-zçğıöşü])(haklısın|görüşümü\s+güncell|fikrimi\s+değiştir|bu\s+noktada\s+katılıyorum|sınırımı\s+daralt|ilke[mn]i\s+güncell|düzeltiyorum)/i
  },
  {
    id: "counterexample",
    labelTr: "Karşı-örnek",
    re: /(?<![a-zçğıöşü])(örneğin|örnek|mesela|diyelim\s+ki|farz\s+edelim|somut|pratikte|gerçek\s+hayatta|tarihte|yaşanan)/i
  },
  {
    id: "distinction",
    labelTr: "Kavramsal ayrım",
    re: /(?<![a-zçğıöşü])(ayrım|ayrı|farklı|farkını|sınır|ölçüt|koşul|bağlam|düzey|çerçeve|anlamda|bakımdan|aynı\s+şey\s+değil|ile\s+.+\s+arasındaki\s+fark)/i
  },
  {
    id: "reductio",
    labelTr: "İç çelişki sınaması",
    re: /(?<![a-zçğıöşü])(çeliş|tutarsız|o\s+halde|bu\s+durumda|sonucuna\s+var|kendi\s+ilken|senin\s+ölçütün|yıkılır|imkânsız|çöker|kendi\s+içinde)/i
  },
  {
    id: "justification",
    labelTr: "Gerekçelendirme",
    re: /(?<![a-zçğıöşü])(çünkü|zira|bu\s+yüzden|dolayısıyla|gerekçe|temel|dayanır|nedeniyle|sebebiyle|kanıt|sağlar|korur)/i
  },
  {
    id: "synthesis",
    labelTr: "Sentez ve denge",
    re: /(?<![a-zçğıöşü])(hem\s+.+\s+hem|birlikte|denge|uzlaş|ikisi\s+de|ortak\s+zemin|birleşt|tamamla)/i
  },
  {
    id: "objection",
    labelTr: "Doğrudan itiraz",
    re: /(?<![a-zçğıöşü])(katılmıyorum|reddediyorum|yanlış|hatalı|eksik|yetersiz|itiraz|katılmam|kabul\s+etmiyorum)/i
  }
];

// Discourse glue & generic argument words MUST NOT count as topical overlap
// so nonsense stuffed with "örneğin / çünkü / o halde / bağlam / ölçüt / çelişir" cannot fake relevance.
const STOP_AND_GLUE_WORDS_TR = new Set([
  "ve", "veya", "ile", "ama", "fakat", "ancak", "lakin", "için", "gibi", "daha",
  "çok", "bir", "bu", "şu", "o", "ben", "sen", "biz", "siz", "de", "da", "ki",
  "mi", "mı", "mu", "mü", "olarak", "kadar", "olan", "olur", "değil", "var", "yok",
  "örneğin", "örnek", "mesela", "çünkü", "zira", "halde", "durumda", "bağlam",
  "bağlamda", "içinde", "birlikte", "farklı", "senin", "benim", "kendi", "ölçüt",
  "ölçütün", "çelişir", "çelişki", "açıklama", "geçerlidir", "geçerli", "bugün",
  "şekilde", "böyle", "öyle", "şunu", "bunu", "buna", "şuna", "hem", "ayrıca",
  "diyelim", "farz", "edelim", "göre", "karşı", "üzerine", "tarafından", "neden",
  "nasıl", "hangi", "kimse", "herkes", "hiçbir", "tüm", "bütün", "sadece", "yalnızca",
  "yüzünden", "ayrım", "fark"
]);

const DOMAIN_CONCEPT_CLUSTERS = [
  ["adalet", "adil", "hukuk", "yasa", "hak", "hakkaniyet", "eşit", "ceza", "mahkeme", "güvence", "ilke", "kural", "zorunlu", "zorlan"],
  ["aile", "ebeveyn", "anne", "baba", "çocuk", "genç", "eğitim", "okul", "bağ", "sadakat", "sorumluluk", "görev", "ödev", "erdem"],
  ["özgür", "irade", "özerk", "seçim", "birey", "toplum", "devlet", "baskı", "pranga", "itaat", "isyan", "sınır", "norm"],
  ["bilgi", "kanıt", "deney", "akıl", "gözlem", "bilim", "hakikat", "doğru", "yanlış", "kuşku", "şüphe", "kesin", "neden"],
  ["ahlak", "etik", "vicdan", "dürüst", "yalan", "zarar", "fayda", "yarar", "iyi", "kötü", "niyet", "sonuç", "değer", "onur"],
  ["anlam", "varoluş", "hayat", "yaşam", "amaç", "ölüm", "zaman", "hafıza", "kimlik", "benlik", "mutluluk", "acı"],
  ["emek", "çalış", "ödül", "not", "grup", "ekip", "paylaş", "başarı", "rekabet", "dayanışma", "katkı"]
];

// Substantive normative, epistemic, social, or evaluative stems that signal genuine
// philosophical reasoning rather than topic-word stuffing inside surreal/nonsensical prose.
const NORMATIVE_PREDICATE_ROOTS = [
  "koru", "korun", "zarar", "meşru", "gerek", "zorun", "sağla", "ihlal", "hakl", "haksız",
  "soruml", "eylem", "davran", "karar", "tutar", "uygul", "savun", "reddet", "kabul",
  "ayır", "tehlik", "kurtar", "engell", "önle", "boz", "yık", "etkil", "belirle", "koşul",
  "sınır", "istisna", "güvenc", "çatış", "öncelik", "denge", "sayıl", "olmalı", "olmaz",
  "doğur", "sonuç", "amaç", "niyet", "ilke", "kural", "yasa", "hukuk", "ahlak", "etik",
  "vicdan", "adalet", "adil", "eşit", "özgür", "özerk", "baskı", "görev", "ödev", "erdem",
  "bilgi", "kanıt", "deney", "gözlem", "akıl", "hakikat", "doğru", "yanlış", "fayda",
  "yarar", "birey", "toplum", "devlet", "aile", "insan", "kişi", "hayat", "yaşam", "güven",
  "dürüst", "yalan", "ceza", "suç", "mağdur", "saldır", "eğitim", "emek", "değer", "anlam",
  "varoluş", "irade", "seçim", "sorun", "çözüm", "gerekçe", "temel", "dayan", "iddia",
  "görüş", "itiraz", "kavram", "düzey", "çerçeve", "mantık", "duyu", "kesin", "kuşku",
  "şüphe", "önem", "paylaş", "fırsat", "dezavantaj", "asgari", "ortak", "dil", "miras",
  "özne", "yarat", "eleştir", "buluyor", "bulmuyor", "katılıyor", "katılmıyor", "inanıyor",
  "inanmıyor", "gerektir", "vermek", "verir", "vermez", "yetmez", "sağlamaz", "düşün"
];

const POLARITY_NEGATION_WORDS = new Set([
  "değil", "değildir", "yok", "yoktur", "hiç", "hiçbir", "asla", "hayır",
  "yanlış", "haksız", "geçersiz", "imkânsız", "imkansız", "reddediyorum", "reddet",
  "katılmıyorum", "katılmam", "bulmuyorum", "bulmam", "inanmıyorum", "inanmam",
  "savunmuyorum", "desteklemiyorum", "onaylamıyorum", "istemedim", "istemiyorum"
]);

const POLARITY_AFFIRMATIVE_WORDS = new Set([
  "evet", "doğru", "haklı", "geçerli", "mümkün", "katılıyorum", "buluyorum",
  "inanıyorum", "savunuyorum", "destekliyorum", "onaylıyorum", "kabul", "istiyorum"
]);

const CONDITIONAL_OR_SHIFT_WORDS = new Set([
  "eğer", "koşul", "koşulda", "şart", "şartla", "istisna", "hariç",
  "sadece", "yalnızca", "ancak", "fakat", "ama", "aksine", "tersine"
]);

const NON_NEGATIVE_SAFELIST = new Set([
  "tamam", "imam", "hamam", "namaz", "akşam", "devam", "anlam", "toplam",
  "kavram", "yaşam", "ortam", "durum", "adım", "biçim", "seçim", "çözüm",
  "bölüm", "ölüm", "sistem", "erdem", "yöntem", "dönem", "önem", "deneyim",
  "eylem", "gözlem", "özlem", "bağlam", "söylem", "gündem", "elmas"
]);

function normalizeText(text) {
  return String(text || "")
    .normalize("NFC")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-zçğıöşü0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeContent(text) {
  return normalizeText(text)
    .split(/\s+/)
    .filter(w => w.length >= 4 && !STOP_AND_GLUE_WORDS_TR.has(w));
}

function stem5(word) {
  return word.length > 5 ? word.slice(0, 5) : word;
}

function isDomainOrNormativeToken(token) {
  for (const roots of DOMAIN_CONCEPT_CLUSTERS) {
    if (roots.some(r => token.startsWith(r))) return true;
  }
  if (NORMATIVE_PREDICATE_ROOTS.some(r => token.startsWith(r))) return true;
  return false;
}

function isTurkishNegatedToken(token) {
  if (!token || NON_NEGATIVE_SAFELIST.has(token)) return false;
  if (POLARITY_NEGATION_WORDS.has(token)) return true;
  if (/^[a-zçğıöşü]{2,}(?:m[ıiuü]yor(?:um|sun|uz|sunuz|lar)?|m[ae]z(?:sin|siniz|ler)?|m[ae]d[ıiuü](?:m|n|k|n[ıiuü]z|lar)?|m[ae]y[ae]c[ae][kğ][ıiuü]?m?|m[ae]d[ae]n|s[ıiuü]z(?:d[ıiuü]r|l[ıiuü]k)?)$/u.test(token)) {
    return true;
  }
  if (/^(?:inan|katıl|bul|san|tanı|bil|gör|et|ver|de|iste|savun|onayla|destekle|ol|say|yap)m[ae]m$/u.test(token)) {
    return true;
  }
  return false;
}

function getDomainClusters(tokens) {
  const clusters = new Set();
  for (let i = 0; i < DOMAIN_CONCEPT_CLUSTERS.length; i += 1) {
    const roots = DOMAIN_CONCEPT_CLUSTERS[i];
    if (tokens.some(t => roots.some(r => t.startsWith(r)))) {
      clusters.add(i);
    }
  }
  return clusters;
}

function hasStanceOrPolarityShift(normA, normB) {
  const listA = normA.split(" ").filter(Boolean);
  const listB = normB.split(" ").filter(Boolean);
  const setA = new Set(listA);
  const setB = new Set(listB);

  const onlyA = listA.filter(t => !setB.has(t));
  const onlyB = listB.filter(t => !setA.has(t));
  if (onlyA.length === 0 && onlyB.length === 0) return false;

  // 1. Direct negation / affirmation word count or presence shift
  const negCountA = listA.filter(isTurkishNegatedToken).length;
  const negCountB = listB.filter(isTurkishNegatedToken).length;
  if (negCountA !== negCountB) return true;

  // 2. Explicit opposite polarity words in the symmetric difference
  const diffTokens = [...onlyA, ...onlyB];
  if (diffTokens.some(t => POLARITY_NEGATION_WORDS.has(t) || POLARITY_AFFIRMATIVE_WORDS.has(t))) {
    return true;
  }

  // 3. Same verb/adjective root flipped between affirmative and negated (e.g., buluyorum vs bulmuyorum)
  for (const a of onlyA) {
    for (const b of onlyB) {
      if (a.length >= 4 && b.length >= 4 && a.slice(0, 3) === b.slice(0, 3)) {
        if (isTurkishNegatedToken(a) !== isTurkishNegatedToken(b)) {
          return true;
        }
      }
    }
  }

  // 4. Conditional or scope-qualifying word newly added/removed
  if (diffTokens.some(t => CONDITIONAL_OR_SHIFT_WORDS.has(t))) {
    return true;
  }

  return false;
}

function isNearDuplicate(textA, textB) {
  const a = normalizeText(textA);
  const b = normalizeText(textB);
  if (!a || !b) return false;
  if (a === b) return true;
  // Never collapse a stance/polarity reversal (e.g. "...doğru buluyorum" -> "...doğru bulmuyorum") into a duplicate!
  if (hasStanceOrPolarityShift(a, b)) return false;

  const tokA = new Set(a.split(" ").filter(w => w.length >= 3));
  const tokB = new Set(b.split(" ").filter(w => w.length >= 3));
  if (!tokA.size || !tokB.size) return false;
  let shared = 0;
  for (const t of tokA) if (tokB.has(t)) shared += 1;
  const jaccard = shared / (tokA.size + tokB.size - shared);
  return jaccard >= 0.82;
}

function extractShortQuote(text, maxLen = 110) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

function mapPrimaryUserMoveType(moveTags) {
  if (moveTags.includes("clarification")) return "clarification";
  if (moveTags.includes("revision")) return "revision";
  if (moveTags.includes("counterexample")) return "counterexample";
  if (moveTags.includes("distinction")) return "distinction";
  if (moveTags.includes("justification")) return "justification";
  if (moveTags.includes("reductio") || moveTags.includes("objection")) return "objection";
  return "unclear";
}

export function evaluateUserDuelMove(userText, context = {}) {
  const clean = String(userText || "").trim();
  const lowerClean = clean.toLocaleLowerCase("tr-TR");
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const priorArgs = Array.isArray(context.priorUserArguments) ? context.priorUserArguments : [];
  const isDuplicate = priorArgs.some(prev => isNearDuplicate(prev, clean));

  const detected = MOVE_PATTERNS.filter(p => p.re.test(lowerClean));
  const candidateMoveTags = detected.map(p => p.id);
  const candidateMoveLabels = detected.map(p => p.labelTr);

  const refText = [
    context.openingCritique || "",
    context.topic || "",
    context.lastPhilosopherReply || "",
    ...(Array.isArray(context.axioms) ? context.axioms : [])
  ].join(" ");

  const refTokens = tokenizeContent(refText);
  const refStems = new Set(refTokens.map(stem5));
  const refClusters = getDomainClusters(refTokens);

  const userTokens = tokenizeContent(clean);
  const userStems = new Set(userTokens.map(stem5));
  const userClusters = getDomainClusters(userTokens);

  let stemOverlap = 0;
  for (const st of userStems) {
    if (refStems.has(st)) stemOverlap += 1;
  }
  let clusterOverlap = 0;
  for (const c of userClusters) {
    if (refClusters.has(c)) clusterOverlap += 1;
  }

  // Semantic coherence & normative/argumentative density check (Sprint 21.3 — Priority 2)
  // Prevents topic-word stuffing inside surreal/nonsensical prose from earning "ilgili" or sufficient grounding.
  const domainTokens = userTokens.filter(isDomainOrNormativeToken);
  const nonTopicNormativeTokens = domainTokens.filter(t => !refStems.has(stem5(t)));
  const domainDensity = userTokens.length > 0 ? domainTokens.length / userTokens.length : 0;

  const isClarificationOrRevision = candidateMoveTags.includes("clarification") || candidateMoveTags.includes("revision");
  const hasTopicalGrounding = stemOverlap >= 1 || clusterOverlap >= 1;
  const hasReferenceContext = refTokens.length > 0;

  const isTopicStuffedNonsense =
    !isClarificationOrRevision &&
    userTokens.length >= 6 &&
    nonTopicNormativeTokens.length === 0 &&
    domainDensity < 0.28;

  const isSemanticCoherenceUncertain =
    !isClarificationOrRevision &&
    userTokens.length >= 6 &&
    (
      isTopicStuffedNonsense ||
      (domainDensity < 0.25 && nonTopicNormativeTokens.length <= 1) ||
      (nonTopicNormativeTokens.length === 0 && domainDensity < 0.34)
    );

  // Relevance classification: "ilgili" | "ilgisiz" | "yetersiz"
  let relevanceLabel = "yetersiz";
  if (isDuplicate) {
    relevanceLabel = "yetersiz";
  } else if (wordCount < 5) {
    relevanceLabel = "yetersiz";
  } else if (isTopicStuffedNonsense) {
    relevanceLabel = "ilgisiz";
  } else if (isSemanticCoherenceUncertain) {
    relevanceLabel = "yetersiz";
  } else if (isClarificationOrRevision && (hasTopicalGrounding || wordCount >= 6)) {
    relevanceLabel = "ilgili";
  } else if (hasReferenceContext && !hasTopicalGrounding) {
    relevanceLabel = "ilgisiz";
  } else if (hasTopicalGrounding) {
    relevanceLabel = "ilgili";
  } else {
    relevanceLabel = "yetersiz";
  }

  // Only credit move tags when the argument is actually relevant, coherent, and non-duplicate.
  const effectiveMoveTags = relevanceLabel === "ilgili" ? candidateMoveTags : [];
  const effectiveMoveLabels = relevanceLabel === "ilgili" ? candidateMoveLabels : [];
  const primaryUserMoveType = relevanceLabel === "ilgili" ? mapPrimaryUserMoveType(effectiveMoveTags) : "unclear";

  // Dialectical activity score (explicitly NOT logical validity or truth)
  let score = 0;
  if (isDuplicate) {
    score = 12;
  } else if (relevanceLabel === "ilgisiz") {
    score = 14;
  } else if (relevanceLabel === "yetersiz") {
    score = isSemanticCoherenceUncertain ? 20 : Math.min(28, 12 + wordCount * 2);
  } else {
    score = 34;
    if (stemOverlap >= 1) score += 10;
    if (stemOverlap >= 2) score += 8;
    if (clusterOverlap >= 1) score += 8;
    if (effectiveMoveTags.includes("clarification") || effectiveMoveTags.includes("revision")) score += 12;
    if (effectiveMoveTags.includes("distinction")) score += 10;
    if (effectiveMoveTags.includes("counterexample")) score += 10;
    if (effectiveMoveTags.includes("justification")) score += 8;
    if (effectiveMoveTags.includes("reductio")) score += 8;
    if (/\?/.test(clean) && wordCount >= 8) score += 4;
    // Cap score if the user only asserted a weak single-move claim without rich grounding
    if (stemOverlap === 0 && effectiveMoveTags.length <= 1) {
      score = Math.min(score, 54);
    }
    if (nonTopicNormativeTokens.length <= 1 && effectiveMoveTags.length === 0) {
      score = Math.min(score, 56);
    }
  }
  const dialecticalActivityScore = Math.max(0, Math.min(92, Math.round(score)));
  const groundingSufficient =
    relevanceLabel === "ilgili" &&
    !isDuplicate &&
    !isSemanticCoherenceUncertain &&
    wordCount >= 7 &&
    (stemOverlap >= 1 || clusterOverlap >= 1) &&
    (nonTopicNormativeTokens.length >= 1 || isClarificationOrRevision) &&
    (effectiveMoveTags.length >= 1 || stemOverlap >= 2);

  // 6-part structured assessment (Phase A1)
  const relevantToClaim = relevanceLabel === "ilgili" ? "evet" : (relevanceLabel === "ilgisiz" ? "hayir" : "belirsiz");
  const claimUnderstood = relevanceLabel === "ilgili"
    ? (stemOverlap >= 2 && nonTopicNormativeTokens.length >= 1 || isClarificationOrRevision ? "evet" : "kismi")
    : "belirsiz";

  let impactOnClaim = "belirsiz";
  if (isDuplicate || relevanceLabel === "ilgisiz") {
    impactOnClaim = "etkisiz";
  } else if (isSemanticCoherenceUncertain) {
    impactOnClaim = "belirsiz";
  } else if (effectiveMoveTags.includes("clarification")) {
    impactOnClaim = "gorus_netlesmesi";
  } else if (groundingSufficient && (effectiveMoveTags.includes("distinction") || effectiveMoveTags.includes("counterexample"))) {
    impactOnClaim = "iddianin_daralmasi";
  } else if (effectiveMoveTags.includes("reductio") && groundingSufficient) {
    impactOnClaim = "kismi_sarsma";
  } else if (relevanceLabel === "ilgili") {
    impactOnClaim = "belirsiz";
  }

  let sadeNote = "SADE: Değerlendirme için yeterli konu dayanağı oluşmadı.";
  if (isDuplicate) {
    sadeNote = "SADE: Önceki turdaki metin tekrarlandı; tekrar etmek yeni bir argüman dayanağı oluşturmaz.";
  } else if (isTopicStuffedNonsense) {
    sadeNote = "SADE: Metin konu sözcükleri içerse de karşı iddiaya yönelik anlamlı bir gerekçe veya ölçüt kurmuyor (ilgisiz).";
  } else if (isSemanticCoherenceUncertain) {
    sadeNote = "SADE: İfadenin karşı iddiayla kurduğu anlamsal bağ net değil; somut bir gerekçe veya ölçüt eklenmeli.";
  } else if (relevanceLabel === "ilgisiz") {
    sadeNote = "SADE: Yanıt mantık bağlaçları içerse de karşı iddianın konusuyla somut bağ kurmuyor (ilgisiz).";
  } else if (relevanceLabel === "yetersiz") {
    sadeNote = "SADE: Yanıt kısa veya belirsiz kaldı; karşı iddiaya yönelik somut bir gerekçe veya ayrım eklenebilir.";
  } else if (effectiveMoveTags.includes("clarification")) {
    sadeNote = "SADE: Sana atfedilen görüşü düzelterek tartışmanın zeminini netleştirdin.";
  } else if (effectiveMoveTags.includes("revision")) {
    sadeNote = "SADE: Karşı argüman ışığında kendi konumunu gerekçeli biçimde güncelledin.";
  } else if (effectiveMoveTags.includes("distinction") && effectiveMoveTags.includes("counterexample")) {
    sadeNote = "SADE: Konuyla ilgili hem kavramsal ayrım hem somut örnek sunarak iddianın kapsamını daralttın.";
  } else if (effectiveMoveTags.includes("distinction")) {
    sadeNote = "SADE: Karşı iddiada kavramsal bir ayrım çizerek kapsamı sınırlandırdın.";
  } else if (effectiveMoveTags.includes("counterexample")) {
    sadeNote = "SADE: İlgili bir karşı-örnek veya somut durumla iddianın genel geçerliliğini sınadın.";
  } else if (effectiveMoveTags.includes("justification")) {
    sadeNote = "SADE: İlgili bir gerekçe sundun; karşı tarafın temel varsayımı hâlâ sınanmaya açık.";
  } else {
    sadeNote = "SADE: Konuyla bağlantılı bir yanıt verdin; etkinin netleşmesi için daha açık bir ölçüt eklenebilir.";
  }

  const standingCounterClaim = relevanceLabel === "ilgisiz" || isDuplicate || isSemanticCoherenceUncertain
    ? "Karşı tarafın açılış itirazı bu turda anlamlı bir gerekçeyle karşılanmadığı için ayakta kalıyor."
    : "Filozofun genel felsefi geleneği çürütülmedi; yalnızca tartışılan somut sınır ve varsayım sınanıyor.";

  const assessment = {
    relevantToClaim,
    claimUnderstood,
    userContribution: {
      primaryUserMoveType,
      moveTypes: effectiveMoveTags,
      labelsTr: effectiveMoveLabels,
      summaryTr: effectiveMoveLabels.length
        ? effectiveMoveLabels.join(", ")
        : (relevanceLabel === "ilgisiz" ? "Konuyla bağlantısız veya anlamsal bağı belirsiz ifade" : "Belirgin bir hamle tespit edilemedi")
    },
    impactOnClaim,
    standingCounterClaim,
    sufficientEvidence: groundingSufficient,
    evidenceQuote: extractShortQuote(clean, 110)
  };

  return {
    relevanceLabel,
    isDuplicate,
    isSemanticCoherenceUncertain,
    domainDensity: Number(domainDensity.toFixed(3)),
    nonTopicNormativeCount: nonTopicNormativeTokens.length,
    groundingSufficient,
    userMoveType: primaryUserMoveType,
    moveTags: effectiveMoveTags,
    moveLabels: effectiveMoveLabels,
    candidateMoveTags,
    dialecticalActivityScore,
    moveScore: dialecticalActivityScore,
    isSubstantive: groundingSufficient,
    overlapCount: stemOverlap + clusterOverlap,
    stemOverlap,
    clusterOverlap,
    sadeNote,
    assessment,
    evaluatorComponent: "sade_arena_duel_referee",
    evaluatorVersion: ARENA_DUEL_REFEREE_VERSION
  };
}

export function createArenaDuelSession({
  duelId = "",
  philosopher,
  openingCritique,
  topic = "",
  userThesis = "",
  axioms = [],
  maxRounds = ARENA_DUEL_MAX_ROUNDS
} = {}) {
  const safePhil = {
    id: String(philosopher?.id || "socrates"),
    name: String(philosopher?.name || "Sokrates"),
    tradition: String(philosopher?.tradition || "Felsefi Gelenek"),
    stance: String(philosopher?.stance || "Eleştirel Sorgulama"),
    personaVersion: String(philosopher?.personaVersion || "persona-catalog-v1.0")
  };
  const resolvedDuelId = String(duelId || "").trim()
    || (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `duel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  return {
    duelId: resolvedDuelId,
    philosopher: safePhil,
    openingCritique: String(openingCritique || "").trim(),
    topic: String(topic || "").trim(),
    userThesis: String(userThesis || "").trim(),
    axioms: Array.isArray(axioms) ? axioms.slice(0, 8) : [],
    maxRounds: Math.max(1, Math.min(5, Number(maxRounds) || ARENA_DUEL_MAX_ROUNDS)),
    rounds: [],
    status: "active",
    verdict: null
  };
}

export function buildLocalDuelReply(session, userText) {
  const roundNum = (session?.rounds?.length || 0) + 1;
  const maxRounds = session?.maxRounds || ARENA_DUEL_MAX_ROUNDS;
  const phil = session?.philosopher || { name: "Sokrates", stance: "Sorgulayan Diyalektik", tradition: "Antik Yunan" };
  const lastPhilReply = session?.rounds?.length
    ? session.rounds[session.rounds.length - 1].philosopherReply
    : session?.openingCritique || "";
  const priorUserArguments = (session?.rounds || []).map(r => r.userArgument);

  const analysis = evaluateUserDuelMove(userText, {
    openingCritique: session?.openingCritique,
    topic: session?.topic,
    lastPhilosopherReply: lastPhilReply,
    axioms: session?.axioms,
    priorUserArguments
  });

  // Local fallback NEVER auto-concedes on irrelevant, duplicate, or semantically uncertain prose;
  // requires strong normative/domain density + substantive prior engagement.
  const hasNarrowConcessionBasis =
    analysis.relevanceLabel === "ilgili" &&
    !analysis.isDuplicate &&
    !analysis.isSemanticCoherenceUncertain &&
    analysis.groundingSufficient &&
    analysis.domainDensity >= 0.35 &&
    analysis.nonTopicNormativeCount >= 2 &&
    roundNum >= 2 &&
    (analysis.moveTags.includes("distinction") || analysis.moveTags.includes("counterexample")) &&
    analysis.stemOverlap >= 1;

  let philosopherReply = "";
  let philosopherConceded = false;
  let concededScope = "";
  let sadeMoveType = "probe_assumption";

  if (analysis.isDuplicate) {
    sadeMoveType = "ask_evidence";
    philosopherReply = `Önceki turda söylediğin ifadeyi neredeyse aynen tekrarladın; fakat sorduğum somut sınıra henüz yanıt vermedin. Bu itirazı yeni bir gerekçe veya somut bir durumla açabilir misin?`;
  } else if (analysis.isSemanticCoherenceUncertain || analysis.relevanceLabel === "ilgisiz") {
    sadeMoveType = "connect_prior_view";
    philosopherReply = `Kurduğun cümleler “${session?.topic || "bu mesele"}” üzerine yönelttiğim açılış itirazına yönelik açık bir gerekçe veya ölçüt sunmuyor. Tartışmayı ilerletebilmemiz için itiraz ettiğim noktaya doğrudan temas eden somut bir argüman kurabilir misin?`;
  } else if (analysis.relevanceLabel === "yetersiz") {
    sadeMoveType = "ask_evidence";
    philosopherReply = `Tepkini duydum, ancak ${phil.stance} açısından değerlendirebileceğim açık bir gerekçe veya ayrım henüz ortaya koymadın. Hangi somut koşulda benim itirazımın geçersiz kaldığını düşünüyorsun?`;
  } else if (analysis.moveTags.includes("clarification")) {
    sadeMoveType = "define_concept";
    philosopherReply = `Düzeltmeni dikkate alıyorum; söylemediğin daha güçlü bir iddiayı sana yüklemek istemem. Konumunu kendi çizdiğin bu dar sınır içinde ele aldığımda, asıl gerilim hâlâ şu noktada duruyor: bu sınır çatıştığında hangi ölçüt ağır basacak?`;
  } else if (analysis.moveTags.includes("revision")) {
    sadeMoveType = "edge_case";
    philosopherReply = `Görüşünü gerekçeyle güncellemen verimli bir adım. Şimdi bu yeni ve daha incelikli çerçeveyi en zor uç örnekte sınayalım: pratikte iki değer çarpıştığında hangisi öncelikli kalır?`;
  } else if (hasNarrowConcessionBasis && roundNum >= maxRounds) {
    philosopherConceded = true;
    sadeMoveType = "none";
    concededScope = "Kullanıcının çizdiği dar sınır ve somut güvence koşulu";
    philosopherReply = `Bu dar noktada hakkını teslim ediyorum: çizdiğin ayrım ve somut koşul, başlangıçtaki genel itirazımın bu özel durumda eksik kaldığını gösteriyor. Yine de ${phil.stance} geleneğimin temel ilkesi daha geniş düzlemde geçerliliğini koruyor; ayrılığımız bu iki ilkenin öncelik sırasında odaklanıyor.`;
  } else if (analysis.moveTags.includes("distinction")) {
    sadeMoveType = "define_concept";
    philosopherReply = `Çizdiğin kavramsal ayrım tartışmayı belirgin biçimde netleştirdi ve açılış itirazımın kapsamını daralttı. Ancak bu iki düzey gerçek hayatta çatıştığında, asgari sınırı hangi ölçüt belirleyecek?`;
  } else if (analysis.moveTags.includes("counterexample")) {
    sadeMoveType = "edge_case";
    philosopherReply = `Verdiğin somut örnek ${phil.stance} açısından üzerinde durulması gereken bir sınır durumu. Peki bu örnek yalnızca istisnai bir güvence mi gerektiriyor, yoksa temel ilkenin bütünüyle değişmesini mi?`;
  } else if (roundNum >= maxRounds) {
    sadeMoveType = "none";
    philosopherReply = `Son turda duruşunu savundun; ${phil.stance} açısından temel ayrılığımız açık kalıyor. Yine de tartışma boyunca hangi ölçütte ayrıştığımız belirginleşti.`;
  } else {
    sadeMoveType = "probe_assumption";
    philosopherReply = `Gerekçeni anladım, fakat bu varsayım en zor durumda nasıl korunacak? ${phil.stance} penceresinden baktığımda, asıl soru bu ilkenin istisna anında nasıl işleyeceği.`;
  }

  return {
    philosopherReply,
    philosopherConceded,
    concededScope,
    sadeMoveType,
    userMoveType: analysis.userMoveType,
    relevanceLabel: analysis.relevanceLabel,
    moveTags: analysis.moveTags,
    moveLabels: analysis.moveLabels,
    moveScore: analysis.dialecticalActivityScore,
    dialecticalActivityScore: analysis.dialecticalActivityScore,
    sadeNote: analysis.sadeNote,
    assessment: analysis.assessment,
    source: "local"
  };
}

export function computeArenaDuelVerdict(session) {
  const rounds = Array.isArray(session?.rounds) ? session.rounds : [];
  const philName = session?.philosopher?.name || "Filozof";
  const philTradition = session?.philosopher?.tradition || "felsefi geleneği";

  const relevantRounds = rounds.filter(r => r.relevanceLabel === "ilgili" && !r.isDuplicate);
  const groundedRounds = relevantRounds.filter(r => Boolean(r.groundingSufficient));
  const irrelevantOrDupRounds = rounds.filter(r => r.relevanceLabel === "ilgisiz" || r.isDuplicate);

  const avgActivityScore = rounds.length
    ? Math.round(rounds.reduce((sum, r) => sum + (Number(r.dialecticalActivityScore ?? r.moveScore) || 0), 0) / rounds.length)
    : 0;

  const concededRound = relevantRounds.find(r => Boolean(r.philosopherConceded)) || null;
  const conceded = Boolean(concededRound);

  const moveLabelMap = new Map(MOVE_PATTERNS.map(m => [m.id, m.labelTr]));
  const uniqueMoveIds = Array.from(new Set(relevantRounds.flatMap(r => r.moveTags || [])));
  const movesUsed = uniqueMoveIds.map(id => moveLabelMap.get(id)).filter(Boolean);

  const evidenceQuotes = groundedRounds
    .map(r => extractShortQuote(r.userArgument, 95))
    .filter(Boolean)
    .slice(0, 2);

  let outcome = "cozulemeyen_ayrilik";
  let badgeTr = "Açık Kalan Felsefi Ayrılık";
  let summaryTr = "";
  let concededScopeTr = "";
  let standingClaimTr = `${philName}'in ${philTradition} çerçevesindeki temel yaklaşımı bütünüyle çürütülmedi; yalnızca tartışılan özel sınır sınandı.`;
  let sufficientEvidence = groundedRounds.length >= 1;

  if (relevantRounds.length === 0 || (irrelevantOrDupRounds.length >= Math.ceil(rounds.length * 0.67) && groundedRounds.length === 0)) {
    outcome = "yetersiz_dayanak";
    badgeTr = "Yetersiz veya İlgisiz Dayanak";
    sufficientEvidence = false;
    summaryTr = `Bu düelloda ${philName}'in açılış itirazına doğrudan bağlı ve tekrarlanmayan yeterli argüman dayanağı oluşmadı. Bu nedenle hakem kesin bir üstünlük veya kazanım ilan etmiyor.`;
    standingClaimTr = `${philName}'in açılış itirazı doğrudan karşılanmadığı için ayakta kalıyor.`;
  } else if (conceded && groundedRounds.length >= 1) {
    outcome = "kismi_uzlasi";
    badgeTr = "Dar İddiada Kısmi Kabul";
    concededScopeTr = concededRound.concededScope
      || "Tartışmada öne sürdüğün dar sınır ve somut güvence noktası";
    summaryTr = `${philName}, tartışılan dar noktada (${concededScopeTr.toLocaleLowerCase("tr-TR")}) haklılık payı olduğunu kabul etti. Bu sonuç ${philName}'in bütün felsefesinin çürütüldüğü anlamına gelmez; yalnızca bu somut sınırda iddianın daraldığını gösterir.`;
  } else if (uniqueMoveIds.includes("revision") && groundedRounds.length >= 1) {
    outcome = "gerekceli_degisim";
    badgeTr = "Gerekçeli Görüş Güncellemesi";
    summaryTr = `${philName} ile yürütülen tartışma sonucunda kendi konumunu gerekçeli biçimde netleştirdin veya güncelledin. Diyalektik açıdan bu, açık fikirli ve tutarlı bir ilerlemedir.`;
  } else if (groundedRounds.length >= 2 && (uniqueMoveIds.includes("distinction") || uniqueMoveIds.includes("counterexample") || uniqueMoveIds.includes("clarification"))) {
    outcome = "kavramsal_aciklik";
    badgeTr = "Kavramsal Açıklık ve İddianın Daralması";
    summaryTr = `${philName} temel çizgisinden geri adım atmasa da ilgili ${movesUsed.slice(0, 2).join(" ve ").toLocaleLowerCase("tr-TR")} katkılarınla tartışmanın sınırlarını belirginleştirdin. İki yaklaşım arasındaki ayrım artık daha açık.`;
  } else {
    outcome = "cozulemeyen_ayrilik";
    badgeTr = "Açık Kalan Felsefi Ayrılık";
    summaryTr = `${philName} ile konuyla bağlantılı bir fikir alışverişi yürüttün; her iki taraf da kendi temel ölçütünü koruduğu için ayrılık açık kaldı. Daha somut bir karşı-örnek veya sınır ayrımı tartışmayı bir adım ileri taşıyabilir.`;
  }

  return {
    outcome,
    badgeTr,
    summaryTr,
    metricLabelTr: "Diyalektik Etkinlik (Mantıksal Doğruluk Ölçüsü Değildir)",
    dialecticalActivityScore: avgActivityScore,
    userPressureScore: avgActivityScore,
    philosopherConceded: conceded,
    concededScopeTr,
    standingClaimTr,
    sufficientEvidence,
    evidenceQuotes,
    movesUsed,
    relevantRoundCount: relevantRounds.length,
    totalRoundCount: rounds.length
  };
}

export function appendArenaDuelRound(session, {
  turnId = "",
  userArgument,
  philosopherReply,
  philosopherConceded = false,
  concededScope = "",
  sadeMoveType = "none",
  sadeNote = "",
  source = "local",
  modelVersion = null,
  promptVersion = null
}) {
  const priorRounds = Array.isArray(session?.rounds) ? session.rounds : [];
  const lastPhilReply = priorRounds.length
    ? priorRounds[priorRounds.length - 1].philosopherReply
    : session?.openingCritique || "";
  const priorUserArguments = priorRounds.map(r => r.userArgument);

  const analysis = evaluateUserDuelMove(userArgument, {
    openingCritique: session?.openingCritique,
    topic: session?.topic,
    lastPhilosopherReply: lastPhilReply,
    axioms: session?.axioms,
    priorUserArguments
  });

  const resolvedTurnId = String(turnId || "").trim()
    || (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${session?.duelId || "duel"}_r${priorRounds.length + 1}`);
  const parentTurnId = priorRounds.length ? priorRounds[priorRounds.length - 1].turnId : null;

  // Concession only counts as grounded if the user actually made a relevant, coherent, non-duplicate contribution.
  const effectiveConceded =
    Boolean(philosopherConceded) &&
    analysis.relevanceLabel === "ilgili" &&
    !analysis.isDuplicate &&
    !analysis.isSemanticCoherenceUncertain;

  const nextRound = {
    round: priorRounds.length + 1,
    turnId: resolvedTurnId,
    parentTurnId,
    userArgument: String(userArgument || "").trim(),
    philosopherReply: String(philosopherReply || "").trim(),
    philosopherConceded: effectiveConceded,
    rawPhilosopherConceded: Boolean(philosopherConceded),
    concededScope: effectiveConceded ? String(concededScope || "").trim() : "",
    userMoveType: analysis.userMoveType,
    sadeMoveType: SADE_MOVE_TYPES.includes(sadeMoveType) ? sadeMoveType : "none",
    relevanceLabel: analysis.relevanceLabel,
    isDuplicate: analysis.isDuplicate,
    groundingSufficient: analysis.groundingSufficient,
    moveTags: analysis.moveTags,
    moveLabels: analysis.moveLabels,
    moveScore: analysis.dialecticalActivityScore,
    dialecticalActivityScore: analysis.dialecticalActivityScore,
    assessment: analysis.assessment,
    sadeNote: String(sadeNote || analysis.sadeNote).trim(),
    source: source === "gemini" ? "gemini" : "local",
    modelVersion: modelVersion || null,
    promptVersion: promptVersion || null,
    userFeedback: null,
    feedbackId: `fb_${resolvedTurnId}`,
    feedbackReason: null,
    feedbackDraftReason: "",
    feedbackCreatedAt: null,
    feedbackUpdatedAt: null,
    feedbackStatus: null
  };

  const nextRounds = [...priorRounds, nextRound];
  const isFinished = nextRound.philosopherConceded || nextRounds.length >= (session?.maxRounds || ARENA_DUEL_MAX_ROUNDS);
  const nextSession = {
    ...session,
    rounds: nextRounds,
    status: isFinished ? "finished" : "active"
  };

  if (isFinished) {
    nextSession.verdict = computeArenaDuelVerdict(nextSession);
  }
  return nextSession;
}
