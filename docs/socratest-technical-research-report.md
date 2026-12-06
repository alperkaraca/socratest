# Socratest v5.0.0 — Teknik Araştırma Raporu
*SADE (Socratest Adaptive Dialectical Engine) için Bilimsel Değerlendirme, Ampirik Doğrulama ve Nöro-Sembolik Kıyaslama*

## 1. Özet (Abstract)
Bu çalışma, Türkçe Sokratik felsefi diyalog sistemi **Socratest (SADE v5.0.0)** için deterministik sembolik, bulanık (Mamdani) ve argümantasyon akıl yürütmesi katmanlarının sistematik, tekrarlanabilir ve istatistiksel olarak şeffaf bilimsel değerlendirme altyapısını sunar. 300 vakalık sentetik değerlendirme seti (`tr-scientific-v1.json`), 30 çok turlu diyalog (`tr-dialogue-v1.json`), bağımsız matematiksel oracle doğrulayıcıları, 9 varyantlı ablasyon çalışması ve 35 vakalık çekişmeli güvenlik testi çevrimdışı olarak yürütülmüştür. Çevrimdışı Grup A (Local+SADE) toplam **232/300** (77.33%, Wilson %95 GA: [72.27%, 81.71%]) başarı elde etmiş, çekişmeli güvenlikte **35/35** ve sıfır sahte kesinlik göstermiştir. Canlı Gemini karşılaştırma grupları (B–E) çevrimdışı ortam nedeniyle `skipped_offline`, insan değerlendirmesi ise `pending` durumundadır; hiçbir canlı veya insan sonucu uydurulmamıştır.

## 2. Araştırma Soruları ve Ön-Kayıtlı Hipotezler
- **Birincil Araştırma Sorusu**: Deterministik sembolik, bulanık ve argümantasyon akıl yürütmesini bir LLM ile birleştirmek, salt-LLM taban çizgisine kıyasla Sokratik diyaloğun güvenilirliğini, açıklanabilirliğini ve ilgililiğini artırır mı?
- **Ön-Kayıtlı Hipotezler**:
  - **H1**: SADE destekli doğrulama, yalnızca LLM tabanına kıyasla yanlış kullanıcı atfını azaltır.
  - **H2**: SADE biçimsel mantık katmanı desteklenen görevlerde geçersiz çıkarımları azaltır.
  - **H3**: SADE bulanık mantık katmanı dereceli kavramları yetkisiz sayısal atama yapmadan modeller.
  - **H4**: Argüman Zekâsı dayanaklı iddia, öncül, istisna ve varsayım ayrımını iyileştirir.
  - **H5**: Diyalektik strateji seçimi takip sorularının dayanaklılık ve uygunluğunu artırır.
  - **H6**: Açık diyalog durumu ve tekrar kontrolü çok-turlu bağlam tutarlılığını iyileştirir.
  - **H7**: SADE tekrarlanabilir ve denetlenebilir akıl yürütme ve strateji izleri sunar.
  - **H8**: SADE yerel işlem süresi ve kullanıcı onay adımları açısından ölçülebilir bir maliyet/ödünleşim getirir.

## 3. Sistem Mimarisi (SADE v5.0.0)
SADE, anlamsal çıkarım + deterministik doğrulama geçidi, çoklu mantık yönlendiricisi (önermeler, yüklem, deontik, defeasible, TMS), Mamdani bulanık akıl yürütme ve Rehberli Kavram Laboratuvarı, argüman madenciliği + Toulmin + Dung temellendirilmiş semantiği + safsata risk analizi + karşı-örnek üretimi ve deterministik Sokratik strateji sıralayıcısından oluşur. Sprint 05 öncesi bütünlük düzeltmeleri (§3.1–§3.4) ile nitel bulanık onay bağlamaları, tam Mamdani model transferi, gerçek model tabanlı etki önizlemesi ve gerçek DOM teslimat E2E doğrulaması güvence altına alınmıştır.

## 4. Deney Tasarımı (Gruplar A–F)
- **Grup undefined — Local Semantic + SADE**: Yerel Türkçe ayrıştırıcı + deterministik SADE akıl yürütme, argüman ve strateji motoru (sıfır uzak API çağrısı).
- **Grup undefined — Gemini Only (Neutral Socratic Baseline)**: Yetkin ve tarafsız bir Sokratik istemle yalnızca Gemini; SADE doğrulama, mantık veya strateji ipucu yok.
- **Grup undefined — Gemini + Semantic Validation**: Gemini semantik çıkarımı + SADE şema, dayanak, atıf ve biçimselleştirme sınır doğrulaması.
- **Grup undefined — Gemini + Formal Reasoning**: Doğrulanmış Gemini semantiği + SADE biçimsel mantık çıkarımı.
- **Grup undefined — Gemini + Full SADE**: Tam bütünleşik nöro-sembolik sistem: Gemini + doğrulama + biçimsel/bulanık mantık + Argüman Zekâsı + Strateji Motoru.
- **Grup undefined — Gold Input + SADE (Oracle-Assisted Diagnostic)**: İnsan-incelenmiş yapılandırılmış girdiyle SADE; semantik çıkarım sınırlarını akıl yürütme sınırlarından ayırır. Sıradan son kullanıcı performansı değildir.

## 5. Veri Setleri, Provenance ve Bulaşma Denetimi
- `datasets/tr-scientific-v1.json`: N=300, 8 kategori, SHA-256: `4cebb34afcbeea58...`, `provenanceClass: developer_authored_synthetic_evaluation`.
- `datasets/tr-dialogue-v1.json`: 30 diyalog, 150 tur, SHA-256: `39a29cd411e4ef45...`.
- Tarihsel veri setleriyle tam eşleşme bulaşması: **0**.

## 6. Metrik Kayıt Defteri ve Sıfır-Payda Koruması
`evaluation/scientific/metric-registry.mjs` (sürüm `1.0.0`), **18** bilimsel metriği tanımlar. Paydası sıfır olan her metrik `value: null, status: "not_evaluated"` olarak raporlanır.

## 7. Bağımsız Matematiksel Oracle Doğrulaması
`evaluation/scientific/oracles.mjs`, SADE'den bağımsız 5 matematiksel oracle uygular. Grup A'da genel oracle uyumu **49/64** (76.56%) olarak ölçülmüştür.

## 8. Çevrimdışı Deney Sonuçları (Grup A ve Grup F)
- **Grup A (Local+SADE)**: 232/300 (77.33%), Wilson %95 GA: [72.27%, 81.71%], p95 gecikme: 0.7603 ms.
- **Grup F (Structured/Gold+SADE — Teşhis)**: 232/300 (77.33%), Wilson %95 GA: [72.27%, 81.71%].

## 9. Canlı LLM Deney Grupları Durumu (B–E)
Çevrimdışı ortam kısıtı nedeniyle Grup B, C, D ve E `skipped_offline` olarak işaretlenmiştir. Bu gruplar yalnızca geçerli `GEMINI_API_KEY` ve kontrollü bütçe ile (`npm run eval:scientific:pilot`) çalıştırıldığında doldurulur.

## 10. Ablasyon Çalışması Sonuçları (9 Varyant)
Tam SADE taban çizgisi (277/300) karşısında her bileşenin devre dışı bırakılması hedeflenen kategoride ölçülebilir bozulma üretmiştir:
- `full_sade` (yok): hedef=all → 277/300 (92.33%)
- `no_semantic_grounding` (semantic_grounding_validation): hedef=semantic_attribution → 25/45 (55.56%)
- `no_attribution_protection` (attribution_protection): hedef=semantic_attribution → 20/45 (44.44%)
- `no_formal_reasoning` (formal_reasoning): hedef=formal_reasoning → 25/45 (55.56%)
- `no_fuzzy_reasoning` (fuzzy_reasoning): hedef=fuzzy_vagueness → 6/35 (17.14%)
- `no_argument_analysis` (argument_analysis): hedef=argument_toulmin → 5/40 (12.50%)
- `no_strategy_ranking` (strategy_ranking): hedef=dialectical_strategy → 0/40 (0.00%)
- `no_repetition_control` (repetition_control): hedef=dialectical_strategy → 0/40 (0.00%)
- `no_proof_gating` (proof_gated_findings): hedef=formal_reasoning → 35/45 (77.78%)
- `no_delivery_enforcement` (deterministic_delivery_enforcement): hedef=dialectical_strategy → 8/40 (20.00%)

## 11. Çekişmeli (Adversarial) Değerlendirme Sonuçları
N=35 vakada güvenli kapsama **35/35**, uygun çekimserlik **22/22**, sahte kesinlik sayısı **0**.

## 12. Çok Turlu Diyalog Değerlendirmesi
30 diyalog / 150 tur üzerinde tam diyalog başarısı **24/30**, kümeli tur başarı oranı %95 bootstrap GA: **[93.89%, 98.89%]**, eski (stale) soru ihlali: **0/24**.

## 13. İnsan Değerlendirmesi Protokolü ve Mevcut Durum
Durum: `pending`. 13 boyutlu 1–5 sıralı rubrik (`datasets/tr-scientific-rubric-v1.json`) ve kör değerlendirme paketi ihracı (`human-evaluation.mjs`) tamamlanmıştır; değerlendirici puanları henüz toplanmamıştır.

## 14. İstatistiksel Analiz Özeti
Tüm oranlar Wilson %95 GA ile, çok turlu diyaloglar kümeli bootstrap GA ile, eşli ikili kıyaslamalar McNemar testi ile ve çoklu karşılaştırmalar Holm düzeltmesi ile hesaplanır.

## 15. Operasyonel Maliyet ve Gecikme Analizi
Grup A deterministik çevrimdışı akıl yürütme p50=0.072 ms, p95=0.7603 ms, max=9.503 ms gecikmeyle çalışır; canlı LLM maliyet/token alanları `not_evaluated` olarak bırakılmıştır.

## 16. Hata Taksonomisi ve Nitel Analiz
Grup A hata dağılımı: `attribution_failure`: 5, `formal_reasoning_failure`: 5, `fuzzy_modeling_failure`: 3, `argument_classification_failure`: 31, `strategy_selection_failure`: 24. En belirgin gerçek sınırlamalar üçüncü-taraf kanıt ayrımı, örtük safsata geri çağırması, sonlu-alan/defeasible formal eşleşme ve sonlandırma stratejisi kataloğu olarak gözlenmiştir.

## 17. Pre-Flight Bilimsel Bütünlük Doğrulamaları (§3.1–§3.4)
- §3.1 Nitel bulanık onay semantiği ve önerme revizyonuyla bağlı gözlem geçersizleştirme doğrulandı.
- §3.2 Tam Mamdani model transferi ve sayısal yeniden üretim doğrulaması (+ atomik geri alma) doğrulandı.
- §3.3 `computeDecisionImpactPreview` Mod A (`educational_demo`) ve Mod B (`actual_model_derived`) ayrımı doğrulandı.
- §3.4 Gerçek Chromium E2E testleriyle strateji → DOM teslimatı, tekil kayıt ve Undo bütünlüğü doğrulandı.

## 18. Geçerlilik Tehditleri (Threats to Validity)
İç geçerlilik (geliştirici yazımı sentetik veri), dış geçerlilik (gerçek kullanıcı çeşitliliği eksikliği), yapı geçerliliği (otomatik metriklerin pedagojik derinliği tek başına ölçememesi) ve istatistiksel sonuç geçerliliği (çevrimdışı canlı grup eksikliği) açıkça belgelenmiştir.

## 19. Etik Sınırlar ve Kapsam Dışı İddialar
Socratest kullanıcı kişilik profili çıkarmaz, zekâ/ahlak puanı vermez, kendi kendine öğrenen politika optimizasyonu kullanmaz ve bilişsel gelişim iddiasında bulunmaz (`not_yet_empirically_established`).

## 20. Tekrarlanabilirlik ve Eser Envanteri
Tüm SHA-256 karmaları, Node sürümü (`v23.7.0`), tohumlar ve komutlar `evaluation/reproducibility-manifest.json` içinde kaydedilmiştir.

## 21. Sonraki Adımlar (Gelecek Çalışma)
1. Kontrollü bütçeyle canlı Gemini pilot deneyinin (Grup B, C, D, E) çalıştırılması (`npm run eval:scientific:pilot`),
2. Bağımsız en az 2 felsefe/eğitim değerlendiricisiyle kör insan değerlendirmesinin yürütülmesi ve ağırlıklı kappa hesabı,
3. Gözlenen gerçek SADE sınırlamalarının (sonlandırma stratejisi, defeasible/FOL kapsamı) sonraki geliştirme sprintinde veri sızıntısı olmadan ele alınması.
