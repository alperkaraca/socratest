/**
 * Socratest Sprint 07 (v7.0.0) — Deterministic Offline Knowledge Index (§14, §16, §17)
 *
 * Builds an in-memory & serializable deterministic BM25 inverted index with:
 * - Turkish Unicode normalization & lightweight morphological stemming
 * - Concept, philosopher, school, and source inverted posting lists
 * - Zero remote API calls, zero paid vector DB dependencies
 * - Explicit disclosure: dense neural embeddings / Cloudflare Vectorize are NOT active.
 */

import {
  tokenizeTurkish,
  stemTurkishToken,
  normalizeTurkishText,
  deterministicContentHash
} from "./knowledge-model.js";
import { SOURCE_BY_ID, PHILOSOPHER_BY_ID } from "./source-registry.js";
import { runKnowledgeIngestionPipeline } from "./knowledge-ingestion.js";
import { PhilosophicalOntology } from "../ontology/philosophical-ontology.js";

export const KNOWLEDGE_INDEX_VERSION = "7.0.0";

const DEFAULT_K1 = 1.5;
const DEFAULT_B = 0.75;

/**
 * Extract weighted index tokens (surface normalized + Turkish stem + concept/philosopher aliases)
 * for a single knowledge unit.
 */
export function buildUnitTokens(unit, ontology = null) {
  const src = SOURCE_BY_ID[unit.sourceId];
  const phil = PHILOSOPHER_BY_ID[unit.philosopherId];

  const parts = [
    unit.statement || "",
    unit.passageText || "",
    unit.attributedAuthor || "",
    unit.philosophicalSchool || "",
    unit.chapter || "",
    unit.section || "",
    src?.titleTr || "",
    src?.title || "",
    (phil?.name || phil?.nameTr) || "",
    phil?.nameEn || ""
  ];

  if (ontology && Array.isArray(unit.concepts)) {
    for (const cid of unit.concepts) {
      const c = ontology.getConcept(cid);
      if (c) {
        parts.push(c.labelTr, c.labelEn, ...(c.synonymsTr || []), ...(c.synonymsEn || []));
      }
    }
  }

  const rawTokens = tokenizeTurkish(parts.join(" "));
  const stemmed = rawTokens.map(t => stemTurkishToken(t));
  // Keep both normalized surface token and stem for high Turkish recall & exact-match precision
  const combined = [];
  for (let i = 0; i < rawTokens.length; i++) {
    combined.push(rawTokens[i]);
    if (stemmed[i] && stemmed[i] !== rawTokens[i]) {
      combined.push(stemmed[i]);
    }
  }
  return combined;
}

export class DeterministicKnowledgeIndex {
  constructor(options = {}) {
    this.ontology = options.ontology || new PhilosophicalOntology();
    this.ingestion = options.ingestion || runKnowledgeIngestionPipeline({ ontology: this.ontology });
    this.units = this.ingestion.ingestedUnits || [];
    this.unitById = new Map();
    this.invertedIndex = new Map(); // term -> Map<unitId, tf>
    this.docLengths = new Map();    // unitId -> token count
    this.byConcept = new Map();     // conceptId -> Set<unitId>
    this.byPhilosopher = new Map(); // philosopherId -> Set<unitId>
    this.bySource = new Map();      // sourceId -> Set<unitId>
    this.avgDocLength = 0;
    this.indexHash = "";
    this.indexArchitecture = Object.freeze({
      type: "deterministic_hybrid_lexical_ontology_graph",
      bm25: { k1: DEFAULT_K1, b: DEFAULT_B },
      turkishMorphology: "unicode_lowercase_plus_lightweight_turkish_stemmer",
      ontologyExpansion: true,
      graphNeighborhoodBoost: true,
      neuralEmbeddingsActive: false,
      cloudflareVectorizeActive: false,
      disclosureTr: "Sprint 07 deterministik çevrimdışı BM25 + Türkçe kök/ek normalizasyonu + ontoloji ve bilgi grafı genişletmesi kullanır; yapay sinir ağı gömüleri (embeddings) veya Cloudflare Vectorize ayrı onay olmadan etkinleştirilmemiştir."
    });

    this._build();
  }

  _build() {
    let totalLen = 0;
    for (const unit of this.units) {
      this.unitById.set(unit.unitId, unit);
      const tokens = buildUnitTokens(unit, this.ontology);
      this.docLengths.set(unit.unitId, tokens.length);
      totalLen += tokens.length;

      const tfMap = new Map();
      for (const tok of tokens) {
        tfMap.set(tok, (tfMap.get(tok) || 0) + 1);
      }
      for (const [tok, tf] of tfMap.entries()) {
        if (!this.invertedIndex.has(tok)) {
          this.invertedIndex.set(tok, new Map());
        }
        this.invertedIndex.get(tok).set(unit.unitId, tf);
      }

      for (const cid of unit.concepts || []) {
        if (!this.byConcept.has(cid)) this.byConcept.set(cid, new Set());
        this.byConcept.get(cid).add(unit.unitId);
      }
      if (unit.philosopherId) {
        if (!this.byPhilosopher.has(unit.philosopherId)) this.byPhilosopher.set(unit.philosopherId, new Set());
        this.byPhilosopher.get(unit.philosopherId).add(unit.unitId);
      }
      if (unit.sourceId) {
        if (!this.bySource.has(unit.sourceId)) this.bySource.set(unit.sourceId, new Set());
        this.bySource.get(unit.sourceId).add(unit.unitId);
      }
    }

    this.avgDocLength = this.units.length > 0 ? totalLen / this.units.length : 1;
    this.indexHash = deterministicContentHash(
      `${KNOWLEDGE_INDEX_VERSION}|${this.ingestion.corpusDigest}|${this.invertedIndex.size}|${this.units.length}`
    );
  }

  /**
   * Compute IDF for a normalized/stemmed term.
   */
  idf(term) {
    const N = this.units.length;
    const postings = this.invertedIndex.get(term);
    const df = postings ? postings.size : 0;
    if (df === 0 || N === 0) return 0;
    return Math.log(1 + (N - df + 0.5) / (df + 0.5));
  }

  /**
   * Compute BM25 score of a single unit for a list of query terms.
   */
  scoreUnitBM25(unitId, queryTerms) {
    const dl = this.docLengths.get(unitId) || 1;
    let score = 0;
    const matchedTerms = [];

    for (const term of queryTerms) {
      const postings = this.invertedIndex.get(term);
      if (!postings) continue;
      const tf = postings.get(unitId);
      if (!tf) continue;
      const termIdf = this.idf(term);
      const num = tf * (DEFAULT_K1 + 1);
      const den = tf + DEFAULT_K1 * (1 - DEFAULT_B + DEFAULT_B * (dl / this.avgDocLength));
      score += termIdf * (num / den);
      matchedTerms.push(term);
    }

    return { score, matchedTerms };
  }

  /**
   * Detect philosophers explicitly mentioned in Turkish/English query text.
   */
  detectPhilosophersInText(text = "") {
    const norm = normalizeTurkishText(text);
    const matched = [];
    for (const [pid, phil] of Object.entries(PHILOSOPHER_BY_ID)) {
      const aliases = [
        (phil.name || phil.nameTr),
        phil.nameEn,
        pid.replace(/_/g, " ")
      ].map(a => normalizeTurkishText(a)).filter(Boolean);
      // Also allow surname match (e.g., "kant", "mill", "spinoza", "hume", "arendt", "sartre", "nietzsche", "descartes", "rawls", "locke", "hobbes")
      const parts = normalizeTurkishText((phil.name || phil.nameTr)).split(" ");
      if (parts.length > 1 && parts[parts.length - 1].length >= 4) {
        aliases.push(parts[parts.length - 1]);
      }
      if (aliases.some(a => norm.includes(a))) {
        matched.push(pid);
      }
    }
    return matched;
  }

  /**
   * Export a compact, deterministic serializable manifest for `npm run knowledge:index`.
   */
  toManifest() {
    return {
      indexVersion: KNOWLEDGE_INDEX_VERSION,
      corpusVersion: this.ingestion.corpusVersion,
      corpusDigest: this.ingestion.corpusDigest,
      indexHash: this.indexHash,
      architecture: this.indexArchitecture,
      stats: {
        totalUnits: this.units.length,
        vocabularySize: this.invertedIndex.size,
        indexedConcepts: this.byConcept.size,
        indexedPhilosophers: this.byPhilosopher.size,
        indexedSources: this.bySource.size,
        avgDocLength: Number(this.avgDocLength.toFixed(2))
      },
      validationPassed: this.ingestion.valid,
      errors: this.ingestion.errors,
      warnings: this.ingestion.warnings
    };
  }
}

let _singletonIndex = null;

export function getDefaultKnowledgeIndex() {
  if (!_singletonIndex) {
    _singletonIndex = new DeterministicKnowledgeIndex();
  }
  return _singletonIndex;
}
