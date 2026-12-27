# SADE Reasoning SDK değişiklik kaydı

## 0.1.0-rc.2 — SC-R0.1 özel aday

- **Paket** `@sade-local-rc/core@0.1.0-rc.2`, ESM, `private: true`.
- **Kaynak** `alperkaraca/socratest@93d69ff2238b059a138e21bef7f881bdfc963e6e`. Aday değişiklikleri `sadecore/sc-r0.1` yerel dalında commit edilmemiştir.
- **Hedef** `alperkaraca/sadecore`, private. Sahip, kapalı geliştirmeyi ve yetkilendirdiği SADE projeleri arasında dahili aktarımı onayladı. Kamuya açık dağıtım, npm yayını ve ticari lisanslama kapalı. Kaynak atıfları ve üçüncü taraf bildirimleri korunur. Hukuki lisans metni ayrıca karar gerektirir. [Özel aktarım kararı](sade-licensing-decision.md), [dağıtım sınırları](sade-distribution-strategy.md)

### Uyumluluk değişiklikleri

| Başlık | RC.2 bildirimindeki düzeltme |
| --- | --- |
| `SadeSession.get` | `PropositionRecord \| null`. Eksik, silinmiş ve var olan kayıt yolları sınandı. Var olan kayıt kopyalanır. |
| Fuzzy oturum alanı | `session.fuzzy` gerçek alandır ve oturum başına ayrı bir `FuzzyWorkspace` taşır. Snapshot, alan üzerinden yapılan restore ve oturum reset’i ile eşlenir. |
| `remove`, `unrelate`, `relate` | Başarılı veya etkisiz çağrı `void`. Yeni ilişki, yinelenen ilişki, kapasite, geçersiz uç ve silme yolları sınandı. |
| `reject` ve snapshot ret geçmişi | `RejectedDraftRecord` alanları `quote`, `reason`, `status: "rejected"` ve `timestamp`. Eksik metin ve neden için varsayılanlar korunur. Eski snapshot’larda ret girdileri tek tek doğrulanmadığından mevcut `rejected` dizisi `unknown[]` olarak tiplenir. |
| `ReasoningRouterResult` | Gerçek durum, politika, bütçe, doğrulanmış kayıtlar, tanılar, kanıt ve kanıt tablosu, TMS ve nullable fuzzy çıktısı tanımlandı. TMS listeleri kayıt nesneleri taşır. Eski gerçekte olmayan üyeler kaldırıldı. Problem sınıfı `classifyProblemType` ile alınır, doğrulanmış kayıt sayısı `confirmedRecords.length` ile okunur. |
| `QueryStatus` ve `QueryResult` | Beşinci durum `unsupported`. Sonuç tipi `reason` taşıyan kanıt/hata yolu ile `recordId` taşıyan kayıt eşleşmelerini ayırır. Tam eşleşmede `derivationStatus` alanı bulunur. Boş, geçersiz, olumsuz, çelişkili, bilinmeyen ve tam/karşıt kayıt yolları sınandı. |

Bu değişiklikler TypeScript tüketicilerinin null kontrolü, alan erişimi ve sonuç ayrıştırmasını güncellemesini gerektirebilir. RC.1’den RC.2’ye snapshot veya trace şema geçişi yok. Kanonik bildirimdeki proof, TMS, bütçe ve fuzzy dönüş tipleri de router’ın kullandığı gerçek veri şekillerine hizalandı. [API uyumluluk matrisi](sade-api-compatibility-matrix.md)

Eski testler export adlarını, örnek çağrıların derlenmesini ve bazı bağımsız JS senaryolarını denetliyordu. Hatalı görünen dönüş değerleri, bulunmayan alanlar ve farklı sorgu sonuç şekilleri aynı test içinde hem TypeScript hem çalışma zamanı üzerinden sınanmıyordu. Yeni test gerçek tarball’ı ayrı tüketiciye çevrimdışı kurar, tek fixture’ı strict TypeScript ile derler ve çıkan JS’yi altı davranış senaryosunda çalıştırır. Aynı fixture RC.1 paketinin tiplerine karşı beklenen derleme hatalarını üretti.

### Paket bütünlüğü

İki bağımsız üretim tam aday çalışma ağacı ve 59 dosyalı Reasoning kapanışından yapıldı. macOS arm64, Node `24.24.0`, npm `11.7.0`, esbuild `0.28.2`, TypeScript `5.9.3`. Dört dosya, `npm pack --dry-run` ve iki gerçek tarball eşleşti. Çalışma zamanı bundle’ı RC.1 sürüm satırı RC.2’ye çevrildiğinde bayt düzeyinde aynı. Diğer paket farkları manifest sürümü, README sürüm ve dahili kullanım bilgisi ile güncellenen `.d.ts` dosyasıdır.

| RC.2 çıktısı | Bayt | SHA-256 |
| --- | ---: | --- |
| `README.md` | 1.418 | `54d2f000cf219a88d25dcc11ed624ca53177f26bd4191d0d102637c45c9b2c04` |
| `dist/index.d.ts` | 23.974 | `35e283533700dc00c472e932069d8130d74caa7bbab97e1783466621e712abeb` |
| `dist/index.js` | 459.105 | `f3d183e2132b3bbe9a881c4bbaf94855ba1fa1dda324de3c915911b491b9eb11` |
| `package.json` | 773 | `4a87ffcde8ba558b9bfe0f038e49c8bcdb3847d669299c59b04a3daa741eefbb` |
| `sade-local-rc-core-0.1.0-rc.2.tgz` | 112.472 | `c12947466224357afc8cf3b64ad2bcd71eb6f2ed6d86b6740a6e37141a0f6823` |

Aktarım listesi 57 çalışma zamanı modülü, 1 tip bildirimi ve 1 paket derleyicisinden oluşur. Kaynak commit, Git blob kimlikleri, eski ve yeni dosya hash’leri ve taşınabilir test fixture’ları kaydedildi. 48 değer export’u, 28 Stable Candidate ve 20 Experimental sınıfı, dosya grafiğinin 159 benzersiz kenarı ve sıfır dış runtime bağımlılığı korundu. [Makine okunabilir aktarım listesi](sadecore-reasoning-allowlist.json)

### RC.1 referansı ve dondurulmuş araştırma akışı

| RC.1 çıktısı | SC-R0 SHA-256 |
| --- | --- |
| `dist/index.js` | `69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc` |
| `dist/index.d.ts` | `083a8b4470aa79e8bfea8c9961c97151d6c06a135f2f72fd3955ce55c3ebb8b1` |
| `sade-local-rc-core-0.1.0-rc.1.tgz` | `9d77e6aeff5885c4b7200bea121a7b2edab69f04a22f219cc06568da3bc45593` |

Araştırma ve katılımcı protokolü kendi RC.1 referansını korur. Araştırma derleyicisi yerel Git geçmişindeki sabit kaynak commit’ini geçici alana çıkarır, dönemin paketini üretir ve sürümü, JS ile tip hash’lerini doğruladıktan sonra Workbench’e çevrimdışı kurar. SocraTest CI bu doğrulama için Git geçmişini alır. Genel SDK ve Workbench geliştirme akışı RC.2 adayını kullanır. SC-R0 kanıt dosyaları korunmuştur.

### Yerel doğrulama ve kapanış

| Kontrol | Sonuç |
| --- | --- |
| Strict `sade:typecheck` ve tarball tip kontrolleri | Geçti |
| Altı yeni davranış-tip regresyonu | 6/6 |
| Hedefli regresyon grubu | 217/217 |
| Tam test paketi | 692/692 |
| Strict HTTP Chromium | 4/4 |
| Bağımsız offline Node tüketicisi ve gerçek Chromium ESM | Geçti |
| SocraTest ürün Chromium E2E | S04.1 geçti, S22.3.1 10/10 |
| Snapshot, proof, replay, TMS ve oturum izolasyonu | Geçti |
| Deterministik CI değerlendirmeleri | formal 120/120, fuzzy 120/120, argumentation 160/160, strategy 40/40, symbolic 32/32 |

**SC-R0 TypeScript engeli kapandı.** Altı sözleşme düzeltmesi gerçek paketten doğrulandı.

**SC-R0 özel aktarım yetkisi engeli kapandı.** Sahip kararı belgelendi. Doğrulanamayan hak sahipliği ve olası üçüncü taraf kökeni açık kayıt olarak bırakıldı. Kamuya dağıtım veya ticari lisanslama için karar verilmedi.

Yerel teknik karar **READY**. Mevcut kanıt macOS arm64 üzerindeki Node 24’e aittir. RC.2 için uzaktaki Node 22/24/26 CI matrisi, platformlar arası tarball eşitliği ve insan değerlendirmesi bu aşamada doğrulanmadı. Sürüm yükseltme kapıları ve sonraki Git işlemleri ayrı onaya tabidir.
