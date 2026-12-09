import { FOLLOW_UP_LEARNING_CONSENT_VERSION, validateFollowUpLearningUpload } from "../strategy/follow-up-learning-events.js";

const MAX_UPLOAD_BYTES = 2048;

function reply(status, code, headers) {
  return Response.json({ code }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

async function readUpload(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_UPLOAD_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > MAX_UPLOAD_BYTES) {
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

export async function handleFollowUpLearningUpload(request, env) {
  if (request.method !== "POST") return reply(405, "method_not_allowed", { Allow: "POST" });
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply(403, "origin_not_allowed");
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, "unsupported_media_type");
  }

  const event = validateFollowUpLearningUpload(await readUpload(request));
  if (!event) return reply(400, "invalid_upload");

  const db = env.SOCRATEST_DB;
  if (!db) return reply(503, "unavailable");
  const eventJson = JSON.stringify(event);
  try {
    const [insert, lookup] = await db.batch([
      db.prepare(`INSERT INTO follow_up_learning_events (event_id, consent_version, event_json)
        VALUES (?, ?, ?) ON CONFLICT(event_id) DO NOTHING`)
        .bind(event.eventId, FOLLOW_UP_LEARNING_CONSENT_VERSION, eventJson),
      db.prepare("SELECT event_json FROM follow_up_learning_events WHERE event_id = ?").bind(event.eventId)
    ]);
    if (insert.meta.changes === 1) return reply(201, "recorded");
    if (lookup.results[0]?.event_json === eventJson) return reply(200, "already_recorded");
    return reply(409, "different_snapshot_already_recorded");
  } catch {
    return reply(503, "unavailable");
  }
}
