import { FOLLOW_UP_MODEL } from "./follow-up-model.js";
import { followUpModelFeatures } from "./follow-up-model-features.js";
import { FOLLOW_UP_PILOT_DESIGN, FOLLOW_UP_PILOT_SELECTION_PROBABILITY } from "./follow-up-pilot.js";

export const FOLLOW_UP_LEARNING_STORAGE_KEY = "socratest_follow_up_learning_v1";
export const FOLLOW_UP_LEARNING_ENDPOINT = "/api/follow-up-learning";
export const FOLLOW_UP_LEARNING_CONSENT_VERSION = 1;
const FEATURE_VERSION = "follow-up-features-binned-v1";
const STRATEGY_BY_ARM = { model: "contextual", standard: "standard" };
const STRATEGIES = Object.values(STRATEGY_BY_ARM);
const REASON_TYPES = ["consequence", "evidence", "principle"];
const VOTES = [null, "helpful", "unhelpful"];
const EVENT_ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const POLICY_VERSION = /^[a-z0-9-]{1,64}$/i;

export function followUpLearningFeatures(quotes) {
  const [context, condition, tradeoff, general, length] = followUpModelFeatures(quotes);
  // Word-count bands are 0–6, 7–13, 14–20 and 21 or more.
  return [context, condition, tradeoff, general, Math.min(3, Math.floor(4 * length))];
}

function safeEvent(event) {
  if (typeof event?.eventId !== "string" || !EVENT_ID.test(event.eventId)
    || typeof event.policyVersion !== "string" || !POLICY_VERSION.test(event.policyVersion)
    || event.featureVersion !== FEATURE_VERSION
    || !REASON_TYPES.includes(event.reasonType) || !STRATEGIES.includes(event.selectedStrategy)
    || !VOTES.includes(event.vote) || event.selectionProbability !== FOLLOW_UP_PILOT_SELECTION_PROBABILITY
    || !Array.isArray(event.features) || event.features.length !== 5
    || !event.features.slice(0, 4).every(flag => flag === 0 || flag === 1)
    || ![0, 1, 2, 3].includes(event.features[4])) return null;

  return {
    eventId: event.eventId,
    policyVersion: event.policyVersion,
    featureVersion: FEATURE_VERSION,
    reasonType: event.reasonType,
    features: [...event.features],
    eligibleStrategies: [...STRATEGIES],
    selectedStrategy: event.selectedStrategy,
    selectionProbability: FOLLOW_UP_PILOT_SELECTION_PROBABILITY,
    vote: event.vote
  };
}

export function validateFollowUpLearningUpload(upload) {
  if (upload?.consentVersion !== FOLLOW_UP_LEARNING_CONSENT_VERSION
    || Object.keys(upload).length !== 2) return null;
  const event = safeEvent(upload.event);
  if (!event || event.policyVersion !== FOLLOW_UP_MODEL.version
    || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(event.eventId)
    || Object.keys(upload.event).length !== Object.keys(event).length
    || !Object.keys(event).every(key => Object.hasOwn(upload.event, key))
    || !Array.isArray(upload.event.eligibleStrategies)
    || upload.event.eligibleStrategies.length !== STRATEGIES.length
    || !STRATEGIES.every((strategy, index) => upload.event.eligibleStrategies[index] === strategy)) return null;
  return event;
}

export function createFollowUpLearningEvents(storage, newId = () => globalThis.crypto?.randomUUID?.()) {
  const events = new Map();
  try {
    const saved = JSON.parse(storage?.getItem(FOLLOW_UP_LEARNING_STORAGE_KEY) ?? "null");
    if (saved?.schemaVersion === 1 && saved.design === FOLLOW_UP_PILOT_DESIGN && Array.isArray(saved.events)) {
      for (const stored of saved.events) {
        const event = safeEvent(stored);
        if (event && !events.has(event.eventId)) events.set(event.eventId, event);
      }
    }
  } catch {
    // Recording continues in the open page if tab storage is unavailable.
  }

  function report() {
    return { schemaVersion: 1, design: FOLLOW_UP_PILOT_DESIGN, events: [...events.values()].map(safeEvent) };
  }

  function save() {
    try {
      storage?.setItem(FOLLOW_UP_LEARNING_STORAGE_KEY, JSON.stringify(report()));
    } catch {
      // Keep the events available for a manual download from the open page.
    }
  }

  return {
    recordExposure({ policyVersion, reasonType, features, arm }) {
      const event = safeEvent({
        eventId: newId(), policyVersion, reasonType, features,
        featureVersion: FEATURE_VERSION, selectedStrategy: STRATEGY_BY_ARM[arm],
        selectionProbability: FOLLOW_UP_PILOT_SELECTION_PROBABILITY, vote: null
      });
      if (!event || events.has(event.eventId)) return null;
      events.set(event.eventId, event);
      save();
      return event.eventId;
    },
    changeVote(eventId, vote) {
      const event = events.get(eventId);
      if (!event || !VOTES.includes(vote) || event.vote === vote) return;
      event.vote = vote;
      save();
    },
    getEvent(eventId) {
      return safeEvent(events.get(eventId));
    },
    report
  };
}
