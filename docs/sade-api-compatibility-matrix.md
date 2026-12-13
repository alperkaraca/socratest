# SADE API Compatibility & Contract Matrix (Phase 5D)

**Public API Sürümü:** `0.1.0-rc.1` (Ön-Sürüm — SemVer `1.0.0` taahhüdü değildir)

## 1. Public Export Sözleşme Tablosu (10 Ölçüt)

| Export | İmza | Girdi | Çıktı | Mutasyon | Hata Davranışı | Serileştirme | Determinizm | Sürüm Garantisi | Provenance / Güvenlik Sınırı | Sınıf |
|---|---|---|---|---|---|---|---|---|---|---|
| `SADE_PUBLIC_API_VERSION` | `const string` | — | `"0.1.0-rc.1"` | Yok | Yok | JSON | Sabit | Ön-sürüm | — | Stable Candidate |
| `createSession` | `() => Session` | Yok | Oturum nesnesi | Kendi iç durumu | `accept`/`relate`/`restore` geçersiz girdide fırlatır | `snapshot()` JSON + `structuredClone` | Oturum içi tam | Ön-sürüm | Yalnızca `user_confirmed` çıkarıma girer; `restore()` atomik rollback | Stable Candidate |
| `validateDraft` | `(raw, source) => Draft` | Taslak nesnesi + kaynak metin | Normalize taslak | Girdiyi değiştirmez | `TypeError` (eksik alan, alıntı uyuşmazlığı) | JSON | Tam | Ön-sürüm | Kaynak metin dışı alıntı reddedilir | Stable Candidate |
| `SCHEMA_VERSION`, `SEMANTIC_SCHEMA_VERSION`, `MAX_ACCEPTED`, `AST_AFFECTING_SEMANTIC_FIELDS`, `MODALITIES`, `KINDS`, `RELATIONS`, `EPISTEMIC_STATUSES`, `FORMALIZATION_STATUSES` | Sabitler | — | Sayı / Dizi | Salt-okunur | Yok | JSON | Sabit | Ön-sürüm | Şema sabitleri API sürümünden bağımsızdır | Stable Candidate |
| `splitIntoClaims`, `buildPropositionDraft`, `buildClaimDrafts` | `(text, options?) => Draft / Draft[]` | Türkçe metin | Aday taslak(lar) | Yok | Hata fırlatmaz, muhafazakâr fallback | JSON | Tam | Ön-sürüm | **Asla `user_confirmed` üretmez**; atıf/belirsizlik `unformalized` kalır | Stable Candidate |
| `validateAndGroundSemanticOutput` | `(payload, sourceText, options?) => Result` | Semantik çıktı + kaynak metin | Doğrulanmış adaylar | Girdiyi değiştirmez | Yapısal red raporu | JSON | Tam | Ön-sürüm | Uydurma alıntı ve güvenlik duvarı ihlali engellenir | Stable Candidate |
| `AST`, `validateAst`, `formatAst`, `OPERATOR_SUPPORT_MATRIX` | Builder / `(ast, opts?)` | AST düğümü | AST / `{valid,errors}` / string | Yok | `validateAst` fırlatmaz, `{valid:false}` döner | JSON | Tam | Ön-sürüm | Desteklenmeyen operatör ve bağlı olmayan değişken reddedilir | Stable Candidate |
| `COMPUTATIONAL_LIMITS` | Sabit nesne | — | Limit haritası | Salt-okunur | Yok | JSON | Sabit | Ön-sürüm | Hesaplama bütçesi üst sınırları | Stable Candidate |
| `runReasoningRouter` | `(records, options?) => RouterResult` | Önerme dizisi + opsiyonlar | Çıkarımlar, çelişkiler, kanıtlar, uyarılar, `tms` | Girdiyi değiştirmez | Hata yerine uyarı/limit bayrağı | `JSON.stringify` güvenli (`tms` metotları içerdiğinden ham sonuç `structuredClone` edilmez; `derived`/`proofs` klonlanır) | Tam (`elapsedMs` hariç) | Ön-sürüm | Onaysız kayıtlar dışlanır; Is-Ought ve paraconsistent koruma aktif | Stable Candidate |
| `evaluateQuery` | `(routerRes, queryAst) => QueryResult` | Router çıktısı + AST | `{status, ...}` | Yok | Geçersiz AST'de `unknown` | JSON | Tam | Ön-sürüm | `entailed`/`contradicted`/`both`/`unknown` ayrımı | Stable Candidate |
| `classifyProblemType` | `(records) => string` | Önerme dizisi | Problem sınıfı | Yok | Yok | JSON | Tam | Ön-sürüm | Salt-okunur sınıflandırıcı | Stable Candidate |
| `verifyProofTrace`, `createProofSequence`, `explainProofTr` | `(proof, recordMap, ast)` / `(start?)` | Proof nesnesi + Map + AST | `{verified, ...}` / sayaç / string | Yok (sayaç hariç) | Fail-closed `{verified:false}` | Sonuç JSON | Tam | Ön-sürüm | Kurcalanmış kanıt reddedilir; dış gerçeklik kanıtı değildir | Stable Candidate |
| `buildTmsState` | `(records, derived, proofs) => TmsState` | Kayıtlar + kanıtlar | TMS grafı | Yok | Döngüsel kanıt reddedilir | JSON | Tam | Ön-sürüm | Çoklu destek ve revizyon geçersizleştirme | Stable Candidate |
| `listReasoningModules`, `registerReasoningModule`, `createReasoningRegistry` | `(opts?)` / `(mod)` / `()` | Modül tanımı | Liste / Registry | Global veya izole Map | Geçersiz modülde `Error` | Liste JSON | Tam | Experimental | İzole çoklu oturum için `createReasoningRegistry()` kullanın | Experimental |
| `createFuzzyWorkspace`, `evaluateMembership`, `runFuzzyInference`, `verifyFuzzyTraceReplay`, `createFuzzyTraceSequence`, `FUZZY_*` | Workspace / MF / Inference / Replay | Fuzzy kavram/küme/gözlem/kural | Üyelik / Mamdani çıktısı + iz | Workspace kendi içi | `RangeError` / `snapshot_restore_failed` / `schema_mismatch` | `replaySnapshot` JSON-safe | Tam | Experimental | **Fuzzy → crisp terfi yasaktır**; `hypothetical_model` inanç sayılmaz | Experimental |
| `analyzeArgumentation`, `ARGUMENTATION_SCHEMA_VERSION` | `(input) => ArgResult` | Metin veya önermeler | Bileşenler, Toulmin, Dung | Yok | Güvenli boş analiz | JSON | Tam | Experimental | Örtük öncül `unconfirmed_assumption_candidate`; atıf izole | Experimental |
| `selectSocraticStrategy`, `createDialogueStrategyState`, `verifyStrategyTraceReplay`, `createStrategyTraceSequence`, `STRATEGY_*` | `(input) => StrategyResult` | Argüman + reasoning + state | Seçilen strateji + soru + iz | State kendi içi | Fail-closed `verified:false` / `snapshot_restore_failed` | JSON | Tam | Experimental | Kullanıcı sonlandırma özerkliğine uyar; dayanağı olmayan soru engellenir | Experimental |

## 2. Şema Sürümleri vs. Public API Sürümü

Public API sürümü (`0.1.0-rc.1`) ile veri/snapshot şema sürümleri bağımsızdır:

| Bileşen | Sabit | Güncel Değer | Kabul Edilen Legacy Değerler |
|---|---|---|---|
| Session Snapshot | `SCHEMA_VERSION` | `1` | `undefined` (Legacy A/B), `"1"`, `"sade-v1"` (SocraTest checkpoint) |
| Canonical Semantic Model | `SEMANTIC_SCHEMA_VERSION` | `2` | v1 kayıtlar `normalizeLegacyProposition` ile okunur |
| Fuzzy Workspace Snapshot | `FUZZY_SCHEMA_VERSION` | `1` | `undefined` (minimal legacy fuzzy nesnesi) |
| Argumentation Model | `ARGUMENTATION_SCHEMA_VERSION` | `1` | — |
| Strategy State Snapshot | `STRATEGY_SCHEMA_VERSION` | `1` | `undefined` (minimal legacy strategy nesnesi) |

## 3. Snapshot Uyumluluk Matrisi

| Sınıf | Açıklama | Durum | Davranış / Kanıt |
|---|---|---|---|
| **Legacy A** | Eski Sprint 01/02 önerme kayıtları (`ast` yok, `version` yok) | **Destekleniyor** | `P5D-SNAP-09` ile doğrulandı; önermeler kayıpsız yüklenir ve çıkarım router'ında işlenir. |
| **Legacy B** | SocraTest tarayıcı checkpoint formatı (`version: "1"` veya `"sade-v1"`) | **Destekleniyor** | `src/experience/session-safety.js` çıktısıyla birebir uyumlu; `P5D-SNAP-09` ve `P4C-CHAR-1` ile doğrulandı. |
| **Legacy C** | `schemaVersion` / `candidates` alanı eksik eski fuzzy workspace snapshot | **Destekleniyor** | `P5D-SNAP-09` ile doğrulandı; eksik koleksiyonlar güvenle boş başlatılır. |
| **Legacy D** | `schemaVersion` / opsiyonel dizileri eksik eski strategy state snapshot | **Destekleniyor** | `P5D-SNAP-09` ile doğrulandı; eksik alanlar varsayılan değerlerle yüklenir. |
| **Pre-Sprint-19 Git Snapshot** | Sığ Git geçmişi (`fa73932` öncesi) tarihsel dosyaları | **Doğrulanmadı (`not_tested`)** | Aktif repoda `fa73932` öncesi commit geçmişi bulunmadığından sahte kanıt üretilmedi. |
| **Current (Phase 5C/5D)** | Tam `version: 1` + `fuzzyState` + `strategyState` snapshot | **Destekleniyor** | `P5D-SNAP-08`: `JSON.stringify` ve `structuredClone` round-trip birebir eşdeğer. |
| **Malformed / Unsupported** | `version: 2/99`, bozuk AST, yinelenen ID, klonlanamayan alan, `__proto__`, `>24` önerme | **Güvenli biçimde reddediliyor** | `P5D-SNAP-10`: Atomik rollback (`Option A`) — önceki geçerli session, fuzzy ve strategy durumu dokunulmadan korunur. |

## 4. Çalışma Zamanı (Runtime) Uyumluluk Matrisi

| Ortam | Test Durumu | Kanıt |
|---|---|---|
| Node.js `v18.20.4` (mevcut geliştirici ortamı) | **PASS** | `npm test`, `P5D-CNS-06` dış ESM tüketici, `worker_threads` stres testi, JSON/`structuredClone`/Unicode/replay. |
| Node.js 20 LTS / 22 LTS | **`not_tested`** | Bu makinede yalnızca Node `v18.20.4` yüklüdür; diğer LTS sürümleri test edilmedi olarak raporlanır. |
| Headless Chromium (Bağımsız Browser ESM) | **PASS** | `P5D-CNS-07`: SocraTest UI ve `browser-engine.js` olmadan izole `dist/index.js` ESM import, çıkarım, replay, 2 oturum, JSON snapshot, 0 ağ isteği, 0 hata. |
| Bağımsız ESM Tüketici Projesi (`npm pack` + `tar`) | **PASS** | `P5D-PKG-03/04/05`, `P5D-CNS-06`: Repo dışı `os.tmpdir()` projesinde yerel paket kurulumu ve yürütme. |
| Cloudflare Workers (Build/Uyumluluk İncelemesi) | **Statik Uyumlu (Canlı Endpoint Eklenmedi)** | `esbuild --platform=neutral` paketi 0 Node-spesifik (`fs`/`path`/`process`/`crypto`) bağımlılık içerir; `wrangler` için canlı endpoint veya deploy bu fazda yapılmadı. |

**Bilimsel Dürüstlük Notu:** Deterministik doğrulama, kullanıcı iddialarının dış dünyada doğru olduğunu kanıtlamaz.
