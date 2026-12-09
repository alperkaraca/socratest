import { readFileSync, realpathSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FOLLOW_UP_PILOT_DESIGN, summarizeFollowUpPilotCounts } from "../src/strategy/follow-up-pilot.js";

const ARMS = ["model", "standard"];
const PARTICIPANT_CODE = /^[A-Z0-9][A-Z0-9_-]{0,63}$/i;
const REPORT_FILENAME = /^(.+)-socratest-soru-pilotu\.(?:json|txt)$/i;
const COUNT_FIELDS = ["exposed", "helpful", "unhelpful"];

function participantCode(value) {
  const code = typeof value === "string" ? value.trim() : "";
  if (!PARTICIPANT_CODE.test(code)) throw new Error("Geçerli bir katılımcı kodu gerekiyor.");
  return code.toUpperCase();
}

function readCounts(report) {
  return Object.fromEntries(ARMS.map(arm => {
    const { exposed, helpful, unhelpful } = report[arm] ?? {};
    if (![exposed, helpful, unhelpful].every(value => Number.isSafeInteger(value) && value >= 0)
      || helpful + unhelpful > exposed) throw new Error("Pilot sayımları geçersiz.");
    return [arm, { exposed, helpful, unhelpful }];
  }));
}

// Supply only the final export from each participating tab.
export function combineFollowUpPilotReports(reports) {
  const modelVersion = reports[0]?.modelVersion;
  if (typeof modelVersion !== "string" || !modelVersion.trim()) throw new Error("Geçerli pilot raporu gerekiyor.");

  const counts = {
    model: { exposed: 0, helpful: 0, unhelpful: 0 },
    standard: { exposed: 0, helpful: 0, unhelpful: 0 }
  };
  for (const report of reports) {
    if (report?.schemaVersion !== 1 || report.design !== FOLLOW_UP_PILOT_DESIGN || report.modelVersion !== modelVersion) {
      throw new Error("Pilot raporlarının şeması, tasarımı ve model sürümü eşleşmeli.");
    }
    const incoming = readCounts(report);
    for (const [arm, total] of Object.entries(counts)) {
      for (const field of COUNT_FIELDS) total[field] += incoming[arm][field];
      if (!Number.isSafeInteger(total.exposed)) throw new Error("Toplam gösterim sayısı geçersiz.");
    }
  }
  return summarizeFollowUpPilotCounts(counts, modelVersion);
}

function normalizeParticipantReport(text) {
  if (typeof text !== "string") throw new Error("Pilot raporu metni gerekiyor.");
  const message = text.trim();
  const block = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i.exec(message);
  let report;
  try {
    report = JSON.parse(block?.[1] ?? message);
  } catch {
    throw new Error("Rapor geçerli JSON değil. Yalnızca raporu veya JSON kod bloğunu ver.");
  }
  if (report?.schemaVersion !== 1 || report.design !== FOLLOW_UP_PILOT_DESIGN
    || typeof report.modelVersion !== "string" || !report.modelVersion.trim()) {
    throw new Error("Pilot raporunun şeması, tasarımı veya model sürümü geçersiz.");
  }
  const counts = readCounts(report);
  if (counts.model.exposed + counts.standard.exposed > 1) {
    throw new Error("Katılımcı raporu en fazla bir soru gösterimi içermeli.");
  }

  const canonical = summarizeFollowUpPilotCounts(counts, report.modelVersion);
  const summaryFields = ["minimumRatingsPerArm", "status", "differenceInPercentagePoints"];
  const armFields = ["rated", "unrated", "helpfulPerExposure"];
  if (summaryFields.some(field => report[field] !== canonical[field])
    || ARMS.some(arm => armFields.some(field => report[arm][field] !== canonical[arm][field]))) {
    throw new Error("Pilot raporunun özet alanları sayaçlarla tutarsız.");
  }
  return canonical;
}

export function combineFollowUpPilotSubmissions(submissions) {
  const byParticipant = new Map();
  const repeated = new Set();
  let received = 0;
  for (const { code, text } of submissions) {
    const id = participantCode(code);
    let report;
    try {
      report = normalizeParticipantReport(text);
    } catch (error) {
      throw new Error(`${id}: ${error.message}`, { cause: error });
    }
    received++;
    const previous = byParticipant.get(id);
    if (!previous) {
      byParticipant.set(id, report);
    } else if (JSON.stringify(previous) === JSON.stringify(report)) {
      repeated.add(id);
    } else {
      throw new Error(`${id}: Aynı katılımcı için çelişen raporlar var. Son raporu doğrulayıp tek kayıt bırak.`);
    }
  }
  return {
    ...combineFollowUpPilotReports([...byParticipant.values()]),
    intake: {
      received,
      uniqueParticipants: byParticipant.size,
      duplicatesSkipped: received - byParticipant.size,
      duplicateParticipantCodes: [...repeated].sort()
    }
  };
}

const USAGE = "Kullanım: node learning/summarize-follow-up-pilot.mjs [KOD-socratest-soru-pilotu.json ...] [--file KOD DOSYA ...] [--paste KOD]";

function readSubmissions(args) {
  const submissions = [];
  const fileParticipants = new Map();
  let pasteCode;
  function addFile(inputCode, path) {
    const code = participantCode(inputCode);
    const namedCode = REPORT_FILENAME.exec(basename(path))?.[1];
    if (namedCode && participantCode(namedCode) !== code) throw new Error("Dosya adındaki kod verilen katılımcı koduyla eşleşmeli.");
    const realPath = realpathSync(path);
    const previousCode = fileParticipants.get(realPath);
    if (previousCode && previousCode !== code) throw new Error("Aynı dosya iki farklı katılımcı koduyla verilemez.");
    fileParticipants.set(realPath, code);
    submissions.push({ code, text: readFileSync(realPath, "utf8") });
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--paste") {
      if (pasteCode) throw new Error("Standart girdiden bir rapor alınır. Diğer mesajları metin dosyası olarak --file ile ekle.");
      pasteCode = participantCode(args[++i]);
    } else if (arg === "--file") {
      const code = args[++i];
      const path = args[++i];
      if (!path || path.startsWith("--")) throw new Error("--file için katılımcı kodu ve dosya yolu gerekiyor.");
      addFile(code, path);
    } else {
      const match = REPORT_FILENAME.exec(basename(arg));
      if (!match || arg.startsWith("--")) throw new Error("Dosya adında katılımcı kodu yok. --file KOD DOSYA kullan.");
      addFile(match[1], arg);
    }
  }
  if (pasteCode) submissions.push({ code: pasteCode, text: readFileSync(0, "utf8") });
  if (!submissions.length) throw new Error(USAGE);
  return submissions;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 1 && args[0] === "--help") console.log(USAGE);
    else console.log(JSON.stringify(combineFollowUpPilotSubmissions(readSubmissions(args)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
