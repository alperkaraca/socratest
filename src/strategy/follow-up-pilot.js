import { followUpFeedbackPath } from "./follow-up-feedback.js";

const ARMS = ["model", "standard"];
const RATINGS = ["helpful", "unhelpful"];
const MINIMUM_RATINGS_PER_ARM = 20;
const STORAGE_PREFIX = "socratest_follow_up_pilot_v1:";
export const FOLLOW_UP_PILOT_DESIGN = "randomized_first_eligible_follow_up_per_dialogue";
export const FOLLOW_UP_PILOT_SELECTION_PROBABILITY = 1 / ARMS.length;

function randomArm() {
  return ARMS[globalThis.crypto.getRandomValues(new Uint8Array(1))[0] & 1];
}

// The caller supplies only candidates that have passed the existing repeat guard.
export function selectFollowUpPilotCandidate(candidates, assignment, stage, draw = randomArm) {
  if (assignment && assignment.stage !== stage) return null;
  const model = candidates.find(candidate => followUpFeedbackPath(candidate) === "model");
  const standard = candidates.find(candidate => followUpFeedbackPath(candidate) === "standard");
  if (!model || !standard || model.question === standard.question) return null;

  const arm = assignment?.arm ?? draw();
  return { arm, candidate: arm === "model" ? model : standard };
}

function nonnegative(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function createFollowUpPilotMetrics(storage, modelVersion) {
  const key = STORAGE_PREFIX + modelVersion;
  let saved;
  try {
    saved = JSON.parse(storage?.getItem(key) ?? "null");
  } catch {
    // The current page can still keep aggregate counters in memory.
  }
  const counts = Object.fromEntries(ARMS.map(arm => {
    const exposed = nonnegative(saved?.[arm]?.exposed);
    const helpful = Math.min(exposed, nonnegative(saved?.[arm]?.helpful));
    const unhelpful = Math.min(exposed - helpful, nonnegative(saved?.[arm]?.unhelpful));
    return [arm, { exposed, helpful, unhelpful }];
  }));

  function save() {
    try {
      storage?.setItem(key, JSON.stringify(counts));
    } catch {
      // Keep using the in-memory counts when session storage is unavailable.
    }
  }

  return {
    expose(arm) {
      if (!ARMS.includes(arm) || counts[arm].exposed === Number.MAX_SAFE_INTEGER) return;
      counts[arm].exposed++;
      save();
    },
    changeVote(arm, previous, next) {
      if (!ARMS.includes(arm) || previous === next || (next !== null && !RATINGS.includes(next))) return;
      const row = counts[arm];
      if (RATINGS.includes(previous) && row[previous] > 0) row[previous]--;
      if (RATINGS.includes(next) && row.helpful + row.unhelpful < row.exposed) row[next]++;
      save();
    },
    report() {
      return summarizeFollowUpPilotCounts(counts, modelVersion);
    }
  };
}


export function summarizeFollowUpPilotCounts(counts, modelVersion) {
  const [model, standard] = ARMS.map(arm => {
    const { exposed, helpful, unhelpful } = counts[arm];
    const rated = helpful + unhelpful;
    return { exposed, rated, helpful, unhelpful, unrated: exposed - rated,
      helpfulPerExposure: exposed ? helpful / exposed : null };
  });
  const ready = Math.min(model.rated, standard.rated) >= MINIMUM_RATINGS_PER_ARM;
  return {
    schemaVersion: 1,
    design: FOLLOW_UP_PILOT_DESIGN,
    modelVersion,
    minimumRatingsPerArm: MINIMUM_RATINGS_PER_ARM,
    status: ready ? "manual_review" : "insufficient_feedback",
    model,
    standard,
    differenceInPercentagePoints: ready ? (model.helpfulPerExposure - standard.helpfulPerExposure) * 100 : null
  };
}
