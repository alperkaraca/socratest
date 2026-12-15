# SADE Araştırma Konsolu Kullanım Kılavuzu ve Pilot Öncesi Operasyonel Kontrol Listesi

**Proje:** SocraTest / SADE  
**Proje Sahibi ve Baş Geliştirici:** Alper Karaca (https://github.com/alperkaraca)  
**Kaynak Depo:** https://github.com/alperkaraca/socratest  
**Aktif Protokol:** `sade-track-a-human-usability@1.1.0` (SHA-256: `8650ee80c68503a5a1833c2918e6a32fcc1e87ea9815f66249181e28cd320711`)  
**SDK Sürümü:** `0.1.0-rc.1` (`dist/index.js` SHA-256: `69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc`)  
**Mevcut Aşama Durumu:** `RESEARCH_CONSOLE_LOCALLY_VERIFIED` · `REMOTE_CI_PENDING_NEW_VERIFICATION` · `HUMAN_PILOT_EVIDENCE = NOT_CONDUCTED`

## 1. Yerel Başlatma (Yalnızca `127.0.0.1`)

SADE Araştırma Konsolu gerçek çevrimdışı `@sade-local-rc/core@0.1.0-rc.1` tarball paketini depo kökü dışında geçici bir klasöre kurar, yetkili şema/analitik motorunu (`evaluation/protocols/human-pilot-schema.mjs` + `pilot-analytics.mjs`) tarayıcı paketi olarak derler ve yalnızca yerel `127.0.0.1` arayüzünde sunar:

```bash
npm run sade:research
```

Varsayılan port `4174` üzerinden `http://127.0.0.1:4174/` adresi açılır. Farklı bir port için:

```bash
node scripts/build-sade-research.mjs --serve --port 4180
```

## 2. Mimari ve Güvenlik Sınırları

- **Sıfır İç Bağımlılık:** `pilots/sade-research-console/` klasörü `src/` dizininden hiçbir doğrudan import yapmaz; gömülü SADE İddia Atölyesi gerçek yerel tarball kurulumunu kullanır.
- **İzole Çalışma Alanı:** SADE İddia Atölyesi yerel `iframe` (`./workbench/index.html`) içinde çalışır; atölye anlık görüntüleri (`snapshot`) bilimsel deney paketleriyle karışmaz.
- **Sıfır Dış Ağ & Telemetri:** Harici CDN, analitik, bulut senkronizasyonu, Cloudflare Worker/D1 veya canlı LLM çağrısı yoktur.
- **Gözlemci Modu Geçişi:** Katılımcı Modundan Gözlemci / Araştırmacı Moduna geçiş açık bir onay penceresiyle ayrılmıştır. Bu ayrım yalnızca katılımcının değerlendirme rubriklerini yanlışlıkla görmesini önleyen **yerel arayüz korumasıdır**; kriptografik kimlik doğrulama değildir.

## 3. Oturum Yaşam Döngüsü ve Katılımcı / Gözlemci Akışı

1. **Katılımcı Modu — Gönüllü Onay (`AWAITING_CONSENT`):** 7 maddelik Türkçe bilgilendirme sunulur; kişisel veri istenmez, rastgele takma kod (`P01-XXXX`) üretilir. Zorunlu katılım onayı verilmeden görevlere geçilemez; isteğe bağlı serbest metin onayı varsayılan olarak kapalıdır.
2. **Standart 6 Görev (`READY` → `IN_PROGRESS` ↔ `TASK_PAUSED`):** Track A `1.1.0` sırasıyla `T1_CONFIRM_PREMISE`–`T6_SNAPSHOT_RESTORE` görevleri yönlendirici olmayan Türkçe yönergelerle sunulur; beklenen cevap veya rubrik ipucu gösterilmez.
3. **Çekilme Hakkı (`WITHDRAWN`):** Katılımcı istediği an **Çalışmadan Çekil** düğmesiyle oturumu sonlandırabilir; ek veri toplanmaz.
4. **Gözlemci Değerlendirmesi:** Her görev için durum (`completed`, `completed_with_assistance`, `failed`, `skipped`, `aborted_by_participant`, `missing`), yardım düzeyi (`L0_none`–`L3_observer_intervention`) ve hata kategorisi varsayılan olarak **Değerlendirilmedi** başlar. `comprehensionScore` (`0`, `1`, `2`) yalnızca `T3_PROOF_INSPECTOR` görevinde etkindir ve `conditionalEntailmentUnderstood` değerini (`2 => true`, `0|1 => false`, `null => null`) otomatik türetir.
5. **Güvenlik Olayı Durdurma (`SAFETY_STOPPED`):** `privacy_incident`, `data_loss_event`, `unexpected_app_error` veya `proof_replay_mismatch` olaylarından herhangi biri kaydedildiğinde oturum derhal `SAFETY_STOPPED` durumuna geçer ve kabul kapısını başarısız kılar.
6. **Yerel Dışa Aktarım, Silme ve CLI Raporlama:** Dışa aktarılan JSON paketi doğrudan CLI ile doğrulanabilir:

```bash
node evaluation/protocols/pilot-report-generator.mjs --records /path/to/sade-research-bundle-1.1.0.json --format markdown
```

## 4. Araştırmacı Pilot Öncesi Operasyonel Kontrol Listesi

Gerçek insan gönüllülerle ilk oturumu başlatmadan önce aşağıdaki 10 adımı sırasıyla doğrulayın:

- [ ] **Temiz Yerel Başlatma:** `npm run sade:research` çıktısında aktif protokolün `sade-track-a-human-usability@1.1.0` (`8650ee80...`) ve SDK SHA-256 değerinin `69fe6e2e...` olduğunu doğrulayın.
- [ ] **Ağ ve Kayıt Ortamı:** Bilgisayarda ekran/ses kaydının kapalı olduğunu ve tarayıcı eklentilerinin (şifre yöneticisi, üçüncü taraf kayıt araçları) devre dışı olduğunu kontrol edin.
- [ ] **Önceki Prova Verilerinin Temizliği:** Gözlemci Modu → **Yerel Veri & Silme** sekmesinden varsa eski `simulated_run` prova kayıtlarını temizleyin.
- [ ] **Kanıt Etiketi (Provenance):** Gerçek gönüllü oturumu için `human_participant`, geliştirici provaları için mutlaka `simulated_run` seçili olduğunu doğrulayın.
- [ ] **Katılımcı Görüş Ayrımı:** Katılımcı bilgisayara oturmadan önce **Katılımcı Modu** ekranına dönün; Gözlemci rubriklerinin görünmediğini teyit edin.
- [ ] **Takma Kod & PII Kontrolü:** Katılımcının adını, e-postasını veya kimliğini herhangi bir alana yazmadığından emin olun; yalnızca rastgele `P01-XXXX` kodunu kullanın.
- [ ] **Birincil Oturum Kilidi:** Aynı katılımcı için tekrar oturumu açılırsa ilk oturumun birincil (`Primary`) olarak kilitli kaldığını ve tekrar oturumunun izole raporlandığını bilin.
- [ ] **Güvenlik Durdurma Hazırlığı:** Beklenmedik hata, veri kaybı, gizlilik şüphesi veya `proof_replay_mismatch` gözlenirse oturumu derhal **Güvenlik Olayları** sekmesinden `SAFETY_STOPPED` ile sonlandırın.
- [ ] **Dışa Aktarım & Git Hijyeni:** Oturum sonunda JSON paketini yerel klasöre dışa aktarın; katılımcı dışa aktarımlarını **asla** Git deposuna eklemeyin (`evaluation/protocols/repo-hygiene.mjs` ile denetleyin).
- [ ] **Ekran Okuyucu ve Erişilebilirlik Notu:** Otomatik klavye/DOM kontrolleri yapılmış olmakla birlikte manuel ekran okuyucu testi henüz yürütülmemiştir (`SCREEN_READER_MANUAL_TEST = NOT_CONDUCTED`); erişilebilirlik ihtiyacı olan katılımcılara oturum öncesi bilgi verin.


## Phase 5G.2.5 — Operasyonel Bütünlük ve Güvenilirlik Güncellemeleri

- **Varsayılan Güvenli Kanıt Kaynağı (`simulated_run`):** Konsol her açılışta ve her sıfırlamada `simulated_run` ile başlar. Gerçek gönüllü oturumu (`human_participant`) yalnızca Gözlemci Modundaki 3 onay kutulu **Gerçek İnsan Pilotu Aktivasyonu** penceresi tamamlandığında açılır ve gönüllü onayı verildiği anda kilitlenir (sonradan yükseltilemez; güvenlik olayları da aynı kilitli kaynağı miras alır).
- **Görev Yaşam Döngüsü ve Monotonik Sayaç:** Görevler yalnızca Track A `1.1.0` sırasıyla yürütülür (`PENDING -> ACTIVE -> PAUSED -> AWAITING_OBSERVER_REVIEW -> RECORDED/SKIPPED`). Katılımcı **Görevi Bitirdim (Süreyi Durdur)** düğmesine bastığında süre anında dondurulur; gözlemci değerlendirme süresi görev süresine eklenmez. `completeSession()` tüm 6 görev sonlandırılmadan oturumu kapatmaz.
- **Kontrollü İddia Atölyesi İzolasyonu (`?researchMode=1&protocol=1.1.0`):** Araştırma Konsolu içinde açılan Workbench rehberli başlangıç çubuğunu ve Sokratik soru kartını gizler, görev başlatılana kadar kilit perdesiyle korunur ve yeni katılımcıda `postMessage` ile temizlenir (bağımsız `pilots/sade-argument-workbench/` davranışı değişmez).
- **Paket Şeması v2.0.0 ve Güvenli İçe Aktarım:** Dışa aktarılan paketler `bundleSchemaVersion: "2.0.0"` ile `sessions[]`, `sessionSequenceByParticipant` ve `primarySessionByParticipant` durumlarını korur. `1.0.0` paketleri sentetik oturum alanı uydurulmadan geriye dönük uyumlu okunur. Varsayılan içe aktarım çakışmasız idempotent birleştirme (`mergeBundle`) yapar; `safetyEvents` dizisi eksik paketler reddedilir; tam değiştirme (`replaceBundle`) açık onay kutusu gerektirir.
- **Depolama Kalıcılık Uyarısı ve Tarayıcı Eklentisi Riski:** Tarayıcı `localStorage` kalıcılığı mutlak garanti sunmaz (özel pencere, depolama temizliği veya kota aşımında veri kaybedilebilir). Yazma hataları ve bozuk JSON artık sessizce yutulmaz veya silinmez; acil yedekleme şeridi gösterilir. Her oturum sonunda JSON dışa aktarım yedeği alınmalı ve gerçek insan oturumlarında üçüncü taraf tarayıcı eklentileri kapalı temiz bir profil kullanılmalıdır.
- **Port Çakışması ve Yerel Sunucu Yönetimi:** Varsayılan port (`4174`) meşgulse süreç otomatik sonlandırılmaz; açık Türkçe hata ile `--port <yeni_port>` veya `--auto-port` seçenekleri önerilir.

## Phase 5G.2.5.1 — Final Bütünlük Kapanışı (Şema, Silme Politikası, Depolama ve Protokol Uyumu)

- **Katı `sessions[]` İzin Listesi (Bundle v2.0.0):** `sessions[]` girdileri yalnızca izin verilen alan adlarını kabul eder; bilinmeyen veya kişisel veri (`name`, `email` vb.) alanları, tutarsız `COMPLETED` durumları, yinelenen/çakışan `sessionId` kayıtları ve `records[]` / `primarySessionByParticipant` referans tutarsızlıkları atomik olarak reddedilir. `1.0.0` paketleri geriye dönük uyumludur ve eksik oturum yaşam döngüsü alanları uydurulmaz.
- **Silme Mezartaşı (Tombstone) ve Çevrimdışı Yedek Politikası:** Bir katılımcı silindiğinde ham kişisel veri veya ham kod saklanmaksızın geri döndürülemez SHA-256 silme mezartaşları (`deletionTombstones.participantCodeHashes`, `deletionTombstones.sessionIdHashes`) yerel depolamada ve v2.0.0 paketlerinde korunur. Böylece eski bir JSON dışa aktarımının `mergeBundle()` ile yanlışlıkla yeniden birleştirilmesi silinen katılımcıyı diriltemez. Yalnızca açık onaylı `replaceBundle()` (yetkili yedek geri yükleme) önceki bir yedeği yükleyebilir. **Önemli Operasyonel Kural:** Bir katılımcı verilerinin silinmesini talep ettiğinde, araştırmacı daha önce yerel diske indirilmiş eski JSON yedek dosyalarını da manuel olarak silmekle yükümlüdür.
- **Güvenlik Olayı `eventId` Çakışma Koruması:** Aynı `eventId` ile özdeş güvenlik olayı idempotent kabul edilir; aynı `eventId` altında farklı içerikli güvenlik olayı (ör. `privacy_incident` vs `data_loss_event`) çakışma olarak işaretlenir ve birleştirme atomik biçimde reddedilir (hiçbir güvenlik olayı sessizce düşürülmez).
- **Depolama Dürüstlüğü ve `localStorage` Non-CAS Sınırı:** `persistStore()` başarısız olduğunda hiçbir mutasyon (`mergeBundle`, `replaceBundle`, görev kaydı, oturum tamamlama, silme) başarı mesajı göstermez; bellek içi durum ile kalıcı depolama durumu açıkça ayrılır. `storageRevision` kontrolü çoklu sekme çakışmalarını en iyi çaba (best-effort) düzeyinde yakalar ancak `localStorage` donanımsal Compare-And-Swap (CAS) garantisi sunmaz; gerçek oturumlar tek bir tarayıcı sekmesinde yürütülmelidir.
- **Protokol `sade-track-a-human-usability@1.1.0` Uyum Denetimi:** `?researchMode=1` modunda rehberli başlangıç örneğinin (`btnStartGuidedExample`) ve deneysel Sokratik soru kartının gizlenmesi, Track A `1.1.0` protokolündeki 6 görevin (`T1`–`T6`), rubriğin ve yardımsız tamamlama (`L0_none`) ölçümünün kirlenmesini önler; protokol tanımı ve dondurulmuş SHA-256 parmak izi (`8650ee80c68503a5a1833c2918e6a32fcc1e87ea9815f66249181e28cd320711`) değişmeden korunur.

## Phase 5G.2.5.2 — Pilot Öncesi UX ve Operasyonel Kapanış Kontrol Listesi

### Gerçek İnsan Pilotu Öncesi 9 Maddelik Operasyonel Güvenlik Kontrol Listesi

1. **Ayrı, Temiz ve Eklentisiz Tarayıcı Profili:** Gerçek insan pilotu için şifre yöneticisi, reklam engelleyici, ekran kaydedici veya yapay zekâ asistanı gibi üçüncü taraf eklentilerin bulunmadığı ayrı bir temiz tarayıcı profili kullanın. *(Önemli sınır: SADE Araştırma Konsolu tarayıcı içinde çalışan bir yerel web uygulamasıdır; üçüncü taraf tarayıcı eklentilerinin kapalı olduğunu veya veri toplamadığını programatik olarak sertifikalandıramaz. Bu kontrol araştırmacının operasyonel sorumluluğundadır.)*
2. **Yalnızca `127.0.0.1` Üzerinde Yerel Çalışma:** Uygulamanın yalnızca yerel geri döngü arayüzünde (`http://127.0.0.1:<port>/`) çalıştığını, yerel ağa (`0.0.0.0`) veya dış internete açılmadığını doğrulayın.
3. **Sıfır Dış Ağ İsteği Doğrulaması:** Pilot başlamadan önce tarayıcı Geliştirici Araçları → Ağ (Network) sekmesinde yalnızca `127.0.0.1` isteklerinin oluştuğunu ve harici alan adlarına sıfır istek gönderildiğini kontrol edin.
4. **Açık Gönüllü Katılım Onayı:** Katılımcı herhangi bir göreve başlamadan önce 7 maddelik Türkçe bilgilendirmeyi okuyup açık gönüllü katılım onayını vermelidir; onay verilmeden görevler ve serbest metin alanı kilitli kalır.
5. **Gözlemci Değerlendirme Alanının Katılımcıdan Gizli Tutulması:** Katılımcı oturuma başlamadan önce konsolun **Katılımcı Modu** ekranında olduğundan emin olun; Gözlemci değerlendirme rubrikleri, kabul kapıları ve bilimsel özet katılımcıya gösterilmez.
6. **Simülasyon Kayıtlarının Gerçek İnsan Verisinden İzolasyonu:** Geliştirici provaları varsayılan olarak `simulated_run` etiketiyle izole edilir; gerçek gönüllü oturumu yalnızca Gözlemci Modundaki 3 onay kutulu aktivasyonla `human_participant` olarak başlatılır. Gerçek pilot öncesi varsa eski simülasyon kayıtlarını yerel depolamadan temizleyin.
7. **Her Oturum Sonunda Güvenli Yerel JSON Yedeği:** Tarayıcı `localStorage` kalıcılığı mutlak garanti sunmadığından, her oturum tamamlandığında JSON deney paketini (`bundleSchemaVersion: "2.0.0"`) yerel şifreli/korumalı klasöre dışa aktararak yedekleyin.
8. **Gerçek Katılımcı Verilerinin Git Deposundan Uzak Tutulması:** Katılımcı JSON paketleri, ham gözlem notları ve rapor çıktıları **asla** Git deposuna eklenmemeli veya push edilmemelidir (`node evaluation/protocols/repo-hygiene.mjs` ile doğrulayın).
9. **Protokol, SDK ve Uygulama Sürüm Kaydı:** Pilot günlüğüne oturum başında doğrulanan dondurulmuş protokol sürümü ve SHA-256 parmak izini (`sade-track-a-human-usability@1.1.0`, `8650ee80c68503a5a1833c2918e6a32fcc1e87ea9815f66249181e28cd320711`), SADE SDK artefakt SHA-256 değerini (`69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc`) ve uygulama commit SHA bilgisini kaydedin.

### Phase 5G.2.5.2 Arayüz (UX) Değişiklik Kaydı

- **Kanıt İnceleyici Kural Meta Verisi (`ruleName`):** SADE SDK sözleşmesindeki gerçek `proof.ruleName` alanı okunarak bilinen çıkarım kuralları anlaşılır Türkçe etiketlerle gösterilir (`modus_ponens` → `Modus Ponens (Koşullu Çıkarım)` vb.); eksik/bilinmeyen kural meta verisinde `undefined` veya `null` sızmadan dürüst yedek metin (`Kural bilgisi belirtilmedi`) gösterilir.
- **Önerme Kaldırma Onayı:** Onaylı bir önermeyi kaldırmadan önce hangi önermenin kaldırılacağını ve bağlı çıkarımların yeniden hesaplanacağını (bağımsız kanıtların korunacağını) bildiren erişilebilir onay çubuğu (`#removeConfirmBar`) eklendi.
- **Duyarlı (Responsive) Görev ve Oturum Durum Etiketleri:** Uzun iç durum kodları (`AWAITING_OBSERVER_REVIEW` vb.) dar ve geniş ekranlarda taşma yapmayacak biçimde okunaklı Türkçe etiketlerle (`Değerlendirme bekleniyor`) gösterilir; makine tarafından okunabilir iç enumlar (`TASK_STATES`, `SESSION_STATES`, `data-task-state`) korunur.
- **Aktif Sorgu vs Kanıt Bağlam Ayrımı:** Kanıt listesinde her kanıt kartı kendi sonucunun doğrulama durumunu açıkça belirtirken, alt bölümdeki bilimsel dürüstlük kutusu aktif sorgu bağlamını başlıkta açıkça etiketler.
- **Genişletilmiş Sade Türkçe Kavram Sözlüğü:** Katlanabilir sözlük 12 temel kavramı (`Önerme`, `Atom`, `Öncül`, `Koşullu kural`, `Kanıt`, `Revizyon`, `entailed`, `contradicted`, `both`, `unknown`, `unformalized`, `Snapshot / Restore`) yönlendirici ipucu veya kopya vermeden sade Türkçe ile açıklar.
- **Bilimsel Panel Nötr Örneklem Sunumu:** `NOT_CONDUCTED` (`N=0`) ve `IN_PROGRESS_INSUFFICIENT_SAMPLE` durumlarında `sufficientSampleForExploratoryPilot` ve `sufficientEvaluableSampleAllPrimaryEndpoints` kapıları kırmızı `BAŞARISIZ` yerine nötr örneklem bekleniyor stiliyle sunulur; ham JSON/CLI boolean değerleri ve gerçek `FAIL` kapılarının kırmızı uyarısı değişmez.
