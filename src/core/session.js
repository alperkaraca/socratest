import { acceptDraft, MAX_ACCEPTED, RELATIONS, SCHEMA_VERSION } from "./model.js";
import { buildGraph } from "./graph.js";

// Session implementation of the boundary a future D1 repository can load/save.
export function createSession() {
  let sequence = 0;
  const records = new Map();
  let relations = [];

  return {
    accept(draft, source, origin, replaceId) {
      const previous = replaceId ? records.get(replaceId) : null;
      if (replaceId && !previous) throw new Error("Önerme artık oturumda bulunmuyor.");
      if (!previous && records.size >= MAX_ACCEPTED) throw new Error("Oturumda en fazla 24 önerme tutulabilir.");
      const id = previous?.id || `p${sequence + 1}`;
      const record = acceptDraft(draft, source, id, origin);
      if (previous) record.revision = previous.revision + 1;
      else { sequence++; record.revision = 1; }
      records.set(id, record);
      return record;
    },
    remove(id) {
      records.delete(id);
      relations = relations.filter(edge => edge.source !== id && edge.target !== id);
    },
    relate(source, target, relation) {
      if (source === target || !records.has(source) || !records.has(target) || !RELATIONS.includes(relation)) {
        throw new Error("İlişki için iki farklı doğrulanmış önerme seç.");
      }
      if (relations.some(edge => edge.source === source && edge.target === target && edge.relation === relation)) return;
      if (relations.length >= 48) throw new Error("Oturumda en fazla 48 kullanıcı ilişkisi kurulabilir.");
      relations.push({ source, target, relation });
    },
    unrelate(source, target, relation) {
      relations = relations.filter(edge => edge.source !== source || edge.target !== target || edge.relation !== relation);
    },
    snapshot() {
      return structuredClone({ version: SCHEMA_VERSION, propositions: [...records.values()], relations });
    },
    graph() { return buildGraph([...records.values()], relations); },
    clear() { sequence = 0; records.clear(); relations = []; }
  };
}
