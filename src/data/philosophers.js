/**
 * SocraTest Global Philosophers Pool (Phase 5B).
 * Product-layer static catalog — not part of general-purpose SADE Core.
 */

export const PHILOSOPHERS_POOL = [
  {
    id: "epictetus", name: "Epiktetos", era: "Antik Roma · Stoacılık",
    vector: { epistemology: 55, ethics: 55, agency: 35, ontology: 30, society: 40, meaning: 50 },
    bio: "Hierapolisli Epiktetos, kölelikten özgürlüğe geçip Roma'nın en etkili Stoacı öğretmenlerinden biri oldu. İnsan mutluluğunun dış olayları değil, yalnızca kendi yargılarımızı ve tepkilerimizi yönetmekte yattığını savunur."
  },
  {
    id: "marcus_aurelius", name: "Marcus Aurelius", era: "Antik Roma · Stoacılık",
    vector: { epistemology: 50, ethics: 60, agency: 20, ontology: 40, society: 70, meaning: 55 },
    bio: "Roma İmparatoru Marcus Aurelius, savaş cephelerinde kendine yazdığı 'Kendime Düşünceler' ile Stoacı ödev ahlakını ölümsüzleştirdi. Gücün ortasında bile ölçülü kalmayı ve ortak iyiye hizmet etmeyi erdemin temeli sayar."
  },
  {
    id: "hypatia", name: "Hypatia", era: "İskenderiye · Yeni Platonculuk",
    vector: { epistemology: 85, ethics: 45, agency: 30, ontology: 75, society: 15, meaning: 60 },
    bio: "4. yüzyıl İskenderiye'sinin önde gelen matematikçisi, astronomu ve filozofu Hypatia, dogmalara karşı özgür akıl yürütmenin simgesidir. Hakikate korkusuzca soru sorarak ve matematiksel berraklıkla ulaşılabileceğini savundu."
  },
  {
    id: "plato", name: "Platon", era: "Antik Yunan · İdealizm",
    vector: { epistemology: 75, ethics: 65, agency: 15, ontology: 85, society: 45, meaning: 75 },
    bio: "Socrates'in öğrencisi ve Akademia'nın kurucusu Platon, duyularla algılanan değişken dünyanın ötesinde değişmez hakikatler (idealar) olduğunu öne sürdü. Adalet ve iyiliğin geçici çıkarlardan değil, evrensel akıldan doğduğunu savunur."
  },
  {
    id: "aristotle", name: "Aristoteles", era: "Antik Yunan · Erdem Etiği",
    vector: { epistemology: 5, ethics: 25, agency: 30, ontology: 35, society: 60, meaning: 45 },
    bio: "Platon'un öğrencisi Aristoteles, mantıktan biyolojiye ve etiğe dek pek çok bilimin temelini gözlem ve akılla birleştirerek attı. Ona göre erdem, katı kurallarda değil iki aşırılık arasındaki akılcı dengede (altın orta) yaşar."
  },
  {
    id: "diogenes", name: "Sinoplu Diyojen", era: "Antik Yunan · Kinik Felsefe",
    vector: { epistemology: -10, ethics: 35, agency: 70, ontology: -35, society: -85, meaning: -35 },
    bio: "Sinoplu Diyojen, toplumun yapay statü, servet ve gösteriş kurallarını alaya alarak radikal bir sadelik içinde yaşadı. Gerçek özgürlüğün mülkiyetten ve kalabalıkların onayından bağımsızlaşmakla mümkün olduğunu savunur."
  },
  {
    id: "heraclitus", name: "Herakleitos", era: "Efes · Süreç Felsefesi",
    vector: { epistemology: 20, ethics: -5, agency: -10, ontology: -65, society: -20, meaning: 25 },
    bio: "Efesli Herakleitos, 'aynı nehirde iki kez yıkanılmaz' sözüyle evrenin değişmez bir öz değil, sürekli bir akış ve karşıtların gerilimi olduğunu öne sürdü. Ona göre gerçek bilgelik, değişimin içindeki gizli düzeni (Logos) kavrayabilmektir."
  },
  {
    id: "epicurus", name: "Epiküros", era: "Antik Yunan · Epikürcülük",
    vector: { epistemology: -50, ethics: -55, agency: 10, ontology: -30, society: 5, meaning: -25 },
    bio: "Atina'da 'Bahçe' okulunu kuran Epiküros, felsefenin amacını korkulardan ve gereksiz arzulardan arınmış dingin bir yaşam (ataraxia) olarak tanımladı. Gerçek mutluluğu lükste değil, dostlukta, ölçülülükte ve acıyı azaltmakta görür."
  },
  {
    id: "pyrrho", name: "Elisli Piron", era: "Antik Yunan · Kuşkuculuk",
    vector: { epistemology: -25, ethics: -15, agency: -30, ontology: -60, society: -10, meaning: -45 },
    bio: "Antik kuşkuculuğun kurucusu Elisli Piron, hiçbir iddianın mutlak kesinlikle kanıtlanamayacağını savunarak yargıyı askıya almayı (epokhe) önerdi. Kesinlik takıntısından vazgeçmenin zihne derin bir dinginlik getirdiğine inanır."
  },
  {
    id: "ibn_rushd", name: "İbn Rüşd (Averroes)", era: "Endülüs · Akılcı Felsefe",
    vector: { epistemology: 80, ethics: 35, agency: 25, ontology: 55, society: 40, meaning: 65 },
    bio: "12. yüzyıl Endülüs'ünün büyük filozofu ve yargıcı İbn Rüşd, Aristoteles'i yeniden yorumlayarak hem İslam dünyasında hem Avrupa Rönesansı'nda akılcılığın önünü açtı. Hakikatin hakikatle çelişemeyeceğini ve aklın özgürce sorgulaması gerektiğini savundu."
  },
  {
    id: "farabi", name: "Farabi", era: "Orta Asya · Siyaset Felsefesi",
    vector: { epistemology: 65, ethics: 50, agency: 15, ontology: 65, society: 80, meaning: 70 },
    bio: "'İkinci Öğretmen' olarak anılan Farabi, erdemli bir toplumun (El-Medinetü'l-Fazıla) ancak bilgi, adalet ve iş birliğiyle kurulabileceğini savundu. Bireysel olgunluğun toplumsal uyumdan koparılamayacağını öne sürer."
  },
  {
    id: "ibn_khaldun", name: "İbn Haldun", era: "Kuzey Afrika · Tarih Felsefesi",
    vector: { epistemology: -55, ethics: -25, agency: -45, ontology: -20, society: 70, meaning: -10 },
    bio: "14. yüzyılda sosyoloji ve tarih felsefesinin öncüsü sayılan İbn Haldun, toplumların yükseliş ve çöküşünü soyut masallarla değil, somut ekonomik ve toplumsal yasalarla (asabiyet) açıkladı. Gerçekçi gözlemi kuramsal varsayımların önüne koyar."
  },
  {
    id: "zhuangzi", name: "Zhuangzi", era: "Antik Çin · Taoculuk",
    vector: { epistemology: -15, ethics: -20, agency: 20, ontology: -75, society: -55, meaning: -40 },
    bio: "MÖ 4. yüzyılda yaşamış Çinli bilge Zhuangzi, kelebek rüyası gibi unutulmaz öyküleriyle sabit kimliklere ve katı ahlak kalıplarına mizahla meydan okudu. Doğal akışla uyum içinde, esnek ve önyargısız bir özgürlüğü savunur."
  },
  {
    id: "nagarjuna", name: "Nagarjuna", era: "Antik Hindistan · Orta Yol",
    vector: { epistemology: 30, ethics: 10, agency: -25, ontology: -85, society: 15, meaning: -35 },
    bio: "2. yüzyıl Hint filozofu Nagarjuna, hiçbir şeyin tek başına bağımsız bir öze sahip olmadığını, her varlığın karşılıklı ilişkiler ağında doğduğunu (bağımlı varoluş) mantıksal olarak kanıtlamaya çalıştı. Katı dogmaları aşan eleştirel bir orta yol önerir."
  },
  {
    id: "spinoza", name: "Baruch Spinoza", era: "Hollanda · Rasyonalizm",
    vector: { epistemology: 85, ethics: 30, agency: -75, ontology: 70, society: 25, meaning: 55 },
    bio: "17. yüzyılda gözlük camı yontarak geçinen Baruch Spinoza, evreni kesintisiz bir nedensellik ağı olarak tanımlayan cesur bir akılcıydı. Özgürlüğün nedenselliği inkâr etmek değil, bizi yöneten nedenleri akılla kavramak olduğunu savunur."
  },
  {
    id: "hume", name: "David Hume", era: "İskoçya · Ampirizm",
    vector: { epistemology: -80, ethics: -35, agency: -40, ontology: -55, society: 20, meaning: -35 },
    bio: "İskoç Aydınlanması'nın keskin düşünürü David Hume, tüm bilgilerimizin duyusal deneyim ve alışkanlıklardan doğduğunu savunarak saf aklın sınırlarını gösterdi. Ahlakın soğuk mantıktan çok insani empati ve duygudaşlıktan beslendiğine inanır."
  },
  {
    id: "kant", name: "Immanuel Kant", era: "Almanya · Ödev Etiği",
    vector: { epistemology: 65, ethics: 90, agency: 60, ontology: 50, society: 35, meaning: 50 },
    bio: "Modern felsefenin dönüm noktası Immanuel Kant, bir eylemin ahlaki değerini sonuçlarında değil, herkes için evrensel yasa olabilecek niyet ve ödevde aradı. Hiçbir insanın başka bir amaç uğruna yalnızca araç olarak kullanılamayacağını savunur."
  },
  {
    id: "mill", name: "John Stuart Mill", era: "İngiltere · Faydacılık",
    vector: { epistemology: -50, ethics: -80, agency: 25, ontology: -35, society: 40, meaning: -20 },
    bio: "19. yüzyıl filozofu John Stuart Mill, en çok insan için en büyük iyiliği hedefleyen faydacılığı bireysel ifade özgürlüğüyle birleştirdi. Başkasına zarar vermediği sürece bireyin özgürlüğünün kutsal olduğunu savundu."
  },
  {
    id: "kierkegaard", name: "Søren Kierkegaard", era: "Danimarka · Varoluşçuluk",
    vector: { epistemology: -15, ethics: 45, agency: 80, ontology: 20, society: -65, meaning: 35 },
    bio: "Varoluşçuluğun öncüsü Søren Kierkegaard, kalabalığın konforlu taklitçiliği yerine bireyin kendi hakikati için sorumluluk almasını savundu. Yaşamın en kritik kararlarının soğuk hesapla değil, cesur bir varoluşsal seçimle verildiğini söyler."
  },
  {
    id: "simone_weil", name: "Simone Weil", era: "Fransa · Ahlak & Dikkat Etiği",
    vector: { epistemology: 25, ethics: 75, agency: 25, ontology: 55, society: 55, meaning: 65 },
    bio: "20. yüzyılın en özgün düşünürlerinden Simone Weil, fabrikalarda işçi olarak çalışıp düşüncesini doğrudan adalet ve empatiyle sınadı. Gerçek ahlakın başkalarının acısına önyargısız ve derin bir dikkat yöneltmekle başladığını savundu."
  },
  {
    id: "hannah_arendt", name: "Hannah Arendt", era: "Almanya / ABD · Siyaset Felsefesi",
    vector: { epistemology: 30, ethics: 55, agency: 55, ontology: -10, society: 65, meaning: -15 },
    bio: "Siyaset kuramcısı Hannah Arendt, kötülüğün çoğu zaman canavarlıktan değil 'düşünmeyi bırakmaktan' ve kör itaatten doğduğunu gösterdi. Özgür kamusal diyaloğu ve bireysel yargı cesaretini insan onurunun temeli sayar."
  },
  {
    id: "sartre", name: "Jean-Paul Sartre", era: "Fransa · Varoluşçuluk",
    vector: { epistemology: 5, ethics: 10, agency: 90, ontology: -75, society: -55, meaning: -85 },
    bio: "Jean-Paul Sartre, 'varoluş özden önce gelir' ilkesiyle insanın doğuştan belirlenmiş bir kaderi olmadığını, kendi seçimlerinin toplamı olduğunu savundu. Özgürlüğün bir lüks değil, kaçınılmaz bir sorumluluk olduğunu vurgular."
  },
  {
    id: "camus", name: "Albert Camus", era: "Cezayir / Fransa · Absürdizm",
    vector: { epistemology: -15, ethics: 15, agency: 75, ontology: -65, society: -20, meaning: -80 },
    bio: "Albert Camus, evrenin sessizliği ile insanın anlam arayışı arasındaki gerilimi 'absürt' olarak tanımladı ve buna rağmen yaşamı onurla kucaklamayı önerdi. Sisifos'u mutlu hayal ederek mücadelenin kendisini anlama dönüştürür."
  },
  {
    id: "montaigne", name: "Michel de Montaigne", era: "Fransa · Hümanist Kuşkuculuk",
    vector: { epistemology: -35, ethics: -5, agency: 10, ontology: -45, society: -15, meaning: -30 },
    bio: "Deneme türünün kurucusu Michel de Montaigne, kulesine çekilip 'Ne biliyorum ki?' sorusuyla insan doğasının çelişkilerini dürüstçe inceledi. Dogmatik fanatizme karşı hoşgörüyü, kendini tanımayı ve alçakgönüllü kuşkuyu savundu."
  }
];
