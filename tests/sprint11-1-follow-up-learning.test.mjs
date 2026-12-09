import test from "node:test";
import assert from "node:assert/strict";
import {
  createFollowUpLearningEvents,
  followUpLearningFeatures,
  FOLLOW_UP_LEARNING_STORAGE_KEY
} from "../src/strategy/follow-up-learning-events.js";

const eventId = "00000000-0000-4000-8000-000000000001";

test("öğrenme özellikleri dört sinyal ve yaklaşık uzunluktan oluşur", () => {
  assert.deepEqual(followUpLearningFeatures(["dün okulda ciddi zarar doğdu", "bugün hastanede bekleme riski arttı"]), [1, 0, 0, 0, 1]);
  assert.deepEqual(followUpLearningFeatures(["eğer gerekirse bir yandan herkes düşünür"]), [0, 1, 1, 1, 0]);
  assert.equal(followUpLearningFeatures(["kelime ".repeat(22)])[4], 3);
});

test("öğrenme kaydı tek gösterimin oyunu günceller ve yalnızca izinli alanları dışa aktarır", () => {
  let saved = null;
  const storage = {
    getItem: key => key === FOLLOW_UP_LEARNING_STORAGE_KEY ? saved : null,
    setItem: (key, value) => { assert.equal(key, FOLLOW_UP_LEARNING_STORAGE_KEY); saved = value; }
  };
  const store = createFollowUpLearningEvents(storage, () => eventId);
  const input = { arm: "standard", policyVersion: "follow-up-selection-v1", reasonType: "consequence",
    features: [1, 0, 0, 0, 1], question: "metin-kanaryasi", dialogueId: "diyalog-kanaryasi" };
  assert.equal(store.recordExposure(input), eventId);
  assert.equal(store.recordExposure(input), null);
  assert.equal(store.report().events[0].vote, null);
  store.changeVote(eventId, "helpful");
  store.changeVote(eventId, "unhelpful");
  assert.equal(store.report().events[0].vote, "unhelpful");
  store.changeVote(eventId, "bad-vote");
  assert.equal(store.report().events[0].vote, "unhelpful");
  store.changeVote(eventId, null);
  assert.deepEqual(store.report().events, [{
    eventId, policyVersion: input.policyVersion, featureVersion: "follow-up-features-binned-v1",
    reasonType: "consequence", features: input.features, eligibleStrategies: ["contextual", "standard"],
    selectedStrategy: "standard", selectionProbability: 0.5, vote: null
  }]);
  assert(!saved.includes("kanaryasi"));
  const dirty = JSON.parse(saved);
  dirty.events[0].rawText = "gizli-canary";
  dirty.events[0].features = [...input.features];
  dirty.events.push({ ...dirty.events[0], eventId: "invalid" });
  saved = JSON.stringify(dirty);
  assert.deepEqual(createFollowUpLearningEvents(storage).report(), store.report());
});

test("sekme deposu engellendiğinde olay açık sayfada kalır", () => {
  const blocked = () => { throw new Error("Depo engellendi"); };
  const store = createFollowUpLearningEvents({ getItem: blocked, setItem: blocked }, () => eventId);
  assert.equal(store.recordExposure({
    arm: "model", policyVersion: "follow-up-selection-v1", reasonType: "evidence", features: [0, 1, 0, 0, 2]
  }), eventId);
  assert.equal(store.report().events[0].selectedStrategy, "contextual");
});
