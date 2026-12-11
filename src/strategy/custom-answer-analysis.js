// =============================================================================
// SOCRATEST — TEXT-GROUNDED LOCAL CUSTOM ANSWER ANALYSIS (Sprint 21 → 21.3)
// Pure deterministic heuristic extractor with clause-level Turkish negation
// guards so negated or unsupported concepts are never assigned affirmatively.
// =============================================================================

const FREE_WILL_TERM_RE = /(mutlak\s+özgür|özgür\s+irade|kendi\s+seçimlerinin\s+faili|tamamen\s+özgür)/i;

// Pure rationalism ("mind_over_senses") requires explicit rationalist/a-priori phrasing,
// NOT merely asking for evidence ("kanıt") or causal linkage, and NOT when negated.
const PURE_RATIONALISM_RE = /(?<![a-zçğıöşü])(?:saf\s+ak[ıi]l|ak[ıi]lc[ıi](?:l[ıi]k)?|a\s+priori|tümdengelim|duyular(?:dan|\s+ötesinde)\s+bağımsız)(?![a-zçğıöşü])/iu;

const EMPIRICAL_EVIDENCE_RE = /(?<![a-zçğıöşü])(?:deney(?:im)?|gözlem|somut|hisset|pratik|duyular|olgusal\s+kanıt)(?![a-zçğıöşü])/iu;

const CLAUSE_SPLIT_RE = /[.!?;\n]+|(?<![a-zçğıöşü])(?:ama|fakat|ancak|lakin|oysa|halbuki|yoksa)(?![a-zçğıöşü])/iu;

const CLAUSE_NEGATION_WORD_RE = /(?<![a-zçğıöşü])(?:değil(?:dir|im|iz)?|yok(?:tur)?|hiç(?:bir)?|asla|redded\w*|katılm\w*|inanm\w*|kabul\s+etm\w*|yanılsama|saçma|imkânsız|imkansız|mümkün\s+değil|geçersiz|yetersiz|olmadığ\w*|olmayan|olmadan|tek\s+başına\s+.*(?:yetmez|vermez|sağlamaz|olmaz|kuramaz|açıklamaz|değil))(?![a-zçğıöşü])/iu;

const CLAUSE_NEG_VERB_RE = /(?<![a-zçğıöşü])(?!namaz|yılmaz|korkmaz|durmaz|sönmez|tamam|imam|hamam)[a-zçğıöşü]{2,}(?:m[ıiuü]yor(?:um|sun|uz|sunuz|lar)?|m[ae]z(?:sin|siniz|ler)?|m[ae]d[ıiuü](?:m|n|k|n[ıiuü]z|lar)?|m[ae]y[ae]c[ae][kğ][ıiuü]?m?)(?![a-zçğıöşü])/iu;

const CLAUSE_NEG_1SG_RE = /(?<![a-zçğıöşü])(?:inan|katıl|bul|san|tanı|bil|gör|et|ver|de|iste|savun|onayla|destekle|say|yap)m[ae]m(?![a-zçğıöşü])/iu;

const NECESSITY_DOUBLE_NEG_RE = /(?<![a-zçğıöşü])olmadan(?![a-zçğıöşü]).*(?:m[ae]z|imk[aâ]ns[ıi]z|mümkün\s+değil|olmaz|yoktur|kurulamaz|sağlanamaz|ulaşılamaz)/iu;

function clauseHasNegation(clause) {
  // Turkish double negation "X olmadan Y kurulamaz/mümkün değil" is an affirmative necessity statement for X.
  if (NECESSITY_DOUBLE_NEG_RE.test(clause)) return false;
  return (
    CLAUSE_NEGATION_WORD_RE.test(clause) ||
    CLAUSE_NEG_VERB_RE.test(clause) ||
    CLAUSE_NEG_1SG_RE.test(clause)
  );
}

/**
 * Evaluates whether a concept regex appears affirmatively or negated in its clause.
 * Returns { matched, affirmative, negated }.
 */
function matchConceptPolarity(lowerText, conceptRe) {
  const clauses = String(lowerText || "").split(CLAUSE_SPLIT_RE).map(c => c.trim()).filter(Boolean);
  let matched = false;
  let affirmative = false;
  let negated = false;
  for (const clause of clauses) {
    if (!conceptRe.test(clause)) continue;
    matched = true;
    if (clauseHasNegation(clause)) {
      negated = true;
    } else {
      affirmative = true;
    }
  }
  return { matched, affirmative, negated };
}

export function analyzeLocalCustomAnswer(text) {
  const lower = String(text || "").normalize("NFC").toLocaleLowerCase("tr-TR");
  const effects = { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 };
  const axioms = [];
  const addAx = (k) => { if (!axioms.includes(k)) axioms.push(k); };

  const rat = matchConceptPolarity(lower, PURE_RATIONALISM_RE);
  if (rat.affirmative) {
    effects.epistemology += 18;
    addAx("mind_over_senses");
  }

  const emp = matchConceptPolarity(lower, EMPIRICAL_EVIDENCE_RE);
  if (emp.affirmative) {
    effects.epistemology -= 16;
    addAx("senses_anchor_truth");
  }

  const deont = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:ilke|ödev|vicdan|dürüst|adalet|onur|ahlak)/u);
  if (deont.affirmative) {
    effects.ethics += 20;
    addAx("universal_moral_law");
  }

  const isConsequenceResponsibilityOnly = /sonuc(?:u|una|unu|lar[ıi]na|lar[ıi]n[ıi])\s+katlan/.test(lower);
  const conseqRe = /(?<![a-zçğıöşü])(?:fayda|yarar|zarar|acı|mutlu|huzur|çoğunluğun)/u;
  const conseq = matchConceptPolarity(lower, conseqRe);
  if ((!isConsequenceResponsibilityOnly && /(?<![a-zçğıöşü])sonuç(?:lar[ıi])?(?![a-zçğıöşü]).*(?:meşru|önemli|belirler|haklı|yeter)/u.test(lower) && !clauseHasNegation(lower)) || conseq.affirmative) {
    effects.ethics -= 18;
    addAx("outcome_justifies_means");
  }

  // Generalized clause-level negation-aware free will / agency extraction (Sprint 21.3 — Priority 3)
  const fw = matchConceptPolarity(lower, FREE_WILL_TERM_RE);
  const genericAutonomy = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:özgür|irade|özerk)/u);
  if (fw.negated) {
    effects.agency -= 18;
    addAx("causal_determinism");
  } else if (fw.affirmative) {
    effects.agency += 20;
    addAx("radical_freedom");
  } else if (genericAutonomy.affirmative && !genericAutonomy.negated) {
    effects.agency += 12;
    addAx("individual_autonomy");
  }

  // Causal determinism: do NOT trigger on "nedensel bağlantı" when talking about evidence alone unless determinism/fate/necessity is stated
  const det = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:kader|determiniz|belirlen(?:im|miş|ir)|geçmiş\s+neden|zorunlu\s+neden|nedensel\s+belirlen)/u);
  if (det.affirmative) {
    effects.agency -= 18;
    addAx("causal_determinism");
  }

  const coll = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:toplum|ortak|yasa|düzen|barış|insanlık)/u);
  if (coll.affirmative) {
    effects.society += 18;
    addAx("collective_priority");
  }

  const ind = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:birey|özerk|itiraz|isyan|bağımsız)/u);
  if (ind.affirmative) {
    effects.society -= 16;
    addAx("individual_autonomy");
  }

  const onto = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:hakikat|gerçek|evrensel|amaç|doğa|öz(?:ü|ün|de)?(?![a-zçğıöşü]))/u);
  if (onto.affirmative) {
    effects.ontology += 16;
    effects.meaning += 14;
    addAx("intrinsic_purpose");
  }

  const constr = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:yarat|inşa|uydur|göreli|yorum|etiket)/u);
  if (constr.affirmative) {
    effects.ontology -= 16;
    effects.meaning -= 16;
    addAx("constructed_meaning");
  }

  const skep = matchConceptPolarity(lower, /(?<![a-zçğıöşü])(?:kuşku|şüphe|sorgula|belirsiz)/u);
  if (skep.affirmative) {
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
