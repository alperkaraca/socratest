import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FOLLOW_UP_PILOT_DESIGN, summarizeFollowUpPilotCounts } from "../src/strategy/follow-up-pilot.js";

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
    for (const [arm, total] of Object.entries(counts)) {
      const { exposed, helpful, unhelpful } = report[arm] ?? {};
      if (![exposed, helpful, unhelpful].every(value => Number.isSafeInteger(value) && value >= 0)
        || helpful + unhelpful > exposed) throw new Error("Pilot sayımları geçersiz.");
      total.exposed += exposed;
      total.helpful += helpful;
      total.unhelpful += unhelpful;
      if (!Number.isSafeInteger(total.exposed)) throw new Error("Toplam gösterim sayısı geçersiz.");
    }
  }
  return summarizeFollowUpPilotCounts(counts, modelVersion);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const paths = process.argv.slice(2).map(path => realpathSync(path));
    if (new Set(paths).size !== paths.length) throw new Error("Her pilot dosyasını yalnızca bir kez ver.");
    const reports = paths.map(path => JSON.parse(readFileSync(path, "utf8")));
    console.log(JSON.stringify(combineFollowUpPilotReports(reports), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
