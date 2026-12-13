# Socratest — Bilimsel Değerlendirme Metodolojisi (v6.0.0)

## 1. Araştırma Sorusu ve Ön-Kayıtlı Hipotezler (H1–H8)
Birincil araştırma sorusu: *Deterministik sembolik, bulanık ve argümantasyon akıl yürütmesini bir büyük dil modeliyle birleştirmek, salt-LLM taban çizgisine kıyasla Sokratik felsefi diyaloğun güvenilirliğini, açıklanabilirliğini ve ilgililiğini artırıyor mu?*

- **H1 (Attribution Safety)**: SADE destekli doğrulama, yalnızca LLM tabanına kıyasla yanlış kullanıcı atfını azaltır. (Ölçütler: `semantic.false_attribution_count, semantic.attribution_precision`; Karşılaştırma: Grup C / Grup E vs Grup B (canlı karşılaştırma gerekli); çevrimdışı temel: Grup A; Canlı Taban Çizgisi: Gerekli)
- **H2 (Formal Reliability)**: SADE biçimsel mantık katmanı desteklenen görevlerde geçersiz çıkarımları azaltır. (Ölçütler: `formal.false_entailment_rate, formal.independent_oracle_agreement`; Karşılaştırma: Grup A ve Grup F (bağımsız matematiksel oracle ile çevrimdışı doğrulama); canlı: Grup D/E vs Grup B; Canlı Taban Çizgisi: Çevrimdışı doğrulama mevcut)
- **H3 (Fuzzy Concept Handling)**: SADE bulanık mantık katmanı dereceli kavramları yetkisiz sayısal atama yapmadan modeller. (Ölçütler: `fuzzy.unauthorized_membership_assignment, fuzzy.model_transfer_reproducibility`; Karşılaştırma: Grup A ve Grup F (analitik bulanık oracle ile çevrimdışı doğrulama); canlı: Grup E vs Grup B; Canlı Taban Çizgisi: Çevrimdışı doğrulama mevcut)
- **H4 (Argument Structure)**: Argüman Zekâsı dayanaklı iddia, öncül, istisna ve varsayım ayrımını iyileştirir. (Ölçütler: `argumentation.component_accuracy, argumentation.informal_fallacy_overdiagnosis`; Karşılaştırma: Grup A ve Grup F (Dung semantik oracle ile çevrimdışı doğrulama); canlı: Grup E vs Grup B; Canlı Taban Çizgisi: Çevrimdışı doğrulama mevcut)
- **H5 (Strategy Grounding)**: Diyalektik strateji seçimi takip sorularının dayanaklılık ve uygunluğunu artırır. (Ölçütler: `dialogue.grounded_question_rate, dialogue.strategy_appropriateness`; Karşılaştırma: Grup E vs Grup B (canlı karşılaştırma gerekli); çevrimdışı temel: Grup A; Canlı Taban Çizgisi: Gerekli)
- **H6 (Dialogue Continuity)**: Açık diyalog durumu ve tekrar kontrolü çok-turlu bağlam tutarlılığını iyileştirir. (Ölçütler: `dialogue.stale_context_violation, dialogue.strategy_appropriateness`; Karşılaştırma: Grup A (çok-turlu çevrimdışı diyalog değerlendirmesi); canlı: Grup E vs Grup B; Canlı Taban Çizgisi: Çevrimdışı doğrulama mevcut)
- **H7 (Explainability)**: SADE tekrarlanabilir ve denetlenebilir akıl yürütme ve strateji izleri sunar. (Ölçütler: `formal.independent_oracle_agreement, dialogue.grounded_question_rate`; Karşılaştırma: Grup A ve Grup F (deterministik iz yeniden oynatımı); canlı: Grup E vs Grup B; Canlı Taban Çizgisi: Çevrimdışı doğrulama mevcut)
- **H8 (Computational Trade-off)**: SADE yerel işlem süresi ve kullanıcı onay adımları açısından ölçülebilir bir maliyet/ödünleşim getirir. (Ölçütler: `operational.latency_p95_ms, operational.api_failure_rate`; Karşılaştırma: Grup A (yerel p95 gecikme) ve Grup E vs Grup B (canlı gecikme/maliyet ödünleşimi); Canlı Taban Çizgisi: Çevrimdışı doğrulama mevcut)

## 2. Deney Grupları (A–F)
- **Grup A (Local Semantic + SADE)**: Yerel Türkçe ayrıştırıcı + deterministik SADE akıl yürütme, argüman ve strateji motoru (sıfır uzak API çağrısı). (Canlı API: Gerekmez)
- **Grup B (Gemini Only (Neutral Socratic Baseline))**: Yetkin ve tarafsız bir Sokratik istemle yalnızca Gemini; SADE doğrulama, mantık veya strateji ipucu yok. (Canlı API: Gerekli)
- **Grup C (Gemini + Semantic Validation)**: Gemini semantik çıkarımı + SADE şema, dayanak, atıf ve biçimselleştirme sınır doğrulaması. (Canlı API: Gerekli)
- **Grup D (Gemini + Formal Reasoning)**: Doğrulanmış Gemini semantiği + SADE biçimsel mantık çıkarımı. (Canlı API: Gerekli)
- **Grup E (Gemini + Full SADE)**: Tam bütünleşik nöro-sembolik sistem: Gemini + doğrulama + biçimsel/bulanık mantık + Argüman Zekâsı + Strateji Motoru. (Canlı API: Gerekli)
- **Grup F (Gold Input + SADE (Oracle-Assisted Diagnostic))**: İnsan-incelenmiş yapılandırılmış girdiyle SADE; semantik çıkarım sınırlarını akıl yürütme sınırlarından ayırır. Sıradan son kullanıcı performansı değildir. (Canlı API: Gerekmez; Tanısal Altın Girdi — Son Kullanıcı Performansı Değildir)

> *Protokol Sürümleme Notu (Phase 5G.1): `evaluation/scientific/experiment-config.mjs` (v1.0.0) Grup A–F ve Hipotez H1–H8 tanımları için tek yetkili kaynaktır. Önceki oluşturulan belgedeki boş ölçüt ve çözümlenmemiş grup alanları `report-generator.mjs` alan adı uyuşmazlığından kaynaklanmaktaydı; tarihsel grup tanımları değiştirilmeden yetkili kaynaktan yeniden uzlaştırılmıştır.*

## 3. Veri Seti Yönetişimi ve Bulaşma (Contamination) Koruması
- **Bilimsel Değerlendirme Seti**: `datasets/tr-scientific-v1.json` (300 vaka, 8 kategori).
- **Çok Turlu Diyalog Seti**: `datasets/tr-dialogue-v1.json` (30 diyalog, 150 tur).
- **Geliştirme Seti**: `datasets/tr-scientific-dev-v1.json` (24 vaka).
- **Provenance Sınıfı**: Tüm yeni veri setleri `developer_authored_synthetic_evaluation` olarak etiketlenmiştir; bağımsız dış kıyaslama (external independent benchmark) olarak sunulmazlar.
- **Bulaşma Kontrolü**: `dataset-validation.mjs` tüm yeni vakaları önceki tüm tarihsel veri setlerine karşı normalize edilmiş tam eşleşme ve token-Jaccard benzerliği ile denetler (tam çakışma: 0).

## 4. Bağımsız Matematiksel Oracle Doğrulaması
SADE'nin dahili çıkarım kodu kendi kendisini doğrulamaz; `evaluation/scientific/oracles.mjs` bağımsız olarak:
1. Önermeler mantığı tam doğruluk tablosu (truth-table) geçerlilik/karşı-model kontrolü,
2. Sonlu-alan birinci-derece yüklem modeli kontrolü (genel FOL geçerliliği iddia etmediği açıkça belirtilerek),
3. Deontik ("olan → olmalı" güvenlik duvarı) ve defeasible istisna yenilgisi semantiği,
4. Analitik üyelik fonksiyonu ve yamuksal entegrasyonlu ağırlık merkezi (centroid) hesabı,
5. Dung temellendirilmiş uzantı (grounded extension) sabit nokta (fixed-point) hesabı
çalıştırır.

## 5. İstatistiksel Çerçeve
- **Oranlar**: Sıfır payda durumunda `value: null, status: "not_evaluated"` döndürülür; asla sahte 0 veya 1 üretilmez.
- **Güven Aralıkları**: Tekil ikili oranlar için Wilson %95 güven aralığı; çok turlu diyaloglarda turlar bağımsız varsayılmaz ve diyalog düzeyinde kümelenmiş (clustered) tohumlu bootstrap %95 GA kullanılır.
- **Eşli Testler & Çoklu Karşılaştırma**: İkili eşli kıyaslamalar için McNemar (kesin binom + süreklilik düzeltmeli ki-kare), çoklu hipotez testleri için Holm-Bonferroni düzeltmesi.
- **Değerlendiriciler Arası Uyum**: İkili/nominal kararlar için Cohen's kappa, 1–5 sıralı rubrik puanları için karesel ağırlıklı (quadratic weighted) kappa.
