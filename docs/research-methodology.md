# Socratest — Bilimsel Değerlendirme Metodolojisi (v5.5.0)

## 1. Araştırma Sorusu ve Ön-Kayıtlı Hipotezler (H1–H8)
Birincil araştırma sorusu: *Deterministik sembolik, bulanık ve argümantasyon akıl yürütmesini bir büyük dil modeliyle birleştirmek, salt-LLM taban çizgisine kıyasla Sokratik felsefi diyaloğun güvenilirliğini, açıklanabilirliğini ve ilgililiğini artırıyor mu?*

- **H1**: SADE destekli doğrulama, yalnızca LLM tabanına kıyasla yanlış kullanıcı atfını azaltır. (Ölçüt: ``; Karşılaştırma: undefined)
- **H2**: SADE biçimsel mantık katmanı desteklenen görevlerde geçersiz çıkarımları azaltır. (Ölçüt: ``; Karşılaştırma: undefined)
- **H3**: SADE bulanık mantık katmanı dereceli kavramları yetkisiz sayısal atama yapmadan modeller. (Ölçüt: ``; Karşılaştırma: undefined)
- **H4**: Argüman Zekâsı dayanaklı iddia, öncül, istisna ve varsayım ayrımını iyileştirir. (Ölçüt: ``; Karşılaştırma: undefined)
- **H5**: Diyalektik strateji seçimi takip sorularının dayanaklılık ve uygunluğunu artırır. (Ölçüt: ``; Karşılaştırma: undefined)
- **H6**: Açık diyalog durumu ve tekrar kontrolü çok-turlu bağlam tutarlılığını iyileştirir. (Ölçüt: ``; Karşılaştırma: undefined)
- **H7**: SADE tekrarlanabilir ve denetlenebilir akıl yürütme ve strateji izleri sunar. (Ölçüt: ``; Karşılaştırma: undefined)
- **H8**: SADE yerel işlem süresi ve kullanıcı onay adımları açısından ölçülebilir bir maliyet/ödünleşim getirir. (Ölçüt: ``; Karşılaştırma: undefined)

## 2. Deney Grupları (A–F)
- **Grup undefined (Local Semantic + SADE)**: Yerel Türkçe ayrıştırıcı + deterministik SADE akıl yürütme, argüman ve strateji motoru (sıfır uzak API çağrısı). (Canlı API: Gerekmez)
- **Grup undefined (Gemini Only (Neutral Socratic Baseline))**: Yetkin ve tarafsız bir Sokratik istemle yalnızca Gemini; SADE doğrulama, mantık veya strateji ipucu yok. (Canlı API: Gerekmez)
- **Grup undefined (Gemini + Semantic Validation)**: Gemini semantik çıkarımı + SADE şema, dayanak, atıf ve biçimselleştirme sınır doğrulaması. (Canlı API: Gerekmez)
- **Grup undefined (Gemini + Formal Reasoning)**: Doğrulanmış Gemini semantiği + SADE biçimsel mantık çıkarımı. (Canlı API: Gerekmez)
- **Grup undefined (Gemini + Full SADE)**: Tam bütünleşik nöro-sembolik sistem: Gemini + doğrulama + biçimsel/bulanık mantık + Argüman Zekâsı + Strateji Motoru. (Canlı API: Gerekmez)
- **Grup undefined (Gold Input + SADE (Oracle-Assisted Diagnostic))**: İnsan-incelenmiş yapılandırılmış girdiyle SADE; semantik çıkarım sınırlarını akıl yürütme sınırlarından ayırır. Sıradan son kullanıcı performansı değildir. (Canlı API: Gerekmez)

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
