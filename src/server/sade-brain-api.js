/**
 * Socratest Sprint 15 — /api/sade-brain D1 Handler
 * SADE Kalıcı Büyüme API'si — Metinsiz hamle/ton sinyallerini D1 veritabanına kaydeder
 * ve küresel büyüme özetini döner.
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
      return reply(200, {
        ok: true,
        modelVersion: SADE_BRAIN_MODEL.modelVersion,
        trainedSignals: SADE_BRAIN_MODEL.trainedSignals,
        totalSignals: Number(row.total) || 0,
        hybridSignals: Number(row.hybrid_count) || 0,
        localSignals: Number(row.local_count) || 0,
        topMove: top?.move_type || null,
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
    const insert = await db.prepare(
      `INSERT INTO sade_brain_signals (signal_id, move_type, tone_register, source_mode, guided_preference, feedback)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(signal_id) DO NOTHING`
    ).bind(
      signal.signalId,
      signal.moveType,
      signal.toneRegister,
      signal.sourceMode,
      signal.guidedPreference,
      signal.feedback
    ).run();

    if (insert?.meta?.changes === 1) {
      return reply(201, { ok: true, code: "recorded" });
    }
    return reply(200, { ok: true, code: "already_recorded" });
  } catch {
    return reply(503, { code: "unavailable" });
  }
}
