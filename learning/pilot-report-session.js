export const PILOT_SESSION_KEY = "socratest-pilot-screen-session";
const SESSION_FORMAT = "socratest-pilot-session";
const SESSION_VERSION = 1;

export function serializePilotSession(submissions) {
  return JSON.stringify({ format: SESSION_FORMAT, schemaVersion: SESSION_VERSION, submissions }, null, 2);
}

export function parsePilotSession(text) {
  let session;
  try {
    session = JSON.parse(text.trim());
  } catch {
    throw new Error("Yedek geçerli JSON değil.");
  }
  if (session?.format !== SESSION_FORMAT || session.schemaVersion !== SESSION_VERSION
    || !Array.isArray(session.submissions)) {
    throw new Error("Bu dosya desteklenen bir SocraTest oturum yedeği değil.");
  }
  return session.submissions.map(record => {
    if (typeof record?.code !== "string" || typeof record.source !== "string") {
      throw new Error("Yedekte katılımcı kodu veya kayıt kaynağı eksik.");
    }
    const { code, source, text, readError } = record;
    if (typeof text === "string" && readError === undefined) return { code, source, text };
    if (typeof readError === "string" && readError.trim() && text === undefined) return { code, source, readError };
    throw new Error("Yedekte eksik veya geçersiz kayıt var.");
  });
}
