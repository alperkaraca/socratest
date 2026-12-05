import { acceptDraft, MAX_ACCEPTED, RELATIONS, SCHEMA_VERSION } from "./model.js";
export { MAX_ACCEPTED };
import { buildGraph } from "./graph.js";

// Session implementation of the boundary a future D1 repository can load/save.
export function createSession() {
  let sequence = 0;
  const records = new Map();
  let relations = [];
  let rejected = [];

  return {
    accept(draft, source, origin, replaceId) {
      const previous = replaceId ? records.get(replaceId) : null;
      if (replaceId && !previous) throw new Error("Önerme artık oturumda bulunmuyor.");
      if (!previous && records.size >= MAX_ACCEPTED) throw new Error("Oturumda en fazla 24 önerme tutulabilir.");
      const id = previous?.id || `p${sequence + 1}`;
      const nextRevision = previous ? previous.revision + 1 : 1;
      const record = acceptDraft(draft, source, id, origin, nextRevision);
      if (draft && typeof draft.stage === "number") record.stage = draft.stage;
      if (draft && typeof draft.stageLabel === "string") record.stageLabel = draft.stageLabel;
      if (!previous) sequence++;
      records.set(id, record);
      return record;
    },
    acceptMany(items) {
      if (!Array.isArray(items) || items.length === 0) return [];
      const newCount = items.filter(it => !it?.replaceId).length;
      if (records.size + newCount > MAX_ACCEPTED) {
        throw new Error(`Oturumda en fazla ${MAX_ACCEPTED} önerme tutulabilir.`);
      }
      const before = this.snapshot();
      const accepted = [];
      try {
        for (const item of items) {
          if (!item || typeof item !== "object") {
            throw new TypeError("Geçersiz önerme taslağı.");
          }
          const rec = this.accept(item.draft, item.source, item.origin, item.replaceId);
          accepted.push(rec);
        }
        return accepted;
      } catch (err) {
        this.restore(before);
        throw err;
      }
    },
    revise(id, patch = {}) {
      const previous = records.get(id);
      if (!previous) throw new Error("Revize edilecek önerme oturumda bulunamadı.");
      const merged = {
        quote: previous.quote,
        statement: patch.statement !== undefined ? patch.statement : previous.statement,
        concept: patch.concept !== undefined ? patch.concept : previous.concept,
        modality: patch.modality !== undefined ? patch.modality : previous.modality,
        scope: patch.scope !== undefined ? patch.scope : previous.scope,
        kind: patch.kind !== undefined ? patch.kind : previous.kind,
        atom: patch.atom !== undefined ? patch.atom : previous.atom,
        negated: patch.negated !== undefined ? Boolean(patch.negated) : previous.negated,
        conditions: patch.conditions !== undefined ? patch.conditions : previous.conditions,
        exceptions: patch.exceptions !== undefined ? patch.exceptions : previous.exceptions,
        reasons: patch.reasons !== undefined ? patch.reasons : previous.reasons,
        values: patch.values !== undefined ? patch.values : previous.values,
        stage: previous.stage,
        stageLabel: previous.stageLabel
      };
      return this.accept(merged, previous.quote, previous.origin, id);
    },
    reject(draft, reason = "user_rejected") {
      if (rejected.length >= 48) rejected.shift();
      const entry = {
        quote: draft && typeof draft.quote === "string" ? draft.quote : "",
        reason,
        status: "rejected",
        timestamp: Date.now()
      };
      rejected.push(entry);
      return entry;
    },
    get(id) {
      const item = records.get(id);
      return item ? structuredClone(item) : null;
    },
    list() {
      return [...records.values()].map(item => structuredClone(item));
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
      return structuredClone({
        version: SCHEMA_VERSION,
        sequence,
        propositions: [...records.values()],
        relations,
        rejected
      });
    },
    restore(snap) {
      sequence = 0;
      records.clear();
      relations = [];
      rejected = [];
      if (!snap || typeof snap !== "object") return;
      const props = Array.isArray(snap.propositions) ? snap.propositions : [];
      for (const item of props) {
        if (!item || typeof item.id !== "string") continue;
        records.set(item.id, structuredClone(item));
        const num = Number.parseInt(item.id.replace(/^p/, ""), 10);
        if (Number.isFinite(num) && num > sequence) sequence = num;
      }
      if (Number.isInteger(snap.sequence) && snap.sequence > sequence) {
        sequence = snap.sequence;
      }
      const rels = Array.isArray(snap.relations) ? snap.relations : [];
      for (const edge of rels) {
        if (edge && records.has(edge.source) && records.has(edge.target) && RELATIONS.includes(edge.relation)) {
          relations.push({ source: edge.source, target: edge.target, relation: edge.relation });
        }
      }
      if (Array.isArray(snap.rejected)) {
        rejected = structuredClone(snap.rejected.slice(-48));
      }
    },
    graph() { return buildGraph([...records.values()], relations); },
    clear() { sequence = 0; records.clear(); relations = []; rejected = []; }
  };
}
