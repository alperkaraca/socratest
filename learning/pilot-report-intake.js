import { FOLLOW_UP_PILOT_DESIGN, summarizeFollowUpPilotCounts } from "../src/strategy/follow-up-pilot.js";

const ARMS = ["model", "standard"];
const PARTICIPANT_CODE = /^[A-Z0-9][A-Z0-9_-]{0,63}$/i;
const COUNT_FIELDS = ["exposed", "helpful", "unhelpful"];

export function participantCode(value) {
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

export function inspectFollowUpPilotSubmissions(submissions, resolutions = []) {
  const groups = new Map();
  const savedChoices = new Map(resolutions.map(resolution => [resolution.code, resolution]));
  const rows = submissions.map(({ code, text, readError }, index) => {
    let id;
    try {
      id = participantCode(code);
      if (readError) throw new Error(readError);
      const report = normalizeParticipantReport(text);
      const row = { code: id, report, index, status: "ready" };
      const group = groups.get(id) ?? [];
      group.push(row);
      groups.set(id, group);
      return row;
    } catch (error) {
      return { code: id, status: "invalid", message: id ? `${id}: ${error.message}` : error.message };
    }
  });

  const duplicates = [];
  const conflicts = [];
  const comparisons = [];
  const distinct = [];
  for (const [code, group] of groups) {
    const byReport = new Map();
    for (const row of group) {
      const signature = JSON.stringify(row.report);
      const equivalent = byReport.get(signature) ?? [];
      equivalent.push(row);
      byReport.set(signature, equivalent);
    }

    let kept = group;
    if (byReport.size > 1) {
      const candidates = [...byReport.keys()].sort();
      const saved = savedChoices.get(code);
      const selection = saved && saved.candidates.length === candidates.length
        && candidates.every((signature, index) => signature === saved.candidates[index])
        && byReport.has(saved.selected) ? saved.selected : null;
      comparisons.push({
        code, candidates, selection,
        versions: [...byReport].map(([signature, equivalent]) => ({
          signature, report: equivalent[0].report, indices: equivalent.map(row => row.index)
        }))
      });
      if (!selection) {
        conflicts.push(code);
        for (const row of group) {
          row.status = "conflict";
          row.message = `${code}: Aynı katılımcı için çelişen raporlar var. Son raporu doğrulayıp birini seç.`;
        }
        continue;
      }
      kept = byReport.get(selection);
      for (const [signature, equivalent] of byReport) {
        if (signature === selection) continue;
        for (const row of equivalent) row.status = "excluded";
      }
    }
    distinct.push(kept[0].report);
    if (kept.length > 1) duplicates.push(code);
    for (const row of kept.slice(1)) row.status = "duplicate";
  }

  const invalidCount = rows.filter(row => row.status === "invalid").length;
  const duplicatesSkipped = rows.filter(row => row.status === "duplicate").length;
  const excludedCount = rows.filter(row => row.status === "excluded").length;
  let error = rows.find(row => row.message)?.message;
  let summary = null;
  if (!error && distinct.length) {
    try {
      summary = {
        ...combineFollowUpPilotReports(distinct),
        intake: {
          received: rows.length,
          uniqueParticipants: distinct.length,
          duplicatesSkipped,
          ...(excludedCount ? { conflictsExcluded: excludedCount } : {}),
          duplicateParticipantCodes: duplicates.sort()
        }
      };
    } catch (exception) {
      error = exception.message;
    }
  }
  return { rows, summary, error, conflicts, comparisons, invalidCount, duplicatesSkipped };
}

export function combineFollowUpPilotSubmissions(submissions) {
  const { summary, error } = inspectFollowUpPilotSubmissions(submissions);
  if (!summary) throw new Error(error ?? "Geçerli pilot raporu gerekiyor.");
  return summary;
}
