// =============================================================================
// SOCRATEST — TEXT-GROUNDED LOCAL CUSTOM ANSWER ANALYSIS (Sprint 21 — A6)
// Pure deterministic heuristic extractor with Turkish negation & boundary guards
// =============================================================================

const FREE_WILL_TERM_RE = /(mutlak\s+özgür|özgür\s+irade|kendi\s+seçimlerinin\s+faili|tamamen\s+özgür)/i;
const NEGATION_NEAR_FREE_WILL_RE = /(?:özgür\s+irade(?:ye|yi|nin|si|m)?\s+(?:de\s+|da\s+)?(?:inanmıyorum|inanmam|yok|yoktur|değil|redded|kabul\s+etm|katılmıyorum|olmadığını|mümkün\s+değil|yanılsama|bir\s+yanılsama|inanmıyoruz))|(?:(?:hiç|asla)\s+özgür\s+irade)/i;

// Pure rationalism ("mind_over_senses") requires explicit rationalist/a-priori phrasing,
// NOT merely asking for evidence ("kanıt") or causal linkage.
const PURE_RATIONALISM_RE = /(?<![a-zçğıöşü])(?:saf\s+ak[ıi]l|ak[ıi]lc[ıi](?:l[ıi]k)?|a\s+priori|tümdengelim|duyular(?:dan|\s+ötesinde)\s+bağımsız)(?![a-zçğıöşü])/iu;

const EMPIRICAL_EVIDENCE_RE = /(?<![a-zçğıöşü])(?:deney(?:im)?|gözlem|somut|hisset|pratik|duyular|olgusal\s+kanıt)(?![a-zçğıöşü])/iu;

export function analyzeLocalCustomAnswer(text) {
  const lower = String(text || "").normalize("NFC").toLocaleLowerCase("tr-TR");
  const effects = { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 };
  const axioms = [];
  const addAx = (k) => { if (!axioms.includes(k)) axioms.push(k); };

  if (PURE_RATIONALISM_RE.test(lower)) {
    effects.epistemology += 18;
    addAx("mind_over_senses");
  }
  if (EMPIRICAL_EVIDENCE_RE.test(lower)) {
    effects.epistemology -= 16;
    addAx("senses_anchor_truth");
  }
  if (/(?<![a-zçğıöşü])(?:ilke|ödev|vicdan|dürüst|adalet|onur|ahlak)/u.test(lower)) {
    effects.ethics += 20;
    addAx("universal_moral_law");
  }
  const isConsequenceResponsibilityOnly = /sonuc(?:u|una|unu|lar[ıi]na|lar[ıi]n[ıi])\s+katlan/.test(lower);
  if ((!isConsequenceResponsibilityOnly && /(?<![a-zçğıöşü])sonuç(?:lar[ıi])?(?![a-zçğıöşü]).*(?:meşru|önemli|belirler|haklı|yeter)/u.test(lower)) || /(?<![a-zçğıöşü])(?:fayda|yarar|zarar|acı|mutlu|huzur|çoğunluğun)/u.test(lower)) {
    effects.ethics -= 18;
    addAx("outcome_justifies_means");
  }

  // Negation-aware free will / agency extraction (A6)
  if (NEGATION_NEAR_FREE_WILL_RE.test(lower)) {
    effects.agency -= 18;
    addAx("causal_determinism");
  } else if (FREE_WILL_TERM_RE.test(lower)) {
    effects.agency += 20;
    addAx("radical_freedom");
  } else if (/(?<![a-zçğıöşü])(?:özgür|irade|özerk)/u.test(lower) && !/(?:özgür|irade)\s+(?:değil|yok|yoktur|inanmıyorum)/.test(lower)) {
    effects.agency += 12;
    addAx("individual_autonomy");
  }

  // Causal determinism: do NOT trigger on "nedensel bağlantı" when talking about evidence alone unless determinism/fate/necessity is stated
  if (/(?<![a-zçğıöşü])(?:kader|determiniz|belirlen(?:im|miş|ir)|geçmiş\s+neden|zorunlu\s+neden|nedensel\s+belirlen)/u.test(lower)) {
    effects.agency -= 18;
    addAx("causal_determinism");
  }

  if (/(?<![a-zçğıöşü])(?:toplum|ortak|yasa|düzen|barış|insanlık)/u.test(lower)) {
    effects.society += 18;
    addAx("collective_priority");
  }
  if (/(?<![a-zçğıöşü])(?:birey|özerk|itiraz|isyan|bağımsız)/u.test(lower)) {
    effects.society -= 16;
    addAx("individual_autonomy");
  }
  if (/(?<![a-zçğıöşü])(?:hakikat|gerçek|evrensel|amaç|doğa|öz(?:ü|ün|de)?(?![a-zçğıöşü]))/u.test(lower)) {
    effects.ontology += 16;
    effects.meaning += 14;
    addAx("intrinsic_purpose");
  }
  if (/(?<![a-zçğıöşü])(?:yarat|inşa|uydur|göreli|yorum|etiket)/u.test(lower)) {
    effects.ontology -= 16;
    effects.meaning -= 16;
    addAx("constructed_meaning");
  }
  if (/(?<![a-zçğıöşü])(?:kuşku|şüphe|sorgula|belirsiz)/u.test(lower)) {
    effects.epistemology += 8;
    addAx("skeptical_humility");
  }

  const rankedAxes = Object.keys(effects)
    .filter(k => effects[k] !== 0)
    .sort((a, b) => Math.abs(effects[b]) - Math.abs(effects[a]));
  if (rankedAxes.length > 3) {
    const keep = new Set(rankedAxes.slice(0, 3));
    Object.keys(effects).forEach(k => { if (!keep.has(k)) effects[k] = 0; });
  }
  return { effects, axioms: axioms.slice(0, 2) };
}
