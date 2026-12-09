import { readFileSync, realpathSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { combineFollowUpPilotSubmissions, participantCode } from "./pilot-report-intake.js";
export { combineFollowUpPilotReports, combineFollowUpPilotSubmissions } from "./pilot-report-intake.js";

const REPORT_FILENAME = /^(.+)-socratest-soru-pilotu\.(?:json|txt)$/i;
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
