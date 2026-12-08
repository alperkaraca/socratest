const MINIMUM_RATINGS_PER_PATH = 20;

function measure(row) {
  // Derive the denominator from the votes rather than trusting a cached total.
  const helpful = Number.isSafeInteger(row?.helpful) && row.helpful >= 0 ? row.helpful : 0;
  const unhelpful = Number.isSafeInteger(row?.unhelpful) && row.unhelpful >= 0 ? row.unhelpful : 0;
  const rated = helpful + unhelpful;
  return { helpful, unhelpful, rated, helpfulShare: rated ? helpful / rated : null };
}

export function buildFollowUpQualityReview(feedback, modelVersion) {
  const model = measure(feedback?.model);
  const standard = measure(feedback?.standard);
  const ready = Math.min(model.rated, standard.rated) >= MINIMUM_RATINGS_PER_PATH;

  return {
    schemaVersion: 1,
    modelVersion,
    evidence: "voluntary_nonrandom_feedback",
    minimumRatingsPerPath: MINIMUM_RATINGS_PER_PATH,
    status: ready ? "manual_review" : "insufficient_feedback",
    model,
    standard,
    differenceInPercentagePoints: ready ? (model.helpfulShare - standard.helpfulShare) * 100 : null
  };
}
