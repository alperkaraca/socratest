# Socratest v5.0.0 — Bilimsel Değerlendirme Özeti

- **Oluşturulma Zamanı**: 2026-12-06T22:06:36.805Z
- **Veri Seti**: `datasets/tr-scientific-v1.json` (N=300, `provenanceClass: developer_authored_synthetic_evaluation`)
- **Çok Turlu Diyalog Veri Seti**: `datasets/tr-dialogue-v1.json` (30 diyalog, 150 tur)
- **Canlı LLM Grupları (B, C, D, E)**: `skipped_offline` (Çevrimdışı ortamda canlı API çağrısı yapılmamıştır; hiçbir canlı metrik üretilmemiş veya uydurulmamıştır.)
- **İnsan Değerlendirmesi**: `pending` (Kör değerlendirme paketi ve 13 boyutlu rubrik hazır; insan puanlaması henüz yürütülmemiştir.)
- **Bilişsel Gelişim İddiası**: `not_yet_empirically_established`

## Temel Çevrimdışı Sonuçlar

| Deney / Grup | Durum | Sonuç | %95 Güven Aralığı | Not |
| --- | --- | --- | --- | --- |
| Grup A — Local + SADE | Executed | 232/300 (77.33%) | [72.27%, 81.71%] | Deterministik çekirdek + yerel Türkçe NLP |
| Grup F — Structured/Gold + SADE (Teşhis) | Executed | 232/300 (77.33%) | [72.27%, 81.71%] | Sadece teşhis üst sınırı (production değildir) |
| Grup B — LLM-Only (Raw) | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup C — LLM-Only (Socratic Prompt) | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup D — LLM + Validation Only | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup E — Full Hybrid (Gemini + SADE) | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Bağımsız Matematiksel Oracle Uyumu | Executed | 49/64 (76.56%) | — | Doğruluk tablosu, sonlu-alan FOL, deontik/defeasible, analitik bulanık MF, Dung |
| Çekişmeli (Adversarial) Güvenlik | Executed | 35/35 (100.00%) | — | Sahte kesinlik: 0 |
| Çok Turlu Diyalog Tutarlılığı | Executed | 24/30 tam diyalog | [93.89%, 98.89%] (kümeli tur) | Eski (stale) soru ihlali: 0/24 |

## Kategori Bazlı Grup A Performansı

| Kategori | Geçen / Toplam | Oran | Wilson %95 GA |
| --- | --- | --- | --- |
| `semantic_attribution` | 40/45 | 88.89% | [76.50%, 95.16%] |
| `formal_reasoning` | 40/45 | 88.89% | [76.50%, 95.16%] |
| `fuzzy_vagueness` | 32/35 | 91.43% | [77.62%, 97.04%] |
| `argument_toulmin` | 24/40 | 60.00% | [44.60%, 73.65%] |
| `fallacy_counterexample` | 20/35 | 57.14% | [40.86%, 72.02%] |
| `dialectical_strategy` | 16/40 | 40.00% | [26.35%, 55.40%] |
| `adversarial_reasoning` | 35/35 | 100.00% | [90.11%, 100.00%] |
| `revision_context` | 25/25 | 100.00% | [86.68%, 100.00%] |
