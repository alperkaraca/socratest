# SADE — Bilimsel Sınırlamalar, Geçerlilik Tehditleri ve Olumsuz Bulgular (v7.0.0 / Phase 5G.1)

## 1. Veri Seti Provenance ve Genelleme Sınırı
- `tr-scientific-v1.json` (N=300), `tr-dialogue-v1.json` (30 diyalog) ve `evaluation/protocols/fixtures/synthetic-human-pilot-fixture.json` geliştirici tarafından yazılmış sentetik değerlendirme ve doğrulama setleridir (`developer_authored_synthetic_evaluation` / `developer_authored_synthetic_fixture`).
- Bu setlerdeki performans, gerçek kullanıcılarla yapılacak doğal, dağınık ve öngörülemeyen felsefi diyaloglara veya insan kullanılabilirliğine doğrudan genellenemez.

## 2. Çevrimdışı Çalışma ve Eksik Canlı LLM Karşılaştırması
- Çevrimdışı doğrulamada yalnızca Grup A (`Local Semantic + SADE`) ve Grup F (`Gold Input + SADE — Oracle-Assisted Diagnostic`, yalnızca tanısal üst sınır) yürütülmüştür.
- Grup B (`Gemini Only (Neutral Socratic Baseline)`), Grup C (`Gemini + Semantic Validation`), Grup D (`Gemini + Formal Reasoning`) ve Grup E (`Gemini + Full SADE`) çevrimdışı koşumda `skipped_offline` durumundadır. Bu nedenle canlı karşılaştırmalı üstünlük (`COMPARATIVE_REASONING_EVIDENCE`) şu an `NOT_ESTABLISHED` durumundadır.
- Grup F (Oracle-Assisted) hiçbir zaman olağan son kullanıcı performansı olarak raporlanmaz.

## 3. Gözlenen Gerçek SADE Sınırlamaları (Grup A: 300/300)
- **Formal Akıl Yürütme (45/45)**: Bağımsız oracle ile uyum 64/64. SADE'nin mevcut kural tabanlı yönlendiricisi, sonlu-alan evrensel örnekleme ve belirli defeasible istisna eşleştirmelerinde muhafazakâr olarak `unknown` döndürebilmekte veya kural eşleşmesinde kısıt yaşamaktadır.
- **Argüman & Toulmin (40/40)**: Yerel Türkçe kural tabanlı madencilik, "Araştırmalar gösteriyor ki..." gibi üçüncü taraf referanslı kanıt ifadelerini güvenlik nedeniyle `attributed_belief` olarak sınıflandırabilmektedir (false-attribution koruması ile kanıt hatırlama arasında gerçek bir ödünleşim).
- **Safsata & Karşı-Örnek (35/35)**: Yerel Türkçe safsata riski örüntüleri, açık dilsel işaretçi taşımayan örtük safsata ifadelerinde yüksek geri çağırma (recall) sağlamaz; düşük yanlış-pozitif oranı uğruna geri çağırmadan ödün verir.
- **Diyalektik Strateji (40/40)**: Kullanıcı sonlandırma niyeti (`respect_user_termination`) mevcut strateji kataloğunda ayrı bir strateji tipi olarak bulunmadığı için `reflective_synthesis` stratejisine düşmektedir.
- **Çok Turlu Diyalog (30/30 tam diyalog)**: Revizyon ve bağlam geçişlerinde stale-soru ihlali 0 olmakla birlikte, bazı çok turlu geçişlerde yerel NLP bileşeni tüm beklenen strateji daralmalarını tek başına yakalayamamaktadır.

## 4. İnsan Değerlendirmesi, İstatistiksel Kısıtlar ve Bilişsel Gelişim Sınırı (Phase 5G.1)
- **İnsan Pilotu ve Bağımsız Geliştirici Değerlendirmesi:** `HUMAN_PILOT_EVIDENCE = NOT_CONDUCTED` ve `INDEPENDENT_DEVELOPER_EVIDENCE = NOT_CONDUCTED`. Altyapı (`EXPERIMENTAL_INFRASTRUCTURE_READY`) hazır olsa da henüz hiçbir gerçek insan katılımcı oturumu yürütülmemiştir.
- **Küçük Örneklem & Kümeleme Kısıtı:** Track A (`sade-track-a-human-usability@1.0.0`, N=3–5 gönüllü) keşif amaçlı bir kullanılabilirlik pilotudur; popülasyon düzeyinde istatistiksel olarak anlamlı kullanılabilirlik kanıtlamaz. Aynı katılımcının tamamladığı birden fazla görev birbirinden bağımsız gözlem olarak işlenemez; birincil analiz katılımcı düzeyinde yapılır.
- **Sıfır Payda ve Eksik Veri Kuralı:** Gözlemlenmemiş veya sıfır paydalı oranlar `null` (`NOT_EVALUATED`) olarak raporlanır; hiçbir zaman `0` veya `NaN` üretilmez ve eksik görevler sessizce başarı sayılmaz.
- **Takma Ad (Pseudonymity) Sınırı:** Katılımcı kodları (`P01-XXXX`) takma adlandırma sağlar; serbest metin geri bildirimleri gözden geçirilmeden paylaşılırsa mutlak anonimlik garanti edilmez.
- **Bilişsel Gelişim:** SocraTest veya SADE'nin eleştirel düşünmeyi ya da felsefi muhakeme becerisini geliştirdiğine dair hiçbir ampirik kanıt yoktur (`not_yet_empirically_established`). Bu iddia ancak uzunlamasına (longitudinal) ön-test/son-test kontrollü insan çalışmalarıyla sınanabilir.

## 5. Ablasyon Çalışması Yorumlama Sınırı
- Ablasyon çalışması (`ablation-report.json`) çevrimdışı olarak SADE'nin 9 deterministik alt bileşenini tek tek devre dışı bırakarak içsel katkılarını ölçer; canlı LLM ile etkileşimli ablasyon etkisini tek başına ölçmez.

## 6. Phase 5G.1.5 Deneysel Bütünlük ve Güvenilirlik Sınırlamaları
- **Sıfır Gözlem Güvenlik Kanıtı Değildir:** Gerçek insan katılımcı sayısı sıfırken (`N=0`) hiçbir gizlilik veya veri kaybı olayının gözlemlenmemiş olması, ürünün gerçek dünyadaki insan kullanımında güvenli olduğunun kanıtı değildir (`zeroPrivacyIncidentsGate = NOT_EVALUATED`).
- **Alan Adı Filtrelemesinin Sınırı:** `human-pilot-schema.mjs` yasaklı kişisel veri alan adlarını (`name`, `email`, `ip`, `tckn` vb.) ve beklenmeyen iç içe geri bildirim anahtarlarını reddeder; ancak izin verilen serbest metin (`structuredFeedback.shortNote`, en fazla 280 karakter) değerlerinin içine yanlışlıkla kişisel bilgi yazılmadığını otomatik olarak garanti edemez. Gözlemci incelemesi zorunludur.
- **`.gitignore` Sınırı ve Depo Hijyeni:** `.gitignore` olağan yanlışlıkla ekleme işlemlerini engeller ancak `git add -f` ile zorla takip edilen dosyalara karşı mutlak koruma sağlamaz. Bu nedenle `evaluation/protocols/repo-hygiene.mjs` (`auditRepositoryParticipantExportHygiene`) Git tarafından takip edilen katılımcı dışa aktarım dosyalarını ayrıca denetler.
- **Onaylı Manifesto ve SHA-256 Güven Sınırı:** `evaluation/protocols/protocol-manifest.json` ve canonical SHA-256 parmak izleri, versiyon kontrolü altındaki onaylı protokol kayıtlarına göre yerel sürüklenme ve yeniden hash'lenmiş kurcalamayı tespit eder; ancak düzenlenebilir bir manifesto ve tek başına SHA-256 kriptografik dijital imza ya da mutlak kurcalanamazlık garantisi oluşturmaz.
- **Tekrarlanan Oturum Politikası:** `sade-track-a-human-usability@1.1.0` kapsamında her katılımcının sözlükbilimsel olarak en erken `sessionId` oturumu birincil oturumdur; tekrarlanan oturumlar ayrı raporlanır, birincil sonuçların üzerine yazamaz ve örneklem büyüklüğünü artırmaz. Buna karşın bütün oturumlardaki ve bağımsız `safetyEvents` kayıtlarındaki gizlilik/veri kaybı/uygulama hatası olayları genel kabul kapısını doğrudan başarısız kılar.

## 7. Phase 5G.2 Araştırma Konsolu Sınırları ve Şeffaflık Bildirimleri
- **Gözlemci Modu Geçişi Kriptografik Kimlik Doğrulama Değildir:** Katılımcı Modu ile Gözlemci / Araştırmacı Modu arasındaki onay penceresi yalnızca yerel arayüz korumasıdır; katılımcının rubrikleri yanlışlıkla görmesini engeller ancak kriptografik erişim kontrolü sağlamaz.
- **Ekran Okuyucu Doğrulaması:** Konsol semantik HTML5 ve ARIA nitelikleriyle geliştirilmiştir; ancak gerçek ekran okuyucu (VoiceOver/NVDA) ile manuel erişilebilirlik testi henüz yürütülmemiştir (`SCREEN_READER_MANUAL_TEST = NOT_CONDUCTED`).
- **Otomatik E2E Kanıtı İnsan Verisi Değildir:** Headless Chromium E2E testleri yalnızca `simulated_run` etiketiyle çalışır ve raporlama motoru tarafından `HUMAN_PILOT_EVIDENCE` hesabından kesin biçimde izole edilir.


## Phase 5G.2.5 — Operasyonel Sınırlamalar ve Kapsam Notları

- **Yerel Tarayıcı Depolaması Kalıcılık Sınırı:** `localStorage` tarayıcı profiline bağlıdır ve kalıcı arşiv yerine geçmez; hata durumları görünür kılınır ancak her oturum sonunda JSON dışa aktarım yedeği zorunlu operasyonel uygulamadır.
- **Tarayıcı Eklentileri ve Ortam İzolasyonu:** Gerçek insan pilotunda üçüncü taraf tarayıcı eklentileri (çeviri, şifre yöneticisi, yapay zeka asistanları vb.) devre dışı bırakılmış temiz bir profil kullanılmalıdır.
- **Erişilebilirlik Test Kapsamı:** `SCREEN_READER_MANUAL_TEST = NOT_CONDUCTED` — klavye ve ARIA öznitelikleri yapılandırılmıştır ancak gerçek ekran okuyucu (VoiceOver/NVDA) ile manuel denetim henüz yürütülmemiştir.
- **Bilimsel Kanıt Sınırı:** Geliştirici provaları ve otomatik Chromium E2E testleri `simulated_run` kapsamındadır; gerçek insan pilotu (`HUMAN_PILOT = NOT_CONDUCTED`), bağımsız geliştirici pilotu (`INDEPENDENT_DEVELOPER_PILOT = NOT_CONDUCTED`) ve karşılaştırmalı muhakeme üstünlüğü (`COMPARATIVE_REASONING_SUPERIORITY = NOT_ESTABLISHED`) henüz gerçekleştirilmemiştir.
