// =============================================================================
// SOCRATEST — INTERACTIVE PHILOSOPHER ARENA DUEL ENGINE (Sprint 20)
// Pure deterministic dialectical referee & local duel responder (zero DOM/fetch)
// =============================================================================

export const ARENA_DUEL_MAX_ROUNDS = 3;

const MOVE_PATTERNS = [
  {
    id: "counterexample",
    labelTr: "Karşı-örnek",
    re: /(?<![a-zçğıöşü])(örneğin|örnek|mesela|diyelim\s+ki|farz\s+edelim|somut|pratikte|gerçek\s+hayatta|tarihte|yaşanan)/i
  },
  {
    id: "distinction",
    labelTr: "Kavramsal ayrım",
    re: /(?<![a-zçğıöşü])(ayrım|ayrı|farklı|sınır|ölçüt|koşul|bağlam|düzey|çerçeve|anlamda|bakımdan|aynı\s+şey\s+değil)/i
  },
  {
    id: "reductio",
    labelTr: "İç çelişki yakalama",
    re: /(?<![a-zçğıöşü])(çeliş|tutarsız|o\s+halde|bu\s+durumda|sonucuna\s+var|kendi\s+ilken|senin\s+ölçütün|yıkılır|imkânsız|çöker|kendi\s+içinde)/i
  },
  {
    id: "justification",
    labelTr: "Gerekçelendirme",
    re: /(?<![a-zçğıöşü])(çünkü|zira|bu\s+yüzden|dolayısıyla|gerekçe|temel|dayanır|nedeniyle|sebebiyle|kanıt)/i
  },
  {
    id: "synthesis",
    labelTr: "Sentez ve denge",
    re: /(?<![a-zçğıöşü])(hem\s+.+\s+hem|birlikte|denge|uzlaş|ikisi\s+de|ortak\s+zemin|birleşt|tamamla)/i
  }
];

const STOPWORDS_TR = new Set([
  "ve", "veya", "ile", "ama", "fakat", "ancak", "lakin", "için", "gibi", "daha",
  "çok", "bir", "bu", "şu", "o", "ben", "sen", "biz", "siz", "de", "da", "ki",
  "mi", "mı", "mu", "mü", "olarak", "kadar", "olan", "olur", "değil", "var", "yok"
]);

function tokenizeMeaningful(text) {
  return String(text || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-zçğıöşü0-9\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length >= 4 && !STOPWORDS_TR.has(w));
}

export function evaluateUserDuelMove(userText, context = {}) {
  const clean = String(userText || "").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const lowerClean = clean.toLocaleLowerCase("tr-TR");
  const detected = MOVE_PATTERNS.filter(p => p.re.test(lowerClean));
  const moveTags = detected.map(p => p.id);
  const moveLabels = detected.map(p => p.labelTr);

  const refTokens = new Set([
    ...tokenizeMeaningful(context.openingCritique || ""),
    ...tokenizeMeaningful(context.topic || ""),
    ...tokenizeMeaningful(context.lastPhilosopherReply || "")
  ]);
  const userTokens = tokenizeMeaningful(clean);
  const overlapCount = userTokens.filter(t => refTokens.has(t)).length;

  let score = 18;
  if (wordCount >= 6) score += 14;
  if (wordCount >= 14) score += 12;
  if (wordCount >= 24) score += 8;
  score += Math.min(36, moveTags.length * 14);
  if (overlapCount >= 1) score += 8;
  if (overlapCount >= 3) score += 6;
  if (/\?/.test(clean) && wordCount >= 8) score += 6;
  if (wordCount < 4) score = Math.min(score, 22);

  const moveScore = Math.max(10, Math.min(100, Math.round(score)));
  const isSubstantive = wordCount >= 5 && (moveTags.length >= 1 || overlapCount >= 1);

  let sadeNote = "SADE: Argümanını doğrudan somut bir gerekçe veya kavramsal sınırla güçlendirebilirsin.";
  if (moveTags.includes("reductio") && moveTags.includes("counterexample")) {
    sadeNote = "SADE: Hem somut karşı-örnek hem iç tutarlılık sınaması kullandın; filozofun temel öncülü baskı altında.";
  } else if (moveTags.includes("reductio")) {
    sadeNote = "SADE: Filozofun kendi ölçütünü iç tutarlılık sınavına soktun.";
  } else if (moveTags.includes("counterexample")) {
    sadeNote = "SADE: Soyut genellemeye karşı somut bir karşı-örnek getirdin.";
  } else if (moveTags.includes("distinction")) {
    sadeNote = "SADE: Kavramsal bir ayrım çizerek itirazın kapsamını daralttın.";
  } else if (moveTags.includes("synthesis")) {
    sadeNote = "SADE: Karşıtlık yerine iki ölçütü birleştiren bir denge önerdin.";
  } else if (moveTags.includes("justification")) {
    sadeNote = "SADE: Karşı çıkışını açık bir gerekçeye bağladın.";
  } else if (wordCount >= 12) {
    sadeNote = "SADE: Tezini savunurken kendi konumunu netleştirdin.";
  }

  return {
    moveTags,
    moveLabels,
    moveScore,
    isSubstantive,
    overlapCount,
    sadeNote
  };
}

export function createArenaDuelSession({
  philosopher,
  openingCritique,
  topic = "",
  userThesis = "",
  axioms = [],
  maxRounds = ARENA_DUEL_MAX_ROUNDS
} = {}) {
  const safePhil = {
    id: String(philosopher?.id || "socrates"),
    name: String(philosopher?.name || "Sokrates"),
    tradition: String(philosopher?.tradition || "Felsefi Gelenek"),
    stance: String(philosopher?.stance || "Eleştirel Sorgulama")
  };
  return {
    philosopher: safePhil,
    openingCritique: String(openingCritique || "").trim(),
    topic: String(topic || "").trim(),
    userThesis: String(userThesis || "").trim(),
    axioms: Array.isArray(axioms) ? axioms.slice(0, 8) : [],
    maxRounds: Math.max(1, Math.min(5, Number(maxRounds) || ARENA_DUEL_MAX_ROUNDS)),
    rounds: [],
    status: "active",
    verdict: null
  };
}

export function buildLocalDuelReply(session, userText) {
  const roundNum = (session?.rounds?.length || 0) + 1;
  const maxRounds = session?.maxRounds || ARENA_DUEL_MAX_ROUNDS;
  const phil = session?.philosopher || { name: "Sokrates", stance: "Sorgulayan Diyalektik", tradition: "Antik Yunan" };
  const lastPhilReply = session?.rounds?.length
    ? session.rounds[session.rounds.length - 1].philosopherReply
    : session?.openingCritique || "";

  const analysis = evaluateUserDuelMove(userText, {
    openingCritique: session?.openingCritique,
    topic: session?.topic,
    lastPhilosopherReply: lastPhilReply
  });

  const priorScores = (session?.rounds || []).map(r => r.moveScore || 0);
  const avgWithCurrent = Math.round(
    (priorScores.reduce((a, b) => a + b, 0) + analysis.moveScore) / (priorScores.length + 1)
  );
  const uniqueMoves = new Set([
    ...(session?.rounds || []).flatMap(r => r.moveTags || []),
    ...analysis.moveTags
  ]);

  const shouldConcede =
    (roundNum >= maxRounds && avgWithCurrent >= 68 && uniqueMoves.size >= 2) ||
    (roundNum >= 2 && analysis.moveScore >= 84 && analysis.moveTags.includes("reductio"));

  let philosopherReply = "";
  if (shouldConcede) {
    philosopherReply = `Bu noktada hakkını teslim etmeliyim: ${phil.stance} çerçevemin sınırını isabetli biçimde gösterdin. Getirdiğin ayrım ve gerekçe, benim başlangıçtaki itirazımı tek başına savunulamaz kılıyor; bu meselede daha incelikli bir ölçüt gerekiyor.`;
  } else if (analysis.moveTags.includes("reductio")) {
    philosopherReply = `Kendi ölçütümde çelişki araman güçlü bir hamle; ancak ${phil.stance} açısından bu gerilim bir tutarsızlık değil, ilkenin bedelidir. Eğer benim ölçütümü reddediyorsan, senin savunduğun kural en zor istisnada çöktüğünde neye tutunacaksın?`;
  } else if (analysis.moveTags.includes("counterexample")) {
    philosopherReply = `Verdiğin somut örnek ilk bakışta ikna edici görünüyor, fakat tekil bir vaka genel bir ilkeyi çürütmeye yeter mi? ${phil.stance} penceresinden baktığımda, o örneğin istisna mı yoksa yeni bir kural mı olduğunu henüz netleştirmedin.`;
  } else if (analysis.moveTags.includes("distinction")) {
    philosopherReply = `Çizdiğin kavramsal ayrım tartışmayı keskinleştirdi; itirazımın bir kısmını gerçekten daralttın. Yine de bu iki alan birbiriyle çatıştığında hangisinin öncelikli olacağını hangi değişmez ölçütle belirleyeceksin?`;
  } else if (analysis.moveTags.includes("synthesis")) {
    philosopherReply = `İki ucu uzlaştırma çaban dengeli duruyor, ama felsefede her uzlaşma bir öncelik gizler. Gerçek bir kriz anında bu dengeden vazgeçmen gerekse, ilk olarak hangi değerden feragat ederdin?`;
  } else if (roundNum >= maxRounds) {
    philosopherReply = `Son turda duruşunu korudun, ancak ${phil.stance} açısından temel itirazım hâlâ masada duruyor. Yine de bu tartışma, kendi konumunun hangi noktada daha fazla gerekçeye ihtiyaç duyduğunu berraklaştırdı.`;
  } else {
    philosopherReply = `İtirazını duydum, fakat bunu ${phil.stance} karşısında ayakta tutacak somut bir gerekçe veya karşı-örnek henüz görmedim. İddianı tek bir somut durumla ya da açık bir ölçütle savunabilir misin?`;
  }

  return {
    philosopherReply,
    philosopherConceded: shouldConcede,
    moveTags: analysis.moveTags,
    moveLabels: analysis.moveLabels,
    moveScore: analysis.moveScore,
    sadeNote: analysis.sadeNote,
    source: "local"
  };
}

export function computeArenaDuelVerdict(session) {
  const rounds = Array.isArray(session?.rounds) ? session.rounds : [];
  const philName = session?.philosopher?.name || "Filozof";
  const avgScore = rounds.length
    ? Math.round(rounds.reduce((sum, r) => sum + (Number(r.moveScore) || 0), 0) / rounds.length)
    : 0;
  const conceded = rounds.some(r => Boolean(r.philosopherConceded));

  const moveLabelMap = new Map(MOVE_PATTERNS.map(m => [m.id, m.labelTr]));
  const uniqueMoveIds = Array.from(new Set(rounds.flatMap(r => r.moveTags || [])));
  const movesUsed = uniqueMoveIds.map(id => moveLabelMap.get(id)).filter(Boolean);

  let outcome = "denge";
  let badgeTr = "Dengeli Diyalektik";
  let summaryTr = "";

  if (conceded || (avgScore >= 76 && uniqueMoveIds.length >= 2)) {
    outcome = "mat";
    badgeTr = "Felsefi Mat";
    summaryTr = `${philName} karşısında güçlü bir diyalektik baskı kurarak filozofun başlangıç itirazını geri adım atmaya zorladın. ${movesUsed.length ? `Özellikle ${movesUsed.slice(0, 3).join(", ").toLowerCase()} hamlelerin tartışmanın yönünü belirledi.` : "Gerekçelerinin tutarlılığı tartışmayı lehine çevirdi."}`;
  } else if (avgScore >= 58) {
    outcome = "ustunluk";
    badgeTr = "Güçlü Karşı-Tez";
    summaryTr = `${philName}'in eleştirisine karşı tutarlı ve savunulabilir bir karşı-tez inşa ettin. Filozof temel çizgisinden tamamen vazgeçmese de itirazının kapsamını daraltmayı başardın.`;
  } else if (avgScore >= 38) {
    outcome = "denge";
    badgeTr = "Dengeli Diyalektik";
    summaryTr = `${philName} ile karşılıklı sınamaya dayalı dengeli bir fikir çatışması yürüttün. Bir sonraki turda somut karşı-örnek veya kavramsal sınır eklemek elini daha da güçlendirir.`;
  } else {
    outcome = "filozof_direnci";
    badgeTr = "Filozofun Savunması Ağır Bastı";
    summaryTr = `${philName} bu düelloda temel itirazını korumayı başardı. Argümanlarını somut örnekler ve açık gerekçelerle destekleyerek yeniden meydan okuyabilirsin.`;
  }

  return {
    outcome,
    badgeTr,
    summaryTr,
    userPressureScore: avgScore,
    philosopherConceded: conceded,
    movesUsed
  };
}

export function appendArenaDuelRound(session, {
  userArgument,
  philosopherReply,
  philosopherConceded = false,
  sadeNote = "",
  source = "local"
}) {
  const lastPhilReply = session?.rounds?.length
    ? session.rounds[session.rounds.length - 1].philosopherReply
    : session?.openingCritique || "";
  const analysis = evaluateUserDuelMove(userArgument, {
    openingCritique: session?.openingCritique,
    topic: session?.topic,
    lastPhilosopherReply: lastPhilReply
  });

  const nextRound = {
    round: (session?.rounds?.length || 0) + 1,
    userArgument: String(userArgument || "").trim(),
    philosopherReply: String(philosopherReply || "").trim(),
    philosopherConceded: Boolean(philosopherConceded),
    moveTags: analysis.moveTags,
    moveLabels: analysis.moveLabels,
    moveScore: analysis.moveScore,
    sadeNote: String(sadeNote || analysis.sadeNote).trim(),
    source
  };

  const nextRounds = [...(session?.rounds || []), nextRound];
  const isFinished = nextRound.philosopherConceded || nextRounds.length >= (session?.maxRounds || ARENA_DUEL_MAX_ROUNDS);
  const nextSession = {
    ...session,
    rounds: nextRounds,
    status: isFinished ? "finished" : "active"
  };

  if (isFinished) {
    nextSession.verdict = computeArenaDuelVerdict(nextSession);
  }
  return nextSession;
}
