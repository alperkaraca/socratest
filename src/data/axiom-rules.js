/**
 * SocraTest Philosophical Axiom Labels & Legacy Heuristic Tension Rules (Phase 5B).
 * Product-layer heuristic catalog — strictly separated from SADE Core formal proofs.
 */

export const AXIOM_LABELS = {
  universal_moral_law: "Evrensel ahlak yasası sonuçlardan üstündür",
  outcome_justifies_means: "Eylemin değerini doğurduğu sonuç belirler",
  truth_above_comfort: "Hakikat, huzur ve mutluluktan değerlidir",
  comfort_over_harsh_truth: "İnsanın esenliği çıplak hakikatten önce gelir",
  mind_over_senses: "Saf akıl, duyuların ötesinde güvenilir bilgi verir",
  senses_anchor_truth: "Bilgi, somut deneyim ve gözlemden doğar",
  radical_freedom: "İnsan kendi seçimlerinin mutlak failidir",
  causal_determinism: "Her karar önceki nedenler zincirinin ürünüdür",
  collective_priority: "Toplumsal adalet bireysel çıkardan üstündür",
  individual_autonomy: "Bireyin vicdanı kolektif düzenden özerktir",
  intrinsic_purpose: "Evrenin ve erdemin içkin bir amacı vardır",
  constructed_meaning: "Anlam ve değerler insan tarafından inşa edilir",
  skeptical_humility: "Kesin bilgi yerine sürekli sorgulama esastır",
  virtue_is_knowledge: "Erdem, iyiyi bilmekle doğrudan özdeştir"
};

export const CONTRADICTION_RULES = [
  {
    id: "deon_vs_util",
    taxonomy: "value_tension",
    severity: 0.65,
    a: "universal_moral_law",
    b: "outcome_justifies_means",
    title: "İlke ile Sonuç Arasındaki Gerilim",
    prompt: "Önceki yanıtında evrensel ilkelerin sonuçlardan bağımsız olarak korunması gerektiğini savundun; fakat ardından eylemin değerini doğurduğu sonuca bağladın. Bir kural hem koşulsuz hem de sonuca göre esnetilebilir olabilir mi?",
    options: [
      {
        label: "Evrensel ilke esastır; sonuç cazip olsa da sınırı aşmam",
        sub: "Ödev ahlakında tutarlılık sağlamak için sonuççu istisnadan vazgeçiyorum.",
        effects: { ethics: 26, ontology: 10 },
        axioms: ["universal_moral_law"],
        resolveType: "keep_a",
        reflection: "İlkeyi sarsılmaz bir temel olarak korudun. Socrates için tutarlı bir ilke, geçici yarardan daha sağlam bir zemindir."
      },
      {
        label: "Sonuçların ağırlığı ilkeyi yeniden şekillendirebilir",
        sub: "Soyut kurallar insanı korumak içindir; zarar veriyorsa esnemelidir.",
        effects: { ethics: -26, epistemology: -10 },
        axioms: ["outcome_justifies_means"],
        resolveType: "keep_b",
        reflection: "Kuralları araçsallaştırarak tutarlı bir sonuççuluğa yöneldin. Artık ölçütün niyet değil, yarattığın etkidir."
      },
      {
        label: "İlke genel pusuladır, felaket eşiğinde sonuç devreye girer",
        sub: "İki yaklaşımı eşik-temelli akılcı bir sentezde birleştiriyorum.",
        effects: { epistemology: 15, meaning: 10 },
        axioms: ["skeptical_humility"],
        resolveType: "synthesize",
        reflection: "Çelişkiyi reddetmek yerine ona bir sınır çizdin. Bu, katı dogmatizmden pratik bilgeliğe (phronesis) geçiştir."
      }
    ]
  },
  {
    id: "free_vs_det",
    taxonomy: "logical_contradiction",
    severity: 1.0,
    a: "radical_freedom",
    b: "causal_determinism",
    title: "Özgür İrade ile Nedensellik Çatışması",
    prompt: "Bir yandan insanın kendi seçimlerinin mutlak faili olduğunu ileri sürdün; öte yandan kararların önceki nedenler zincirine bağlı olduğunu kabul ettin. Nedenselliğin yönettiği bir evrende gerçek sorumluluk nereye sığar?",
    options: [
      {
        label: "Bilinç, nedenler zincirini kırabilecek özerk bir alandır",
        sub: "Seçim anında fiziksel dürtülerin ötesine geçebilen bir irade vardır.",
        effects: { agency: 28, meaning: -10 },
        axioms: ["radical_freedom"],
        resolveType: "keep_a",
        reflection: "İradeyi nedenselliğin üstüne yerleştirdin. Bu duruş, her eylemde tam ahlaki sorumluluk üstlenmeyi gerektirir."
      },
      {
        label: "Özgürlük hissi, bilmediğimiz nedenlerin bir yanılsamasıdır",
        sub: "İnsanı anlamak için onu suçlamak yerine koşulları çözümlemeliyiz.",
        effects: { agency: -28, epistemology: -10 },
        axioms: ["causal_determinism"],
        resolveType: "keep_b",
        reflection: "Katı nedenselliği seçerek şefkatli ama kaderci bir akılcılığa vardın. Peki o hâlde bu seçimi de nedenler mi yaptı?"
      },
      {
        label: "Koşullar belirlenir, ama o koşullara verdiğimiz tutum özgürdür",
        sub: "Stoacı bağdaşımcılık: Rüzgârı değil, yelkenin açısını seçebiliriz.",
        effects: { agency: 12, society: 12, epistemology: 14 },
        axioms: ["virtue_is_knowledge"],
        resolveType: "synthesize",
        reflection: "İki ucu Stoacı bir sentezle uzlaştırdın: dışsal zorunluluk içinde içsel özerklik."
      }
    ]
  },
  {
    id: "truth_vs_comfort",
    taxonomy: "value_tension",
    severity: 0.55,
    a: "truth_above_comfort",
    b: "comfort_over_harsh_truth",
    title: "Hakikat ile Esenlik İkilemi",
    prompt: "Diyaloğun bir noktasında hakikatin her şeyden üstün olduğunu söyledin, fakat başka bir adımda insanın esenliğini çıplak gerçeğin önüne koydun. İkisi çatıştığında hangisi diğerine boyun eğmeli?",
    options: [
      {
        label: "Acı da olsa hakikat; çünkü yanılsama içindeki huzur sahtedir",
        sub: "Gerçeklikten kopmuş bir mutluluk, uyanık bir yaşam sayılmaz.",
        effects: { epistemology: 24, ontology: 18 },
        axioms: ["truth_above_comfort"],
        resolveType: "keep_a",
        reflection: "Uyanık bir acıyı, uykudaki tatlı düşe tercih ettin. Mağaradan çıkış tam da bu cesaretle başlar."
      },
      {
        label: "Esenlik esastır; hakikat insana hizmet ettiği sürece değerlidir",
        sub: "Yıkıcı bir gerçek yerine yaşamı sürdüren bilgelik daha anlamlıdır.",
        effects: { ethics: -20, meaning: -14 },
        axioms: ["comfort_over_harsh_truth"],
        resolveType: "keep_b",
        reflection: "Hakikati insan yaşamının hizmetine verdin. Pragmatik ama derin bir insancıl tutum."
      },
      {
        label: "Hakikat şefkatle ve taşınabilir bir zamanlamayla söylenmelidir",
        sub: "Gerçeği saklamadan, onu yıkıcı bir silaha dönüştürmeden aktarırım.",
        effects: { society: 16, ethics: 12 },
        axioms: ["virtue_is_knowledge"],
        resolveType: "synthesize",
        reflection: "Hakikatin içeriği ile üslubunu birbirinden ayırdın. Bilgelik yalnızca ne bildiğin değil, nasıl sunduğundur."
      }
    ]
  },
  {
    id: "col_vs_ind",
    taxonomy: "conditional_exception",
    severity: 0.45,
    a: "collective_priority",
    b: "individual_autonomy",
    title: "Polis Yasası ile Bireysel Vicdan",
    prompt: "Hem toplumsal düzenin ve ortak iyinin önceliğini savundun hem de bireysel vicdanın mutlak özerkliğini vurguladın. Çoğunluğun yasası ile tek bir kişinin haklı vicdanı çarpışırsa kimin sözü geçerli olur?",
    options: [
      {
        label: "Bireyin vicdanı; çünkü adaletsiz bir yasa gerçek yasa değildir",
        sub: "Çoğunluk yanılabilir; vicdan son sığınaktır.",
        effects: { society: -26, agency: 16 },
        axioms: ["individual_autonomy"],
        resolveType: "keep_a",
        reflection: "Bireysel vicdanı yasaların üstüne çıkardın. Tıpkı haksız emre direnen Antigone gibi."
      },
      {
        label: "Ortak yasa korunmalıdır; düzeni içeriden ikna ederek değiştirmeliyiz",
        sub: "Herkes kendi yasasını seçerse polis çöker ve kimse güvende kalmaz.",
        effects: { society: 26, ethics: 12 },
        axioms: ["collective_priority"],
        resolveType: "keep_b",
        reflection: "Socrates'in Kriton diyaloğundaki duruşuna yaklaştın: yasayı çiğnemek yerine onu akılla düzeltmeye çalışmak."
      },
      {
        label: "Vicdanım itiraz eder ama eylemimin bedelini kamusal olarak öderim",
        sub: "Sivil itaatsizlik: Hem vicdana hem hukuk fikrine aynı anda sadık kalmak.",
        effects: { ethics: 18, society: 8, agency: 12 },
        axioms: ["universal_moral_law"],
        resolveType: "synthesize",
        reflection: "İki ilkeyi onurlu bir gerilimde birleştirdin: haksızlığa boyun eğmemek ama ortak sorumluluktan da kaçmamak."
      }
    ]
  },
  {
    id: "mind_vs_sense",
    taxonomy: "contextual_shift",
    severity: 0.45,
    a: "mind_over_senses",
    b: "senses_anchor_truth",
    title: "Saf Akıl ile Duyusal Deneyim",
    prompt: "Bir yanıtında duyuların aldatıcı olduğunu ve aklın üstünlüğünü kabul ettin; diğerinde ise yalnızca somut gözleme güvenebileceğimizi ima ettin. Bilgi binasını hangi temel üzerine kuruyorsun?",
    options: [
      {
        label: "Akıl kurucu mimardır; duyular yalnızca ham malzeme sağlar",
        sub: "Kavramlar ve mantık ilkeleri olmadan gözlem kördür.",
        effects: { epistemology: 26, ontology: 14 },
        axioms: ["mind_over_senses"],
        resolveType: "keep_a",
        reflection: "Aklı bilginin hakemi ilan ettin. Duyular değişir, oysa mantığın yasaları sabit kalır."
      },
      {
        label: "Deneyim son hakemdir; akıl gözlemle sınanmadıkça spekülasyondur",
        sub: "Dünyaya değmeyen her düşünce kendi yankısında kaybolur.",
        effects: { epistemology: -26, ontology: -12 },
        axioms: ["senses_anchor_truth"],
        resolveType: "keep_b",
        reflection: "Ayaklarını somut dünyaya sağlam bastın. Aklın sınırını deneyimin direnciyle ölçüyorsun."
      },
      {
        label: "Akıl haritayı çizer, deneyim araziyi doğrular; ikisi ayrılmaz",
        sub: "Gözlemsiz kuram boş, kuramsız gözlem kördür.",
        effects: { epistemology: 6, meaning: 10 },
        axioms: ["skeptical_humility"],
        resolveType: "synthesize",
        reflection: "Rasyonalizm ile ampirizm arasında eleştirel bir köprü kurdun. Bilgi, akıl ile dünyanın karşılıklı diyaloğudur."
      }
    ]
  },
  {
    id: "purpose_vs_construct",
    taxonomy: "logical_contradiction",
    severity: 0.85,
    a: "intrinsic_purpose",
    b: "constructed_meaning",
    title: "İçkin Amaç ile Yaratılan Anlam",
    prompt: "Bir adımda evrenin ve değerlerin bizden bağımsız bir özü olduğunu kabul ettin; başka bir adımda anlamın tamamen insan zihnince kurulduğunu söyledin. Değerler keşfedilir mi, yoksa icat mı edilir?",
    options: [
      {
        label: "Değerler keşfedilir; biz olmasak da hakikat ve adalet varlığını sürdürür",
        sub: "Matematik yasaları gibi ahlak ve anlam da nesnel bir düzene sahiptir.",
        effects: { ontology: 26, meaning: 24 },
        axioms: ["intrinsic_purpose"],
        resolveType: "keep_a",
        reflection: "Nesnel bir kozmos fikrine sadık kaldın. İnsan anlamın yaratıcısı değil, onun dikkatli okurudur."
      },
      {
        label: "Değerler icat edilir; evren sessizdir ve ona sesi biz veririz",
        sub: "Anlamın insan yapımı olması onu değersiz değil, aksine eşsiz kılar.",
        effects: { ontology: -26, meaning: -24 },
        axioms: ["constructed_meaning"],
        resolveType: "keep_b",
        reflection: "Sessiz bir evrende kendi anlamını kurma sorumluluğunu üstlendin. Bu, yaratıcı bir özgürlüktür."
      },
      {
        label: "Potansiyel evrende saklıdır, fakat onu anlamlı kılan insanın bilincidir",
        sub: "Müzik hem doğanın akustik yasalarında hem de bestecinin kulağında doğar.",
        effects: { meaning: 6, epistemology: 12 },
        axioms: ["skeptical_humility"],
        resolveType: "synthesize",
        reflection: "Keşif ile icat arasındaki ikiliği aştın: anlam, insan bilinci ile evrenin karşılaşma anında filizlenir."
      }
    ]
  }
];
