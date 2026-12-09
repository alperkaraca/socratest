import { validateFollowUpLearningUpload } from "../src/strategy/follow-up-learning-events.js";
import { FOLLOW_UP_MODEL } from "../src/strategy/follow-up-model.js";
import { fitFollowUpLogistic } from "./fit-follow-up-logistic.mjs";

const ARMS = ["contextual", "standard"];
const MINIMUM_VOTES_PER_ARM = 50;
const MINIMUM_CONTEXT_EXPOSURES_PER_ARM = 5;
const MINIMUM_PREDICTED_GAIN = 0.03;
const D1_COLUMNS = ["event_id", "consent_version", "event_json", "received_at"];

function validInstant(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function readEvents(rows) {
  const events = new Map();
  let duplicates = 0;
  for (const [index, row] of rows.entries()) {
    let event;
    if (row && Object.keys(row).length === D1_COLUMNS.length && D1_COLUMNS.every(key => Object.hasOwn(row, key))
      && typeof row.event_json === "string" && row.event_json.length <= 2048 && validInstant(row.received_at)) {
      try {
        event = validateFollowUpLearningUpload({ consentVersion: row.consent_version, event: JSON.parse(row.event_json) });
      } catch {
        // Parser messages may echo user input.
      }
    }
    if (!event || event.eventId !== row.event_id) throw new Error(`Geçersiz D1 kaydı (satır ${index + 1}).`);
    const record = { ...event, receivedAt: row.received_at };
    const previous = events.get(event.eventId);
    if (previous) {
      if (JSON.stringify(previous) !== JSON.stringify(record)) {
        throw new Error(`Çelişen olay kaydı (satır ${index + 1}).`);
      }
      duplicates++;
    } else {
      events.set(event.eventId, record);
    }
  }
  return {
    events: [...events.values()].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.eventId.localeCompare(b.eventId)),
    duplicates
  };
}

function statistics(events) {
  return Object.fromEntries(ARMS.map(arm => {
    const subset = events.filter(event => event.selectedStrategy === arm);
    const helpful = subset.filter(event => event.vote === "helpful").length;
    const unhelpful = subset.filter(event => event.vote === "unhelpful").length;
    return [arm, { exposures: subset.length, votes: helpful + unhelpful, helpful, unhelpful,
      unrated: subset.length - helpful - unhelpful }];
  }));
}

function contextKey(event) {
  return `${event.reasonType}:${event.features.join("")}`;
}

function modelInput(event) {
  const [context, condition, tradeoff, general, lengthBand] = event.features;
  return [1, Number(event.reasonType === "evidence"), Number(event.reasonType === "principle"),
    context, condition, tradeoff, general, lengthBand / 3];
}

function trainCandidate(events) {
  const armCountsByContext = new Map();
  for (const event of events) {
    const key = contextKey(event);
    if (!armCountsByContext.has(key)) armCountsByContext.set(key, { contextual: 0, standard: 0 });
    armCountsByContext.get(key)[event.selectedStrategy]++;
  }
  const supportedContexts = [...armCountsByContext]
    .filter(([, counts]) => ARMS.every(arm => counts[arm] >= MINIMUM_CONTEXT_EXPOSURES_PER_ARM))
    .map(([key]) => key).sort();

  const models = Object.fromEntries(ARMS.map(arm => [arm, fitFollowUpLogistic(events
    .filter(event => event.selectedStrategy === arm)
    .map(event => ({ input: modelInput(event), target: Number(event.vote === "helpful") })))]));
  return { version: "follow-up-helpfulness-v1", policyVersion: FOLLOW_UP_MODEL.version,
    minimumPredictedGain: MINIMUM_PREDICTED_GAIN, supportedContexts, models };
}

function score(model, input) {
  const logit = model.weights.reduce((sum, weight, index) => sum + weight * input[index + 1], model.bias);
  return 1 / (1 + Math.exp(-logit));
}

function evaluatePolicies(events, candidate) {
  const supported = new Set(candidate.supportedContexts);
  const summary = Object.fromEntries(["candidate", "currentModel", "standard08_4"].map(name => [
    name, { selectedStandard: 0, matchedExposures: 0, matchedVotes: 0, weightedHelpful: 0 }
  ]));
  let supportedExposures = 0;
  for (const event of events) {
    const hasSupport = supported.has(contextKey(event));
    supportedExposures += Number(hasSupport);
    const input = modelInput(event);
    const chooseStandard = hasSupport && (
      score(candidate.models.standard, input) - score(candidate.models.contextual, input) >= candidate.minimumPredictedGain
    );
    // 11.2 randomized only when the incumbent cleared its threshold and both questions passed the repeat guard.
    const actions = { candidate: chooseStandard ? "standard" : "contextual", currentModel: "contextual", standard08_4: "standard" };
    for (const [name, action] of Object.entries(actions)) {
      const policy = summary[name];
      policy.selectedStandard += Number(action === "standard");
      if (action !== event.selectedStrategy) continue;
      policy.matchedExposures++;
      policy.matchedVotes += Number(event.vote !== null);
      policy.weightedHelpful += Number(event.vote === "helpful") / event.selectionProbability;
    }
  }

  const policies = Object.fromEntries(Object.entries(summary).map(([name, { weightedHelpful, ...counts }]) =>
    [name, { ...counts, helpfulVotesPerSubmittedExposureIps: weightedHelpful / events.length }]));
  const rate = name => policies[name].helpfulVotesPerSubmittedExposureIps;
  return { supportedExposures, policies, candidateDifferencePercentagePoints: {
    vsCurrentModel: (rate("candidate") - rate("currentModel")) * 100,
    vsStandard08_4: (rate("candidate") - rate("standard08_4")) * 100
  } };
}

export function evaluateFollowUpLearningExport(exported, holdoutFrom) {
  if (!validInstant(holdoutFrom)) throw new Error("Karşılaştırma başlangıcını UTC milisaniyeli ISO biçiminde ver.");
  if (!Array.isArray(exported) || exported.length !== 1 || exported[0]?.success !== true || !Array.isArray(exported[0].results)) {
    throw new Error("Tek bir başarılı D1 sorgusunun JSON çıktısını ver.");
  }

  const { events, duplicates } = readEvents(exported[0].results);
  const train = events.filter(event => event.receivedAt < holdoutFrom);
  const holdout = events.filter(event => event.receivedAt >= holdoutFrom);
  const trainingCounts = statistics(train);
  const holdoutCounts = statistics(holdout);
  const enoughVotes = counts => ARMS.every(arm => counts[arm].votes >= MINIMUM_VOTES_PER_ARM);
  const candidate = enoughVotes(trainingCounts) ? trainCandidate(train) : null;
  const comparison = candidate && enoughVotes(holdoutCounts) ? evaluatePolicies(holdout, candidate) : null;
  return {
    schemaVersion: 1,
    evidence: "submitted_randomized_overlap_only",
    holdoutFrom,
    minimumVotesPerArmAndPartition: MINIMUM_VOTES_PER_ARM,
    duplicates,
    training: trainingCounts,
    holdout: holdoutCounts,
    status: !candidate ? "insufficient_training_votes" : !comparison ? "insufficient_holdout_votes" : "exploratory_comparison",
    candidate,
    comparison
  };
}
