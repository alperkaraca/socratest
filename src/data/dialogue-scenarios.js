/**
 * SocraTest Dialogue Scenarios Catalog: Opening Dilemmas, Stage 3 Thought Experiments,
 * Devil's Advocate Challenges, and Stage 5 Synthesis (Phase 5B).
 */

export const OPENING_DILEMMAS = [
  {
    id: "justice_law",
    domain: "Adalet & Polis",
    icon: "scale",
    question: "Bir kentin yasası açıkça adaletsiz olsa da, o yasayı çiğnemek kentte büyük bir kargaşaya yol açacaksa, bilge bir yurttaş ne yapmalıdır?",
    context: "Atina sokaklarında Socrates'in en sık sorduğu soru: Yasa mı adaleti doğurur, yoksa adalet mi yasayı yargılar?",
    options: [
      {
        id: "jl_a",
        label: "Adaletsiz yasaya açıkça karşı çıkmalı, bedelini ödemelidir",
        sub: "Adaletten kopmuş bir düzen, korundukça daha büyük bir çürümeye dönüşür.",
        effects: { ethics: 24, society: -18, agency: 14 },
        axioms: ["universal_moral_law", "individual_autonomy"],
        branch: {
          reflection: "Demek yasadan daha yüksek, evrensel bir adalet ölçütü olduğuna inanıyorsun. Peki bu cesur tutumun sınırını sınayalım:",
          question: "Eğer her yurttaş kendi vicdanına göre hangi yasanın adaletsiz olduğuna karar verirse, ortak bir hukuk düzeni nasıl ayakta kalabilir?",
          options: [
            {
              label: "Vicdan öznel keyfilik değil, evrensel akılla gerekçelendirilebilir olmalıdır",
              sub: "Herkesin kabul edebileceği akılcı bir ilkeye dayanmayan itiraz geçersizdir.",
              effects: { epistemology: 22, ethics: 16, ontology: 12 },
              axioms: ["mind_over_senses", "universal_moral_law"]
            },
            {
              label: "Düzenin sarsılması pahasına da olsa bireyin özgürlüğü üstündür",
              sub: "Kör bir itaat yerine çalkantılı bir özgürlük daha onurludur.",
              effects: { society: -24, agency: 22, meaning: -10 },
              axioms: ["individual_autonomy", "radical_freedom"]
            },
            {
              label: "İtiraz yalnızca zarar görenlerin acısını azaltacaksa meşrudur",
              sub: "Eylemin haklılığını soyut ilke değil, yaratacağı iyileşme belirler.",
              effects: { ethics: -22, epistemology: -10 },
              axioms: ["outcome_justifies_means"]
            }
          ]
        }
      },
      {
        id: "jl_b",
        label: "Yasaya uyarak düzeni korumalı, onu ikna ve diyalogla değiştirmelidir",
        sub: "Kargaşa en çok savunmasızları ezer; kalıcı adalet sabırlı bir reform ister.",
        effects: { society: 26, ethics: 10, epistemology: 12 },
        axioms: ["collective_priority", "virtue_is_knowledge"],
        branch: {
          reflection: "Toplumsal barışı ve ortak sözleşmeyi koruyarak diyalog yolunu seçtin. O hâlde Socrates gibi soralım:",
          question: "Ya seni dinlemeyi reddeden ve konuşma özgürlüğünü dahi yasaklayan bir güçle karşı karşıyaysan, hâlâ itaat erdem sayılır mı?",
          options: [
            {
              label: "Hayır; diyalog kapısı kapandığında yasa meşruiyetini yitirir",
              sub: "Akıl yürütmenin engellendiği yerde sözleşme tek taraflı bozulmuştur.",
              effects: { society: -14, agency: 20, ethics: 14 },
              axioms: ["individual_autonomy", "truth_above_comfort"]
            },
            {
              label: "Kargaşanın yaratacağı yıkım daha büyükse, sessiz sabır yine de yeğdir",
              sub: "Duygusal tepki yerine en az zararı hesaplamak akılcı olandır.",
              effects: { ethics: -22, society: 18 },
              axioms: ["outcome_justifies_means", "comfort_over_harsh_truth"]
            },
            {
              label: "İtaat değil ama şiddetsiz hakikat tanıklığı sürdürülür",
              sub: "Düşünceyi zorla susturamazlar; hakikat örnek bir yaşamla yayılır.",
              effects: { ontology: 18, meaning: 18, ethics: 16 },
              axioms: ["universal_moral_law", "intrinsic_purpose"]
            }
          ]
        }
      },
      {
        id: "jl_c",
        label: "Hangi yol daha az insanın zarar görmesini sağlıyorsa onu seçmelidir",
        sub: "Ne yasa ne de isyan kutsaldır; tek gerçek ölçüt somut insan refahıdır.",
        effects: { ethics: -26, epistemology: -12, ontology: -10 },
        axioms: ["outcome_justifies_means", "senses_anchor_truth"],
        branch: {
          reflection: "İlkelere değil, doğrudan sonuçlara ve insan refahına odaklandın. Şimdi bu hesabın en hassas noktasına bakalım:",
          question: "Geleceğin sonuçlarını hiçbir zaman kesin olarak bilemiyorsak, iyi niyetli ama yanlış hesaplanmış bir eylem yine de erdemli midir?",
          options: [
            {
              label: "Eldeki en iyi kanıt ve olasılıkla hareket ettiyse akılcıdır",
              sub: "Kusursuzluk bekleyemeyiz; deneyime dayalı öngörü elimizdeki en iyi pusuladır.",
              effects: { epistemology: -20, ethics: -14, meaning: -10 },
              axioms: ["senses_anchor_truth", "skeptical_humility"]
            },
            {
              label: "Hayır; sonuçlar öngörülemez olduğu için sarsılmaz ilkeler şarttır",
              sub: "Tahminler yanılabilir ama doğru bir ilke her zaman onurlu kalır.",
              effects: { ethics: 24, ontology: 14 },
              axioms: ["universal_moral_law"]
            },
            {
              label: "Sonuç kötü olsa bile niyetin saflığı eylemin değerini belirler",
              sub: "İnsan yalnızca kontrol edebildiği içsel kararından sorumludur.",
              effects: { agency: 20, ethics: 16, meaning: 12 },
              axioms: ["radical_freedom", "virtue_is_knowledge"]
            }
          ]
        }
      }
    ]
  },
  {
    id: "truth_happiness",
    domain: "Hakikat & Mutluluk",
    icon: "sun",
    question: "Sana ömür boyu kusursuz bir huzur verecek ama tamamen yanılsamadan ibaret bir yaşam ile, acı ve belirsizlik barındıran gerçek bir yaşam arasında seçim sunulsaydı hangisini seçerdin?",
    context: "İyi bir hayat, yalnızca iyi hissetmek midir, yoksa hakikatle temas hâlinde olmak mı?",
    options: [
      {
        id: "th_a",
        label: "Acılı da olsa gerçek yaşamı seçerim",
        sub: "Yanılsama içinde mutlu olmak, aslında hiç yaşamamış olmak gibidir.",
        effects: { epistemology: 20, ontology: 22, ethics: 12 },
        axioms: ["truth_above_comfort", "intrinsic_purpose"],
        branch: {
          reflection: "Hakikati huzurun önüne koydun. Demek ki yaşamın değeri yalnızca hissettiğimiz hazla ölçülemez. Peki şunu düşün:",
          question: "Acı veren hakikat seni hiçbir şekilde daha bilge ya da daha iyi biri yapmayacaksa, onu bilmek yine de değerli midir?",
          options: [
            {
              label: "Evet; hakikat araç değil, kendi başına en yüksek amaçtır",
              sub: "Bilmek, sonucundan bağımsız olarak insan zihninin özüne yakışandır.",
              effects: { ontology: 24, epistemology: 22, meaning: 18 },
              axioms: ["mind_over_senses", "intrinsic_purpose"]
            },
            {
              label: "Eğer hiçbir fark yaratmayacaksa, gereksiz acı çekmenin anlamı yoktur",
              sub: "Bilgi yaşamı derinleştirdiği ölçüde değerlidir, aksi hâlde yüktür.",
              effects: { ethics: -20, ontology: -14 },
              axioms: ["comfort_over_harsh_truth", "outcome_justifies_means"]
            },
            {
              label: "Gerçeklik, kendi anlamımızı özgürce kurabilmemizin tek zeminidir",
              sub: "Sahte bir sahnede alınan kararların gerçek bir ağırlığı olamaz.",
              effects: { agency: 24, meaning: -20 },
              axioms: ["radical_freedom", "constructed_meaning"]
            }
          ]
        }
      },
      {
        id: "th_b",
        label: "Kusursuz huzur veren yanılsamayı seçerim",
        sub: "Deneyimlediğim mutluluk benim için gerçekse, dışarıdan sahte sayılması neyi değiştirir?",
        effects: { ethics: -22, ontology: -20, meaning: -14 },
        axioms: ["comfort_over_harsh_truth", "senses_anchor_truth"],
        branch: {
          reflection: "Yaşanan deneyimin kalitesini nesnel gerçekliğin önüne yerleştirdin. Çok dürüst bir yaklaşım. Şimdi bir adım derine inelim:",
          question: "Sevdiğin bir insanın sana olan bağlılığı da aslında kusursuz bir yanılsamadan ibaret olsaydı, hissettiğin mutluluk aynı değerde kalır mıydı?",
          options: [
            {
              label: "Hiç fark etmeyeceksem, hissettiğim sevgi yine de gerçektir",
              sub: "Bilinçte yaşanan her duygu kendi içinde eksiksiz bir hakikattir.",
              effects: { ontology: -24, epistemology: -16 },
              axioms: ["constructed_meaning", "senses_anchor_truth"]
            },
            {
              label: "Hayır; karşılıklı gerçek bir bağ olmadan o mutluluk eksiktir",
              sub: "Demek ki bazı değerler yalnızca içsel hazza indirgenemiyor.",
              effects: { ontology: 20, society: 18, ethics: 12 },
              axioms: ["truth_above_comfort", "collective_priority"]
            },
            {
              label: "Bunu seçme özgürlüğüm varsa kabul ederim; dayatılırsa reddederim",
              sub: "Asıl mesele yanılsama değil, kendi rızamla karar verip vermediğimdir.",
              effects: { agency: 26, society: -14 },
              axioms: ["radical_freedom", "individual_autonomy"]
            }
          ]
        }
      },
      {
        id: "th_c",
        label: "Gerçeklik ile yanılsama arasındaki sınır zaten kesin değildir",
        sub: "Duyularımız dünyayı her zaman yorumlayarak kurar; saf gerçeklik bir idealdir.",
        effects: { epistemology: -14, ontology: -18, meaning: -12 },
        axioms: ["skeptical_humility", "constructed_meaning"],
        branch: {
          reflection: "Kesin sınırlar çizmekten kaçınarak kuşkucu bir zemin seçtin. Socrates de 'bildiğim tek şey hiçbir şey bilmediğimdir' demişti. Peki:",
          question: "Eğer gerçekliğin kesin sınırını bilemiyorsak, bir yaşamın diğerinden daha değerli olduğuna nasıl karar verebiliriz?",
          options: [
            {
              label: "İçsel tutarlılık ve sürekli sorgulama ile; en az çelişen yol en iyisidir",
              sub: "Kesin hakikat olmasa da akılcı tutarlılık bizi yanılgıdan korur.",
              effects: { epistemology: 24, ethics: 14 },
              axioms: ["mind_over_senses", "virtue_is_knowledge"]
            },
            {
              label: "Acıyı azaltan ve dayanışmayı büyüten yaşam daha değerlidir",
              sub: "Metafizik kesinlik beklemeden somut iyiliği ölçüt alabiliriz.",
              effects: { society: 22, ethics: -16 },
              axioms: ["collective_priority", "outcome_justifies_means"]
            },
            {
              label: "Her birey kendi anlamını yaratır; ortak bir ölçek aramak boştur",
              sub: "Değer, insanın kendi varoluşuna attığı özgür imzadır.",
              effects: { agency: 22, meaning: -24, society: -16 },
              axioms: ["radical_freedom", "constructed_meaning"]
            }
          ]
        }
      }
    ]
  },
  {
    id: "free_will_fate",
    domain: "Özgür İrade & Kader",
    icon: "compass",
    question: "Doğduğun çağ, genlerin, yetiştirilme biçimin ve karşılaştığın rastlantılar tüm karakterini şekillendirdiyse, bugün verdiğin kararlar gerçekten sana mı aittir?",
    context: "İnsan kendi hikâyesinin yazarı mıdır, yoksa yazılmış bir akışın bilinçli okuyucusu mu?",
    options: [
      {
        id: "fw_a",
        label: "Evet; geçmişim beni etkiler ama son sözü her zaman iradem söyler",
        sub: "Koşullar seçenekleri daraltabilir fakat seçme gücümü yok edemez.",
        effects: { agency: 28, ethics: 14, society: -10 },
        axioms: ["radical_freedom", "individual_autonomy"],
        branch: {
          reflection: "İradenin koşulları aşabilen bağımsız bir gücü olduğunu savundun. Şimdi bunu mantığın süzgecinden geçirelim:",
          question: "İki seçenek arasında kaldığında birini seçmenin nedeni karakterin ve arzuların değilse, o seçim tamamen rastgele olmaz mı?",
          options: [
            {
              label: "Rastgele değil; akıl yürütme ile kendi arzularımı yeniden biçimlendirebilirim",
              sub: "Özgürlük dürtüye uymak değil, dürtüyü akılla tartıp yönlendirmektir.",
              effects: { epistemology: 24, agency: 16, ethics: 14 },
              axioms: ["mind_over_senses", "virtue_is_knowledge"]
            },
            {
              label: "Karakterim de önceki seçimlerimin toplamıdır; kendimi zamanla inşa ederim",
              sub: "Özgürlük tek bir an değil, yaşam boyu süren bir kendini yaratma sürecidir.",
              effects: { agency: 20, meaning: -18 },
              axioms: ["radical_freedom", "constructed_meaning"]
            },
            {
              label: "Belki de gerçekten tamamen özgür değiliz; sadece özgür olduğumuzu varsaymalıyız",
              sub: "Ahlak ve hukuk düzeni için özgürlük vazgeçilmez bir toplumsal kabuldür.",
              effects: { agency: -18, society: 20 },
              axioms: ["causal_determinism", "collective_priority"]
            }
          ]
        }
      },
      {
        id: "fw_b",
        label: "Hayır; her kararım önceki nedenlerin kaçınılmaz bir devamıdır",
        sub: "Bilinçli olduğumuz için seçtiğimizi sanıyoruz, oysa zincir çok önceden kurulmuştur.",
        effects: { agency: -28, epistemology: -14, ontology: 12 },
        axioms: ["causal_determinism", "senses_anchor_truth"],
        branch: {
          reflection: "Tutarlı bir nedensellik zincirini kabul ettin. Ancak bu fikrin insan yaşamına dokunduğu kritik bir nokta var:",
          question: "Eğer kimse olduğundan farklı davranamıyorsa, bir suçluyu kınamak ya da bir kahramanı övmek ne kadar anlamlıdır?",
          options: [
            {
              label: "Övgü ve ceza ahlaki intikam değil, geleceği şekillendiren yeni nedenlerdir",
              sub: "Toplumun esenliği için davranışları yönlendiren akılcı araçlardır.",
              effects: { ethics: -22, society: 22 },
              axioms: ["outcome_justifies_means", "collective_priority"]
            },
            {
              label: "Gerçekten anlamsızdır; suçlamak yerine insanı doğuran koşulları iyileştirmeliyiz",
              sub: "Determinizm bizi yargılamaya değil, derin bir anlayışa ve şefkate çağırır.",
              effects: { society: 18, agency: -18, ethics: -10 },
              axioms: ["causal_determinism", "comfort_over_harsh_truth"]
            },
            {
              label: "İnsan yine de kendi içsel tutumunu ve kabullenişini seçebilir",
              sub: "Olaylar belirlenmiş olsa bile onlara verilen bilgece karşılık bize aittir.",
              effects: { agency: 16, meaning: 20, epistemology: 14 },
              axioms: ["intrinsic_purpose", "virtue_is_knowledge"]
            }
          ]
        }
      },
      {
        id: "fw_c",
        label: "Özgürlük, nedenlerden kopmak değil; kendi nedenlerimizi bilerek seçmektir",
        sub: "Bizi yöneten etkileri fark ettiğimiz anda onların esiri olmaktan çıkarız.",
        effects: { agency: 12, epistemology: 22, meaning: 14 },
        axioms: ["virtue_is_knowledge", "mind_over_senses"],
        branch: {
          reflection: "Farkındalığı özgürlüğün anahtarı olarak tanımladın. Spinoza ve Stoacılar da seninle aynı masada otururdu. Peki:",
          question: "Bir insan kendisini yöneten tutkuları ve önyargıları tamamen fark ettiğinde, yine de bile bile yanlış olanı seçebilir mi?",
          options: [
            {
              label: "Hayır; iyiyi gerçekten bilen kişi zaten iyiyi seçer, kötülük bilgisizliktendir",
              sub: "Socrates'in temel tezi: Gerçek kavrayış eylemi kendiliğinden dönüştürür.",
              effects: { epistemology: 24, ethics: 20, ontology: 16 },
              axioms: ["virtue_is_knowledge", "universal_moral_law"]
            },
            {
              label: "Evet; bilmek yetmez, irade ve karakter gücü de gerekir",
              sub: "İnsan bazen en doğru olanı görür ama yine de tutkularına yenik düşer.",
              effects: { agency: 20, epistemology: -12 },
              axioms: ["radical_freedom", "senses_anchor_truth"]
            },
            {
              label: "Yanlış dediğimiz şey zaten toplumun koyduğu göreli bir etikettir",
              sub: "İyi ve kötü evrensel değil, çağdan çağa değişen uzlaşılardır.",
              effects: { ontology: -24, meaning: -20 },
              axioms: ["constructed_meaning", "skeptical_humility"]
            }
          ]
        }
      }
    ]
  },
  {
    id: "virtue_interest",
    domain: "Erdem & Çıkar",
    icon: "flame",
    question: "Hiç kimsenin asla öğrenmeyeceği, hiçbir ceza almayacağın kesin olsa bile, bir insan neden dürüst ve adil kalmayı seçer?",
    context: "Görünmezlik yüzüğüne sahip olsaydın, ahlakın hâlâ aynı kalır mıydı?",
    options: [
      {
        id: "vi_a",
        label: "Çünkü erdemli olmak ruhun kendi içsel dengesi ve sağlığıdır",
        sub: "Başkası görmese de haksızlık yapan kişi en çok kendi karakterini yaralar.",
        effects: { ethics: 26, meaning: 22, ontology: 18 },
        axioms: ["universal_moral_law", "intrinsic_purpose"],
        branch: {
          reflection: "Erdemi dışsal ödül ya da korkudan ayırıp ruhun içsel uyumu olarak gördün. Socrates'in Devlet'teki savına çok yakınsın. Peki:",
          question: "Eğer haksızlık yaparak hiçbir vicdan azabı duymayan ve gayet mutlu yaşayan biri varsa, ona erdemli olması gerektiğini hangi akılcı gerekçeyle kanıtlarsın?",
          options: [
            {
              label: "Hissettiği şey gerçek mutluluk değil, sığ bir tatmindir",
              sub: "Ruhun derin dinginliği ancak hakikat ve adaletle uyum içinde mümkündür.",
              effects: { ontology: 22, epistemology: 18, meaning: 18 },
              axioms: ["truth_above_comfort", "intrinsic_purpose"]
            },
            {
              label: "Herkesin böyle davrandığı bir dünyada kendisi de güvende kalamaz",
              sub: "Akılcı bir varlık, kendi ilkesinin evrensel bir yasa olmasını isteyebilmelidir.",
              effects: { ethics: 20, society: 20, epistemology: 16 },
              axioms: ["universal_moral_law", "collective_priority"]
            },
            {
              label: "Ona kanıtlayamam; erdem akılla zorlanmaz, özgürce seçilen bir varoluştur",
              sub: "İnsan nasıl bir kişi olmak istediğine kendisi karar verir.",
              effects: { agency: 24, meaning: -18 },
              axioms: ["radical_freedom", "constructed_meaning"]
            }
          ]
        }
      },
      {
        id: "vi_b",
        label: "Aslında çoğu insan yakalanma korkusu ve toplumsal itibar yüzünden dürüsttür",
        sub: "Ahlak, birlikte yaşayabilmek için kurduğumuz karşılıklı bir güvence anlaşmasıdır.",
        effects: { ontology: -24, society: 16, ethics: -16 },
        axioms: ["constructed_meaning", "outcome_justifies_means"],
        branch: {
          reflection: "Ahlakı romantize etmeden, onu toplumsal bir sözleşme ve karşılıklı çıkar dengesi olarak okudun. O hâlde şunu soralım:",
          question: "Kimsenin bilmediği bir anda kendi çıkarın uğruna bu sözleşmeyi bozarsan, senin gözünde tek sorun yakalanma riski midir?",
          options: [
            {
              label: "Güven ağını zedelediği için dolaylı olarak herkese zarar verir",
              sub: "Tek tek küçük ihlaller sonunda hepimizin yaşadığı zemini çökertir.",
              effects: { society: 24, ethics: -12 },
              axioms: ["collective_priority", "outcome_justifies_means"]
            },
            {
              label: "Evet; zarar görmeyen kimse yoksa soyut bir suçtan söz edemeyiz",
              sub: "Ahlak somut zararı önlemek içindir, görünmez günahlar üretmek için değil.",
              effects: { ethics: -22, epistemology: -16, ontology: -14 },
              axioms: ["senses_anchor_truth", "comfort_over_harsh_truth"]
            },
            {
              label: "Hayır; başkası bilmese de kendi ilkeme ihanet etmiş olurum",
              sub: "Demek ki sözleşmenin ötesinde kişisel bir onur çizgim varmış.",
              effects: { ethics: 22, agency: 16 },
              axioms: ["universal_moral_law", "individual_autonomy"]
            }
          ]
        }
      },
      {
        id: "vi_c",
        label: "Çünkü empati ve başkalarının acısını hissetme kapasitemiz doğuştandır",
        sub: "İyilik soğuk bir hesap değil, diğer canlılarla kurduğumuz doğal bir bağdır.",
        effects: { society: 22, epistemology: -12, meaning: 14 },
        axioms: ["collective_priority", "senses_anchor_truth"],
        branch: {
          reflection: "Ahlakın kaynağını soyut kurallarda değil, doğrudan insani empatide buldun. Şimdi bu duygunun sınırını inceleyelim:",
          question: "Empati genellikle kendimize yakın bulduklarımıza karşı güçlü, yabancılara karşı zayıftır. O hâlde yalnızca empatiye dayanmak adil olabilir mi?",
          options: [
            {
              label: "Hayır; empatiyi evrensel akıl ve eşitlik ilkesiyle genişletmeliyiz",
              sub: "Duygu kıvılcımı yakar, ama onu herkese eşit dağıtan akıldır.",
              effects: { epistemology: 22, ethics: 20 },
              axioms: ["mind_over_senses", "universal_moral_law"]
            },
            {
              label: "Yakın çevremize öncelik vermek doğaldır; evrensel tarafsızlık yapaydır",
              sub: "İnsan soyut insanlığı değil, dokunabildiği somut insanları koruyabilir.",
              effects: { society: -12, epistemology: -18, ethics: -14 },
              axioms: ["senses_anchor_truth", "comfort_over_harsh_truth"]
            },
            {
              label: "Hangi eylem toplam acıyı en çok azaltıyorsa ona odaklanmalıyız",
              sub: "Yakın ya da uzak fark etmeksizin somut fayda belirleyici olmalıdır.",
              effects: { ethics: -22, society: 16 },
              axioms: ["outcome_justifies_means", "collective_priority"]
            }
          ]
        }
      }
    ]
  },
  {
    id: "mind_reality",
    domain: "Zihin & Gerçeklik",
    icon: "eye",
    question: "Bir geminin zamanla her bir tahtası çürüyüp yenisiyle değiştirilirse, ortaya çıkan gemi hâlâ aynı gemi midir?",
    context: "Theseus'un Gemisi: Kimliğimizi oluşturan şey maddi parçalarımız mı, yoksa onları bir arada tutan form ve bellek mi?",
    options: [
      {
        id: "mr_a",
        label: "Evet; önemli olan parçalar değil, süreklilik ve işlevdir",
        sub: "İnsan bedenindeki hücreler de yenilenir ama kişi aynı özü taşır.",
        effects: { ontology: 22, epistemology: 18, meaning: 16 },
        axioms: ["mind_over_senses", "intrinsic_purpose"],
        branch: {
          reflection: "Kimliği maddede değil, biçim ve süreklilikte aradın. Şimdi düşünce deneyini bir adım ileri taşıyalım:",
          question: "Eğer sökülen eski tahtaların tamamı bir depoda birleştirilip ikinci bir gemi yapılırsa, şimdi hangisi 'gerçek' gemidir?",
          options: [
            {
              label: "Kesintisiz hikâyesi ve görevi süren yenilenmiş gemi gerçektir",
              sub: "Öz, parçaların geçmişinde değil, canlı süreklilikte yaşar.",
              effects: { meaning: 20, ontology: 14, epistemology: 14 },
              axioms: ["intrinsic_purpose", "mind_over_senses"]
            },
            {
              label: "İkisi de aynı gemi değildir; 'aynılık' yalnızca zihnimizin kolaylaştırıcı bir etiketidir",
              sub: "Doğa sürekli değişir; sabit kimlik kavramını biz uydururuz.",
              effects: { ontology: -26, meaning: -18 },
              axioms: ["constructed_meaning", "skeptical_humility"]
            },
            {
              label: "Özgün maddeden oluşan eski tahtalı gemi daha hakikidir",
              sub: "Somut köken ve fiziksel iz, soyut kavramlardan daha gerçektir.",
              effects: { epistemology: -22, ontology: 10 },
              axioms: ["senses_anchor_truth"]
            }
          ]
        }
      },
      {
        id: "mr_b",
        label: "Hayır; her parça değiştiğinde yeni bir varlık doğmuştur",
        sub: "Aynı nehirde iki kez yıkanılmaz; değişim özü de dönüştürür.",
        effects: { ontology: -20, epistemology: -16, agency: 12 },
        axioms: ["senses_anchor_truth", "constructed_meaning"],
        branch: {
          reflection: "Herakleitos gibi akışı ve değişimi esas aldın. Fakat bu bakış açısını kendi yaşamımıza uyguladığımızda ilginç bir soru doğar:",
          question: "On yıl önceki hâlinle bugünkü sen farklı varlıklarsan, geçmişte verdiğin sözlerden veya yaptığın hatalardan bugün hâlâ sorumlu musun?",
          options: [
            {
              label: "Evet; bellek ve toplumsal bağ sorumluluğu sürdürür",
              sub: "Değişsek bile eylemlerimizin izleri bugünkü yaşamımıza bağlıdır.",
              effects: { society: 22, ethics: 18 },
              axioms: ["collective_priority", "universal_moral_law"]
            },
            {
              label: "Kısmen; değişmiş bir insanı geçmişinin hapishanesinde tutmamalıyız",
              sub: "İnsan kendini yeniden yaratabilir; geçmiş kader değildir.",
              effects: { agency: 24, meaning: -16 },
              axioms: ["radical_freedom", "constructed_meaning"]
            },
            {
              label: "Sorumluluk, geçmişi cezalandırmak değil geleceği onarmak için vardır",
              sub: "Kimlik felsefesinden çok bugünkü yararı gözetmeliyiz.",
              effects: { ethics: -22, epistemology: -10 },
              axioms: ["outcome_justifies_means"]
            }
          ]
        }
      },
      {
        id: "mr_c",
        label: "Aynı olup olmadığı, o gemiyi hangi amaçla sorduğumuza bağlıdır",
        sub: "Tarihçi için eski tahtalar, kaptan içinse denizdeki gemi 'aynı'dır.",
        effects: { epistemology: -10, ontology: -18, meaning: -16 },
        axioms: ["skeptical_humility", "constructed_meaning"],
        branch: {
          reflection: "Kavramların mutlak değil, bağlama ve amaca göre anlam kazandığını gördün. Peki bu esnekliğin bir sınırı var mı?",
          question: "Eğer 'aynılık' ve 'gerçeklik' bakış açısına göre değişiyorsa, herkesin üzerinde uzlaşabileceği nesnel bir hakikat kalır mı?",
          options: [
            {
              label: "Gözlemlenebilir olgular ortaktır; yalnızca yorumlarımız değişir",
              sub: "Somut veri herkes için aynıdır, ona yüklediğimiz anlam farklılaşır.",
              effects: { epistemology: -22, ontology: 12 },
              axioms: ["senses_anchor_truth", "truth_above_comfort"]
            },
            {
              label: "Akıl yürütmenin ve matematiğin kuralları her bağlamın üstündedir",
              sub: "Yorumlar değişse de çelişmezlik ilkesi sarsılmaz.",
              effects: { epistemology: 26, ontology: 18 },
              axioms: ["mind_over_senses", "universal_moral_law"]
            },
            {
              label: "Mutlak hakikat yoktur; yalnızca birbirini dinleyen bakış açıları vardır",
              sub: "Bilgelik, kesinlik aramak değil çoğulluğu yönetebilmektir.",
              effects: { ontology: -22, society: 14 },
              axioms: ["skeptical_humility", "constructed_meaning"]
            }
          ]
        }
      }
    ]
  },
  {
    id: "meaning_existence",
    domain: "Anlam & Varoluş",
    icon: "sparkles",
    question: "Yaptığın tüm işler ve bıraktığın tüm izler bin yıl sonra tamamen unutulacak olsa, bugün yaptığın iyi ve güzel şeylerin hâlâ bir anlamı var mıdır?",
    context: "Bir eylemin değeri sonsuza dek sürmesinde mi, yoksa yaşandığı anın derinliğinde midir?",
    options: [
      {
        id: "me_a",
        label: "Evet; bir anın anlamı kalıcılığıyla değil, niteliğiyle ölçülür",
        sub: "Bir melodi bittiği için değersizleşmez; tam aksine geçici olduğu için kıymetlidir.",
        effects: { meaning: -20, agency: 20, ethics: 12 },
        axioms: ["constructed_meaning", "radical_freedom"],
        branch: {
          reflection: "Anlamı sonsuzluk şartından kurtarıp yaşanan anın derinliğine yerleştirdin. Güzel bir sezgi. Şimdi bunu biraz zorlayalım:",
          question: "Eğer kalıcılık önemli değilse, anlık bir haz yaşamak ile yıllarca emek verip bir sanat eseri üretmek arasında nasıl bir değer farkı vardır?",
          options: [
            {
              label: "Emek ve yaratım insanın bilincini ve özgürlüğünü büyütür",
              sub: "Sıradan haz tüketilir, oysa yaratım bizi daha derin bir varoluşa taşır.",
              effects: { agency: 20, epistemology: 16, meaning: -10 },
              axioms: ["radical_freedom", "virtue_is_knowledge"]
            },
            {
              label: "Başkalarının yaşamına dokunan ve acıyı azaltan eylem daha üstündür",
              sub: "Unutulacak olsak bile bugün birinin yükünü hafifletmek gerçektir.",
              effects: { society: 24, ethics: -14 },
              axioms: ["collective_priority", "outcome_justifies_means"]
            },
            {
              label: "Aslında nesnel bir hiyerarşi yoktur; hangisi insanı daha huzurlu kılıyorsa o iyidir",
              sub: "Büyük anlamlar peşinde koşmak bazen yaşamın kendisini kaçırmaktır.",
              effects: { ethics: -18, meaning: -16 },
              axioms: ["comfort_over_harsh_truth", "constructed_meaning"]
            }
          ]
        }
      },
      {
        id: "me_b",
        label: "İzler silinse de yaptığımız iyilik evrensel bir düzenin parçasıdır",
        sub: "İnsanlar unutsa bile hakikat ve erdem kendi başına sonsuz bir değer taşır.",
        effects: { meaning: 26, ontology: 24, ethics: 16 },
        axioms: ["intrinsic_purpose", "universal_moral_law"],
        branch: {
          reflection: "İnsan belleğinin ötesinde, iyiliğin ve hakikatin nesnel bir ağırlığı olduğuna inanıyorsun. Peki Socrates'in sorusu şu:",
          question: "Bu evrensel anlamı doğrudan göremiyor ve ölçemiyorsak, ona duyduğun güven akıldan mı yoksa bir umuttan mı besleniyor?",
          options: [
            {
              label: "Akıldan; çünkü evrendeki düzen ve mantık tesadüf olamaz",
              sub: "Düşünce yasaları ile doğa yasalarının uyumu içkin bir amaca işaret eder.",
              effects: { epistemology: 24, ontology: 20 },
              axioms: ["mind_over_senses", "intrinsic_purpose"]
            },
            {
              label: "Umuttan ve sezgi gücünden; yaşamı yaşanır kılan bu güvendir",
              sub: "Her şey kanıtlanmak zorunda değildir; bazı hakikatler yaşanarak sezilir.",
              effects: { epistemology: -16, meaning: 18 },
              axioms: ["comfort_over_harsh_truth", "intrinsic_purpose"]
            },
            {
              label: "Belki de kesin bilemeyiz; ama yine de anlam varmış gibi erdemle yaşamalıyız",
              sub: "Kuşku içinde bile onurlu bir duruş seçmek en akılcı tavırdır.",
              effects: { ethics: 18, agency: 16 },
              axioms: ["skeptical_humility", "universal_moral_law"]
            }
          ]
        }
      },
      {
        id: "me_c",
        label: "Unutulmak gerçeği değiştirir; insan geleceğe iz bırakarak anlam kazanır",
        sub: "Tarihsel süreklilik ve sonraki kuşaklara aktardıklarımız bizi aşar.",
        effects: { society: 22, meaning: 14, ethics: -10 },
        axioms: ["collective_priority", "outcome_justifies_means"],
        branch: {
          reflection: "Anlamı bireysel yaşamın ötesine, insanlığın ortak tarihine ve gelecek kuşaklara bağladın. O hâlde şunu tartalım:",
          question: "Bir kişinin sessizce, adı hiç bilinmeden yaptığı büyük bir fedakârlık mı daha anlamlıdır, yoksa adını tarihe yazdıran ama bencilce motive edilmiş bir başarı mı?",
          options: [
            {
              label: "Sessiz fedakârlık; çünkü gerçek iz isimde değil, yarattığı iyiliktedir",
              sub: "İsimler silinse de iyiliğin zincirleme etkisi kuşaklar boyu sürer.",
              effects: { ethics: 20, society: 20 },
              axioms: ["universal_moral_law", "collective_priority"]
            },
            {
              label: "Sonuçta insanlığa daha büyük somut fayda sağlayan başarı daha değerlidir",
              sub: "Tarih niyetleri değil, insanlığın ilerlemesine yapılan katkıyı ölçer.",
              effects: { ethics: -24, epistemology: -14 },
              axioms: ["outcome_justifies_means", "senses_anchor_truth"]
            },
            {
              label: "İkisi de insanın kendi değerini seçme biçimidir; dışarıdan yargılayamayız",
              sub: "Anlamın ölçüsü kişinin kendi içsel tutarlılığıdır.",
              effects: { agency: 20, society: -18, meaning: -14 },
              axioms: ["individual_autonomy", "constructed_meaning"]
            }
          ]
        }
      }
    ]
  }
];

export const STAGE3_EXPERIMENTS = {
  epistemology: {
    tag: "DÜŞÜNCE DENEYİ · BİLGİ SINIRI",
    question: "Kusursuz bir yapay kâhin, senin tüm sorularına %100 doğru yanıtlar veriyor ama hiçbir yanıtının neden doğru olduğunu açıklamıyor. Bu kâhinin söylediklerini 'bilgi' sayar mısın?",
    options: [
      {
        label: "Hayır; gerekçesini akılla kavrayamadığım doğru yanıt yalnızca kör inançtır",
        sub: "Gerçek bilgi, 'ne' olduğunu değil 'neden' öyle olduğunu bilmektir.",
        effects: { epistemology: 24, ontology: 12 },
        axioms: ["mind_over_senses", "truth_above_comfort"]
      },
      {
        label: "Evet; deneysel olarak her seferinde doğrulanan şey pratik bilgidir",
        sub: "İşleyen ve sonuç veren öngörü, soyut açıklamalardan daha güvenilirdir.",
        effects: { epistemology: -24, ethics: -10 },
        axioms: ["senses_anchor_truth", "outcome_justifies_means"]
      },
      {
        label: "Kâhine güvenirim ama nedenini araştırmaktan asla vazgeçmem",
        sub: "Sorgulama durduğunda zihin körelir; kuşkuculuk aklın sigortasıdır.",
        effects: { epistemology: 12, agency: 14 },
        axioms: ["skeptical_humility", "virtue_is_knowledge"]
      }
    ]
  },
  ethics: {
    tag: "DÜŞÜNCE DENEYİ · AHLAK EŞİĞİ",
    question: "Bir salgın sırasında yalnızca tek bir kişiyi feda ederek bin kişinin hayatını kesin olarak kurtarabilecek bir karar senin elinde. Akıl ve vicdan sana ne emreder?",
    options: [
      {
        label: "Masum bir insanı asla araç olarak kullanmam; kimseyi feda etmem",
        sub: "Her insan kendi başına bir amaçtır; sayılar ahlaki sınırı silemez.",
        effects: { ethics: 26, agency: 12 },
        axioms: ["universal_moral_law", "individual_autonomy"]
      },
      {
        label: "Ağır bir yük olsa da bin kişiyi kurtarmak için o kararı alırım",
        sub: "Eylemsizlik de bir seçimdir; daha büyük yıkımı önlemek sorumluluktur.",
        effects: { ethics: -26, society: 18 },
        axioms: ["outcome_justifies_means", "collective_priority"]
      },
      {
        label: "Ancak gönüllü bir feda varsa kabul ederim; zorlama adaleti yok eder",
        sub: "Ortak iyi, bireyin rızasını çiğneyerek kurulamaz.",
        effects: { ethics: 16, agency: 20 },
        axioms: ["individual_autonomy", "universal_moral_law"]
      }
    ]
  },
  agency: {
    tag: "DÜŞÜNCE DENEYİ · LAPLACE'IN ZİNCİRİ",
    question: "Bir bilge, geçmişini ve karakterini kusursuzca inceleyip yarın sabah hangi kitabı seçeceğini zarfa yazıp mühürlese ve ertesi gün gerçekten o kitabı seçsen, bu seçim hâlâ özgür müdür?",
    options: [
      {
        label: "Evet; öngörülebilir olmam, kararı kendi isteğimle verdiğim gerçeğini değiştirmez",
        sub: "Özgürlük tutarsız olmak değil, kendi karakterimle uyumlu seçebilmektir.",
        effects: { agency: 18, epistemology: 14 },
        axioms: ["virtue_is_knowledge", "radical_freedom"]
      },
      {
        label: "Hayır; önceden kesin olarak bilinebilen bir seçim aslında çoktan belirlenmiştir",
        sub: "Başka türlü seçme ihtimalim yoksa özgürlük yalnızca bir sözcüktür.",
        effects: { agency: -26, epistemology: -12 },
        axioms: ["causal_determinism"]
      },
      {
        label: "Zarfı açıp bilerek başka bir kitap seçerek öngörüyü bozabilirim",
        sub: "Bilinç, kendisine sunulan kehaneti tersine çevirebilme gücüne sahiptir.",
        effects: { agency: 24, society: -12 },
        axioms: ["radical_freedom", "individual_autonomy"]
      }
    ]
  },
  ontology: {
    tag: "DÜŞÜNCE DENEYİ · MAĞARANIN ÖTESİ",
    question: "Tüm insanlık bir gün yok olsa, 'üçgenin iç açıları toplamı 180 derecedir' önermesi veya 'zulüm kötüdür' ilkesi var olmaya devam eder mi?",
    options: [
      {
        label: "İkisi de insan zihninden bağımsız, zamansız hakikatlerdir",
        sub: "Biz onları icat etmedik, akılla keşfettik.",
        effects: { ontology: 26, meaning: 18 },
        axioms: ["intrinsic_purpose", "universal_moral_law"]
      },
      {
        label: "Matematik kalır ama 'iyi' ve 'kötü' yalnızca hisseden canlılarla vardır",
        sub: "Doğa yasaları nesneldir, ahlaki değerler ise bilinçle doğar.",
        effects: { ontology: -10, epistemology: -16, meaning: -12 },
        axioms: ["senses_anchor_truth", "constructed_meaning"]
      },
      {
        label: "İkisi de insan dilinin ve zihninin dünyayı düzenlemek için kurduğu modellerdir",
        sub: "Zihin olmadan kavramlar da, yasalar da anlamını yitirir.",
        effects: { ontology: -26, meaning: -20 },
        axioms: ["constructed_meaning", "skeptical_humility"]
      }
    ]
  },
  society: {
    tag: "DÜŞÜNCE DENEYİ · BİLGELERİN POLİSİ",
    question: "Bir kentin tüm sorunlarını hatasız çözen ama yurttaşlara söz hakkı tanımayan bilge bir yönetim mi, yoksa sık sık hata yapan ama herkesin özgürce konuştuğu bir meclis mi daha iyidir?",
    options: [
      {
        label: "Hata yapsa da özgür meclis; çünkü insan kendi kaderine katıldıkça olgunlaşır",
        sub: "Sorgulama ve katılım olmadan verilen refah, altın bir kafestir.",
        effects: { society: -18, agency: 24, epistemology: 12 },
        axioms: ["individual_autonomy", "truth_above_comfort"]
      },
      {
        label: "Ortak iyiyi ve barışı gerçekten sağlıyorsa bilge yönetim daha akılcıdır",
        sub: "Yönetimin amacı kalabalıkları memnun etmek değil, adaleti gerçekleştirmektir.",
        effects: { society: 24, ethics: -14, epistemology: 14 },
        axioms: ["collective_priority", "outcome_justifies_means"]
      },
      {
        label: "Bilgelik ancak özgür diyalogla test edildiğinde gerçek bilgelik olur",
        sub: "Eleştirilmeyen hiçbir akıl uzun süre haklı kalamaz.",
        effects: { epistemology: 20, society: 12 },
        axioms: ["skeptical_humility", "virtue_is_knowledge"]
      }
    ]
  },
  meaning: {
    tag: "DÜŞÜNCE DENEYİ · SİSİFOS'UN KAYASI",
    question: "Her gün bir kayayı zirveye itip akşam tekrar aşağı yuvarlanmasını izlemek zorunda kalsaydın, bu döngüyü katlanılır —hatta anlamlı— kılan şey ne olurdu?",
    options: [
      {
        label: "Zorunluluğa boyun eğmeden o mücadeleyi kendi zaferime dönüştürmek",
        sub: "Anlam tepede değil, kayayı iterken gösterdiğim özgür iradededir.",
        effects: { meaning: -24, agency: 24 },
        axioms: ["constructed_meaning", "radical_freedom"]
      },
      {
        label: "Bu çabanın göremediğim daha büyük bir kozmik ya da ahlaki düzenin parçası olması",
        sub: "Evrende hiçbir bilinçli çaba boşa gitmez; her şey bir bütünün parçasıdır.",
        effects: { meaning: 26, ontology: 20 },
        axioms: ["intrinsic_purpose", "universal_moral_law"]
      },
      {
        label: "Kayanın yuvarlanmasını durduracak yeni bir araç ve yöntem icat etmek",
        sub: "Kaderi kabullenmek yerine akılla ve deneyimle koşulları değiştiririm.",
        effects: { epistemology: -18, ethics: -16, agency: 14 },
        axioms: ["senses_anchor_truth", "outcome_justifies_means"]
      }
    ]
  }
};

export const DEVILS_ADVOCATE = {
  epistemology: {
    title: "Aklın Sınırına İtiraz",
    prompt: "Şimdiye dek yanıtların kendi içinde oldukça tutarlı. Socrates olarak seni biraz sarsmama izin ver: Ya güvendiğin bilgi yöntemi, en önemli hakikatleri görmene engel olan bir mercekse?",
    options: [
      {
        label: "Yöntemimi savunuyorum; kusursuz olmasa da elimizdeki en sağlam rehberdir",
        sub: "Kuşkuya açık kalırım ama temel ilkemden vazgeçmem.",
        effects: { epistemology: 14, ethics: 10 },
        axioms: ["truth_above_comfort"]
      },
      {
        label: "Haklısın; tek bir merceğe sıkışmak körlük doğurur, karşıt yönteme de alan açmalıyım",
        sub: "Akıl ve deneyim birbirini denetlediğinde olgunlaşır.",
        effects: { epistemology: -8, meaning: 8 },
        axioms: ["skeptical_humility"]
      },
      {
        label: "Önemli olan yöntemin kusursuzluğu değil, yaşamı nasıl iyileştirdiğidir",
        sub: "Bilgiyi soyut bir put değil, pratik bir pusula olarak görürüm.",
        effects: { ethics: -16, society: 12 },
        axioms: ["outcome_justifies_means"]
      }
    ]
  },
  ethics: {
    title: "Ahlaki Tutarlılığın Bedeli",
    prompt: "Şimdiye dek ahlaki duruşunda hiç çelişkiye düşmedin. Fakat Socrates sorar: İlkelerine sadık kalmak sevdiğin birinin zarar görmesine yol açsa bile aynı tutarlılığı koruyabilir misin?",
    options: [
      {
        label: "Evet; sevgi uğruna adaletten sapmak gerçek sevgi değil, tarafgirliktir",
        sub: "İlke, en zor sınava dayandığı ölçüde gerçektir.",
        effects: { ethics: 20, ontology: 12 },
        axioms: ["universal_moral_law"]
      },
      {
        label: "Hayır; somut bir insanın acısı her soyut tutarlılıktan daha ağırdır",
        sub: "İnsanı feda eden bir tutarlılık soğuk bir katılığa dönüşür.",
        effects: { ethics: -20, society: 10 },
        axioms: ["comfort_over_harsh_truth"]
      },
      {
        label: "Böyle bir kırılma anında yeni bir orta yol ve sorumluluk yaratmaya çalışırım",
        sub: "Katı ikilemlerin dışına çıkmak pratik bilgeliğin görevidir.",
        effects: { agency: 16, epistemology: 12 },
        axioms: ["virtue_is_knowledge"]
      }
    ]
  },
  default: {
    title: "Socrates'in Karşı Sorusu",
    prompt: "Şimdiye kadar düşüncelerin şaşırtıcı derecede tutarlı ilerledi. O hâlde son sınavdan önce şu kuşkuyu paylaşalım: Tutarlı olmak, haklı olduğumuzun kanıtı mıdır — yoksa kendi inançlarımızı kusursuzca savunmayı öğrenmiş olmamız mı?",
    options: [
      {
        label: "Tutarlılık hakikatin garantisi değil ama ön koşuludur; çelişkiyi ayıklamak şarttır",
        sub: "Akıl yürütme hatasız ilerledikçe hakikate yaklaşırız.",
        effects: { epistemology: 18, ontology: 12 },
        axioms: ["mind_over_senses", "truth_above_comfort"]
      },
      {
        label: "Haklısın; her kesinlikte küçük bir yanılma payı bırakmak bilgeliktir",
        sub: "Sürekli yeniden sınanmaya açık olmayan fikir donuklaşır.",
        effects: { epistemology: 8, meaning: -8 },
        axioms: ["skeptical_humility"]
      },
      {
        label: "Düşünce yalnızca eylemde ve yaşamda sınandığında gerçek değerini gösterir",
        sub: "Masa başındaki tutarlılık değil, hayatın içindeki duruş belirleyicidir.",
        effects: { agency: 16, ethics: -10, epistemology: -10 },
        axioms: ["senses_anchor_truth", "radical_freedom"]
      }
    ]
  }
};

export const STAGE5_SYNTHESIS = {
  tag: "SON AŞAMA · MAİOTİK SENTEZ",
  question: "Tüm bu diyalogdan sonra, kendi düşünce pusulanın merkezine tek bir yol gösterici ilke kazıyacak olsan hangisini seçerdin?",
  options: [
    {
      id: "syn_1",
      label: "“Kendini bil; kontrol edebildiğin tek krallık kendi aklın ve erdemindir.”",
      sub: "İçsel denge, akılcı özdenetim ve sarsılmaz ilke.",
      effects: { epistemology: 16, ethics: 16, society: 10 },
      axioms: ["virtue_is_knowledge"]
    },
    {
      id: "syn_2",
      label: "“Hakikati ara; görünenin ardındaki kalıcı özü keşfet.”",
      sub: "Derin kavrayış, nesnel değerler ve felsefi sezgi.",
      effects: { ontology: 20, meaning: 18, epistemology: 14 },
      axioms: ["truth_above_comfort", "intrinsic_purpose"]
    },
    {
      id: "syn_3",
      label: "“Sorgulamayı sürdür; hiçbir kesinliğe teslim olmadan özgürce yarat.”",
      sub: "Eleştirel açıklık, bireysel özerklik ve yaratılan anlam.",
      effects: { agency: 18, meaning: -18, society: -12 },
      axioms: ["radical_freedom", "skeptical_humility"]
    },
    {
      id: "syn_4",
      label: "“İnsana dokun; somut iyiliği ve ortak esenliği büyüt.”",
      sub: "Pratik bilgelik, empati ve yaşayan sonuçlar.",
      effects: { ethics: -18, society: 18, epistemology: -12 },
      axioms: ["outcome_justifies_means", "collective_priority"]
    }
  ]
};
