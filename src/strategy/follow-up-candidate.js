import { FOLLOW_UP_MODEL } from "./follow-up-model.js";

export const FOLLOW_UP_CANDIDATE_VERSION = "follow-up-helpfulness-v1";
export const MINIMUM_PREDICTED_GAIN = 0.03;
const CONTEXT_KEY = /^(?:consequence|evidence|principle):[01]{4}[0-3]$/;

export function followUpContextKey({ reasonType, features }) {
  return `${reasonType}:${features.join("")}`;
}

export function followUpCandidateInput({ reasonType, features }) {
  const [context, condition, tradeoff, general, lengthBand] = features;
  return [1, Number(reasonType === "evidence"), Number(reasonType === "principle"),
    context, condition, tradeoff, general, lengthBand / 3];
}

function validModel(model) {
  const validWeight = value => Number.isFinite(value) && Math.abs(value) <= 1000;
  return validWeight(model?.bias) && Array.isArray(model.weights) && model.weights.length === 7
    && Array.from(model.weights).every(validWeight);
}

function score(model, input) {
  const logit = model.weights.reduce((sum, weight, index) => sum + weight * input[index + 1], model.bias);
  return 1 / (1 + Math.exp(-logit));
}

export function createFollowUpCandidateSelector(candidate) {
  if (candidate?.version !== FOLLOW_UP_CANDIDATE_VERSION || candidate.policyVersion !== FOLLOW_UP_MODEL.version
    || candidate.minimumPredictedGain !== MINIMUM_PREDICTED_GAIN
    || !Array.isArray(candidate.supportedContexts) || candidate.supportedContexts.length > 192
    || !Array.from(candidate.supportedContexts).every(key => typeof key === "string" && CONTEXT_KEY.test(key))
    || !validModel(candidate.models?.standard) || !validModel(candidate.models?.contextual)) return null;

  const supportedContexts = new Set(candidate.supportedContexts);
  const copyModel = ({ bias, weights }) => ({ bias, weights: [...weights] });
  const standard = copyModel(candidate.models.standard);
  const contextual = copyModel(candidate.models.contextual);
  return event => {
    const supported = supportedContexts.has(followUpContextKey(event));
    if (!supported) return { supported, strategy: "contextual" };
    const input = followUpCandidateInput(event);
    const gain = score(standard, input) - score(contextual, input);
    return { supported, strategy: gain >= MINIMUM_PREDICTED_GAIN ? "standard" : "contextual" };
  };
}
