import { getRecurringReasonPair } from "./dialogue-reasoning-profile.js";
import { FOLLOW_UP_MODEL } from "./follow-up-model.js";
import { contextualFollowUpScore } from "./follow-up-model-features.js";

const FOLLOW_UPS = {
  consequence: {
    question: "Önemsediğin iki sonuç farklı kararları desteklerse hangisine öncelik verirsin?",
    explanation: "İki ayrı adımda beklenen sonuçlara dayandın. Sonuçlar farklı kararları desteklediğinde hangisine öncelik vereceğini anlamak için soruyorum."
  },
  evidence: {
    question: "Dayandığın iki gerekçeyi sınamak için nasıl bir gözlem yapardın?",
    explanation: "İki ayrı adımda kanıta veya gözleme dayandın. Bu dayanakları nasıl sınayabileceğini düşünmen için soruyorum."
  },
  principle: {
    question: "Dayandığın iki ilke aynı durumda farklı kararlar gerektirirse aralarında nasıl seçim yaparsın?",
    explanation: "İki ayrı adımda ilke veya haklara dayandın. Bunlar farklı kararları desteklerse hangi ölçütü kullanacağını anlamak için soruyorum."
  }
};

const CONTEXTUAL_FOLLOW_UPS = {
  consequence: {
    question: "Bu iki sonucun da mümkün olduğu somut bir durumda kararını vermeden önce neyi kontrol ederdin?",
    explanation: "İki adımda olası sonuçlara dayandın. Bu sonuçları somut bir karara varmadan önce nasıl değerlendireceğini anlamak için soruyorum."
  },
  evidence: {
    question: "Sözünü ettiğin durumda hangi yeni ölçüm veya gözlem bu iki dayanağı ayrı ayrı sınardı?",
    explanation: "İki adımda kanıta veya gözleme dayandın. Somut durumda bu dayanakları değerlendirmek için hangi yeni bilgiye ihtiyaç duyacağını anlamak için soruyorum."
  },
  principle: {
    question: "Sözünü ettiğin durumda iki gerekçeni de gözeten somut bir karar nasıl olurdu?",
    explanation: "İki adımda ilke veya haklara dayandın. Bu dayanakları tek bir somut kararda nasıl uygulayacağını anlamak için soruyorum."
  }
};

export function buildPatternGroundedFollowUp(transcript) {
  const pattern = getRecurringReasonPair(transcript);
  if (!pattern) return null;

  return {
    kind: "reason_pattern",
    reasonType: pattern.type,
    sources: pattern.sources,
    ...FOLLOW_UPS[pattern.type]
  };
}


export function buildPatternGroundedCandidates(transcript) {
  const standard = buildPatternGroundedFollowUp(transcript);
  if (!standard) return [];

  const score = contextualFollowUpScore(FOLLOW_UP_MODEL, standard.sources.map(source => source.quote));
  if (!Number.isFinite(score) || score < FOLLOW_UP_MODEL.threshold) return [standard];

  return [{
    ...standard,
    ...CONTEXTUAL_FOLLOW_UPS[standard.reasonType],
    modelVersion: FOLLOW_UP_MODEL.version
  }, standard];
}
