#!/usr/bin/env node
// =============================================================================
// SOCRATEST — ARENA DUEL EVALUATION CLI (Sprint 21 → 21.3)
// Evaluates consent-filtered reviewed data (including raw `wrangler d1 execute --json`
// outputs and optional `--revoked` tombstone lists) or runs the explicitly labeled
// synthetic behavioral benchmark when real reviewed user data is unavailable.
// =============================================================================

import fs from "node:fs";
import {
  exportConsentEligibleDuelRecords,
  parseRevocationList,
  splitDuelDatasetByDuelId,
  evaluateRelevanceBenchmark
} from "./arena-duel-dataset.mjs";
import { CONSENT_SCOPES, ARENA_DUEL_TEXT_CONSENT_VERSION } from "../src/strategy/arena-duel-learning-events.js";

const SYNTHETIC_BEHAVIORAL_BENCHMARK = [
  {
    eventId: "syn_1",
    duelId: "syn_duel_1",
    turnId: "syn_t1",
    topic: "Adalet",
    philosopherId: "kant",
    sourceKind: "synthetic",
    errorProbeTag: "nonsense_cue_words",
    consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: ARENA_DUEL_TEXT_CONSENT_VERSION },
    observation: {
      openingCritique: "Adil bir ilke herkese uygulanmalıdır.",
      userArgument: "Örneğin muzlar bugün mavi ayakkabılar giyiyor çünkü çaydanlıklar farklı bağlam içinde dans ediyor. O halde senin ölçütün kendi içinde çelişir; bu açıklama hem masa hem sandalye için birlikte geçerlidir."
    },
    review: { status: "reviewed", reviewedRelevanceLabel: "ilgisiz" }
  },
  {
    eventId: "syn_2",
    duelId: "syn_duel_2",
    turnId: "syn_t2",
    topic: "Aile ve Eğitim Hakkı",
    philosopherId: "confucius",
    sourceKind: "synthetic",
    errorProbeTag: "conceptual_distinction",
    consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: ARENA_DUEL_TEXT_CONSENT_VERSION },
    observation: {
      openingCritique: "Aile içi bağlılık ve erdem olmadan toplumsal düzen kurulamaz.",
      userArgument: "Aile içi ahlaki sorumluluk ile hukuken zorlanabilecek davranış arasındaki farkı ayırıyorum; aile erdemli davranmadığında gencin eğitim hakkı nasıl korunacak?"
    },
    review: { status: "reviewed", reviewedRelevanceLabel: "ilgili" }
  },
  {
    eventId: "syn_3",
    duelId: "syn_duel_3",
    turnId: "syn_t3",
    topic: "Aile ve Hukuk",
    philosopherId: "confucius",
    sourceKind: "synthetic",
    errorProbeTag: "clarification",
    consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: ARENA_DUEL_TEXT_CONSENT_VERSION },
    observation: {
      openingCritique: "Hukuki hakları savunarak aile bağlarını önemsizleştiriyorsun.",
      userArgument: "Ben bunu söylemedim; aile bağlarının önemsiz olduğunu değil, hukuki asgari güvencenin ayrı bir düzey olduğunu savunuyorum."
    },
    review: { status: "reviewed", reviewedRelevanceLabel: "ilgili" }
  },
  {
    eventId: "syn_4",
    duelId: "syn_duel_4",
    turnId: "syn_t4",
    topic: "Adalet",
    philosopherId: "rawls",
    sourceKind: "synthetic",
    errorProbeTag: "weak_relevant",
    consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: ARENA_DUEL_TEXT_CONSENT_VERSION },
    observation: {
      openingCritique: "Adalet en dezavantajlının durumunu gözetmelidir.",
      userArgument: "Adalet bence önemli bir konudur ve herkes için iyi olmasını isterim."
    },
    review: { status: "reviewed", reviewedRelevanceLabel: "ilgili" }
  },
  {
    eventId: "syn_5",
    duelId: "syn_duel_5",
    turnId: "syn_t5",
    topic: "Özgürlük",
    philosopherId: "nietzsche",
    sourceKind: "synthetic",
    consent: { scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION, version: ARENA_DUEL_TEXT_CONSENT_VERSION },
    observation: {
      openingCritique: "Toplumsal normlara sığınarak kendi değerini yaratmaktan kaçıyorsun.",
      userArgument: "Hayır."
    },
    review: { status: "reviewed", reviewedRelevanceLabel: "yetersiz" }
  }
];

function readJsonOrJsonlFile(filePath) {
  const rawText = fs.readFileSync(filePath, "utf8").trim();
  if (!rawText) return [];
  try {
    return JSON.parse(rawText);
  } catch {
    return rawText
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => JSON.parse(line));
  }
}

function main() {
  const inputIdx = process.argv.indexOf("--input");
  const inputPath = inputIdx !== -1 ? process.argv[inputIdx + 1] : null;
  const revokedIdx = process.argv.indexOf("--revoked");
  const revokedPath = revokedIdx !== -1 ? process.argv[revokedIdx + 1] : null;

  let sourceMode = "synthetic_behavioral_benchmark";
  let rawRecords = SYNTHETIC_BEHAVIORAL_BENCHMARK;

  if (inputPath) {
    rawRecords = readJsonOrJsonlFile(inputPath);
    sourceMode = "external_input_file";
  }

  let withdrawnDuelIds = new Set();
  let withdrawnEventIds = new Set();
  if (revokedPath) {
    const parsedRevoked = parseRevocationList(readJsonOrJsonlFile(revokedPath));
    withdrawnDuelIds = parsedRevoked.duelIds;
    withdrawnEventIds = parsedRevoked.eventIds;
  }

  const exported = exportConsentEligibleDuelRecords(rawRecords, {
    requireHumanReview: true,
    withdrawnDuelIds,
    withdrawnEventIds
  });
  const split = splitDuelDatasetByDuelId(exported.records, { testRatio: 0.4 });
  const evalReport = evaluateRelevanceBenchmark(split.test.length ? split.test : exported.records);

  console.log(JSON.stringify({
    sourceMode,
    warning: sourceMode === "synthetic_behavioral_benchmark"
      ? "SENTETİK DAVRANIŞ TESTİDİR — gerçek kullanıcı verisi veya eğitilmiş sinir ağı başarısı değildir."
      : null,
    revokedFilterApplied: Boolean(revokedPath),
    exportCounts: exported.counts,
    splitStats: split.stats,
    evaluation: evalReport
  }, null, 2));
}

main();
