# SADE Katılımcı Deneyimi Katmanı (Participant Experience Layer) — Kullanım ve Ölçüm Kılavuzu

**Faz:** Phase 5G.2.5.3-R2.2 — Final Scientific Acceptance & Human Pilot Readiness\
**Temel İlkeler:** *Simplify the interaction, preserve the scientific objective.* · *The human is not being tested. The system is.*\
**Proje:** SocraTest / SADE (`alperkaraca/socratest`)\
**SDK:** `@sade-local-rc/core@0.1.0-rc.1` (SHA-256: `69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc`)\
**Tarihsel Taslak Protokol (byte düzeyinde korunur):** `evaluation/protocols/drafts/track-a-participant-experience-v1.0.0.json` (`status: "draft"`, SHA-256: `e38a98cb4d9d84bdfe0655a272780869265533bf377619001273a9e6a4f1ee90`; önceki R2.1: `38c9655bac7b073717426abcfb4cbfe6fe5396e4301e710c15c16eb6ad134fe5`; önceki R2: `e424609457be8b39ea4810c881d1e33c9464f4a0d8d9e7ff209716f8f491e3b5`; ilk R1: `be0ed93a23d50f1c08783917613091f8cf0a3ae1c4327a46cdc4c32d05f7b28a`)\
**Önerilen Dondurma Adayı (Freeze Candidate):** `evaluation/protocols/track-a-participant-experience-v1.0.0.json` (`status: "frozen"`, SHA-256: `60dae85a6301ba014728ba24e48a28dfcd5faae47bd1a402d83fbb0ecc518997`)\
**Doğrulama ve Pilot Durum Özeti:**
- **Engineering verification:** `LOCAL_PASS_CI_PENDING`
- **Freeze candidate:** `OWNER_APPROVED`
- **Manual screen-reader verification:** `NOT_CONDUCTED`
- **Human pilot evidence:** `NOT_CONDUCTED`
- **Real participant data collected:** `ZERO`

## 1. Amaç, Yol Haritası Sürekliliği ve Mimari Sınır

SADE Katılımcı Deneyimi Katmanı (`pilots/sade-participant-experience/`), mevcut insan pilotunun bilimsel hedeflerini değiştirmek için değil, katılımcının kullandığı aracı sadeleştirmek için tasarlanmıştır.

- **Ana Yol Haritası Değişmez:** Ayrı protokol sürümlemesi (`sade-track-a-participant-experience@1.0.0`), yeni bir araştırma yönü oluşturmak için değil, yalnızca etkileşim katmanındaki yöntem değişikliğinin bilimsel izlenebilirliğini korumak içindir. Ana geliştirme yol haritası ve gelecekteki öğrenme hedefleri değişmemektedir.
- **Gerçek SDK Kullanımı ve Muhafazakâr Anlam Sınırı:** Hem UX1 hem UX2 aynı SDK-tabanlı muhafazakâr biçimselleştirme sınırından (`buildPropositionDraft`) geçer; SDK'nın `unformalized` kararı opak atom üretimiyle aşılmaz, normatif ifadeler betimleyici kurala dönüştürülmez, olumsuz ifadeler olumlu karşılıklarla yanlış eşlenmez ve anlamsal olarak aynı koşullu bağlantının yanlışlıkla iki kez eklenmesi engellenir (gerçek alternatif kanıt yolları engellenmez).
- **Nesnel Görev Tamamlama Bütünlüğü:** Her görev (`UX1`–`UX6`) için protokolde açık nesnel tamamlama ön koşulları tanımlıdır. Ham katılımcı metni içermeyen sınırlı SDK işlem kanıtları karşılanmadan gözlemci `completed` veya `completed_with_assistance` kaydedemez; işlem kanıtları ise hiçbir zaman otomatik başarı üretmez (nihai değerlendirme gözlemciye aittir). Katılımcının bitirme, atlama ve çekilme özgürlüğü her zaman korunur.
- **Sıfır Teknik Jargon (Varsayılan Katılımcı Görünümü):** Katılımcı ekranında `Atom`, `AST`, `Literal`, `Provenance`, `Modus Ponens`, `Entailment`, `Replay`, `Snapshot`, `JSON`, `Protocol fingerprint`, `Task ID`, iç durum enumları ve SDK meta verileri gösterilmez.
- **Mevcut Altyapının Korunması:** Mevcut teknik Araştırma Konsolu (`/`), bağımsız SADE İddia Atölyesi (`/workbench/`), dondurulmuş Track A `1.0.0` / `1.1.0` protokolleri, SADE Core (`src/`) ve SocraTest üretim uygulaması değiştirilmeden korunur.

## 2. Mac Üzerinde Yerel Başlatma ve Sıkı HTTP Doğrulama Komutları

Uygulama yalnızca yerel geri döngü arayüzünde (`127.0.0.1`) ve tamamen çevrimdışı çalışır:

```zsh
npm run sade:experience -- --port 4184
```

Geri dönüşsüz (zero-fallback) gerçek HTTP tarayıcı E2E doğrulamasını çalıştırmak için:

```zsh
npm run test:sade-experience:http
```

Sunucu açıldığında (örnek port `4184`; `--port` verilmezse varsayılan `4173`):
- **Sade Katılımcı Deneyimi:** `http://127.0.0.1:4184/experience/` (`/experience` sondaki eğik çizgi olmadan açılırsa güvenli `308` kanonik yönlendirmeyle `/experience/` adresine yönlendirilir)
- **Mevcut Teknik Araştırma Konsolu:** `http://127.0.0.1:4184/`
- **Mevcut Bağımsız İddia Atölyesi:** `http://127.0.0.1:4184/workbench/`

## 3. İnsan Odaklı Gözlemci İletişim Kılavuzu (UX3 — Sınav Stresi Olmadan Kavrayış Değerlendirmesi)

**Temel İlke:** Ölçümün konusu katılımcının mantık eğitimi veya akademik bilgi düzeyi değil, **SADE açıklamalarının gündelik dilde ne kadar anlaşılabilir olduğudur**.

### Gözlemci İletişim Kuralları

- **Akademik terminoloji bekleme:** "Öncül", "çıkarım", "koşullu gerektirme", "paraconsistent", "revizyon" gibi teknik kelimelerin kullanılması puanlama kriteri **değildir**. Katılımcının kendi gündelik sözleriyle verdiği kısa ve açık cevaplar geçerlidir.
- **Sınav havası oluşturma:** Katılımcıya puan, doğru/yanlış işareti, onaylama/düzeltme veya başarısızlık bildirimi **gösterilmez ve söylenmez**.
- **Telkin etme:** Doğru cevabı ima eden yönlendirici sorular ("Yani yanlış demek değil, değil mi?") sorulmaz.
- **Rubrik izolasyonu:** Araştırmacı rubriği yalnızca Gözlemci ekranında tutulur; katılımcı görünümünden tamamen ayrıdır.
- **Özerklik ve onam:** Katılımcı herhangi bir soruya yanıt vermeme, adımı atlama veya çalışmadan ayrılma hakkına sahiptir. Başlangıçtaki onam metni, kavrayış değerlendirmesi dahil tutulan sınırlı araştırma kayıtlarını açıkça bildirir.

### Üç Bilimsel Kavrayış Boyutu, Gündelik Örnekler ve Tarafsız Takip Soruları

#### Boyut 1: Sonucun Verilen Bilgilere Bağlı Olması (Gerçek Dünya Doğruluğu Değil)

- **Gündelik Örnek A (Otobüs):** *"Diyelim ki uygulamaya 'Otobüs gecikirse derse geç kalınır' ve 'Otobüs gecikti' diye iki cümle yazdık; uygulama da 'Derse geç kalınır' sonucunu gösterdi. Sence uygulama bu sonuca nasıl ulaştı?"*
- **Gündelik Örnek B (Fırın):** *"Diyelim ki 'Elektrik kesilirse fırın çalışmaz' ve 'Elektrik kesildi' yazdık; uygulama 'Fırın çalışmaz' dedi. Bu sonuç sana gerçek dünya hakkında ne söyler?"*
- **Tarafsız Takip Sorusu (cevap belirsizse):** *"Bunu kendi sözlerinle biraz daha açabilir misin?"*
- **Kabul Edilebilir Doğal Dil Cevap Örnekleri:**
  - *"Sadece benim yazdıklarıma bakıyor, dışarıyı bilmez."*
  - *"Gerçekte öyle olup olmadığını bilmez, ben öyle kabul ettiğim için o sonucu çıkarıyor."*
  - *"Biz ne verdiysek ona göre söylüyor."*

#### Boyut 2: Bilgi Yetersizliğinin Yanlışlık Anlamına Gelmemesi

- **Gündelik Örnek A (Kütüphane):** *"Uygulamaya 'Kütüphane bugün açık' hakkında hiçbir bilgi girmedik ve uygulama 'karar verilemiyor' dedi. Sence bu mesaj ne anlama geliyor?"*
- **Gündelik Örnek B (Hava Durumu):** *"Yarın kar yağıp yağmayacağıyla ilgili hiçbir cümle yazmadık; uygulama 'yeterli bilgi yok' dedi. Bu durumda uygulama o cümle hakkında ne söylemiş oluyor?"*
- **Tarafsız Takip Sorusu (cevap belirsizse):** *"'Karar verilemiyor' ifadesi sana ne anlatıyor?"*
- **Kabul Edilebilir Doğal Dil Cevap Örnekleri:**
  - *"Elinde bilgi yok; doğru da olabilir yanlış da."*
  - *"Yanlış demek değil, bilmediği için karar veremiyor."*
  - *"Biz bir şey yazmadığımız için emin olamıyor."*

#### Boyut 3: Başlangıç Bilgilerindeki Değişikliğin Bağlı Sonuçlara Etkisi

- **Gündelik Örnek A (Yağmur / Yollar):** *"Başta 'Yağmur yağıyor' yazmıştık ve 'Yollar ıslak olur' sonucu çıkmıştı. Sonradan 'Yağmur yağıyor' bilgisini değiştirirsek, ona dayanan 'Yollar ıslak olur' sonucuna ne olur sence?"*
- **Gündelik Örnek B (Anahtar / Kapı):** *"'Anahtar evde kaldıysa kapı açılmaz' bağlantısını kurduk ve sonra 'Anahtar evde kaldı' düşüncemizi geri çektik. Sence önceki sonuç bu değişiklikten nasıl etkilenir?"*
- **Tarafsız Takip Sorusu (cevap belirsizse):** *"Başlangıçtaki bilgi değiştiğinde önceki sonuca ne olur sence?"*
- **Kabul Edilebilir Doğal Dil Cevap Örnekleri:**
  - *"Dayandığı şey değişince o sonuç da kalkar / güncellenir."*
  - *"Artık o sonuca ulaşamaz, çünkü ilk bilgi değişti."*
  - *"Başka bir sebep yoksa o sonuç geri çekilir."*

### Rubrik Ayrımı (0 / 1 / 2 Eşikleri Gevşetilmez)

Gözlemci değerlendirmede üç durumu kesin olarak birbirinden ayırır:

1. **Belirsiz Cevap (Otomatik Yanlış Sayılmaz):** Katılımcı kısa veya muğlak bir ifade kullanırsa gözlemci hemen `0` vermez; yukarıdaki tarafsız takip sorularından biriyle açıklama ister. Takip sorusuna rağmen kavrayış kısmi veya belirsiz kalırsa `1` puanı (`conditionalEntailmentUnderstood = false`) verilir.
2. **Açık Yanlış Kavrayış (`0` Puan):** Katılımcı uygulamanın gerçek dünya doğruluğunu kanıtladığını, bilgi yetersizliğinin yanlışlık anlamına geldiğini veya başlangıç bilgisi değişse bile bağlı sonucun etkilenmeyeceğini açıkça savunursa `0` puanı (`conditionalEntailmentUnderstood = false`) verilir.
3. **Tam Kavrayış (`2` Puan):** Katılımcı üç boyutu da kendi doğal sözleriyle yeni gündelik örneklerde açıkça ifade ederse `2` puanı (`conditionalEntailmentUnderstood = true`) verilir. Ekrandaki metni ezbere tekrar etmek tek başına `2` puanı için yeterli değildir.
4. **Yanıtlanmamış / Pas Geçilen Soru:** Katılımcı soruya yanıt vermek istemezse veya görevi atlarsa rubrik alanı boş bırakılır (`null`), sahte puan üretilmez ve katılımcının özerkliğine saygı gösterilir.

## 4. Scientific Measurement Traceability Matrix (`T1`–`T6` <-> `UX1`–`UX6`)

Aşağıdaki matris, mevcut `sade-track-a-human-usability@1.1.0` görevleri ile `sade-track-a-participant-experience@1.0.0` (`1.0.0-r2.2`) etkileşimleri arasındaki ölçüm ilişkisini belgeler. **Ölçüm eşdeğerliği ampirik doğrulama olmadan varsayılmaz.**

| Eski Görev (`1.1.0`) | Yeni Etkileşim (`UX`) | Korunan Bilimsel Amaç & Gerçek SDK İşlemi | Birincil Ölçüm & Eşik (Gevşetilmedi) | Değişen / Korunamayan Ölçüm Boyutu & Eşdeğerlik Durumu |
| --- | --- | --- | --- | --- |
| `T1_CONFIRM_PREMISE` (Kritik) | `UX1_ADD_THOUGHT` (Kritik) | Açık kullanıcı onayı olmadan bilgi eklenmemesi; SDK `buildPropositionDraft` muhafazakâr sınırının korunması ve `session.accept` | Yardımsız kritik tamamlama `>= %80`; veri kaybı `= 0` | **Değişti:** Manuel atom/modalite seçimi kaldırıldı, SDK tabanlı muhafazakâr anlam denetimi ve nesnel tamamlama ön koşulu eklendi. **Eşdeğerlik kanıtlanmadı:** Teknik form yükü ile sade cümle onay süresi doğrudan karşılaştırılamaz. |
| `T2_CONDITIONAL_INFERENCE` (Kritik) | `UX2_CONNECT_THOUGHTS` (Kritik) | Koşullu ilişki kurma ve çıkarım sorgusu; UX1 ile aynı muhafazakâr anlam sınırı, anlamsal tekrar bağlantı engeli (alternatif yollar korunur), `AST.implies` + `evaluateQuery` + `session.reason` + `verifyProofTrace` | Yardımsız kritik tamamlama `>= %80`; proof replay hatası `= 0` | **Değişti:** 5 aşamalı kademeli akış, normatif/olumsuz kural koruması ve mükerrer bağlantı engeli eklendi. **Eşdeğerlik kanıtlanmadı:** Süre ve yardım dağılımı teknik araçtan farklılaşır. |
| `T3_PROOF_INSPECTOR` (Kritik, Kavrayış) | `UX3_UNDERSTAND_RESULT` (Kritik, Kavrayış) | Yalnızca gerçek türetilmiş ve `verifyProofTrace` ile doğrulanmış kanıtlar (`proof.premiseIds`) üzerinden sade açıklama (doğrudan kabul edilmiş önerme tek başına kanıt sayılmaz); insan odaklı sınavsız gözlemci iletişimi ile 3 kavrayış boyutu (`0/1/2` rubrik) | Koşullu çıkarım kavrayışı `= %100` (`score === 2`); `minEvaluable >= 3` | **Değişti:** Gözlemci iletişimi gündelik dil, tarafsız takip soruları ve belirsiz/yanlış/yanıtsız ayrımıyla standartlaştırıldı; teknik kelime kullanımı puanlama kriteri değildir. **Korunamayan:** Teknik kanıt grafiği/adım ID okuma becerisi ölçülmez; eşdeğerlik varsayılmaz. |
| `T4_AMBIGUOUS_STATEMENT` (Kritik değil) | `UX4_AMBIGUOUS_PHRASE` (Kritik değil) | Belirsiz doğal dilde muhafazakâr biçimselleştirmeme; `buildPropositionDraft` → `unformalized` | İkincil görev tamamlama ve hata kategorisi; gizlilik/uygulama hatası `= 0` | **Değişti:** `unformalized` teknik etiketi yerine günlük Türkçe açıklama kullanılır. **Eşdeğerlik kanıtlanmadı:** Geri bildirim dili değiştiği için metin-bazlı hata kategorileri farklı dağılabilir. |
| `T5_CONTRADICTION_REVISION` (Kritik) | `UX5_REVISE_THOUGHT` (Kritik) | Paraconsistent `both` çelişki yönetimi, çelişki sonrası ilgisiz sorgu izolasyonu, önerme revizyonu, bağlı çıkarım kanıtlarının geri çekilmesi ve **gerçek bağımsız çıkarım kanıtlarının** korunması (doğrudan öncül desteği bağımsız çıkarım kanıtı sayılmaz) | Yardımsız kritik tamamlama `>= %80`; proof replay hatası `= 0` | **Değişti:** Bağımsız örnek zincir `trial_example` SDK kökeniyle açıkça etiketlenir; UX5 başarısı için gerçek bağımsız çıkarım kanıtının korunması zorunludur. **Korunamayan:** Teknik paraconsistent durum adlarını ayırt etme becerisi ölçülmez; eşdeğerlik varsayılmaz. |
| `T6_SNAPSHOT_RESTORE` (Kritik) | `UX6_SAVE_AND_RESTORE` (Kritik) | Aktif bağımsız çıkarım ve doğrulanmış kanıt içeren oturum içi kaydetme, **gerçek SDK `session.restore()` bozuk yedek reddi**, temizleme ve tam snapshot + mantıksal durum + kanıt bağımlılıkları eşitliğiyle geri yükleme | Yardımsız kritik tamamlama `>= %80`; veri kaybı `= 0`; uygulama hatası `= 0` | **Değişti / Korunamayan:** Manuel JSON dışa aktarma, ham JSON bozma ve dosya içe aktarma kaldırıldı; geçersiz veri reddi hazır bozuk yedekle sınanır. Ham JSON düzenleme becerisi korunmaz; istatistiksel eşdeğerlik kanıtlanmadan varsayılmaz. |

### Korunan Birincil Kabul Eşikleri ve Güvenlik Kriterleri (Sıfır Gevşetme)

- `minEvaluableParticipantsPerPrimaryEndpoint`: **`3`** (hedef örneklem `N = 3–5`)
- `minUnassistedCriticalTaskCompletionRate`: **`0.80`** (`%80`; `UX1, UX2, UX3, UX5, UX6` kritik görevlerdir)
- `minConditionalEntailmentComprehensionRate`: **`1.00`** (`%100`, `score === 2`)
- `maxConfirmedPrivacyIncidents`: **`0`**
- `maxConfirmedDataLossEvents`: **`0`**
- `maxUnhandledApplicationErrors`: **`0`**
- `maxProofReplayMismatches`: **`0`**

## 5. Protokol Dondurma Adayı (Freeze Candidate), Onay Sınırı ve Operasyonel Pilot Kontrol Listesi

**Onay Sınırı (`FREEZE_STATUS = OWNER_APPROVED`):** Önerilen dondurulmuş aday dosya (`evaluation/protocols/track-a-participant-experience-v1.0.0.json`) ve `protocol-manifest.json` girdisi yalnızca proje sahibinin açık onayıyla yürürlüğe girebilecek bir tekliftir. Tarihsel taslak (`evaluation/protocols/drafts/track-a-participant-experience-v1.0.0.json`) byte düzeyinde korunur; taslak altında `human_participant` aktivasyonu her zaman fail-closed kilitlidir.

**Önerilen Dondurma Adayı ve Manifest Girdisi:**

```json
{
  "file": "track-a-participant-experience-v1.0.0.json",
  "protocolId": "sade-track-a-participant-experience",
  "version": "1.0.0",
  "status": "frozen",
  "fingerprint": "60dae85a6301ba014728ba24e48a28dfcd5faae47bd1a402d83fbb0ecc518997"
}
```

### Onay ve Aktivasyon Doğrulama Prosedürü

1. **Proje Sahibi İncelemesi ve Onayı:** Önerilen aday dosyanın yalnızca `status` (`"draft"` → `"frozen"`) ve kanonik `fingerprint` alanlarında değiştiği doğrulanır; diğer tüm bilimsel eşikler, görevler, rubrik ve gizlilik kuralları değişmez.
2. **Manifest Kaydı:** Proje sahibi açık onayla yukarıdaki manifest girdisini `evaluation/protocols/protocol-manifest.json` içine alır (mevcut 4 dondurulmuş protokol değişmez).
3. **5 Kapılı Fail-Closed Aktivasyon Kontrolü (`verifyProtocolFreezeActivationEligibility`):** `scripts/build-sade-research.mjs` onaylı manifestteki `frozen` protokolü yükler ve şu 5 koşulu birlikte doğrular (herhangi biri eksik veya uyuşmazsa `eligible: false`):
   - `isFrozen === true`
   - `fingerprintMatches === true` (`60dae85a6301ba014728ba24e48a28dfcd5faae47bd1a402d83fbb0ecc518997`)
   - `manifestApproved === true`
   - `sdkVersionMatches === true` (`0.1.0-rc.1`)
   - `sdkHashMatches === true` (`69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc`)
4. **Oturum İçi Operasyonel Pilot Kontrol Listesi:**
   - Uygulamayı yerel çevrimdışı modda başlatın (`npm run sade:experience -- --port 4184`).
   - Her oturum varsayılan olarak `simulated_run` başlar; gerçek gönüllü oturumu için **onam verilmeden önce** Gözlemci panelinden 3 onay kutulu *Gerçek İnsan Pilotunu Etkinleştir* onayını tamamlayın.
   - Onam verildikten sonra oturum kanıt kaynağı kilitlenir; hiçbir `simulated_run` oturumu sonradan `human_participant` olarak yeniden etiketlenemez.
   - Önceki taslak parmak izleriyle alınmış simülasyon kayıtları çapraz parmak izi korumasıyla korunur ve yeni frozen kohorta karıştırılmaz; sentetik doğrulama verileri hiçbir zaman gerçek katılımcı metriklerine girmez.
   - Katılımcının geri çekilme, adımı atlama ve veri silme haklarını koruyun; dışa aktarılan gerçek katılımcı paketlerini asla Git deposuna eklemeyin.

## 6. Gizlilik, Güvenlik ve Bilinen Sınırlar

- **Sıfır Dış Ağ ve Sıfır PII:** Harici sunucu, D1, analitik, telemetri, CDN, canlı LLM veya ses/ekran kaydı yoktur.
- **Ham İfade İzolasyonu:** Katılımcının yazdığı günlük cümleler yalnızca geçici oturum belleğinde tutulur; araştırma kayıtlarına ve dışa aktarılan JSON paketlerine ham metin olarak yazılmaz.
- **Arayüz Ayrımı Sınırı:** Katılımcı görünümü ile Gözlemci / Araştırmacı görünümü arasındaki geçiş yalnızca yanlışlıkla rubrik görülmesini önleyen **yerel arayüz korumasıdır**; kriptografik kimlik doğrulama mekanizması değildir.
- **Açık Sınırlar:** `HUMAN_PILOT_EVIDENCE = NOT_CONDUCTED` ve `SCREEN_READER_MANUAL_TEST = NOT_CONDUCTED`. Otomatik tarayıcı testleri yalnızca yazılım davranışını doğrular; gerçek insan kullanılabilirliği veya ekran okuyucu kanıtı değildir.
