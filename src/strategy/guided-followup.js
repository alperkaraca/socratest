import { readExplicitReason } from "./answer-grounded-followup.js";

export const GUIDED_FOLLOW_UP_PREFERENCES = [
  { id: "example", label: "Örnek ver" },
  { id: "simple", label: "Daha sade sor" },
  { id: "deep", label: "Derinleştir" }
];

export const GUIDED_OPENINGS = [
  { id: "guided_honesty", domain: "Dürüstlük ve arkadaşlık",
    question: "Bir arkadaşını üzmemek için ondan gerçeği saklar mısın?" },
  { id: "guided_fairness", domain: "Adalet ve emek",
    question: "Bir grup işinde herkes aynı notu mu almalı, daha çok çalışan daha yüksek not mu almalı?",
    example: "Diyelim ki bir öğrenci işin çoğunu yaptı, ama ekipten biri onun tek başına çözemediği bir sorunu çözdü." },
  { id: "guided_ai", domain: "Yapay zekâ ve kararlar",
    question: "Bir işe kimin alınacağına yapay zekâ karar vermeli mi?",
    example: "Diyelim ki yapay zekâ başvuruları hızla inceliyor, ama bir adayın deneyimini özgeçmişindeki boşluk yüzünden gözden kaçırıyor." },
  { id: "guided_freedom", domain: "Özgürlük ve ortak yaşam",
    question: "Komşuların rahatsız oluyorsa evinde ne kadar yüksek sesle müzik dinleyebilmelisin?",
    example: "Diyelim ki evinde bir kutlama var, ama komşun ertesi sabah erkenden işe gidecek ve gürültü yüzünden uyuyamıyor." }
];

export function nextGuidedOpening(previousId, random = Math.random) {
  const previousIndex = GUIDED_OPENINGS.findIndex(({ id }) => id === previousId);
  const nextIndex = previousIndex === -1
    ? Math.floor(random() * GUIDED_OPENINGS.length)
    : (previousIndex + 1) % GUIDED_OPENINGS.length;
  return GUIDED_OPENINGS[nextIndex];
}

const EXAMPLE_QUESTIONS = {
  consequence: "Bu durumda hangi sonucu kararında daha çok önemserdin?",
  evidence: "Karar vermeden önce neyi öğrenmek isterdin?",
  principle: "Bu durumda hangi kurala göre karar verirdin?",
  mixed: "Bu durumda hangi gerekçene daha çok ağırlık verirdin?",
  general: "Gerekçen bu durumda kararını nasıl etkilerdi?"
};

const PROMPTS = {
  consequence: {
    question: "Beklediğin sonuç gerçekleşmezse kararın değişir mi?",
    simple: "İşler düşündüğün gibi gitmezse yine aynı şeyi yapar mısın?",
    deep: "Beklediğin yarar ile doğabilecek zarar çatışırsa kararını hangi ölçüte göre verirsin?",
    example: "Diyelim ki gerçeği saklamak arkadaşını bugün rahatlatıyor, ama yarın vereceği önemli bir kararı zorlaştırıyor.",
    exampleQuestion: "Bu durumda kısa vadeli rahatlığın kararı belirlemesi için ne gerekir?",
    explanation: "Kararını beklediğin sonuca dayandırdığın için bu sonucun kararını nasıl etkilediğine bakıyoruz."
  },
  evidence: {
    question: "Hangi yeni bilgi seni kararını yeniden düşünmeye yöneltir?",
    simple: "Ne görürsen fikrin değişir?",
    deep: "Dayandığın bilgiyi sınamak için hangi gözlemi arardın ve o gözlemi neden yeterli bulurdun?",
    example: "Diyelim ki benzer durumlar yaşamış iki kişi birbirine zıt deneyimler anlatıyor.",
    exampleQuestion: "Bu iki anlatımdan hangisine güveneceğini nasıl değerlendirirsin?",
    explanation: "Dayandığın bilginin hangi koşullarda güçlü kalacağını anlamak için soruyorum."
  },
  principle: {
    question: "Dayandığın kuralı uygulamanın zor olduğu bir durumda da ona uyar mısın?",
    simple: "Bu kurala her zaman uyar mısın?",
    deep: "İki kural birbirine ters düştüğünde birine öncelik vermeni hangi ilke haklı çıkarır?",
    example: "Diyelim ki bir arkadaşın sana sır verdi, ama o sırrı tutmak başka birinin zarar görmesine yol açabilir.",
    exampleQuestion: "Sözünü tutmakla zararı önlemek arasında nasıl karar verirsin?",
    explanation: "Dayandığın kuralın zor bir durumda nasıl uygulanacağını düşünmen için soruyorum."
  },
  mixed: {
    question: "Söylediğin dayanaklardan hangisi kararını en çok etkiliyor?",
    simple: "Kararında en çok neye önem veriyorsun?",
    deep: "Dayanakların farklı kararları desteklerse aralarında nasıl bir öncelik sırası kurarsın?",
    example: "Diyelim ki gerçeği söylemek dürüst davranmanı sağlıyor, ama arkadaşının sana duyduğu güveni sarsabilir.",
    exampleQuestion: "Bu durumda hangi dayanağa daha çok ağırlık verirsin?",
    explanation: "Yanıtında birden fazla dayanak olduğu için bunların kararda nasıl bir araya geldiğine bakıyoruz."
  },
  general: {
    question: "Hangi durumda bu gerekçe karar vermeye yetmezdi?",
    simple: "Ne değişirse başka türlü karar verirsin?",
    deep: "Bu gerekçenin hangi varsayıma dayandığını ve o varsayım bozulursa neyin değişeceğini nasıl açıklarsın?",
    example: "Diyelim ki aynı durumdaki iki kişi, elindeki bilgilere rağmen farklı kararlar veriyor.",
    exampleQuestion: "İkisine de aynı gerekçeyi uygulamak için neyi bilmen gerekir?",
    explanation: "Söylediğin gerekçenin hangi durumlarda kararına yön verdiğini anlamak için soruyorum."
  }
};

export function buildGuidedFollowUp(answer, opening = GUIDED_OPENINGS[0]) {
  const reason = readExplicitReason(answer);
  if (!reason) return {
    kind: "clarification",
    question: "Bu kararı vermendeki en önemli neden ne?",
    explanation: "Bir sonraki soruyu senin gerekçene bağlayabilmek için önce neyi önemsediğini soruyorum.",
    hint: "Bir cümle yeter. Örneğin “Böyle düşünüyorum, çünkü …” diye başlayabilirsin."
  };

  const reasonType = reason.types.length > 1 ? "mixed" : reason.types[0] || "general";
  const prompt = PROMPTS[reasonType];
  return {
    kind: "reason",
    quote: reason.quote,
    question: prompt.question,
    explanation: prompt.explanation,
    variants: {
      example: {
        question: opening?.example ? EXAMPLE_QUESTIONS[reasonType] : prompt.exampleQuestion,
        hint: opening?.example || prompt.example,
        explanation: "Aynı gerekçenin somut bir durumda kararını nasıl etkileyebileceğine bakıyoruz."
      },
      simple: { question: prompt.simple, explanation: prompt.explanation },
      deep: { question: prompt.deep, explanation: "Gerekçenin sınırını ve hangi koşulda kararını değiştireceğini sınamak için soruyorum." }
    }
  };
}
