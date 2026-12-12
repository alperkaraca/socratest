/**
 * Philosopher & Archetype Matching Pure Domain Helpers (Phase 5B).
 *
 * Product-layer deterministic Euclidean matching over SocraTest's 6 philosophical
 * axes. Explicit dependencies with safe static-catalog defaults; zero DOM or
 * global state access.
 */

import { AXES } from "../data/dialogue-taxonomy.js";
import { ARCHETYPES } from "../data/archetypes.js";
import { PHILOSOPHERS_POOL } from "../data/philosophers.js";

function defaultClamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function matchClosestPhilosophers(
  vectors,
  { axes = AXES, philosophersPool = PHILOSOPHERS_POOL } = {}
) {
  const safeVectors = vectors && typeof vectors === "object" ? vectors : {};
  const scored = philosophersPool.map(p => {
    let sumSq = 0;
    axes.forEach(ax => {
      const diff = (safeVectors[ax.key] || 0) - (p.vector[ax.key] || 0);
      sumSq += diff * diff;
    });
    return { ...p, dist: Math.sqrt(sumSq) };
  });
  scored.sort((a, b) => a.dist - b.dist);
  return scored.slice(0, 2);
}

export function computeArchetype({
  vectors = {},
  archetypes = ARCHETYPES,
  axes = AXES,
  aiMatchedPhilosophers = [],
  philosophersPool = PHILOSOPHERS_POOL,
  matchPhilosophers = matchClosestPhilosophers,
  clampFn = defaultClamp
} = {}) {
  const safeVectors = vectors && typeof vectors === "object" ? vectors : {};
  let best = archetypes[0];
  let bestDist = Infinity;
  archetypes.forEach(arch => {
    let sumSq = 0;
    axes.forEach(ax => {
      const diff = (safeVectors[ax.key] || 0) - (arch.vector[ax.key] || 0);
      sumSq += diff * diff;
    });
    const dist = Math.sqrt(sumSq);
    if (dist < bestDist) {
      bestDist = dist;
      best = arch;
    }
  });
  const axisCount = axes.length || 6;
  const maxDist = Math.sqrt(axisCount * 200 * 200);
  const matchPct = clampFn(Math.round((1 - bestDist / (maxDist * 0.55)) * 100), 64, 98);
  const matchedPhilosophers = (Array.isArray(aiMatchedPhilosophers) && aiMatchedPhilosophers.length >= 2)
    ? aiMatchedPhilosophers
    : matchPhilosophers(safeVectors, { axes, philosophersPool });
  return {
    ...best,
    matchPct,
    matchedPhilosophers,
    philosopher: matchedPhilosophers.map(p => p.name).join(" & "),
    quoteAuthor: best.quoteAuthor || best.philosopher,
    quoteWork: best.quoteWork || ""
  };
}
