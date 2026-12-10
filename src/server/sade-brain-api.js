/**
 * Socratest Sprint 15–18 — /api/sade-brain D1 Handler
 * SADE Kalıcı Büyüme API'si — Metinsiz hamle, konu bağlamı ve ton sinyallerini
 * tek atomik D1 upsert işlemiyle kaydeder, oy değişimi ve oy geri almayı destekler.
 */
import { SADE_BRAIN_MODEL, validateSadeBrainSignal } from "../strategy/sade-brain-model.js";

const MAX_SIGNAL_BYTES = 512;

function reply(status, body, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers }
  });
}

async function readSignalJson(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_SIGNAL_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > MAX_SIGNAL_BYTES) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function isMissingTopicColumnError(err) {
  const msg = String(err?.message || err || "").toLowerCase();
  return msg.includes("topic_bucket") || msg.includes("no such column") || msg.includes("has no column");
}

export async function handleSadeBrainRequest(request, env) {
  const db = env?.SOCRATEST_DB;

  if (request.method === "GET") {
    if (!db) {
      return reply(200, {
        ok: true,
        modelVersion: SADE_BRAIN_MODEL.modelVersion,
        trainedSignals: SADE_BRAIN_MODEL.trainedSignals,
        totalSignals: 0,
        hybridSignals: 0,
        localSignals: 0,
        topMove: null,
        topTopic: null,
        topicBreakdown: [],
        dbConnected: false
      });
    }
    try {
      const [totalsRes, topMoveRes] = await db.batch([
        db.prepare(`SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN source_mode = 'gemini' THEN 1 ELSE 0 END) AS hybrid_count,
          SUM(CASE WHEN source_mode = 'local' THEN 1 ELSE 0 END) AS local_count
          FROM sade_brain_signals`),
        db.prepare(`SELECT move_type, COUNT(*) AS cnt
          FROM sade_brain_signals
          GROUP BY move_type
          ORDER BY cnt DESC, move_type ASC
          LIMIT 1`)
      ]);
      const row = totalsRes?.results?.[0] || {};
      const top = topMoveRes?.results?.[0] || null;

      let topicBreakdown = [];
      let topTopic = null;
      try {
        const topicRes = await db.prepare(
          `SELECT topic_bucket, COUNT(*) AS cnt
           FROM sade_brain_signals
           GROUP BY topic_bucket
           ORDER BY cnt DESC, topic_bucket ASC
           LIMIT 7`
        ).all();
        topicBreakdown = (topicRes?.results || []).map(r => ({
          topicBucket: r.topic_bucket || "general",
          count: Number(r.cnt) || 0
        }));
        const nonGeneral = topicBreakdown.find(t => t.topicBucket !== "general" && t.count > 0);
        topTopic = nonGeneral?.topicBucket || topicBreakdown[0]?.topicBucket || null;
      } catch {
        topicBreakdown = [];
        topTopic = null;
      }

      return reply(200, {
        ok: true,
        modelVersion: SADE_BRAIN_MODEL.modelVersion,
        trainedSignals: SADE_BRAIN_MODEL.trainedSignals,
        totalSignals: Number(row.total) || 0,
        hybridSignals: Number(row.hybrid_count) || 0,
        localSignals: Number(row.local_count) || 0,
        topMove: top?.move_type || null,
        topTopic,
        topicBreakdown,
        dbConnected: true
      });
    } catch {
      return reply(200, {
        ok: true,
        modelVersion: SADE_BRAIN_MODEL.modelVersion,
        trainedSignals: SADE_BRAIN_MODEL.trainedSignals,
        totalSignals: 0,
        hybridSignals: 0,
        localSignals: 0,
        topMove: null,
        topTopic: null,
        topicBreakdown: [],
        dbConnected: false
      });
    }
  }

  if (request.method !== "POST") {
    return reply(405, { code: "method_not_allowed" }, { Allow: "GET, POST" });
  }
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return reply(403, { code: "origin_not_allowed" });
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, { code: "unsupported_media_type" });
  }

  const signal = validateSadeBrainSignal(await readSignalJson(request));
  if (!signal) {
    return reply(400, { code: "invalid_signal" });
  }
  if (!db) {
    return reply(503, { code: "unavailable" });
  }

  try {
    // Atomic single-statement upsert prevents race conditions between concurrent
    // impression insert and vote update, and explicitly supports clearing a vote (clearFeedback: true).
    const existing = await db.prepare(
      `SELECT feedback, guided_preference FROM sade_brain_signals WHERE signal_id = ? LIMIT 1`
    ).bind(signal.signalId).first();

    const feedbackUpdateExpr = signal.clearFeedback
      ? "NULL"
      : "COALESCE(excluded.feedback, sade_brain_signals.feedback)";

    const upsertWithTopicSql = `
      INSERT INTO sade_brain_signals (signal_id, move_type, tone_register, source_mode, guided_preference, feedback, topic_bucket)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(signal_id) DO UPDATE SET
        feedback = ${feedbackUpdateExpr},
        guided_preference = COALESCE(excluded.guided_preference, sade_brain_signals.guided_preference),
        topic_bucket = CASE
          WHEN sade_brain_signals.topic_bucket = 'general' AND excluded.topic_bucket != 'general'
          THEN excluded.topic_bucket
          ELSE sade_brain_signals.topic_bucket
        END
    `;

    const upsertLegacySql = `
      INSERT INTO sade_brain_signals (signal_id, move_type, tone_register, source_mode, guided_preference, feedback)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(signal_id) DO UPDATE SET
        feedback = ${feedbackUpdateExpr},
        guided_preference = COALESCE(excluded.guided_preference, sade_brain_signals.guided_preference)
    `;

    try {
      await db.prepare(upsertWithTopicSql).bind(
        signal.signalId,
        signal.moveType,
        signal.toneRegister,
        signal.sourceMode,
        signal.guidedPreference,
        signal.clearFeedback ? null : signal.feedback,
        signal.topicBucket || "general"
      ).run();
    } catch (err) {
      if (!isMissingTopicColumnError(err)) throw err;
      await db.prepare(upsertLegacySql).bind(
        signal.signalId,
        signal.moveType,
        signal.toneRegister,
        signal.sourceMode,
        signal.guidedPreference,
        signal.clearFeedback ? null : signal.feedback
      ).run();
    }

    if (!existing) {
      return reply(201, { ok: true, code: "recorded", signalId: signal.signalId });
    }

    const nextFeedback = signal.clearFeedback
      ? null
      : (signal.feedback !== null ? signal.feedback : existing.feedback);
    const nextPref = signal.guidedPreference !== null ? signal.guidedPreference : existing.guided_preference;

    if (nextFeedback === existing.feedback && nextPref === existing.guided_preference) {
      return reply(200, { ok: true, code: "already_recorded", signalId: signal.signalId });
    }
    return reply(200, { ok: true, code: "updated", signalId: signal.signalId });
  } catch {
    return reply(503, { code: "unavailable" });
  }
}
