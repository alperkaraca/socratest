# SADE Real-World Pilot Evaluation (Phase 5F)

**Project:** SocraTest / SADE  
**Creator & Lead Developer:** Alper Karaca ([https://github.com/alperkaraca](https://github.com/alperkaraca))  
**Repository:** [https://github.com/alperkaraca/socratest](https://github.com/alperkaraca/socratest)  
**Pilot Application:** `SADE İddia Atölyesi` (`pilots/sade-argument-workbench`)  
**SDK Under Test:** `@sade-local-rc/core@0.1.0-rc.1` (48 public exports, offline tarball install)  
**Baseline Verified CI:** Commit `af36281` — GitHub Actions Run `49056062262` ([link](https://github.com/alperkaraca/socratest/actions/runs/49056062262)) — Node 22/24/26 `533/533 PASS`, `0 annotations`, Chromium E2E PASS, 5/5 evaluations PASS  
**Phase 5F CI Status:** `PENDING NEW CI VERIFICATION` (verified locally on Linux sandbox; awaiting push to GitHub Actions)

---

## 1. Executive Summary & Three Separate Verdicts

| Evaluation Dimension | Status Verdict | Basis |
| :--- | :--- | :--- |
| **Pilot Product Engineering** | `READY FOR CONTROLLED USER PILOT` | Independent browser product installed from packed tarball (`@sade-local-rc/core@0.1.0-rc.1`), zero SocraTest UI/Worker/D1/LLM dependencies, 100% pass across automated Node & real Headless Chromium E2E (`P5F-UX-01..18`). |
| **Human Pilot Evidence** | `HUMAN PILOT NOT CONDUCTED` | No external human participants have run usability sessions yet. Zero fabricated human metrics are reported. Section 5 defines the privacy-first 3–5 volunteer protocol. |
| **Public Distribution & Licensing** | `OWNER DECISION PENDING` | No `LICENSE` file exists in repository root. Public release, npm publication, and licensing remain gated on Alper Karaca's explicit decision. |

---

## 2. Measured Performance & Resource Footprint

All timings below were measured directly via `node --input-type=module` against the real offline-installed `@sade-local-rc/core@0.1.0-rc.1` tarball on the sandbox environment (`Linux x64`, `2 vCPU`, `Node v18.20.4`; CI matrix verifies `Node 22/24/26`):

| Metric | Measured Value | Notes |
| :--- | :--- | :--- |
| Isolated SDK build + `npm pack` + offline `npm install` + pilot staging | `1,010.89 ms` | Full clean stage outside `REPO_ROOT` |
| ESM bundle dynamic import (`dist/index.js`) | `9.66 ms` | Single self-contained ESM file, zero runtime dependencies |
| 2-premise Modus Ponens (`accept` x2 + `reason()` + `evaluateQuery()`) | `6.48 ms` | Deterministic `entailed`, 1 replay-verified proof |
| Session `snapshot()` + clean `restore()` roundtrip | `1.27 ms` | JSON-serializable state with atomic rollback on malformed input |
| Real Headless Chromium E2E full 18-step lifecycle (`P5F-UX-01..18`) | `1,911.03 ms` | Zero console errors, zero page errors, zero external network requests |
| Installed SDK bundle (`vendor/sade-core/index.js`) | `459,105 bytes` (`105,673 bytes` gzip) | SHA-256 `69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc` |
| Pilot frontend (`index.html` + `app.js` + `styles.css`) | `34,050 bytes` total | `10,617 B` HTML + `16,872 B` JS + `6,561 B` CSS; zero external CDN |

---

## 3. Developer Integration Effort & API Friction Log

Building `SADE İddia Atölyesi` strictly against the installed `@sade-local-rc/core@0.1.0-rc.1` tarball (zero imports from `src/`) revealed concrete integration realities:

1. **Integration Complexity (Low–Moderate):** A standalone browser application requires only an `<script type="importmap">` entry pointing `"@sade-local-rc/core"` to the staged `dist/index.js` bundle, ~490 lines of vanilla ESM UI code (`app.js`), and zero build toolchain or backend services.
2. **Observed API Friction Points (Candidate Improvements for Future `0.2.0` — NOT Altered in `0.1.0-rc.1`):**
   - **Structured Draft Boilerplate:** Constructing a structured proposition record requires passing `kind`, `atom`, `conditions` (for rules), `statement`, `quote`, `negated`, `modality`, `scope`, and `ast` together. A small ergonomic helper like `createLiteralDraft()` / `createRuleDraft()` in a future minor release would cut consumer boilerplate without changing core semantics.
   - **Query Evaluation Requires Calling `session.reason()` First:** Consumers pass the result of `session.reason()` into `evaluateQuery(reasonRes, ast, opts)`. While explicit and side-effect-free, documenting this two-step pattern prominently in consumer quickstarts prevents confusion.
   - **Proof Replay `recordMap` Assembly:** Calling `verifyProofTrace(proof, recordMap, conclusion.ast)` requires the host app to merge `session.list()` and `reasonRes.derived` into a `Map`. A convenience wrapper on `session` (e.g., `session.verifyProof(proof)`) would simplify UI Proof Inspectors in a future release.
   - **Conservative Free-Text Extraction:** `buildPropositionDraft(rawText)` intentionally abstains (`unformalized`) on vague or hedged natural language. This is a **safety strength**, not a bug, but UI copy must explain to end users *why* a free-text sentence was not automatically formalized.

---

## 4. Scientific Integrity & Epistemic Transparency Check

The pilot product enforces all SADE formal reasoning invariants directly in the UI:

- **Explicit User Consent Gate:** Both structured and free-text inputs generate a visible draft review card first. Unconfirmed or rejected drafts never enter `session.list()` or `session.reason()`.
- **Conditional Entailment Framing:** Every `entailed` result and verified proof explicitly states: *"Bu sonuç, seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir"* — never claiming absolute real-world truth.
- **Paraconsistent Contradiction Handling:** Conflicting premises (`P` and `¬P`) surface `both` while unrelated queries remain `unknown` (Principle of Explosion prevented).
- **TMS Revision & Stale Proof Retraction:** Flipping or removing a supporting premise immediately recomputes derivations and removes invalidated proofs from the Proof Inspector.
- **Experimental Strategy Isolation:** `session.selectStrategy(...)` is strictly optional, user-triggered, and labeled `[Experimental · <strategy>]`.

---

## 5. Human Usability Pilot Protocol (`NOT_CONDUCTED — HUMAN PILOT PENDING`)

**Current Status:** `NOT_CONDUCTED — HUMAN PILOT PENDING`  
No human user trials have been executed yet. Before promoting SADE beyond private local tarball distribution, run a controlled, privacy-first human pilot:

- **Cohort:** 3–5 volunteer participants (mix of non-technical thinkers, students, and 1–2 developers) running locally on `http://127.0.0.1`.
- **Privacy Guard:** Zero telemetry, zero cloud sync, zero personal data collection; participants may export/discard local JSON snapshots at will.
- **Structured 5-Task Script (15–20 minutes per participant):**
  1. Add a conditional rule and a supporting fact, confirm both via the draft review gate, and query the derived conclusion.
  2. Open the Proof Inspector and explain in their own words what the system proved and what it did *not* prove.
  3. Enter an ambiguous free-text sentence and observe the conservative `unformalized` warning.
  4. Introduce a contradictory premise, observe `both` vs. `unknown`, then revise or remove a premise to watch the proof retract.
  5. Export a JSON snapshot, reset the session, and re-import the snapshot.
- **Go/No-Go Thresholds for Next Phase:**
  - `>= 80%` unassisted completion of Tasks 1, 4, and 5.
  - `100%` participant comprehension that `entailed` means conditional derivation from confirmed premises (zero false belief in "AI objective truth").
  - Zero unhandled UI errors or data-loss events.


---

## 6. Phase 5F.5 Güncellemesi — Doğrulanmış Phase 5F CI Kanıtı & Phase 5G İnsan Pilotu Hazırlık Paketi

### 6.1 Güncel CI Kanıtları ve Aday Durumu

- **Last Verified CI (Phase 5F):** Commit `4423626a027a90ced9f6dfa5404dc2c7ae016503` (`4423626`) — GitHub Actions Run `49119213786` ([https://github.com/alperkaraca/socratest/actions/runs/49119213786](https://github.com/alperkaraca/socratest/actions/runs/49119213786))
  - **Node 22 / 24 / 26:** `543/543 PASS` (`0` hata, `0` uyarı).
  - **TypeScript strict (`npm run sade:typecheck`):** `PASS`.
  - **Chromium Pilot & SocraTest E2E:** `PASS`.
  - **Zorunlu 5 CI Değerlendirme Seti (`eval:symbolic`, `eval:formal`, `eval:fuzzy`, `eval:argumentation`, `eval:strategy`):** `5/5 PASS` (ek 6. değerlendirme `eval:scientific`: ayrı doğrulama olarak `PASS`).
- **Current Phase 5F.5 Candidate:** `LOCAL GATES PASS — REMOTE CI PENDING` (`REMOTE CI = PENDING PUSH`).
- **Erişilebilirlik & Ortam Dürüstlüğü:**
  - Kısıtlı sandbox ortamında Chromium `127.0.0.1` yönlendirmesi `ERR_BLOCKED_BY_ADMINISTRATOR` ile engellendiğinde testler otomatik olarak gerçek kurulu tarball çıktılarıyla `sandbox_document_fallback` (`Page.setDocumentContent`) kipine geçer; yerel geliştirici ortamında ve GitHub Actions koşucularında doğrudan yerel HTTP (`direct_http`) kullanılır. Bu iki kanıt türü ayrı raporlanır.
  - `SCREEN_READER_MANUAL_TEST = NOT_CONDUCTED`
  - `HUMAN PILOT = NOT CONDUCTED`
  - `PUBLIC DISTRIBUTION = OWNER DECISION PENDING`

### 6.2 Phase 5F.5 Güvenlik, Semantik ve UX Sertleştirme Özeti

- **Snapshot Import Safety (P0):** `validateImportableSnapshot` boş `{}`, `null`, `[]`, `{"version":1}`, tanınmayan nesne, desteklenmeyen sürüm, yinelenen kimlik ve bozuk AST girdilerini `session.restore()` çağrısından önce reddeder; geçerli boş snapshot ile dolu oturumu değiştirme girişiminde ayrı kullanıcı onayı (`#snapshotEmptyConfirmBar`) ister; SDK'nin legacy `restore(null)` sözleşmesini bozmaz.
- **Turkish Unicode Semantic Identity (P0):** `normalizeAtom` NFC normalizasyonu ve `toLocaleLowerCase("tr-TR")` kullanır (`ILIK`≠`İLİK`, `SIK`≠`SİK`, `OLUMLU`≠`ÖLÜMLÜ`, `KİŞİ`=`kişi`, NFC=NFD); geçersiz noktalama işaretlerinin farklı kavramları sessizce çarpıştırmasını reddeder.
- **Modality-Aware Query & Revision Provenance (P1):** `#queryModality` seçicisi (`descriptive` / `normative` / `evaluative`) ile Is–Ought ve bağlam izolasyonu korunur. Revizyonlarda orijinal kaynak (`quote`/`sourceText`) asla sessizce üzerine yazılmaz; `Orijinal kaynak` ile `Kullanıcı revizyonu` ayrı gösterilir ve eski kanıtlar TMS üzerinden geçersiz kılınır. *Snapshot notu:* `quote`, `sourceText`, `statement` ve `revision` alanları SDK snapshot/restore boyunca korunur; yalnızca oturum içi UI değişikliği etiketi (`revisionMetaMap`) geri yüklemede `negated` durumundan türetilir.
- **Local HTTP Server Hardening (P1):** `scripts/build-sade-pilot.mjs` geçersiz URL kodlamasında (`/%ZZ`) `400 Bad Request`, yol gezintisi ve gizli dosyalarda (`/%2e%2e/`, `/../`, `/.env`) `403 Forbidden`, `GET`/`HEAD` dışı metotlarda `405 Method Not Allowed` döner ve hatalı istekten sonra ayakta kalır.
- **Onboarding & Görünüm Modu (P2):** “Örnek bir mantıksal çıkarımı dene” akışı hiçbir önermeyi otomatik onaylamaz ve dolu oturumu silmez; `Temel Mod` / `Gelişmiş Mod` aynı SADE oturumunu paylaşır; Türkçe kavram sözlüğü (`#glossaryDetails`) eklendi.

### 6.3 Phase 5G İnsan Pilotu Hazırlık Paketi (`HUMAN PILOT = NOT CONDUCTED`)

1. **Katılımcı Görev Senaryosu (15–20 dk, 3–5 gönüllü):**
   - Görev 1: Rehberli örnekle `Yağmur yağıyor` (P) ve `Yağmur yağıyorsa zemin ıslanır` (P → Q) taslaklarını inceleyip açıkça onaylama.
   - Görev 2: `zemin_islanir` sorgusunu çalıştırma ve Kanıt İnceleyici'de kanıtın neyi gösterip neyi göstermediğini kendi cümleleriyle açıklama.
   - Görev 3: Belirsiz bir serbest Türkçe cümle girip `unformalized` uyarısını gözlemleme.
   - Görev 4: P önermesini revize edip orijinal kaynak–revizyon ayrımını ve kanıtın geri çekilmesini gözlemleme.
   - Görev 5: JSON snapshot dışa aktarma, `{}` ile hatalı içe aktarma denemesinin veri silmediğini görme ve geçerli snapshot geri yükleme.
2. **Gözlemci Kontrol Listesi:** Yardımsız görev tamamlama, taslak onay kapısında tereddüt/anlaşılırlık, `Temel Mod` → `Gelişmiş Mod` geçiş ihtiyacı, hata mesajlarının anlaşılırlığı, klavye/mobil kullanım sürtünmeleri.
3. **Başarı / Başarısızlık Ölçütleri:** Görev 1, 4 ve 5'te `>= %80` yardımsız tamamlama; Kanıt Kavrayışı sorularında `%100` koşullu türetim ayrımı; `0` veri kaybı veya yakalanmamış hata.
4. **Kullanıcının Kanıt Kavrayışı Soruları:**
   - *"Sistem `entailed` dediğinde, bu ifadenin gerçek dünyada kesinlikle doğru olduğunu mu iddia ediyor, yoksa başka bir şey mi söylüyor?"*
   - *"`unknown` sonucu ifadenin yanlış olduğu anlamına gelir mi?"*
   - *"Bir önermeyi revize ettiğinizde eski kaynağın hâlâ bu yeni ifadeyi desteklediğini düşünüyor musunuz?"*
5. **Veri Minimizasyonu ve Gönüllülük Açıklaması:** Pilot tamamen yerel `127.0.0.1` üzerinde çalışır; kişisel veri, e-posta, IP veya telemetri toplanmaz; katılım tamamen gönüllüdür ve katılımcı istediği an oturumu kapatabilir.
6. **Geliştirici Entegrasyon Geri Bildirim Soruları (1–2 geliştirici katılımcı için):** Tarball kurulum süresi ve sürtünmesi, `session.reason()` + `evaluateQuery()` iki adımlı akışının anlaşılırlığı, `verifyProofTrace` için `recordMap` kurmanın zorluğu, eksik görülen TypeScript tipleri.
7. **Deneysel Özelliklerin Açıklanması:** Sokratik soru önerisi (`Experimental`) yalnızca deterministik kurallarla çalışan isteğe bağlı bir yardımcıdır; LLM kullanmaz, zorunlu değildir ve formal kanıt üretmez.
8. **Kayıt Tutma Bilgilendirmesi:** Oturum sırasında ekran/ses kaydı yalnızca katılımcının önceden yazılı açık onayıyla alınır; varsayılan olarak yalnızca anonimleştirilmiş gözlemci notları tutulur, katılımcının yazdığı önerme metinleri saklanmaz.

## 7. Phase 5G.1 Güncellemesi — Sürümlü Deney Protokolleri, Şema Doğrulama & İstatistiksel Altyapı

- **Durum Özeti:**
  - `ENGINEERING_READINESS = READY_FOR_CONTROLLED_HUMAN_PILOT`
  - `EXPERIMENTAL_INFRASTRUCTURE_READINESS = EXPERIMENTAL_INFRASTRUCTURE_READY`
  - `HUMAN_PILOT_EVIDENCE = NOT_CONDUCTED`
  - `INDEPENDENT_DEVELOPER_EVIDENCE = NOT_CONDUCTED`
  - `COMPARATIVE_REASONING_EVIDENCE = NOT_ESTABLISHED`
  - `PUBLIC_DISTRIBUTION_READINESS = OWNER_DECISION_PENDING`
  - `REMOTE_CI = PENDING_NEW_VERIFICATION`
- **Sürümlü Protokol Kayıt Defteri (`evaluation/protocols/`):**
  - `sade-track-a-human-usability@1.0.0` (SHA-256: `a3965a0e3f43388eda3032ac1ca7dceb85269e1fc14e0c075281652178a2d3e8`) — 3–5 gönüllü, 6 görev (`T1`–`T6`), katılımcı düzeyinde birincil birleştirme, keşif amaçlı çalışma (popülasyon genellemesi yapılmaz).
  - `sade-track-b-developer-eval@1.0.0` (SHA-256: `19836f6236e65dff1fa85d5d3d058158259fa33a7fca0fca594970b9a1df04f9`) — Bağımsız harici geliştirici SDK tarball entegrasyon değerlendirmesi (`D1`–`D7`, sıfır iç `src/` importu).
  - `sade-track-c-comparative-reasoning@1.0.0` (SHA-256: `bd9db0247479ebba1815f99fea3f4cf86d1fcd4a7d7d979ff21e0f7d31b259b2`) — Yetkili `EXPERIMENT_GROUPS` (A–F) eşlemesi; Grup F açıkça tanısal tavan (`diagnosticOnly`) olarak ayrılmıştır.
- **Katı Şema, Gizlilik & Kanıt İzolasyonu:** `evaluation/protocols/human-pilot-schema.mjs` kişisel verileri (isim, e-posta, telefon, IP, ham beyan, cihaz parmak izi, TCKN), negatif süreleri, tutarsız tamamlama/yardım durumlarını, protokol sürüm/parmak izi uyuşmazlıklarını ve çelişkili tekrarları reddeder; açık rızası olmayan kayıtları dışlar. `.gitignore` ve `.assetsignore` `evaluation/participant-exports/` ile `*.participant-export.json` dosyalarını engeller.
- **Yerel Pilot Hazırlık Kiti:** `docs/pilot-kit/` altında katılımcıya yönelik Türkçe bilgilendirme/onam şablonu, beklenen yanıtları sızdırmayan 6 görevlik Türkçe görev kağıdı, ayrılmış gözlemci kılavuzu/puanlama rubriği ve Track B geliştirici kontrol listesi bulunur.
- **Tekrarlanabilir Rapor Üretimi (Yerel CLI):**
  - Sıfır insan kaydı raporu: `node evaluation/protocols/pilot-report-generator.mjs --format markdown`
  - Sentetik doğrulama örneği (insan kanıtından izole): `node evaluation/protocols/pilot-report-generator.mjs --records evaluation/protocols/fixtures/synthetic-human-pilot-fixture.json --format json`

## 8. Phase 5G.1.5 Güncellemesi — Adversarial Bütünlük Sertleştirmesi ve Track A `1.1.0`

- **Tarihsel CI Kayıtları:** `49119213786` (Phase 5F — `4423626`) ve `49161976870` (Phase 5F.5 — `0d7e1a0`) ayrı tarihsel kanıtlar olarak korunur; Phase 5G.1.5 yerel adayı `REMOTE_CI = PENDING_NEW_VERIFICATION` durumundadır.
- **Ardıl Protokol (`sade-track-a-human-usability@1.1.0`):** `1.0.0` (`a3965a0e...`) dokunulmadan korundu; `1.1.0` (`8650ee80c68503a5a1833c2918e6a32fcc1e87ea9815f66249181e28cd320711`) aşağıdaki sertleştirmeleri resmîleştirir (değişiklik öncesi toplanan gerçek insan verisi: `0`):
  - Her birincil ölçüt (kritik görevler ve koşullu çıkarım kavrayışı) için en az `3` değerlendirilebilir katılımcı zorunluluğu ve atlanmış kritik görevlerin muhafazakâr başarısızlık sayılması.
  - Bağımsız ve zorunlu sıfır gizlilik ihlali kapısı (`zeroPrivacyIncidentsGate`) ile bütün oturumlar ve bağımsız `safetyEvents` genelinde güvenlik olay taraması.
  - Girdi sırasından bağımsız deterministik birincil oturum seçimi (`earliest_deterministic_session_id_primary_only`) ve tekrarlanan oturumların izolasyonu.
  - `T3_PROOF_INSPECTOR` görevine bağlı katı kavrayış puanı–boolean tutarlılığı (`2 <=> true`, `0|1 <=> false`).
  - `evaluation/protocols/protocol-manifest.json` ile yeniden hash'lenmiş kurcalamaya karşı manifesto denetimi ve `evaluation/protocols/repo-hygiene.mjs` ile Git takipli dışa aktarım kontrolü.

## 9. Phase 5G.2 Güncellemesi — SADE Araştırma Konsolu ve Ön Koşul Bütünlük Kapanışı

- **Durum:** `RESEARCH_CONSOLE_LOCALLY_VERIFIED` · `REMOTE_CI_PENDING_NEW_VERIFICATION`
- **Ayrıştırılmış Kanıt Durumu:** `HUMAN_PILOT_EVIDENCE = NOT_CONDUCTED`, `INDEPENDENT_DEVELOPER_EVIDENCE = NOT_CONDUCTED`, `COMPARATIVE_REASONING_EVIDENCE = NOT_ESTABLISHED`, `PUBLIC_DISTRIBUTION_READINESS = OWNER_DECISION_PENDING`.
- **Ön Koşul Bütünlük Düzeltmeleri (6 Madde):** Eksik/bozuk/yinelenen `protocol-manifest.json` için fail-closed ret; `comprehensionScore: null` ile boolean `conditionalEntailmentUnderstood` eşleşmesinin reddi; 4 katmanlı doğrulama kanıtı ayrımı (`OWNER_REPORTED`, `SCHEMA_VALIDATED_RECORD`, `LOCALLY_EXECUTED_TEST_EVIDENCE`, `INDEPENDENTLY_VERIFIED_REMOTE_CI`); varsayılan aktif Track A protokolünün `1.1.0` olması (tarihsel `1.0.0` açıkça seçilebilir, çapraz sürüm karıştırma yasak); oturum başında açık birincil oturum kilidi; CLI `--safety-events` ve tam konsol JSON paketi desteği + `proof_replay_mismatch` durdurma kapısı.
- **Bağımsız SADE Araştırma Konsolu (`pilots/sade-research-console/`):** `npm run sade:research` ile yerel `127.0.0.1` üzerinde çalışır; gerçek çevrimdışı `@sade-local-rc/core@0.1.0-rc.1` tarball kurulumlu SADE İddia Atölyesini izole `iframe` içinde sunar, yetkili şema/analitik motorunu doğrudan tarayıcıya paketler ve gerçek Headless Chromium E2E testleriyle (yalnızca `simulated_run` etiketiyle) doğrulanmıştır. Ayrıntılı kullanım ve pilot öncesi kontrol listesi: `docs/sade-research-console-guide.md`.


## Phase 5G.2.5 — Research Console Integrity & UX Hardening Özeti

- **Önceki Uzak Doğrulanmış Referans:** `824a78aca4af1937df0cb58778185b98e1c9ecd5` · GitHub Actions Run `49178005771` (Node 22/24/26 — 3/3 PASS).
- **Kapatılan P0/P1/P2 Bulguları:** Varsayılan `simulated_run` + 3 onay kutulu insan pilotu aktivasyonu, onayda provenance kilidi, sıkı görev yaşam döngüsü ve `completeSession()` 6/6 kapısı, v2.0.0 kalıcı oturum kayıt defteri, fail-closed depolama + bozuk JSON koruma + çoklu sekme çakışma tespiti, çakışmasız idempotent `mergeBundle` ve açık onaylı `replaceBundle`, `eventId` tabanlı güvenlik olayı idempotency, silme mezar taşları (tombstone), `?researchMode=1` Workbench izolasyonu, monotonik dondurulan görev sayacı, CLI ve tarayıcı arasında ortak `evaluation/protocols/pilot-verdict.mjs` karar motoru, Türkçe görev başlıkları/durum etiketleri ve `EADDRINUSE` / `--auto-port` desteği.
- **Bilimsel Dürüstlük Durumu:** `RESEARCH_CONSOLE_INTEGRITY_LOCALLY_VERIFIED` · `HUMAN_PILOT = NOT_CONDUCTED` · `INDEPENDENT_DEVELOPER_PILOT = NOT_CONDUCTED` · `COMPARATIVE_REASONING_SUPERIORITY = NOT_ESTABLISHED` · `PUBLIC_DISTRIBUTION = OWNER_DECISION_PENDING` · `REMOTE_CI = PENDING_NEW_VERIFICATION`.
