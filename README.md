# Socratest — Akılcı Sokratik Diyalog & Düşünce Laboratuvarı

**Socratest**, Antik Yunan'ın Sokratik sorgulama (maiotik & elenchus) yöntemini modern bir hibrit yapay zekâ mimarisiyle birleştiren web uygulamasıdır.

- **Akılcı Mantık Motoru (İstemci):** 6 felsefi eksende vektör hesabı yapar, kullanıcının kabul ettiği aksiyomları takip eder ve mantıksal çelişkileri (Elenchus) tespit eder.
- **Gemini Hibrit Üretici (Cloudflare Pages Function — `/api/socratest`):** Akılcı motorun çıkardığı bağlamı ve daha önce sorulmuş tema geçmişini kullanarak her oturumda benzersiz Sokratik sorular ve şıklar üretir.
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
