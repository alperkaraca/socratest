/**
 * Socratest Sprint 07 (v7.0.0) — Philosophical Ontology & Knowledge Graph (§10–§12, §38)
 *
 * Connects 44 philosophical concepts, 16 philosophers, philosophical schools,
 * and 28 primary works/academic sources with 165+ typed, directed,
 * provenance-tracked relationships.
 *
 * Strict invariants:
 * - Curated relationships are explicitly separated from inferred graph paths.
 * - `related_to` and `associated_with` NEVER imply transitive logical entailment.
 * - No private user data can enter this public knowledge graph.
 */

import {
  ONTOLOGY_SCHEMA_VERSION,
  RELATION_TYPES,
  validateConceptNode,
  validateOntologyRelation,
  deduplicateRelations
} from "./ontology-model.js";
import { PHILOSOPHICAL_CONCEPTS, CONCEPT_BY_ID, CONCEPT_FAMILIES } from "./concept-registry.js";
import { PHILOSOPHERS_CATALOG, SOURCE_REGISTRY } from "../knowledge/source-registry.js";
import { normalizeTurkishText, stemTurkishToken } from "../knowledge/knowledge-model.js";

const rel = (sourceId, relationType, targetId, sourceIds, opts = {}) => ({
  sourceId,
  relationType,
  targetId,
  sourceType: opts.sourceType || undefined,
  targetType: opts.targetType || undefined,
  provenance: {
    origin: "curated",
    sourceIds: Array.isArray(sourceIds) ? sourceIds : [sourceIds],
    disputed: Boolean(opts.disputed),
    noteTr: opts.noteTr || null
  }
});

/**
 * Curated typed philosophical relationships (concept-to-concept, philosopher-to-concept,
 * concept-to-work, historical influence, conceptual distinctions, and philosophical oppositions).
 */
const RAW_ONTOLOGY_RELATIONS = [
  // --- Epistemology hierarchy & distinctions ---
  rel("knowledge", "broader_than", "belief", ["src_plato_republic", "src_sep_epistemology"]),
  rel("knowledge", "presupposes", "truth", ["src_plato_republic", "src_sep_epistemology"]),
  rel("knowledge", "presupposes", "justification", ["src_plato_republic", "src_sep_epistemology"]),
  rel("knowledge", "distinguishes_from", "belief", ["src_plato_republic"], { noteTr: "Episteme (gerekçeli bilgi) ile doxa (sanı) ayrılır." }),
  rel("certainty", "narrower_than", "knowledge", ["src_descartes_meditations", "src_sep_epistemology"]),
  rel("skepticism", "challenges", "certainty", ["src_descartes_meditations", "src_hume_enquiry"]),
  rel("skepticism", "challenges", "knowledge", ["src_hume_enquiry", "src_plato_apology"]),
  rel("rationalism", "is_a", "knowledge", ["src_descartes_meditations", "src_spinoza_ethics"]),
  rel("empiricism", "is_a", "knowledge", ["src_hume_enquiry", "src_hume_treatise"]),
  rel("rationalism", "opposes", "empiricism", ["src_descartes_meditations", "src_hume_enquiry"], { disputed: true, noteTr: "Bilginin birincil kaynağı konusunda temel epistemolojik ayrım." }),
  rel("rationalism", "alternative_to", "empiricism", ["src_sep_epistemology"]),
  rel("truth", "distinguishes_from", "honesty", ["src_aristotle_nicomachean", "src_kant_groundwork"], { noteTr: "Önermesel doğruluk ile doğru sözlülük erdemi ayrıdır." }),
  rel("justification", "supports", "knowledge", ["src_sep_epistemology"]),
  rel("empiricism", "challenges", "causality", ["src_hume_enquiry"], { noteTr: "Hume zorunlu nedensel bağın doğrudan gözlemlenemediğini savunur." }),
  rel("certainty", "related_to", "rationalism", ["src_descartes_meditations"]),
  rel("skepticism", "related_to", "empiricism", ["src_hume_enquiry"]),
  rel("truth", "related_to", "reality", ["src_plato_republic", "src_aristotle_nicomachean"]),

  // --- Ethics hierarchy, tensions & distinctions ---
  rel("duty", "narrower_than", "moral_obligation", ["src_kant_groundwork"]),
  rel("duty", "opposes", "consequences", ["src_kant_groundwork", "src_mill_utilitarianism"], { disputed: true, noteTr: "Deontolojik ödev etiği ile sonuççu faydacılık arasındaki temel gerilim." }),
  rel("duty", "alternative_to", "consequences", ["src_kant_groundwork", "src_mill_utilitarianism"]),
  rel("virtue", "alternative_to", "duty", ["src_aristotle_nicomachean", "src_kant_groundwork"]),
  rel("virtue", "alternative_to", "consequences", ["src_aristotle_nicomachean", "src_mill_utilitarianism"]),
  rel("duty", "presupposes", "autonomy", ["src_kant_groundwork", "src_kant_cpr"]),
  rel("duty", "presupposes", "intention", ["src_kant_groundwork"]),
  rel("consequences", "associated_with", "harm", ["src_bentham_principles", "src_mill_utilitarianism"]),
  rel("honesty", "is_a", "virtue", ["src_aristotle_nicomachean"]),
  rel("honesty", "related_to", "duty", ["src_kant_groundwork"]),
  rel("harm", "qualifies", "honesty", ["src_mill_utilitarianism"], { disputed: true, noteTr: "Zarar önleme istisnası mutlak doğru sözlülük ilkesini sınırlandırabilir." }),
  rel("justice", "is_a", "virtue", ["src_plato_republic", "src_aristotle_nicomachean"]),
  rel("justice", "related_to", "equality", ["src_aristotle_nicomachean", "src_mill_utilitarianism"]),
  rel("justice", "related_to", "rights", ["src_mill_utilitarianism", "src_kant_groundwork"]),
  rel("moral_relativism", "challenges", "moral_obligation", ["src_nietzsche_genealogy", "src_sep_ethics"]),
  rel("moral_relativism", "opposes", "duty", ["src_kant_groundwork", "src_sep_ethics"]),
  rel("responsibility", "presupposes", "choice", ["src_aristotle_nicomachean", "src_sartre_existentialism"]),
  rel("responsibility", "broader_than", "collective_responsibility", ["src_arendt_eichmann"]),
  rel("intention", "distinguishes_from", "consequences", ["src_kant_groundwork", "src_mill_utilitarianism"]),
  rel("harm_principle", "narrower_than", "harm", ["src_mill_on_liberty"]),

  // --- Agency & Free Will distinctions (§10 critical distinction) ---
  rel("free_will", "distinguishes_from", "liberty", ["src_mill_on_liberty", "src_sep_free_will"], { noteTr: "Metafizik özgür irade ile siyasal özgürlük birbirinden ayrıdır." }),
  rel("free_will", "distinguishes_from", "autonomy", ["src_kant_groundwork", "src_sep_free_will"], { noteTr: "Metafizik özgür irade ile Kantçı ahlaki özerklik aynı değildir." }),
  rel("liberty", "distinguishes_from", "autonomy", ["src_kant_groundwork", "src_mill_on_liberty"], { noteTr: "Siyasal engellenmeme (liberty) ile ahlaki öz-yönetim (autonomy) ayrılır." }),
  rel("determinism", "challenges", "free_will", ["src_spinoza_ethics", "src_sep_free_will"]),
  rel("determinism", "presupposes", "causality", ["src_spinoza_ethics", "src_hume_enquiry"]),
  rel("compatibilism", "opposes", "incompatibilism", ["src_hume_enquiry", "src_sep_free_will"], { disputed: true }),
  rel("compatibilism", "alternative_to", "incompatibilism", ["src_sep_free_will"]),
  rel("compatibilism", "qualifies", "determinism", ["src_hume_enquiry", "src_sep_free_will"], { noteTr: "Belirlenimciliğin ahlaki sorumluluğu zorunlu olarak ortadan kaldırmadığını savunur." }),
  rel("compatibilism", "supports", "responsibility", ["src_hume_enquiry", "src_sep_free_will"]),
  rel("incompatibilism", "challenges", "compatibilism", ["src_sep_free_will"]),
  rel("choice", "narrower_than", "free_will", ["src_aristotle_nicomachean", "src_sartre_existentialism"]),
  rel("autonomy", "supports", "responsibility", ["src_kant_groundwork", "src_epictetus_enchiridion"]),

  // --- Ontology & Metaphysics ---
  rel("being", "broader_than", "reality", ["src_plato_republic", "src_spinoza_ethics"]),
  rel("being", "broader_than", "substance", ["src_spinoza_ethics", "src_descartes_meditations"]),
  rel("being", "broader_than", "human_existence", ["src_sartre_being_nothingness"]),
  rel("consciousness", "related_to", "identity", ["src_descartes_meditations", "src_hume_treatise"]),
  rel("consciousness", "related_to", "being", ["src_sartre_being_nothingness"]),
  rel("causality", "related_to", "reality", ["src_hume_enquiry", "src_spinoza_ethics"]),
  rel("identity", "distinguishes_from", "substance", ["src_hume_treatise"], { noteTr: "Hume değişmez bir benlik tözü yerine algılar demeti görüşünü savunur." }),
  rel("reality", "distinguishes_from", "belief", ["src_plato_republic", "src_descartes_meditations"]),

  // --- Social & Political Philosophy ---
  rel("harm_principle", "qualifies", "liberty", ["src_mill_on_liberty"], { noteTr: "Mill özgürlüğün meşru müdahale sınırını başkasına zarar ilkesiyle çizer." }),
  rel("harm_principle", "qualifies", "authority", ["src_mill_on_liberty"]),
  rel("liberty", "related_to", "rights", ["src_mill_on_liberty", "src_arendt_human_condition"]),
  rel("liberty", "related_to", "equality", ["src_aristotle_politics", "src_mill_on_liberty"]),
  rel("authority", "challenges", "liberty", ["src_mill_on_liberty", "src_arendt_eichmann"]),
  rel("social_contract", "supports", "authority", ["src_sep_political"]),
  rel("social_contract", "related_to", "justice", ["src_plato_republic", "src_sep_political"]),
  rel("public_sphere", "supports", "liberty", ["src_arendt_human_condition"]),
  rel("collective_responsibility", "distinguishes_from", "responsibility", ["src_arendt_eichmann"], { noteTr: "Arendt bireysel suçluluk ile kolektif siyasal sorumluluğu ayırır." }),
  rel("collective_responsibility", "related_to", "public_sphere", ["src_arendt_human_condition", "src_arendt_eichmann"]),
  rel("rights", "supports", "equality", ["src_mill_utilitarianism", "src_kant_groundwork"]),

  // --- Existential Philosophy ---
  rel("authenticity", "opposes", "bad_faith", ["src_sartre_being_nothingness"]),
  rel("bad_faith", "challenges", "responsibility", ["src_sartre_being_nothingness"]),
  rel("human_existence", "related_to", "meaning", ["src_sartre_existentialism", "src_nietzsche_bge"]),
  rel("human_existence", "presupposes", "choice", ["src_sartre_existentialism"]),
  rel("absurdity", "challenges", "meaning", ["src_sartre_existentialism", "src_nietzsche_bge"]),
  rel("mortality", "related_to", "meaning", ["src_epicurus_menoeceus", "src_marcus_meditations", "src_plato_apology"]),
  rel("authenticity", "related_to", "autonomy", ["src_sartre_existentialism", "src_nietzsche_bge"]),

  // --- Philosopher <-> Concept relations (defended_by, developed_by, criticized_by, associated_with) ---
  rel("skepticism", "associated_with", "socrates", ["src_plato_apology"]),
  rel("virtue", "defended_by", "socrates", ["src_plato_apology", "src_plato_euthyphro"]),
  rel("knowledge", "associated_with", "socrates", ["src_plato_apology"]),
  rel("justice", "defended_by", "plato", ["src_plato_republic"]),
  rel("knowledge", "developed_by", "plato", ["src_plato_republic"]),
  rel("reality", "developed_by", "plato", ["src_plato_republic"]),
  rel("virtue", "developed_by", "aristotle", ["src_aristotle_nicomachean"]),
  rel("justice", "developed_by", "aristotle", ["src_aristotle_nicomachean", "src_aristotle_politics"]),
  rel("choice", "developed_by", "aristotle", ["src_aristotle_nicomachean"]),
  rel("public_sphere", "associated_with", "aristotle", ["src_aristotle_politics"]),
  rel("mortality", "discussed_in", "src_epicurus_menoeceus", ["src_epicurus_menoeceus"]),
  rel("meaning", "defended_by", "epicurus", ["src_epicurus_menoeceus"]),
  rel("harm", "associated_with", "epicurus", ["src_epicurus_menoeceus"]),
  rel("autonomy", "defended_by", "epictetus", ["src_epictetus_enchiridion"]),
  rel("responsibility", "defended_by", "epictetus", ["src_epictetus_enchiridion"]),
  rel("virtue", "defended_by", "epictetus", ["src_epictetus_enchiridion"]),
  rel("duty", "defended_by", "marcus_aurelius", ["src_marcus_meditations"]),
  rel("mortality", "associated_with", "marcus_aurelius", ["src_marcus_meditations"]),
  rel("virtue", "defended_by", "marcus_aurelius", ["src_marcus_meditations"]),
  rel("justice", "defended_by", "farabi", ["src_farabi_virtuous_city"]),
  rel("social_contract", "associated_with", "farabi", ["src_farabi_virtuous_city"]),
  rel("knowledge", "defended_by", "farabi", ["src_farabi_virtuous_city"]),
  rel("rationalism", "developed_by", "descartes", ["src_descartes_meditations"]),
  rel("certainty", "defended_by", "descartes", ["src_descartes_meditations"]),
  rel("consciousness", "developed_by", "descartes", ["src_descartes_meditations"]),
  rel("skepticism", "associated_with", "descartes", ["src_descartes_meditations"]),
  rel("determinism", "defended_by", "spinoza", ["src_spinoza_ethics"]),
  rel("substance", "developed_by", "spinoza", ["src_spinoza_ethics"]),
  rel("rationalism", "defended_by", "spinoza", ["src_spinoza_ethics"]),
  rel("free_will", "criticized_by", "spinoza", ["src_spinoza_ethics"], { noteTr: "Spinoza nedensiz özgür irade yanılsamasını eleştirir." }),
  rel("empiricism", "developed_by", "hume", ["src_hume_enquiry", "src_hume_treatise"]),
  rel("compatibilism", "defended_by", "hume", ["src_hume_enquiry"]),
  rel("causality", "criticized_by", "hume", ["src_hume_enquiry"]),
  rel("rationalism", "criticized_by", "hume", ["src_hume_enquiry"]),
  rel("duty", "developed_by", "kant", ["src_kant_groundwork", "src_kant_cpr"]),
  rel("autonomy", "developed_by", "kant", ["src_kant_groundwork", "src_kant_cpr"]),
  rel("intention", "defended_by", "kant", ["src_kant_groundwork"]),
  rel("honesty", "defended_by", "kant", ["src_kant_groundwork"]),
  rel("consequences", "criticized_by", "kant", ["src_kant_groundwork"]),
  rel("consequences", "developed_by", "bentham", ["src_bentham_principles"]),
  rel("harm", "associated_with", "bentham", ["src_bentham_principles"]),
  rel("consequences", "defended_by", "mill", ["src_mill_utilitarianism"]),
  rel("liberty", "defended_by", "mill", ["src_mill_on_liberty"]),
  rel("harm_principle", "developed_by", "mill", ["src_mill_on_liberty"]),
  rel("rights", "defended_by", "mill", ["src_mill_utilitarianism", "src_mill_on_liberty"]),
  rel("moral_relativism", "associated_with", "nietzsche", ["src_nietzsche_genealogy", "src_nietzsche_bge"], { disputed: true, noteTr: "Nietzsche'nin ahlak eleştirisinin görecelik olup olmadığı literatürde tartışmalıdır." }),
  rel("truth", "criticized_by", "nietzsche", ["src_nietzsche_bge"], { disputed: true, noteTr: "Dogmatik mutlak hakikat iddialarını perspektivizm açısından sorgular." }),
  rel("duty", "criticized_by", "nietzsche", ["src_nietzsche_genealogy"]),
  rel("authenticity", "associated_with", "nietzsche", ["src_nietzsche_bge"]),
  rel("free_will", "defended_by", "sartre", ["src_sartre_being_nothingness", "src_sartre_existentialism"]),
  rel("responsibility", "defended_by", "sartre", ["src_sartre_existentialism"]),
  rel("authenticity", "developed_by", "sartre", ["src_sartre_being_nothingness", "src_sartre_existentialism"]),
  rel("bad_faith", "developed_by", "sartre", ["src_sartre_being_nothingness"]),
  rel("human_existence", "developed_by", "sartre", ["src_sartre_existentialism"]),
  rel("determinism", "criticized_by", "sartre", ["src_sartre_being_nothingness"]),
  rel("public_sphere", "developed_by", "hannah_arendt", ["src_arendt_human_condition"]),
  rel("collective_responsibility", "developed_by", "hannah_arendt", ["src_arendt_eichmann"]),
  rel("authority", "criticized_by", "hannah_arendt", ["src_arendt_eichmann"]),
  rel("liberty", "defended_by", "hannah_arendt", ["src_arendt_human_condition"]),

  // --- Concept <-> Primary Work (discussed_in) ---
  rel("skepticism", "discussed_in", "src_plato_apology", ["src_plato_apology"]),
  rel("virtue", "discussed_in", "src_plato_euthyphro", ["src_plato_euthyphro"]),
  rel("justice", "discussed_in", "src_plato_republic", ["src_plato_republic"]),
  rel("knowledge", "discussed_in", "src_plato_republic", ["src_plato_republic"]),
  rel("virtue", "discussed_in", "src_aristotle_nicomachean", ["src_aristotle_nicomachean"]),
  rel("justice", "discussed_in", "src_aristotle_nicomachean", ["src_aristotle_nicomachean"]),
  rel("equality", "discussed_in", "src_aristotle_politics", ["src_aristotle_politics"]),
  rel("autonomy", "discussed_in", "src_epictetus_enchiridion", ["src_epictetus_enchiridion"]),
  rel("duty", "discussed_in", "src_marcus_meditations", ["src_marcus_meditations"]),
  rel("justice", "discussed_in", "src_farabi_virtuous_city", ["src_farabi_virtuous_city"]),
  rel("certainty", "discussed_in", "src_descartes_meditations", ["src_descartes_meditations"]),
  rel("consciousness", "discussed_in", "src_descartes_meditations", ["src_descartes_meditations"]),
  rel("determinism", "discussed_in", "src_spinoza_ethics", ["src_spinoza_ethics"]),
  rel("substance", "discussed_in", "src_spinoza_ethics", ["src_spinoza_ethics"]),
  rel("causality", "discussed_in", "src_hume_enquiry", ["src_hume_enquiry"]),
  rel("compatibilism", "discussed_in", "src_hume_enquiry", ["src_hume_enquiry"]),
  rel("moral_obligation", "discussed_in", "src_hume_treatise", ["src_hume_treatise"]),
  rel("identity", "discussed_in", "src_hume_treatise", ["src_hume_treatise"]),
  rel("duty", "discussed_in", "src_kant_groundwork", ["src_kant_groundwork"]),
  rel("autonomy", "discussed_in", "src_kant_groundwork", ["src_kant_groundwork"]),
  rel("consequences", "discussed_in", "src_bentham_principles", ["src_bentham_principles"]),
  rel("liberty", "discussed_in", "src_mill_on_liberty", ["src_mill_on_liberty"]),
  rel("harm_principle", "discussed_in", "src_mill_on_liberty", ["src_mill_on_liberty"]),
  rel("consequences", "discussed_in", "src_mill_utilitarianism", ["src_mill_utilitarianism"]),
  rel("truth", "discussed_in", "src_nietzsche_bge", ["src_nietzsche_bge"]),
  rel("moral_relativism", "discussed_in", "src_nietzsche_genealogy", ["src_nietzsche_genealogy"]),
  rel("human_existence", "discussed_in", "src_sartre_existentialism", ["src_sartre_existentialism"]),
  rel("bad_faith", "discussed_in", "src_sartre_being_nothingness", ["src_sartre_being_nothingness"]),
  rel("public_sphere", "discussed_in", "src_arendt_human_condition", ["src_arendt_human_condition"]),
  rel("collective_responsibility", "discussed_in", "src_arendt_eichmann", ["src_arendt_eichmann"]),

  // --- Historical Influence (historically_influenced_by — explicitly NOT agreement!) ---
  rel("plato", "historically_influenced_by", "socrates", ["src_plato_apology", "src_plato_republic"]),
  rel("aristotle", "historically_influenced_by", "plato", ["src_aristotle_nicomachean", "src_aristotle_politics"]),
  rel("farabi", "historically_influenced_by", "plato", ["src_farabi_virtuous_city"]),
  rel("farabi", "historically_influenced_by", "aristotle", ["src_farabi_virtuous_city"]),
  rel("marcus_aurelius", "historically_influenced_by", "epictetus", ["src_marcus_meditations"]),
  rel("spinoza", "historically_influenced_by", "descartes", ["src_spinoza_ethics"], { noteTr: "Tarihsel etki anlaşma demek değildir; Spinoza Descartes'ın ikiciliğini eleştirmiştir." }),
  rel("kant", "historically_influenced_by", "hume", ["src_kant_cpr"], { noteTr: "Hume'un kuşkuculuğu Kant'ı eleştirel felsefeye yöneltmiştir." }),
  rel("mill", "historically_influenced_by", "bentham", ["src_mill_utilitarianism"], { noteTr: "Mill Bentham'ın nicel faydacılığını nitelikli haz ayrımıyla dönüştürmüştür." }),
  rel("sartre", "historically_influenced_by", "descartes", ["src_sartre_being_nothingness"]),
  rel("sartre", "historically_influenced_by", "nietzsche", ["src_sartre_existentialism"]),
  rel("hannah_arendt", "historically_influenced_by", "aristotle", ["src_arendt_human_condition"]),
  rel("hannah_arendt", "historically_influenced_by", "kant", ["src_arendt_eichmann"])
];

export const ONTOLOGY_RELATIONS = Object.freeze(deduplicateRelations(RAW_ONTOLOGY_RELATIONS));

/**
 * Build unified node type lookup for validation and graph traversal.
 */
export function buildNodeRegistry() {
  const nodes = new Map();
  for (const c of PHILOSOPHICAL_CONCEPTS) {
    nodes.set(c.conceptId, { id: c.conceptId, nodeType: "concept", labelTr: c.labelTr, labelEn: c.labelEn, domain: c.domain, data: c });
  }
  for (const p of PHILOSOPHERS_CATALOG) {
    nodes.set(p.philosopherId, { id: p.philosopherId, nodeType: "philosopher", labelTr: p.name, labelEn: p.nameEn, domain: p.school, data: p });
  }
  for (const s of SOURCE_REGISTRY) {
    nodes.set(s.sourceId, { id: s.sourceId, nodeType: "work", labelTr: s.titleTr || s.title, labelEn: s.title, domain: s.sourceType, data: s });
  }
  return nodes;
}

export class PhilosophicalOntology {
  constructor() {
    this.version = ONTOLOGY_SCHEMA_VERSION;
    this.nodes = buildNodeRegistry();
    this.nodeTypeMap = new Map([...this.nodes.entries()].map(([k, v]) => [k, v.nodeType]));
    this.relations = ONTOLOGY_RELATIONS;
    this._conceptMatchers = this._buildConceptMatchers();
  }

  _buildConceptMatchers() {
    return PHILOSOPHICAL_CONCEPTS.map(c => {
      const phrases = [c.labelTr, c.labelEn, ...(c.alternativeTerms || [])]
        .map(t => normalizeTurkishText(t))
        .filter(Boolean);
      const stems = new Set();
      for (const ph of phrases) {
        for (const w of ph.split(/\s+/)) {
          if (w.length >= 4) stems.add(stemTurkishToken(w));
        }
      }
      return { concept: c, phrases, stems };
    });
  }

  getConcept(conceptId) {
    if (!conceptId) return null;
    const n = this.nodes instanceof Map ? this.nodes.get(conceptId) : this.nodes?.[conceptId]; return (n && (n.conceptId || this.nodeTypeMap?.get?.(conceptId) === "concept")) ? n : null;
  }

  validateAll() {
    const conceptErrors = [];
    for (const c of PHILOSOPHICAL_CONCEPTS) {
      const res = validateConceptNode(c);
      if (!res.valid) conceptErrors.push({ conceptId: c.conceptId, errors: res.errors });
    }
    const relationErrors = [];
    for (const r of this.relations) {
      const res = validateOntologyRelation(r, this.nodeTypeMap);
      if (!res.valid) relationErrors.push({ rel: r, errors: res.errors });
    }
    return {
      valid: conceptErrors.length === 0 && relationErrors.length === 0,
      conceptCount: PHILOSOPHICAL_CONCEPTS.length,
      philosopherCount: PHILOSOPHERS_CATALOG.length,
      sourceCount: SOURCE_REGISTRY.length,
      relationCount: this.relations.length,
      conceptErrors,
      relationErrors
    };
  }

  /**
   * Detect philosophical concepts in Turkish or English text.
   * Preserves Turkish Unicode identity and distinguishes political liberty vs. metaphysical free will vs. moral autonomy.
   */
  detectConceptsInText(text = "") {
    const norm = normalizeTurkishText(text);
    if (!norm) return [];
    const tokens = norm.split(/\s+/).filter(Boolean);
    const tokenStems = new Set(tokens.map(t => stemTurkishToken(t)));

    const matches = [];
    for (const { concept, phrases } of this._conceptMatchers) {
      let score = 0;
      const matchedTerms = [];
      for (const ph of phrases) {
        if (ph.includes(" ")) {
          if (norm.includes(ph)) {
            score = Math.max(score, 1.0);
            matchedTerms.push(ph);
          }
        } else {
          const phStem = stemTurkishToken(ph);
          if (tokens.includes(ph)) {
            score = Math.max(score, 0.95);
            matchedTerms.push(ph);
          } else if (ph.length >= 5 && tokenStems.has(phStem)) {
            score = Math.max(score, 0.8);
            matchedTerms.push(ph);
          }
        }
      }
      if (score > 0) {
        matches.push({
          conceptId: concept.conceptId,
          labelTr: concept.labelTr,
          labelEn: concept.labelEn,
          domain: concept.domain,
          score,
          matchedTerms: [...new Set(matchedTerms)]
        });
      }
    }

    // Disambiguate generic Turkish "özgürlük": if text specifically discusses determinism/will/choice, prioritize free_will; if state/law/harm/expression, prioritize liberty.
    const hasFreeWillCue = /(?:özgür\s+irade|irade\s+özgürlüğü|determinizm|belirlenim|bağdaşırcı|seçim\w*\s+belirlen)/i.test(norm);
    const hasPoliticalLibertyCue = /(?:devlet|yasa|ifade\s+özgürlüğü|siyasal|bireysel\s+özgürlük|zarar\s+ilkesi|otorite|müdahale|toplum)/i.test(norm);
    if (/(?:özgürlük|özgürlüğ)/.test(norm) && !matches.some(m => m.conceptId === "liberty" || m.conceptId === "free_will")) {
      if (hasFreeWillCue && !hasPoliticalLibertyCue) {
        matches.push({ conceptId: "free_will", labelTr: CONCEPT_BY_ID.free_will.labelTr, labelEn: "Free Will", domain: "agency", score: 0.9, matchedTerms: ["özgürlük (irade bağlamı)"] });
      } else {
        matches.push({ conceptId: "liberty", labelTr: CONCEPT_BY_ID.liberty.labelTr, labelEn: "Liberty", domain: "social_political", score: 0.85, matchedTerms: ["özgürlük"] });
      }
    }

    matches.sort((a, b) => b.score - a.score || a.conceptId.localeCompare(b.conceptId));
    return matches;
  }

  getDirectRelations(nodeId) {
    const out = [];
    for (const r of this.relations) {
      const spec = RELATION_TYPES[r.relationType];
      if (r.sourceId === nodeId) {
        out.push({ ...r, direction: "outgoing", peerId: r.targetId });
      } else if (r.targetId === nodeId) {
        if (spec?.symmetric) {
          out.push({ ...r, direction: "symmetric", peerId: r.sourceId });
        } else {
          out.push({ ...r, direction: "incoming", peerId: r.sourceId });
        }
      }
    }
    return out;
  }

  /**
   * Safe transitive traversal ONLY for explicitly transitive relations (is_a, broader_than, narrower_than).
   * NEVER treats related_to or associated_with as transitive, and explicitly marks outputs as
   * `inferred_graph_relation` (never verified logical entailment).
   */
  getTransitiveAncestors(conceptId, relationType = "narrower_than", maxDepth = 3) {
    const spec = RELATION_TYPES[relationType];
    if (!spec || !spec.allowTransitiveInference) {
      return {
        allowed: false,
        reason: `relation_${relationType}_is_not_transitive_and_never_entails_transitively`,
        results: []
      };
    }
    const visited = new Set([conceptId]);
    const queue = [{ id: conceptId, depth: 0, path: [conceptId] }];
    const results = [];
    while (queue.length > 0) {
      const curr = queue.shift();
      if (curr.depth >= maxDepth) continue;
      for (const r of this.relations) {
        let nextId = null;
        if (r.relationType === relationType && r.sourceId === curr.id) {
          nextId = r.targetId;
        } else if (spec.inverse && r.relationType === spec.inverse && r.targetId === curr.id) {
          nextId = r.sourceId;
        }
        if (nextId && !visited.has(nextId)) {
          visited.add(nextId);
          const nextPath = [...curr.path, nextId];
          results.push({
            nodeId: nextId,
            depth: curr.depth + 1,
            path: nextPath,
            relationOrigin: "inferred_graph_relation",
            impliesLogicalEntailment: false
          });
          queue.push({ id: nextId, depth: curr.depth + 1, path: nextPath });
        }
      }
    }
    return { allowed: true, reason: "transitive_taxonomy_traversal", results };
  }

  getConceptNeighborhood(conceptId) {
    const concept = CONCEPT_BY_ID[conceptId];
    if (!concept) return null;
    const direct = this.getDirectRelations(conceptId);
    const relatedConcepts = [];
    const philosophers = [];
    const works = [];
    const distinctions = [];
    const oppositions = [];

    for (const edge of direct) {
      const peer = this.nodes.get(edge.peerId);
      if (!peer) continue;
      if (edge.relationType === "distinguishes_from") {
        distinctions.push({ peerId: peer.id, labelTr: peer.labelTr, noteTr: edge.provenance?.noteTr || null, sourceIds: edge.provenance?.sourceIds || [] });
      } else if (edge.relationType === "opposes" || edge.relationType === "challenges" || edge.relationType === "alternative_to") {
        oppositions.push({ peerId: peer.id, labelTr: peer.labelTr, relationType: edge.relationType, disputed: Boolean(edge.provenance?.disputed) });
      }
      if (peer.nodeType === "concept") {
        relatedConcepts.push({ conceptId: peer.id, labelTr: peer.labelTr, relationType: edge.relationType, labelRelationTr: RELATION_TYPES[edge.relationType]?.labelTr || edge.relationType });
      } else if (peer.nodeType === "philosopher") {
        philosophers.push({ philosopherId: peer.id, name: peer.labelTr, relationType: edge.relationType, labelRelationTr: RELATION_TYPES[edge.relationType]?.labelTr || edge.relationType });
      } else if (peer.nodeType === "work") {
        works.push({ sourceId: peer.id, titleTr: peer.labelTr, titleEn: peer.labelEn, canonicalUrl: peer.data?.canonicalUrl || null });
      }
    }

    return {
      concept,
      familyLabelTr: CONCEPT_FAMILIES[concept.domain] || concept.domain,
      relatedConcepts,
      philosophers,
      works,
      distinctions,
      oppositions
    };
  }

  /**
   * Snapshot for Developer Knowledge Lab interactive graph & accessible text list (§38).
   */
  buildOntologyGraphSnapshot({ domainFilter = "all" } = {}) {
    const selectedConcepts = domainFilter === "all"
      ? PHILOSOPHICAL_CONCEPTS
      : PHILOSOPHICAL_CONCEPTS.filter(c => c.domain === domainFilter);
    const conceptIds = new Set(selectedConcepts.map(c => c.conceptId));

    const nodes = [];
    const includedIds = new Set();
    for (const c of selectedConcepts) {
      nodes.push({ id: c.conceptId, nodeType: "concept", labelTr: c.labelTr, labelEn: c.labelEn, domain: c.domain, definitionTr: c.definitionTr, sourceIds: c.sourceReferences });
      includedIds.add(c.conceptId);
    }

    const edges = [];
    for (const r of this.relations) {
      if (conceptIds.has(r.sourceId) || conceptIds.has(r.targetId)) {
        if (!includedIds.has(r.sourceId) && this.nodes.has(r.sourceId)) {
          const n = this.nodes.get(r.sourceId);
          nodes.push({ id: n.id, nodeType: n.nodeType, labelTr: n.labelTr, labelEn: n.labelEn, domain: n.domain });
          includedIds.add(n.id);
        }
        if (!includedIds.has(r.targetId) && this.nodes.has(r.targetId)) {
          const n = this.nodes.get(r.targetId);
          nodes.push({ id: n.id, nodeType: n.nodeType, labelTr: n.labelTr, labelEn: n.labelEn, domain: n.domain });
          includedIds.add(n.id);
        }
        edges.push({
          sourceId: r.sourceId,
          targetId: r.targetId,
          relationType: r.relationType,
          labelTr: RELATION_TYPES[r.relationType]?.labelTr || r.relationType,
          origin: r.provenance?.origin || "curated",
          disputed: Boolean(r.provenance?.disputed),
          sourceIds: r.provenance?.sourceIds || [],
          noteTr: r.provenance?.noteTr || null
        });
      }
    }

    return {
      version: this.version,
      domainFilter,
      counts: {
        nodes: nodes.length,
        edges: edges.length,
        concepts: selectedConcepts.length
      },
      nodes,
      edges
    };
  }
}

export const defaultPhilosophicalOntology = new PhilosophicalOntology();
