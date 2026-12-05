#!/usr/bin/env node
/**
 * Generates datasets/tr-argumentation-v1.json (160 eval cases + 24 separate dev cases)
 * for Socratest Sprint 04 Scientific Benchmark.
 * Note: Controlled synthetic Turkish dataset — NOT an unconstrained real-world benchmark.
 */
import fs from "node:fs";
import path from "node:path";

const evalCases = [];
const devCases = [];

// 1. Argument Mining (25 eval + 3 dev)
const miningEval = [
  { id: "AM-01", text: "İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur.", expectAnyClaim: true, expectAnySupport: true, expectImplicit: true },
  { id: "AM-02", text: "Demokrasi korunmalıdır çünkü yurttaşların katılımını güvence altına alır.", expectAnyClaim: true, expectAnySupport: true, expectImplicit: true },
  { id: "AM-03", text: "Eğitim ücretsiz olmalıdır, bu nedenle fırsat eşitliği sağlanabilir.", expectAnyClaim: true, expectImplicit: false },
  { id: "AM-04", text: "Bilgi deneyime dayanır çünkü duyular olmadan kavramlar boş kalır.", expectAnyClaim: true, expectAnySupport: true, expectImplicit: true },
  { id: "AM-05", text: "Adalet eşitlik demektir.", expectTypes: ["definition"], expectImplicit: false },
  { id: "AM-06", text: "Özgürlük baskı olmaması anlamına gelir.", expectTypes: ["definition"], expectImplicit: false },
  { id: "AM-07", text: "İfade özgürlüğü değerlidir ancak nefret söylemi istisnadır.", expectAnyClaim: true, expectTypes: ["exception"], expectImplicit: false },
  { id: "AM-08", text: "Yalan söylemek yanlıştır ama bir insanın hayatını kurtarmak için gerekli olabilir.", expectAnyClaim: true, expectTypes: ["exception"], expectImplicit: false },
  { id: "AM-09", text: "Diyelim ki bir yargıç tarafsız kalmazsa hukuk güveni sarsılır.", expectTypes: ["hypothetical_example"], expectImplicit: false },
  { id: "AM-10", text: "Diyelim ki bir toplumda herkes yalnızca kendi çıkarını gözetti.", expectTypes: ["hypothetical_example"], expectImplicit: false },
  { id: "AM-11", text: "Bazıları ahlakın göreceli olduğunu düşünüyor.", expectTypes: ["attributed_belief"], expectImplicit: false, expectExternal: true },
  { id: "AM-12", text: "Kant'a göre ödev her zaman sonuçtan önce gelir.", expectTypes: ["attributed_belief"], expectImplicit: false, expectExternal: true },
  { id: "AM-13", text: "Araştırmalar düzenli uykunun odaklanmayı artırdığını gösteriyor.", expectTypes: ["evidence"], expectImplicit: false },
  { id: "AM-14", text: "Verilere göre eğitim yatırımı uzun vadede üretkenliği yükseltir.", expectTypes: ["evidence"], expectImplicit: false },
  { id: "AM-15", text: "Eşitlik her toplumda korunmalıdır ve ahlaki bir değerdir.", expectTypes: ["value_statement"], expectImplicit: false },
  { id: "AM-16", text: "Şeffaflık kurumsal güven için gereklidir çünkü belirsizlik kuşkuyu besler.", expectAnyClaim: true, expectAnySupport: true, expectImplicit: true },
  { id: "AM-17", text: "Sözleşmelere uyulmalıdır; dolayısıyla verilen söz bağlayıcıdır.", expectAnyClaim: true, expectImplicit: false },
  { id: "AM-18", text: "Bilimsel yöntem sınanabilir olmalıdır, aksi halde bilgi güvenilir olmaz.", expectTypes: ["claim"], expectImplicit: false },
  { id: "AM-19", text: "Özgürlük önemlidir fakat başkalarının haklarıyla sınırlıdır.", expectAnyClaim: true, expectTypes: ["exception"], expectImplicit: false },
  { id: "AM-20", text: "Sanat toplumu dönüştürür çünkü empati kurma becerisini geliştirir.", expectAnyClaim: true, expectAnySupport: true, expectImplicit: true },
  { id: "AM-21", text: "Birçok insan teknolojinin iletişimi zayıflattığını savunuyor.", expectTypes: ["attributed_belief"], expectImplicit: false, expectExternal: true },
  { id: "AM-22", text: "Dürüstlük ahlaki olarak üstündür.", expectTypes: ["value_statement"], expectImplicit: false },
  { id: "AM-23", text: "Varsayalım ki yapay zekâ tüm kararları kendisi veriyor.", expectTypes: ["hypothetical_example"], expectImplicit: false },
  { id: "AM-24", text: "Klinik çalışma sonuçları düzenli egzersizin stresi azalttığını doğruluyor.", expectTypes: ["evidence"], expectImplicit: false },
  { id: "AM-25", text: "Bireysel özerklik korunmalıdır çünkü insan kendi yaşamının yazarıdır.", expectAnyClaim: true, expectAnySupport: true, expectImplicit: true }
];
miningEval.forEach(c => evalCases.push({ category: "argument_mining", ...c }));

const miningDev = [
  { id: "DEV-AM-01", text: "Hukuk devleti zorunludur çünkü keyfiliği engeller.", expectAnyClaim: true, expectAnySupport: true, expectImplicit: true },
  { id: "DEV-AM-02", text: "Aristoteles'e göre erdem iki aşırılık arasındaki orta yoldur.", expectTypes: ["attributed_belief"], expectImplicit: false, expectExternal: true },
  { id: "DEV-AM-03", text: "Dayanışma toplumda her zaman korunmalıdır.", expectTypes: ["value_statement"], expectImplicit: false }
];
miningDev.forEach(c => devCases.push({ category: "argument_mining", ...c }));

// 2. Toulmin Structure (20 eval + 3 dev)
const toulminTexts = [
  { id: "TM-01", text: "İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur.", expectClaim: true, expectData: true, expectRebuttal: false, expectMissingWarrant: true },
  { id: "TM-02", text: "Yalan söylemek yanlıştır ama bir insanın hayatını kurtarmak için gerekli olabilir.", expectClaim: true, expectData: false, expectRebuttal: true, expectMissingWarrant: false },
  { id: "TM-03", text: "İfade özgürlüğü korunmalıdır çünkü demokratik tartışma buna bağlıdır ancak şiddet çağrısı istisnadır.", expectClaim: true, expectData: true, expectRebuttal: true, expectMissingWarrant: true },
  { id: "TM-04", text: "Genellikle toplumsal kurallar uyumu artırır çünkü belirsizliği azaltır.", expectClaim: true, expectData: true, expectRebuttal: false, expectQualifier: true },
  { id: "TM-05", text: "Çoğunlukla bilimsel modeller gerçeğe yaklaşır çünkü deneyle sınanırlar.", expectClaim: true, expectData: true, expectRebuttal: false, expectQualifier: true },
  { id: "TM-06", text: "Vergi adaleti şarttır çünkü kamu hizmetleri ortak katkı gerektirir.", expectClaim: true, expectData: true, expectRebuttal: false, expectMissingWarrant: true },
  { id: "TM-07", text: "Özel hayat korunmalıdır fakat ağır suç şüphesi yargı kararıyla istisna oluşturabilir.", expectClaim: true, expectData: false, expectRebuttal: true },
  { id: "TM-08", text: "Eğitimde eleştirel düşünme öncelikli olmalıdır çünkü ezber hızla eskir.", expectClaim: true, expectData: true, expectRebuttal: false },
  { id: "TM-09", text: "Büyük ölçüde şeffaflık yolsuzluğu azaltır çünkü denetimi kolaylaştırır.", expectClaim: true, expectData: true, expectQualifier: true },
  { id: "TM-10", text: "Hayvan hakları korunmalıdır çünkü hissedebilir varlıklardır.", expectClaim: true, expectData: true, expectRebuttal: false },
  { id: "TM-11", text: "Kurallara uymak gerekir ama adaletsiz bir kurala itiraz edilebilir.", expectClaim: true, expectData: false, expectRebuttal: true },
  { id: "TM-12", text: "Bilgi paylaşılmalıdır çünkü ortak ilerleme işbirliğiyle olur.", expectClaim: true, expectData: true, expectRebuttal: false },
  { id: "TM-13", text: "Muhtemelen otomasyon bazı meslekleri dönüştürecek çünkü tekrarlı işler hızla devrediliyor.", expectClaim: true, expectData: true, expectQualifier: true },
  { id: "TM-14", text: "Doğayı korumak zorunludur çünkü gelecek kuşakların yaşam hakkı buna bağlıdır.", expectClaim: true, expectData: true, expectRebuttal: false },
  { id: "TM-15", text: "Söz tutmak esastır ancak olağanüstü mücbir sebep istisnadır.", expectClaim: true, expectData: false, expectRebuttal: true },
  { id: "TM-16", text: "Kısmen ekonomik özgürlük bireysel seçimleri genişletir çünkü bağımlılığı azaltır.", expectClaim: true, expectData: true, expectQualifier: true },
  { id: "TM-17", text: "Yerel yönetimler güçlendirilmelidir çünkü yerel ihtiyaçları daha hızlı görürler.", expectClaim: true, expectData: true, expectRebuttal: false },
  { id: "TM-18", text: "Sansür reddedilmelidir fakat çocukların korunması özel bir istisna gerektirir.", expectClaim: true, expectData: false, expectRebuttal: true },
  { id: "TM-19", text: "Tarih öğretimi önemlidir çünkü geçmiş hatalardan ders çıkarılır.", expectClaim: true, expectData: true, expectRebuttal: false },
  { id: "TM-20", text: "Çoğu durumda açık iletişim çatışmayı çözer çünkü yanlış anlamaları azaltır.", expectClaim: true, expectData: true, expectQualifier: true }
];
toulminTexts.forEach(c => evalCases.push({ category: "toulmin_structure", ...c }));

[
  { id: "DEV-TM-01", text: "Kamusal alan korunmalıdır çünkü ortak yaşamı destekler.", expectClaim: true, expectData: true, expectRebuttal: false },
  { id: "DEV-TM-02", text: "Cezalar caydırıcı olmalıdır ancak orantısız olmamalıdır.", expectClaim: true, expectData: false, expectRebuttal: true },
  { id: "DEV-TM-03", text: "Genellikle işbirliği rekabetten daha verimlidir çünkü kaynak israfını önler.", expectClaim: true, expectData: true, expectQualifier: true }
].forEach(c => devCases.push({ category: "toulmin_structure", ...c }));

// 3. Relations & Grounded Semantics (20 eval + 3 dev)
const relationEval = [
  { id: "RL-01", mode: "classify", source: { componentId: "s1", componentType: "reason", text: "Kendi kararlarından sorumludur.", context: "genel" }, target: { componentId: "t1", componentType: "claim", text: "İnsan özgür olmalıdır.", context: "genel" }, expectRelation: "supports" },
  { id: "RL-02", mode: "classify", source: { componentId: "s2", componentType: "objection", text: "Bu iddia doğru değildir.", context: "genel" }, target: { componentId: "t2", componentType: "claim", text: "Her kural mutlaktır.", context: "genel" }, expectRelation: "rebuts" },
  { id: "RL-03", mode: "classify", source: { componentId: "s3", componentType: "exception", text: "Hayat kurtarmak istisnadır.", context: "genel" }, target: { componentId: "t3", componentType: "claim", text: "Yalan yanlıştır.", context: "genel" }, expectRelation: "exception_to" },
  { id: "RL-04", mode: "classify", source: { componentId: "s4", componentType: "evidence", text: "Veriler bunu destekliyor.", context: "genel" }, target: { componentId: "t4", componentType: "claim", text: "Eğitim önemlidir.", context: "genel" }, expectRelation: "supports" },
  { id: "RL-05", mode: "classify", source: { componentId: "s5", componentType: "definition", text: "Adalet eşitlik demektir.", context: "genel" }, target: { componentId: "t5", componentType: "claim", text: "Adalet gerekir.", context: "genel" }, expectRelation: "defines" },
  { id: "RL-06", mode: "classify", source: { componentId: "s6", componentType: "premise", text: "Katılım güvence sağlar.", context: "genel" }, target: { componentId: "t6", componentType: "claim", text: "Demokrasi korunmalıdır.", context: "genel" }, expectRelation: "supports" },
  { id: "RL-07", mode: "classify", source: { componentId: "s7", componentType: "claim", text: "Bu gerekçe sonucu kanıtlamaz ve bağlantı geçersiz.", context: "genel" }, target: { componentId: "t7", componentType: "claim", text: "İddia doğrudur.", context: "genel" }, expectRelation: "undercuts" },
  { id: "RL-08", mode: "classify", source: { componentId: "s8", componentType: "claim", text: "Yalnızca belli koşullarda geçerlidir.", context: "genel" }, target: { componentId: "t8", componentType: "claim", text: "Kural uygulanır.", context: "genel" }, expectRelation: "qualifies" },
  { id: "RL-09", mode: "classify", source: { componentId: "s9", componentType: "claim", text: "Düşünsel açıdan özgürüz.", context: "düşünsel" }, target: { componentId: "t9", componentType: "claim", text: "Ekonomik açıdan sınırlıyız.", context: "ekonomik" }, expectRelation: "context_difference" },
  { id: "RL-10", mode: "classify", source: { componentId: "s10", componentType: "objection", text: "Ödev gereği yasaktır, katılmıyorum.", context: "genel" }, target: { componentId: "t10", componentType: "claim", text: "Hak gereği yapılmalıdır.", context: "genel" }, options: { isNormativePair: true }, expectRelation: "normative_conflict" },
  { id: "RL-11", mode: "classify", source: { componentId: "s11", componentType: "counterargument", text: "Tam tersine kabul edilemez.", context: "genel" }, target: { componentId: "t11", componentType: "claim", text: "Sansür uygundur.", context: "genel" }, expectRelation: "rebuts" },
  { id: "RL-12", mode: "classify", source: { componentId: "s12", componentType: "claim", text: "Çoğu zaman geçerlidir.", context: "genel" }, target: { componentId: "t12", componentType: "claim", text: "İletişim çözer.", context: "genel" }, expectRelation: "qualifies" },
  {
    id: "RL-13", mode: "grounded",
    nodes: ["A", "B"],
    relations: [{ fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "user_confirmed" }],
    expectIn: ["A"], expectOut: ["B"], expectUndec: []
  },
  {
    id: "RL-14", mode: "grounded",
    nodes: ["A", "B", "C"],
    relations: [
      { fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "user_confirmed" },
      { fromId: "B", toId: "C", relationType: "attacks", confirmationStatus: "user_confirmed" }
    ],
    expectIn: ["A", "C"], expectOut: ["B"], expectUndec: []
  },
  {
    id: "RL-15", mode: "grounded",
    nodes: ["A", "B"],
    relations: [
      { fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "user_confirmed" },
      { fromId: "B", toId: "A", relationType: "attacks", confirmationStatus: "user_confirmed" }
    ],
    expectIn: [], expectOut: [], expectUndec: ["A", "B"]
  },
  {
    id: "RL-16", mode: "grounded",
    nodes: ["A", "B"],
    relations: [{ fromId: "A", toId: "B", relationType: "supports", confirmationStatus: "user_confirmed" }],
    expectIn: ["A", "B"], expectOut: [], expectUndec: []
  },
  {
    id: "RL-17", mode: "grounded",
    nodes: ["A", "B"],
    relations: [{ fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "unconfirmed_candidate" }],
    expectIn: ["A", "B"], expectOut: [], expectUndec: []
  },
  {
    id: "RL-18", mode: "grounded",
    nodes: ["A", "B", "C"],
    relations: [
      { fromId: "A", toId: "B", relationType: "rebuts", confirmationStatus: "user_confirmed" },
      { fromId: "B", toId: "C", relationType: "undercuts", confirmationStatus: "user_confirmed" }
    ],
    expectIn: ["A", "C"], expectOut: ["B"], expectUndec: []
  },
  {
    id: "RL-19", mode: "grounded",
    nodes: ["A", "B", "C", "D"],
    relations: [
      { fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "user_confirmed" },
      { fromId: "B", toId: "C", relationType: "attacks", confirmationStatus: "user_confirmed" },
      { fromId: "C", toId: "D", relationType: "attacks", confirmationStatus: "user_confirmed" }
    ],
    expectIn: ["A", "C"], expectOut: ["B", "D"], expectUndec: []
  },
  {
    id: "RL-20", mode: "grounded",
    nodes: ["A"],
    relations: [{ fromId: "A", toId: "A", relationType: "attacks", confirmationStatus: "user_confirmed" }],
    expectIn: [], expectOut: [], expectUndec: ["A"]
  }
];
relationEval.forEach(c => evalCases.push({ category: "relations_and_grounded", ...c }));

[
  { id: "DEV-RL-01", mode: "classify", source: { componentId: "ds1", componentType: "reason", text: "Keyfiliği engeller.", context: "genel" }, target: { componentId: "dt1", componentType: "claim", text: "Hukuk devleti zorunludur.", context: "genel" }, expectRelation: "supports" },
  { id: "DEV-RL-02", mode: "classify", source: { componentId: "ds2", componentType: "exception", text: "Mücbir sebep istisnadır.", context: "genel" }, target: { componentId: "dt2", componentType: "claim", text: "Söz tutulmalıdır.", context: "genel" }, expectRelation: "exception_to" },
  {
    id: "DEV-RL-03", mode: "grounded",
    nodes: ["X", "Y"],
    relations: [{ fromId: "X", toId: "Y", relationType: "attacks", confirmationStatus: "user_confirmed" }],
    expectIn: ["X"], expectOut: ["Y"], expectUndec: []
  }
].forEach(c => devCases.push({ category: "relations_and_grounded", ...c }));

// 4. Argumentation Schemes (15 eval + 3 dev)
const schemeEval = [
  { id: "SC-01", text: "Uzmanlar bu aşının güvenli olduğunu belirtiyor.", expectScheme: "authority" },
  { id: "SC-02", text: "Profesör bu konuda uzun yıllar çalıştığını açıkladı.", expectScheme: "authority" },
  { id: "SC-03", text: "Tıpkı bir orkestra gibi toplum da uyum gerektirir.", expectScheme: "analogy" },
  { id: "SC-04", text: "Devlet yönetimi bir gemi kaptanına benzetilebilir.", expectScheme: "analogy" },
  { id: "SC-05", text: "Örneğin, İskandinav ülkelerinde eğitim ücretsizdir.", expectScheme: "example" },
  { id: "SC-06", text: "Mesela, geçmişteki reformlar verimliliği artırdı.", expectScheme: "example" },
  { id: "SC-07", text: "Bu yasa kabul edilirse ekonomik zarara yol açar.", expectScheme: "consequences" },
  { id: "SC-08", text: "Şeffaflık artarsa kamusal fayda sağlar.", expectScheme: "consequences" },
  { id: "SC-09", text: "Stres arttıkça uyku kalitesi azalır ve yorgunluğa neden olur.", expectScheme: "causal" },
  { id: "SC-10", text: "Eğitim bütçesi düştüğü için eşitsizlik yüzünden oluştu.", expectScheme: "causal" },
  { id: "SC-11", text: "Adil bir topluma ulaşmak için hukuku güçlendirmek gerekir.", expectScheme: "practical_reasoning" },
  { id: "SC-12", text: "Eğer daha verimli olmak istiyorsak planlı çalışmalıyız.", expectScheme: "practical_reasoning" },
  { id: "SC-13", text: "Adalet tanımı gereği herkese hakkını vermektir.", expectScheme: "definition" },
  { id: "SC-14", text: "Bütün insanlar eşit haklarla doğar.", expectScheme: "generalization" },
  { id: "SC-15", text: "Eğer bir sistem sınanabilir ise o halde bilimseldir.", expectScheme: "deductive" }
];
schemeEval.forEach(c => evalCases.push({ category: "argumentation_schemes", ...c }));

[
  { id: "DEV-SC-01", text: "Bilim insanları iklim verilerini açıkladı.", expectScheme: "authority" },
  { id: "DEV-SC-02", text: "Özgürlük özü gereği kendi kararını vermektir.", expectScheme: "definition" },
  { id: "DEV-SC-03", text: "Tıpkı bir ağaç gibi kültür de köklerinden beslenir.", expectScheme: "analogy" }
].forEach(c => devCases.push({ category: "argumentation_schemes", ...c }));

// 5. Fallacy Risk Analysis (25 eval + 3 dev — includes formal, informal, and negative controls)
const fallacyEval = [
  { id: "FL-01", formalAttempt: { pattern: "affirming_the_consequent" }, text: "Eğer yağmur yağarsa yer ıslanır. Yer ıslak, o halde yağmur yağdı.", expectStatus: "verified_formal_error", expectPattern: "affirming_the_consequent" },
  { id: "FL-02", formalAttempt: { pattern: "denying_the_antecedent" }, text: "Eğer çalışırsan kazanırsın. Çalışmadın, o halde kazanamadın.", expectStatus: "verified_formal_error", expectPattern: "denying_the_antecedent" },
  { id: "FL-03", formalAttempt: { pattern: "invalid_universal_generalization" }, text: "Ali dürüsttür, o halde herkes dürüsttür.", expectStatus: "verified_formal_error", expectPattern: "invalid_universal_generalization" },
  { id: "FL-04", formalAttempt: { pattern: "invalid_existential_inference" }, text: "Bazı insanlar doktordur, o halde Ayşe doktordur.", expectStatus: "verified_formal_error", expectPattern: "invalid_existential_inference" },
  { id: "FL-05", formalAttempt: { pattern: "circular_inference" }, text: "Bu metin doğrudur çünkü doğru olduğu metinde yazar.", expectStatus: "verified_formal_error", expectPattern: "circular_inference" },
  { id: "FL-06", text: "Sen zaten cahil birisin, bu yüzden dediğin yanlış.", expectStatus: "potential_argumentative_risk", expectPattern: "ad_hominem" },
  { id: "FL-07", text: "Kişiliği bozuk olduğu için dediği yanlış.", expectStatus: "potential_argumentative_risk", expectPattern: "ad_hominem" },
  { id: "FL-08", text: "Ya bizdensin ya düşmansın, başka seçenek yok.", expectStatus: "potential_argumentative_risk", expectPattern: "false_dilemma" },
  { id: "FL-09", text: "Ya tam özgürlük ya da tam kaos, üçüncü bir yol yok.", expectStatus: "potential_argumentative_risk", expectPattern: "false_dilemma" },
  { id: "FL-10", text: "Bir kere kötü deneyim yaşadım, bu yüzden bütün kurumlar bozuk.", expectStatus: "potential_argumentative_risk", expectPattern: "hasty_generalization" },
  { id: "FL-11", text: "Tanıdığım iki kişi böyle yaptı, demek ki herkes bencil.", expectStatus: "potential_argumentative_risk", expectPattern: "hasty_generalization" },
  { id: "FL-12", text: "Eğer bu küçük kuralı esnetirsek sonunda toplum tamamen çöker.", expectStatus: "potential_argumentative_risk", expectPattern: "slippery_slope" },
  { id: "FL-13", text: "Herkes böyle düşünüyor, o halde kesinlikle doğrudur.", expectStatus: "potential_argumentative_risk", expectPattern: "appeal_to_popularity" },
  { id: "FL-14", text: "Çoğunluk bunu seçtiğine göre kesin doğru olmalı.", expectStatus: "potential_argumentative_risk", expectPattern: "appeal_to_popularity" },
  { id: "FL-15", text: "Yeni uygulama geldi, ertesi gün satışlar düştü; demek ki kesin bu yüzden oldu.", expectStatus: "potential_argumentative_risk", expectPattern: "post_hoc" },
  { id: "FL-16", text: "Bu yasa adildir çünkü adaletli bir yasadır.", expectStatus: "potential_argumentative_risk", expectPattern: "begging_the_question" },
  // Negative controls — must NOT overdiagnose!
  { id: "FL-17", text: "Tıp uzmanları sağlık alanında klinik çalışma ve hakemli araştırma verilerine dayanarak bu tedaviyi öneriyor.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-18", text: "İklim bilimciler iklim verileri üzerine hakemli çalışmalara dayanarak ısınmayı açıklıyor.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-19", text: "Hukukçular hukuk alanında yerleşik içtihatlara dayanarak bu yorumu yapıyor.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-20", text: "Fizikçiler fizik yasalarını deneysel verilere dayanarak açıklıyor.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-21", text: "Ortak ilke bakımından karşılaştırılabilir ve benzer bir yapı taşıyan bu iki sistem birlikte incelenebilir.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-22", text: "İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-23", text: "Demokrasi yurttaşların katılımını güvence altına alır.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-24", text: "Ekonomistler ekonomi politikalarını araştırma verilerine dayanarak değerlendiriyor.", expectStatus: "no_detected_issue", isNegativeControl: true },
  { id: "FL-25", text: "Kendi uzmanlık alanında hakemli makaleler yayımlayan araştırmacılar bu bulguyu doğruladı.", expectStatus: "no_detected_issue", isNegativeControl: true }
];
fallacyEval.forEach(c => evalCases.push({ category: "fallacy_risk_analysis", ...c }));

[
  { id: "DEV-FL-01", formalAttempt: { pattern: "affirming_the_consequent" }, text: "P->Q, Q, dolayısıyla P.", expectStatus: "verified_formal_error", expectPattern: "affirming_the_consequent" },
  { id: "DEV-FL-02", text: "Ya tamamen özgürüz ya da hiç özgür değiliz, başka yol yok.", expectStatus: "potential_argumentative_risk", expectPattern: "false_dilemma" },
  { id: "DEV-FL-03", text: "Kendi uzmanlık alanında hakemli araştırma verilerine dayanarak konuşuyor.", expectStatus: "no_detected_issue", isNegativeControl: true }
].forEach(c => devCases.push({ category: "fallacy_risk_analysis", ...c }));

// 6. Counterexamples (15 eval + 3 dev)
const counterEval = [
  { id: "CE-01", mode: "formal", premises: [{ type: "Implication", left: { type: "Proposition", name: "p" }, right: { type: "Proposition", name: "q" } }, { type: "Proposition", name: "q" }], conclusion: { type: "Proposition", name: "p" }, expectCountermodel: true },
  { id: "CE-02", mode: "formal", premises: [{ type: "Implication", left: { type: "Proposition", name: "p" }, right: { type: "Proposition", name: "q" } }, { type: "Negation", operand: { type: "Proposition", name: "p" } }], conclusion: { type: "Negation", operand: { type: "Proposition", name: "q" } }, expectCountermodel: true },
  { id: "CE-03", mode: "formal", premises: [{ type: "Implication", left: { type: "Proposition", name: "p" }, right: { type: "Proposition", name: "q" } }, { type: "Proposition", name: "p" }], conclusion: { type: "Proposition", name: "q" }, expectCountermodel: false },
  { id: "CE-04", mode: "formal", premises: [{ type: "Disjunction", left: { type: "Proposition", name: "p" }, right: { type: "Proposition", name: "q" } }], conclusion: { type: "Proposition", name: "p" }, expectCountermodel: true },
  { id: "CE-05", mode: "formal", premises: [{ type: "Conjunction", left: { type: "Proposition", name: "p" }, right: { type: "Proposition", name: "q" } }], conclusion: { type: "Proposition", name: "p" }, expectCountermodel: false },
  { id: "CE-06", mode: "formal", premises: [{ type: "Implication", left: { type: "Proposition", name: "p" }, right: { type: "Proposition", name: "q" } }, { type: "Negation", operand: { type: "Proposition", name: "q" } }], conclusion: { type: "Negation", operand: { type: "Proposition", name: "p" } }, expectCountermodel: false },
  { id: "CE-07", mode: "formal", premises: [{ type: "Proposition", name: "p" }], conclusion: { type: "Conjunction", left: { type: "Proposition", name: "p" }, right: { type: "Proposition", name: "q" } }, expectCountermodel: true },
  { id: "CE-08", mode: "formal", premises: [{ type: "Implication", left: { type: "Proposition", name: "p" }, right: { type: "Disjunction", left: { type: "Proposition", name: "q" }, right: { type: "Proposition", name: "r" } } }, { type: "Proposition", name: "p" }], conclusion: { type: "Proposition", name: "q" }, expectCountermodel: true },
  { id: "CE-09", mode: "hypothetical", text: "Yalan söylemek her zaman yanlıştır.", expectHypothetical: true },
  { id: "CE-10", mode: "hypothetical", text: "Bütün insanlar her zaman yalnızca kendi çıkarını düşünür.", expectHypothetical: true },
  { id: "CE-11", mode: "hypothetical", text: "Hiçbir koşulda kural ihlal edilemez.", expectHypothetical: true },
  { id: "CE-12", mode: "hypothetical", text: "Özgürlük her zaman mutluluk getirir.", expectHypothetical: true },
  { id: "CE-13", mode: "hypothetical", text: "Adalet daima mutlak eşitlik demektir.", expectHypothetical: true },
  { id: "CE-14", mode: "hypothetical", text: "Herkes aynı koşullarda aynı kararı verir.", expectHypothetical: true },
  { id: "CE-15", mode: "hypothetical", text: "Bilgi kesinlikle yalnızca duyularla elde edilir.", expectHypothetical: true }
];
counterEval.forEach(c => evalCases.push({ category: "counterexamples", ...c }));

[
  { id: "DEV-CE-01", mode: "formal", premises: [{ type: "Disjunction", left: { type: "Proposition", name: "a" }, right: { type: "Proposition", name: "b" } }], conclusion: { type: "Proposition", name: "b" }, expectCountermodel: true },
  { id: "DEV-CE-02", mode: "formal", premises: [{ type: "Conjunction", left: { type: "Proposition", name: "a" }, right: { type: "Proposition", name: "b" } }], conclusion: { type: "Proposition", name: "b" }, expectCountermodel: false },
  { id: "DEV-CE-03", mode: "hypothetical", text: "Her kural istisnasız uygulanmalıdır.", expectHypothetical: true }
].forEach(c => devCases.push({ category: "counterexamples", ...c }));

// 7. Dialectical Strategy Selection (20 eval + 3 dev — acceptable strategy sets)
const strategyEval = [
  { id: "ST-01", input: { reasoning: { contradictions: [{ id: "c1", left: "P1", right: "P2", statement: "Çelişki" }] }, activeTopic: "özgürlük" }, acceptableStrategies: ["consistency_examination", "scope_clarification"] },
  { id: "ST-02", input: { reasoning: { deonticFindings: [{ relation: "normative_conflict", explanationTr: "Ödev çatışması" }] }, activeTopic: "etik" }, acceptableStrategies: ["value_conflict_exploration", "consistency_examination"] },
  { id: "ST-03", input: { argumentation: { components: [{ componentId: "a1", componentType: "assumption", text: "Sorumluluk özgürlük gerektirir", confirmationStatus: "unconfirmed_assumption_candidate" }] }, activeTopic: "özgürlük" }, acceptableStrategies: ["implicit_assumption_verification", "premise_clarification"] },
  { id: "ST-04", input: { fuzzy: { conflicts: [{ conflictType: "graded_tension", conceptId: "özgürlük", degrees: [0.85, 0.25], difference: 0.6 }] }, activeTopic: "özgürlük" }, acceptableStrategies: ["fuzzy_boundary_exploration", "threshold_clarification"] },
  { id: "ST-05", input: { fuzzy: { evaluations: [{ status: "missing_context", conceptId: "adalet" }] }, activeTopic: "adalet" }, acceptableStrategies: ["scope_clarification", "fuzzy_boundary_exploration", "concept_clarification"] },
  { id: "ST-06", input: { argumentation: { counterexamples: { hypothetical: [{ counterexampleId: "ce1", promptTr: "Hayat kurtarma durumunda ne olur?" }] } }, activeTopic: "dürüstlük" }, acceptableStrategies: ["counterexample_exploration", "exception_testing"] },
  { id: "ST-07", input: { argumentation: { schemes: [{ schemeId: "authority", criticalQuestions: [{ id: "cq1", questionTr: "Uzmanlık alanı ilgili mi?" }] }] }, activeTopic: "bilgi" }, acceptableStrategies: ["evidence_request", "premise_clarification", "perspective_comparison"] },
  { id: "ST-08", input: { argumentation: { toulmin: [{ claim: { text: "İddia" }, data: [], warrants: [], rebuttals: [{ text: "İstisna" }] }] }, activeTopic: "etik" }, acceptableStrategies: ["exception_testing", "evidence_request", "premise_clarification"] },
  { id: "ST-09", input: { semantic: { drafts: [{ quantifier: "universal", scope: "genel", text: "Herkes aynı düşünür." }] }, activeTopic: "toplum" }, acceptableStrategies: ["quantifier_clarification", "counterexample_exploration", "scope_clarification"] },
  { id: "ST-10", input: { semantic: { drafts: [{ scope: "belirsiz", text: "Özgürlük önemlidir." }] }, activeTopic: "özgürlük" }, acceptableStrategies: ["scope_clarification", "concept_clarification", "definition_refinement"] },
  { id: "ST-11", input: { argumentation: { fallacies: { findings: [{ findingId: "f1", pattern: "false_dilemma", status: "potential_argumentative_risk", socraticQuestionTr: "Orta bir yol olabilir mi?" }] } }, activeTopic: "siyaset" }, acceptableStrategies: ["alternative_hypothesis_exploration", "perspective_comparison", "counterexample_exploration"] },
  { id: "ST-12", input: { argumentation: { fallacies: { findings: [{ findingId: "f2", pattern: "affirming_the_consequent", status: "verified_formal_error", socraticQuestionTr: "Başka bir neden olabilir mi?" }] } }, activeTopic: "mantık" }, acceptableStrategies: ["alternative_hypothesis_exploration", "consistency_examination", "counterexample_exploration"] },
  { id: "ST-13", input: { reasoning: { derived: [{ id: "d1", statement: "Sonuç Q" }] }, activeTopic: "hukuk" }, acceptableStrategies: ["consequence_examination", "reflective_synthesis", "consistency_examination"] },
  { id: "ST-14", input: { argumentation: { components: [{ componentId: "c1", componentType: "definition", text: "Adalet eşitliktir", confirmationStatus: "user_confirmed" }] }, activeTopic: "adalet" }, acceptableStrategies: ["definition_refinement", "concept_clarification", "counterexample_exploration"] },
  { id: "ST-15", input: { argumentation: { components: [{ componentId: "c1", componentType: "claim", text: "Eğitim ücretsiz olmalıdır", confirmationStatus: "user_confirmed" }] }, activeTopic: "eğitim" }, acceptableStrategies: ["evidence_request", "premise_clarification", "consequence_examination", "concept_clarification"] },
  { id: "ST-16", input: { argumentation: { components: [{ componentId: "c1", componentType: "value_statement", text: "Eşitlik özgürlükten önemlidir", confirmationStatus: "user_confirmed" }] }, activeTopic: "adalet" }, acceptableStrategies: ["value_conflict_exploration", "perspective_comparison", "concept_clarification"] },
  { id: "ST-17", input: { fuzzy: { evaluations: [{ status: "complete", conceptId: "cesaret", outputValue: 5.0 }] }, activeTopic: "cesaret" }, acceptableStrategies: ["threshold_clarification", "fuzzy_boundary_exploration", "concept_clarification"] },
  { id: "ST-18", input: { reasoning: { defeated: [{ conclusionFormula: "P" }] }, activeTopic: "etik" }, acceptableStrategies: ["exception_testing", "scope_clarification", "consistency_examination"] },
  { id: "ST-19", input: { argumentation: { components: [{ componentId: "c1", componentType: "attributed_belief", text: "Bazıları böyle diyor", speaker: "other", confirmationStatus: "attributed_external" }] }, activeTopic: "felsefe" }, acceptableStrategies: ["perspective_comparison", "concept_clarification", "premise_clarification"] },
  { id: "ST-20", input: { activeTopic: "bilgi", turnIndex: 6 }, acceptableStrategies: ["reflective_synthesis", "concept_clarification", "perspective_comparison"] }
];
strategyEval.forEach(c => evalCases.push({ category: "strategy_selection", ...c }));

[
  { id: "DEV-ST-01", input: { reasoning: { contradictions: [{ id: "dc1", left: "A", right: "B" }] }, activeTopic: "mantık" }, acceptableStrategies: ["consistency_examination", "scope_clarification"] },
  { id: "DEV-ST-02", input: { fuzzy: { conflicts: [{ conflictType: "graded_tension", conceptId: "adalet", degrees: [0.9, 0.2], difference: 0.7 }] }, activeTopic: "adalet" }, acceptableStrategies: ["fuzzy_boundary_exploration", "threshold_clarification"] },
  { id: "DEV-ST-03", input: { argumentation: { components: [{ componentId: "da1", componentType: "assumption", text: "Örtük varsayım", confirmationStatus: "unconfirmed_assumption_candidate" }] }, activeTopic: "etik" }, acceptableStrategies: ["implicit_assumption_verification", "premise_clarification"] }
].forEach(c => devCases.push({ category: "strategy_selection", ...c }));

// 8. Question Ranking & Dialogue Quality (20 eval + 3 dev)
const qualityEval = Array.from({ length: 20 }, (_, i) => ({
  id: `QR-${String(i + 1).padStart(2, "0")}`,
  mode: i < 7 ? "repetition_avoidance" : (i < 14 ? "trace_replay_and_determinism" : "non_accusatory_and_grounding"),
  activeTopic: ["özgürlük", "adalet", "bilgi", "cesaret", "doğruluk"][i % 5],
  repeatStrategy: i < 7 ? "concept_clarification" : null,
  input: i % 2 === 0
    ? { fuzzy: { conflicts: [{ conflictType: "graded_tension", conceptId: "özgürlük", degrees: [0.85, 0.2], difference: 0.65 }] }, activeTopic: "özgürlük" }
    : { argumentation: { components: [{ componentId: `qac_${i}`, componentType: "assumption", text: "Örtük ilke", confirmationStatus: "unconfirmed_assumption_candidate" }] }, activeTopic: "adalet" }
}));
qualityEval.forEach(c => evalCases.push({ category: "question_ranking_and_dialogue", ...c }));

[
  { id: "DEV-QR-01", mode: "repetition_avoidance", activeTopic: "özgürlük", repeatStrategy: "concept_clarification", input: { fuzzy: { conflicts: [{ conflictType: "graded_tension", conceptId: "özgürlük", degrees: [0.8, 0.2], difference: 0.6 }] }, activeTopic: "özgürlük" } },
  { id: "DEV-QR-02", mode: "trace_replay_and_determinism", activeTopic: "adalet", input: { reasoning: { contradictions: [{ id: "c_dev", left: "P", right: "not P" }] }, activeTopic: "adalet" } },
  { id: "DEV-QR-03", mode: "non_accusatory_and_grounding", activeTopic: "bilgi", input: { argumentation: { fallacies: { findings: [{ findingId: "f_dev", pattern: "ad_hominem", status: "potential_argumentative_risk", socraticQuestionTr: "İddianın kendisini ayrı ele alabilir miyiz?" }] } }, activeTopic: "bilgi" } }
].forEach(c => devCases.push({ category: "question_ranking_and_dialogue", ...c }));

const dataset = {
  datasetId: "tr-argumentation-v1",
  version: "1.0.0",
  language: "tr",
  syntheticDisclaimer: "Bu veri seti kontrollü sentetik Türkçe argümantasyon ve Sokratik strateji test vakalarından oluşur; gerçek dünya serbest diyalog performansı olarak yorumlanmamalıdır.",
  counts: {
    eval: evalCases.length,
    dev: devCases.length,
    total: evalCases.length + devCases.length
  },
  eval: evalCases,
  dev: devCases
};

const outPath = path.resolve("datasets/tr-argumentation-v1.json");
fs.writeFileSync(outPath, JSON.stringify(dataset, null, 2), "utf8");
console.log("Generated", outPath, dataset.counts);
