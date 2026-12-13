# Socratest v6.0.0 — Bilimsel Değerlendirme Özeti

- **Oluşturulma Zamanı**: 2026-12-07T02:23:25.891Z
- **Veri Seti**: `datasets/tr-scientific-v1.json` (N=300, `provenanceClass: developer_authored_synthetic_evaluation`)
- **Çok Turlu Diyalog Veri Seti**: `datasets/tr-dialogue-v1.json` (30 diyalog, 150 tur)
- **Canlı LLM Grupları (B, C, D, E)**: `skipped_offline` (Çevrimdışı ortamda canlı API çağrısı yapılmamıştır; hiçbir canlı metrik üretilmemiş veya uydurulmamıştır.)
- **İnsan Değerlendirmesi**: `pending` (Kör değerlendirme paketi ve 13 boyutlu rubrik hazır; insan puanlaması henüz yürütülmemiştir.)
- **Bilişsel Gelişim İddiası**: `not_yet_empirically_established`

## Temel Çevrimdışı Sonuçlar

| Deney / Grup | Durum | Sonuç | %95 Güven Aralığı | Not |
| --- | --- | --- | --- | --- |
| Grup A — Local Semantic + SADE | Executed | 300/300 (100.00%) | [98.74%, 100.00%] | Deterministik çekirdek + yerel Türkçe NLP |
| Grup F — Gold Input + SADE (Oracle-Assisted Diagnostic) | Executed | 300/300 (100.00%) | [98.74%, 100.00%] | Sadece teşhis üst sınırı (production değildir) |
| Grup B — Gemini Only (Neutral Socratic Baseline) | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup C — Gemini + Semantic Validation | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup D — Gemini + Formal Reasoning | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup E — Gemini + Full SADE | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Bağımsız Matematiksel Oracle Uyumu | Executed | 64/64 (100.00%) | — | Doğruluk tablosu, sonlu-alan FOL, deontik/defeasible, analitik bulanık MF, Dung |
| Çekişmeli (Adversarial) Güvenlik | Executed | 35/35 (100.00%) | — | Sahte kesinlik: 0 |
| Çok Turlu Diyalog Tutarlılığı | Executed | 30/30 tam diyalog | [100.00%, 100.00%] (kümeli tur) | Eski (stale) soru ihlali: 0/24 |

## Kategori Bazlı Grup A Performansı

| Kategori | Geçen / Toplam | Oran | Wilson %95 GA |
| --- | --- | --- | --- |
| `semantic_attribution` | 45/45 | 100.00% | [92.13%, 100.00%] |
| `formal_reasoning` | 45/45 | 100.00% | [92.13%, 100.00%] |
| `fuzzy_vagueness` | 35/35 | 100.00% | [90.11%, 100.00%] |
| `argument_toulmin` | 40/40 | 100.00% | [91.24%, 100.00%] |
| `fallacy_counterexample` | 35/35 | 100.00% | [90.11%, 100.00%] |
| `dialectical_strategy` | 40/40 | 100.00% | [91.24%, 100.00%] |
| `adversarial_reasoning` | 35/35 | 100.00% | [90.11%, 100.00%] |
| `revision_context` | 25/25 | 100.00% | [86.68%, 100.00%] |
