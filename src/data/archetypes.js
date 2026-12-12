/**
 * SocraTest Philosophical Archetypes Catalog (Phase 5B).
 * Product-layer static catalog — not part of general-purpose SADE Core.
 */

export const ARCHETYPES = [
  {
    id: "stoic",
    name: "Stoacı Akılcı",
    greek: "ΛΟΓΟΣ · LOGOS",
    motto: "Dışarıdaki fırtınayı değil, içindeki dümeni yönet.",
    vector: { epistemology: 55, ethics: 50, agency: 25, ontology: 35, society: 45, meaning: 45 },
    summary: "Düşünce yapın, akılcı özdenetim ve sarsılmaz içsel tutarlılık üzerine kurulu. Koşulların ağırlığını inkâr etmiyor, ancak insanın asıl özgürlüğünü olaylara verdiği bilinçli tutumda görüyorsun.",
    philosopher: "Epiktetos & Marcus Aurelius",
    quote: "Bizi sarsan olayların kendisi değil, o olaylar hakkında verdiğimiz yargılardır.",
    quoteAuthor: "Epiktetos",
    quoteWork: "Enkheiridion (El Kitabı), §5"
  },
  {
    id: "platonist",
    name: "Platoncu İdealist",
    greek: "ΙΔΕΑ · IDEA",
    motto: "Gölgelerin ötesinde, değişmeyen hakikat vardır.",
    vector: { epistemology: 70, ethics: 60, agency: 20, ontology: 75, society: 25, meaning: 65 },
    summary: "Geçici çıkarların ve duyusal yanılsamaların ötesinde kalıcı ilkeler ve nesnel hakikatler arıyorsun. Senin için adalet ve bilgi, uzlaşıdan değil saf akıldan doğar.",
    philosopher: "Platon & Socrates",
    quote: "Sorgulanmamış bir hayat yaşamaya değmez.",
    quoteAuthor: "Platon (Socrates'in ağzından)",
    quoteWork: "Sokrates'in Savunması (Apologia), 38a"
  },
  {
    id: "aristotelian",
    name: "Aristotelesçi Bilge",
    greek: "ΦΡΟΝΗΣΙΣ · PHRONESIS",
    motto: "Erdem, iki aşırılık arasındaki akılcı dengedir.",
    vector: { epistemology: 10, ethics: 15, agency: 30, ontology: 20, society: 55, meaning: 35 },
    summary: "Katı dogmalar yerine pratik bilgeliği, ölçülülüğü ve toplumsal uyumu merkeze alıyorsun. Hakikati hem akılla hem de yaşam deneyimiyle sınayan dengeli bir düşünürsün.",
    philosopher: "Aristoteles",
    quote: "Biz sürekli ne yapıyorsak oyuz; öyleyse mükemmellik bir eylem değil, bir alışkanlıktır.",
    quoteAuthor: "Will Durant (Aristoteles özeti)",
    quoteWork: "The Story of Philosophy (1926)"
  },
  {
    id: "epicurean",
    name: "Epikürcü Faydacı",
    greek: "ΑΤΑΡΑΞΙΑ · ATARAXIA",
    motto: "Bilgelik, acıyı azaltıp yaşamın dinginliğini büyütmektir.",
    vector: { epistemology: -45, ethics: -60, agency: -15, ontology: -35, society: 20, meaning: -25 },
    summary: "Soyut kurallar yerine somut insan esenliğini, gözlemlenebilir sonuçları ve dinginliği önceliyorsun. Felsefeyi yaşamın acılarını dindiren pratik bir şifa sanatı olarak görüyorsun.",
    philosopher: "Epiküros & John Stuart Mill",
    quote: "İnsanın hiçbir acısını iyileştirmeyen filozofun sözü boştur.",
    quoteAuthor: "Epiküros",
    quoteWork: "Porphyrios, Ad Marcellam §31 aktarımı"
  },
  {
    id: "existentialist",
    name: "Varoluşçu Özgürlükçü",
    greek: "ΕΛΕΥΘΕΡΙΑ · ELEUTHERIA",
    motto: "Anlam bulunmaz; özgür seçimlerle yeniden yaratılır.",
    vector: { epistemology: 0, ethics: 5, agency: 75, ontology: -65, society: -55, meaning: -70 },
    summary: "Bireysel özerkliği ve kendi değerlerini yaratma sorumluluğunu her şeyin üstünde tutuyorsun. Hazır kalıplara boyun eğmek yerine kendi yolunu cesaretle çizen bir zihnin var.",
    philosopher: "Jean-Paul Sartre & Albert Camus",
    quote: "İnsan, kendi kendisini ne yaparsa yalnızca odur.",
    quoteAuthor: "Jean-Paul Sartre",
    quoteWork: "Varoluşçuluk Bir Hümanizmdir (1946)"
  },
  {
    id: "skeptic",
    name: "Pironcu Kuşkucu",
    greek: "ΕΠΟΧΗ · EPOCHE",
    motto: "Kesin yargıyı askıya al ki hakikate yer açılsın.",
    vector: { epistemology: -20, ethics: -10, agency: -35, ontology: -50, society: -10, meaning: -35 },
    summary: "Dogmatik kesinliklere mesafeli duruyor, her iddianın karşıtını görebilen esnek ve eleştirel bir akıl yürütme sergiliyorsun. Senin gücün, bilmediğini kabul edebilme olgunluğunda yatıyor.",
    philosopher: "Piron & Montaigne",
    quote: "Ne biliyorum ki? (Que sais-je?)",
    quoteAuthor: "Michel de Montaigne",
    quoteWork: "Denemeler, II.12 (Raymond Sebond'un Savunması)"
  }
];
