/**
 * Socratest Sprint 07 (v7.0.0) — Versioned Philosophical Source Registry (§7, §8, §23)
 *
 * Every source entry records bibliographic provenance, edition, language,
 * license/redistribution status, and verification status.
 *
 * Licensing & Quotation Integrity (§8, §23):
 * - Public-domain classical works link to verified canonical editions (Project Gutenberg / Wikisource / Perseus).
 * - Copyrighted modern works and academic encyclopedias (SEP / IEP) carry
 *   `redistributionPermission: "metadata_and_original_summary_only"` — zero copyrighted text is mirrored.
 * - All Turkish explanatory summaries in the corpus are explicitly marked as independently authored
 *   analytical summaries (`original_turkish_analytical_summary`), never fabricated quotations.
 * - For Socrates, the registry preserves the distinction between Historical Socrates,
 *   Plato's dialogues, Xenophon/ancient testimonies, and Socratest-generated questions.
 */

import { deterministicContentHash } from "./knowledge-model.js";

export const SOURCE_REGISTRY_VERSION = "7.0.0";

export const SOURCE_TYPES = Object.freeze([
  "primary_philosophical_work",
  "scholarly_secondary_interpretation",
  "academic_encyclopedia_entry",
  "historical_reference_source",
  "curated_original_summary",
  "unverified_external_material"
]);

export const PHILOSOPHERS_CATALOG = Object.freeze([
  { philosopherId: "socrates", name: "Sokrates", nameEn: "Socrates", era: "MÖ 469–399 · Antik Yunan", school: "Sokratik Diyalektik", traditions: ["Antik Yunan Felsefesi"], socratesDistinctionNote: "Tarihsel Sokrates yazılı eser bırakmamıştır; görüşleri Platon'un diyalogları, Ksenofon ve antik tanıklıklar aracılığıyla bilinir. Socratest'in ürettiği sorular tarihsel Sokrates'e ait değildir." },
  { philosopherId: "plato", name: "Platon", nameEn: "Plato", era: "MÖ 428–348 · Antik Yunan", school: "Platonculuk / İdealizm", traditions: ["Antik Yunan Felsefesi"] },
  { philosopherId: "aristotle", name: "Aristoteles", nameEn: "Aristotle", era: "MÖ 384–322 · Antik Yunan", school: "Erdem Etiği / Peripatetik", traditions: ["Antik Yunan Felsefesi"] },
  { philosopherId: "epicurus", name: "Epikuros", nameEn: "Epicurus", era: "MÖ 341–270 · Helenistik", school: "Epikurosçuluk", traditions: ["Helenistik Felsefe"] },
  { philosopherId: "epictetus", name: "Epiktetos", nameEn: "Epictetus", era: "MS 50–135 · Roma Stoacılığı", school: "Stoacılık", traditions: ["Helenistik ve Roma Stoacılığı"] },
  { philosopherId: "marcus_aurelius", name: "Marcus Aurelius", nameEn: "Marcus Aurelius", era: "MS 121–180 · Roma Stoacılığı", school: "Stoacılık", traditions: ["Helenistik ve Roma Stoacılığı"] },
  { philosopherId: "farabi", name: "Farabi", nameEn: "Al-Farabi", era: "872–950 · İslam Felsefesi", school: "Meşşai / Erdemli Toplum", traditions: ["Klasik İslam Felsefesi"] },
  { philosopherId: "descartes", name: "René Descartes", nameEn: "René Descartes", era: "1596–1650 · Erken Modern", school: "Rasyonalizm", traditions: ["Kıta Rasyonalizmi"] },
  { philosopherId: "spinoza", name: "Baruch Spinoza", nameEn: "Baruch Spinoza", era: "1632–1677 · Erken Modern", school: "Rasyonalist Monizm", traditions: ["Kıta Rasyonalizmi"] },
  { philosopherId: "hume", name: "David Hume", nameEn: "David Hume", era: "1711–1776 · Aydınlanma", school: "Ampirizm & Kuşkuculuk", traditions: ["Britanya Ampirizmi"] },
  { philosopherId: "kant", name: "Immanuel Kant", nameEn: "Immanuel Kant", era: "1724–1804 · Aydınlanma", school: "Deontolojik Etik / Eleştirel Felsefe", traditions: ["Alman İdealizmi ve Aydınlanma"] },
  { philosopherId: "bentham", name: "Jeremy Bentham", nameEn: "Jeremy Bentham", era: "1748–1832 · Klasik Faydacılık", school: "Klasik Faydacılık", traditions: ["Sonuççu Etik"] },
  { philosopherId: "mill", name: "John Stuart Mill", nameEn: "John Stuart Mill", era: "1806–1873 · 19. yy Liberalizm", school: "Faydacılık & Liberalizm", traditions: ["Sonuççu Etik", "Liberal Siyaset Felsefesi"] },
  { philosopherId: "nietzsche", name: "Friedrich Nietzsche", nameEn: "Friedrich Nietzsche", era: "1844–1900 · 19. yy", school: "Perspektivizm & Değer Eleştirisi", traditions: ["Kıta Felsefesi"] },
  { philosopherId: "sartre", name: "Jean-Paul Sartre", nameEn: "Jean-Paul Sartre", era: "1905–1980 · 20. yy", school: "Varoluşçuluk", traditions: ["Kıta Varoluşçuluğu"] },
  { philosopherId: "hannah_arendt", name: "Hannah Arendt", nameEn: "Hannah Arendt", era: "1906–1975 · 20. yy", school: "Siyaset Felsefesi & Kamusal Eylem", traditions: ["20. yy Siyaset Felsefesi"] }
]);

export const PHILOSOPHER_BY_ID = Object.freeze(
  Object.fromEntries(PHILOSOPHERS_CATALOG.map(p => [p.philosopherId, p]))
);

const RAW_SOURCES = [
  {
    sourceId: "src_plato_apology",
    title: "Apology (Apologia Socratis)",
    titleTr: "Sokrates'in Savunması",
    author: "Plato",
    philosopherIds: ["socrates", "plato"],
    translator: "Benjamin Jowett (public domain English reference)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "c. 399 BCE (1871 Jowett trans.)",
    edition: "Project Gutenberg EBook #1656",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/1656",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Platon'un Sokrates'in yargılanmasını aktardığı birincil eser. Tarihsel Sokrates ile Platon'un edebi temsili arasındaki fark korunur."
  },
  {
    sourceId: "src_plato_euthyphro",
    title: "Euthyphro",
    titleTr: "Euthyphron",
    author: "Plato",
    philosopherIds: ["socrates", "plato"],
    translator: "Benjamin Jowett (public domain English reference)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "c. 399–395 BCE",
    edition: "Project Gutenberg EBook #1642",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/1642",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Sokratik tanım arayışı ve Euthyphron ikileminin klasik birincil kaynağı."
  },
  {
    sourceId: "src_plato_republic",
    title: "Republic (Politeia)",
    titleTr: "Devlet",
    author: "Plato",
    philosopherIds: ["plato", "socrates"],
    translator: "Benjamin Jowett (public domain English reference)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "c. 375 BCE",
    edition: "Project Gutenberg EBook #1497",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/1497",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Adalet, bilgi-sanı ayrımı, Mağara Alegorisi ve siyasal düzen üzerine birincil eser."
  },
  {
    sourceId: "src_aristotle_nicomachean",
    title: "Nicomachean Ethics",
    titleTr: "Nikomakhos'a Etik",
    author: "Aristotle",
    philosopherIds: ["aristotle"],
    translator: "Not listed in Project Gutenberg #8438 metadata (historical public-domain English translation)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "c. 340 BCE",
    edition: "Project Gutenberg EBook #8438",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/8438",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Eudaimonia, erdem, altın orta, phronesis, bilinçli tercih ve adalet üzerine birincil eser."
  },
  {
    sourceId: "src_aristotle_politics",
    title: "Politics: A Treatise on Government",
    titleTr: "Politika",
    author: "Aristotle",
    philosopherIds: ["aristotle"],
    translator: "William Ellis (1730–1801, public domain)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "c. 350 BCE",
    edition: "Project Gutenberg EBook #6762",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/6762",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Polis, yurttaşlık, siyasal adalet ve eşitlik üzerine birincil eser."
  },
  {
    sourceId: "src_epicurus_menoeceus",
    title: "Letter to Menoeceus",
    titleTr: "Menoikeus'a Mektup",
    author: "Epicurus",
    philosopherIds: ["epicurus"],
    translator: "Robert Drew Hicks (public domain, Diogenes Laertius Book X)",
    editor: null,
    publisher: "Perseus Digital Library / Wikisource",
    publicationDate: "c. 300 BCE",
    edition: "Diogenes Laertius, Lives of Eminent Philosophers X.122–135",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://en.wikisource.org/wiki/Letter_to_Menoeceus",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Ölüm korkusu, ölçülü haz, ataraksia ve bilgece yaşam üzerine birincil mektup."
  },
  {
    sourceId: "src_epictetus_enchiridion",
    title: "Enchiridion (The Manual)",
    titleTr: "Enkheiridion (El Kitabı)",
    author: "Epictetus (recorded by Arrian)",
    philosopherIds: ["epictetus"],
    translator: "Thomas Wentworth Higginson (1823–1911, public domain)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "c. 125 CE",
    edition: "Project Gutenberg EBook #45109",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/45109",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Kontrol alanı ayrımı, yargı sorumluluğu ve Stoacı özerklik üzerine birincil eser."
  },
  {
    sourceId: "src_marcus_meditations",
    title: "Meditations",
    titleTr: "Kendime Düşünceler",
    author: "Marcus Aurelius",
    philosopherIds: ["marcus_aurelius"],
    translator: "Not listed in Project Gutenberg #2680 metadata (public-domain English translation)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "c. 170–180 CE",
    edition: "Project Gutenberg EBook #2680",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/2680",
    language: "grc / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Stoacı ödev, ölümlülük, evrensel akıl ve öz-denetim üzerine birincil notlar."
  },
  {
    sourceId: "src_farabi_virtuous_city",
    title: "al-Farabi: philosophy of society and religion (SEP — referencing Mabadi' Ara' Ahl al-Madina al-Fadila)",
    titleTr: "El-Medinetü'l-Fâzıla (SEP İkincil Akademik Referans)",
    author: "Al-Farabi (discussed in SEP entry)",
    philosopherIds: ["farabi"],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman (SEP)",
    publisher: "Stanford University (Stanford Encyclopedia of Philosophy)",
    publicationDate: "c. 940 CE (SEP entry, 2016)",
    edition: "SEP Secondary Reference Entry (modern Walzer OUP translation is copyrighted)",
    sourceType: "academic_encyclopedia_entry",
    referencedPrimaryWork: {
      title: "Mabadi' Ara' Ahl al-Madina al-Fadila (On the Perfect State)",
      titleTr: "El-Medinetü'l-Fâzıla (Erdemli Şehir)",
      author: "Al-Farabi",
      originalPublicationDate: "c. 940 CE",
      note: "Modern kritik baskı ve İngilizce çeviri (R. Walzer, OUP 1985) teliflidir; birincil metin yerel olarak barındırılmaz."
    },
    consultedEvidenceSource: {
      sourceType: "academic_encyclopedia_entry",
      title: "al-Farabi: philosophy of society and religion",
      publisher: "Stanford Encyclopedia of Philosophy",
      canonicalUrl: "https://plato.stanford.edu/entries/al-farabi-soc-rel/"
    },
    canonicalUrl: "https://plato.stanford.edu/entries/al-farabi-soc-rel/",
    language: "en (referencing ar primary work)",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_secondary_reference_record",
    provenanceNotes: "Birincil eser (El-Medinetü'l-Fâzıla) doğrudan çevrimiçi kamu malı sürüm olarak doğrulanamadığından fiilen başvurulan ikincil akademik ansiklopedi (SEP) maddesi ayrı sınıflandırılmıştır."
  },
  {
    sourceId: "src_descartes_meditations",
    title: "Meditations on First Philosophy",
    titleTr: "İlk Felsefe Üzerine Meditasyonlar",
    author: "René Descartes",
    philosopherIds: ["descartes"],
    translator: "John Veitch (first published 1853, reprinted 1901; public domain)",
    editor: null,
    publisher: "Wikisource",
    publicationDate: "1641 (1901 Veitch reprint)",
    edition: "Wikisource Public Domain Edition (John Veitch translation, 1901)",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://en.wikisource.org/wiki/Meditations_on_First_Philosophy",
    language: "la / fr / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Yöntemsel kuşku, Cogito, zihin-beden ikiciliği ve rasyonalist kesinlik arayışının birincil eseri. Önceki hatalı Project Gutenberg #59 (Discourse on the Method, 1637) bağlantısı doğrulanmış Wikisource Meditations on First Philosophy (Veitch 1901) sürümüyle düzeltildi."
  },
  {
    sourceId: "src_spinoza_ethics",
    title: "Ethics (Ethica, ordine geometrico demonstrata)",
    titleTr: "Etika",
    author: "Baruch Spinoza",
    philosopherIds: ["spinoza"],
    translator: "R. H. M. Elwes (public domain English reference)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1677",
    edition: "Project Gutenberg EBook #3800",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/3800",
    language: "la / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Töz monizmi, nedensel belirlenimcilik ve zorunluluğun akılla kavranması olarak özgürlük üzerine birincil eser."
  },
  {
    sourceId: "src_hume_enquiry",
    title: "An Enquiry Concerning Human Understanding",
    titleTr: "İnsan Anlığı Üzerine Bir Soruşturma",
    author: "David Hume",
    philosopherIds: ["hume"],
    translator: null,
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1748",
    edition: "Project Gutenberg EBook #9662",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/9662",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Ampirizm, tümevarım sorunu, nedensellik ve bağdaşırcı özgürlük-zorunluluk uzlaşısı üzerine birincil eser."
  },
  {
    sourceId: "src_hume_treatise",
    title: "A Treatise of Human Nature",
    titleTr: "İnsan Doğası Üzerine Bir İnceleme",
    author: "David Hume",
    philosopherIds: ["hume"],
    translator: null,
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1739–1740",
    edition: "Project Gutenberg EBook #4705",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/4705",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Olan-olması gereken (is-ought) ayrımı, algılar demeti olarak benlik ve ahlaki duygudaşlık üzerine birincil eser."
  },
  {
    sourceId: "src_kant_groundwork",
    title: "Fundamental Principles of the Metaphysic of Morals (Groundwork of the Metaphysics of Morals)",
    titleTr: "Ahlak Metafiziğinin Temellendirilmesi",
    author: "Immanuel Kant",
    philosopherIds: ["kant"],
    translator: "Thomas Kingsmill Abbott (public domain English reference)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1785",
    edition: "Project Gutenberg EBook #5682",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/5682",
    language: "de / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "İyi istenç, ödev etiği, koşulsuz buyruk, insanlık formülü ve ahlaki özerklik üzerine birincil eser."
  },
  {
    sourceId: "src_kant_cpr",
    title: "Critique of Practical Reason",
    titleTr: "Pratik Aklın Eleştirisi",
    author: "Immanuel Kant",
    philosopherIds: ["kant"],
    translator: "Thomas Kingsmill Abbott (public domain English reference)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1788",
    edition: "Project Gutenberg EBook #5683",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/5683",
    language: "de / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Ahlak yasası, pratik özgürlük ve özerklik postulatları üzerine birincil eser."
  },
  {
    sourceId: "src_bentham_principles",
    title: "An Introduction to the Principles of Morals and Legislation",
    titleTr: "Ahlak ve Yasama İlkelerine Giriş",
    author: "Jeremy Bentham",
    philosopherIds: ["bentham"],
    translator: null,
    editor: null,
    publisher: "Wikisource / Clarendon Press (public domain)",
    publicationDate: "1789",
    edition: "1823 Revised Public Domain Edition",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://en.wikisource.org/wiki/An_Introduction_to_the_Principles_of_Morals_and_Legislation",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Klasik nicel faydacılık, fayda ilkesi ve acı-haz ölçütü üzerine birincil eser."
  },
  {
    sourceId: "src_mill_on_liberty",
    title: "On Liberty",
    titleTr: "Özgürlük Üzerine",
    author: "John Stuart Mill",
    philosopherIds: ["mill"],
    translator: null,
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1859",
    edition: "Project Gutenberg EBook #34901",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/34901",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Zarar ilkesi, düşünce ve ifade özgürlüğü, çoğunluğun tiranlığı ve bireysellik üzerine birincil eser."
  },
  {
    sourceId: "src_mill_utilitarianism",
    title: "Utilitarianism",
    titleTr: "Faydacılık",
    author: "John Stuart Mill",
    philosopherIds: ["mill"],
    translator: null,
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1861–1863",
    edition: "Project Gutenberg EBook #11224",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/11224",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Nitelikli haz ayrımı, sonuççu ahlak ve fayda ile adalet/haklar ilişkisi üzerine birincil eser."
  },
  {
    sourceId: "src_nietzsche_bge",
    title: "Beyond Good and Evil",
    titleTr: "İyinin ve Kötünün Ötesinde",
    author: "Friedrich Nietzsche",
    philosopherIds: ["nietzsche"],
    translator: "Helen Zimmern (public domain English reference)",
    editor: null,
    publisher: "Project Gutenberg",
    publicationDate: "1886",
    edition: "Project Gutenberg EBook #4363",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/4363",
    language: "de / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Perspektivizm, dogmatik hakikat eleştirisi ve değerlerin yeniden değerlendirilmesi üzerine birincil eser."
  },
  {
    sourceId: "src_nietzsche_genealogy",
    title: "The Genealogy of Morals (The Complete Works, Vol. 13)",
    titleTr: "Ahlakın Soykütüğü Üzerine",
    author: "Friedrich Nietzsche",
    philosopherIds: ["nietzsche"],
    translator: "Horace Barnett Samuel & J. M. Kennedy (public domain)",
    editor: "Oscar Levy",
    publisher: "Project Gutenberg",
    publicationDate: "1887",
    edition: "Project Gutenberg EBook #52319",
    sourceType: "primary_philosophical_work",
    canonicalUrl: "https://www.gutenberg.org/ebooks/52319",
    language: "de / en",
    accessDate: "2026-12-08",
    licenseStatus: "public_domain",
    redistributionPermission: "public_domain_excerpt_and_original_summary",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Ahlaki kavramların tarihsel kökeni, suçluluk ve değer eleştirisi üzerine birincil eser."
  },
  {
    sourceId: "src_sartre_existentialism",
    title: "Jean-Paul Sartre (SEP — referencing Existentialism Is a Humanism, 1946)",
    titleTr: "Varoluşçuluk Bir Hümanizmadır (SEP İkincil Akademik Referans)",
    author: "Jean-Paul Sartre (discussed in SEP entry)",
    philosopherIds: ["sartre"],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman (SEP)",
    publisher: "Stanford University (Stanford Encyclopedia of Philosophy)",
    publicationDate: "1946 (SEP entry)",
    edition: "SEP Secondary Reference Entry (primary work Éditions Nagel 1946 is copyrighted)",
    sourceType: "academic_encyclopedia_entry",
    referencedPrimaryWork: {
      title: "Existentialism Is a Humanism (L'existentialisme est un humanisme)",
      titleTr: "Varoluşçuluk Bir Hümanizmadır",
      author: "Jean-Paul Sartre",
      originalPublicationDate: "1946",
      note: "Telifli birincil eser; doğrudan metin kopyalanmaz, ikincil akademik referans (SEP) ile eşleştirilmiştir."
    },
    consultedEvidenceSource: {
      sourceType: "academic_encyclopedia_entry",
      title: "Jean-Paul Sartre",
      publisher: "Stanford Encyclopedia of Philosophy",
      canonicalUrl: "https://plato.stanford.edu/entries/sartre/"
    },
    canonicalUrl: "https://plato.stanford.edu/entries/sartre/",
    language: "en (referencing fr primary work)",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_secondary_reference_record",
    provenanceNotes: "Birincil eser telifli olduğundan bağlantı ikincil Stanford Felsefe Ansiklopedisi maddesine gider; birincil eser olarak sınıflandırılmaz."
  },
  {
    sourceId: "src_sartre_being_nothingness",
    title: "Jean-Paul Sartre (SEP — referencing Being and Nothingness, 1943)",
    titleTr: "Varlık ve Hiçlik (SEP İkincil Akademik Referans)",
    author: "Jean-Paul Sartre (discussed in SEP entry)",
    philosopherIds: ["sartre"],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman (SEP)",
    publisher: "Stanford University (Stanford Encyclopedia of Philosophy)",
    publicationDate: "1943 (SEP entry)",
    edition: "SEP Secondary Reference Entry (primary work Gallimard 1943 is copyrighted)",
    sourceType: "academic_encyclopedia_entry",
    referencedPrimaryWork: {
      title: "Being and Nothingness (L'Être et le Néant)",
      titleTr: "Varlık ve Hiçlik",
      author: "Jean-Paul Sartre",
      originalPublicationDate: "1943",
      note: "Telifli birincil eser; ikincil akademik referans (SEP) ile eşleştirilmiştir."
    },
    consultedEvidenceSource: {
      sourceType: "academic_encyclopedia_entry",
      title: "Jean-Paul Sartre",
      publisher: "Stanford Encyclopedia of Philosophy",
      canonicalUrl: "https://plato.stanford.edu/entries/sartre/"
    },
    canonicalUrl: "https://plato.stanford.edu/entries/sartre/",
    language: "en (referencing fr primary work)",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_secondary_reference_record",
    provenanceNotes: "Birincil eser telifli olduğundan bağlantı ikincil Stanford Felsefe Ansiklopedisi maddesine gider; birincil eser olarak sınıflandırılmaz."
  },
  {
    sourceId: "src_arendt_human_condition",
    title: "Hannah Arendt (SEP — referencing The Human Condition, 1958)",
    titleTr: "İnsanlık Durumu (SEP İkincil Akademik Referans)",
    author: "Hannah Arendt (discussed in SEP entry)",
    philosopherIds: ["hannah_arendt"],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman (SEP)",
    publisher: "Stanford University (Stanford Encyclopedia of Philosophy)",
    publicationDate: "1958 (SEP entry)",
    edition: "SEP Secondary Reference Entry (primary work University of Chicago Press 1958 is copyrighted)",
    sourceType: "academic_encyclopedia_entry",
    referencedPrimaryWork: {
      title: "The Human Condition",
      titleTr: "İnsanlık Durumu",
      author: "Hannah Arendt",
      originalPublicationDate: "1958",
      note: "Telifli birincil eser; ikincil akademik referans (SEP) ile eşleştirilmiştir."
    },
    consultedEvidenceSource: {
      sourceType: "academic_encyclopedia_entry",
      title: "Hannah Arendt",
      publisher: "Stanford Encyclopedia of Philosophy",
      canonicalUrl: "https://plato.stanford.edu/entries/arendt/"
    },
    canonicalUrl: "https://plato.stanford.edu/entries/arendt/",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_secondary_reference_record",
    provenanceNotes: "Birincil eser telifli olduğundan bağlantı ikincil Stanford Felsefe Ansiklopedisi maddesine gider; birincil eser olarak sınıflandırılmaz."
  },
  {
    sourceId: "src_arendt_eichmann",
    title: "Hannah Arendt (SEP — referencing Eichmann in Jerusalem, 1963)",
    titleTr: "Kötülüğün Sıradanlığı (SEP İkincil Akademik Referans)",
    author: "Hannah Arendt (discussed in SEP entry)",
    philosopherIds: ["hannah_arendt"],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman (SEP)",
    publisher: "Stanford University (Stanford Encyclopedia of Philosophy)",
    publicationDate: "1963 (SEP entry)",
    edition: "SEP Secondary Reference Entry (primary work Viking Press 1963 is copyrighted)",
    sourceType: "academic_encyclopedia_entry",
    referencedPrimaryWork: {
      title: "Eichmann in Jerusalem: A Report on the Banality of Evil",
      titleTr: "Kötülüğün Sıradanlığı: Adolf Eichmann Kudüs'te",
      author: "Hannah Arendt",
      originalPublicationDate: "1963",
      note: "Telifli birincil eser; ikincil akademik referans (SEP) ile eşleştirilmiştir."
    },
    consultedEvidenceSource: {
      sourceType: "academic_encyclopedia_entry",
      title: "Hannah Arendt",
      publisher: "Stanford Encyclopedia of Philosophy",
      canonicalUrl: "https://plato.stanford.edu/entries/arendt/"
    },
    canonicalUrl: "https://plato.stanford.edu/entries/arendt/",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_secondary_reference_record",
    provenanceNotes: "Birincil eser telifli olduğundan bağlantı ikincil Stanford Felsefe Ansiklopedisi maddesine gider; birincil eser olarak sınıflandırılmaz."
  },
  {
    sourceId: "src_sep_epistemology",
    title: "Stanford Encyclopedia of Philosophy — Epistemology",
    titleTr: "Stanford Felsefe Ansiklopedisi — Epistemoloji",
    author: "Matthias Steup & Ram Neta",
    philosopherIds: [],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman",
    publisher: "Stanford University (SEP)",
    publicationDate: "2024",
    edition: "SEP Reference Entry",
    sourceType: "academic_encyclopedia_entry",
    canonicalUrl: "https://plato.stanford.edu/entries/epistemology/",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Akademik ansiklopedi referansı; makale metni kopyalanmaz, yalnızca özgün kavram özetleri için kaynak bağlanır."
  },
  {
    sourceId: "src_sep_free_will",
    title: "Stanford Encyclopedia of Philosophy — Free Will",
    titleTr: "Stanford Felsefe Ansiklopedisi — Özgür İrade",
    author: "Timothy O'Connor & Christopher Franklin",
    philosopherIds: [],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman",
    publisher: "Stanford University (SEP)",
    publicationDate: "2022",
    edition: "SEP Reference Entry",
    sourceType: "academic_encyclopedia_entry",
    canonicalUrl: "https://plato.stanford.edu/entries/freewill/",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Özgür irade, determinizm, bağdaşırcılık ve bağdaşmazcılık ayrımları için akademik referans."
  },
  {
    sourceId: "src_sep_ethics",
    title: "Stanford Encyclopedia of Philosophy — Moral Relativism & Normative Ethics",
    titleTr: "Stanford Felsefe Ansiklopedisi — Ahlaki Görecelik ve Normatif Etik",
    author: "Chris Gowans",
    philosopherIds: [],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman",
    publisher: "Stanford University (SEP)",
    publicationDate: "2021",
    edition: "SEP Reference Entry",
    sourceType: "academic_encyclopedia_entry",
    canonicalUrl: "https://plato.stanford.edu/entries/moral-relativism/",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Betimleyici ve normatif ahlaki görecelik ayrımı için akademik referans."
  },
  {
    sourceId: "src_sep_political",
    title: "Stanford Encyclopedia of Philosophy — Social Contract & Political Legitimacy",
    titleTr: "Stanford Felsefe Ansiklopedisi — Toplum Sözleşmesi ve Siyasal Meşruiyet",
    author: "Fabienne Peter",
    philosopherIds: [],
    translator: null,
    editor: "Edward N. Zalta & Uri Nodelman",
    publisher: "Stanford University (SEP)",
    publicationDate: "2023",
    edition: "SEP Reference Entry",
    sourceType: "academic_encyclopedia_entry",
    canonicalUrl: "https://plato.stanford.edu/entries/legitimacy/",
    language: "en",
    accessDate: "2026-12-08",
    licenseStatus: "copyrighted_academic_reference",
    redistributionPermission: "metadata_and_original_summary_only",
    retrievalMethod: "web_metadata_audit",
    verificationStatus: "verified_bibliographic_record",
    provenanceNotes: "Siyasal otorite ve toplum sözleşmesi kuramları için akademik referans."
  }
];

export const SOURCE_REGISTRY = Object.freeze(
  RAW_SOURCES.map(src => {
    const bibliographicMetadataHash = deterministicContentHash(
      `${src.sourceId}|${src.title}|${src.author}|${src.canonicalUrl}|${src.edition}|${src.translator || ""}|${src.sourceType}`
    );
    const consultedEvidenceSource = src.consultedEvidenceSource || {
      sourceType: src.sourceType,
      title: src.title,
      publisher: src.publisher,
      canonicalUrl: src.canonicalUrl
    };
    const referencedPrimaryWork = src.referencedPrimaryWork || (
      src.sourceType === "primary_philosophical_work"
        ? {
            title: src.title,
            titleTr: src.titleTr,
            author: src.author,
            originalPublicationDate: src.publicationDate
          }
        : null
    );
    return Object.freeze({
      ...src,
      sourceVersion: SOURCE_REGISTRY_VERSION,
      referencedPrimaryWork: referencedPrimaryWork ? Object.freeze(referencedPrimaryWork) : null,
      consultedEvidenceSource: Object.freeze(consultedEvidenceSource),
      bibliographicMetadataHash,
      // Explicitly null: full original source documents are NOT locally mirrored or hashed in this repository
      sourceDocumentHash: null,
      originalTextInspected: false,
      verificationLimitations: Object.freeze([
        "original_full_text_not_locally_mirrored_or_hashed",
        "destination_verified_via_bibliographic_metadata_audit_only",
        ...(src.sourceType !== "primary_philosophical_work"
          ? ["consulted_url_is_secondary_encyclopedia_not_primary_work"]
          : [])
      ]),
      // Backward-compatible alias explicitly documented as metadata-only hash
      contentHash: bibliographicMetadataHash
    });
  })
);

export function getSourceCoverageSummary() {
  const primary = SOURCE_REGISTRY.filter(s => s.sourceType === "primary_philosophical_work");
  const secondary = SOURCE_REGISTRY.filter(s => s.sourceType !== "primary_philosophical_work");
  const secondaryWithPrimaryRef = secondary.filter(s => Boolean(s.referencedPrimaryWork));
  const thematicSecondary = secondary.filter(s => !s.referencedPrimaryWork);
  return {
    registryVersion: SOURCE_REGISTRY_VERSION,
    totalSources: SOURCE_REGISTRY.length,
    verifiedPrimarySources: primary.length,
    secondaryAcademicSources: secondary.length,
    secondaryReferencingCopyrightedPrimaryWork: secondaryWithPrimaryRef.length,
    thematicEncyclopediaEntries: thematicSecondary.length,
    primaryCoverageRate: Number((primary.length / SOURCE_REGISTRY.length).toFixed(4)),
    originalFullTextsHashed: SOURCE_REGISTRY.filter(s => s.sourceDocumentHash !== null).length
  };
}

export const SOURCE_BY_ID = Object.freeze(
  Object.fromEntries(SOURCE_REGISTRY.map(s => [s.sourceId, s]))
);

export function validateSourceRecord(src) {
  const errors = [];
  if (!src || typeof src !== "object") return { valid: false, errors: ["source_not_object"] };
  const required = ["sourceId", "title", "author", "sourceType", "canonicalUrl", "licenseStatus", "redistributionPermission", "verificationStatus"];
  for (const field of required) {
    if (!src[field] || typeof src[field] !== "string") errors.push(`missing_${field}`);
  }
  if (src.sourceType && !SOURCE_TYPES.includes(src.sourceType)) {
    errors.push(`invalid_sourceType:${src.sourceType}`);
  }
  if (src.canonicalUrl && !/^https:\/\//i.test(src.canonicalUrl)) {
    errors.push("canonicalUrl_must_be_https");
  }
  if (src.verificationStatus === "unverified" || src.sourceType === "unverified_external_material") {
    errors.push("unverified_source_cannot_support_verified_claims");
  }
  return { valid: errors.length === 0, errors };
}

export function getSourcesByPhilosopher(philosopherId) {
  return SOURCE_REGISTRY.filter(s => Array.isArray(s.philosopherIds) && s.philosopherIds.includes(philosopherId));
}
