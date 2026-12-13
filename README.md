# Socratest — Akılcı Sokratik Diyalog & Düşünce Laboratuvarı

**Socratest**, Antik Yunan'ın Sokratik sorgulama (maiotik & elenchus) yöntemini modern bir hibrit yapay zekâ mimarisiyle birleştiren web uygulamasıdır.

- **Akılcı Mantık Motoru (İstemci):** 6 felsefi eksende vektör hesabı yapar, kullanıcının kabul ettiği aksiyomları takip eder ve mantıksal çelişkileri (Elenchus) tespit eder.
- **Gemini Hibrit Üretici (Cloudflare Worker — `/api/socratest`):** Akılcı motorun çıkardığı bağlamı ve daha önce sorulmuş tema geçmişini kullanarak her oturumda benzersiz Sokratik sorular ve şıklar üretir.
- **Otomatik Yedekleme (Fallback):** API anahtarı henüz girilmemişse veya bağlantı kesilirse uygulama kesintisiz olarak yerleşik akılcı motorla çalışmaya devam eder.

---

## Proje Yapısı

```text
socratest/
├── index.html                  # Arayüz, 6 eksenli akılcı motor ve /api/socratest istemcisi
├── assets/
│   └── socratest-bust.jpg      # Klasik Socrates büstü görseli
├── functions/
│   └── api/
│       └── socratest.js        # Cloudflare Pages Function (Gemini API proxy)
├── .dev.vars.example           # Yerel test için örnek ortam değişkeni dosyası
├── .gitignore                  # .dev.vars gibi gizli dosyaları GitHub'dan korur
└── README.md
```

---

## SADE'ye katkı için başlangıç

- Sade diyalog ve tercih arayüzü `index.html` içinde. Takip sorularının Türkçe gerekçe kuralları ve örnekleri `src/strategy/guided-followup.js` üzerinden değiştirilebilir.
- Hibrit istekleri `worker.js` karşılar ve `functions/api/socratest.js` üzerinden işler. SADE'nin seçtiği ana soru varsa Gemini bu soruya uygun bağlam ve şıklar üretir. Açık uçlu örnek soruları serbest yanıtla ilerler.
- **Bu tercihi tarayıcıda hatırla** düğmesi yalnızca seçilen soru biçiminin kodunu saklar. Sonraki sade diyaloglar bu tercihi uygun takip sorularında kullanır. **Tercihi sıfırla** ile kayıt silinir.
- Bir değişikliği göndermeden önce `npm test` ile kuralları ve `npm run test:e2e` ile Chromium akışlarını kontrol edin.

## 1. Gemini API Anahtarı Alma

1. [Google AI Studio](https://aistudio.google.com/apikey) adresine gidin.
2. **Create API key** düğmesine tıklayıp yeni bir anahtar oluşturun ve kopyalayın.
3. Bu anahtarı **kesinlikle** `index.html` içine veya GitHub reposuna yazmayın.

---

## 2. GitHub'a Yükleme

1. GitHub'da `socratest` adında yeni bir depo (repository) oluşturun.
2. Bu klasörün içindeki tüm dosyaları (`index.html`, `assets/`, `functions/`, `.gitignore`, `.dev.vars.example`, `README.md`) reponuza gönderin:

```bash
git init
git add .
git commit -m "Socratest ilk sürüm: hibrit akılcı motor ve Cloudflare Pages Function"
git branch -M main
git remote add origin https://github.com/<KULLANICI_ADIN>/socratest.git
git push -u origin main
```

---

## 3. Cloudflare Pages ile Yayına Alma

1. [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** yolunu izleyin.
2. `socratest` GitHub reponuzu seçin.
3. Build ayarlarını şu şekilde bırakın:
   - **Framework preset:** `None`
   - **Build command:** *(boş bırakın)*
   - **Build output directory:** `/` *(veya boş)*
4. **Save and Deploy** deyin. Cloudflare, `functions/api/socratest.js` dosyasını otomatik olarak `/api/socratest` uç noktası olarak yayınlar.

### Gizli API Anahtarını Tanımlama

1. Cloudflare Pages projenizde **Settings** → **Variables and Secrets** bölümüne girin.
2. **Add** → Type: **Secret** seçin:
   - **Variable name:** `GEMINI_API_KEY`
   - **Value:** Google AI Studio'dan aldığınız anahtar
3. *(İsteğe bağlı)* Farklı bir model kullanmak isterseniz **Text** değişkeni olarak `GEMINI_MODEL` (varsayılan: `gemini-2.5-flash`) ekleyebilirsiniz.
4. Değişikliklerin etkin olması için **Deployments** sekmesinden son dağıtımı **Retry deployment** ile yeniden tetikleyin.

### Çalıştığını Doğrulama

Yayınlanan sitenizde şu adresi açın:
`https://<proje-adiniz>.pages.dev/api/socratest`

Ekranda `{"ok":true,"service":"socratest","configured":true,"model":"gemini-2.5-flash"}` görüyorsanız Gemini hibrit motorunuz canlı ve güvendedir.

---

## 4. Bilgisayarınızda Yerel Test (İsteğe Bağlı)

```bash
cp .dev.vars.example .dev.vars
# .dev.vars dosyasının içine kendi GEMINI_API_KEY değerinizi yazın
npx wrangler pages dev .
```

## 5. Takip sorusu adayını öğrenme kayıtlarıyla değerlendirme

Sprint 11.3, Sprint 11.2'nin metinsiz ve açık onaylı D1 kayıtlarından bir aday eğitir. Aday, her strateji için bir yararlılık olasılığı tahmin eder. İşlem yereldir ve raporu standart çıktıya yazar.

Karşılaştırma başlangıcını sonuçlara bakmadan önce belirle ve sonraki denemelerde aynı ayırma tarihini koru. Aşağıdaki örnek, Sprint 11.2 tablosu bulunan yerel D1'den okur. Dışa aktarımı ve raporu repo dışında sakla.

```bash
./node_modules/.bin/wrangler d1 execute SOCRATEST_DB --local --json \
  --command 'SELECT event_id, consent_version, event_json, received_at FROM follow_up_learning_events' \
  > ../follow-up-events.json

node learning/train-follow-up-from-events.mjs ../follow-up-events.json 2026-12-09T00:00:00.000Z \
  > ../follow-up-comparison.json
```

- Eğitim yalnızca ayırma tarihinden önce D1'e ulaşan geçerli olayları kullanır. Tam o anda ve sonrasında gelen olaylar karşılaştırmaya ayrılır. Aynı olayın birebir kopyası bir kez sayılır. Çelişen olay, metin alanı, geçersiz onay veya beklenmeyen sürüm ve seçim olasılığı işlemi durdurur.
- Eğitim ve karşılaştırma verilerinin her birinde iki kol için de en az 50 oy gerekir. Oy vermeden gönderilen kayıtlar gösterim olarak raporlanır. Eğitim hedefi gönderilen olay başına yararlı oy gelmesidir. Oy vermeyenler ayrı sayılır ve bu hedefe yararlı oy eklemez.
- Aday, eğitimde aynı özellik bileşiminde her iki kol da en az beş kez görüldüğünde ve 08.4'ün tahmini yararlılığı en az 3 yüzde puan öndeyse 08.4'ü seçer. Diğer durumlarda mevcut modelin seçimini korur.
- Üç strateji aynı ayrılmış olaylarda değerlendirilir. Rapor, strateji seçimiyle pilotta gösterilen kol eşleştiğinde gözlenen yararlı oyu kayıtlı seçim olasılığına göre ağırlıklandırır. Bu veri, mevcut modelin eşiği geçtiği ve her iki sorunun da tekrar kontrolünü geçtiği durumları kapsar. Bu aralıkta mevcut model bağlamsal soruyu, 08.4 ise standart soruyu seçer.
- Sonuç keşif amaçlıdır. Onay ve gönderim soru gösterildikten sonra gerçekleştiği için gönderilen olaylar tüm gösterimleri temsil etmeyebilir. Olay kimliği kişiyi tanımlamadığından, aynı kişinin birden fazla diyaloğunu ayırma tarihinin iki tarafında tanımak mümkün değildir. Rapor otomatik terfi kararı üretmez.

### Sprint 11.4 gölge modu ve geçiş ölçütleri

Geliştirici görünümündeki **Takip sorusu gölge modu** bölümüne 11.3 karşılaştırma JSON’unu yükle. Bu bir inceleme aracıdır. Sayaçlar sayfada kalır, sekme yenilenince sıfırlanır ve **Gölge modu kapat** düğmesiyle temizlenir. Pilot dışındaki her diyalogda iki seçenek de güven ve tekrar kontrollerini geçtiğinde ilk uygun tur sayılır. Öncelikli bir düzeltme, çelişki veya hafıza akışı gölge adayına açılmaz. Sayaçlar gösterilen sorunun ve dayanak panelinin işleyişine katılmaz.

Devreye alma iki aşamalıdır.

1. **Gölgeden kontrollü denemeye.** Sürümü sabitlenmiş adayla en az 100 uygun diyalog incele. Tekrar, öncelik ve gizlilik ihlali sıfır olmalı. Eğitimde desteklenen durumları ve adayın mevcut kararı değiştireceği örnekleri ayrıca incele. Gölge sayaçları aday sorusu gösterilmediği için yararlılık kanıtı vermez.
2. **Kontrollü denemeden varsayılana.** İki stratejinin uygun olduğu turlarda aday ile mevcut seçimi rastgele karşılaştır. Her kolda en az 50 oy topla. Yararlı oy / gösterim farkı aday lehine en az 5 yüzde puan olmalı ve %95 güven aralığının alt sınırı sıfırın üstünde kalmalı. Tamamlama ve geri alma oranları için kabul sınırlarını deneme başlamadan sabitle. 08.4 karşılaştırmasını 11.3 raporunda ayrıca incele. Son terfi kararı insan incelemesi gerektirir.

Bir tekrar, öncelik veya gizlilik ihlali tespit edilirse kontrollü denemeyi durdur ve mevcut seçiciye dön. Aday geçersiz, kapsama alanı dışında veya devre dışı olduğunda mevcut seçici çalışır. Kontrollü deneme sonrasında yararlılık, tamamlama veya geri alma sonuçları önceden belirlenen sınırları aşarsa mevcut seçiciyi geri yükle. Mevcut seçicinin eşik altındaki 08.4 dönüşü bu süreçte korunur.

---

## Proje Sahibi ve Geliştirici

- **Proje:** SocraTest / SADE (*Socratic Argumentation & Deductive Engine*)
- **Geliştirici:** **Alper Karaca** — [github.com/alperkaraca](https://github.com/alperkaraca)
- **Kaynak Depo:** [github.com/alperkaraca/socratest](https://github.com/alperkaraca/socratest)

### Bağımsız SADE SDK Belgeleri (Ön-Sürüm `0.1.0-rc.1`)

- `docs/sade-public-api.md` — Public API referansı ve onay/provenance sözleşmesi
- `docs/sade-api-compatibility-matrix.md` — Export, snapshot ve çalışma zamanı (Node 22/24/26) uyumluluk matrisi
- `docs/sade-sdk-release-readiness.md` — Sürüm hazırlığı, tekrarlanabilir derleme ve CI durumu
- `docs/sade-sdk-private-pilot.md` — Kontrollü özel pilot doğrulama kılavuzu (Pilot A–D)
