/**
 * SADE Experimental Protocol Registry — Deterministic Canonical Serialization & Fingerprinting (Phase 5G.1)
 *
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 */
import crypto from "node:crypto";

function canonicalizeValue(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  const sorted = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] !== undefined) {
      sorted[key] = canonicalizeValue(value[key]);
    }
  }
  return sorted;
}

/**
 * Produces deterministic canonical JSON with recursively sorted object keys.
 */
export function canonicalJsonStringify(obj) {
  return JSON.stringify(canonicalizeValue(obj));
}

/**
 * Strips the self-referential `fingerprint` field and computes SHA-256 over the
 * canonical serialization of the protocol body.
 */
export function computeProtocolFingerprint(protocol) {
  if (!protocol || typeof protocol !== "object" || Array.isArray(protocol)) {
    throw new TypeError("Protocol must be a plain object to compute fingerprint.");
  }
  const { fingerprint: _ignored, ...body } = protocol;
  const canonical = canonicalJsonStringify(body);
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

/**
 * Verifies that a frozen/amended protocol's recorded fingerprint matches its
 * current canonical content, detecting silent mutations after freeze.
 */
export function verifyProtocolIntegrity(protocol) {
  const computed = computeProtocolFingerprint(protocol);
  const recorded = typeof protocol.fingerprint === "string" ? protocol.fingerprint : null;
  if (!recorded) {
    return {
      valid: false,
      reason: "missing_fingerprint",
      computed,
      recorded: null
    };
  }
  if (recorded !== computed) {
    return {
      valid: false,
      reason: "frozen_protocol_tampered",
      computed,
      recorded
    };
  }
  return {
    valid: true,
    reason: "ok",
    computed,
    recorded
  };
}
