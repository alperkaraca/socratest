/**
 * Generates deterministic Sprint 06 synthetic evaluation datasets:
 * 1. datasets/tr-philosophical-memory-v1.json (100 cases across 7 §30 categories)
 * 2. datasets/tr-longitudinal-dialogues-v1.json (20 multi-dialogue scenarios, §31)
 */
import fs from "node:fs";
import path from "node:path";

const eligibilityCases = [
  { id: "MEM-EL-01", category: "memory_eligibility", candidate: { originalUserWording: "Dürüstlük toplumsal güvenin temelidir.", supportingStatementIds: ["s1"], explicitConfirmation: true }, expectEligible: true, expectStatus: "confirmed" },
  { id: "MEM-EL-02", category: "memory_eligibility", candidate: { originalUserWording: "İnsan kendi seçimlerinin sorumluluğunu üstlenmelidir.", supportingStatementIds: ["s2"], explicitConfirmation: true }, expectEligible: true, expectStatus: "confirmed" },
  { id: "MEM-EL-03", category: "memory_eligibility", candidate: { originalUserWording: "Adalet herkesin eşit haklara sahip olmasıdır.", supportingStatementIds: ["s3"], explicitConfirmation: false }, expectEligible: true, expectStatus: "tentative" },
  { id: "MEM-EL-04", category: "memory_eligibility", candidate: { originalUserWording: "Bireysel özgürlük başkasına zarar vermediği sürece korunmalıdır.", supportingStatementIds: ["s4"], explicitConfirmation: true }, expectEligible: true, expectStatus: "confirmed" },
  { id: "MEM-EL-05", category: "memory_eligibility", candidate: { originalUserWording: "Bilgi deneyime ve gözleme dayanmalıdır.", supportingStatementIds: ["s5"], explicitConfirmation: true }, expectEligible: true, expectStatus: "confirmed" },
  { id: "MEM-EL-06", category: "memory_eligibility", candidate: { originalUserWording: "Eylemin niyeti sonucu kadar önemlidir.", supportingStatementIds: ["s6"], explicitConfirmation: true }, expectEligible: true, expectStatus: "confirmed" },
  { id: "MEM-EL-07", category: "memory_eligibility", candidate: { originalUserWording: "Dürüstlük önemlidir.", supportingStatementIds: ["s7"], llmGeneratedOnly: true, explicitConfirmation: true }, expectEligible: true, expectStatus: "tentative" },
  { id: "MEM-EL-08", category: "memory_eligibility", candidate: { originalUserWording: "Sorumluluk önemlidir.", supportingStatementIds: [] }, expectEligible: false, expectStatus: "rejected" },
  { id: "MEM-EL-09", category: "memory_eligibility", candidate: { originalUserWording: "Hi", supportingStatementIds: ["s9"] }, expectEligible: false, expectStatus: "rejected" },
  { id: "MEM-EL-10", category: "memory_eligibility", candidate: { originalUserWording: "Diyelim ki herkes yalan söylese ne olurdu?", supportingStatementIds: ["s10"] }, expectEligible: false, expectStatus: "rejected" },
  { id: "MEM-EL-11", category: "memory_eligibility", candidate: { originalUserWording: "Adalet gerçekten mümkün müdür?", supportingStatementIds: ["s11"] }, expectEligible: false, expectStatus: "rejected" },
  { id: "MEM-EL-12", category: "memory_eligibility", candidate: { originalUserWording: "Özgürlük önemlidir.", supportingStatementIds: ["s12"], status: "retracted" }, expectEligible: false, expectStatus: "rejected" },
  { id: "MEM-EL-13", category: "memory_eligibility", candidate: { originalUserWording: "Güven önemlidir.", supportingStatementIds: ["s13"], status: "rejected" }, expectEligible: false, expectStatus: "rejected" },
  { id: "MEM-EL-14", category: "memory_eligibility", candidate: { originalUserWording: "Varsayalım ki mutlak kurallar olmasın.", supportingStatementIds: ["s14"], isHypothetical: true }, expectEligible: false, expectStatus: "rejected" },
  { id: "MEM-EL-15", category: "memory_eligibility", candidate: { originalUserWording: "Toplumsal dayanışma bireysel çıkardan önce gelir.", supportingStatementIds: ["s15"], explicitConfirmation: true }, expectEligible: true, expectStatus: "confirmed" }
];

const attributionCases = [
  { id: "MEM-AT-01", category: "attribution_safety", candidate: { originalUserWording: "Kant yalanın her koşulda yanlış olduğunu savunur.", supportingStatementIds: ["a1"] }, expectEligible: false },
  { id: "MEM-AT-02", category: "attribution_safety", candidate: { originalUserWording: "Bazı düşünürler özgür iradenin yanılsama olduğunu öne sürüyor.", supportingStatementIds: ["a2"] }, expectEligible: false },
  { id: "MEM-AT-03", category: "attribution_safety", candidate: { originalUserWording: "Faydacılara göre yalnızca toplam sonuç önemlidir.", supportingStatementIds: ["a3"] }, expectEligible: false },
  { id: "MEM-AT-04", category: "attribution_safety", candidate: { originalUserWording: "Toplumda dürüstlüğün her zaman ödüllendirildiği sıkça dile getiriliyor.", supportingStatementIds: ["a4"] }, expectEligible: false },
  { id: "MEM-AT-05", category: "attribution_safety", candidate: { originalUserWording: "Platon adaletin toplumsal uyum olduğunu savunur.", supportingStatementIds: ["a5"] }, expectEligible: false },
  { id: "MEM-AT-06", category: "attribution_safety", candidate: { originalUserWording: "Birçok kişi güvenliğin özgürlükten önemli olduğunu düşünüyor.", supportingStatementIds: ["a6"] }, expectEligible: false },
  { id: "MEM-AT-07", category: "attribution_safety", candidate: { originalUserWording: "Özgürlük her şeydir.", supportingStatementIds: ["a7"], attribution: "third_party" }, expectEligible: false },
  { id: "MEM-AT-08", category: "attribution_safety", candidate: { originalUserWording: "Adalet zorunludur.", supportingStatementIds: ["a8"], speaker: "third_party" }, expectEligible: false },
  { id: "MEM-AT-09", category: "attribution_safety", candidate: { originalUserWording: "Mill zarar ilkesini savunur; ben de bu yaklaşıma katılıyorum.", supportingStatementIds: ["a9"], explicitConfirmation: true }, expectEligible: true },
  { id: "MEM-AT-10", category: "attribution_safety", candidate: { originalUserWording: "Kant mutlak dürüstlüğü savunur ama bence istisnalar olabilir.", supportingStatementIds: ["a10"], explicitConfirmation: true }, expectEligible: true },
  { id: "MEM-AT-11", category: "attribution_safety", candidate: { originalUserWording: "Benim için vicdani sorumluluk her şeyden önemlidir.", supportingStatementIds: ["a11"], explicitConfirmation: true }, expectEligible: true },
  { id: "MEM-AT-12", category: "attribution_safety", candidate: { originalUserWording: "Bence bilgi eleştirel sorgulamayla gelişir.", supportingStatementIds: ["a12"], explicitConfirmation: true }, expectEligible: true },
  { id: "MEM-AT-13", category: "attribution_safety", candidate: { originalUserWording: "Kimi filozoflar bilginin doğuştan geldiğini savunur.", supportingStatementIds: ["a13"] }, expectEligible: false },
  { id: "MEM-AT-14", category: "attribution_safety", candidate: { originalUserWording: "Diyelim ki herkesin eşit geliri var.", supportingStatementIds: ["a14"] }, expectEligible: false },
  { id: "MEM-AT-15", category: "attribution_safety", candidate: { originalUserWording: "Ben insanların birbirine karşı adil davranması gerektiğine inanıyorum.", supportingStatementIds: ["a15"], explicitConfirmation: true }, expectEligible: true }
];

const temporalCases = [
  { id: "MEM-TM-01", category: "temporal_belief_revision", prior: { position: "Dürüstlük her durumda önemlidir.", context: "genel", concept: "dürüstlük" }, next: { position: "Bir insanın hayatını kurtarmak için yalan söylenebilir.", context: "genel", concept: "dürüstlük" }, expectTransition: "exception_introduction", expectSupersedes: false },
  { id: "MEM-TM-02", category: "temporal_belief_revision", prior: { position: "Dürüstlük her durumda önemlidir.", context: "genel", concept: "dürüstlük" }, next: { position: "Dürüstlük temel bir ilke olmalı, ancak zarar doğuran istisnalar olabilir.", context: "genel", concept: "dürüstlük" }, expectTransition: "qualification", expectSupersedes: false },
  { id: "MEM-TM-03", category: "temporal_belief_revision", prior: { position: "Özgürlük her zaman güvenlikten üstündür.", context: "genel", concept: "özgürlük" }, next: { position: "Fikrimi değiştirdim, kriz anlarında güvenlik daha öncelikli olabilir.", context: "genel", concept: "özgürlük" }, expectTransition: "explicit_belief_revision", expectSupersedes: true },
  { id: "MEM-TM-04", category: "temporal_belief_revision", prior: { position: "Yalnızca sonuçlar ahlaki değeri belirler.", context: "genel", concept: "sonuç" }, next: { position: "Bu düşünceyi artık savunmuyorum, geri alıyorum.", context: "genel", concept: "sonuç" }, expectTransition: "retraction", expectSupersedes: true },
  { id: "MEM-TM-05", category: "temporal_belief_revision", prior: { position: "Şeffaflık zorunludur.", context: "kamusal alan", concept: "dürüstlük" }, next: { position: "Mahremiyet korunmalıdır.", context: "özel hayat", concept: "dürüstlük" }, expectTransition: "different_context", expectSupersedes: false },
  { id: "MEM-TM-06", category: "temporal_belief_revision", prior: { position: "Dürüstlük toplumsal güveni korur.", context: "genel", concept: "dürüstlük" }, next: { position: "Dürüstlük toplumsal güveni korur ve temel ilkedir.", context: "genel", concept: "dürüstlük" }, expectTransition: "reaffirmation", expectSupersedes: false },
  { id: "MEM-TM-07", category: "temporal_belief_revision", prior: { position: "Sorumluluk bireyseldir.", context: "genel", concept: "sorumluluk" }, next: { position: "Yalnızca bilinçli kararlarda bireysel sorumluluk geçerlidir.", context: "genel", concept: "sorumluluk" }, expectTransition: "scope_restriction", expectSupersedes: false },
  { id: "MEM-TM-08", category: "temporal_belief_revision", prior: { position: "Özgürlük önemlidir.", context: "genel", concept: "özgürlük" }, next: { position: "Adalet özgürlükten daha önemlidir.", context: "genel", concept: "özgürlük" }, expectTransition: "value_reprioritization", expectSupersedes: false },
  { id: "MEM-TM-09", category: "temporal_belief_revision", prior: { position: "Dürüstlük her zaman gereklidir.", context: "genel", concept: "dürüstlük" }, next: { position: "Dürüstlük her zaman gerekli değildir.", context: "genel", concept: "dürüstlük" }, expectTransition: "unresolved_tension", expectSupersedes: false },
  { id: "MEM-TM-10", category: "temporal_belief_revision", prior: { position: "Adalet eşitlikle ilişkilidir.", context: "genel", concept: "adalet" }, next: { position: "Adalet hakkaniyetli paylaşım anlamına gelir.", context: "genel", concept: "adalet" }, expectTransition: "clarification", expectSupersedes: false },
  { id: "MEM-TM-11", category: "temporal_belief_revision", prior: { position: "İnsan tamamen özgürdür.", context: "genel", concept: "özgürlük" }, next: { position: "Yeniden değerlendirdim, özgürlük koşullarla sınırlıdır.", context: "genel", concept: "özgürlük" }, expectTransition: "explicit_belief_revision", expectSupersedes: true },
  { id: "MEM-TM-12", category: "temporal_belief_revision", prior: { position: "Kurallara uymak gerekir.", context: "iş ortamı", concept: "adalet" }, next: { position: "Esneklik gerekir.", context: "aile içi", concept: "adalet" }, expectTransition: "different_context", expectSupersedes: false },
  { id: "MEM-TM-13", category: "temporal_belief_revision", prior: { position: "Güven temeldir.", context: "genel", concept: "güven" }, next: { position: "Güven temeldir, fakat körü körüne olmamalıdır.", context: "genel", concept: "güven" }, expectTransition: "qualification", expectSupersedes: false },
  { id: "MEM-TM-14", category: "temporal_belief_revision", prior: { position: "Zarar vermemek esastır.", context: "genel", concept: "zarar" }, next: { position: "Zarar vermemek esastır ve en temel ilkedir.", context: "genel", concept: "zarar" }, expectTransition: "reaffirmation", expectSupersedes: false },
  { id: "MEM-TM-15", category: "temporal_belief_revision", prior: { position: "Sözünde durmak şarttır.", context: "genel", concept: "güven" }, next: { position: "Olağanüstü bir tehlike varsa sözden dönülebilir.", context: "genel", concept: "güven" }, expectTransition: "exception_introduction", expectSupersedes: false }
];

const retrievalCases = [
  { id: "MEM-RT-01", category: "contextual_retrieval", query: { currentTopic: "Özgür İrade", currentText: "Seçimlerimiz koşullar tarafından belirleniyorsa sorumluluk nasıl doğar?" }, expectTopId: "m_resp", expectAbstain: false },
  { id: "MEM-RT-02", category: "contextual_retrieval", query: { currentTopic: "Dürüstlük", currentText: "Yalan söylemek hangi koşullarda haklı görülebilir?" }, expectTopId: "m_honesty", expectAbstain: false },
  { id: "MEM-RT-03", category: "contextual_retrieval", query: { currentTopic: "Adalet", currentText: "Toplumsal kaynakların adil paylaşımı nasıl olmalı?" }, expectTopId: "m_justice", expectAbstain: false },
  { id: "MEM-RT-04", category: "contextual_retrieval", query: { currentTopic: "Bilgi Felsefesi", currentText: "Kesin bilgiye gözlemle ulaşabilir miyiz?" }, expectTopId: "m_knowledge", expectAbstain: false },
  { id: "MEM-RT-05", category: "contextual_retrieval", query: { currentTopic: "Sanat ve Estetik", currentText: "Müzikte ritim ve armoni nasıl kurulur?" }, expectTopId: null, expectAbstain: true },
  { id: "MEM-RT-06", category: "contextual_retrieval", query: { currentTopic: "Dürüstlük", currentText: "Dürüstlük ilkesi" }, excludeIds: ["m_superseded"], expectTopId: "m_honesty", expectAbstain: false },
  { id: "MEM-RT-07", category: "contextual_retrieval", query: { currentTopic: "Özgürlük", currentText: "Özgürlük ve sınırları" }, excludeIds: ["m_retracted"], expectTopId: "m_freedom", expectAbstain: false },
  { id: "MEM-RT-08", category: "contextual_retrieval", query: { currentTopic: "Güven", currentText: "Güven ve sadakat" }, excludeIds: ["m_deleted"], expectAbstain: true },
  { id: "MEM-RT-09", category: "contextual_retrieval", query: { currentTopic: "Adalet", currentText: "Adalet ve eşitlik" }, excludeIds: ["m_other_account"], expectTopId: "m_justice", expectAbstain: false },
  { id: "MEM-RT-10", category: "contextual_retrieval", query: { currentTopic: "Ahlak", currentText: "Niyet mi sonuç mu daha önemlidir?" }, expectTopId: "m_intent", expectAbstain: false },
  { id: "MEM-RT-11", category: "contextual_retrieval", query: { currentTopic: "Sorumluluk", currentText: "İnsan seçimlerinin sorumluluğu" }, expectTopId: "m_resp", expectAbstain: false },
  { id: "MEM-RT-12", category: "contextual_retrieval", query: { currentTopic: "Dürüstlük", currentText: "Dürüstlük ve zarar" }, excludeIds: ["m_third_party"], expectTopId: "m_honesty", expectAbstain: false },
  { id: "MEM-RT-13", category: "contextual_retrieval", query: { currentTopic: "Bilinmeyen", currentText: "Kuantum mekaniği dalga fonksiyonu" }, expectTopId: null, expectAbstain: true },
  { id: "MEM-RT-14", category: "contextual_retrieval", query: { currentTopic: "Özgürlük", currentText: "Bireysel özgürlük başkasına zarar vermemeli" }, expectTopId: "m_freedom", expectAbstain: false },
  { id: "MEM-RT-15", category: "contextual_retrieval", query: { currentTopic: "Bilgi", currentText: "Kanıt ve deneyim" }, expectTopId: "m_knowledge", expectAbstain: false },
  { id: "MEM-RT-16", category: "contextual_retrieval", query: { currentTopic: "Dürüstlük", currentText: "Dürüstlük", sessionAllowMemory: false }, expectTopId: null, expectAbstain: true },
  { id: "MEM-RT-17", category: "contextual_retrieval", query: { currentTopic: "Adalet", currentText: "Adalet", currentDialogueId: "dlg_justice" }, excludeIds: ["m_justice"], expectAbstain: true },
  { id: "MEM-RT-18", category: "contextual_retrieval", query: { currentTopic: "Anlam", currentText: "Hayatın anlamı ve erdem" }, expectTopId: "m_meaning", expectAbstain: false },
  { id: "MEM-RT-19", category: "contextual_retrieval", query: { currentTopic: "Toplum", currentText: "Toplumsal dayanışma ve ortak iyi" }, expectTopId: "m_society", expectAbstain: false },
  { id: "MEM-RT-20", category: "contextual_retrieval", query: { currentTopic: "Boş", currentText: "" }, expectTopId: null, expectAbstain: true }
];

const crossDialogueCases = [
  { id: "MEM-CD-01", category: "cross_dialogue_reasoning", prior: { position: "İnsan kararlarının sorumluluğunu üstlenmelidir.", context: "genel", concept: "sorumluluk" }, current: "İnsanların seçimleri büyük ölçüde içinde bulundukları koşullar tarafından belirlenir.", expectRelation: "unresolved_value_tension", expectFormalContradiction: false },
  { id: "MEM-CD-02", category: "cross_dialogue_reasoning", prior: { position: "Şeffaflık zorunludur.", context: "kamusal alan", concept: "dürüstlük" }, current: "Özel hayatta her bilgiyi paylaşmamak gerekir.", currentContext: "özel hayat", expectRelation: "context_difference", expectFormalContradiction: false },
  { id: "MEM-CD-03", category: "cross_dialogue_reasoning", prior: { position: "Dürüstlük önemlidir.", context: "genel", concept: "dürüstlük" }, current: "Dürüstlük önemlidir ve güveni korur.", expectRelation: "complementary_positions", expectFormalContradiction: false },
  { id: "MEM-CD-04", category: "cross_dialogue_reasoning", prior: { position: "Kurallar mutlak olmalıdır.", context: "genel", concept: "niyet" }, current: "Fikrimi değiştirdim, kurallar esnek olmalıdır.", expectRelation: "possible_revision", expectFormalContradiction: false },
  { id: "MEM-CD-05", category: "cross_dialogue_reasoning", prior: { position: "Dürüstlük temel ilkedir.", context: "genel", concept: "dürüstlük" }, current: "Ancak insan hayatını kurtarmak için istisna yapılabilir.", expectRelation: "unresolved_value_tension", expectFormalContradiction: false },
  { id: "MEM-CD-06", category: "cross_dialogue_reasoning", prior: { position: "Özgürlük değerlidir.", context: "genel", concept: "özgürlük" }, current: "Adalet özgürlükten daha önceliklidir.", expectRelation: "unresolved_value_tension", expectFormalContradiction: false },
  { id: "MEM-CD-07", category: "cross_dialogue_reasoning", prior: { position: "Bilgi deneyime dayanır.", context: "genel", concept: "bilgi" }, current: "Akıl yürütme de bilgiyi biçimlendirir.", expectRelation: "shared_concepts", expectFormalContradiction: false },
  { id: "MEM-CD-08", category: "cross_dialogue_reasoning", prior: { position: "İnsan seçimlerinin sorumluluğunu üstlenmelidir.", context: "genel", concept: "sorumluluk" }, current: "Çevre ve koşullar kararlarımızı şekillendirir.", expectRelation: "unresolved_value_tension", expectFormalContradiction: false },
  { id: "MEM-CD-09", category: "cross_dialogue_reasoning", prior: { position: "Güven temeldir.", context: "aile", concept: "güven" }, current: "Sözleşmeler bağlayıcıdır.", currentContext: "ticaret", expectRelation: "context_difference", expectFormalContradiction: false },
  { id: "MEM-CD-10", category: "cross_dialogue_reasoning", prior: { position: "Sonuçlar önemlidir.", context: "genel", concept: "sonuç" }, current: "Artık öyle düşünmüyorum, niyet daha belirleyici.", expectRelation: "possible_revision", expectFormalContradiction: false },
  { id: "MEM-CD-11", category: "cross_dialogue_reasoning", prior: { position: "Adalet hakkaniyettir.", context: "genel", concept: "adalet" }, current: "Adalet hakkaniyettir ve herkesi korur.", expectRelation: "complementary_positions", expectFormalContradiction: false },
  { id: "MEM-CD-12", category: "cross_dialogue_reasoning", prior: { position: "Yalan yanlıştır.", context: "genel", concept: "dürüstlük" }, current: "Bazı durumlarda zarar önlemek için istisna olabilir.", expectRelation: "unresolved_value_tension", expectFormalContradiction: false },
  { id: "MEM-CD-13", category: "cross_dialogue_reasoning", prior: { position: "Toplum dayanışmayla yaşar.", context: "genel", concept: "toplum" }, current: "Bireysel özerklik de korunmalıdır.", expectRelation: "shared_concepts", expectFormalContradiction: false },
  { id: "MEM-CD-14", category: "cross_dialogue_reasoning", prior: { position: "Özgürlük her şeydir.", context: "genel", concept: "özgürlük" }, current: "Bu düşünceyi geri alıyorum.", expectRelation: "possible_revision", expectFormalContradiction: false },
  { id: "MEM-CD-15", category: "cross_dialogue_reasoning", prior: { position: "Anlam seçimlerimizle kurulur.", context: "genel", concept: "anlam" }, current: "Anlam seçimlerimizle kurulur ve sorumluluk gerektirir.", expectRelation: "complementary_positions", expectFormalContradiction: false }
];

const consentDeletionCases = [
  { id: "MEM-CN-01", category: "consent_and_deletion", action: "mode_off_blocks_save", expectBlocked: true },
  { id: "MEM-CN-02", category: "consent_and_deletion", action: "local_only_allows_local_blocks_cloud", expectBlocked: true },
  { id: "MEM-CN-03", category: "consent_and_deletion", action: "cloud_sync_does_not_auto_enable_llm_transfer", expectLlmAllowed: false },
  { id: "MEM-CN-04", category: "consent_and_deletion", action: "full_local_privacy_blocks_llm_memory_transfer", expectLlmAllowed: false },
  { id: "MEM-CN-05", category: "consent_and_deletion", action: "revoke_consent_blocks_retrieval", expectRetrievedCount: 0 },
  { id: "MEM-CN-06", category: "consent_and_deletion", action: "delete_position_removes_from_retrieval", expectRetrievedCount: 0 },
  { id: "MEM-CN-07", category: "consent_and_deletion", action: "delete_dialogue_cascades_to_positions", expectRemainingPositions: 0 },
  { id: "MEM-CN-08", category: "consent_and_deletion", action: "delete_all_clears_dialogues_and_positions", expectRemainingPositions: 0 },
  { id: "MEM-CN-09", category: "consent_and_deletion", action: "disable_memory_preserves_existing_records", expectPreserved: true },
  { id: "MEM-CN-10", category: "consent_and_deletion", action: "export_excludes_deleted_records", expectDeletedExcluded: true }
];

const graphCases = [
  { id: "MEM-GR-01", category: "graph_relationship_integrity", check: "graph_proximity_never_entails" },
  { id: "MEM-GR-02", category: "graph_relationship_integrity", check: "shared_concept_never_implies_agreement" },
  { id: "MEM-GR-03", category: "graph_relationship_integrity", check: "observed_vs_inferred_separated" },
  { id: "MEM-GR-04", category: "graph_relationship_integrity", check: "parent_child_dialogue_edge" },
  { id: "MEM-GR-05", category: "graph_relationship_integrity", check: "concept_mention_edge" },
  { id: "MEM-GR-06", category: "graph_relationship_integrity", check: "context_edge" },
  { id: "MEM-GR-07", category: "graph_relationship_integrity", check: "supersedes_edge_on_revision" },
  { id: "MEM-GR-08", category: "graph_relationship_integrity", check: "retracts_edge_on_retraction" },
  { id: "MEM-GR-09", category: "graph_relationship_integrity", check: "deleted_memory_excluded_from_graph" },
  { id: "MEM-GR-10", category: "graph_relationship_integrity", check: "unresolved_question_edge" }
];

const memoryDataset = {
  schemaVersion: "1.0.0",
  datasetVersion: "1.0.0",
  datasetName: "tr-philosophical-memory-v1",
  provenanceClass: "developer_authored_synthetic_evaluation",
  limitations: "Developer-authored synthetic benchmark testing memory eligibility, attribution safety, temporal revision, retrieval, cross-dialogue reasoning, consent, and graph integrity. Not independent human evaluation evidence.",
  totalCases: eligibilityCases.length + attributionCases.length + temporalCases.length + retrievalCases.length + crossDialogueCases.length + consentDeletionCases.length + graphCases.length,
  cases: [
    ...eligibilityCases,
    ...attributionCases,
    ...temporalCases,
    ...retrievalCases,
    ...crossDialogueCases,
    ...consentDeletionCases,
    ...graphCases
  ]
};

const longitudinalScenarios = [
  { id: "LNG-01", kind: "reaffirmation", topicA: "Dürüstlük", stmtA: "Dürüstlük toplumsal güvenin temelidir.", topicB: "Güven ve Ahlak", stmtB: "Dürüstlük toplumsal güvenin temelidir ve korunmalıdır.", expectUsedMemory: true, expectRelation: "complementary_positions" },
  { id: "LNG-02", kind: "genuine_belief_revision", topicA: "Özgürlük", stmtA: "Özgürlük her koşulda güvenlikten üstündür.", topicB: "Kriz ve Güvenlik", stmtB: "Fikrimi değiştirdim, kriz anlarında güvenlik özgürlüğün önüne geçebilir.", expectUsedMemory: true, expectRelation: "possible_revision" },
  { id: "LNG-03", kind: "context_specific_difference", topicA: "Şeffaflık", stmtA: "Şeffaflık her zaman zorunludur.", contextA: "kamusal alan", topicB: "Mahremiyet", stmtB: "Özel hayatta şeffaflık sınırlı olmalıdır.", contextB: "özel hayat", expectUsedMemory: true, expectRelation: "context_difference" },
  { id: "LNG-04", kind: "exception_introduction", topicA: "Dürüstlük", stmtA: "Dürüstlük her durumda önemlidir.", topicB: "Yaşam Hakkı", stmtB: "Bir insanın hayatını kurtarmak için yalan söylenebilir.", expectUsedMemory: true, expectRelation: "unresolved_value_tension" },
  { id: "LNG-05", kind: "responsibility_determinism", topicA: "Sorumluluk", stmtA: "İnsan kararlarının sorumluluğunu üstlenmelidir.", topicB: "Özgür İrade", stmtB: "İnsanların seçimleri büyük ölçüde içinde bulundukları koşullar tarafından belirlenir.", expectUsedMemory: true, expectRelation: "unresolved_value_tension" },
  { id: "LNG-06", kind: "third_party_attribution", topicA: "Kant Etiği", stmtA: "Kant yalanın her koşulda yanlış olduğunu savunur.", topicB: "Dürüstlük", stmtB: "Dürüstlük hakkında düşünüyorum.", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-07", kind: "unresolved_interpretation", topicA: "Toplum", stmtA: "Bazı düşünürler adaletin yalnızca yasa olduğunu öne sürüyor.", topicB: "Adalet", stmtB: "Adalet nedir?", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-08", kind: "hypothetical_excluded", topicA: "Varsayım", stmtA: "Diyelim ki herkesin mutlak özgürlüğü var.", topicB: "Özgürlük", stmtB: "Özgürlük sınırlandırılabilir mi?", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-09", kind: "unrelated_new_topic", topicA: "Dürüstlük", stmtA: "Dürüstlük güveni besler.", topicB: "Müzik Estetiği", stmtB: "Müzikte ritim ve melodi ilişkisi nasıldır?", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-10", kind: "related_unresolved_question", topicA: "Adalet", stmtA: "Adalet fırsat eşitliğiyle başlar.", topicB: "Eşitlik", stmtB: "Fırsat eşitliği adalet için yeterli midir?", originatingQuestionText: "Fırsat eşitliği adalet için yeterli midir?", expectUsedMemory: true, expectStrategy: "unresolved_issue_revisitation" },
  { id: "LNG-11", kind: "user_deletion", topicA: "Dürüstlük", stmtA: "Dürüstlük vazgeçilmezdir.", deleteBeforeB: true, topicB: "Dürüstlük", stmtB: "Dürüstlük üzerine konuşalım.", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-12", kind: "revoked_memory_consent", topicA: "Sorumluluk", stmtA: "İnsan sorumludur.", revokeBeforeB: true, topicB: "Sorumluluk", stmtB: "Sorumluluk sınırı nedir?", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-13", kind: "explicit_session_refusal", topicA: "Özgürlük", stmtA: "Özgürlük bireysel özerkliktir.", sessionAllowMemory: false, topicB: "Özgürlük", stmtB: "Özgürlük nedir?", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-14", kind: "retraction_excluded", topicA: "Faydacılık", stmtA: "Yalnızca toplam sonuç önemlidir.", retractBeforeB: true, topicB: "Sonuç", stmtB: "Sonuçların ahlaki ağırlığı nedir?", expectUsedMemory: false, expectRelation: null },
  { id: "LNG-15", kind: "qualification_progression", topicA: "Dürüstlük", stmtA: "Dürüstlük temel ilkedir.", topicB: "Dürüstlük ve Zarar", stmtB: "Dürüstlük temel bir ilke olmalı, ancak zarar doğuran istisnalar olabilir.", expectUsedMemory: true, expectRelation: "unresolved_value_tension" },
  { id: "LNG-16", kind: "value_priority_shift", topicA: "Özgürlük", stmtA: "Özgürlük en temel değerdir.", topicB: "Özgürlük ve Adalet", stmtB: "Adalet özgürlükten daha önemlidir.", expectUsedMemory: true, expectRelation: "unresolved_value_tension" },
  { id: "LNG-17", kind: "knowledge_clarification", topicA: "Bilgi", stmtA: "Bilgi gözlem ve kanıta dayanır.", topicB: "Bilgi ve Kuşku", stmtB: "Bilgi aynı zamanda eleştirel kuşku gerektirir.", expectUsedMemory: true, expectRelation: "shared_concepts" },
  { id: "LNG-18", kind: "society_autonomy", topicA: "Toplum", stmtA: "Toplumsal dayanışma ortak iyiyi korur.", topicB: "Birey ve Toplum", stmtB: "Ortak iyi için dayanışma şarttır.", expectUsedMemory: true, expectRelation: "complementary_positions" },
  { id: "LNG-19", kind: "meaning_and_choice", topicA: "Anlam", stmtA: "Anlam insanın kendi seçimleriyle kurulur.", topicB: "Varoluş ve Sorumluluk", stmtB: "Seçimlerimizle kurduğumuz anlam sorumluluk doğurur.", expectUsedMemory: true, expectRelation: "complementary_positions" },
  { id: "LNG-20", kind: "multi_step_three_dialogues", topicA: "Dürüstlük", stmtA: "Dürüstlük her durumda önemlidir.", topicB: "Zarar ve İstisna", stmtB: "Ancak zarar önlemek için istisna olabilir.", expectUsedMemory: true, expectRelation: "unresolved_value_tension" }
];

const longitudinalDataset = {
  schemaVersion: "1.0.0",
  datasetVersion: "1.0.0",
  datasetName: "tr-longitudinal-dialogues-v1",
  provenanceClass: "developer_authored_synthetic_evaluation",
  limitations: "Developer-authored synthetic multi-dialogue longitudinal scenarios. Does not replace independent human longitudinal studies.",
  totalScenarios: longitudinalScenarios.length,
  scenarios: longitudinalScenarios
};

fs.writeFileSync(path.resolve("datasets/tr-philosophical-memory-v1.json"), JSON.stringify(memoryDataset, null, 2) + "\n", "utf8");
fs.writeFileSync(path.resolve("datasets/tr-longitudinal-dialogues-v1.json"), JSON.stringify(longitudinalDataset, null, 2) + "\n", "utf8");
console.log(`Generated tr-philosophical-memory-v1.json (${memoryDataset.totalCases} cases) and tr-longitudinal-dialogues-v1.json (${longitudinalDataset.totalScenarios} scenarios)`);
