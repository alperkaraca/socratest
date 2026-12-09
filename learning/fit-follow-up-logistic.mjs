// Full-batch logistic regression with L2 regularization.
export function fitFollowUpLogistic(rows) {
  const weights = Array(rows[0].input.length).fill(0);
  for (let step = 0; step < 2500; step++) {
    const gradient = weights.map(() => 0);
    for (const { input, target } of rows) {
      const logit = weights.reduce((sum, weight, index) => sum + weight * input[index], 0);
      const error = 1 / (1 + Math.exp(-logit)) - target;
      for (const [index, feature] of input.entries()) gradient[index] += error * feature;
    }
    for (const [index, weight] of weights.entries()) {
      const regularization = index === 0 ? 0 : 0.015 * weight;
      weights[index] -= 0.25 * (gradient[index] / rows.length + regularization);
    }
  }
  const [bias, ...coefficients] = weights.map(value => Math.round(value * 1e6) / 1e6);
  return { bias, weights: coefficients };
}
