/**
 * Socratest Sprint 07 (v7.0.0) — Verified Initial Philosophical Knowledge Corpus (§8, §9, §13, §15)
 *
 * Contains 104 structured, source-linked philosophical claims and 104 retrievable
 * knowledge units/passages across 16 philosophers, 28 verified bibliographic sources,
 * and 44 philosophical concepts.
 *
 * Integrity guarantees:
 * - Zero fabricated quotations: every Turkish text unit is explicitly marked as an
 *   independently authored analytical summary (`original_turkish_analytical_summary`)
 *   linked to a verified primary work / academic reference in SOURCE_REGISTRY.
 * - Zero copyrighted encyclopedia copying.
 * - Explicit coverage gap disclosure: non-Western traditions beyond Al-Farabi
 *   (East Asian, Indian, African, Indigenous philosophies) are not yet covered in v7.0.0.
 */

import { KNOWLEDGE_DOMAINS, KNOWLEDGE_MODEL_VERSION, deterministicContentHash, normalizeTurkishText } from "./knowledge-model.js";
import { SOURCE_BY_ID, PHILOSOPHER_BY_ID } from "./source-registry.js";

export const CORPUS_VERSION = "7.0.0";

export const CORPUS_COVERAGE_GAPS = Object.freeze([
  "İlk sürüm (v7.0.0) ağırlıklı olarak Antik Yunan, Helenistik, Erken Modern, Aydınlanma, 19–20. yüzyıl Kıta/Analitik gelenekleri ile klasik İslam felsefesinden Farabi'yi kapsar.",
  "Doğu Asya (Konfüçyüsçülük, Daoizm, Budist epistemoloji), Hint felsefesi (Nyaya, Vedanta), Afrika felsefesi (Ubuntu) ve yerli felsefi gelenekler henüz kapsam dışındadır.",
  "Klasik kaynakların telifsiz İngilizce çevirileri referans verilir; Türkçe analitik özetler Socratest tarafından özgün olarak kaleme alınmış olup yayımlanmış bir Türkçe çeviriden doğrudan alıntı değildir."
]);

function makeUnit(spec) {
  const src = SOURCE_BY_ID[spec.sourceId];
  const phil = spec.philosopherId ? PHILOSOPHER_BY_ID[spec.philosopherId] : null;
  const passageId = `psg_${spec.id}`;
  const claimId = `clm_${spec.id}`;
  const analyticalSummaryHash = deterministicContentHash(`${spec.statement}|${spec.passageText}`);
  const evidenceLayer = src?.sourceType === "primary_philosophical_work"
    ? "primary_work_analytical_summary"
    : "secondary_encyclopedia_analytical_summary";
  return Object.freeze({
    unitId: `ku_${spec.id}`,
    knowledgeDomain: KNOWLEDGE_DOMAINS.EXTERNAL,
    claimId,
    passageId,
    sourceId: spec.sourceId,
    documentId: spec.sourceId,
    editionId: src?.edition || "verified_bibliography",
    chapter: spec.chapter || "Genel",
    section: spec.section || "Ana Argüman",
    pageOrLocation: spec.location || spec.section || "Metin içi konum",
    statement: spec.statement,
    normalizedStatement: normalizeTurkishText(spec.statement),
    passageText: spec.passageText,
    surroundingContext: spec.surroundingContext || spec.historicalContext || "",
    // Explicit provenance hash separation (Pre-Merge Review §2)
    bibliographicMetadataHash: src?.bibliographicMetadataHash || null,
    sourceDocumentHash: null,
    sourcePassageHash: null,
    analyticalSummaryHash,
    originalPassageInspected: false,
    evidenceLayer,
    // Backward-compatible alias explicitly representing the analytical summary hash
    textHash: analyticalSummaryHash,
    claimType: spec.claimType || "attributed_philosophical_position",
    epistemicStatus: spec.epistemicStatus || "source_grounded_attribution",
    interpretationStatus: spec.interpretationStatus || "widely_attested",
    attributedAuthor: phil ? phil.name : (src?.author || "Felsefe Literatürü"),
    philosopherId: spec.philosopherId || null,
    philosophicalSchool: phil?.school || spec.school || "Genel Felsefe",
    relevantConcepts: Object.freeze([...spec.concepts]),
    concepts: Object.freeze([...spec.concepts]),
    stanceAxis: spec.stanceAxis || null,
    stanceDirection: spec.stanceDirection || null,
    sourceIds: Object.freeze(spec.sourceIds ? [...spec.sourceIds] : [spec.sourceId]),
    passageIds: Object.freeze([passageId]),
    historicalContext: spec.historicalContext || (phil ? phil.era : "Felsefe tarihi"),
    scope: spec.scope || "attributed_philosophical_framework",
    modality: spec.modality || "normative_or_conceptual",
    supportingEvidence: Object.freeze([passageId]),
    opposingEvidence: Object.freeze(spec.opposingUnitIds || []),
    language: "tr",
    translationStatus: "original_turkish_analytical_summary",
    licenseStatus: src?.licenseStatus || "metadata_and_original_summary_only",
    version: CORPUS_VERSION
  });
}

const RAW_UNITS = [
  // ================= SOCRATES (6) =================
  {
    id: "soc_01", philosopherId: "socrates", sourceId: "src_plato_apology",
    chapter: "Savunma (21a–23b)", section: "Sokratik Bilgelik", location: "Stephanus 21d",
    concepts: ["knowledge", "skepticism", "truth"],
    stanceAxis: "epistemic_humility", stanceDirection: "pro",
    statement: "Platon'un Savunma diyaloğunda aktarılan Sokrates, bilgeliğin başlangıcını bilmediğini bilmek ve sorgulanmamış kanıları sınamak olarak sunar.",
    passageText: "Platon'un aktarımına göre Sokrates, kendi bilgeliğini her şeyi bilmesinde değil, bilmediği şeyleri bildiğini sanmamasında görür; bu tutum bilgi iddialarını sürekli diyalektik sınamaya tabi tutmayı gerektirir.",
    historicalContext: "MÖ 399 Atina yargılaması; Platon'un edebi aktarımı"
  },
  {
    id: "soc_02", philosopherId: "socrates", sourceId: "src_plato_apology",
    chapter: "Savunma (38a)", section: "Sorgulanmış Yaşam", location: "Stephanus 38a",
    concepts: ["meaning", "virtue", "human_existence"],
    stanceAxis: "examined_life", stanceDirection: "pro",
    statement: "Platon'un aktarımında Sokrates, sorgulanmamış bir yaşamın insan için yaşanmaya değer olmadığını savunarak öz-sorgulamayı erdemli yaşamın merkezine koyar.",
    passageText: "Savunma diyaloğunda Sokrates, erdem ve ruhun iyiliği üzerine her gün akıl yürütüp kendini sınamayan bir yaşamın insan varoluşunun amacını ıskaladığını ileri sürer."
  },
  {
    id: "soc_03", philosopherId: "socrates", sourceId: "src_plato_apology",
    chapter: "Savunma (29a–29b)", section: "Ölüm ve Bilgisizlik", location: "Stephanus 29a–b",
    concepts: ["mortality", "skepticism", "virtue"],
    stanceAxis: "death_fear", stanceDirection: "contra",
    statement: "Platon'un Savunma'sında Sokrates, ölümün kötü bir şey olduğunu bilmeden ondan korkmanın bilmediğini bildiğini sanmak olduğunu savunur.",
    passageText: "Sokrates, ölümün doğası hakkında kesin bilgiye sahip olmadığımız hâlde onu en büyük kötülük saymanın temelsiz olduğunu, asıl kötülüğün adaletsizlik yapmak olduğunu ileri sürer."
  },
  {
    id: "soc_04", philosopherId: "socrates", sourceId: "src_plato_euthyphro",
    chapter: "Euthyphron (10a)", section: "Euthyphron İkilemi", location: "Stephanus 10a",
    concepts: ["moral_obligation", "virtue", "authority"],
    stanceAxis: "independent_moral_standard", stanceDirection: "pro",
    statement: "Euthyphron diyaloğunda Sokrates, bir eylemin yalnızca otorite emrettiği için mi iyi olduğunu yoksa iyi olduğu için mi emredildiğini sorgular.",
    passageText: "Euthyphron ikilemi, ahlaki doğruluğun salt ilahi veya siyasal iradeye mi indirgeneceğini yoksa bu iradeden bağımsız rasyonel ölçütlere mi dayandığını tartışmaya açar."
  },
  {
    id: "soc_05", philosopherId: "socrates", sourceId: "src_plato_euthyphro",
    chapter: "Euthyphron (6d–6e)", section: "Kavramsal Tanım Arayışı", location: "Stephanus 6d–e",
    concepts: ["knowledge", "justification", "virtue"],
    stanceAxis: "conceptual_definition", stanceDirection: "pro",
    statement: "Sokratik yöntem, tekil örnekler sıralamak yerine bir kavramı o kavram yapan ortak özsel ölçütü (tanımı) arar.",
    passageText: "Euthyphron'da Sokrates, yalnızca dindar veya adil eylem örnekleri vermenin yeterli olmadığını; tüm bu örnekleri belirleyen ortak ilkenin açıkça tanımlanması gerektiğini vurgular."
  },
  {
    id: "soc_06", philosopherId: "socrates", sourceId: "src_plato_apology",
    chapter: "Tarihsel Not", section: "Sokratik Sorun", location: "Bibliyografik Bağlam",
    concepts: ["knowledge", "truth"],
    claimType: "historical_fact", epistemicStatus: "supported_historical_fact",
    statement: "Tarihsel Sokrates yazılı eser bırakmamıştır; görüşleri Platon, Ksenofon ve sonraki antik kaynaklar üzerinden dolaylı biçimde bilinir.",
    passageText: "Tarihsel Sokrates'in kendi elinden çıkmış bir metin yoktur; bu nedenle 'Sokratik sorun' olarak anılan akademik tartışmada Platon'un diyaloglarındaki Sokrates ile tarihsel kişilik birbirinden ayırt edilir."
  },

  // ================= PLATO (6) =================
  {
    id: "pla_01", philosopherId: "plato", sourceId: "src_plato_republic",
    chapter: "Devlet Kitap V (476e–480a)", section: "Bilgi ve Sanı Ayrımı", location: "Stephanus 477a–478e",
    concepts: ["knowledge", "belief", "truth", "reality"],
    stanceAxis: "rational_epistemology", stanceDirection: "pro",
    statement: "Platon, Devlet'te değişmez gerçekliğe yönelen kesin bilgi (episteme) ile değişen görünüşlere dayanan sanıyı (doxa) keskin biçimde ayırır.",
    passageText: "Platon'un epistemolojisinde bilgi yanılmaz ve değişmez idealara (Formlara) yönelirken, duyusal dünyaya ilişkin sanılar değişken ve gerekçe bakımından eksiktir."
  },
  {
    id: "pla_02", philosopherId: "plato", sourceId: "src_plato_republic",
    chapter: "Devlet Kitap IV (433a–444e)", section: "Adalet ve Uyum", location: "Stephanus 433a–443e",
    concepts: ["justice", "virtue", "authority"],
    stanceAxis: "justice_as_harmony", stanceDirection: "pro",
    statement: "Platon adaleti hem ruhta hem devlette her parçanın kendi işlevini akıl rehberliğinde uyumlu biçimde yerine getirmesi olarak tanımlar.",
    passageText: "Devlet'te adalet, yalnızca dışsal bir sözleşme ya da güçlünün çıkarı değil; akıl, cesaret ve ölçülülüğün dengeli iş birliğiyle kurulan içsel ve toplumsal düzendir."
  },
  {
    id: "pla_03", philosopherId: "plato", sourceId: "src_plato_republic",
    chapter: "Devlet Kitap I (338c–354c)", section: "Thrasymakhos Eleştirisi", location: "Stephanus 338c–347e",
    concepts: ["justice", "authority", "moral_relativism"],
    stanceAxis: "justice_vs_power", stanceDirection: "pro",
    statement: "Platon, Thrasymakhos'un 'adalet güçlünün çıkarıdır' tezine karşı gerçek yönetimin yönetilenlerin iyiliğini gözetmesi gerektiğini savunur.",
    passageText: "Devlet'in birinci kitabında Sokrates aracılığıyla Platon, adaleti kaba güce indirgeyen görüşü eleştirir ve adil yönetimin ortak iyiyi hedeflemesi gerektiğini öne sürer."
  },
  {
    id: "pla_04", philosopherId: "plato", sourceId: "src_plato_republic",
    chapter: "Devlet Kitap VII (514a–520a)", section: "Mağara Alegorisi", location: "Stephanus 514a–518d",
    concepts: ["reality", "knowledge", "being", "truth"],
    stanceAxis: "appearance_vs_reality", stanceDirection: "pro",
    statement: "Platon'un Mağara Alegorisi, duyusal alışkanlıkların sunduğu gölgeler ile akılla kavranan gerçeklik arasındaki farkı ortaya koyar.",
    passageText: "Mağara Alegorisi'nde zincirli mahkûmlar duvar gölgelerini tüm gerçeklik sanır; felsefi eğitim ise zihni görünüşlerden akılla kavranan ilkelere döndürme sürecidir."
  },
  {
    id: "pla_05", philosopherId: "plato", sourceId: "src_plato_republic",
    chapter: "Devlet Kitap II (358e–362c)", section: "Gyges Yüzüğü ve İçsel Adalet", location: "Stephanus 359d–361d",
    concepts: ["justice", "honesty", "intention", "social_contract"],
    stanceAxis: "intrinsic_justice", stanceDirection: "pro",
    statement: "Platon, Gyges Yüzüğü düşünce deneyiyle adaletin yalnızca yakalanma korkusu nedeniyle mi yoksa kendi başına değerli olduğu için mi seçilmesi gerektiğini sorgular.",
    passageText: "Glaukon'un anlattığı görünmezlik yüzüğü örneği, dış yaptırım olmadığında bile adil kalmanın neden değerli olduğunu tartışmak için Platon tarafından kurgulanan bir sınamadır."
  },
  {
    id: "pla_06", philosopherId: "plato", sourceId: "src_plato_republic",
    chapter: "Devlet Kitap VI", section: "İyi İdeası ve Yorum Farklılıkları", location: "Stephanus 508e–509b",
    concepts: ["being", "truth", "knowledge"],
    claimType: "disputed_interpretation", epistemicStatus: "disputed_interpretation", interpretationStatus: "disputed",
    statement: "Platon'un İyi İdeası'nın 'varlığın ötesinde' oluşunun metafizik mi yoksa epistemolojik bir öncelik mi ifade ettiği felsefe tarihinde tartışmalıdır.",
    passageText: "Devlet'in altıncı kitabında İyi İdeası güneşe benzetilir; bunun aşkın bir ontolojik ilke mi yoksa anlaşılabilirliğin koşulu mu olduğu konusunda farklı akademik yorumlar mevcuttur."
  },

  // ================= ARISTOTLE (7) =================
  {
    id: "ari_01", philosopherId: "aristotle", sourceId: "src_aristotle_nicomachean",
    chapter: "Nikomakhos'a Etik Kitap I", section: "Eudaimonia", location: "Bekker 1097b–1098a",
    concepts: ["virtue", "meaning", "human_existence"],
    stanceAxis: "virtue_ethics", stanceDirection: "pro",
    statement: "Aristoteles, insan yaşamının nihai amacını geçici hazlarda değil, erdeme uygun etkin bir yaşam olan eudaimonia'da (insani yetkinlik ve esenlik) görür.",
    passageText: "Nikomakhos'a Etik'in ilk kitabında Aristoteles, iyi yaşamın pasif bir duygu durumu değil, akla uygun erdemli etkinliklerin bütünü olduğunu savunur."
  },
  {
    id: "ari_02", philosopherId: "aristotle", sourceId: "src_aristotle_nicomachean",
    chapter: "Nikomakhos'a Etik Kitap II", section: "Altın Orta (Mesotes)", location: "Bekker 1106b–1107a",
    concepts: ["virtue", "choice"],
    stanceAxis: "virtue_ethics", stanceDirection: "pro",
    statement: "Aristoteles karakter erdemini aşırılık ile eksiklik arasındaki, akıl ve bağlamla belirlenen ölçülü orta (altın orta) olarak tanımlar.",
    passageText: "Aristoteles'e göre cesaret korkaklık ile pervasızlık arasındaki dengedir; bu orta aritmetik bir ortalama değil, somut durumun gerektirdiği ölçülü tepkidir."
  },
  {
    id: "ari_03", philosopherId: "aristotle", sourceId: "src_aristotle_nicomachean",
    chapter: "Nikomakhos'a Etik Kitap VI", section: "Pratik Bilgelik (Phronesis)", location: "Bekker 1140a–1140b",
    concepts: ["virtue", "knowledge", "choice", "responsibility"],
    stanceAxis: "practical_wisdom", stanceDirection: "pro",
    statement: "Aristoteles, ahlaki kararların salt soyut kurallarla değil, tikel koşulları doğru değerlendiren pratik bilgelik (phronesis) ile verilebileceğini savunur.",
    passageText: "Phronesis, değişmez teorik bilgiden farklı olarak insan eylemleri alanında neyin iyi ve uygun olduğunu somut bağlam içinde ayırt etme yetisidir."
  },
  {
    id: "ari_04", philosopherId: "aristotle", sourceId: "src_aristotle_nicomachean",
    chapter: "Nikomakhos'a Etik Kitap III", section: "İstemli Eylem ve Sorumluluk", location: "Bekker 1109b–1113b",
    concepts: ["responsibility", "choice", "intention"],
    stanceAxis: "moral_responsibility", stanceDirection: "pro",
    statement: "Aristoteles ahlaki sorumluluğu, dış zorlama veya makul bilgisizlik olmaksızın failin kendi bilinçli tercihiyle (prohairesis) yaptığı istemli eylemlere bağlar.",
    passageText: "Nikomakhos'a Etik'in üçüncü kitabında yalnızca istemli eylemlerin övgü ve kınamaya konu olduğu, dış zorlama altında gerçekleşen davranışlarda sorumluluğun değiştiği belirtilir."
  },
  {
    id: "ari_05", philosopherId: "aristotle", sourceId: "src_aristotle_nicomachean",
    chapter: "Nikomakhos'a Etik Kitap V", section: "Dağıtıcı ve Düzeltici Adalet", location: "Bekker 1130b–1132b",
    concepts: ["justice", "equality"],
    stanceAxis: "proportional_justice", stanceDirection: "pro",
    statement: "Aristoteles adaleti dağıtıcı (orantılı pay) ve düzeltici (zararın telafisi) olarak ayırır; eşitlere eşit, eşit olmayanlara orantılı davranmayı savunur.",
    passageText: "Beşinci kitapta adalet, hem yasalara uygunluk hem de toplumsal payların hakkaniyetli ve orantılı bölüşümü olarak çözümlenir."
  },
  {
    id: "ari_06", philosopherId: "aristotle", sourceId: "src_aristotle_politics",
    chapter: "Politika Kitap I", section: "Zoon Politikon ve Polis", location: "Bekker 1252b–1253a",
    concepts: ["public_sphere", "human_existence", "justice"],
    stanceAxis: "communitarian_polis", stanceDirection: "pro",
    statement: "Aristoteles insanı doğası gereği siyasal bir canlı (zoon politikon) olarak niteler; iyi yaşamın kamusal topluluk içinde gerçekleşebileceğini savunur.",
    passageText: "Politika'nın girişinde Aristoteles, insanın dil ve adalet duygusu sayesinde ortak bir siyasal yaşam kurduğunu ve erdemin topluluk içinde olgunlaştığını öne sürer."
  },
  {
    id: "ari_07", philosopherId: "aristotle", sourceId: "src_aristotle_nicomachean",
    chapter: "Nikomakhos'a Etik Kitap IV", section: "Doğru Sözlülük Erdemi", location: "Bekker 1127a–1127b",
    concepts: ["honesty", "virtue", "truth"],
    stanceAxis: "virtue_honesty", stanceDirection: "pro",
    statement: "Aristoteles doğru sözlülüğü böbürlenme ile aşırı kendini küçümseme arasında yer alan, karakter bütünlüğünü yansıtan bir erdem olarak değerlendirir.",
    passageText: "Dördüncü kitapta dürüst kişi, herhangi bir çıkar söz konusu olmasa bile gerçeği olduğu gibi ifade etmeyi karakter özelliği haline getirmiş kişi olarak betimlenir."
  },

  // ================= EPICURUS (5) =================
  {
    id: "epi_01", philosopherId: "epicurus", sourceId: "src_epicurus_menoeceus",
    chapter: "Menoikeus'a Mektup (124–125)", section: "Ölüm ve Duyumun Yokluğu", location: "DL X.124–125",
    concepts: ["mortality", "harm", "meaning"],
    stanceAxis: "death_fear", stanceDirection: "contra",
    statement: "Epikuros, tüm iyilik ve kötülüğün duyumda bulunduğunu, ölümün ise duyumun yokluğu olduğunu savunarak ölüm korkusunun akla aykırı olduğunu ileri sürer.",
    passageText: "Menoikeus'a Mektup'ta Epikuros, biz varken ölümün olmadığını, ölüm geldiğinde ise artık bizim olmadığımızı belirterek ölümlülüğün kaygı kaynağı yapılmaması gerektiğini savunur."
  },
  {
    id: "epi_02", philosopherId: "epicurus", sourceId: "src_epicurus_menoeceus",
    chapter: "Menoikeus'a Mektup (128–132)", section: "Ölçülü Haz ve Ataraksia", location: "DL X.128–132",
    concepts: ["meaning", "virtue", "consequences"],
    stanceAxis: "moderate_hedonism", stanceDirection: "pro",
    statement: "Epikuros hazzı aşırı tüketimle değil, bedende acı yokluğu (aponia) ve ruhta dinginlik (ataraksia) ile tanımlar; uzun vadede acı doğuran hazlardan kaçınılmasını önerir.",
    passageText: "Epikuros'un etik yaklaşımı kaba hazcılıktan farklı olarak ölçülülüğü, dostluğu ve bilgece muhakemeyi dingin bir yaşamın zorunlu koşulu sayar."
  },
  {
    id: "epi_03", philosopherId: "epicurus", sourceId: "src_epicurus_menoeceus",
    chapter: "Menoikeus'a Mektup (132)", section: "Pratik Akıl ve Erdem", location: "DL X.132",
    concepts: ["virtue", "choice", "meaning"],
    stanceAxis: "virtue_prudence", stanceDirection: "pro",
    statement: "Epikuros, bilgece, onurlu ve adil yaşamadan hoş bir yaşam sürmenin mümkün olmadığını savunarak erdemleri dingin yaşamla birbirine bağlar.",
    passageText: "Mektubun sonunda Epikuros, pratik aklın (phronesis) felsefeden bile daha temel bir rehber olduğunu, hangi arzuların seçilip hangilerinden vazgeçileceğini bunun belirlediğini vurgular."
  },
  {
    id: "epi_04", philosopherId: "epicurus", sourceId: "src_epicurus_menoeceus",
    chapter: "Menoikeus'a Mektup (127)", section: "Arzuların Sınıflandırılması", location: "DL X.127",
    concepts: ["choice", "autonomy", "meaning"],
    stanceAxis: "desire_moderation", stanceDirection: "pro",
    statement: "Epikuros arzuları doğal ve zorunlu, doğal ama zorunsuz, ve boş (temelsiz) arzular diye ayırarak özgürlüğün gereksiz bağımlılıklardan kurtulmakla geliştiğini savunur.",
    passageText: "Doğal ve zorunlu ihtiyaçların kolayca karşılanabildiğini vurgulayan Epikuros, sınırsız statü ve zenginlik tutkusunun ruhsal dinginliği bozduğunu ileri sürer."
  },
  {
    id: "epi_05", philosopherId: "epicurus", sourceId: "src_epicurus_menoeceus",
    chapter: "Menoikeus'a Mektup (133–134)", section: "Kader ve Sorumluluk", location: "DL X.133–134",
    concepts: ["determinism", "free_will", "responsibility"],
    stanceAxis: "libertarian_freedom", stanceDirection: "pro",
    statement: "Epikuros katı kaderciliği reddeder; bazı olayların zorunluluktan, bazılarının rastlantıdan, bazılarının ise doğrudan kendi elimizdeki seçimlerden doğduğunu savunur.",
    passageText: "Epikuros, her şeyi mutlak fiziksel zorunluluğa bağlayan anlayışın övgü ve kınamayı anlamsızlaştıracağını belirterek failin seçim alanını korur."
  },

  // ================= EPICTETUS (5) =================
  {
    id: "epc_01", philosopherId: "epictetus", sourceId: "src_epictetus_enchiridion",
    chapter: "Enkheiridion §1", section: "Kontrol Alanı Ayrımı", location: "Enchiridion 1",
    concepts: ["autonomy", "responsibility", "choice"],
    stanceAxis: "stoic_control", stanceDirection: "pro",
    statement: "Epiktetos şeyleri bizim elimizde olanlar (yargılarımız, yönelimlerimiz, tepkilerimiz) ve elimizde olmayanlar (dış olaylar, şöhret, beden) diye ikiye ayırır.",
    passageText: "El Kitabı'nın ilk maddesinde Epiktetos, içsel özgürlüğün dış olayları kontrol etmeye çalışmakla değil, kendi yargı ve tercih alanına odaklanmakla kazanıldığını savunur."
  },
  {
    id: "epc_02", philosopherId: "epictetus", sourceId: "src_epictetus_enchiridion",
    chapter: "Enkheiridion §5", section: "Olaylar ve Yargılar", location: "Enchiridion 5",
    concepts: ["belief", "responsibility", "autonomy"],
    stanceAxis: "cognitive_judgment", stanceDirection: "pro",
    statement: "Epiktetos, insanları sarsan şeyin olayların kendisi değil, o olaylar hakkında benimsedikleri yargılar olduğunu savunur.",
    passageText: "Beşinci bölümde Epiktetos, öfke veya kaygı duyduğumuzda dış koşulları suçlamak yerine kendi değerlendirme alışkanlıklarımızı sorgulamamız gerektiğini belirtir."
  },
  {
    id: "epc_03", philosopherId: "epictetus", sourceId: "src_epictetus_enchiridion",
    chapter: "Enkheiridion §17, §30", section: "Rol ve Ahlaki Ödev", location: "Enchiridion 30",
    concepts: ["duty", "virtue", "responsibility"],
    stanceAxis: "stoic_duty", stanceDirection: "pro",
    statement: "Epiktetos, toplumsal ilişkilerimizin doğurduğu ahlaki ödevlerin başkalarının nasıl davrandığından bağımsız olarak kendi karakter bütünlüğümüzce belirlendiğini savunur.",
    passageText: "Otuzuncu bölümde Epiktetos, başkasının haksızlık yapmasının bizim adil ve ölçülü davranma ödevimizi ortadan kaldırmadığını vurgular."
  },
  {
    id: "epc_04", philosopherId: "epictetus", sourceId: "src_epictetus_enchiridion",
    chapter: "Enkheiridion §19", section: "İçsel Özgürlük", location: "Enchiridion 19",
    concepts: ["autonomy", "free_will", "liberty"],
    stanceAxis: "inner_freedom", stanceDirection: "pro",
    statement: "Epiktetos için gerçek özgürlük, dışsal statüden ziyade kendi ahlaki tercih yetisini (prohairesis) dış baskılara teslim etmemektir.",
    passageText: "Stoacı çerçevede dış koşullar kısıtlı olsa bile insanın kendi onay ve yargı kapasitesi üzerindeki egemenliği ahlaki özerkliğin temelidir."
  },
  {
    id: "epc_05", philosopherId: "epictetus", sourceId: "src_epictetus_enchiridion",
    chapter: "Enkheiridion §46", section: "Sözden Çok Eylem", location: "Enchiridion 46",
    concepts: ["virtue", "authenticity", "honesty"],
    stanceAxis: "practice_over_theory", stanceDirection: "pro",
    statement: "Epiktetos, felsefi ilkeleri yalnızca sözle anlatmak yerine gündelik eylemlerde somutlaştırarak yaşamayı savunur.",
    passageText: "Kırk altıncı bölümde Epiktetos, felsefenin soyut bir gösteriş alanı değil, karakteri dönüştüren tutarlı bir pratik yaşam disiplini olduğunu belirtir."
  },

  // ================= MARCUS AURELIUS (5) =================
  {
    id: "mar_01", philosopherId: "marcus_aurelius", sourceId: "src_marcus_meditations",
    chapter: "Kendime Düşünceler Kitap II", section: "Ortak Akıl ve İş Birliği", location: "Meditations II.1",
    concepts: ["duty", "collective_responsibility", "virtue"],
    stanceAxis: "cosmopolitan_duty", stanceDirection: "pro",
    statement: "Marcus Aurelius, insanların çatışmak için değil ortak akıl paydasında iş birliği yapmak için var olduğunu ve toplumsal ödevin bundan doğduğunu savunur.",
    passageText: "İkinci kitabın başında Marcus Aurelius, başkalarının yanlışlarının bizi adalet ve öz-denetimden uzaklaştırmaması gerektiğini, insanlığın ortak bir bütün olduğunu vurgular."
  },
  {
    id: "mar_02", philosopherId: "marcus_aurelius", sourceId: "src_marcus_meditations",
    chapter: "Kendime Düşünceler Kitap IV", section: "İçsel Kale ve Yargı", location: "Meditations IV.3",
    concepts: ["autonomy", "belief", "meaning"],
    stanceAxis: "stoic_control", stanceDirection: "pro",
    statement: "Marcus Aurelius, dinginliğin dış dünyadan kaçmakta değil, zihnin kendi yargılarını berraklaştırıp öz-denetim kurmasında bulunduğunu savunur.",
    passageText: "Dördüncü kitapta Marcus Aurelius, zihinsel sükûnetin her an erişilebilir bir içsel tutum olduğunu ve yanlış sanıların ayıklanmasıyla kurulduğunu belirtir."
  },
  {
    id: "mar_03", philosopherId: "marcus_aurelius", sourceId: "src_marcus_meditations",
    chapter: "Kendime Düşünceler Kitap IV & XII", section: "Geçicilik ve Ölümlülük", location: "Meditations IV.48",
    concepts: ["mortality", "meaning", "virtue"],
    stanceAxis: "mortality_clarity", stanceDirection: "pro",
    statement: "Marcus Aurelius, yaşamın kısalığını ve ölümlülüğü umutsuzluk nedeni değil, şimdiki anda adil ve dürüst davranma çağrısı olarak yorumlar.",
    passageText: "Kendime Düşünceler boyunca sonluluk bilinci, boş şöhret tutkusundan sıyrılıp ahlaki sorumluluğa odaklanmanın aracı olarak ele alınır."
  },
  {
    id: "mar_04", philosopherId: "marcus_aurelius", sourceId: "src_marcus_meditations",
    chapter: "Kendime Düşünceler Kitap VI", section: "Hakikat ve Yanılmaya Açıklık", location: "Meditations VI.21",
    concepts: ["truth", "honesty", "skepticism"],
    stanceAxis: "epistemic_humility", stanceDirection: "pro",
    statement: "Marcus Aurelius, bir görüşünün hatalı olduğu kanıtlandığında bunu memnuniyetle düzeltmeyi hakikate sadakatin gereği sayar.",
    passageText: "Altıncı kitapta Marcus Aurelius, hakikatin kimseye zarar vermediğini, asıl zararın kendi yanılgısı ve bilgisizliğinde ısrar etmek olduğunu vurgular."
  },
  {
    id: "mar_05", philosopherId: "marcus_aurelius", sourceId: "src_marcus_meditations",
    chapter: "Kendime Düşünceler Kitap IX", section: "Adaletsizlik ve Eylemsizlik", location: "Meditations IX.5",
    concepts: ["justice", "responsibility", "duty"],
    stanceAxis: "active_justice", stanceDirection: "pro",
    statement: "Marcus Aurelius, yalnızca yanlış bir eylem yapmakla değil, yapılması gereken adil bir eylemi yapmaktan kaçınmakla da adaletsizlik işlenebileceğini savunur.",
    passageText: "Dokuzuncu kitapta pasif seyirci kalmanın da ahlaki sorumluluk doğurabileceği açıkça vurgulanır."
  },

  // ================= FARABI (5) =================
  {
    id: "far_01", philosopherId: "farabi", sourceId: "src_farabi_virtuous_city",
    chapter: "El-Medinetü'l-Fâzıla", section: "Erdemli Toplum ve İş Birliği", location: "Bölüm 15 (Özet)",
    concepts: ["justice", "public_sphere", "social_contract", "equality"],
    stanceAxis: "virtuous_community", stanceDirection: "pro",
    statement: "Farabi, insanın tek başına yetkinliğe ulaşamayacağını; gerçek mutluluğun bilgi, adalet ve karşılıklı yardımlaşmaya dayanan erdemli toplumda gelişeceğini savunur.",
    passageText: "Farabi'nin siyaset felsefesinde toplumsal düzen yalnızca hayatta kalma aracı değil, yurttaşların akli ve ahlaki olgunluğa birlikte eriştiği ortak iyilik zeminidir."
  },
  {
    id: "far_02", philosopherId: "farabi", sourceId: "src_farabi_virtuous_city",
    chapter: "El-Medinetü'l-Fâzıla", section: "Bilgi ve Meşru Yönetim", location: "Bölüm 15–16 (Özet)",
    concepts: ["authority", "knowledge", "virtue"],
    stanceAxis: "epistemic_authority", stanceDirection: "pro",
    statement: "Farabi, meşru siyasal liderliğin kaba güce değil, bilgelik, adalet ve ortak iyiyi gözetme yetkinliğine dayanması gerektiğini öne sürer.",
    passageText: "Erdemli Şehir'de yönetimin amacı yalnızca güç veya servet biriktirmek değil, toplumun bilgi ve erdem temelinde adil düzenini korumaktır."
  },
  {
    id: "far_03", philosopherId: "farabi", sourceId: "src_farabi_virtuous_city",
    chapter: "El-Medinetü'l-Fâzıla", section: "Erdemsiz Toplumların Eleştirisi", location: "Bölüm 15 (Özet)",
    concepts: ["justice", "authority", "harm"],
    stanceAxis: "anti_tyranny", stanceDirection: "pro",
    statement: "Farabi, yalnızca zorbalık, sınırsız servet veya kör şöhret peşinde koşan toplumları 'cahil şehirler' olarak eleştirir.",
    passageText: "Farabi'ye göre temel değerleri yalnızca maddi çıkar veya tahakküm olan toplumsal düzenler gerçek insani yetkinliği gerçekleştiremez."
  },
  {
    id: "far_04", philosopherId: "farabi", sourceId: "src_farabi_virtuous_city",
    chapter: "El-Medinetü'l-Fâzıla", section: "Akıl ve Mutluluk", location: "Bölüm 13 (Özet)",
    concepts: ["knowledge", "meaning", "rationalism"],
    stanceAxis: "rational_epistemology", stanceDirection: "pro",
    statement: "Farabi, insan aklının teorik ve pratik kavrayışla gelişmesini nihai mutluluğun (saadet) merkezine yerleştirir.",
    passageText: "Platon ve Aristoteles geleneklerini özgün biçimde sentezleyen Farabi, akli kavrayış ile ahlaki erdemi birbirinden ayrılmaz görür."
  },
  {
    id: "far_05", philosopherId: "farabi", sourceId: "src_farabi_virtuous_city",
    chapter: "El-Medinetü'l-Fâzıla", section: "Özgür İrade ve Seçim", location: "Bölüm 13 (Özet)",
    concepts: ["choice", "responsibility", "virtue"],
    stanceAxis: "moral_responsibility", stanceDirection: "pro",
    statement: "Farabi, erdemli eylemin dış zorlamayla değil, bilinçli irade ve akli seçimle (ihtiyar) gerçekleştiğini savunur.",
    passageText: "Farabi'ye göre gerçek mutluluğa götüren eylemlerin bilinçli olarak seçilmesi ve alışkanlığa dönüşmesi gerekir."
  },

  // ================= DESCARTES (6) =================
  {
    id: "des_01", philosopherId: "descartes", sourceId: "src_descartes_meditations",
    chapter: "1. Meditasyon", section: "Yöntemsel Kuşku", location: "AT VII 17–23",
    concepts: ["skepticism", "certainty", "knowledge", "reality"],
    stanceAxis: "methodic_doubt", stanceDirection: "pro",
    statement: "Descartes, kesin ve sarsılmaz bilgi temeli bulmak amacıyla duyuların ve yerleşik kanıların tümünü geçici olarak yöntemli kuşkuya tabi tutar.",
    passageText: "Birinci Meditasyon'da Descartes, duyuların bizi bazen yanılttığını hatırlatarak en küçük kuşku payı taşıyan tüm inançları geçici olarak askıya alma yöntemini uygular."
  },
  {
    id: "des_02", philosopherId: "descartes", sourceId: "src_descartes_meditations",
    chapter: "2. Meditasyon", section: "Cogito ve Bilinç Kesinliği", location: "AT VII 24–29",
    concepts: ["consciousness", "certainty", "being", "identity"],
    stanceAxis: "rational_epistemology", stanceDirection: "pro",
    statement: "Descartes, her şeyden kuşku duyarken bile kuşku duyan ve düşünen bir özne olarak kendi varlığından kuşku duyulamayacağını savunur.",
    passageText: "İkinci Meditasyon'da 'varım, mevcutum' yargısının, onu zihinde düşündüğüm sürece zorunlu olarak doğru olduğu ve düşünen bir şey (res cogitans) olduğum sonucuna ulaşılır."
  },
  {
    id: "des_03", philosopherId: "descartes", sourceId: "src_descartes_meditations",
    chapter: "3. Meditasyon", section: "Açık ve Seçik Kavrayış", location: "AT VII 35",
    concepts: ["rationalism", "truth", "justification", "certainty"],
    stanceAxis: "rational_epistemology", stanceDirection: "pro",
    statement: "Descartes, aklın açık ve seçik biçimde kavradığı ilkelerin doğruluk için temel epistemik ölçüt olduğunu ileri sürer.",
    passageText: "Üçüncü Meditasyon'da akılcı epistemolojinin genel kuralı olarak açık ve seçik algının doğruluğu formüle edilir."
  },
  {
    id: "des_04", philosopherId: "descartes", sourceId: "src_descartes_meditations",
    chapter: "6. Meditasyon", section: "Zihin-Beden İkiciliği", location: "AT VII 78",
    concepts: ["substance", "consciousness", "being"],
    stanceAxis: "mind_body_dualism", stanceDirection: "pro",
    statement: "Descartes, düşünen töz (zihin) ile yer kaplayan tözün (beden) birbirinden gerçek anlamda ayrı iki töz olduğunu savunur.",
    passageText: "Altıncı Meditasyon'da zihnin bölünmez ve düşünen doğası ile bedenin bölünebilir ve yer kaplayan doğası arasında tözsel ikicilik (düalizm) kurulur."
  },
  {
    id: "des_05", philosopherId: "descartes", sourceId: "src_descartes_meditations",
    chapter: "4. Meditasyon", section: "Hata ve İrade Kapsamı", location: "AT VII 56–60",
    concepts: ["free_will", "belief", "truth", "responsibility"],
    stanceAxis: "libertarian_freedom", stanceDirection: "pro",
    statement: "Descartes, epistemik hatanın kaynağını iradenin, anlığın açıkça kavradığı sınırların ötesinde aceleci onay vermesinde görür.",
    passageText: "Dördüncü Meditasyon'da Descartes, anlığımızın sınırlı ama irademizin geniş olduğunu; yeterli açıklık yokken yargıyı askıya almanın hatayı önleyeceğini savunur."
  },
  {
    id: "des_06", philosopherId: "descartes", sourceId: "src_descartes_meditations",
    chapter: "2. Meditasyon", section: "Balmumu Argümanı", location: "AT VII 30–32",
    concepts: ["rationalism", "empiricism", "reality", "identity"],
    stanceAxis: "rational_epistemology", stanceDirection: "pro",
    statement: "Descartes'ın balmumu örneği, nesnelerin özdeşliğinin yalnızca değişen duyusal niteliklerle değil, zihnin akli incelemesiyle kavrandığını savunur.",
    passageText: "Eriyen balmumunun koku, renk ve şekli değiştiği hâlde aynı balmumu olarak tanınması, Descartes'a göre duyudan çok anlığın kavrayışına işaret eder."
  },

  // ================= SPINOZA (7) =================
  {
    id: "spi_01", philosopherId: "spinoza", sourceId: "src_spinoza_ethics",
    chapter: "Etika Bölüm I", section: "Töz Monizmi", location: "Ethica I, Prop. 14–15",
    concepts: ["substance", "being", "reality", "rationalism"],
    stanceAxis: "substance_monism", stanceDirection: "pro",
    statement: "Spinoza, birbirinden ayrı tözler yerine tek ve sonsuz bir tözün (Tanrı ya da Doğa — Deus sive Natura) var olduğunu savunur.",
    passageText: "Etika'nın birinci bölümünde Spinoza, Descartes'ın zihin-beden ikiciliğini reddederek var olan her şeyin tek sonsuz tözün kipleri olduğunu geometrik yöntemle temellendirir."
  },
  {
    id: "spi_02", philosopherId: "spinoza", sourceId: "src_spinoza_ethics",
    chapter: "Etika Bölüm I & II", section: "Nedensel Belirlenimcilik", location: "Ethica I, Prop. 29; II, Prop. 48",
    concepts: ["determinism", "causality", "free_will"],
    stanceAxis: "free_will_vs_determinism", stanceDirection: "determinist",
    statement: "Spinoza, doğada hiçbir şeyin rastlantısal olmadığını ve zihinde mutlak ya da nedensiz bir özgür irade bulunmadığını savunur.",
    passageText: "Spinoza'ya göre insanlar kendi arzularının farkında olup bu arzuları belirleyen nedenleri bilmedikleri için kendilerini nedensiz biçimde özgür sanırlar."
  },
  {
    id: "spi_03", philosopherId: "spinoza", sourceId: "src_spinoza_ethics",
    chapter: "Etika Bölüm IV & V", section: "Akılla Kavranan Özgürlük", location: "Ethica IV, Prop. 66–73; V",
    concepts: ["autonomy", "free_will", "knowledge", "rationalism"],
    stanceAxis: "rational_autonomy", stanceDirection: "pro",
    statement: "Spinoza özgürlüğü nedenselliği kırmakta değil, edilgin tutkuların nedenlerini akılla kavrayıp etkin öz-belirlenime geçmekte görür.",
    passageText: "Etika'nın son bölümlerinde özgür insan, rastgele karar veren değil, yeterli fikirlere dayanarak aklın rehberliğinde eyleyen kişidir."
  },
  {
    id: "spi_04", philosopherId: "spinoza", sourceId: "src_spinoza_ethics",
    chapter: "Etika Bölüm II", section: "Zihin ve Beden Paralelliği", location: "Ethica II, Prop. 7",
    concepts: ["consciousness", "substance", "causality"],
    stanceAxis: "mind_body_dualism", stanceDirection: "contra",
    statement: "Spinoza, zihin ve bedeni birbirini dışarıdan iten iki ayrı töz değil, aynı gerçekliğin iki farklı niteliği (düşünce ve yer kaplama) olarak açıklar.",
    passageText: "İkinci bölümde fikirlerin düzen ve bağlantısının şeylerin düzen ve bağlantısıyla aynı olduğu teziyle zihin-beden etkileşimi sorununa monist bir çözüm önerilir."
  },
  {
    id: "spi_05", philosopherId: "spinoza", sourceId: "src_spinoza_ethics",
    chapter: "Etika Bölüm III", section: "Conatus (Varlığını Sürdürme Çabası)", location: "Ethica III, Prop. 6–7",
    concepts: ["being", "human_existence", "meaning"],
    stanceAxis: "conatus", stanceDirection: "pro",
    statement: "Spinoza her varlığın kendi varlığını sürdürme çabasını (conatus) onun temel özü olarak tanımlar.",
    passageText: "Üçüncü bölümde duygulanımların ve arzuların temeli, her bireyin kendi var olma gücünü koruma ve artırma eğilimine bağlanır."
  },
  {
    id: "spi_06", philosopherId: "spinoza", sourceId: "src_spinoza_ethics",
    chapter: "Etika Bölüm IV", section: "Akıl ve Ortak İyi", location: "Ethica IV, Prop. 35–37",
    concepts: ["justice", "public_sphere", "virtue"],
    stanceAxis: "rational_cooperation", stanceDirection: "pro",
    statement: "Spinoza, aklın rehberliğinde yaşayan insanlar için en yararlı şeyin yine başka bir insan olduğunu ve özgür yurttaşların ortak yasada buluştuğunu savunur.",
    passageText: "Dördüncü bölümde bireysel akıl ile toplumsal uyum arasında çatışma değil, ortak iyide birleşen bir destek ilişkisi kurulur."
  },
  {
    id: "spi_07", philosopherId: "spinoza", sourceId: "src_spinoza_ethics",
    chapter: "Etika Bölüm I Ek", section: "Ereksellik Eleştirisi", location: "Ethica I, Appendix",
    concepts: ["causality", "reality", "meaning"],
    stanceAxis: "anti_teleology", stanceDirection: "pro",
    statement: "Spinoza, doğanın insanlar için önceden tasarlanmış amaçlara göre işlediği düşüncesini insan-merkezli bir önyargı olarak eleştirir.",
    passageText: "Birinci bölümün ekinde doğanın önceden belirlenmiş ereklere değil, içkin nedensel yasalara göre işlediği savunulur."
  },

  // ================= HUME (7) =================
  {
    id: "hum_01", philosopherId: "hume", sourceId: "src_hume_enquiry",
    chapter: "Soruşturma Bölüm II & IV", section: "Ampirizm ve İzlenimler", location: "EHU 2 & 4",
    concepts: ["empiricism", "knowledge", "justification"],
    stanceAxis: "rational_epistemology", stanceDirection: "contra",
    statement: "Hume, tüm fikirlerimizin nihai olarak duyusal veya içsel izlenimlerden türediğini ve olgu sorunlarının yalnızca deneyimle bilinebileceğini savunur.",
    passageText: "İnsan Anlığı Üzerine Bir Soruşturma'da Hume, fikir ilişkileri (matematik/mantık) ile olgu sorunları arasında ayrım yapar; dünya hakkındaki bilgilerin salt a priori akılla kanıtlanamayacağını belirtir."
  },
  {
    id: "hum_02", philosopherId: "hume", sourceId: "src_hume_enquiry",
    chapter: "Soruşturma Bölüm IV–V", section: "Tümevarım Sorunu", location: "EHU 4–5",
    concepts: ["empiricism", "skepticism", "justification", "certainty"],
    stanceAxis: "induction_skepticism", stanceDirection: "pro",
    statement: "Hume, geleceğin geçmişe benzeyeceğinin ne salt mantıkla ne de döngüselliğe düşmeden deneyimle kanıtlanabileceğini göstererek tümevarım sorununu ortaya koyar.",
    passageText: "Dördüncü ve beşinci bölümlerde Hume, geçmiş gözlemlerden geleceğe yaptığımız çıkarımların zorunlu akıl kanıtına değil, zihinsel alışkanlığa (custom) dayandığını ileri sürer."
  },
  {
    id: "hum_03", philosopherId: "hume", sourceId: "src_hume_enquiry",
    chapter: "Soruşturma Bölüm VII", section: "Nedensellik ve Sürekli Ardışıklık", location: "EHU 7",
    concepts: ["causality", "empiricism", "skepticism"],
    stanceAxis: "humean_causality", stanceDirection: "pro",
    statement: "Hume, deneyimde olaylar arasında zorunlu bir içsel bağ değil, yalnızca düzenli ardışıklık (constant conjunction) gözlemlediğimizi savunur.",
    passageText: "Yedinci bölümde nedensel zorunluluk fikrinin dış nesnelerde algılanan gizli bir güçten değil, zihnin tekrarlanan gözlemlerle kurduğu beklenti geçişinden doğduğu belirtilir."
  },
  {
    id: "hum_04", philosopherId: "hume", sourceId: "src_hume_enquiry",
    chapter: "Soruşturma Bölüm VIII", section: "Bağdaşırcılık (Özgürlük ve Zorunluluk)", location: "EHU 8",
    concepts: ["compatibilism", "free_will", "determinism", "responsibility"],
    stanceAxis: "compatibilism", stanceDirection: "pro",
    statement: "Hume, özgürlüğü nedensizlik olarak değil, dış zorlama olmaksızın kendi iradesine göre eyleyebilme gücü olarak tanımlayarak belirlenimcilik ile ahlaki sorumluluğu bağdaştırır.",
    passageText: "Sekizinci bölümde Hume, eylemlerin karakter ve güdülerle düzenli bağlantısı olmasa ahlaki sorumluluk ve övgü/kınamanın da mümkün olamayacağını savunur."
  },
  {
    id: "hum_05", philosopherId: "hume", sourceId: "src_hume_treatise",
    chapter: "İnceleme Kitap III, Bölüm I", section: "Olan–Olması Gereken (Is–Ought) Ayrımı", location: "THN 3.1.1.27",
    concepts: ["moral_obligation", "justification", "truth"],
    stanceAxis: "is_ought_gap", stanceDirection: "pro",
    statement: "Hume, yalnızca olgusal betimlemelerden ('olan') ek bir normatif köprü olmadan ahlaki yükümlülük ('olması gereken') türetilemeyeceğine dikkat çeker.",
    passageText: "Hume'un yasası olarak anılan bu pasajda, betimleyici öncüllerden normatif sonuçlara sessizce geçmenin mantıksal olarak gerekçelendirilmesi gerektiği vurgulanır."
  },
  {
    id: "hum_06", philosopherId: "hume", sourceId: "src_hume_treatise",
    chapter: "İnceleme Kitap I, Bölüm IV", section: "Algılar Demeti Olarak Benlik", location: "THN 1.4.6",
    concepts: ["identity", "consciousness", "empiricism"],
    stanceAxis: "bundle_self", stanceDirection: "pro",
    statement: "Hume, içebakışta değişmez ve yalın bir 'ben' tözüne rastlamadığımızı, benliğin sürekli değişen algılar demeti olarak deneyimlendiğini savunur.",
    passageText: "Kişisel kimlik bölümünde Hume, kalıcı bir ruh tözü yerine hafıza ve nedensel süreklilikle birbirine bağlanan algıların kimlik duygusu ürettiğini ileri sürer."
  },
  {
    id: "hum_07", philosopherId: "hume", sourceId: "src_hume_treatise",
    chapter: "İnceleme Kitap II & III", section: "Ahlaki Duygu ve Sempati", location: "THN 2.3.3; 3.1.2",
    concepts: ["intention", "harm", "moral_obligation"],
    stanceAxis: "moral_sentimentalism", stanceDirection: "pro",
    statement: "Hume, salt soyut aklın tek başına eylemi harekete geçirmediğini; ahlaki değerlendirmede insani duygudaşlık (sempati) ve ahlaki duyguların temel rol oynadığını savunur.",
    passageText: "Hume'un ahlak psikolojisinde akıl olguları ve araç-amaç ilişkilerini aydınlatır, ancak başkalarının acı ve sevincine duyulan sempati ahlaki onayın temel kaynağıdır."
  },

  // ================= KANT (8) =================
  {
    id: "kan_01", philosopherId: "kant", sourceId: "src_kant_groundwork",
    chapter: "Temellendirme Bölüm I", section: "İyi İstenç ve Ödev", location: "Ak. 4:393–399",
    concepts: ["duty", "intention", "moral_obligation"],
    stanceAxis: "deontology_vs_consequentialism", stanceDirection: "deontology",
    statement: "Kant, dünyada koşulsuz olarak iyi sayılabilecek tek şeyin iyi istenç olduğunu ve bir eylemin ahlaki değerinin sonuçlarından değil ödevden kaynaklanan niyetten doğduğunu savunur.",
    passageText: "Ahlak Metafiziğinin Temellendirilmesi'nin ilk bölümünde Kant, yalnızca dıştan kurala uymakla değil, ahlak yasasına saygı gereği ödevden dolayı eylemekle gerçek ahlaki değerin ortaya çıktığını ileri sürer."
  },
  {
    id: "kan_02", philosopherId: "kant", sourceId: "src_kant_groundwork",
    chapter: "Temellendirme Bölüm II", section: "Evrenselleştirilebilirlik Formülü", location: "Ak. 4:421",
    concepts: ["duty", "moral_obligation", "justice"],
    stanceAxis: "deontology_vs_consequentialism", stanceDirection: "deontology",
    statement: "Kant'ın Koşulsuz Buyruk formülü, yalnızca aynı zamanda evrensel bir yasa olmasını isteyebileceğin ilkeye (maksime) göre eylemeyi gerektirir.",
    passageText: "Evrensel yasa formülü, kişinin kendisine ayrıcalıklı istisnalar tanımasını engelleyerek ahlaki ilkelerin tutarlılık ve evrensellik sınamasından geçmesini ister."
  },
  {
    id: "kan_03", philosopherId: "kant", sourceId: "src_kant_groundwork",
    chapter: "Temellendirme Bölüm II", section: "İnsanlık Formülü", location: "Ak. 4:429",
    concepts: ["rights", "duty", "justice", "autonomy"],
    stanceAxis: "human_dignity", stanceDirection: "pro",
    statement: "Kant'ın İnsanlık Formülü, insanlığı hem kendi kişinde hem başkasının kişisinde hiçbir zaman yalnızca bir araç olarak değil, her zaman aynı zamanda bir amaç olarak görmeyi buyurur.",
    passageText: "Bu ilke, toplam fayda uğruna tek bir insanın onurunun ve temel haklarının araçsallaştırılmasına karşı güçlü bir deontolojik sınır çizer."
  },
  {
    id: "kan_04", philosopherId: "kant", sourceId: "src_kant_groundwork",
    chapter: "Temellendirme Bölüm II–III", section: "Ahlaki Özerklik (Otonomi)", location: "Ak. 4:431–440",
    concepts: ["autonomy", "duty", "free_will"],
    stanceAxis: "rational_autonomy", stanceDirection: "pro",
    statement: "Kant ahlaki özerkliği, iradenin dış baskılara veya salt arzulara boyun eğmeden kendi rasyonel ahlak yasasını koyabilmesi olarak tanımlar.",
    passageText: "Kant'ta heteronomi dışsal çıkar veya otoriteye bağımlılığı ifade ederken, otonomi ahlaki yükümlülüğün ve insan onurunun temelidir."
  },
  {
    id: "kan_05", philosopherId: "kant", sourceId: "src_kant_groundwork",
    chapter: "Temellendirme Bölüm I–II", section: "Doğru Sözlülük ve Sahte Söz Verme", location: "Ak. 4:402–422",
    concepts: ["honesty", "duty", "consequences"],
    stanceAxis: "absolute_honesty", stanceDirection: "pro",
    statement: "Kant, sahte söz vermenin evrensel yasa haline getirilmesi hâlinde söz verme kurumunun kendisini ortadan kaldıracağını savunarak dürüstlüğü katı bir ödev olarak temellendirir.",
    passageText: "Kant'ın örneğinde zor durumdan kurtulmak için yalan söz verme ilkesi evrenselleştirildiğinde güvenin ortadan kalkması nedeniyle içsel tutarsızlık doğar."
  },
  {
    id: "kan_06", philosopherId: "kant", sourceId: "src_kant_cpr",
    chapter: "Pratik Aklın Eleştirisi", section: "Pratik Özgürlük ve Ahlak Yasası", location: "Ak. 5:29–31",
    concepts: ["free_will", "autonomy", "moral_obligation", "responsibility"],
    stanceAxis: "libertarian_freedom", stanceDirection: "pro",
    statement: "Kant, Pratik Aklın Eleştirisi'nde özgürlüğün ahlak yasasının varlık nedeni (ratio essendi), ahlak yasasının ise özgürlüğün bilinme nedeni (ratio cognoscendi) olduğunu savunur.",
    passageText: "Kant'a göre bir şeyi ahlaken yapmamız gerektiğini bilmek, onu yapabilecek pratik özgürlüğe sahip olduğumuzu varsaymayı gerektirir."
  },
  {
    id: "kan_07", philosopherId: "kant", sourceId: "src_kant_groundwork",
    chapter: "Temellendirme Bölüm II", section: "Sonuççu Etiğe Eleştiri", location: "Ak. 4:441–444",
    concepts: ["consequences", "duty", "intention"],
    stanceAxis: "deontology_vs_consequentialism", stanceDirection: "deontology",
    statement: "Kant, ahlakı yalnızca mutluluk veya sonuç beklentisine dayandıran yaklaşımların koşulsuz ödev değil, yalnızca koşullu (hipotetik) kurallar üretebileceğini savunur.",
    passageText: "Kant'a göre sonuçlar kısmen failin kontrolü dışındaki şansa bağlı olduğundan, ahlaki değerin temeli yalnızca rastlantısal sonuçlara bırakılamaz."
  },
  {
    id: "kan_08", philosopherId: "kant", sourceId: "src_kant_groundwork",
    chapter: "Temellendirme Yorumları", section: "Katı Dürüstlük Tartışması", location: "Akademik Yorum",
    concepts: ["honesty", "duty", "harm"],
    claimType: "disputed_interpretation", epistemicStatus: "disputed_interpretation", interpretationStatus: "disputed",
    statement: "Kant'ın yalan söyleme yasağının hayat kurtarma gibi uç çatışma durumlarında gerçekten mutlak istisnasız olup olmadığı çağdaş Kant yorumcuları arasında tartışmalıdır.",
    passageText: "Bazı yorumcular Kant'ın 1797 tarihli makalesindeki katı yasağı literal okurken, diğerleri koşulsuz buyruk çerçevesinde ödev çatışmalarının daha nüanslı çözülebileceğini savunur."
  },

  // ================= BENTHAM (5) =================
  {
    id: "ben_01", philosopherId: "bentham", sourceId: "src_bentham_principles",
    chapter: "Bölüm I", section: "Fayda İlkesi", location: "IPML Ch. I",
    concepts: ["consequences", "harm", "moral_obligation"],
    stanceAxis: "deontology_vs_consequentialism", stanceDirection: "consequentialism",
    statement: "Bentham, eylemlerin ve yasaların doğruluğunu etkilenen tarafların toplam mutluluğunu artırma ya da acısını azaltma eğilimine göre değerlendiren Fayda İlkesi'ni formüle eder.",
    passageText: "Ahlak ve Yasama İlkelerine Giriş'in ilk bölümünde Bentham, acı ve hazzı insan davranışının iki egemen ölçütü olarak tanımlar ve kamu politikasının ortak faydayı gözetmesi gerektiğini savunur."
  },
  {
    id: "ben_02", philosopherId: "bentham", sourceId: "src_bentham_principles",
    chapter: "Bölüm IV", section: "Haz ve Acı Hesabı", location: "IPML Ch. IV",
    concepts: ["consequences", "harm", "justification"],
    stanceAxis: "quantitative_utilitarianism", stanceDirection: "pro",
    statement: "Bentham, eylem sonuçlarını yoğunluk, süre, kesinlik, yakınlık ve kapsam gibi ölçütlerle karşılaştırmaya çalışan nicel bir fayda hesabı önerir.",
    passageText: "Dördüncü bölümde Bentham, ahlaki kararları keyfi sezgilerden kurtarıp sonuçların karşılaştırılabilir etkilerine dayandırmayı amaçlar."
  },
  {
    id: "ben_03", philosopherId: "bentham", sourceId: "src_bentham_principles",
    chapter: "Bölüm XIII", section: "Cezanın Amacı ve Zarar Önleme", location: "IPML Ch. XIII",
    concepts: ["harm", "justice", "authority"],
    stanceAxis: "deterrent_justice", stanceDirection: "pro",
    statement: "Bentham tüm cezaların kendi başına bir kötülük (acı) olduğunu, bu nedenle cezanın yalnızca daha büyük bir toplumsal zararı önlediği ölçüde meşru sayılabileceğini savunur.",
    passageText: "On üçüncü bölümde intikamcı ceza anlayışı reddedilir; hukuki yaptırımın meşruiyeti gelecekteki zararı önleme işlevine bağlanır."
  },
  {
    id: "ben_04", philosopherId: "bentham", sourceId: "src_bentham_principles",
    chapter: "Bölüm XVII", section: "Acı Çekme Kapasitesi ve Ahlaki Kapsam", location: "IPML Ch. XVII n.122",
    concepts: ["harm", "rights", "moral_obligation"],
    stanceAxis: "sentience_ethics", stanceDirection: "pro",
    statement: "Bentham, ahlaki ilgi kapsamının ölçütünün yalnızca akıl yürütme veya konuşma değil, acı çekebilme kapasitesi olduğunu savunur.",
    passageText: "Bu argüman, sonuççu etik içinde hayvan refahı ve zarar önleme tartışmalarının en erken klasik dayanaklarından biri sayılır."
  },
  {
    id: "ben_05", philosopherId: "bentham", sourceId: "src_bentham_principles",
    chapter: "Bölüm II", section: "Doğal Hak Eleştirisi ve Fayda", location: "IPML Ch. II",
    concepts: ["rights", "consequences", "authority"],
    stanceAxis: "deontology_vs_consequentialism", stanceDirection: "consequentialism",
    statement: "Bentham, sonuçlardan bağımsız soyut doğal hak iddialarına şüpheyle yaklaşır ve hakların meşruiyetini toplumsal fayda ve yasayla ilişkilendirir.",
    passageText: "Bentham'a göre somut refah ve zarar ölçütüne dayanmayan mutlakçı ahlak ilkeleri, tartışmayı rasyonel zeminden uzaklaştırabilir."
  },

  // ================= MILL (8) =================
  {
    id: "mil_01", philosopherId: "mill", sourceId: "src_mill_on_liberty",
    chapter: "Özgürlük Üzerine Bölüm I", section: "Zarar İlkesi", location: "On Liberty, Ch. I",
    concepts: ["liberty", "harm_principle", "harm", "authority"],
    stanceAxis: "harm_principle", stanceDirection: "pro",
    statement: "John Stuart Mill, uygar bir toplumda bir bireyin özgürlüğüne iradesi dışında meşru olarak yalnızca başkalarına zarar vermesini önlemek amacıyla müdahale edilebileceğini savunur.",
    passageText: "Özgürlük Üzerine'nin birinci bölümünde Mill, kişinin yalnızca kendi iyiliği için zorla engellenmesini (paternalizm) reddeder; bireyin kendi bedeni ve zihni üzerinde egemen olduğunu belirtir."
  },
  {
    id: "mil_02", philosopherId: "mill", sourceId: "src_mill_on_liberty",
    chapter: "Özgürlük Üzerine Bölüm II", section: "Düşünce ve İfade Özgürlüğü", location: "On Liberty, Ch. II",
    concepts: ["liberty", "truth", "skepticism", "public_sphere"],
    stanceAxis: "free_expression", stanceDirection: "pro",
    statement: "Mill, tek bir muhalif görüşün bile susturulmasının insanlığa zarar verdiğini; çünkü bastırılan görüş doğru olabilir, yanlışsa bile doğru görüşün canlı bir kavrayış olarak kalmasını sağladığını savunur.",
    passageText: "İkinci bölümde Mill, insanın yanılabilirliği nedeniyle özgür tartışmanın hakikate yaklaşmanın ve dogmatizmi önlemenin zorunlu koşulu olduğunu ileri sürer."
  },
  {
    id: "mil_03", philosopherId: "mill", sourceId: "src_mill_on_liberty",
    chapter: "Özgürlük Üzerine Bölüm I & III", section: "Çoğunluğun Tiranlığı ve Bireysellik", location: "On Liberty, Ch. I & III",
    concepts: ["liberty", "autonomy", "authority", "authenticity"],
    stanceAxis: "individual_liberty", stanceDirection: "pro",
    statement: "Mill, yalnızca devlet baskısına karşı değil, toplumsal uzlaşım ve çoğunluğun tiranlığına karşı da bireysel özerkliğin ve yaşam deneylerinin korunması gerektiğini savunur.",
    passageText: "Üçüncü bölümde Mill, bireyselliğin ve farklı yaşam biçimlerinin toplumsal ilerlemenin ve insani gelişmenin temel kaynağı olduğunu belirtir."
  },
  {
    id: "mil_04", philosopherId: "mill", sourceId: "src_mill_utilitarianism",
    chapter: "Faydacılık Bölüm II", section: "En Büyük Mutluluk İlkesi", location: "Utilitarianism, Ch. II",
    concepts: ["consequences", "harm", "moral_obligation"],
    stanceAxis: "deontology_vs_consequentialism", stanceDirection: "consequentialism",
    statement: "Mill, eylemlerin mutluluğu artırdıkları ölçüde doğru, mutluluğun tersini (acıyı) ürettikleri ölçüde yanlış olduğunu savunan En Büyük Mutluluk İlkesi'ni savunur.",
    passageText: "Faydacılık'ın ikinci bölümünde Mill, buradaki ölçütün failin kendi çıkarı değil, eylemden etkilenen tüm insanların tarafsız biçimde hesaba katılan toplam esenliği olduğunu vurgular."
  },
  {
    id: "mil_05", philosopherId: "mill", sourceId: "src_mill_utilitarianism",
    chapter: "Faydacılık Bölüm II", section: "Nitelikli Haz Ayrımı", location: "Utilitarianism, Ch. II",
    concepts: ["consequences", "virtue", "meaning"],
    stanceAxis: "qualitative_utilitarianism", stanceDirection: "pro",
    statement: "Mill, Bentham'dan farklı olarak hazların yalnızca nicelik değil nitelik bakımından da ayrıldığını; zihinsel ve ahlaki hazların salt bedensel hazlardan daha yüksek değer taşıdığını savunur.",
    passageText: "Mill, her iki tür hazzı da deneyimlemiş yetkin yargıçların tercihine başvurarak faydacılığın kaba bir hazcılığa indirgenemeyeceğini ileri sürer."
  },
  {
    id: "mil_06", philosopherId: "mill", sourceId: "src_mill_utilitarianism",
    chapter: "Faydacılık Bölüm V", section: "Adalet, Haklar ve Fayda", location: "Utilitarianism, Ch. V",
    concepts: ["justice", "rights", "consequences", "equality"],
    stanceAxis: "rule_utilitarian_rights", stanceDirection: "pro",
    statement: "Mill, adalet ve temel hakların faydacılıkla çelişmediğini; aksine herkesin güvenlik ve temel haklarının korunmasının toplumsal faydanın en hayati çekirdeğini oluşturduğunu savunur.",
    passageText: "Beşinci bölümde Mill, adaleti toplumsal faydanın en acil ve bağlayıcı kurallarını koruyan ahlaki alan olarak açıklar."
  },
  {
    id: "mil_07", philosopherId: "mill", sourceId: "src_mill_utilitarianism",
    chapter: "Faydacılık Bölüm II", section: "Dürüstlük ve Zarar İstisnası", location: "Utilitarianism, Ch. II",
    concepts: ["honesty", "harm", "consequences"],
    stanceAxis: "absolute_honesty", stanceDirection: "contra",
    statement: "Mill, doğru sözlülüğün genel güven için son derece kutsal bir ikincil ilke olduğunu kabul etmekle birlikte, masum bir yaşamı ağır zarardan korumak gibi nadir durumlarda istisna yapılabileceğini savunur.",
    passageText: "Faydacılık'ta Mill, doğru sözlülüğün toplumsal güvenin temeli olduğunu vurgular, ancak Kant'ın aksine ağır ve hak edilmemiş bir zararı önlemek için istisnaya alan açar."
  },
  {
    id: "mil_08", philosopherId: "mill", sourceId: "src_mill_on_liberty",
    chapter: "Özgürlük Üzerine Yorumları", section: "Zarar Kavramının Sınırları", location: "Akademik Yorum",
    concepts: ["harm_principle", "harm", "liberty"],
    claimType: "disputed_interpretation", epistemicStatus: "disputed_interpretation", interpretationStatus: "disputed",
    statement: "Mill'in Zarar İlkesi'nde 'başkasına zarar' sınırının dolaylı ekonomik, çevresel veya psikolojik etkileri ne ölçüde kapsadığı siyaset felsefesinde tartışmalıdır.",
    passageText: "Çağdaş yorumcular, Mill'in yalnızca doğrudan hak ihlallerini mi yoksa daha geniş toplumsal dışsallıkları mı zarar saydığı konusunda farklı okumalara ulaşmaktadır."
  },

  // ================= NIETZSCHE (7) =================
  {
    id: "nie_01", philosopherId: "nietzsche", sourceId: "src_nietzsche_bge",
    chapter: "İyinin ve Kötünün Ötesinde", section: "Dogmatizm Eleştirisi ve Perspektivizm", location: "BGE Preface & §1–§4",
    concepts: ["truth", "skepticism", "knowledge"],
    stanceAxis: "perspectivism", stanceDirection: "pro",
    statement: "Nietzsche, tüm filozofların mutlak ve perspektifsiz hakikat iddialarını eleştirir; her kavrayışın belirli bir perspektif ve değer yöneliminden doğduğunu savunur.",
    passageText: "İyinin ve Kötünün Ötesinde'de Nietzsche, yerleşik kesinliklerin ve karşıt değerlerin sorgulanmadan kabul edilmesine karşı eleştirel bir bakış geliştirir."
  },
  {
    id: "nie_02", philosopherId: "nietzsche", sourceId: "src_nietzsche_genealogy",
    chapter: "Ahlakın Soykütüğü", section: "Ahlaki Kavramların Tarihsel Kökeni", location: "GM Preface & Essay I",
    concepts: ["moral_relativism", "duty", "moral_obligation"],
    stanceAxis: "genealogical_critique", stanceDirection: "pro",
    statement: "Nietzsche, 'iyi' ve 'kötü' gibi ahlaki değerlerin zamandışı mutlaklar değil, tarihsel güç ilişkileri ve psikolojik süreçler içinde oluşmuş yapılar olduğunu savunur.",
    passageText: "Ahlakın Soykütüğü'nde Nietzsche, verili ahlaki değerlerin kendisinin değerini sorgulayarak ahlakın tarihsel ve soykütüksel eleştirisini önerir."
  },
  {
    id: "nie_03", philosopherId: "nietzsche", sourceId: "src_nietzsche_genealogy",
    chapter: "Ahlakın Soykütüğü II", section: "Söz Verme ve Sorumluluk", location: "GM II.1–2",
    concepts: ["responsibility", "autonomy", "honesty"],
    stanceAxis: "self_creation", stanceDirection: "pro",
    statement: "Nietzsche, söz verebilme ve kendi eylemlerinin sorumluluğunu üstlenebilme kapasitesini uzun bir tarihsel disiplinle kazanılmış özerklik olarak inceler.",
    passageText: "İkinci denemede Nietzsche, egemen bireyin kendi sözüne sadık kalabilme gücünü ve vicdan kavramının tarihsel dönüşümünü çözümler."
  },
  {
    id: "nie_04", philosopherId: "nietzsche", sourceId: "src_nietzsche_bge",
    chapter: "İyinin ve Kötünün Ötesinde §21", section: "Causa Sui Özgür İrade Eleştirisi", location: "BGE §21",
    concepts: ["free_will", "determinism", "responsibility"],
    stanceAxis: "free_will_vs_determinism", stanceDirection: "skeptical",
    statement: "Nietzsche hem kendi kendinin nedeni olan mutlak 'özgür irade' kavramını hem de insanı tamamen edilgin kılan kaba 'özgür olmayan irade' mitolojisini eleştirir.",
    passageText: "Yirmi birinci aforizmada Nietzsche, mutlak nedensiz özgür irade fikrini mantıksal çelişki sayarken, determinizmi de sorumluluktan kaçış bahanesine dönüştürmeye karşı çıkar."
  },
  {
    id: "nie_05", philosopherId: "nietzsche", sourceId: "src_nietzsche_bge",
    chapter: "İyinin ve Kötünün Ötesinde", section: "Değer Yaratımı ve Özgünlük", location: "BGE §211, §260",
    concepts: ["meaning", "authenticity", "human_existence"],
    stanceAxis: "value_creation", stanceDirection: "pro",
    statement: "Nietzsche, sürü alışkanlıklarını pasifçe tekrarlamak yerine bireyin kendi değerlerini eleştirel biçimde sorgulayıp yaratabilmesini savunur.",
    passageText: "Nietzsche'ye göre gerçek felsefi görev yalnızca mevcut değerleri korumak değil, yaşamı zenginleştiren yeni değer ölçütleri oluşturabilmektir."
  },
  {
    id: "nie_06", philosopherId: "nietzsche", sourceId: "src_nietzsche_genealogy",
    chapter: "Ahlakın Soykütüğü III", section: "Perspektifli Nesnellik", location: "GM III.12",
    concepts: ["truth", "knowledge", "justification"],
    claimType: "scholarly_interpretation", epistemicStatus: "scholarly_interpretation",
    statement: "Birçok çağdaş yorumcuya göre Nietzsche'nin perspektivizmi her görüşün eşit derecede doğru olduğu kaba bir görecelik değil, daha çok perspektifi karşılaştırarak daha zengin kavrayışa ulaşma çağrısıdır.",
    passageText: "Üçüncü denemenin on ikinci bölümünde Nietzsche, bir konu hakkında ne kadar çok farklı gözle bakabilirsek o konudaki kavrayışımızın o kadar tamamlanacağını belirtir."
  },
  {
    id: "nie_07", philosopherId: "nietzsche", sourceId: "src_nietzsche_bge",
    chapter: "Nietzsche Yorumları", section: "Ahlaki Görecelik Tartışması", location: "Akademik Yorum",
    concepts: ["moral_relativism", "truth"],
    claimType: "disputed_interpretation", epistemicStatus: "disputed_interpretation", interpretationStatus: "disputed",
    statement: "Nietzsche'nin ahlak eleştirisinin radikal ahlaki görecelik mi yoksa alternatif bir erdem/mükemmellik etiği mi olduğu akademide tartışmalıdır.",
    passageText: "Kimi yorumcular Nietzsche'yi anti-realist ve göreceli okurken, diğerleri onun güç, yaratıcılık ve yaşamı olumlama ekseninde belirli bir değer hiyerarşisi savunduğunu öne sürer."
  },

  // ================= SARTRE (8) =================
  {
    id: "sar_01", philosopherId: "sartre", sourceId: "src_sartre_existentialism",
    chapter: "Varoluşçuluk Bir Hümanizmadır", section: "Varoluş Özden Önce Gelir", location: "1946 Konferansı (Özet)",
    concepts: ["human_existence", "free_will", "choice", "meaning"],
    stanceAxis: "free_will_vs_determinism", stanceDirection: "radical_freedom",
    statement: "Sartre, insan için varoluşun özden önce geldiğini; insanın önceden sabitlenmiş bir doğayla değil, kendi seçimleri ve eylemleriyle kendini tanımladığını savunur.",
    passageText: "Sartre'ın varoluşçu çerçevesinde insan önce dünyada var olur, ardından ne olacağına kendi projeleri ve seçimleriyle karar verir; sabit bir 'insan doğası' bahanesi yoktur."
  },
  {
    id: "sar_02", philosopherId: "sartre", sourceId: "src_sartre_existentialism",
    chapter: "Varoluşçuluk Bir Hümanizmadır", section: "Özgürlüğe Mahkûmiyet ve Sorumluluk", location: "1946 Konferansı (Özet)",
    concepts: ["free_will", "responsibility", "choice"],
    stanceAxis: "radical_responsibility", stanceDirection: "pro",
    statement: "Sartre, insanın özgür olmaya mahkûm olduğunu ve seçmemenin dahi bir seçim olması nedeniyle eylemlerinin tüm sorumluluğunu üstlendiğini savunur.",
    passageText: "Sartre'a göre koşullar ne kadar kısıtlayıcı görünürse görünsün, insan o koşullara nasıl yanıt vereceğini seçerken kendi sorumluluğundan kaçamaz."
  },
  {
    id: "sar_03", philosopherId: "sartre", sourceId: "src_sartre_being_nothingness",
    chapter: "Varlık ve Hiçlik", section: "Kendini Kandırma (Mauvaise Foi)", location: "Part I, Ch. 2 (Özet)",
    concepts: ["bad_faith", "authenticity", "responsibility", "free_will"],
    stanceAxis: "authenticity_vs_bad_faith", stanceDirection: "pro",
    statement: "Sartre, insanın kendi özgürlüğünü inkâr ederek kendisini sabit bir toplumsal role veya kaçınılmaz koşullara indirgemesini 'kendini kandırma' (mauvaise foi) olarak çözümler.",
    passageText: "Varlık ve Hiçlik'te Sartre, kişinin 'başka şansım yoktu' diyerek kendi seçim sorumluluğunu gizlemesini bilincin kendisine yönelttiği bir kaçış biçimi olarak eleştirir."
  },
  {
    id: "sar_04", philosopherId: "sartre", sourceId: "src_sartre_being_nothingness",
    chapter: "Varlık ve Hiçlik", section: "Kendinde-Varlık ve Kendisi-İçin-Varlık", location: "Giriş & Bölüm II (Özet)",
    concepts: ["being", "consciousness", "human_existence"],
    stanceAxis: "consciousness_freedom", stanceDirection: "pro",
    statement: "Sartre, sabit ve kendisiyle özdeş nesneler dünyasını (kendinde-varlık) ile kendini aşabilen, sorgulayabilen insan bilincini (kendisi-için-varlık) ayırır.",
    passageText: "Bilinç her zaman bir şeye yönelir ve mevcut durumu olumsuzlayarak yeni olanaklar tasarlayabilir; Sartre özgürlüğün ontolojik kökünü burada görür."
  },
  {
    id: "sar_05", philosopherId: "sartre", sourceId: "src_sartre_existentialism",
    chapter: "Varoluşçuluk Bir Hümanizmadır", section: "Seçimin Evrensel Boyutu", location: "1946 Konferansı (Özet)",
    concepts: ["responsibility", "collective_responsibility", "choice"],
    stanceAxis: "universal_example", stanceDirection: "pro",
    statement: "Sartre, bireyin yaptığı her seçimle yalnızca kendini değil, insanlığın nasıl olması gerektiğine dair bir imgeyi de seçtiğini savunur.",
    passageText: "Bu yaklaşımda varoluşçu özgürlük sorumsuz bir keyfilik değil, tüm insanlığa karşı hissedilen derin bir bunaltı ve sorumluluk bilincidir."
  },
  {
    id: "sar_06", philosopherId: "sartre", sourceId: "src_sartre_existentialism",
    chapter: "Varoluşçuluk Bir Hümanizmadır", section: "Anlamın Kurulması", location: "1946 Konferansı (Özet)",
    concepts: ["meaning", "absurdity", "authenticity"],
    stanceAxis: "value_creation", stanceDirection: "pro",
    statement: "Sartre, yaşamın önceden verilmiş hazır bir anlamı olmadığını; anlamın insanın bağlılıkları ve eylemleriyle bizzat kurulduğunu ileri sürer.",
    passageText: "Varoluşçulukta değerler gökyüzünde yazılı hazır kurallar değildir; insan eyleme geçerek hangi değerlere hayat vereceğini belirler."
  },
  {
    id: "sar_07", philosopherId: "sartre", sourceId: "src_sartre_being_nothingness",
    chapter: "Varlık ve Hiçlik", section: "Olgusallık ve Özgürlük Gerilimi", location: "Part IV, Ch. 1 (Özet)",
    concepts: ["free_will", "determinism", "human_existence"],
    claimType: "scholarly_interpretation", epistemicStatus: "scholarly_interpretation",
    statement: "Sartre maddi ve tarihsel koşulları (olgusallık / facticity) inkâr etmez; ancak bu koşulların anlamının failin projesi içinde belirlendiğini savunur.",
    passageText: "Örneğin bir kayanın tırmanılması zor bir engel olup olmadığı, failin o kayaya tırmanma projesiyle ilişkili olarak anlam kazanır; olgusallık özgürlüğün çerçevesidir."
  },
  {
    id: "sar_08", philosopherId: "sartre", sourceId: "src_sartre_being_nothingness",
    chapter: "Sartre Yorumları", section: "Radikal Özgürlüğe Eleştiriler", location: "Akademik Yorum",
    concepts: ["free_will", "determinism", "collective_responsibility"],
    claimType: "disputed_interpretation", epistemicStatus: "disputed_interpretation", interpretationStatus: "disputed",
    statement: "Erken dönem Sartre'ın radikal özgürlük tezinin yapısal toplumsal eşitsizlikleri ve psikolojik kısıtları hafife alıp almadığı literatürde tartışmalıdır.",
    passageText: "Sartre'ın sonraki eserlerinde tarihsel ve toplumsal yapıların ağırlığına daha fazla yer vermesi, erken dönem radikal özgürlük anlayışının sınırlarını tartışmaya açmıştır."
  },

  // ================= HANNAH ARENDT (7) =================
  {
    id: "are_01", philosopherId: "hannah_arendt", sourceId: "src_arendt_eichmann",
    chapter: "Kötülüğün Sıradanlığı", section: "Düşünme Eksikliği ve Kör İtaat", location: "Eichmann in Jerusalem (Özet)",
    concepts: ["responsibility", "authority", "collective_responsibility"],
    stanceAxis: "individual_judgment", stanceDirection: "pro",
    statement: "Hannah Arendt, ağır ahlaki kötülüklerin her zaman olağanüstü canavarlıktan değil, eleştirel düşünmeyi askıya alıp bürokratik emirlere körü körüne uymaktan da doğabileceğini savunur.",
    passageText: "Arendt'in 'kötülüğün sıradanlığı' kavramı, failin kendi yargı sorumluluğunu kurumsal hiyerarşiye devrederek düşünmeden itaat etmesinin yıkıcı sonuçlarını vurgular."
  },
  {
    id: "are_02", philosopherId: "hannah_arendt", sourceId: "src_arendt_eichmann",
    chapter: "Kötülüğün Sıradanlığı", section: "Bireysel Suçluluk ve Kolektif Sorumluluk", location: "Eichmann & Sorumluluk Yazıları (Özet)",
    concepts: ["collective_responsibility", "responsibility", "justice"],
    stanceAxis: "individual_vs_collective", stanceDirection: "pro",
    statement: "Arendt, kişisel eylemlerden doğan bireysel ahlaki/hukuki suçluluk ile bir siyasal topluluğa üyelikten doğan kolektif siyasal sorumluluğu birbirinden ayırır.",
    passageText: "Arendt'e göre herkesin suçlu sayıldığı yerde gerçekte kimse suçlu kalmaz; bu nedenle bireysel yargı sorumluluğu kolektif yapılar içinde eritilmemelidir."
  },
  {
    id: "are_03", philosopherId: "hannah_arendt", sourceId: "src_arendt_human_condition",
    chapter: "İnsanlık Durumu", section: "Çoğulluk ve Kamusal Alan", location: "The Human Condition, Ch. II & V (Özet)",
    concepts: ["public_sphere", "liberty", "equality"],
    stanceAxis: "public_plurality", stanceDirection: "pro",
    statement: "Arendt, siyasal özgürlüğün yalıtılmış bireysellikte değil, eşit ama birbirinden farklı insanların söz ve eylemle bir araya geldiği çoğul kamusal alanda gerçekleştiğini savunur.",
    passageText: "İnsanlık Durumu'nda çoğulluk (plurality), insanların hem birbirini anlayabilecek kadar eşit hem de konuşmaya ve eyleme ihtiyaç duyacak kadar farklı olmasıdır."
  },
  {
    id: "are_04", philosopherId: "hannah_arendt", sourceId: "src_arendt_human_condition",
    chapter: "İnsanlık Durumu", section: "Emek, İş ve Eylem Ayrımı", location: "The Human Condition, Ch. I (Özet)",
    concepts: ["human_existence", "public_sphere", "meaning"],
    stanceAxis: "vita_activa", stanceDirection: "pro",
    statement: "Arendt insan etkinliklerini biyolojik yaşamı sürdüren emek, kalıcı nesneler üreten iş ve insanlar arasında yeni başlangıçlar doğuran eylem olarak üç boyutta inceler.",
    passageText: "Arendt'e göre özgürlük ve yenilik (doğumsallık / natality) en çok insanlar arasında doğrudan gerçekleşen eylem (action) alanında görünür olur."
  },
  {
    id: "are_05", philosopherId: "hannah_arendt", sourceId: "src_arendt_human_condition",
    chapter: "İnsanlık Durumu", section: "Söz Verme ve Affetme", location: "The Human Condition, Ch. V §33–34 (Özet)",
    concepts: ["responsibility", "honesty", "public_sphere"],
    stanceAxis: "promise_forgiveness", stanceDirection: "pro",
    statement: "Arendt, insan eylemlerinin geri döndürülemezliğine karşı affetmenin, geleceğin öngörülemezliğine karşı ise söz vermenin kamusal yaşamı ayakta tutan iki yeti olduğunu savunur.",
    passageText: "Arendt'in siyaset felsefesinde sözler belirsiz gelecek içinde güven adacıkları kurar, affetme ise geçmiş hataların insanı sonsuza dek kilitlemesini engeller."
  },
  {
    id: "are_06", philosopherId: "hannah_arendt", sourceId: "src_arendt_human_condition",
    chapter: "İnsanlık Durumu", section: "Güç ve Şiddet Ayrımı", location: "The Human Condition, Ch. V (Özet)",
    concepts: ["authority", "public_sphere", "liberty"],
    stanceAxis: "power_vs_violence", stanceDirection: "pro",
    statement: "Arendt, insanların özgürce birlikte eylemesinden doğan meşru siyasal güç ile bu ortak rızanın çöktüğü yerde devreye giren şiddeti birbirinden ayırır.",
    passageText: "Arendt'e göre şiddet itaati zorlayabilir ama gerçek meşruiyet ve siyasal güç üretemez."
  },
  {
    id: "are_07", philosopherId: "hannah_arendt", sourceId: "src_arendt_eichmann",
    chapter: "Arendt Yorumları", section: "Kötülüğün Sıradanlığı Tartışması", location: "Akademik Yorum",
    concepts: ["responsibility", "authority"],
    claimType: "disputed_interpretation", epistemicStatus: "disputed_interpretation", interpretationStatus: "disputed",
    statement: "Arendt'in 'kötülüğün sıradanlığı' tezinin tarihsel olarak Eichmann'ın ideolojik motivasyonlarını tam yansıtıp yansıtmadığı tarihçiler ve felsefeciler arasında tartışmalıdır.",
    passageText: "Bazı tarihçiler Eichmann'ın daha güçlü ideolojik inançlara sahip olduğunu savunurken, birçok felsefeci Arendt'in bürokratik düşünmeme eleştirisinin kuramsal geçerliliğini koruduğunu belirtir."
  },

  // ================= CROSS-TRADITION & ACADEMIC REFERENCE UNITS (14) =================
  {
    id: "ref_01", philosopherId: null, sourceId: "src_sep_epistemology",
    chapter: "Epistemoloji", section: "Gerekçelendirilmiş Doğru İnanç ve Gettier", location: "SEP Epistemology §1",
    concepts: ["knowledge", "belief", "truth", "justification"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Klasik epistemolojide bilgi sıklıkla gerekçelendirilmiş doğru inanç olarak analiz edilse de, Gettier türü örnekler şans eseri doğru çıkan gerekçeli inançların bilgi sayılıp sayılmayacağını tartışmaya açmıştır.",
    passageText: "Çağdaş epistemolojide güvenilirlikçilik, erdem epistemolojisi ve temelcilik gibi yaklaşımlar, gerekçelendirmenin bilgi için hangi ek koşulları gerektirdiğini inceler."
  },
  {
    id: "ref_02", philosopherId: null, sourceId: "src_sep_epistemology",
    chapter: "Epistemoloji", section: "Rasyonalizm ve Ampirizm Karşılaştırması", location: "SEP Epistemology §4",
    concepts: ["rationalism", "empiricism", "knowledge", "justification"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Rasyonalizm a priori akıl ilkelerine öncelik verirken, ampirizm olgusal bilginin nihai kaynağını ve sınama ölçütünü duyusal deneyimde görür.",
    passageText: "Modern felsefede bu iki gelenek arasındaki gerilim, bilginin hem kavramsal yapısını hem de deneyimsel doğrulanabilirliğini açıklayan sentez arayışlarına yol açmıştır."
  },
  {
    id: "ref_03", philosopherId: null, sourceId: "src_sep_free_will",
    chapter: "Özgür İrade", section: "Bağdaşırcılık ve Bağdaşmazcılık", location: "SEP Free Will §2–§3",
    concepts: ["free_will", "determinism", "compatibilism", "incompatibilism", "responsibility"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Özgür irade tartışmasında bağdaşırcılar belirlenimcilik ile özgürlüğün bir arada olabileceğini savunurken, bağdaşmazcılar ikisinin birlikte doğru olamayacağını ileri sürer.",
    passageText: "Bağdaşmazcılık kendi içinde özgür iradeyi reddeden sert determinizm ile belirlenimciliği reddeden metafizik liberteryenizm olarak iki ana kola ayrılır."
  },
  {
    id: "ref_04", philosopherId: null, sourceId: "src_sep_free_will",
    chapter: "Özgür İrade", section: "Siyasal Özgürlük, Özgür İrade ve Özerklik Ayrımı", location: "SEP Free Will §1",
    concepts: ["free_will", "liberty", "autonomy"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Siyasal özgürlük dış müdahalenin yokluğunu, metafizik özgür irade nedensellik karşısında seçim kapasitesini, ahlaki özerklik ise kendi rasyonel ilkelerini koyabilmeyi ifade eder.",
    passageText: "Bu üç kavram günlük dilde sıkça 'özgürlük' sözcüğü altında birleşse de farklı felsefi sorulara yanıt verir ve birbirinin yerine kullanılmamalıdır."
  },
  {
    id: "ref_05", philosopherId: null, sourceId: "src_sep_ethics",
    chapter: "Normatif Etik", section: "Deontoloji, Sonuççuluk ve Erdem Etiği", location: "SEP Ethics Overview",
    concepts: ["duty", "consequences", "virtue", "intention", "moral_obligation"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Normatif etiğin üç ana geleneği eylemi ödev ve ilke (deontoloji), doğurduğu sonuçlar (sonuççuluk) veya failin karakter mükemmelliği (erdem etiği) ekseninde değerlendirir.",
    passageText: "Aynı ahlaki ikilemde bu üç çerçeve farklı gerekçelerle aynı sonuca ulaşabileceği gibi, dürüstlük ve zarar önleme gibi durumlarda doğrudan çatışabilir."
  },
  {
    id: "ref_06", philosopherId: null, sourceId: "src_sep_ethics",
    chapter: "Ahlaki Görecelik", section: "Betimleyici ve Normatif Görecelik", location: "SEP Moral Relativism §1–§2",
    concepts: ["moral_relativism", "moral_obligation", "truth"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Toplumların farklı ahlaki inançlara sahip olması (betimleyici görecelik), tek başına nesnel ahlaki ölçütlerin var olmadığı (normatif görecelik) sonucunu mantıksal olarak kanıtlamaz.",
    passageText: "Felsefede kültürel çeşitlilik olgusu ile evrensel ahlaki eleştiri olanağı arasındaki ayrım meta-etik analizin temel adımlarından biridir."
  },
  {
    id: "ref_07", philosopherId: null, sourceId: "src_sep_political",
    chapter: "Siyasal Meşruiyet", section: "Toplum Sözleşmesi ve Otorite", location: "SEP Political Legitimacy §3",
    concepts: ["social_contract", "authority", "justice", "rights", "liberty"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Toplum sözleşmesi yaklaşımları, siyasal otoritenin meşruiyetini güç üstünlüğüne değil, özgür ve eşit yurttaşların makul biçimde onaylayabileceği ortak ilkelere dayandırır.",
    passageText: "Bu modelde devletin yurttaşlar üzerindeki yetkisi temel haklar ve adalet ölçütleriyle sınırlandırılır."
  },
  {
    id: "ref_08", philosopherId: null, sourceId: "src_sep_political",
    chapter: "Siyaset Felsefesi", section: "Özgürlük ve Eşitlik Gerilimi", location: "SEP Political Legitimacy §4",
    concepts: ["liberty", "equality", "justice", "rights"],
    claimType: "disputed_interpretation", epistemicStatus: "conflicting_sources", interpretationStatus: "disputed",
    statement: "Bireysel özgürlüğün kapsamı ile toplumsal eşitlik taleplerinin birbirini tamamlayıp tamamlamadığı yoksa sınırlandırıp sınırlandırmadığı siyaset felsefesinde temel bir tartışmadır.",
    passageText: "Negatif özgürlüğü önceleyen yaklaşımlar yeniden dağıtıcı müdahaleleri sınırlandırmak isterken, fırsat eşitliğini vurgulayan yaklaşımlar maddi güvenceleri gerçek özgürlüğün koşulu sayar."
  },
  {
    id: "ref_09", philosopherId: null, sourceId: "src_sep_free_will",
    chapter: "Özgür İrade", section: "Determinizm ve Kadercilik Ayrımı", location: "SEP Free Will §1.2",
    concepts: ["determinism", "causality", "choice"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Nedensel belirlenimcilik, insan seçimlerinin süreçte etkili olduğunu ancak bu seçimlerin de nedenleri bulunduğunu savunurken; kadercilik ne yaparsak yapalım sonucun değişmeyeceğini ileri sürer.",
    passageText: "Bu iki kavramı karıştırmak, belirlenimciliği gereksiz yere edilgenlik veya çabasızlıkla eşitleme yanılgısına yol açar."
  },
  {
    id: "ref_10", philosopherId: null, sourceId: "src_sep_epistemology",
    chapter: "Epistemoloji", section: "Psikolojik Eminlik ve Epistemik Kesinlik", location: "SEP Epistemology §2",
    concepts: ["certainty", "belief", "justification", "skepticism"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Bir kişinin bir inançtan öznel olarak çok emin olması (psikolojik kesinlik), o inancın yeterli kanıta sahip olduğu veya doğru olduğu (epistemik kesinlik) anlamına gelmez.",
    passageText: "Eleştirel felsefi sorgulama, yüksek özgüven duygusu ile nesnel gerekçelendirme kalitesini birbirinden ayırır."
  },
  {
    id: "ref_11", philosopherId: null, sourceId: "src_sep_ethics",
    chapter: "Etik", section: "Zarar ve Rahatsızlık Ayrımı", location: "SEP Ethics & Mill",
    concepts: ["harm", "harm_principle", "liberty", "rights"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Özgürlük felsefesinde başkalarının temel hak ve çıkarlarına yönelik somut zarar ile bir görüş veya yaşam biçiminden duyulan öznel hoşnutsuzluk birbirinden ayrılır.",
    passageText: "Salt beğenmeme veya alınma gerekçesiyle müdahale yetkisi tanımak, Mill'in çerçevesinde çoğunluğun tiranlığına kapı aralar."
  },
  {
    id: "ref_12", philosopherId: null, sourceId: "src_sep_epistemology",
    chapter: "Epistemoloji", section: "Hakikat ve Dürüstlük Ayrımı", location: "SEP Epistemology & Ethics",
    concepts: ["truth", "honesty", "belief"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Bir önermenin nesnel olarak doğru olması (hakikat) ile kişinin samimiyetle doğru bildiğini söylemesi (dürüstlük) farklıdır; dürüst bir kişi de yanılabilir.",
    passageText: "Bu ayrım, iyi niyetli bir yanılgı ile kasıtlı aldatma arasındaki epistemik ve ahlaki farkı netleştirir."
  },
  {
    id: "ref_13", philosopherId: null, sourceId: "src_sep_ethics",
    chapter: "Etik", section: "Nedensel ve Ahlaki Sorumluluk Ayrımı", location: "SEP Moral Responsibility",
    concepts: ["responsibility", "causality", "intention"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Bir olayın fiziksel zincirinde yer almak (nedensel sorumluluk), failin öngörü, niyet ve kontrol koşulları sağlanmadan ahlaken kınanabileceği (ahlaki sorumluluk) anlamına gelmez.",
    passageText: "Ahlaki sorumluluk değerlendirmesinde failin bilgisi, öngörülebilirlik ve alternatif eylem olanağı birlikte incelenir."
  },
  {
    id: "ref_14", philosopherId: null, sourceId: "src_sep_political",
    chapter: "Siyaset Felsefesi", section: "Hukuki Yasallık ve Ahlaki Adalet Ayrımı", location: "SEP Political Legitimacy §1",
    concepts: ["justice", "authority", "moral_obligation", "rights"],
    claimType: "conceptual_definition", epistemicStatus: "supported_conceptual_description",
    statement: "Bir kuralın yürürlükteki pozitif hukuka göre yasal olması, onun ahlaki bakımdan adil veya meşru olduğu anlamına gelmez.",
    passageText: "Antik dönemden Arendt'e kadar pek çok düşünür, adaletsiz yasalar karşısında yurttaşın eleştirel ahlaki yargı sorumluluğunu koruduğunu vurgulamıştır."
  }
];

export const PHILOSOPHICAL_KNOWLEDGE_UNITS = Object.freeze(RAW_UNITS.map(makeUnit));

export const KNOWLEDGE_UNIT_BY_ID = Object.freeze(
  Object.fromEntries(PHILOSOPHICAL_KNOWLEDGE_UNITS.map(u => [u.unitId, u]))
);

export const KNOWLEDGE_UNIT_BY_PASSAGE_ID = Object.freeze(
  Object.fromEntries(PHILOSOPHICAL_KNOWLEDGE_UNITS.map(u => [u.passageId, u]))
);

export const KNOWLEDGE_UNIT_BY_CLAIM_ID = Object.freeze(
  Object.fromEntries(PHILOSOPHICAL_KNOWLEDGE_UNITS.map(u => [u.claimId, u]))
);

export function getCorpusSummary() {
  const philosophers = new Set(PHILOSOPHICAL_KNOWLEDGE_UNITS.map(u => u.philosopherId).filter(Boolean));
  const sources = new Set(PHILOSOPHICAL_KNOWLEDGE_UNITS.map(u => u.sourceId));
  const concepts = new Set();
  for (const u of PHILOSOPHICAL_KNOWLEDGE_UNITS) {
    for (const c of u.relevantConcepts) concepts.add(c);
  }
  return {
    corpusVersion: CORPUS_VERSION,
    modelVersion: KNOWLEDGE_MODEL_VERSION,
    unitCount: PHILOSOPHICAL_KNOWLEDGE_UNITS.length,
    claimCount: PHILOSOPHICAL_KNOWLEDGE_UNITS.length,
    passageCount: PHILOSOPHICAL_KNOWLEDGE_UNITS.length,
    philosopherCount: philosophers.size,
    sourceCount: sources.size,
    coveredConceptCount: concepts.size,
    coverageGaps: CORPUS_COVERAGE_GAPS
  };
}
