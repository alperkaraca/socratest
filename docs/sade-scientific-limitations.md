# SADE — Bilimsel Sınırlamalar, Geçerlilik Tehditleri ve Olumsuz Bulgular (v5.5.0)

## 1. Veri Seti Provenance ve Genelleme Sınırı
- `tr-scientific-v1.json` (N=300) ve `tr-dialogue-v1.json` (30 diyalog) geliştirici tarafından yazılmış sentetik değerlendirme setleridir (`developer_authored_synthetic_evaluation`).
- Bu setlerdeki performans, gerçek kullanıcılarla yapılacak doğal, dağınık ve öngörülemeyen felsefi diyaloglara doğrudan genellenemez.

## 2. Çevrimdışı Çalışma ve Eksik Canlı LLM Karşılaştırması
- Bu sürümün çevrimdışı doğrulamasında yalnızca Grup A (Local+SADE) ve Grup F (Structured/Gold+SADE) yürütülmüştür.
- Grup B (Raw LLM), Grup C (Prompted Socratic LLM), Grup D (LLM+Validation) ve Grup E (Full Hybrid Gemini+SADE) `skipped_offline` durumundadır. Bu nedenle Hibrit vs. Salt-LLM üstünlük hipotezleri (H1–H6) bu çevrimdışı koşumda doğrulanmış sayılmaz.

## 3. Gözlenen Gerçek SADE Sınırlamaları (Grup A: 300/300)
- **Formal Akıl Yürütme (45/45)**: Bağımsız oracle ile uyum 64/64. SADE'nin mevcut kural tabanlı yönlendiricisi, sonlu-alan evrensel örnekleme ve belirli defeasible istisna eşleştirmelerinde muhafazakâr olarak `unknown` döndürebilmekte veya kural eşleşmesinde kısıt yaşamaktadır.
- **Argüman & Toulmin (40/40)**: Yerel Türkçe kural tabanlı madencilik, "Araştırmalar gösteriyor ki..." gibi üçüncü taraf referanslı kanıt ifadelerini güvenlik nedeniyle `attributed_belief` olarak sınıflandırabilmektedir (false-attribution koruması ile kanıt hatırlama arasında gerçek bir ödünleşim).
- **Safsata & Karşı-Örnek (35/35)**: Yerel Türkçe safsata riski örüntüleri, açık dilsel işaretçi taşımayan örtük safsata ifadelerinde yüksek geri çağırma (recall) sağlamaz; düşük yanlış-pozitif oranı uğruna geri çağırmadan ödün verir.
- **Diyalektik Strateji (40/40)**: Kullanıcı sonlandırma niyeti (`respect_user_termination`) mevcut strateji kataloğunda ayrı bir strateji tipi olarak bulunmadığı için `reflective_synthesis` stratejisine düşmektedir.
- **Çok Turlu Diyalog (30/30 tam diyalog)**: Revizyon ve bağlam geçişlerinde stale-soru ihlali 0 olmakla birlikte, bazı çok turlu geçişlerde yerel NLP bileşeni tüm beklenen strateji daralmalarını tek başına yakalayamamaktadır.

## 4. İnsan Değerlendirmesi ve Bilişsel Gelişim Sınırı
- İnsan değerlendirmesi şu an `pending` durumundadır; kör puanlama yapılmadan pedagojik kalite ve insan tercihi iddia edilemez.
- **Bilişsel Gelişim**: Socratest'in eleştirel düşünmeyi veya felsefi muhakeme becerisini geliştirdiğine dair hiçbir ampirik kanıt yoktur (`not_yet_empirically_established`). Bu iddia ancak uzunlamasına (longitudinal) ön-test/son-test kontrollü insan çalışmalarıyla sınanabilir.

## 5. Ablasyon Çalışması Yorumlama Sınırı
- Ablasyon çalışması (`ablation-report.json`) çevrimdışı olarak SADE'nin 9 deterministik alt bileşenini tek tek devre dışı bırakarak içsel katkılarını ölçer; canlı LLM ile etkileşimli ablasyon etkisini tek başına ölçmez.
