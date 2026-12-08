const STORAGE_KEY = "socratest_follow_up_feedback_v1";
const PATHS = ["model", "standard"];
const RATINGS = ["helpful", "unhelpful"];

export function followUpFeedbackPath(followUp) {
  if (followUp?.kind !== "reason_pattern") return null;
  return followUp.modelVersion ? "model" : "standard";
}

function sanitizeCounts(stored) {
  return Object.fromEntries(PATHS.map(path => [path, Object.fromEntries(RATINGS.map(rating => {
    const count = stored?.[path]?.[rating];
    return [rating, Number.isSafeInteger(count) && count >= 0 ? count : 0];
  }))]));
}

export function createFollowUpFeedback(storage) {
  let counts = sanitizeCounts();
  try {
    counts = sanitizeCounts(JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    // Feedback still works for the open page when browser storage is unavailable.
  }

  return {
    change(path, previous, next) {
      if (!PATHS.includes(path) || previous === next || (next !== null && !RATINGS.includes(next))) return;
      if (RATINGS.includes(previous) && counts[path][previous] > 0) counts[path][previous]--;
      if (RATINGS.includes(next) && counts[path][next] < Number.MAX_SAFE_INTEGER) counts[path][next]++;
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(counts));
      } catch {
        // Keep the aggregate in memory if storage is blocked or full.
      }
    },
    summary() {
      return Object.fromEntries(PATHS.map(path => {
        const { helpful, unhelpful } = counts[path];
        return [path, { rated: helpful + unhelpful, helpful, unhelpful }];
      }));
    }
  };
}
