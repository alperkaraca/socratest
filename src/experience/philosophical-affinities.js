/**
 * Socratest Sprint 06 / Sprint 19 — Curated Global Philosophical Affinity & Dynamic Arena Engine
 *
 * §4.5 Concept Mention vs Philosophical Agreement:
 * Explicitly distinguishes `aligned`, `contrasting`, `topic_mention_only`, and `unknown`
 * stances so mentioning a concept (e.g., "özgürlük" or "ödev") while rejecting a philosopher's
 * core thesis is NEVER presented as philosophical agreement or permanent identity.
 *
 * Sprint 19: Expands the curated catalog to 27 verified thinkers across Ancient Greece/Rome,
 * Islamic Golden Age, East Asian philosophy, Enlightenment, 19th-century, and contemporary
 * thought, and adds `selectDynamicArenaPanel` for topic-grounded Filozoflar Arenası selection.
 */

export const PHILOSOPHER_PERSONA_CATALOG_VERSION = "persona-catalog-v1.0";

export const CURATED_PHILOSOPHERS = Object.freeze([
  {
    id: "kant",
    name: "Immanuel Kant",
    era: "18. yy · Ödev Etiği",
    tradition: "Deontolojik Etik",
    region: "europe_modern",
    concepts: ["dürüstlük", "niyet", "sorumluluk", "adalet"],
    contrastingRe: /(?:ödev\s+anlamsız|mutlak\s+(?:ilke|kural)\w*\s+(?:yok|yanlış|saçma)|niyet\s+önemli\s+değil|yalnızca\s+sonuç\s+önemlidir)/i,
    vector: { epistemology: 65, ethics: 90, agency: 60, ontology: 50, society: 35, meaning: 50 },
    curatedViewTr: "Kant, bir eylemin ahlaki değerini sonuçlarından çok, herkes için evrensel bir ilke olabilecek niyet ve ödev bilincinde arar; insan onurunun araçsallaştırılamayacağını savunur.",
    differenceCueTr: "Kant mutlak ödevlere ve koşulsuz ilkelere güçlü vurgu yaparken, istisnaları ve somut sonuçları ağırlıklı değerlendirmek onun katı çizgisinden ayrılabilir.",
    recommendedConceptTr: "Ödev etiği ve evrenselleştirilebilirlik ilkesi",
    arenaStanceTr: "Evrensel Yasa Sınavı",
    arenaChallengeTemplateTr: "“{topic}” konusunda benimsediğin ölçütün herkes için bağlayıcı bir evrensel yasaya dönüşmesini gerçekten isteyebilir misin? Eğer özel koşullar için istisna açıyorsan, o istisnanın sınırını ilke mi yoksa eğilim mi belirliyor?"
  },
  {
    id: "mill",
    name: "John Stuart Mill",
    era: "19. yy · Faydacılık",
    tradition: "Sonuççu Etik & Özgürlük",
    region: "europe_modern",
    concepts: ["sonuç", "zarar", "özgürlük", "toplum"],
    contrastingRe: /(?:sonuç\w*\s+(?:hiç|asla)?\s*önemli\s+değil|fayda\s+ölçüt\s+değil|faydacılık\s+yanlış)/i,
    vector: { epistemology: -50, ethics: -80, agency: 25, ontology: -35, society: 40, meaning: -20 },
    curatedViewTr: "Mill, eylemlerin insanlar üzerindeki sonuçlarını ve zararın önlenmesini merkeze alır; başkasına zarar vermediği sürece bireysel özgürlüğün korunması gerektiğini savunur.",
    differenceCueTr: "Mill'in sonuççu yaklaşımı toplam faydayı önceler; kişisel niyet veya ödev ilkesine verdiğin ağırlık, görüşlerinizin tamamen örtüşmediğini gösterebilir.",
    recommendedConceptTr: "Zarar ilkesi ve sonuççu ahlak",
    arenaStanceTr: "Zarar İlkesi ve Fayda",
    arenaChallengeTemplateTr: "“{topic}” meselesinde koyduğun sınır gerçekten somut bir zararı mı önlüyor, yoksa yalnızca çoğunluğun alışkanlığını mı koruyor? Bireysel özgürlüğü kısıtlarken hangi ölçülebilir sonuç adına bunu savunuyorsun?"
  },
  {
    id: "aristotle",
    name: "Aristoteles",
    era: "Antik Yunan · Erdem Etiği",
    tradition: "Erdem Etiği & Pratik Bilgelik",
    region: "ancient_med",
    concepts: ["sorumluluk", "adalet", "anlam", "dürüstlük", "toplum"],
    contrastingRe: /(?:erdem\s+anlamsız|ölçülülük\s+gereksiz)/i,
    vector: { epistemology: 5, ethics: 25, agency: 30, ontology: 35, society: 60, meaning: 45 },
    curatedViewTr: "Aristoteles, ahlaki kararları yalnızca katı kurallarla değil, somut koşulları tartan pratik bilgelik (phronesis) ve iki uç arasındaki ölçülü dengeyle açıklar.",
    differenceCueTr: "Aristoteles karakter alışkanlıklarını ve toplumsal yaşamı (polis) merkeze alır; bireysel özerklik veya kural temelli yaklaşımlar bu çerçeveden farklılaşabilir.",
    recommendedConceptTr: "Pratik bilgelik (phronesis) ve altın orta",
    arenaStanceTr: "Altın Orta (Phronesis)",
    arenaChallengeTemplateTr: "“{topic}” gibi somut meselelerde bilgelik, iki aşırı uç arasındaki ölçülü dengeyi pratikte kurabilmektir. Savunduğun bu çizginin günlük alışkanlıklara ve somut kararlara nasıl yansıyacağını da tartmalısın."
  },
  {
    id: "hannah_arendt",
    name: "Hannah Arendt",
    era: "20. yy · Siyaset Felsefesi",
    tradition: "Kamusal Sorumluluk & Yargı",
    region: "contemporary",
    concepts: ["sorumluluk", "özgürlük", "toplum", "adalet", "güvenlik"],
    contrastingRe: /(?:kör\s+itaat\s+doğrudur|bireyin\s+sorumluluğu\s+yoktur)/i,
    vector: { epistemology: 30, ethics: 55, agency: 55, ontology: -10, society: 65, meaning: -15 },
    curatedViewTr: "Arendt, bireyin kör itaatten kaçınarak kendi ahlaki yargı sorumluluğunu üstlenmesini ve özgür kamusal tartışma alanını korumasını vurgular.",
    differenceCueTr: "Arendt'in odak noktası öncelikle siyasal eylem ve kamusal alandır; kişisel etik ikilemlere bakışın daha farklı boyutlar içerebilir.",
    recommendedConceptTr: "Bireysel yargı ve kamusal sorumluluk",
    arenaStanceTr: "Kamusal Yargı Sorumluluğu",
    arenaChallengeTemplateTr: "“{topic}” karşısında aldığın tutum, ortak kamusal alanı güçlendiriyor mu yoksa insanları kendi yargısını devretmeye mi itiyor? Kurallara uymakla gerçekten düşünerek sorumluluk almak arasındaki sınırı nerede çiziyorsun?"
  },
  {
    id: "sartre",
    name: "Jean-Paul Sartre",
    era: "20. yy · Varoluşçuluk",
    tradition: "Varoluşçu Özgürlük",
    region: "contemporary",
    concepts: ["özgürlük", "sorumluluk", "anlam"],
    contrastingRe: /(?:özgür\s+irade\s+(?:yok|yanılsama|imk[aâ]nsız)|insan\s+(?:hiç\s+)?özgür\s+değil|her\s+şey\s+önceden\s+belirlenmiştir|kader\s+her\s+şeyi\s+belirler)/i,
    vector: { epistemology: 5, ethics: 10, agency: 90, ontology: -75, society: -55, meaning: -85 },
    curatedViewTr: "Sartre, insanın önceden belirlenmiş bir öze mahkûm olmadığını, kendi seçimleriyle kendini kurduğunu ve bu özgürlüğün kaçınılmaz bir sorumluluk doğurduğunu savunur.",
    differenceCueTr: "Sartre'ın radikal özgürlük vurgusu, toplumsal koşulların ve ortak ilkelerin belirleyiciliğine verdiğin ağırlıkla kısmen gerilim yaratabilir.",
    recommendedConceptTr: "Seçim özgürlüğü ve varoluşsal sorumluluk",
    arenaStanceTr: "Radikal Seçim ve Kötü İnanç",
    arenaChallengeTemplateTr: "“{topic}” konusunda koşulları veya başkalarının beklentilerini öne sürerken, kendi seçiminin sorumluluğundan kaçıyor olabilir misin? Hiçbir mazeretin arkasına sığınmadan bu tutumu tüm insanlık adına seçebilir misin?"
  },
  {
    id: "spinoza",
    name: "Baruch Spinoza",
    era: "17. yy · Rasyonalizm",
    tradition: "Akılcı Nedensellik",
    region: "europe_modern",
    concepts: ["bilgi", "özgürlük", "niyet"],
    contrastingRe: /(?:nedensellik\s+yoktur|mutlak\s+bağımsız\s+irade)/i,
    vector: { epistemology: 85, ethics: 30, agency: -75, ontology: 70, society: 25, meaning: 55 },
    curatedViewTr: "Spinoza, gerçek özgürlüğü nedenselliği reddetmekte değil, bizi yönlendiren nedenleri akılla kavramakta ve bilinçli hareket etmekte görür.",
    differenceCueTr: "Spinoza'nın güçlü belirlenimci çerçevesi, iradenin tam bağımsızlığını savunan yaklaşımlarla doğrudan uyuşmayabilir.",
    recommendedConceptTr: "Nedensellik ve akılla kavranan özgürlük",
    arenaStanceTr: "Nedenselliği Kavramak",
    arenaChallengeTemplateTr: "“{topic}” üzerine verdiğin yargının ardındaki gerçek nedenleri gerçekten biliyor musun, yoksa yalnızca alışkanlık ve duygulanımların etkisine özgür seçim adını mı veriyorsun? Nedenleri anlamadan kurulan tutum ne kadar özgürdür?"
  },
  {
    id: "hume",
    name: "David Hume",
    era: "18. yy · Ampirizm",
    tradition: "Deneyimcilik & Ahlaki Duygu",
    region: "europe_modern",
    concepts: ["bilgi", "güven", "zarar", "sonuç"],
    contrastingRe: /(?:deneyim\s+hiç\s+güvenilir\s+değil|bilgi\s+yalnızca\s+saf\s+akıldan\s+gelir)/i,
    vector: { epistemology: -80, ethics: -35, agency: -40, ontology: -55, society: 20, meaning: -35 },
    curatedViewTr: "Hume, bilginin deneyim ve gözlemden doğduğunu savunur; ahlaki yargılarda ise salt soyut aklın yanında insani empati ve duygudaşlığın belirleyici rolüne dikkat çeker.",
    differenceCueTr: "Hume'un kuşkucu deneyimciliği, evrensel ve değişmez ahlak yasaları arayan yaklaşımlardan belirgin biçimde ayrılır.",
    recommendedConceptTr: "Deneyimcilik ve ahlaki duygudaşlık",
    arenaStanceTr: "Olan-Olması Gereken Ayrımı",
    arenaChallengeTemplateTr: "“{topic}” hakkında gözlemlediğin durumdan doğrudan bir ahlaki zorunluluk çıkarırken aradaki boşluğu neyle dolduruyorsun? Bu yargı gerçekten saf aklın mı ürünü, yoksa insani duygudaşlık ve alışkanlığın mı?"
  },
  {
    id: "epictetus",
    name: "Epiktetos",
    era: "Antik Roma · Stoacılık",
    tradition: "Stoacı Öz-Yönetim",
    region: "ancient_med",
    concepts: ["sorumluluk", "özgürlük", "anlam", "niyet"],
    contrastingRe: /(?:kendi\s+tepkilerimizden\s+sorumlu\s+değiliz)/i,
    vector: { epistemology: 55, ethics: 55, agency: 35, ontology: 30, society: 40, meaning: 50 },
    curatedViewTr: "Epiktetos, dış olayları her zaman kontrol edemeyeceğimizi, ancak kendi yargılarımızdan, niyetlerimizden ve tepkilerimizden sorumlu olduğumuzu savunur.",
    differenceCueTr: "Stoacı dinginlik dış koşullara mesafe koymayı önerir; toplumsal adalet veya dış sonuçları değiştirme kaygın bu yaklaşımdan ayrışabilir.",
    recommendedConceptTr: "Kontrol alanı ayrımı ve Stoacı sorumluluk",
    arenaStanceTr: "Kontrol Alanı Ayrımı",
    arenaChallengeTemplateTr: "“{topic}” konusunda huzurunu ve ölçütünü senin elinde olmayan dış sonuçlara bağladığında, aslında kendi iç özgürlüğünü teslim etmiş olmuyor musun? Kontrol edebildiğin tek şey yargın ve niyetin değil midir?"
  },
  {
    id: "simone_weil",
    name: "Simone Weil",
    era: "20. yy · Dikkat Etiği",
    tradition: "Adalet ve Dikkat Etiği",
    region: "contemporary",
    concepts: ["adalet", "zarar", "sorumluluk", "güven"],
    contrastingRe: /(?:başkalarının\s+acısı\s+beni\s+ilgilendirmez)/i,
    vector: { epistemology: 25, ethics: 75, agency: 25, ontology: 55, society: 55, meaning: 65 },
    curatedViewTr: "Simone Weil, ahlaki sorumluluğu başkalarının kırılganlığına ve adalet ihtiyacına önyargısız bir dikkat yöneltmekle ilişkilendirir.",
    differenceCueTr: "Weil'in yoğun özveri ve ödev vurgusu, bireysel çıkar ve dengeyi önceleyen modern yaklaşımlarla farklılık gösterebilir.",
    recommendedConceptTr: "Adalet, ödev ve dikkat etiği",
    arenaStanceTr: "Kırılganlığa Dikkat",
    arenaChallengeTemplateTr: "“{topic}” çerçevesinde kurduğun denge, sesi en az duyulan ve en kırılgan olanın gerçek acısını gerçekten görüyor mu? Hakları sayarken ödev ve özen boyutunu fazla soyut bırakmıyor musun?"
  },
  {
    id: "montaigne",
    name: "Michel de Montaigne",
    era: "16. yy · Hümanist Kuşkuculuk",
    tradition: "Eleştirel Öz-Sorgulama",
    region: "europe_modern",
    concepts: ["bilgi", "dürüstlük", "anlam"],
    contrastingRe: /(?:kuşku\s+duymak\s+her\s+zaman\s+yanlıştır|her\s+şey\s+kesindir)/i,
    vector: { epistemology: -35, ethics: -5, agency: 10, ontology: -45, society: -15, meaning: -30 },
    curatedViewTr: "Montaigne, kesinlik iddialarına temkinli yaklaşmayı, insan düşüncesinin sınırlarını dürüstçe tanımayı ve kendini sürekli sorgulamayı önerir.",
    differenceCueTr: "Montaigne'in kuşkucu esnekliği, kesin ve bağlayıcı ahlaki ilkeler kurma arayışıyla gerilim oluşturabilir.",
    recommendedConceptTr: "Alçakgönüllü kuşku ve kendini tanıma",
    arenaStanceTr: "Ne Biliyorum? (Que sais-je?)",
    arenaChallengeTemplateTr: "“{topic}” üzerine bu kadar net bir çerçeve kurarken, kendi çağının ve alışkanlıklarının seni ne ölçüde biçimlendirdiğini hesaba kattın mı? Yarın fikrini değiştirecek bir deneyimle karşılaşırsan bu kesinlik ayakta kalır mı?"
  },
  {
    id: "farabi",
    name: "Farabi",
    era: "10. yy · Siyaset Felsefesi",
    tradition: "Erdemli Toplum & Akıl",
    region: "islamic_classical",
    concepts: ["toplum", "adalet", "güvenlik", "bilgi"],
    contrastingRe: /(?:toplumsal\s+düzen\s+gereksizdir)/i,
    vector: { epistemology: 65, ethics: 50, agency: 15, ontology: 65, society: 80, meaning: 70 },
    curatedViewTr: "Farabi, bireysel olgunluğun ve mutluluğun adil, bilgiye dayalı ve iş birliği içindeki bir toplumsal düzenle birlikte gelişebileceğini savunur.",
    differenceCueTr: "Farabi'nin uyumlu toplum ideali, bireysel özerkliği toplumun önüne koyan yaklaşımlarla farklı öncelikler taşır.",
    recommendedConceptTr: "Erdemli toplum ve ortak iyi",
    arenaStanceTr: "Erdemli Şehir (El-Medinetü'l-Fâzıla)",
    arenaChallengeTemplateTr: "“{topic}” meselesini yalnızca bireysel çıkar veya çatışma üzerinden okuduğunda, ortak iyiyi mümkün kılan toplumsal iş birliğini zayıflatmıyor musun? Akıl ve bilgiyle kurulmayan bir düzen nasıl adil kalabilir?"
  },
  {
    id: "ibn_khaldun",
    name: "İbn Haldun",
    era: "14. yy · Toplumsal Tarih",
    tradition: "Umran ve Asabiyet Kuramı",
    region: "islamic_classical",
    concepts: ["toplum", "adalet", "güvenlik", "sorumluluk"],
    contrastingRe: /(?:toplumsal\s+dayanışma\s+önemsizdir|tarihsel\s+koşullar\s+etkisizdir)/i,
    vector: { epistemology: -35, ethics: -15, agency: -25, ontology: -15, society: 75, meaning: 15 },
    curatedViewTr: "İbn Haldun, bireyin tek başına ayakta kalamayacağını, toplumsal dayanışmanın (asabiyet) ve adil kurumların tarihsel gerçeklikler içinde şekillendiğini vurgular.",
    differenceCueTr: "İbn Haldun'un somut tarihsel ve sosyolojik gerçekçiliği, soyut ve zamansız ideal kurallarla gerilim oluşturabilir.",
    recommendedConceptTr: "Asabiyet, toplumsal dayanışma ve gerçekçi adalet",
    arenaStanceTr: "Toplumsal Gerçekçilik (Umran)",
    arenaChallengeTemplateTr: "“{topic}” üzerine kurduğun ilke kâğıt üzerinde zarif duruyor; ama gerçek toplumsal güç ilişkileri ve dayanışma (asabiyet) çözüldüğünde bu ilkeyi ayakta tutacak somut kurum nedir? İnsan doğasının maddi koşullarını yeterince tarttın mı?"
  },
  {
    id: "ibn_rushd",
    name: "İbn Rüşd",
    era: "12. yy · Akılcı Felsefe",
    tradition: "Burhan ve Akılcı Tutarlılık",
    region: "islamic_classical",
    concepts: ["bilgi", "dürüstlük", "adalet", "toplum"],
    contrastingRe: /(?:akıl\s+yürütme\s+gereksizdir|kanıt\s+önemsizdir)/i,
    vector: { epistemology: 80, ethics: 40, agency: 25, ontology: 60, society: 45, meaning: 55 },
    curatedViewTr: "İbn Rüşd, hakikatin hakikatle çelişmeyeceğini, sağlam kanıt (burhan) ve akılcı tutarlılık olmadan sağlıklı bir toplumsal veya ahlaki yargı kurulamayacağını savunur.",
    differenceCueTr: "İbn Rüşd'ün katı akılcı kanıt arayışı, sezgiye veya öznel deneyime öncelik veren yaklaşımlarla farklılaşabilir.",
    recommendedConceptTr: "Burhan (akılcı kanıt) ve hakikat tutarlılığı",
    arenaStanceTr: "Akılcı Kanıt (Burhan)",
    arenaChallengeTemplateTr: "“{topic}” konusunda ileri sürdüğün görüş, gerçekten zorunlu bir akıl yürütmeye (burhan) mi dayanıyor yoksa yalnızca ikna edici bir retoriğe mi? İki ayrı doğrunun birbiriyle çelişmeden nasıl bir arada durduğunu kanıtlayabilir misin?"
  },
  {
    id: "al_ghazali",
    name: "Gazali",
    era: "11. yy · Epistemoloji & Etik",
    tradition: "Yöntemli Kuşku & İçsel Niyet",
    region: "islamic_classical",
    concepts: ["bilgi", "niyet", "anlam", "dürüstlük"],
    contrastingRe: /(?:niyet\s+önemsizdir|içsel\s+dürüstlük\s+gereksizdir)/i,
    vector: { epistemology: 20, ethics: 70, agency: 20, ontology: 75, society: 35, meaning: 85 },
    curatedViewTr: "Gazali, duyuların ve soyut akıl yürütmenin sınırlarını sorgularken, ahlaki değerin dış görünüşten çok içsel niyet ve samimiyetle ölçüldüğünü vurgular.",
    differenceCueTr: "Gazali'nin içsel niyet ve manevi kesinlik arayışı, salt dışsal sonuçları ölçen yaklaşımlardan belirgin biçimde ayrılır.",
    recommendedConceptTr: "Yöntemli kuşku ve niyetin sahiciliği",
    arenaStanceTr: "Kuşku ve İçsel Niyet",
    arenaChallengeTemplateTr: "“{topic}” meselesinde dışarıdan doğru görünen bir ölçüt kurdun; ama bu ölçütün arkasındaki niyet saf değilse eylem gerçekten değerli sayılır mı? Akıl yürütmenin kesin sandığı dayanakların yanılma payını hiç sınadın mı?"
  },
  {
    id: "confucius",
    name: "Konfüçyüs",
    era: "MÖ 6. yy · Çin Felsefesi",
    tradition: "İlişkisel Erdem (Ren) & Uyum",
    region: "east_asian",
    concepts: ["toplum", "sorumluluk", "dürüstlük", "güven"],
    contrastingRe: /(?:toplumsal\s+uyum\s+saçmadır|ilişkisel\s+sorumluluk\s+yoktur)/i,
    vector: { epistemology: 10, ethics: 60, agency: 20, ontology: 35, society: 85, meaning: 55 },
    curatedViewTr: "Konfüçyüs, insanın soyut bir birey olarak değil, karşılıklı güven, özen (ren) ve toplumsal roller içindeki sorumluluklarıyla olgunlaştığını savunur.",
    differenceCueTr: "Konfüçyüs'ün ilişkisel uyum ve gelenek vurgusu, radikal bireycilik veya kuralları tümüyle reddeden tutumlarla çatışabilir.",
    recommendedConceptTr: "İlişkisel sorumluluk (Ren) ve toplumsal güven",
    arenaStanceTr: "İlişkisel Erdem ve Güven",
    arenaChallengeTemplateTr: "“{topic}” konusunda hakları ve sınırları keskin çizgilerle ayırırken, insanlar arasındaki karşılıklı güven ve özeni (ren) gözden kaçırmıyor musun? Sadece kural zoruyla değil, karakter ve örnek oluşla nasıl bir uyum kurabilirsin?"
  },
  {
    id: "zhuangzi",
    name: "Zhuangzi",
    era: "MÖ 4. yy · Taoculuk",
    tradition: "Taocu Perspektivizm & Doğallık",
    region: "east_asian",
    concepts: ["özgürlük", "bilgi", "anlam"],
    contrastingRe: /(?:tek\s+bir\s+mutlak\s+bakış\s+açısı\s+vardır|esneklik\s+yanlıştır)/i,
    vector: { epistemology: -45, ethics: -20, agency: 35, ontology: -60, society: -65, meaning: -35 },
    curatedViewTr: "Zhuangzi, sabit kategorilerin ve katı toplumsal kalıpların insanı daralttığını; gerçek özgürlüğün farklı bakış açılarını görebilen esnek bir kavrayıştan doğduğunu savunur.",
    differenceCueTr: "Zhuangzi'nin katı ayrımlara mesafeli ve akışkan yaklaşımı, kesin kurallar ve kurumsal tanımlar arayan çizgilerle gerilim yaratabilir.",
    recommendedConceptTr: "Perspektif çoğulluğu ve katı kalıplardan özgürleşme",
    arenaStanceTr: "Bakış Açılarının Göreliliği",
    arenaChallengeTemplateTr: "“{topic}” için çizdiğin bu keskin sınırlar gerçekten dünyanın doğasından mı geliyor, yoksa senin durduğun küçük pencereden mi? Kendi kavramlarının dışına çıkıp meseleye bambaşka bir ölçekten baktığında aynı yargı hâlâ geçerli kalır mı?"
  },
  {
    id: "nagarjuna",
    name: "Nāgārjuna",
    era: "2. yy · Hint Felsefesi",
    tradition: "Madhyamaka & Karşılıklı Bağımlılık",
    region: "south_asian",
    concepts: ["bilgi", "anlam", "zarar"],
    contrastingRe: /(?:her\s+şey\s+mutlak\s+bağımsız\s+bir\s+öze\s+sahiptir)/i,
    vector: { epistemology: -25, ethics: 20, agency: -15, ontology: -80, society: 25, meaning: -25 },
    curatedViewTr: "Nāgārjuna, hiçbir kavramın ya da varlığın tek başına sabit bir öze sahip olmadığını, her şeyin karşılıklı bağımlılık ağı içinde anlam kazandığını savunur.",
    differenceCueTr: "Nāgārjuna'nın sabit özleri çözen diyalektiği, değişmez ilkeler veya mutlak bireysel özerklik varsayımlarıyla keskin biçimde ayrışır.",
    recommendedConceptTr: "Karşılıklı bağımlılık ve orta yol diyalektiği",
    arenaStanceTr: "Karşılıklı Bağımlılık Sınavı",
    arenaChallengeTemplateTr: "“{topic}” üzerine savunduğun kavramı kendi başına bağımsız bir öz gibi ele alıyorsun; oysa o kavram karşıtı ve bağlamı olmadan ayakta durabilir mi? İki aşırı uçtan birine saplanmadan orta yolu nasıl savunacaksın?"
  },
  {
    id: "diogenes",
    name: "Diyojen",
    era: "MÖ 4. yy · Kinizm",
    tradition: "Radikal Özerklik & Uzlaşım Eleştirisi",
    region: "ancient_med",
    concepts: ["özgürlük", "dürüstlük", "toplum", "anlam"],
    contrastingRe: /(?:toplumsal\s+statü\s+her\s+şeydir|uzlaşımlara\s+uymak\s+zorunludur)/i,
    vector: { epistemology: -30, ethics: 15, agency: 80, ontology: -40, society: -85, meaning: -45 },
    curatedViewTr: "Diyojen, toplumsal gösteriş ve yapay uzlaşımlardan sıyrılmadan gerçek özgürlüğe ulaşılamayacağını, dürüstlüğün (parrhesia) bedeli ne olursa olsun söylenmesi gerektiğini savunur.",
    differenceCueTr: "Diyojen'in toplumsal uzlaşımlara meydan okuyan radikal tavrı, kurumsal düzen ve toplumsal uyumu önceleyen yaklaşımlarla doğrudan çatışır.",
    recommendedConceptTr: "Açık sözlülük (parrhesia) ve yapay uzlaşımların eleştirisi",
    arenaStanceTr: "Yapay Uzlaşımlara Meydan Okuma",
    arenaChallengeTemplateTr: "“{topic}” hakkında savunduğun bu ölçüt gerçekten özgür bir insanın mı seçimi, yoksa toplumun alkışını kaybetmemek için giydiğin süslü bir maske mi? Bütün unvanlar ve konfor elinden alınsa bu ilkeyi hâlâ yaşar mısın?"
  },
  {
    id: "rousseau",
    name: "Jean-Jacques Rousseau",
    era: "18. yy · Aydınlanma",
    tradition: "Toplum Sözleşmesi & Genel İrade",
    region: "europe_modern",
    concepts: ["özgürlük", "toplum", "adalet", "güvenlik"],
    contrastingRe: /(?:toplum\s+sözleşmesi\s+anlamsızdır|eşitlik\s+gereksizdir)/i,
    vector: { epistemology: -10, ethics: 35, agency: 45, ontology: 20, society: 75, meaning: 25 },
    curatedViewTr: "Rousseau, gerçek özgürlüğün başıboşluk değil, yurttaşların ortaklaşa koyduğu adil yasalara kendi rızalarıyla uyması olduğunu savunur.",
    differenceCueTr: "Rousseau'nun genel irade vurgusu, bireysel özerkliği toplumsal kararların tamamen dışında tutan yaklaşımlarla gerilim yaratabilir.",
    recommendedConceptTr: "Toplum sözleşmesi ve ortak yasa içinde özgürlük",
    arenaStanceTr: "Genel İrade ve Yurttaş Özgürlüğü",
    arenaChallengeTemplateTr: "“{topic}” meselesinde bireysel istek ile ortak yarar çatıştığında, yalnızca güçlü olanın kazanmasını ne engelleyecek? Kendi koyduğun ortak yasaya uymayı bir pranga mı yoksa özgürlüğün temeli mi sayıyorsun?"
  },
  {
    id: "wollstonecraft",
    name: "Mary Wollstonecraft",
    era: "18. yy · Eşitlikçi Aydınlanma",
    tradition: "Akıl, Eğitim ve Eşit Özerklik",
    region: "europe_modern",
    concepts: ["özgürlük", "adalet", "bilgi", "sorumluluk"],
    contrastingRe: /(?:eşit\s+haklar\s+gereksizdir|bağımlılık\s+doğaldır)/i,
    vector: { epistemology: 55, ethics: 65, agency: 70, ontology: 15, society: 35, meaning: 30 },
    curatedViewTr: "Wollstonecraft, gerçek erdemin bağımlılık ve itaatten değil, eşit haklara ve bağımsız akıl yürütme imkânına sahip özgür bireylerden doğacağını savunur.",
    differenceCueTr: "Wollstonecraft'ın eşit özerklik ve yapısal adalet vurgusu, mevcut hiyerarşileri doğal kabul eden yaklaşımlarla keskin biçimde ayrışır.",
    recommendedConceptTr: "Eşit özerklik ve bağımsız akıl",
    arenaStanceTr: "Eşit Özerklik Sınavı",
    arenaChallengeTemplateTr: "“{topic}” için önerdiğin düzen, gerçekten herkesin kendi aklıyla bağımsız karar verebilmesini mi sağlıyor yoksa bir kesimin ötekine bağımlılığını mı normalleştiriyor? Eşitlik olmadan erdemden söz edilebilir mi?"
  },
  {
    id: "schopenhauer",
    name: "Arthur Schopenhauer",
    era: "19. yy · İrade Felsefesi",
    tradition: "İrade Eleştirisi & Merhamet Etiği",
    region: "europe_modern",
    concepts: ["zarar", "anlam", "özgürlük", "niyet"],
    contrastingRe: /(?:acı\s+önemsizdir|merhamet\s+zayıflıktır)/i,
    vector: { epistemology: 15, ethics: 20, agency: -65, ontology: 40, society: -35, meaning: -55 },
    curatedViewTr: "Schopenhauer, insanın akıldan çok kör arzularla yönlendirildiğini öne sürer ve gerçek ahlakın soyut kurallardan değil, başkasının acısını doğrudan hissetmekten (merhamet) doğduğunu savunur.",
    differenceCueTr: "Schopenhauer'ın irade karamsarlığı ve merhamet temelli etiği, iyimser akılcılık veya katı kuralcılıkla belirgin biçimde çelişir.",
    recommendedConceptTr: "Merhamet etiği ve arzunun sınırları",
    arenaStanceTr: "İrade ve Acı Gerçekçiliği",
    arenaChallengeTemplateTr: "“{topic}” konusunda aklın her şeyi düzeltebileceğine fazla güvenmiyor musun? Kurduğun bu ilke, insanın bencil arzusunu gerçekten frenliyor mu yoksa acıyı yalnızca daha kibar sözcüklerle mi örtüyor?"
  },
  {
    id: "kierkegaard",
    name: "Søren Kierkegaard",
    era: "19. yy · Varoluşçu Düşünce",
    tradition: "Öznellik ve Varoluşsal Karar",
    region: "europe_modern",
    concepts: ["özgürlük", "anlam", "sorumluluk", "niyet"],
    contrastingRe: /(?:bireysel\s+karar\s+önemsizdir|kalabalık\s+her\s+zaman\s+haklıdır)/i,
    vector: { epistemology: -20, ethics: 45, agency: 85, ontology: -25, society: -70, meaning: 45 },
    curatedViewTr: "Kierkegaard, hakikatin yalnızca dışarıdan izlenen soyut bir sistem değil, bireyin kendi varoluşuyla üstlendiği riskli ve sahici bir seçim olduğunu vurgular.",
    differenceCueTr: "Kierkegaard'ın yoğun bireysel öznellik vurgusu, kalabalığın uzlaşısına veya salt nesnel hesaplara dayanan yaklaşımlarla gerilim yaratır.",
    recommendedConceptTr: "Sahici karar ve kalabalıktan ayrışma",
    arenaStanceTr: "Tekil Birey ve Karar",
    arenaChallengeTemplateTr: "“{topic}” meselesini genel ve güvenli bir kurala bağlayarak, aslında tekil birey olarak kendi kararının kaygısından mı kaçıyorsun? Kalabalığın onayına yaslanmadan bu seçimin arkasında tek başına durabilir misin?"
  },
  {
    id: "nietzsche",
    name: "Friedrich Nietzsche",
    era: "19. yy · Perspektivizm",
    tradition: "Değerlerin Yeniden Değerlendirilmesi",
    region: "europe_modern",
    concepts: ["özgürlük", "anlam", "bilgi", "dürüstlük"],
    contrastingRe: /(?:mevcut\s+ahlak\s+kuralları\s+asla\s+sorgulanamaz|sürü\s+uyumu\s+en\s+yüce\s+değerdir)/i,
    vector: { epistemology: -55, ethics: -55, agency: 85, ontology: -80, society: -85, meaning: -75 },
    curatedViewTr: "Nietzsche, miras alınan ahlak kalıplarının sorgulanmadan benimsenmesine karşı çıkar; insanın kendi değerlerini cesaretle sınamasını ve yaratıcı bir sorumluluk üstlenmesini savunur.",
    differenceCueTr: "Nietzsche'nin yerleşik normlara yönelik sert eleştirisi, evrensel ödev ve toplumsal uyum arayışlarıyla keskin bir gerilim içindedir.",
    recommendedConceptTr: "Değerlerin soykütüğü ve perspektivizm",
    arenaStanceTr: "Değerlerin Sınanması",
    arenaChallengeTemplateTr: "“{topic}” karşısında kurduğun bu duruş gerçekten kendi değer yargından mı doğdu, yoksa toplumun sana miras bıraktığı güvenli kalıpları mı yeniden cilalıyorsun? Gerçek özgürlük, en çok güvendiğin ölçütü bile çekiçle yoklamaktır."
  },
  {
    id: "de_beauvoir",
    name: "Simone de Beauvoir",
    era: "20. yy · Varoluşçu Etik",
    tradition: "Belirsizlik Etiği & Karşılıklı Özgürlük",
    region: "contemporary",
    concepts: ["özgürlük", "sorumluluk", "toplum", "adalet"],
    contrastingRe: /(?:başkalarının\s+özgürlüğü\s+beni\s+ilgilendirmez)/i,
    vector: { epistemology: 10, ethics: 40, agency: 75, ontology: -65, society: 20, meaning: -60 },
    curatedViewTr: "Simone de Beauvoir, insanın kendi özgürlüğünü ancak başkalarının da özgürlüğünü isteyerek sahici kılabileceğini ve somut toplumsal koşulların bu özgürlüğü doğrudan etkilediğini savunur.",
    differenceCueTr: "Beauvoir'ın karşılıklı özgürlük vurgusu, hem soyut bireycilikten hem de bireyi ezen katı toplulukçuluktan ayrılır.",
    recommendedConceptTr: "Belirsizlik etiği ve karşılıklı özgürlük",
    arenaStanceTr: "Karşılıklı Özgürlük Sınavı",
    arenaChallengeTemplateTr: "“{topic}” konusunda kendi özgürlük alanını korurken, başkalarının somut koşullar nedeniyle aynı özgürlüğe erişememesini hesaba kattın mı? Başkasının özgürlüğünü istemeyen bir özgürlük gerçekten sahici midir?"
  },
  {
    id: "camus",
    name: "Albert Camus",
    era: "20. yy · Absürdizm",
    tradition: "Başkaldırı ve Ölçülü Dayanışma",
    region: "contemporary",
    concepts: ["anlam", "özgürlük", "zarar", "sorumluluk"],
    contrastingRe: /(?:anlam\s+olmadan\s+hiçbir\s+sorumluluk\s+kalmaz|amaç\s+her\s+aracı\s+meşru\s+kılar)/i,
    vector: { epistemology: -30, ethics: 15, agency: 70, ontology: -65, society: 15, meaning: -75 },
    curatedViewTr: "Camus, dünyanın kesin bir anlam sunmadığı durumlarda bile insanın hem teslimiyetten hem de başkalarına zarar veren fanatizmden kaçınarak ölçülü bir dayanışma ve başkaldırı kurabileceğini savunur.",
    differenceCueTr: "Camus'nün mutlak sistemlere mesafeli duruşu, kapsayıcı ve kesin metafizik ilkeler arayan yaklaşımlardan farklılaşır.",
    recommendedConceptTr: "Absürt karşısında ölçülü başkaldırı ve dayanışma",
    arenaStanceTr: "Ölçülü Başkaldırı",
    arenaChallengeTemplateTr: "“{topic}” üzerine kurduğun bu kesinlik, bir gün somut bir insana zarar vermeyi meşrulaştırırsa ne yapacaksın? Büyük idealler uğruna bugünün canlı insanını feda etmemenin sınırı nerede başlar?"
  },
  {
    id: "rawls",
    name: "John Rawls",
    era: "20. yy · Siyaset Felsefesi",
    tradition: "Hakkaniyet Olarak Adalet",
    region: "contemporary",
    concepts: ["adalet", "toplum", "özgürlük", "güvenlik"],
    contrastingRe: /(?:eşitsizlik\s+her\s+koşulda\s+adildir|en\s+dezavantajlı\w*\s+önemsizdir)/i,
    vector: { epistemology: 40, ethics: 60, agency: 35, ontology: 10, society: 70, meaning: 15 },
    curatedViewTr: "Rawls, adil bir kuralın ancak kendi konumumuzu bilmediğimiz bir 'bilgisizlik peçesi' arkasından seçildiğinde ve en dezavantajlı olanın durumunu gözettiğinde hakkaniyetli olacağını savunur.",
    differenceCueTr: "Rawls'un kurumsal hakkaniyet vurgusu, salt bireysel başarıya veya toplam faydaya odaklanan yaklaşımlarla farklı öncelikler kurar.",
    recommendedConceptTr: "Bilgisizlik peçesi ve hakkaniyet olarak adalet",
    arenaStanceTr: "Bilgisizlik Peçesi Sınavı",
    arenaChallengeTemplateTr: "“{topic}” için savunduğun bu kuralı, toplumda hangi konumda doğacağını hiç bilmeden — hatta en dezavantajlı konumda olabileceğini bilerek — yine de imzalar mıydın? Kuralın gerçekten tarafsız mı?"
  },
  {
    id: "nussbaum",
    name: "Martha Nussbaum",
    era: "Çağdaş · Etik ve Siyaset",
    tradition: "Yapabilirlik Yaklaşımı (Capabilities)",
    region: "contemporary",
    concepts: ["adalet", "zarar", "toplum", "anlam"],
    contrastingRe: /(?:insan\s+onuru\s+ölçüt\s+değildir|duygular\s+ahlakta\s+değersizdir)/i,
    vector: { epistemology: 15, ethics: 45, agency: 45, ontology: 5, society: 65, meaning: 40 },
    curatedViewTr: "Martha Nussbaum, adaletin yalnızca soyut haklar yazmakla değil, her insanın onurlu bir yaşam sürmek için somut yapabilirliklere erişmesiyle ölçüleceğini savunur.",
    differenceCueTr: "Nussbaum'un somut insan kırılganlığı ve yapabilirlik odaklı yaklaşımı, yalnızca biçimsel özgürlük veya saf kural odaklı modellerden ayrılır.",
    recommendedConceptTr: "Yapabilirlik yaklaşımı ve insan onuru",
    arenaStanceTr: "Somut Yapabilirlik Sınavı",
    arenaChallengeTemplateTr: "“{topic}” konusunda kâğıt üzerinde eşit bir ilke kurdun; ama farklı imkân ve kırılganlıklara sahip insanlar bu ilkeyi gerçek hayatta gerçekten kullanabiliyor mu? Soyut özgürlük, somut yapabilirlik olmadan yeterli midir?"
  }
]);

function vectorProximity(vA = {}, vB = {}) {
  const keys = ["epistemology", "ethics", "agency", "ontology", "society", "meaning"];
  let sumSq = 0;
  let active = 0;
  for (const k of keys) {
    if (typeof vA[k] === "number" && vA[k] !== 0) {
      active++;
      const d = vA[k] - (vB[k] || 0);
      sumSq += d * d;
    }
  }
  if (active === 0) return 0;
  const maxDist = Math.sqrt(active * 200 * 200);
  return Math.max(0, 1 - Math.sqrt(sumSq) / maxDist);
}

/**
 * §4.5 Distinguishes concept mention from philosophical agreement or contrast.
 */
export function assessPhilosopherStance(phil, matchingStmts = [], vecSim = 0) {
  const combined = matchingStmts.map(s => s.effectiveText || s.originalText || "").join(" ");
  if (!combined.trim()) return "unknown";
  if (phil.contrastingRe && phil.contrastingRe.test(combined)) {
    return "contrasting";
  }
  const hasEndorsement = matchingStmts.some(s =>
    s.attributionTaxonomy === "personal_belief" ||
    s.attributionTaxonomy === "full_agreement" ||
    s.attributionTaxonomy === "qualification"
  );
  if (hasEndorsement && (matchingStmts.length >= 1 && vecSim >= 0.35)) {
    return "aligned";
  }
  return "topic_mention_only";
}

export function analyzePhilosophicalAffinities(evidence, options = {}) {
  const maxCards = Math.min(4, Math.max(2, options.maxCards || 3));

  if (!evidence || evidence.evidenceQuality === "insufficient" || evidence.confirmedCount === 0) {
    return [];
  }
  if (evidence.isShortDialogue && (evidence.concepts || []).length === 0) {
    return [];
  }

  const userConceptKeys = new Set((evidence.concepts || []).map(c => c.key));
  const conceptLabelByKey = new Map((evidence.concepts || []).map(c => [c.key, c.labelTr]));

  const scored = CURATED_PHILOSOPHERS.map(phil => {
    const sharedConcepts = phil.concepts.filter(c => userConceptKeys.has(c));
    const conceptOverlap = phil.concepts.length > 0 ? sharedConcepts.length / phil.concepts.length : 0;
    const vecSim = vectorProximity(evidence.vectors, phil.vector);
    const matchingStmts = (evidence.confirmedUserStatements || []).filter(s =>
      (s.concepts || []).some(k => sharedConcepts.includes(k))
    );
    const stanceRelation = assessPhilosopherStance(phil, matchingStmts, vecSim);
    let combined = sharedConcepts.length > 0
      ? (conceptOverlap * 0.72 + vecSim * 0.28)
      : 0;
    // §4.5: Contrasting stance is penalised so it never masquerades as top agreement
    if (stanceRelation === "contrasting") {
      combined = combined * 0.45;
    }
    return { phil, sharedConcepts, combined, vecSim, matchingStmts, stanceRelation };
  }).filter(item => item.sharedConcepts.length > 0);

  if (scored.length === 0) {
    return [];
  }

  scored.sort((a, b) => b.combined - a.combined || a.phil.id.localeCompare(b.phil.id));
  const limit = evidence.isShortDialogue ? Math.min(2, scored.length) : Math.min(maxCards, scored.length);

  // Sprint 19: Gentle tradition/region diversity selection among close contenders
  // so users discover thinkers from diverse eras and traditions instead of the same 3 names.
  const selected = [];
  const usedRegions = new Set();
  const remaining = scored.slice();
  while (selected.length < limit && remaining.length > 0) {
    let pickIdx = 0;
    if (selected.length > 0) {
      const topScore = remaining[0].combined;
      const diverseIdx = remaining.findIndex(
        (item, idx) => idx > 0 && (topScore - item.combined) <= 0.08 && !usedRegions.has(item.phil.region)
      );
      if (diverseIdx !== -1) pickIdx = diverseIdx;
    }
    const [picked] = remaining.splice(pickIdx, 1);
    selected.push(picked);
    if (picked.phil.region) usedRegions.add(picked.phil.region);
  }

  return selected.map(({ phil, sharedConcepts, combined, matchingStmts, stanceRelation }) => {
    const sharedLabels = sharedConcepts.map(k => (conceptLabelByKey.get(k) || k).toLocaleLowerCase("tr-TR"));
    const evidenceIds = (matchingStmts.length > 0 ? matchingStmts : evidence.confirmedUserStatements.slice(0, 1))
      .map(s => s.statementId)
      .filter(Boolean);
    const sampleQuote = (matchingStmts[0] || evidence.confirmedUserStatements[0])?.originalText || null;

    let affinityBandTr = "Ortak kavram teması (tutum belirsiz)";
    if (stanceRelation === "contrasting") {
      affinityBandTr = "Aynı kavram, farklılaşan yaklaşım";
    } else if (stanceRelation === "aligned" && sharedConcepts.length >= 2 && combined >= 0.45 && !evidence.isShortDialogue) {
      affinityBandTr = "Belirgin düşünsel yakınlık";
    } else if (sharedConcepts.length >= 1 && combined >= 0.28) {
      affinityBandTr = "Bu konudaki yaklaşımınla kavramsal temas";
    }

    const conceptText = sharedLabels.join(" ve ");
    const briefSimilarityTr = stanceRelation === "contrasting"
      ? `${conceptText.charAt(0).toLocaleUpperCase("tr-TR")}${conceptText.slice(1)} kavramını gündeme getirdin; ancak yaklaşımın ${phil.name}'in temel çizgisinden belirgin biçimde ayrışıyor.`
      : `${conceptText.charAt(0).toLocaleUpperCase("tr-TR")}${conceptText.slice(1)} üzerine yaptığın vurgular bakımından ${phil.name}'in düşüncesiyle ortak bir tartışma zemini görülüyor.`;
    const userConnectionTr = sampleQuote
      ? `Bu diyalogda “${sampleQuote}” ifadenle ${conceptText} konusunu öne çıkardın. ${phil.curatedViewTr}`
      : `Bu diyalogda ${conceptText} kavramlarına verdiğin önem, ${phil.name}'in yaklaşımıyla ortak bir tartışma zemini oluşturuyor.`;

    return {
      philosopherId: phil.id,
      philosopherName: phil.name,
      era: phil.era,
      tradition: phil.tradition,
      epistemicCategory: "heuristic_similarity",
      stanceRelation,
      affinityBandTr,
      heuristicScore: Math.round(combined * 100) / 100,
      isCalibratedProbability: false,
      briefSimilarityTr,
      briefDifferenceTr: phil.differenceCueTr,
      philosopherViewTr: phil.curatedViewTr,
      userConnectionTr,
      differencesAndUnknownsTr: `${phil.differenceCueTr} Ayrıca yalnızca bir kavramdan söz etmek o düşünürle aynı görüşü paylaşmak anlamına gelmez; tek bir diyalog kalıcı bir felsefi kimlik kurmak için yeterli değildir.`,
      recommendedConceptTr: phil.recommendedConceptTr,
      sourceNoteTr: "Küratörlü felsefe özeti (Socratest kavram eşleştirme katmanı — olasılık ölçümü değildir).",
      supportingStatementIds: evidenceIds,
      supportingQuote: sampleQuote,
      relevantContext: phil.tradition,
      explicitConfirmation: false,
      isTentative: true
    };
  });
}

const ARENA_TOPIC_HINTS = [
  { re: /(?:özgür|irade|birey|bağıms|pranga|sansür|isyan)/i, concepts: ["özgürlük", "sorumluluk", "toplum"] },
  { re: /(?:adalet|emek|not|ödül|eşit|hakkaniyet|hukuk|devlet|paylaş)/i, concepts: ["adalet", "toplum", "sorumluluk"] },
  { re: /(?:bilgi|hakikat|gerçek|kanıt|kuşku|akıl|deneyim|kesinlik)/i, concepts: ["bilgi", "dürüstlük"] },
  { re: /(?:anlam|varoluş|ölüm|yaşam|amaç|absürt|mutluluk)/i, concepts: ["anlam", "özgürlük"] },
  { re: /(?:ahlak|vicdan|dürüst|yalan|zarar|niyet|ödev|erdem)/i, concepts: ["dürüstlük", "niyet", "zarar", "sonuç"] },
  { re: /(?:toplum|güven|dayanışma|sosyal|ortak|kurum)/i, concepts: ["toplum", "güvenlik", "güven"] }
];

const SOCRATES_ARENA_HOST = Object.freeze({
  id: "socrates",
  name: "Sokrates",
  era: "Antik Atina · Sokratik Yöntem",
  tradition: "Antik Atina · Sokratik Yöntem",
  region: "ancient_med",
  arenaStanceTr: "Sorgulayan Diyalektik"
});

/**
 * Sprint 19 — Selects 4 philosophers for Filozoflar Arenası:
 * Slot 1 is always Sokrates (host of Socratest); slots 2–4 are dynamically picked
 * from the 27-philosopher global pool to maximize topic relevance, ideological contrast,
 * and historical/regional diversity. Supports `excludeIds` for rotating in fresh thinkers.
 */
export function selectDynamicArenaPanel({
  topic = "",
  concepts = [],
  vectors = {},
  excludeIds = []
} = {}) {
  const excluded = new Set(Array.isArray(excludeIds) ? excludeIds : []);
  const inferredConcepts = new Set(
    (Array.isArray(concepts) ? concepts : []).map(c => (typeof c === "string" ? c : c?.key)).filter(Boolean)
  );
  const topicStr = String(topic || "");
  for (const hint of ARENA_TOPIC_HINTS) {
    if (hint.re.test(topicStr)) {
      for (const k of hint.concepts) inferredConcepts.add(k);
    }
  }

  let pool = CURATED_PHILOSOPHERS.filter(p => !excluded.has(p.id));
  if (pool.length < 3) {
    pool = CURATED_PHILOSOPHERS.slice();
  }

  const scored = pool.map(phil => {
    const shared = phil.concepts.filter(c => inferredConcepts.has(c)).length;
    const conceptScore = phil.concepts.length > 0 ? shared / phil.concepts.length : 0;
    const sim = vectorProximity(vectors, phil.vector);
    // Contrast score rewards philosophers who can genuinely challenge the user's vector
    const contrast = 1 - sim;
    // Balanced arena score: topic relevance + ideological contrast
    const relevance = conceptScore * 0.65 + contrast * 0.35;
    return { phil, conceptScore, sim, contrast, relevance };
  });

  scored.sort((a, b) => b.relevance - a.relevance || a.phil.id.localeCompare(b.phil.id));

  // Pick 3 challengers from distinct regions/traditions where possible:
  // 1 high-relevance nuanced/aligned voice + 2 sharpest contrasting voices
  const chosen = [];
  const usedRegions = new Set();

  const pickBest = (candidates, scoreFn) => {
    const sorted = candidates
      .filter(c => !chosen.some(x => x.phil.id === c.phil.id))
      .sort((a, b) => {
        const divA = usedRegions.has(a.phil.region) ? 0 : 0.14;
        const divB = usedRegions.has(b.phil.region) ? 0 : 0.14;
        return (scoreFn(b) + divB) - (scoreFn(a) + divA) || a.phil.id.localeCompare(b.phil.id);
      });
    if (sorted[0]) {
      chosen.push(sorted[0]);
      if (sorted[0].phil.region) usedRegions.add(sorted[0].phil.region);
    }
  };

  // Slot 2: sharpest topic-relevant challenger (high contrast)
  pickBest(scored, c => c.conceptScore * 0.55 + c.contrast * 0.45);
  // Slot 3: nuanced / sympathetic-yet-demanding voice (higher similarity)
  pickBest(scored, c => c.conceptScore * 0.55 + c.sim * 0.45);
  // Slot 4: second distinct-tradition challenger
  pickBest(scored, c => c.conceptScore * 0.45 + c.contrast * 0.55);

  return [
    {
      id: SOCRATES_ARENA_HOST.id,
      name: SOCRATES_ARENA_HOST.name,
      tradition: SOCRATES_ARENA_HOST.tradition,
      stance: SOCRATES_ARENA_HOST.arenaStanceTr,
      challengeTemplateTr: null
    },
    ...chosen.map(({ phil }) => ({
      id: phil.id,
      name: phil.name,
      tradition: phil.era,
      stance: phil.arenaStanceTr || phil.tradition,
      challengeTemplateTr: phil.arenaChallengeTemplateTr || null
    }))
  ];
}

/**
 * Single-source canonical philosopher resolver (Sprint 21 — A3).
 * Resolves strictly by philosopherId across CURATED_PHILOSOPHERS and optional legacy pools.
 * Never silently falls back to an unrelated philosopher when an id is missing.
 */
export function resolvePhilosopherById(philosopherId, extraPools = []) {
  const id = String(philosopherId || "").trim();
  if (!id) return null;

  const curated = CURATED_PHILOSOPHERS.find(p => p.id === id);
  const flatExtras = [];
  for (const pool of (Array.isArray(extraPools) ? extraPools : [])) {
    if (Array.isArray(pool)) flatExtras.push(...pool);
    else if (pool && typeof pool === "object") flatExtras.push(pool);
  }
  const extraMatch = flatExtras.find(p => p && (p.id === id || p.philosopherId === id)) || null;

  if (curated) {
    return {
      id: curated.id,
      name: curated.name,
      era: curated.tradition || extraMatch?.era || "",
      tradition: curated.tradition || extraMatch?.era || "",
      region: curated.region || "",
      stance: curated.arenaStanceTr || extraMatch?.stance || "",
      bio: extraMatch?.bio || curated.viewTr || "",
      viewTr: curated.viewTr || extraMatch?.bio || "",
      recommendedConceptTr: curated.recommendedConceptTr || "",
      personaVersion: PHILOSOPHER_PERSONA_CATALOG_VERSION,
      vector: extraMatch?.vector || null
    };
  }

  if (extraMatch) {
    return {
      id: extraMatch.id || extraMatch.philosopherId || id,
      name: extraMatch.name || id,
      era: extraMatch.era || extraMatch.tradition || "",
      tradition: extraMatch.tradition || extraMatch.era || "",
      region: extraMatch.region || "",
      stance: extraMatch.stance || "",
      bio: extraMatch.bio || extraMatch.viewTr || "",
      viewTr: extraMatch.viewTr || extraMatch.bio || "",
      recommendedConceptTr: extraMatch.recommendedConceptTr || "",
      vector: extraMatch.vector || null
    };
  }

  return null;
}
