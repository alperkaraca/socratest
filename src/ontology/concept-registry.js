/**
 * Socratest Sprint 07 (v7.0.0) — Philosophical Concept Registry (§10)
 *
 * 44 curated philosophical concepts spanning 6 core families:
 * Epistemology, Ethics, Agency, Ontology & Metaphysics,
 * Social & Political Philosophy, and Existential Philosophy.
 *
 * Explicitly preserves conceptual distinctions between terms that share
 * natural-language words (e.g., political liberty vs. metaphysical free will
 * vs. moral autonomy).
 */

export const CONCEPT_FAMILIES = Object.freeze({
  epistemology: "Epistemoloji (Bilgi Felsefesi)",
  ethics: "Etik (Ahlak Felsefesi)",
  agency: "Eylemlilik ve İrade",
  ontology_metaphysics: "Ontoloji ve Metafizik",
  social_political: "Toplum ve Siyaset Felsefesi",
  existential: "Varoluş Felsefesi"
});

export const PHILOSOPHICAL_CONCEPTS = Object.freeze([
  // ==================== EPISTEMOLOGY (8) ====================
  {
    conceptId: "knowledge",
    labelTr: "Bilgi",
    labelEn: "Knowledge",
    alternativeTerms: ["bilmek", "episteme", "malumat", "bilgi teorisi", "epistemoloji"],
    definitionTr: "Klasik epistemolojide genellikle gerekçelendirilmiş doğru inanç etrafında tartışılan, sanıdan (doxa) ayırt edilen bilişsel kavrayış.",
    domain: "epistemology",
    relatedConcepts: ["belief", "truth", "justification", "certainty", "skepticism"],
    sourceReferences: ["src_plato_republic", "src_descartes_meditations", "src_sep_epistemology"],
    conceptualDistinctions: [
      "Bilgi (episteme), gerekçesiz doğru sanıdan (doxa) ayrılır.",
      "Önermesel bilgi ('bir şeyin öyle olduğunu bilmek') ile beceri bilgisini ('nasıl yapılacağını bilmek') ayırmak gerekir."
    ],
    ambiguityNotesTr: "Günlük dilde enformasyon veya kişisel kanaat anlamında kullanılabilse de felsefede doğruluk ve gerekçelendirme ölçütleriyle tartışılır.",
    openQuestionsTr: [
      "Gerekçelendirilmiş bir doğru inanç her zaman bilgi sayılır mı?",
      "Yanılma ihtimali tamamen sıfırlanmadan bilgiye ulaşılabilir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "belief",
    labelTr: "İnanç",
    labelEn: "Belief",
    alternativeTerms: ["kanaat", "sanı", "doxa", "inanmak"],
    definitionTr: "Bir öznenin bir önermenin doğru olduğuna yönelik bilişsel tutumu; tek başına doğruluğu veya yeterli gerekçeyi garanti etmez.",
    domain: "epistemology",
    relatedConcepts: ["knowledge", "truth", "justification", "skepticism"],
    sourceReferences: ["src_plato_republic", "src_hume_enquiry"],
    conceptualDistinctions: [
      "Epistemik inanç (bir önermeyi doğru kabul etme) ile dinsel veya ahlaki adanmışlık farklı bağlamlar taşır."
    ],
    ambiguityNotesTr: "Türkçede hem epistemik kanaat hem de dini inanç anlamında kullanılır.",
    openQuestionsTr: [
      "İnançlarımızı bilinçli bir kararla doğrudan seçebilir miyiz?",
      "Yetersiz kanıta dayanan bir inanç ahlaken de sorunlu mudur?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "truth",
    labelTr: "Hakikat (Doğruluk)",
    labelEn: "Truth",
    alternativeTerms: ["doğruluk", "gerçeklik", "hakikat", "doğru", "aletheia"],
    definitionTr: "Önermelerin gerçeklikle uygunluğu, kendi içindeki tutarlılığı veya pragmatik doğrulanabilirliği ekseninde tartışılan temel epistemik değer.",
    domain: "epistemology",
    relatedConcepts: ["knowledge", "belief", "justification", "reality", "honesty"],
    sourceReferences: ["src_aristotle_nicomachean", "src_nietzsche_bge", "src_sep_epistemology"],
    conceptualDistinctions: [
      "Doğruluk (bir önermenin niteliği) ile dürüstlük (kişinin bildiğini çarpıtmadan söyleme erdemi) aynı şey değildir."
    ],
    ambiguityNotesTr: "Türkçede 'doğru' sözcüğü hem epistemik doğruluk (true) hem de ahlaki doğruluk (morally right) için kullanılır.",
    openQuestionsTr: [
      "Bir ifadenin doğruluğu bizim onu bilebilme kapasitemizden bağımsız mıdır?",
      "Perspektiften tamamen bağımsız bir hakikat mümkün müdür?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "justification",
    labelTr: "Gerekçelendirme",
    labelEn: "Justification",
    alternativeTerms: ["gerekçe", "temellendirme", "kanıt", "dayanak", "delil"],
    definitionTr: "Bir inancın veya iddianın neden kabul edilebilir olduğunu gösteren rasyonel, deneyimsel veya çıkarsımsal dayanaklar bütünü.",
    domain: "epistemology",
    relatedConcepts: ["knowledge", "belief", "truth", "rationalism", "empiricism"],
    sourceReferences: ["src_descartes_meditations", "src_hume_enquiry", "src_sep_epistemology"],
    conceptualDistinctions: [
      "Epistemik gerekçelendirme (inancın doğruluğuna dair nedenler) ile pragmatik gerekçelendirme (inanmanın faydası) ayrılır."
    ],
    ambiguityNotesTr: "Bir iddianın gerekçeli olması, kesin olarak doğru olduğu anlamına gelmez.",
    openQuestionsTr: [
      "Gerekçelendirme zinciri sonsuza mı gider, yoksa temel inançlarda mı durur?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "skepticism",
    labelTr: "Kuşkuculuk (Septisizm)",
    labelEn: "Skepticism",
    alternativeTerms: ["kuşku", "şüphe", "şüphecilik", "septisizm", "yöntemsel kuşku"],
    definitionTr: "Kesin bilgi iddialarını sorgulayan, kanıt yetersizliğinde yargıyı askıya almayı veya bilgi temellerini sınamayı savunan felsefi tutum.",
    domain: "epistemology",
    relatedConcepts: ["certainty", "knowledge", "belief", "empiricism"],
    sourceReferences: ["src_descartes_meditations", "src_hume_enquiry", "src_plato_apology"],
    conceptualDistinctions: [
      "Yöntemsel kuşku (Descartes'ta kesinliğe ulaşmak için araç) ile radikal veya akademik kuşkuculuk farklıdır."
    ],
    ambiguityNotesTr: "Felsefi kuşkuculuk, her şeyi reddeden kör bir inkârcılık değil, gerekçe talebidir.",
    openQuestionsTr: [
      "Duyularımız bizi zaman zaman yanılttığına göre, dış dünyaya dair kesin bilgi mümkün müdür?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "certainty",
    labelTr: "Kesinlik",
    labelEn: "Certainty",
    alternativeTerms: ["kesin", "mutlak kesinlik", "şüphesizlik", "apaçıklık"],
    definitionTr: "Bir inancın ya da önermenin hiçbir makul kuşkuya yer bırakmayacak derecede sağlam veya psikolojik olarak tartışmasız görülmesi durumu.",
    domain: "epistemology",
    relatedConcepts: ["skepticism", "knowledge", "rationalism", "truth"],
    sourceReferences: ["src_descartes_meditations", "src_hume_enquiry"],
    conceptualDistinctions: [
      "Psikolojik kesinlik (öznel emin olma hissi) ile epistemik kesinlik (yanılma olasılığının nesnel yokluğu) karıştırılmamalıdır."
    ],
    ambiguityNotesTr: "Güçlü bir eminlik duygusu, epistemik kesinliğin kanıtı değildir.",
    openQuestionsTr: [
      "Bilgi için mutlak kesinlik şart mıdır, yoksa yanılabilir ama güçlü gerekçe yeterli midir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "rationalism",
    labelTr: "Akılcılık (Rasyonalizm)",
    labelEn: "Rationalism",
    alternativeTerms: ["rasyonalizm", "akıl", "apriori", "a priori", "ussalcılık"],
    definitionTr: "Temel ve zorunlu bilgilerin birincil kaynağını duyusal deneyimden ziyade akıl ve a priori kavrayışta gören epistemolojik yaklaşım.",
    domain: "epistemology",
    relatedConcepts: ["empiricism", "knowledge", "certainty", "justification", "substance"],
    sourceReferences: ["src_descartes_meditations", "src_spinoza_ethics"],
    conceptualDistinctions: [
      "Epistemolojik akılcılık, deneyimi tamamen yok saymak değil; zorunlu ilkelerin salt deneyimle temellendirilemeyeceğini savunmaktır."
    ],
    ambiguityNotesTr: "Günlük dilde 'mantıklı davranmak' anlamında kullanılan akılcılıktan daha spesifik bir epistemoloji tezidir.",
    openQuestionsTr: [
      "Deneyimden tamamen bağımsız olarak gerçeklik hakkında yeni bilgi üretebilir miyiz?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "empiricism",
    labelTr: "Deneyimcilik (Ampirizm)",
    labelEn: "Empiricism",
    alternativeTerms: ["ampirizm", "deneyim", "gözlem", "duyu", "a posteriori"],
    definitionTr: "Dünya hakkındaki tüm substantif bilgilerin kökenini ve nihai sınama ölçütünü duyusal deneyim ve gözlemde gören epistemolojik yaklaşım.",
    domain: "epistemology",
    relatedConcepts: ["rationalism", "knowledge", "causality", "skepticism", "justification"],
    sourceReferences: ["src_hume_enquiry", "src_hume_treatise"],
    conceptualDistinctions: [
      "Kavram deneyimciliği (tüm kavramlar deneyimden doğar) ile gerekçelendirme deneyimciliği (bilgi deneyimle doğrulanır) ayrılır."
    ],
    ambiguityNotesTr: "Ampirizm bilimsel yöntemle yakın ilişkilidir ancak felsefi bir bilgi teorisi olarak tümevarım sorunuyla yüzleşir.",
    openQuestionsTr: [
      "Geçmiş gözlemlerin gelecekte de geçerli olacağını yalnızca deneyime dayanarak kanıtlayabilir miyiz?"
    ],
    version: "7.0.0"
  },

  // ==================== ETHICS (10) ====================
  {
    conceptId: "virtue",
    labelTr: "Erdem",
    labelEn: "Virtue",
    alternativeTerms: ["arete", "erdem etiği", "karakter", "phronesis", "ölçülülük", "cesaret", "bilgelik"],
    definitionTr: "İyi ve yetkin bir insan yaşamını (eudaimonia) mümkün kılan, alışkanlık ve pratik bilgelikle gelişen yerleşik karakter mükemmelliği.",
    domain: "ethics",
    relatedConcepts: ["justice", "honesty", "responsibility", "duty", "meaning"],
    sourceReferences: ["src_aristotle_nicomachean", "src_epictetus_enchiridion", "src_marcus_meditations"],
    conceptualDistinctions: [
      "Erdem etiği eylemin tekil kuralından veya sonucundan çok failin karakter bütünlüğüne odaklanır."
    ],
    ambiguityNotesTr: "Aristotelesçi erdem (iki uç arasında ölçülü orta) ile Stoacı erdem (tek gerçek iyi) arasında önemli farklar vardır.",
    openQuestionsTr: [
      "Erdem öğretilebilir bir bilgi midir, yoksa yalnızca pratikle kazanılan bir karakter alışkanlığı mıdır?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "duty",
    labelTr: "Ödev",
    labelEn: "Duty",
    alternativeTerms: ["ödev etiği", "deontoloji", "koşulsuz buyruk", "kategorik emperatif", "görev"],
    definitionTr: "Sonuçlardan veya kişisel eğilimlerden bağımsız olarak ahlak yasasına saygı gereği yerine getirilmesi gereken bağlayıcı ahlaki yükümlülük.",
    domain: "ethics",
    relatedConcepts: ["moral_obligation", "intention", "consequences", "autonomy", "honesty"],
    sourceReferences: ["src_kant_groundwork", "src_kant_cpr"],
    conceptualDistinctions: [
      "Ödeve uygun davranmak (dışsal uyum) ile ödevden dolayı davranmak (ahlaki güdü) Kant etiğinde keskin biçimde ayrılır."
    ],
    ambiguityNotesTr: "Toplumsal veya hukuki görevler ile ahlaki ödev her zaman örtüşmez.",
    openQuestionsTr: [
      "İki temel ödev (örneğin dürüstlük ve yaşamı koruma) çatıştığında hangisi öncelik kazanır?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "consequences",
    labelTr: "Sonuçlar (Sonuççuluk)",
    labelEn: "Consequences",
    alternativeTerms: ["sonuç", "sonuççuluk", "faydacılık", "utilitaryanizm", "fayda", "yarar"],
    definitionTr: "Bir eylemin ahlaki doğruluğunu veya yanlışlığını yalnızca ya da öncelikle doğurduğu iyi ve kötü sonuçlar üzerinden değerlendiren etik çerçeve.",
    domain: "ethics",
    relatedConcepts: ["harm", "duty", "intention", "justice", "moral_obligation"],
    sourceReferences: ["src_bentham_principles", "src_mill_utilitarianism"],
    conceptualDistinctions: [
      "Eylem faydacılığı (her tekil eylemin sonucu) ile kural faydacılığı (genel kuralların uzun vadeli sonucu) farklıdır."
    ],
    ambiguityNotesTr: "Sonuççuluk bencil çıkar gözetmek değildir; klasik faydacılık herkesin refahını eşit ağırlıkla hesaba katar.",
    openQuestionsTr: [
      "Çoğunluğun büyük faydası için bir masumun temel hakkı feda edilebilir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "intention",
    labelTr: "Niyet",
    labelEn: "Intention",
    alternativeTerms: ["amaç", "kasıt", "iyi istenç", "güdü", "maksat"],
    definitionTr: "Failin bir eylemi gerçekleştirirken yöneldiği bilinçli amaç ve ilke; özellikle deontolojik ve erdem temelli etiklerde ahlaki değerin çekirdeği sayılır.",
    domain: "ethics",
    relatedConcepts: ["duty", "consequences", "responsibility", "autonomy"],
    sourceReferences: ["src_kant_groundwork", "src_aristotle_nicomachean"],
    conceptualDistinctions: [
      "İyi niyetle yapılan ama öngörülebilir ağır zarar doğuran bir eylemde niyet ile sorumluluk arasındaki sınır tartışmalıdır."
    ],
    ambiguityNotesTr: "Kasıtlı sonuç ile öngörülen ama amaçlanmayan yan etki etik analizde sıkça ayrılır.",
    openQuestionsTr: [
      "Kötü niyetle yapılmış ama tesadüfen çok iyi sonuç vermiş bir eylem ahlaken değerli midir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "responsibility",
    labelTr: "Sorumluluk",
    labelEn: "Responsibility",
    alternativeTerms: ["ahlaki sorumluluk", "mesuliyet", "hesap verebilirlik", "sorumlu"],
    definitionTr: "Bir failin bilinçli seçimleri, eylemleri ve bunların sonuçları bakımından ahlaki veya toplumsal olarak hesap verebilir konumda olması.",
    domain: "ethics",
    relatedConcepts: ["free_will", "determinism", "compatibilism", "collective_responsibility", "choice"],
    sourceReferences: ["src_aristotle_nicomachean", "src_sartre_existentialism", "src_arendt_eichmann"],
    conceptualDistinctions: [
      "Nedensel sorumluluk (bir olaya yol açmak) ile ahlaki sorumluluk (övgü veya kınamaya layık olmak) aynı değildir.",
      "Bireysel sorumluluk ile kolektif/siyasal sorumluluk (Arendt) birbirinden ayrılır."
    ],
    ambiguityNotesTr: "Zorlama veya makul bilgisizlik altında sorumluluğun sınırı etik felsefesinin temel tartışmalarındandır.",
    openQuestionsTr: [
      "Seçimlerimiz geçmiş koşullar tarafından şekilleniyorsa ahlaki sorumluluğun sınırı nerededir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "harm",
    labelTr: "Zarar",
    labelEn: "Harm",
    alternativeTerms: ["zarar vermek", "zararı önleme", "acı", "incitme"],
    definitionTr: "Bir kişinin temel çıkarlarına, bedensel veya ruhsal bütünlüğüne ya da özerkliğine yönelen olumsuz etki.",
    domain: "ethics",
    relatedConcepts: ["harm_principle", "consequences", "liberty", "justice", "honesty"],
    sourceReferences: ["src_mill_on_liberty", "src_mill_utilitarianism", "src_bentham_principles"],
    conceptualDistinctions: [
      "Mill'in çerçevesinde gerçek hak/çıkar zararı ile salt rahatsızlık veya beğenmeme duygusu birbirinden ayrılır."
    ],
    ambiguityNotesTr: "Hangi eylemlerin 'başkasına zarar' kapsamına girdiği siyasal ve etik açıdan tartışmalıdır.",
    openQuestionsTr: [
      "Bir kişinin yalnızca kendisine zarar veren eylemlerine toplum müdahale etmeli midir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "justice",
    labelTr: "Adalet",
    labelEn: "Justice",
    alternativeTerms: ["hakkaniyet", "adil", "dike", "dağıtıcı adalet", "düzeltici adalet"],
    definitionTr: "Hakların, yükümlülüklerin, kaynakların ve cezaların hakkaniyetli, tutarlı ve keyfilikten uzak biçimde paylaştırılması ilkesi.",
    domain: "ethics",
    relatedConcepts: ["equality", "rights", "virtue", "social_contract", "authority"],
    sourceReferences: ["src_plato_republic", "src_aristotle_nicomachean", "src_mill_utilitarianism", "src_farabi_virtuous_city"],
    conceptualDistinctions: [
      "Dağıtıcı adalet (payların bölüşümü) ile düzeltici adalet (zararın giderilmesi) Aristoteles'ten beri ayrılır.",
      "Adalet her zaman mekanik eşitlik anlamına gelmez; hak ediş, ihtiyaç veya temel hak ölçütleri çatışabilir."
    ],
    ambiguityNotesTr: "Hukuki yasallık ile ahlaki adalet her zaman örtüşmez.",
    openQuestionsTr: [
      "Adalet herkesin eşit pay alması mıdır, yoksa farklı ihtiyaç ve katkılara göre orantılı pay mıdır?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "moral_obligation",
    labelTr: "Ahlaki Yükümlülük",
    labelEn: "Moral Obligation",
    alternativeTerms: ["yükümlülük", "zorunluluk", "gereklilik", "ahlaki gereklilik"],
    definitionTr: "Bir failin ahlaki ölçütler gereği yapması gereken veya yapmaktan kaçınması gereken eylem bağlayıcılığı.",
    domain: "ethics",
    relatedConcepts: ["duty", "consequences", "responsibility", "rights"],
    sourceReferences: ["src_kant_groundwork", "src_hume_treatise", "src_mill_utilitarianism"],
    conceptualDistinctions: [
      "Olgusal olan ('olan' / is) ile normatif yükümlülük ('olması gereken' / ought) arasındaki geçiş Hume tarafından sorgulanmıştır."
    ],
    ambiguityNotesTr: "İzin verilen (permissible) ile zorunlu (obligatory) olanı ayırmak deontik analiz için zorunludur.",
    openQuestionsTr: [
      "Olgusal gerçeklerden doğrudan bir ahlaki yükümlülük türetilebilir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "moral_relativism",
    labelTr: "Ahlaki Görecelik",
    labelEn: "Moral Relativism",
    alternativeTerms: ["görecelik", "rölativizm", "kültürel görecelik", "öznelcilik"],
    definitionTr: "Ahlaki doğruluğun evrensel ve nesnel değil, kültürel, tarihsel veya bireysel çerçevelere göre değiştiğini savunan meta-etik konum.",
    domain: "ethics",
    relatedConcepts: ["truth", "duty", "justice", "moral_obligation"],
    sourceReferences: ["src_nietzsche_genealogy", "src_kant_groundwork", "src_sep_ethics"],
    conceptualDistinctions: [
      "Betimleyici görecelik (toplumların farklı değerlere sahip olduğu olgusu) ile normatif görecelik (hiçbir evrensel ahlaki ölçüt olmadığı tezi) farklıdır."
    ],
    ambiguityNotesTr: "Farklı kültürlere hoşgörü göstermek, ahlaki göreceliği zorunlu olarak kabul etmeyi gerektirmez.",
    openQuestionsTr: [
      "Ahlak tamamen kültürel uzlaşıma bağlıysa, bir kültür içindeki adaletsizlik nasıl eleştirilebilir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "honesty",
    labelTr: "Dürüstlük",
    labelEn: "Honesty",
    alternativeTerms: ["doğru sözlülük", "yalan", "güven", "samimiyet"],
    definitionTr: "Bildiklerini ve niyetlerini aldatma amacı gütmeden aktarma erdemi veya ilkesi; mutlak ödev ile istisna/zarar dengesinin klasik sınama alanıdır.",
    domain: "ethics",
    relatedConcepts: ["duty", "truth", "harm", "virtue", "consequences"],
    sourceReferences: ["src_kant_groundwork", "src_aristotle_nicomachean", "src_mill_utilitarianism"],
    conceptualDistinctions: [
      "Koşulsuz doğru sözlülük (Kant) ile zarar önleme amaçlı istisna yaklaşımı etik literatürde karşı karşıya gelir."
    ],
    ambiguityNotesTr: "Dürüstlük her düşünceyi filtrelemeden söylemek değil, aldatmamak ve güveni zedelememektir.",
    openQuestionsTr: [
      "Bir başkasının hayatını korumak için yalan söylemek dürüstlük ilkesinin haklı bir istisnası mıdır?"
    ],
    version: "7.0.0"
  },

  // ==================== AGENCY (6) ====================
  {
    conceptId: "free_will",
    labelTr: "Özgür İrade",
    labelEn: "Free Will",
    alternativeTerms: ["irade özgürlüğü", "seçme özgürlüğü", "irade"],
    definitionTr: "Bir failin alternatif eylemler arasında kendi seçimiyle karar verebilme ve eylemlerinin kaynağı olabilme kapasitesi.",
    domain: "agency",
    relatedConcepts: ["determinism", "compatibilism", "incompatibilism", "autonomy", "responsibility", "choice"],
    sourceReferences: ["src_spinoza_ethics", "src_hume_enquiry", "src_sartre_being_nothingness", "src_sep_free_will"],
    conceptualDistinctions: [
      "Metafizik özgür irade (nedensellik karşısında seçim gücü), siyasal özgürlükten (devlet müdahalesinin yokluğu) ve ahlaki özerklikten (kendi ahlak yasasını koyma) farklıdır."
    ],
    ambiguityNotesTr: "Türkçede 'özgürlük' sözcüğü çoğu zaman siyasal özgürlük ile metafizik özgür iradeyi birbirine karıştırır.",
    openQuestionsTr: [
      "Başka türlü davranabilme olanağı olmadan gerçek bir özgür iradeden söz edilebilir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "determinism",
    labelTr: "Belirlenimcilik (Determinizm)",
    labelEn: "Determinism",
    alternativeTerms: ["determinizm", "belirlenimcilik", "nedensel belirlenim", "belirlenmişlik", "zorunluluk"],
    definitionTr: "Her olayın ve insan eyleminin önceki koşullar ve doğa yasaları tarafından zorunlu olarak belirlendiğini savunan metafizik tez.",
    domain: "agency",
    relatedConcepts: ["free_will", "compatibilism", "incompatibilism", "causality", "responsibility"],
    sourceReferences: ["src_spinoza_ethics", "src_hume_enquiry", "src_sep_free_will"],
    conceptualDistinctions: [
      "Nedensel belirlenimcilik ile kadercilik (fatalizm — ne yaparsan yap aynı sonucun kaçınılmaz olması) aynı şey değildir."
    ],
    ambiguityNotesTr: "Belirlenimcilik, insan seçimlerinin süreçte hiçbir etkisi olmadığı anlamına gelmez; seçimlerin kendisinin de nedenleri olduğunu ileri sürer.",
    openQuestionsTr: [
      "Davranışlarımızın tümü önceki nedenlerle açıklanabiliyorsa, övgü ve kınama anlamını yitirir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "compatibilism",
    labelTr: "Bağdaşırcılık (Kompatibilizm)",
    labelEn: "Compatibilism",
    alternativeTerms: ["kompatibilizm", "yumuşak determinizm", "uyumculuk"],
    definitionTr: "Nedensel belirlenimcilik doğru olsa bile özgür irade ve ahlaki sorumluluğun belirli bir anlamda var olabileceğini savunan felsefi yaklaşım.",
    domain: "agency",
    relatedConcepts: ["free_will", "determinism", "incompatibilism", "responsibility", "autonomy"],
    sourceReferences: ["src_hume_enquiry", "src_sep_free_will"],
    conceptualDistinctions: [
      "Bağdaşırcılık, zorlamadan (coercion) yoksun ve failin kendi değer/istekleriyle uyumlu eylemi özgür sayar; metafizik nedensizlik aramaz."
    ],
    ambiguityNotesTr: "Sert determinizm ve liberteryen özgür irade kuramlarının ikisinden de ayrılır.",
    openQuestionsTr: [
      "Dış zorlama olmadan ama kendi kontrolümüz dışındaki geçmiş nedenlerle şekillenen bir seçim gerçekten özgür müdür?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "incompatibilism",
    labelTr: "Bağdaşmazcılık (İnkompatibilizm)",
    labelEn: "Incompatibilism",
    alternativeTerms: ["inkompatibilizm", "sert determinizm", "liberteryen özgür irade"],
    definitionTr: "Nedensel belirlenimcilik ile özgür iradenin aynı anda doğru olamayacağını savunan konum (sert determinizm veya liberteryenizm biçiminde ayrılır).",
    domain: "agency",
    relatedConcepts: ["compatibilism", "free_will", "determinism", "responsibility"],
    sourceReferences: ["src_spinoza_ethics", "src_sep_free_will"],
    conceptualDistinctions: [
      "Bağdaşmazcılar tek bir görüşte birleşmez: sert deterministler özgür iradeyi reddederken, liberteryenler belirlenimciliği reddeder."
    ],
    ambiguityNotesTr: "Siyasal liberteryenizm ile metafizik özgür irade liberteryenizmi tamamen farklı kavramlardır.",
    openQuestionsTr: [
      "Özgürlük için nedensel zincirin kırılması şartsa, nedensiz bir seçim rastgelelikten nasıl ayırt edilir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "autonomy",
    labelTr: "Özerklik (Otonomi)",
    labelEn: "Autonomy",
    alternativeTerms: ["otonomi", "öz-yönetim", "kendi yasasını koyma", "bağımsızlık"],
    definitionTr: "Bireyin dış baskı ya da kör dürtüler yerine kendi akıl ve değerlendirmesiyle kendi ilkelerini belirleyebilme kapasitesi.",
    domain: "agency",
    relatedConcepts: ["free_will", "liberty", "duty", "responsibility", "authenticity"],
    sourceReferences: ["src_kant_groundwork", "src_mill_on_liberty", "src_epictetus_enchiridion"],
    conceptualDistinctions: [
      "Kantçı ahlaki özerklik (aklın evrensel yasasını kendi kendine koyması) ile bireysel siyasal serbestlik (canının istediğini yapmak) birbirinden ayrılır."
    ],
    ambiguityNotesTr: "Özerklik tam toplumsal yalıtılmışlık değil, gerekçeli öz-yönetim anlamına gelir.",
    openQuestionsTr: [
      "Toplumsal normlar içinde yetişmiş bir birey ne ölçüde gerçekten özerk olabilir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "choice",
    labelTr: "Seçim",
    labelEn: "Choice",
    alternativeTerms: ["tercih", "karar", "seçmek"],
    definitionTr: "Failin birden fazla olası eylem veya yönelim arasından birini bilinçli olarak benimsemesi edimi.",
    domain: "agency",
    relatedConcepts: ["free_will", "responsibility", "authenticity", "autonomy"],
    sourceReferences: ["src_aristotle_nicomachean", "src_sartre_existentialism"],
    conceptualDistinctions: [
      "Aristoteles'te bilinçli tercih (prohairesis), anlık arzu (epithymia) ve temenniden ayrılır."
    ],
    ambiguityNotesTr: "Seçim yapmamak da Sartre'a göre bir seçim biçimidir.",
    openQuestionsTr: [
      "Seçeneklerimiz çok kısıtlı olduğunda yaptığımız tercih ne ölçüde bize aittir?"
    ],
    version: "7.0.0"
  },

  // ==================== ONTOLOGY & METAPHYSICS (6) ====================
  {
    conceptId: "being",
    labelTr: "Varlık",
    labelEn: "Being",
    alternativeTerms: ["ontoloji", "varoluş", "var olma", "mevcudiyet"],
    definitionTr: "Var olanların en temel düzeyde ne anlama geldiğini, nasıl var olduğunu ve varlık kiplerini inceleyen ontolojik ana kavram.",
    domain: "ontology_metaphysics",
    relatedConcepts: ["reality", "substance", "human_existence", "identity"],
    sourceReferences: ["src_plato_republic", "src_spinoza_ethics", "src_sartre_being_nothingness"],
    conceptualDistinctions: [
      "Platon'da değişmez idealar (gerçek varlık) ile değişen duyusal dünya (oluş) ayrılır."
    ],
    ambiguityNotesTr: "Sartre'da kendinde-varlık (nesneler) ile kendisi-için-varlık (bilinç) keskin biçimde ayrılır.",
    openQuestionsTr: [
      "Değişen fenomenlerin ardında değişmez bir varlık temeli bulunmak zorunda mıdır?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "reality",
    labelTr: "Gerçeklik",
    labelEn: "Reality",
    alternativeTerms: ["gerçek", "hakiki", "dış dünya", "görünüş"],
    definitionTr: "Görünüş, yanılsama veya zihinsel tasarımlardan bağımsız olarak var olduğu tartışılan dünya ve olgular bütünü.",
    domain: "ontology_metaphysics",
    relatedConcepts: ["being", "truth", "consciousness", "skepticism"],
    sourceReferences: ["src_plato_republic", "src_descartes_meditations"],
    conceptualDistinctions: [
      "Görünüş ile gerçeklik arasındaki ayrım hem Platon'un Mağara Alegorisi'nde hem Descartes'ın Meditasyonları'nda merkezdedir."
    ],
    ambiguityNotesTr: "Algılanan gerçeklik ile zihinden bağımsız gerçeklik felsefede ayrı sorulardır.",
    openQuestionsTr: [
      "Duyularımızın sunduğu dünya gerçekliğin kendisi midir, yoksa yalnızca bir yorumu mudur?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "identity",
    labelTr: "Özdeşlik ve Kimlik",
    labelEn: "Identity",
    alternativeTerms: ["kimlik", "özdeşlik", "benlik", "kişisel kimlik"],
    definitionTr: "Bir varlığın veya kişinin zaman içindeki değişimlere rağmen aynı varlık/kişi olarak kalmasını belirleyen süreklilik ilkesi.",
    domain: "ontology_metaphysics",
    relatedConcepts: ["consciousness", "being", "authenticity", "human_existence"],
    sourceReferences: ["src_hume_treatise", "src_descartes_meditations"],
    conceptualDistinctions: [
      "Sayısal özdeşlik (aynı tekil varlık olmak) ile niteliksel benzerlik (aynı özellikleri taşımak) ayrılır."
    ],
    ambiguityNotesTr: "Hume değişmez bir 'ben' tözü yerine algılar demeti görüşünü öne sürer.",
    openQuestionsTr: [
      "Düşüncelerimiz ve bedenimiz sürekli değişiyorsa bizi zaman içinde aynı kişi yapan nedir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "consciousness",
    labelTr: "Bilinç",
    labelEn: "Consciousness",
    alternativeTerms: ["zihin", "öznel deneyim", "farkındalık", "cogito"],
    definitionTr: "Öznenin kendi zihinsel durumlarının, algılarının ve dış dünyanın birinci tekil şahıs perspektifinden farkında olması.",
    domain: "ontology_metaphysics",
    relatedConcepts: ["identity", "reality", "being", "human_existence", "free_will"],
    sourceReferences: ["src_descartes_meditations", "src_sartre_being_nothingness"],
    conceptualDistinctions: [
      "Descartes'ta düşünen töz (res cogitans) bedensel tözden ayrılırken, Spinoza zihin ve bedeni tek tözün iki niteliği olarak görür."
    ],
    ambiguityNotesTr: "Bilinç ile zekâ veya bilgi işleme kapasitesi özdeş değildir.",
    openQuestionsTr: [
      "Öznel bilinç deneyimi yalnızca fiziksel süreçlere indirgenerek tam olarak açıklanabilir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "causality",
    labelTr: "Nedensellik",
    labelEn: "Causality",
    alternativeTerms: ["neden", "sebep-sonuç", "illiyet", "nedensel bağ"],
    definitionTr: "Bir olayın veya durumun başka bir olayı ya da durumu ortaya çıkarması veya belirlemesi ilişkisi.",
    domain: "ontology_metaphysics",
    relatedConcepts: ["determinism", "empiricism", "free_will", "substance"],
    sourceReferences: ["src_hume_enquiry", "src_spinoza_ethics"],
    conceptualDistinctions: [
      "Hume'a göre deneyimde gözlemlediğimiz şey 'zorunlu bağ' değil, sürekli ardışıklıktır (constant conjunction)."
    ],
    ambiguityNotesTr: "Korelasyon veya zamansal öncelik tek başına nedensellik anlamına gelmez.",
    openQuestionsTr: [
      "Nedensellik doğada nesnel olarak bulunan zorunlu bir bağ mıdır, yoksa zihnimizin alışkanlığa dayalı bir çıkarımı mıdır?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "substance",
    labelTr: "Töz",
    labelEn: "Substance",
    alternativeTerms: ["cevher", "öz", "temel varlık"],
    definitionTr: "Var olmak için başka bir şeye bağımlı olmayan, niteliklerin taşıyıcısı sayılan temel metafizik varlık kategorisi.",
    domain: "ontology_metaphysics",
    relatedConcepts: ["being", "reality", "causality", "rationalism"],
    sourceReferences: ["src_spinoza_ethics", "src_descartes_meditations"],
    conceptualDistinctions: [
      "Descartes zihin ve madde ikiciliğini savunurken, Spinoza tek ve sonsuz bir töz (Tanrı ya da Doğa) anlayışını geliştirir."
    ],
    ambiguityNotesTr: "Günlük dildeki 'madde' anlamından daha geniş bir metafizik kavramdır.",
    openQuestionsTr: [
      "Niteliklerinden soyutlandığında geriye bağımsız bir töz kalır mı?"
    ],
    version: "7.0.0"
  },

  // ==================== SOCIAL & POLITICAL PHILOSOPHY (8) ====================
  {
    conceptId: "liberty",
    labelTr: "Özgürlük (Siyasal ve Bireysel)",
    labelEn: "Liberty",
    alternativeTerms: ["hürriyet", "bireysel özgürlük", "siyasal özgürlük", "ifade özgürlüğü"],
    definitionTr: "Bireyin devletin, toplumun veya başkalarının keyfi müdahalesi olmadan düşünebilme, ifade edebilme ve yaşayabilme alanı.",
    domain: "social_political",
    relatedConcepts: ["harm_principle", "equality", "rights", "authority", "autonomy", "free_will"],
    sourceReferences: ["src_mill_on_liberty", "src_arendt_human_condition"],
    conceptualDistinctions: [
      "Siyasal özgürlük (liberty), metafizik özgür iradeden (free will) ve Kantçı ahlaki özerklikten (autonomy) farklıdır.",
      "Engellenmeme olarak negatif özgürlük ile kamusal katılım ve öz-yönetim olarak pozitif özgürlük ayrılır."
    ],
    ambiguityNotesTr: "Türkçede 'özgürlük' kelimesi hem siyasal hak alanını hem de irade özgürlüğünü karşılar; bağlama göre ayrılmalıdır.",
    openQuestionsTr: [
      "Bireysel özgürlüğün meşru sınırı yalnızca başkasına zarar verilmesiyle mi çizilmelidir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "harm_principle",
    labelTr: "Zarar İlkesi",
    labelEn: "Harm Principle",
    alternativeTerms: ["zarar prensibi", "mill zarar ilkesi"],
    definitionTr: "John Stuart Mill'in, uygar bir toplumda bir bireyin özgürlüğüne meşru olarak yalnızca başkalarına zarar vermesini önlemek amacıyla müdahale edilebileceğini savunan ilkesi.",
    domain: "social_political",
    relatedConcepts: ["liberty", "harm", "authority", "rights"],
    sourceReferences: ["src_mill_on_liberty"],
    conceptualDistinctions: [
      "Zarar ilkesi, kişinin kendi iyiliği için zorla müdahale edilmesini (paternalizm) reddeder."
    ],
    ambiguityNotesTr: "Dolaylı toplumsal zararların bu ilke kapsamına girip girmediği tartışmalıdır.",
    openQuestionsTr: [
      "Devlet, bireyi kendisine zarar verecek kararlarından korumak için özgürlüğünü sınırlayabilir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "equality",
    labelTr: "Eşitlik",
    labelEn: "Equality",
    alternativeTerms: ["eşit", "fırsat eşitliği", "hak eşitliği"],
    definitionTr: "İnsanların ahlaki değer, temel haklar, yasa önündeki konum veya toplumsal fırsatlar bakımından eşdeğer statüye sahip olması ilkesi.",
    domain: "social_political",
    relatedConcepts: ["justice", "liberty", "rights", "social_contract"],
    sourceReferences: ["src_aristotle_politics", "src_mill_utilitarianism", "src_farabi_virtuous_city"],
    conceptualDistinctions: [
      "Yasa önünde eşitlik, fırsat eşitliği ve sonuç eşitliği birbirinden farklı normatif taleplerdir."
    ],
    ambiguityNotesTr: "Eşitlik her durumda aynılık (uniformity) anlamına gelmez.",
    openQuestionsTr: [
      "Özgürlük ve eşitlik çatıştığında adil bir toplum hangisine öncelik vermelidir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "rights",
    labelTr: "Haklar",
    labelEn: "Rights",
    alternativeTerms: ["hak", "insan hakları", "temel haklar", "bireysel hak"],
    definitionTr: "Bireylerin veya grupların başkalarına ve devlete karşı ileri sürebileceği, korunması gereken meşru ahlaki veya hukuki yetki ve dokunulmazlıklar.",
    domain: "social_political",
    relatedConcepts: ["liberty", "justice", "equality", "moral_obligation", "authority"],
    sourceReferences: ["src_mill_utilitarianism", "src_kant_groundwork", "src_arendt_human_condition"],
    conceptualDistinctions: [
      "Ahlaki/doğal haklar ile pozitif hukukça tanınan yasal haklar her zaman örtüşmez."
    ],
    ambiguityNotesTr: "Bir hakkın varlığı genellikle başka aktörler üzerinde karşılık gelen bir yükümlülük doğurur.",
    openQuestionsTr: [
      "Temel haklar toplumsal faydanın üzerinde dokunulmaz bir sınır mıdır, yoksa faydanın bir türevi midir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "authority",
    labelTr: "Otorite",
    labelEn: "Authority",
    alternativeTerms: ["yetke", "siyasal otorite", "meşruiyet", "itaat"],
    definitionTr: "Kurallar koyma, karar alma ve itaat bekleme konusunda meşruiyet iddiası taşıyan siyasal veya kurumsal yetki.",
    domain: "social_political",
    relatedConcepts: ["liberty", "social_contract", "justice", "collective_responsibility"],
    sourceReferences: ["src_plato_republic", "src_arendt_eichmann", "src_mill_on_liberty"],
    conceptualDistinctions: [
      "Meşru otorite ile salt zor kullanma gücü (coercive power) siyaset felsefesinde keskin biçimde ayrılır."
    ],
    ambiguityNotesTr: "Epistemik otorite (alan uzmanlığı) ile siyasal otorite karıştırılmamalıdır.",
    openQuestionsTr: [
      "Adaletsiz bir yasa karşısında otoriteye itaat yükümlülüğü ortadan kalkar mı?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "social_contract",
    labelTr: "Toplum Sözleşmesi",
    labelEn: "Social Contract",
    alternativeTerms: ["toplumsal sözleşme", "sözleşmecilik", "ortak uzlaşı"],
    definitionTr: "Siyasal otoritenin ve ortak kuralların meşruiyetini bireyler arasındaki rasyonel veya varsayımsal bir anlaşmaya dayandıran yaklaşım.",
    domain: "social_political",
    relatedConcepts: ["authority", "justice", "rights", "liberty", "equality"],
    sourceReferences: ["src_plato_republic", "src_farabi_virtuous_city", "src_sep_political"],
    conceptualDistinctions: [
      "Toplum sözleşmesi tarihsel bir belge değil, meşruiyeti sınayan normatif bir düşünce modelidir."
    ],
    ambiguityNotesTr: "Farklı filozoflar sözleşmenin içeriği ve devletin sınırları konusunda çok farklı sonuçlara ulaşır.",
    openQuestionsTr: [
      "Açıkça imzalamadığımız bir toplumsal düzenin kuralları bizi hangi gerekçeyle bağlar?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "collective_responsibility",
    labelTr: "Kolektif ve Kamusal Sorumluluk",
    labelEn: "Collective Responsibility",
    alternativeTerms: ["toplumsal sorumluluk", "kamusal sorumluluk", "ortak sorumluluk"],
    definitionTr: "Bir siyasal topluluğun, kurumun veya grubun ortak eylemlerinden doğan siyasal ve kamusal hesap verebilirlik; Arendt'te kişisel ahlaki suçluluktan ayrılır.",
    domain: "social_political",
    relatedConcepts: ["responsibility", "authority", "public_sphere", "justice"],
    sourceReferences: ["src_arendt_eichmann", "src_arendt_human_condition"],
    conceptualDistinctions: [
      "Arendt, bireysel suçluluk (guilt — yalnızca failin kendi eylemine bağlı) ile kolektif siyasal sorumluluğu ayırır."
    ],
    ambiguityNotesTr: "Kolektif sorumluluk, bireysel muhakeme sorumluluğunu ortadan kaldırmaz.",
    openQuestionsTr: [
      "Bir kurumun parçası olarak alınan kararlarda bireysel sorumluluk nerede başlar ve biter?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "public_sphere",
    labelTr: "Kamusal Alan",
    labelEn: "Public Sphere",
    alternativeTerms: ["kamusal tartışma", "polis", "siyasal alan"],
    definitionTr: "Eşit yurttaşların konuşma ve eylem yoluyla ortak dünyayı tartıştığı, çoğulluğun göründüğü ortak siyasal mekân.",
    domain: "social_political",
    relatedConcepts: ["liberty", "collective_responsibility", "justice", "authority"],
    sourceReferences: ["src_arendt_human_condition", "src_aristotle_politics"],
    conceptualDistinctions: [
      "Arendt'te kamusal eylem alanı (polis), özel hane ekonomisi (oikos) alanından ayrılır."
    ],
    ambiguityNotesTr: "Kamusal alan yalnızca devlet kurumları değil, özgür yurttaş tartışmasıdır.",
    openQuestionsTr: [
      "Farklı görüşlerin karşılaşmadığı bir toplumda gerçek bir kamusal alan var olabilir mi?"
    ],
    version: "7.0.0"
  },

  // ==================== EXISTENTIAL PHILOSOPHY (6) ====================
  {
    conceptId: "meaning",
    labelTr: "Anlam",
    labelEn: "Meaning",
    alternativeTerms: ["hayatın anlamı", "varoluşsal anlam", "amaç", "değer"],
    definitionTr: "İnsan yaşamının amaç, değer ve yönelim bakımından nasıl kavranabileceği veya kurulabileceğine ilişkin varoluşsal soru.",
    domain: "existential",
    relatedConcepts: ["human_existence", "authenticity", "absurdity", "mortality", "virtue"],
    sourceReferences: ["src_sartre_existentialism", "src_nietzsche_bge", "src_epicurus_menoeceus", "src_marcus_meditations"],
    conceptualDistinctions: [
      "Verili/nesnel anlam (keşfedilen) ile kurulan/öznel anlam (seçim ve değer yaratımıyla oluşturulan) arasında temel bir ayrım vardır."
    ],
    ambiguityNotesTr: "Dilsel anlam (semantik) ile varoluşsal yaşam anlamı ayrı felsefi alanlardır.",
    openQuestionsTr: [
      "Yaşamın anlamı önceden keşfedilmeyi bekleyen bir şey midir, yoksa insanın eylemleriyle kurduğu bir değer midir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "authenticity",
    labelTr: "Otantiklik (Özgünlük)",
    labelEn: "Authenticity",
    alternativeTerms: ["özgünlük", "kendisi olmak", "otantik", "samimi varoluş"],
    definitionTr: "Kişinin toplumsal kalıpların veya kendi kendini kandırmanın arkasına saklanmadan, kendi özgürlüğünü ve sorumluluğunu üstlenerek yaşaması.",
    domain: "existential",
    relatedConcepts: ["bad_faith", "human_existence", "choice", "autonomy", "meaning"],
    sourceReferences: ["src_sartre_being_nothingness", "src_sartre_existentialism", "src_nietzsche_bge"],
    conceptualDistinctions: [
      "Otantiklik her dürtüye kapılmak değil, seçimlerinin sorumluluğunu bilinçli olarak üstlenmektir."
    ],
    ambiguityNotesTr: "Otantiklik bireysel sorumluluk vurgusu taşır; başkalarına karşı kayıtsızlık anlamına gelmez.",
    openQuestionsTr: [
      "Toplumsal rollerin tamamen dışına çıkmadan otantik bir yaşam mümkün müdür?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "bad_faith",
    labelTr: "Kendini Kandırma (Mauvaise Foi)",
    labelEn: "Bad Faith",
    alternativeTerms: ["mauvaise foi", "kötü niyetli kaçış", "özgürlükten kaçış"],
    definitionTr: "Sartre'ın, insanın kendi seçim özgürlüğünü ve sorumluluğunu reddederek kendini sabit bir role veya dış koşullara mahkûm gibi göstermesi için kullandığı kavram.",
    domain: "existential",
    relatedConcepts: ["authenticity", "free_will", "responsibility", "human_existence"],
    sourceReferences: ["src_sartre_being_nothingness"],
    conceptualDistinctions: [
      "Sartre'daki 'mauvaise foi' günlük dildeki başkasına kötülük isteme anlamından farklı olarak, kişinin kendine karşı özgürlük inkârıdır."
    ],
    ambiguityNotesTr: "Türkçeye bazen 'kötü niyet' diye çevrilse de etikteki 'kötü niyet' (malice) ile karıştırılmamalıdır.",
    openQuestionsTr: [
      "Koşulların kısıtlayıcılığını kabul etmek ile sorumluluktan kaçmak arasındaki çizgi nerededir?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "absurdity",
    labelTr: "Saçma (Absürt)",
    labelEn: "Absurdity",
    alternativeTerms: ["absürt", "anlamsızlık gerilimi", "varoluşsal gerilim"],
    definitionTr: "İnsanın tutarlı, bütüncül bir anlam arayışı ile dünyanın bu arayışa kendiliğinden yanıt vermeyen sessizliği arasındaki varoluşsal gerilim.",
    domain: "existential",
    relatedConcepts: ["meaning", "human_existence", "mortality", "authenticity"],
    sourceReferences: ["src_sartre_existentialism", "src_nietzsche_bge"],
    conceptualDistinctions: [
      "Felsefi absürt, mantıksal çelişki (reductio ad absurdum) değil, varoluşsal anlam gerilimidir."
    ],
    ambiguityNotesTr: "Günlük dildeki 'gülünç' veya 'mantıksız' kullanımından ayrılır.",
    openQuestionsTr: [
      "Nihai bir kozmik anlam olmasa bile yaşam yine de değerli ve yaşanmaya değer kılınabilir mi?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "mortality",
    labelTr: "Ölümlülük",
    labelEn: "Mortality",
    alternativeTerms: ["ölüm", "sonluluk", "fani", "ölüm korkusu"],
    definitionTr: "İnsan yaşamının zamansal sonluluğu ve bu sonluluğun değer, korku, dinginlik ve seçim bilinci üzerindeki felsefi anlamı.",
    domain: "existential",
    relatedConcepts: ["meaning", "human_existence", "virtue", "absurdity"],
    sourceReferences: ["src_epicurus_menoeceus", "src_marcus_meditations", "src_plato_apology"],
    conceptualDistinctions: [
      "Epikuros ölümü duyumun yokluğu olduğu için korkulmaması gereken bir sınır sayarken, Stoacılar sonluluğu şimdiki anın sorumluluğunu hatırlatan bir ölçü olarak görür."
    ],
    ambiguityNotesTr: "Ölümlülük üzerine düşünmek karamsarlık değil, yaşamın önceliklerini netleştirme aracı olarak da ele alınır.",
    openQuestionsTr: [
      "Yaşamın sonlu olması onu anlamsız mı kılar, yoksa seçimlere asıl değerini veren şey sonluluk mudur?"
    ],
    version: "7.0.0"
  },
  {
    conceptId: "human_existence",
    labelTr: "İnsan Varoluşu",
    labelEn: "Human Existence",
    alternativeTerms: ["varoluş", "varoluşçuluk", "insan doğası", "özden önce varoluş"],
    definitionTr: "İnsanın dünyada bulunma biçimi, sabit bir doğaya mı sahip olduğu yoksa eylemleri ve seçimleriyle kendini mi tanımladığı sorusu.",
    domain: "existential",
    relatedConcepts: ["meaning", "authenticity", "free_will", "being", "choice"],
    sourceReferences: ["src_sartre_existentialism", "src_sartre_being_nothingness", "src_arendt_human_condition"],
    conceptualDistinctions: [
      "Sartre'ın 'varoluş özden önce gelir' tezi, insan için önceden sabitlenmiş bir amaç (telos) varsayan Aristotelesçi yaklaşımdan belirgin biçimde ayrılır."
    ],
    ambiguityNotesTr: "Biyolojik var olma ile bilinçli varoluş felsefede ayrı düzeylerde ele alınır.",
    openQuestionsTr: [
      "İnsan değişmez bir doğayla mı doğar, yoksa kim olduğunu yalnızca seçimleriyle mi belirler?"
    ],
    version: "7.0.0"
  }
]);

export const CONCEPT_BY_ID = Object.freeze(
  Object.fromEntries(PHILOSOPHICAL_CONCEPTS.map(c => [c.conceptId, c]))
);
