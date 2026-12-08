import { getRecurringReasonPair } from "./dialogue-reasoning-profile.js";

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
