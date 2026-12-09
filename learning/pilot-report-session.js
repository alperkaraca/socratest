export const PILOT_SESSION_KEY = "socratest-pilot-screen-session";
const SESSION_FORMAT = "socratest-pilot-session";
const SESSION_VERSION = 1;

export function serializePilotSession(submissions, resolutions = []) {
  return JSON.stringify({
    format: SESSION_FORMAT, schemaVersion: SESSION_VERSION, submissions,
    ...(resolutions.length ? { resolutions } : {})
  }, null, 2);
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
  const submissions = session.submissions.map(record => {
    if (typeof record?.code !== "string" || typeof record.source !== "string") {
      throw new Error("Yedekte katılımcı kodu veya kayıt kaynağı eksik.");
    }
    const { code, source, text, readError } = record;
    if (typeof text === "string" && readError === undefined) return { code, source, text };
    if (typeof readError === "string" && readError.trim() && text === undefined) return { code, source, readError };
    throw new Error("Yedekte eksik veya geçersiz kayıt var.");
  });
  const resolutions = session.resolutions === undefined ? [] : session.resolutions;
  if (!Array.isArray(resolutions) || resolutions.some(choice =>
    typeof choice?.code !== "string" || typeof choice.selected !== "string"
    || !Array.isArray(choice.candidates) || choice.candidates.length < 2
    || !choice.candidates.every(candidate => typeof candidate === "string")
    || !choice.candidates.includes(choice.selected)
  )) throw new Error("Yedekte geçersiz bir çelişki seçimi var.");
  return {
    submissions,
    resolutions: resolutions.map(({ code, candidates, selected }) => ({ code, candidates, selected }))
  };
}
