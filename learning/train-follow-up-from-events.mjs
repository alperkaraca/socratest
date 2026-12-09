import { readFileSync } from "node:fs";
import { evaluateFollowUpLearningExport } from "./follow-up-learning-evaluation.mjs";

function readExport(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error("D1 dışa aktarımı okunamadı veya geçerli JSON içermiyor.");
  }
}

try {
  if (process.argv.length !== 4) {
    throw new Error("Kullanım: node learning/train-follow-up-from-events.mjs <d1-export.json> <karşılaştırma-başlangıcı-UTC>");
  }
  const [, , input, holdoutFrom] = process.argv;
  console.log(JSON.stringify(evaluateFollowUpLearningExport(readExport(input), holdoutFrom), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
