# SADE API Compatibility & Contract Matrix (Phase 5E.5)

**Proje ve Geliştirici:** SocraTest / SADE — **Alper Karaca** (https://github.com/alperkaraca)  
**Kaynak Depo:** https://github.com/alperkaraca/socratest  
**Public API Sürümü:** `0.1.0-rc.2` (Ön-Sürüm — SemVer `1.0.0` taahhüdü değildir)
**TypeScript Sözleşmesi:** `types/sade-public-api.d.ts` (SDK paketi içinde `dist/index.d.ts`, `strict: true`, 48/48 export)

## 1. Public Export Sözleşme Tablosu (10 Ölçüt)

| Export | İmza | Girdi | Çıktı | Mutasyon | Hata Davranışı | Serileştirme | Determinizm | Sürüm Garantisi | Provenance / Güvenlik Sınırı | Sınıf |
|---|---|---|---|---|---|---|---|---|---|---|
| `SADE_PUBLIC_API_VERSION` | Sürüm literali | — | `"0.1.0-rc.2"` | Yok | Yok | JSON | Sabit | Ön-sürüm | — | Stable Candidate |
| `createSession` | `() => SadeSession` | Yok | Oturum nesnesi | Kendi iç durumu | `accept`/`relate`/`restore` geçersiz girdide fırlatır | `snapshot()` JSON + `structuredClone` | Oturum içi tam | Ön-sürüm | Yalnızca `user_confirmed` çıkarıma girer; `restore(unknown)` atomik rollback | Stable Candidate |
| `validateDraft` | `(raw, source) => ValidatedDraft` | Taslak nesnesi + kaynak metin | Normalize taslak | Girdiyi değiştirmez | `TypeError` (eksik alan, alıntı uyuşmazlığı) | JSON | Tam | Ön-sürüm | Kaynak metin dışı alıntı reddedilir | Stable Candidate |
| `SCHEMA_VERSION`, `SEMANTIC_SCHEMA_VERSION`, `MAX_ACCEPTED`, `AST_AFFECTING_SEMANTIC_FIELDS`, `MODALITIES`, `KINDS`, `RELATIONS`, `EPISTEMIC_STATUSES`, `FORMALIZATION_STATUSES` | Sabitler | — | Sayı / Dizi | Salt-okunur | Yok | JSON | Sabit | Ön-sürüm | Şema sabitleri API sürümünden bağımsızdır | Stable Candidate |
| `splitIntoClaims`, `buildPropositionDraft`, `buildClaimDrafts` | `(text) => Draft / Draft[]` | Türkçe metin | Aday taslak(lar) | Yok | Hata fırlatmaz, muhafazakâr fallback | JSON | Tam | Ön-sürüm | **Asla `user_confirmed` üretmez**; atıf/belirsizlik `unformalized` kalır | Stable Candidate |
| `validateAndGroundSemanticOutput` | `(payload, sourceText, provider?) => Result` | Semantik çıktı + kaynak metin | Doğrulanmış adaylar | Girdiyi değiştirmez | Yapısal red raporu | JSON | Tam | Ön-sürüm | Uydurma alıntı ve güvenlik duvarı ihlali engellenir | Stable Candidate |
| `AST`, `validateAst`, `formatAst`, `OPERATOR_SUPPORT_MATRIX` | Builder / `(ast, opts?)` | `FormalAstNode` | AST / `{valid,errors}` / string | Yok | `validateAst` fırlatmaz, `{valid:false}` döner | JSON | Tam | Ön-sürüm | Desteklenmeyen operatör ve bağlı olmayan değişken reddedilir | Stable Candidate |
| `COMPUTATIONAL_LIMITS` | Sabit nesne | — | Limit haritası | Salt-okunur | Yok | JSON | Sabit | Ön-sürüm | Hesaplama bütçesi üst sınırları | Stable Candidate |
| `runReasoningRouter` | `(records, options?) => ReasoningRouterResult` | Önerme dizisi ve opsiyonlar | Çıkarımlar, çelişkiler, kanıtlar, bütçe, tanılar ve `tms` | Girdiyi değiştirmez | Durum `complete` veya `resource_limit` | JSON canlı metotları atlar. Ham sonuç `structuredClone` ile kopyalanamaz. | Tam (`budget.elapsedMs` hariç) | Ön-sürüm | Onaysız kayıtlar dışlanır. Is-Ought ve çelişki-toleranslı koruma aktif. | Stable Candidate |
| `evaluateQuery` | `(routerRes, queryAst: unknown, ctx?) => QueryResult` | Router çıktısı ve doğrulanacak AST | Durum ve `reason` ya da eşleşen kayıt | Yok | Geçersiz AST’de `unsupported` | JSON | Tam | Ön-sürüm | `entailed` / `contradicted` / `both` / `unknown` / `unsupported` | Stable Candidate |
| `classifyProblemType` | `(records) => string` | Önerme dizisi | Problem sınıfı | Yok | Yok | JSON | Tam | Ön-sürüm | Salt-okunur sınıflandırıcı | Stable Candidate |
| `verifyProofTrace`, `createProofSequence`, `explainProofTr` | `(proof, recordMap, ast)` / `(start?)` | Proof nesnesi + Map + AST | `{verified, ...}` / sayaç / string | Yok (sayaç hariç) | Fail-closed `{verified:false}` | Sonuç JSON | Tam | Ön-sürüm | Kurcalanmış kanıt reddedilir; dış gerçeklik kanıtı değildir | Stable Candidate |
| `buildTmsState` | `(records, derived, proofs) => TmsState` | Kayıtlar + kanıtlar | TMS grafı (`retractPremises` metoduyla) | Yok | Döngüsel kanıt reddedilir | JSON (metotlar hariç) | Tam | Ön-sürüm | Çoklu destek ve revizyon geçersizleştirme | Stable Candidate |
| `listReasoningModules`, `registerReasoningModule`, `createReasoningRegistry` | `(opts?)` / `(name, fn)` / `()` | Modül tanımı | Liste / Registry | Global veya izole Map | Geçersiz modülde `TypeError` | Liste JSON | Tam | Experimental | İzole çoklu oturum için `createReasoningRegistry()` kullanın | Experimental |
| `createFuzzyWorkspace`, `evaluateMembership`, `runFuzzyInference`, `verifyFuzzyTraceReplay`, `createFuzzyTraceSequence`, `FUZZY_*` | Workspace / MF / Inference / Replay | Fuzzy kavram/küme/gözlem/kural | Üyelik / Mamdani çıktısı + iz | Workspace kendi içi | `RangeError` / `snapshot_restore_failed` / `schema_mismatch` | `replaySnapshot` JSON-safe | Tam | Experimental | **Fuzzy → crisp terfi yasaktır**; `hypothetical_model` inanç sayılmaz | Experimental |
| `analyzeArgumentation`, `ARGUMENTATION_SCHEMA_VERSION` | `(input) => ArgumentationResult` | Metin veya önermeler | Bileşenler, Toulmin, Dung | Yok | Güvenli boş analiz | JSON | Tam | Experimental | Örtük öncül `unconfirmed_assumption_candidate`; atıf izole | Experimental |
| `selectSocraticStrategy`, `createDialogueStrategyState`, `verifyStrategyTraceReplay`, `createStrategyTraceSequence`, `STRATEGY_*` | `(input) => StrategySelectionResult` | Argüman + reasoning + state | Seçilen strateji + soru + iz | State kendi içi | Fail-closed `verified:false` / `snapshot_restore_failed` | JSON | Tam | Experimental | Kullanıcı sonlandırma özerkliğine uyar; dayanağı olmayan soru engellenir | Experimental |

## RC.2 davranış ve tip uyumu

| Yüzey | Kurulu SDK sözleşmesi |
| --- | --- |
| `session.get(id)` | Kayıt varsa kopyasını, yoksa `null` döndürür. |
| `session.fuzzy` | Oturuma ait `FuzzyWorkspace`. `getState()` ve `snapshot()` kopya döndürür. |
| `remove`, `unrelate`, `relate` | Başarılı çağrı ve etkisiz çağrıda `void`. Yinelenen ilişki etkisizdir. Geçersiz ilişki ve 48 ilişki sınırını aşan yeni ilişki hata fırlatır. |
| `reject(draft?, reason?)` | `{ quote, reason, status: "rejected", timestamp }`. Metin olmayan alıntı boş dizgeye düşer, varsayılan neden `user_rejected`, zaman damgası epoch milisaniyedir. Eski snapshot’lardan geri yüklenen ret dizisi elemanları alan alan doğrulanmadığından `snapshot().rejected` tipi `unknown[]`. |
| `ReasoningRouterResult` | `status`, `policy`, `budget`, `confirmedRecords`, `modulesUsed`, çıkarımlar, tanı dizileri, proof/replay alanları, `evidenceTable`, canlı `queryEvidenceState` ve `tms` döndürür. Fuzzy giriş yoksa `fuzzy: null`. Problem sınıfı ayrı `classifyProblemType` çağrısından alınır. |
| `QueryResult` | Kanıt, bilinmeyen veya desteklenmeyen sorgu yolu `{ status, reason }` döndürür. Tam eşleşme `{ status: "entailed", recordId, derivationStatus }` döndürür. Karşıt kayıt eşleşmesi `{ status: "contradicted", recordId }` döndürür. |

RC.2’deki bildirim değişiklikleri TypeScript tüketicilerini etkileyebilir. JavaScript muhakeme davranışı ve snapshot şemaları RC.1 ile aynıdır. Ayrı sürüm kaydı ve doğrulama [RC.2 değişiklik kaydında](sade-sdk-changelog.md) bulunur.

## 2. Şema Sürümleri vs. Public API Sürümü

Public API sürümü (`0.1.0-rc.2`) ile veri/snapshot şema sürümleri bağımsızdır:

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
| **Current (Phase 5C/5D/5E)** | Tam `version: 1` + `fuzzyState` + `strategyState` snapshot | **Destekleniyor** | `P5D-SNAP-08`: `JSON.stringify` ve `structuredClone` round-trip birebir eşdeğer. |
| **Malformed / Unsupported** | `version: 2/99`, bozuk AST, yinelenen ID, klonlanamayan alan, `__proto__`, `>24` önerme | **Güvenli biçimde reddediliyor** | `P5D-SNAP-10`: Atomik rollback (`Option A`) — önceki geçerli session, fuzzy ve strategy durumu dokunulmadan korunur. |

## 4. Çalışma Zamanı (Runtime) ve Node.js Destek Politikası (13 Aralık 2026)

Resmî Node.js sürüm takvimine (`github.com/nodejs/Release`) göre güncel destek politikası ve son doğrulanmış GitHub Actions koşusu (`9446ded` / [Run 49054414305](https://github.com/alperkaraca/socratest/actions/runs/49054414305)):

| Ortam | Resmî Durum | SDK Politikası | Son Doğrulanmış CI (`9446ded`) | Notlar |
|---|---|---|---|---|
| **Node.js 18.x (Hydrogen)** | EOL (`2025-04-30`) | Legacy referans (yeni hedef değil) | **Local PASS (`v18.20.4`)** | Sandbox doğrulaması geçti; CI matrisinde yer almaz. |
| **Node.js 20.x (Iron)** | EOL (`2026-04-30`) | Hedef dışı (EOL) | **`not_targeted`** | EOL olduğundan yeni SDK CI matrisine alınmadı. |
| **Node.js 22.x (Jod)** | Maintenance LTS (EOL `2027-04-30`) | **Zorunlu CI Hedefi (`>=22.0.0`)** | **PASS** (Run `49054414305`) | 520/520 test, TypeScript strict, SDK packaging, Chromium E2E ve 5/5 eval PASS. |
| **Node.js 24.x (Krypton)** | Maintenance LTS (EOL `2028-04-30`) | **Zorunlu CI Hedefi (`>=22.0.0`)** | **PASS** (Run `49054414305`) | 520/520 test, TypeScript strict, SDK packaging PASS *(E2E ve 5/5 eval iş akışı tasarımı gereği Node 22 job'ında çalışır)*. |
| **Node.js 26.x (Lithium)** | Active LTS (EOL `2029-04-30`) | **Zorunlu CI Hedefi (`>=22.0.0`)** | **PASS** (Run `49054414305`) | 520/520 test, TypeScript strict, SDK packaging PASS *(E2E ve 5/5 eval iş akışı tasarımı gereği Node 22 job'ında çalışır)*. |
| **TypeScript `5.9.3` (`strict: true`)** | Desteklenen | Zorunlu Tip Sözleşmesi | **PASS** (Run `49054414305`) | `npm run sade:typecheck` + `P5E-TYPE-01..07`. |
| **Headless Chromium (Bağımsız Browser ESM)** | Desteklenen | Zorunlu Tarayıcı Tüketicisi | **PASS** (Run `49054414305`) | `P5D-CNS-07`: SocraTest UI olmadan izole `dist/index.js` ESM import, 0 ağ isteği, 0 hata. |
| **Harici Kurulu Tarball Tüketicisi (Phase 5E.5)** | Desteklenen | Zorunlu Çoklu Oturum Kapısı | **Local PASS (`PENDING NEW CI VERIFICATION`)** | `P5E5-PKG-06..P5E5-AUTH-12`: `npm install --offline --ignore-scripts` ile depo dışı `@sade-local-rc/core` tüketimi. |
| **Cloudflare Workers** | Statik Uyumlu | Canlı Endpoint Yok | **Statik Uyumlu** | `esbuild --platform=neutral` çıktısı 0 Node-spesifik yerleşik modül içerir; deploy yapılmadı. |

*Not: Phase 5E.5 değişiklikleri için yeni GitHub Actions koşusu henüz çalıştırılmamıştır (`PENDING NEW CI VERIFICATION`).*

**Bilimsel Dürüstlük Notu:** Deterministik doğrulama, kullanıcı iddialarının dış dünyada doğru olduğunu kanıtlamaz.


## 5. Phase 5E.5 Doğrulanmış CI & Phase 5F Pilot Uyumluluğu

- **Son Doğrulanmış GitHub Actions Koşusu:** Commit `af36281` — [Run 49056062262](https://github.com/alperkaraca/socratest/actions/runs/49056062262) (`Node 22/24/26`: **533/533 PASS**, `0 annotations`, SHA-pinned `actions/checkout@v7.0.1` & `actions/setup-node@v7.2.0`, harici tarball çoklu oturum servisi PASS).
- **Phase 5F Bağımsız Tarayıcı Pilotu (`pilots/sade-argument-workbench`):** Kurulu `@sade-local-rc/core@0.1.0-rc.1` tarball çıktısını `<script type="importmap">` ile yükler; gerçek Headless Chromium E2E (`P5F-UX-01..18`) yerel olarak PASS, yeni GitHub Actions koşusu `PENDING NEW CI VERIFICATION`.


## 6. Phase 5F Doğrulanmış CI & Phase 5F.5 Aday Durumu

- **Last Verified CI (Phase 5F):** Commit `4423626` — [Run 49119213786](https://github.com/alperkaraca/socratest/actions/runs/49119213786) (`Node 22/24/26`: **543/543 PASS**, TypeScript strict PASS, Chromium pilot & SocraTest E2E PASS, 5/5 zorunlu CI evaluation PASS).
- **Current Phase 5F.5 Candidate:** `LOCAL GATES PASS — REMOTE CI PENDING` (48 public export, `0.1.0-rc.1` ve SDK legacy `session.restore(null)` sözleşmesi değişmeden korundu).
