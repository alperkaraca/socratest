# Socratest — Ürün Vizyonu, Felsefi Deneyim ve Sprint 05.5 Hazırlık Raporu (v5.0.0 Addendum)

## 1. Socratest'in Dört Temel Sütunu (§32)
Socratest'in uzun vadeli ürün mimarisi dört temel deneyim etrafında örgütlenir:
1. **Sokratik Diyalog** — *Düşüncelerini sorgula.*
2. **Felsefi Portre** — *Kendi felsefi yaklaşımını keşfet.*
3. **Felsefi Yolculuk** — *Yeni düşünsel alanlara yolculuk et.*
4. **Felsefi Evrim** — *Düşüncelerinin zaman içerisindeki değişimini incele.*

Temel tasarım ilkesi: **Teknik Karmaşıklık, Deneyimsel Sadelik** (*Technical Complexity, Experiential Simplicity*). Son kullanıcı sembolik mantık, bulanık mantık, argümantasyon teorisi veya yapay zekâ bilmek zorunda değildir. **SADE zekâyı sağlar, Socratest deneyimi sunar, filozof olan kullanıcıdır.**

## 2. Tarihsel Kullanıcı Deneyimi Karşılaştırması (§33)
- **Orijinal Sürüm (`31fde595e0ab4e3ebca5ba43c4cced1282021b10`)**: Sade, doğal, jargonsuz ve yönlendirmeyen Türkçe Sokratik soru üslubu (kasıtlı olarak zayıflatılmadan değerlendirilmiştir). Ancak üçüncü-taraf atıf koruması, istisna/değer çatışması ayrımı, revizyon takibi ve bileşen dayanaklı soru izi (StrategyTrace) bulunmamaktadır.
- **v4.1.0 Temel Çizgisi (`3fc89ecfbebf86e8525ff75421b013c17fd9626b`) → v5.0.0**: Tüm deterministik SADE akıl yürütme ve güvenlik mekanizmalarını son kullanıcıya teknik jargon sızdırmadan (`30/30` jargonsuz, `30/30` yönlendirmesiz) arka planda çalıştırır.
- **Sınır**: Canlı LLM kontrollü deneyim karşılaştırması (`skipped_offline`) ve kör insan değerlendirmesi (`pending`) henüz yürütülmemiştir; bu nedenle otomatik mimari kıyaslama, insan felsefi derinlik algısının yerine konulamaz.

## 3. Felsefi Portre Bilimsel Sınırları ve Mevcut Vektör Denetimi (§37)
Mevcut `index.html` içindeki 5 eksenli felsefi vektör, tutarlılık skoru ve filozof eşleştirme algoritması incelenmiştir:
- **Sınır 1 — Kısa Diyalog Koruması**: 3 turdan kısa bir diyalog kapsamlı bir dünya görüşünü belirleyemez (`MIN_TURNS_FOR_PORTRAIT_SYNTHESIS = 3`, `establishesCompleteWorldview: false`).
- **Sınır 2 — Sezgisel Yakınlık vs. Kalibre Olasılık**: Filozof benzerlik yüzdeleri istatistiksel/kalibre olasılık değildir; `src/contracts/philosophical-portrait-contract.js` içinde `epistemicCategory: "heuristic_similarity"` ve `isCalibratedProbability: false` olarak zorunlu etiketlenir.
- **Sınır 3 — 7 Ayrı Epistemik Kategori**: `user_confirmed_position`, `context_dependent_belief`, `inferred_tendency`, `unresolved_question`, `hypothetical_interpretation`, `heuristic_similarity`, `insufficient_evidence`.
- **Sınır 4 — Kullanıcı İtiraz Özgürlüğü**: Her portre kaydı `userCanDisagree: true` taşır ve tüm kişisel ifadeler diyalog kanıt kimliklerine (`evidenceIds`) bağlanır.

## 4. Diyaloglar Arası Felsefi Süreklilik Tasarımı (§38)
`createDialogueContinuitySeed` sözleşmesi, önerilen bir sorunun yeni bir diyaloğun başlangıç noktası olmasını sağlar:
- Taşınan üstveri: `parentDialogueId`, `originatingQuestion`, `relatedConcept`, `unresolvedIssue`, `userConsentForContextTransfer`.
- **Gizlilik ve Bütünlük Kuralı**: `userConsentForContextTransfer` açıkça `true` olmadıkça önceki diyaloğa ait onaylı önermeler (`relevantConfirmedPropositions`) yeni diyaloğa aktarılmaz ve önceki diyalog asla üzerine yazılmaz (`overwritesParentDialogue: false`).
- Kalıcı oturumlar arası felsefi bellek **Sprint 06** kapsamındadır; Sprint 05'te uygulanmamıştır.

## 5. Sprint 05.5 Hazırlık Durumu (§36)
Aşağıdaki arayüz özellikleri **Sprint 05'te tamamlanmış olarak sunulmaz**; yalnızca veri sözleşmeleri ve değerlendirme temelleri hazırlanmıştır:
- Kişiselleştirilmiş Felsefi Portre Arayüzü: `planned_sprint_05_5`
- Kanıt Dayanaklı Mayötik Sentez Arayüzü: `planned_sprint_05_5`
- Resimli Filozof Yakınlıkları ve Benzerlik/Fark Kartları: `planned_sprint_05_5`
- Genişletilebilir Filozof Açıklamaları ve Keşfet Kısayolları: `planned_sprint_05_5`
- Sokrates'in Son Sorusu ve Doğrudan Yeni Diyalog Başlatma: `planned_sprint_05_5`
- Portre ve Süreklilik Veri Sözleşmeleri (`src/contracts/philosophical-portrait-contract.js`): `ready_in_v5_0_0`

## 6. Gelecek SADE Çekirdek Bağımsızlığı Denetimi (§39)
| Katman | Modüller | Alan Bağımsızlığı |
| --- | --- | --- |
| Genel Amaçlı SADE Çekirdeği | `src/core/*`, `src/reasoning/*`, `src/reasoning/fuzzy/*` (lab preset hariç), `src/argumentation/relations.js`, `src/strategy/ranking.js`, `src/strategy/trace.js` | Yüksek — UI, Gemini API, LocalStorage ve felsefe arketiplerinden bağımsız |
| Türkçe / Felsefe Alan Katmanı | `src/semantic/local-semantic-provider.js`, `src/argumentation/mining.js`, `src/argumentation/schemes.js`, `src/strategy/question-templates.js`, `src/contracts/philosophical-portrait-contract.js` | Alan-özel (Türkçe NLP ve Sokratik felsefe şablonları) |
| Uygulama & API Bağdaştırıcıları | `index.html`, `src/adapters/*`, `functions/api/*` | Socratest UI, Cloudflare Workers ve Gemini sözleşmesine özgü |

Gelecek uygulamalar (**Kalorimetre** — Beslenme Karar Zekâsı; **Küçük Çiftlik** — Stratejik Simülasyon Zekâsı) genel amaçlı SADE çekirdeğini UI ve depolama bağımlılığı olmadan tüketebilecek şekilde ayrık tutulmuştur; bu entegrasyonlar Sprint 05'te uygulanmamış ve uygulamalar arası ortak kişisel veri deposu açılmamıştır.
