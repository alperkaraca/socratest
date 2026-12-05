/**
 * Socratest Sprint 04 — Critical Question Templates for Argumentation Schemes
 *
 * All critical questions are strictly non-accusatory, open-ended Turkish inquiry questions.
 * They NEVER accuse the user of committing a fallacy.
 */
export const CRITICAL_QUESTION_TEMPLATES = Object.freeze({
  deductive: [
    {
      cqId: "cq_ded_1",
      focus: "premise_truth",
      questionTr: "Bu çıkarımda kullandığın öncüllerin her biri bütün durumlarda geçerli mi?"
    },
    {
      cqId: "cq_ded_2",
      focus: "scope",
      questionTr: "Bu kuralın geçerli olmadığı özel bir istisna düşünülebilir mi?"
    }
  ],
  analogy: [
    {
      cqId: "cq_ana_1",
      focus: "relevant_difference",
      questionTr: "Karşılaştırdığın iki durum arasında sonucu etkileyebilecek önemli bir fark var mı?"
    },
    {
      cqId: "cq_ana_2",
      focus: "similarity_relevance",
      questionTr: "İki durum arasındaki benzerlik, ulaştığın sonucu desteklemek için gerçekten belirleyici mi?"
    }
  ],
  example: [
    {
      cqId: "cq_ex_1",
      focus: "representativeness",
      questionTr: "Verdiğin bu örnek, söz konusu genel durumun tamamını temsil ediyor mu?"
    },
    {
      cqId: "cq_ex_2",
      focus: "counter_instance",
      questionTr: "Aynı alanda tam tersi bir sonuca işaret eden başka bir örnek olabilir mi?"
    }
  ],
  consequences: [
    {
      cqId: "cq_cons_1",
      focus: "truth_vs_desirability",
      questionTr: "Bu sonucun istenmeyen olması, başlangıçtaki iddianın yanlış olduğunu göstermek için yeterli mi?"
    },
    {
      cqId: "cq_cons_2",
      focus: "alternative_outcomes",
      questionTr: "Aynı tutumun gözden kaçabilecek olumlu veya beklenmedik başka sonuçları olabilir mi?"
    }
  ],
  authority: [
    {
      cqId: "cq_auth_1",
      focus: "domain_expertise",
      questionTr: "Bu kişi veya kurumun söz konusu konuda uzman olduğunu nereden biliyoruz?"
    },
    {
      cqId: "cq_auth_2",
      focus: "expert_consensus",
      questionTr: "Aynı alandaki diğer uzmanlar bu görüşe katılıyor mu, yoksa farklı yorumlar da var mı?"
    }
  ],
  causal: [
    {
      cqId: "cq_caus_1",
      focus: "correlation_vs_causation",
      questionTr: "Bu iki olayın birlikte gerçekleşmesi, birinin diğerine neden olduğunu göstermek için yeterli mi?"
    },
    {
      cqId: "cq_caus_2",
      focus: "alternative_cause",
      questionTr: "Bu sonucu açıklayabilecek başka bir etken veya ortak neden olabilir mi?"
    }
  ],
  practical_reasoning: [
    {
      cqId: "cq_prac_1",
      focus: "alternative_means",
      questionTr: "Bu amaca ulaşmak için başka bir yol veya yöntem mümkün mü?"
    },
    {
      cqId: "cq_prac_2",
      focus: "side_effects",
      questionTr: "Bu eylemin istenmeyen yan etkileri veya çatıştığı başka değerler var mı?"
    }
  ],
  generalization: [
    {
      cqId: "cq_gen_1",
      focus: "sample_sufficiency",
      questionTr: "Bu gözlemin bütün benzer durumlar için geçerli olduğunu düşünmemizi sağlayan gerekçe nedir?"
    },
    {
      cqId: "cq_gen_2",
      focus: "exceptions",
      questionTr: "Bu genellemenin dışında kalabilecek belirgin bir istisna var mı?"
    }
  ],
  definition: [
    {
      cqId: "cq_def_1",
      focus: "boundary_adequacy",
      questionTr: "Bu tanım kavramın bütün önemli yönlerini kapsıyor mu, yoksa dışarıda bıraktığı durumlar var mı?"
    },
    {
      cqId: "cq_def_2",
      focus: "alternative_definition",
      questionTr: "Aynı kavramı başka bir açıdan tanımlayan biri bu sonuca nasıl yaklaşırdı?"
    }
  ]
});

export function getCriticalQuestionsForScheme(schemeId) {
  return structuredClone(CRITICAL_QUESTION_TEMPLATES[schemeId] || []);
}
