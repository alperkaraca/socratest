# SADE Independent Public API Reference (`src/sade/index.js`)

**Public API Sürümü:** `0.1.0-rc.2` (Ön-Sürüm / Release Candidate — henüz SemVer `1.0.0` taahhüdü değildir)
**Proje ve Geliştirici:** SocraTest / SADE — **Alper Karaca** (https://github.com/alperkaraca)
**Kaynak Depo:** https://github.com/alperkaraca/socratest
**TypeScript Tip Sözleşmesi:** `types/sade-public-api.d.ts` (SDK paketi: `dist/index.d.ts`, strict mode)
**Hedef Node.js Politikası:** Node.js 22 LTS, 24 LTS, 26 Active LTS (`>=22.0.0`; Node 18/20 EOL)

## 1. SADE Nedir?

SADE (*Socratic Argumentation & Deductive Engine*), deterministik çoklu-mantık çıkarım (önermeler, yüklem, niceleyici, deontik, defeasible, çelişki-toleranslı kanıt tablosu ve Truth Maintenance System), açıklanabilir bulanık mantık (Mamdani), argüman madenciliği ve Sokratik diyalektik strateji seçimini bir araya getiren bağımsız bir nöro-sembolik muhakeme çekirdeğidir.

`src/sade/index.js`, bu çekirdeği SocraTest web arayüzüne, Cloudflare Workers ortamına, D1 veritabanına veya Gemini API anahtarına bağımlı olmadan saf Node.js, tarayıcı veya sunucu servislerinden doğrudan kullanmak için tasarlanmış ince public API giriş noktasıdır.

## 2. Import Etme ve `session.accept()` Kullanım Örneği

```js
import {
  createSession,
  buildPropositionDraft,
  AST,
  evaluateQuery,
  verifyProofTrace
} from "./src/sade/index.js";

const session = createSession();

// 1. Önerme taslağı (draft) üretimi — henüz kullanıcı onayı değildir
const draft = buildPropositionDraft("Şeffaflık güveni artırır.");

// 2. Açık kullanıcı onayı ile session.accept() zorunlu alanları:
//    kind ("literal" | "rule" | "unformalized"), modality, negated (boolean),
//    quote (kaynak metinde geçmeli), statement, atom (ve "rule" için conditions[])
const p1 = session.accept({
  quote: "Şeffaflık vardır.",
  statement: "Şeffaflık vardır.",
  atom: "seffaflik_var",
  kind: "literal",
  negated: false,
  modality: "descriptive",
  scope: "genel",
  ast: AST.prop("seffaflik_var")
}, "Şeffaflık vardır.");

const p2 = session.accept({
  quote: "Şeffaflık varsa güven artar.",
  statement: "Şeffaflık varsa güven artar.",
  atom: "guven_artar",
  conditions: ["seffaflik_var"],
  kind: "rule",
  negated: false,
  modality: "descriptive",
  scope: "genel",
  ast: AST.implies(AST.prop("seffaflik_var"), AST.prop("guven_artar"))
}, "Şeffaflık varsa güven artar.");

const res = session.reason();
const q = evaluateQuery(res, AST.prop("guven_artar")); // { status: "entailed", ... }
```

## 3. Bağımsız Çekirdek vs. SocraTest Ürün Katmanı

| Katman | Dizinler | SADE Public API Kapsamında mı? |
|---|---|---|
| Bağımsız Çekirdek | `src/core/`, `src/reasoning/`, `src/argumentation/`, `src/strategy/`, `src/semantic/` (yerel taslak ve doğrulama) | Evet (`src/sade/index.js`) |
| Ürün Veri & Sezgisel Skorlama | `src/data/`, `src/experience/` (arketip, filozof eşleştirme, tutarlılık skoru) | Hayır (SocraTest ürününe özgü) |
| Web Arayüzü & Tarayıcı Adaptörü | `index.html`, `src/ui/`, `src/controllers/`, `src/adapters/browser-engine.js` | Hayır |
| Sunucu, Bulut Hafıza & Bilgi | `worker.js`, `functions/`, `src/server/`, `src/memory/`, `src/knowledge/` | Hayır |

## 4. Public Export Sözleşmesi (Stable Candidate vs. Experimental)

Ayrıntılı 10 sütunlu imza, girdi/çıktı, mutasyon, hata ve determinizm tablosu için `docs/sade-api-compatibility-matrix.md` belgesine bakın.

| Export | Kaynak Modül | Kararlılık | Determinizm & Provenance Notu |
|---|---|---|---|
| `SADE_PUBLIC_API_VERSION` | `src/sade/index.js` | Stable Candidate | Salt-okunur sürüm sabiti (`0.1.0-rc.2`). |
| `createSession` | `src/core/session.js` | Stable Candidate | Oturum-kapsamlı durum, TMS revizyonu, atomik snapshot/restore, izole strateji sayacı. |
| `validateDraft` | `src/core/model.js` | Stable Candidate | Taslak şema doğrulayıcısı; geçersiz taslakta `TypeError` fırlatır. |
| `SCHEMA_VERSION`, `SEMANTIC_SCHEMA_VERSION`, `MAX_ACCEPTED`, `AST_AFFECTING_SEMANTIC_FIELDS`, `MODALITIES`, `KINDS`, `RELATIONS`, `EPISTEMIC_STATUSES`, `FORMALIZATION_STATUSES` | `src/core/model.js`, `src/core/session.js` | Stable Candidate | Salt-okunur şema ve alan sabitleri. |
| `buildPropositionDraft`, `buildClaimDrafts`, `splitIntoClaims` | `src/semantic/local-drafts.js` | Stable Candidate | Yalnızca aday taslak üretir; **asla kullanıcı onayı sayılmaz**. |
| `validateAndGroundSemanticOutput` | `src/semantic/validation-pipeline.js` | Stable Candidate | Alıntı dayanağı ve biçimselleştirme sınırlarını uygular. |
| `AST`, `validateAst`, `formatAst`, `OPERATOR_SUPPORT_MATRIX` | `src/reasoning/ast.js` | Stable Candidate | Biçimsel AST oluşturucu, doğrulayıcı ve biçimlendirici. |
| `COMPUTATIONAL_LIMITS` | `src/reasoning/limits.js` | Stable Candidate | Hesaplama derinliği ve önerme sayısı üst sınırları. |
| `runReasoningRouter`, `evaluateQuery`, `classifyProblemType` | `src/reasoning/router.js` | Stable Candidate | Yalnızca `user_confirmed` önermeleri işler; hesaplama başına izole `proofSequence` kullanır. |
| `listReasoningModules`, `registerReasoningModule`, `createReasoningRegistry` | `src/reasoning/router.js` | Experimental | Genişletilebilir reasoning registry; izole kullanım için `createReasoningRegistry()` önerilir. |
| `verifyProofTrace`, `createProofSequence`, `explainProofTr` | `src/reasoning/proof.js` | Stable Candidate | Deterministik proof replay ve `prf_*` kimlik dizisi üretici. |
| `buildTmsState` | `src/reasoning/tms.js` | Stable Candidate | Çoklu destek, döngü reddi ve geri çekme (retraction) bakımı. |
| `createFuzzyWorkspace`, `evaluateMembership`, `runFuzzyInference`, `verifyFuzzyTraceReplay`, `createFuzzyTraceSequence`, `FUZZY_SCHEMA_VERSION`, `FUZZY_LIMITS`, `FUZZY_PROVENANCE_TYPES`, `FUZZY_REPLAY_CAVEAT_TR` | `src/reasoning/fuzzy/*` | Experimental | Bulanık üyelik dereceleri klasik doğruluk veya olasılık değildir; `illustrative_example` / `hypothetical_model` onaylı inanç sayılmaz. |
| `analyzeArgumentation`, `ARGUMENTATION_SCHEMA_VERSION` | `src/argumentation/index.js` | Experimental | Argüman bileşenleri, Toulmin ve Dung grounded semantics; örtük öncüller `unconfirmed_assumption_candidate` kalır. |
| `selectSocraticStrategy`, `createDialogueStrategyState`, `verifyStrategyTraceReplay`, `createStrategyTraceSequence`, `STRATEGY_SCHEMA_VERSION`, `STRATEGY_POLICY_VERSION` | `src/strategy/*` | Experimental | Deterministik soru aday seçimi; kullanıcı sonlandırma özerkliğine uyar. |

## 5. Oturum Yaşam Döngüsü ve Onay Sınırı

SADE kesin olarak dört aşamalı akışı zorunlu kılar:

1. **Draft Generation (`buildPropositionDraft` / `buildClaimDrafts`):** Doğal dil metninden aday önerme taslağı üretilir. Bu aşama kesin çıkarıma katılmaz.
2. **Validation (`validateDraft` / `validateAndGroundSemanticOutput`):** Atıf, niceleyici, olumsuzlama kapsamı ve alıntı dayanağı denetlenir.
3. **Explicit Acceptance (`session.accept(draft, source, origin)`):** Yalnızca açıkça kabul edilen önermeler `user_confirmed` olarak oturuma girer. Reddedilen yorumlar `session.reject()` ile izole edilir.
4. **Formal Inference (`session.reason()` / `runReasoningRouter`):** Yalnızca onaylı önermeler ve doğrulanmış AST'ler biçimsel çıkarıma katılır.

`session.get(id)` kaydın kopyasını veya `null` döndürür. Bulanık çalışma alanına `session.fuzzy` üzerinden erişilir. `remove`, `unrelate` ve `relate` dönüş değeri üretmez. `reject` kısa ret kaydı olarak `quote`, `reason`, `status: "rejected"` ve `timestamp` döndürür.

Router’ın `complete` ve `resource_limit` durumlarında sonuç alanları aynıdır. Neden ve sayaçlar `budget` içinde, doğrulanmış girdiler `confirmedRecords` içinde, desteklenmeyen girdiler `unsupported` içinde bulunur. Sorgu için canlı `queryEvidenceState` ve `tms` içeren router sonucunu kullanın. Kalıcılık için oturum snapshot’ını saklayın.

## 6. Proof Trace, Fuzzy Trace ve Deterministik Kimlik Kapsamı

- **Proof Trace (`prf_*`):** Her `runReasoningRouter()` çağrısı kendi yerel `createProofSequence()` örneğini oluşturur ve 5 mantık alt modülüne (`propositional`, `quantifier`, `predicate`, `deontic`, `defeasible`) geçirir. Başlıca alanlar `proofId`, `ruleName`, `premiseIds`, `conclusionId`, `logicModule`, `derivationDepth` ve `status`.
- **Fuzzy Trace (`ft_*`):** Her `runFuzzyRouterAdapter()` / `runFuzzyInference()` çağrısı kendi yerel `createFuzzyTraceSequence()` örneğini kullanır; `traceSequence` nesnesi asla `replaySnapshot` içine yazılmaz.
- **Strategy Trace (`st_*`):** Her `createSession()` örneği kendi oturum-kapsamlı `strategyTraceSequence` sayacını taşır. `clear()` veya `restore()` sonrası sayaç sıfırlanır.
- **Küresel vs. Oturum-Yerel Kimlik Farkı:** `prf_1`, `ft_1`, `st_1` kimlikleri hesaplama/oturum yerelinde deterministiktir; çoklu kiracılı/dağıtık sistemler küresel benzersizlik için kendi oturum kimliğiyle birleştirmelidir (`${sessionId}:${proofId}`).

## 7. Snapshot / Restore Atomikliği ve Hata Sözleşmeleri

- **Snapshot Şema Alanları:** `version` (`1`; legacy checkpoint uyumluluğu için `"1"` ve `"sade-v1"` kabul edilir), `sequence`, `propositions[]`, `relations[]`, `rejected[]`, `fuzzyState`, `strategyState`. Tüm alanlar saf JSON ve `structuredClone` ile serileştirilebilir.
- **Kasıtlı Temizleme:** `session.restore(null)`, `session.restore(undefined)` ve `session.restore({})` oturumu (fuzzy ve strategy durumları dahil) temiz boş duruma sıfırlar.
- **Atomik Rollback Garantisi (Phase 5D):** Geçersiz, bozuk AST içeren, yinelenen ID'li, klonlanamayan, zararlı prototip anahtarlı (`__proto__`/`constructor`/`prototype`), desteklenmeyen şema sürümlü veya kaynak sınırını aşan snapshot'larda `restore()` önce doğrulama yapar; hata fırlatıldığında mevcut oturum, fuzzy ve strategy durumları **hiç değişmeden korunur**.
- **Hata ve Durum Kodları:**
  - `schema_mismatch`: Desteklenmeyen snapshot, fuzzy veya strategy şema sürümü.
  - `snapshot_restore_failed`: Yapısal olarak bozuk, klonlanamayan, yinelenen ID'li veya geçersiz AST/ilişki içeren snapshot.
  - `resource_limit`: `MAX_ACCEPTED` (24 önerme), 48 ilişki veya `COMPUTATIONAL_LIMITS` / `FUZZY_LIMITS` aşımı (asla sessiz `complete` gibi sunulmaz).
  - `evaluateQuery` beş durum döndürür. `entailed`, `contradicted`, `both`, `unknown` ve `unsupported`. Kanıt ve hata yollarında `reason`, tam veya karşıt kayıt eşleşmesinde `recordId` alanını okuyun.
  - Replay doğrulama (`verifyProofTrace`, `verifyFuzzyTraceReplay`, `verifyStrategyTraceReplay`): Kurcalanmış izlerde `{ verified: false, ... }` ile fail-closed reddeder.

## 8. Bilinen Sınırlamalar ve Bilimsel Dürüstlük Beyanı

- **Deterministik doğrulama, kullanıcı iddialarının dış dünyada doğru olduğunu kanıtlamaz.** Aynı deterministik motorla proof/fuzzy/strategy yeniden oynatımı yalnızca hesaplama bütünlüğü, revizyon uyumu ve kurcalama tespitini doğrular; ampirik veya felsefi hakikat ispatı değildir.
- **Doğal dil yorumu kesin değildir:** `buildPropositionDraft()` muhafazakâr bir Türkçe aday ayrıştırıcıdır; karmaşık, belirsiz, niceleyicili veya üçüncü şahsa atfedilen ifadeleri `unformalized` bırakır.
- **Ön-Sürüm Uyarısı:** `0.1.0-rc.2` bir sürüm adayıdır. `Stable Candidate` olarak işaretlenen export'lar kararlı adaydır ancak SemVer `1.0.0` garantisi ayrı bir sürüm kararıyla verilecektir. `Experimental` API'ler minor sürümlerde değişebilir.

## 9. Çalıştırılabilir Örnekler ve Kontrollü Özel Pilot

- Tekil oturum örneği: `node examples/sade-standalone.mjs`
- Çoklu oturum servis örneği: `node examples/sade-multi-session-service.mjs`
- İzole SDK derleyici: `node scripts/build-sade-sdk.mjs`
- Kontrollü özel pilot kılavuzu: `docs/sade-sdk-private-pilot.md`
