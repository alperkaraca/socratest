# SADE Independent Public API Reference (`src/sade/index.js`)

## 1. SADE Nedir?

SADE (*Socratic Argumentation & Deductive Engine*), deterministik çoklu-mantık çıkarım (önermeler, yüklem, niceleyici, deontik, defeasible, çelişki-toleranslı kanıt tablosu ve Truth Maintenance System), açıklanabilir bulanık mantık (Mamdani), argüman madenciliği ve Sokratik diyalektik strateji seçimini bir araya getiren bağımsız bir nöro-sembolik muhakeme çekirdeğidir.

`src/sade/index.js`, bu çekirdeği SocraTest web arayüzüne, Cloudflare Workers ortamına, D1 veritabanına veya Gemini API anahtarına bağımlı olmadan saf Node.js, tarayıcı veya sunucu servislerinden doğrudan kullanmak için tasarlanmış ince public API giriş noktasıdır.

## 2. Import Etme

```js
import {
  createSession,
  buildPropositionDraft,
  AST,
  runReasoningRouter,
  evaluateQuery,
  verifyProofTrace
} from "./src/sade/index.js";
```

## 3. Bağımsız Çekirdek vs. SocraTest Ürün Katmanı

| Katman | Dizinler | SADE Public API Kapsamında mı? |
|---|---|---|
| Bağımsız Çekirdek | `src/core/`, `src/reasoning/`, `src/argumentation/`, `src/strategy/`, `src/semantic/` (yerel taslak ve doğrulama) | Evet (`src/sade/index.js`) |
| Ürün Veri & Sezgisel Skorlama | `src/data/`, `src/experience/` (arketip, filozof eşleştirme, tutarlılık skoru) | Hayır (SocraTest ürününe özgü) |
| Web Arayüzü & Tarayıcı Adaptörü | `index.html`, `src/ui/`, `src/controllers/`, `src/adapters/browser-engine.js` | Hayır |
| Sunucu, Bulut Hafıza & Bilgi | `worker.js`, `functions/`, `src/server/`, `src/memory/`, `src/knowledge/` | Hayır |

## 4. Public Export Sözleşmesi

| Export | Kaynak Modül | Kararlılık | Determinizm & Provenance Notu |
|---|---|---|---|
| `SADE_PUBLIC_API_VERSION` | `src/sade/index.js` | Kararlı | Salt-okunur sürüm sabiti (`0.1.0-rc.1`). |
| `createSession` | `src/core/session.js` | Kararlı | Oturum-kapsamlı durum, TMS revizyonu, snapshot/restore, izole strateji sayacı. |
| `validateDraft` | `src/core/model.js` | Kararlı | Taslak şema doğrulayıcısı; hata nesnesi veya temiz durum döner. |
| `SCHEMA_VERSION`, `SEMANTIC_SCHEMA_VERSION`, `MAX_ACCEPTED`, `AST_AFFECTING_SEMANTIC_FIELDS`, `MODALITIES`, `KINDS`, `RELATIONS`, `EPISTEMIC_STATUSES`, `FORMALIZATION_STATUSES` | `src/core/model.js`, `src/core/session.js` | Kararlı | Salt-okunur şema ve alan sabitleri. |
| `buildPropositionDraft`, `buildClaimDrafts`, `splitIntoClaims` | `src/semantic/local-drafts.js` | Kararlı | Yalnızca aday taslak üretir; **asla kullanıcı onayı sayılmaz**. |
| `validateAndGroundSemanticOutput` | `src/semantic/validation-pipeline.js` | Kararlı | Alıntı dayanağı ve biçimselleştirme sınırlarını uygular. |
| `AST`, `validateAst`, `formatAst`, `OPERATOR_SUPPORT_MATRIX` | `src/reasoning/ast.js` | Kararlı | Biçimsel AST oluşturucu, doğrulayıcı ve biçimlendirici. |
| `COMPUTATIONAL_LIMITS` | `src/reasoning/limits.js` | Kararlı | Hesaplama derinliği ve önerme sayısı üst sınırları. |
| `runReasoningRouter`, `evaluateQuery`, `listReasoningModules`, `registerReasoningModule`, `createReasoningRegistry`, `classifyProblemType` | `src/reasoning/router.js` | Kararlı | Yalnızca `user_confirmed` önermeleri işler; hesaplama başına izole `proofSequence` ve isteğe bağlı izole `extensionRegistry` destekler. |
| `verifyProofTrace`, `createProofSequence`, `explainProofTr` | `src/reasoning/proof.js` | Kararlı | Deterministik proof replay ve `prf_*` kimlik dizisi üretici. |
| `buildTmsState` | `src/reasoning/tms.js` | Kararlı | Çoklu destek, döngü reddi ve geri çekme (retraction) bakımı. |
| `createFuzzyWorkspace`, `evaluateMembership`, `runFuzzyInference`, `verifyFuzzyTraceReplay`, `createFuzzyTraceSequence`, `FUZZY_SCHEMA_VERSION`, `FUZZY_LIMITS`, `FUZZY_PROVENANCE_TYPES`, `FUZZY_REPLAY_CAVEAT_TR` | `src/reasoning/fuzzy/*` | Deneysel (Alan-Sınırlı) | Bulanık üyelik dereceleri klasik doğruluk veya olasılık değildir; `illustrative_example` / `hypothetical_model` onaylı inanç sayılmaz. |
| `analyzeArgumentation`, `ARGUMENTATION_SCHEMA_VERSION` | `src/argumentation/index.js` | Deneysel (Alan-Sınırlı) | Argüman bileşenleri, Toulmin ve Dung grounded semantics; örtük öncüller `unconfirmed_assumption_candidate` kalır. |
| `selectSocraticStrategy`, `createDialogueStrategyState`, `verifyStrategyTraceReplay`, `createStrategyTraceSequence`, `STRATEGY_SCHEMA_VERSION`, `STRATEGY_POLICY_VERSION` | `src/strategy/*` | Deneysel (Alan-Sınırlı) | Deterministik soru aday seçimi; kullanıcı sonlandırma özerkliğine uyar. |

## 5. Oturum Yaşam Döngüsü ve Onay Sınırı

SADE kesin olarak dört aşamalı akışı zorunlu kılar:

1. **Draft Generation (`buildPropositionDraft` / `buildClaimDrafts`):** Doğal dil metninden aday önerme taslağı üretilir. Bu aşama kesin çıkarıma katılmaz.
2. **Validation (`validateDraft` / `validateAndGroundSemanticOutput`):** Atıf, niceleyici, olumsuzlama kapsamı ve alıntı dayanağı denetlenir.
3. **Explicit Acceptance (`session.accept(draft, source, origin)`):** Yalnızca açıkça kabul edilen önermeler `user_confirmed` olarak oturuma girer. Reddedilen yorumlar `session.reject()` ile izole edilir.
4. **Formal Inference (`session.reason()` / `runReasoningRouter`):** Yalnızca onaylı önermeler ve doğrulanmış AST'ler biçimsel çıkarıma katılır.

## 6. Proof Trace, Fuzzy Trace ve Deterministik Kimlik Kapsamı

- **Proof Trace (`prf_*`):** Her `runReasoningRouter()` çağrısı kendi yerel `createProofSequence()` örneğini oluşturur ve 5 mantık alt modülüne (`propositional`, `quantifier`, `predicate`, `deontic`, `defeasible`) geçirir. Aynı hesaplama içinde tüm `proofId` değerleri benzersizdir; başka oturumların hesaplamaları bu sayacı etkilemez.
- **Fuzzy Trace (`ft_*`):** Her `runFuzzyRouterAdapter()` / `runFuzzyInference()` çağrısı kendi yerel `createFuzzyTraceSequence()` örneğini kullanır; `traceSequence` nesnesi asla `replaySnapshot` içine yazılmaz.
- **Strategy Trace (`st_*`):** Her `createSession()` örneği kendi oturum-kapsamlı `strategyTraceSequence` sayacını taşır. `verifyStrategyTraceReplay()` çalışırken ayrı bir yerel sayaç kullanır; diğer oturumların sonraki `traceId` değerini değiştirmez.
- **Kapsam Notu:** `prf_1`, `ft_1`, `st_1` kimlikleri hesaplama/oturum yerelinde deterministiktir; küresel benzersizlik gereken dış servisler kendi oturum kimliğiyle birleştirmelidir (`${sessionId}:${proofId}`).

## 7. Snapshot / Restore ve Hata Sözleşmeleri

- `session.snapshot()` saf JSON ve `structuredClone` ile serileştirilebilir düz nesne döner (fonksiyon veya closure içermez).
- `session.restore(snapshot)` önermeleri, kullanıcı ilişkilerini, reddedilen taslakları, bulanık çalışma alanını ve strateji durumunu eşdeğer biçimde geri yükler.
- Geçersiz AST, 24 önerme sınırı aşımı veya bulunamayan revizyon ID'si açık `Error` fırlatır; `acceptMany()` hata durumunda otomatik rollback uygular.
- Kurcalanmış proof, fuzzy veya strategy trace'leri `verify*Replay()` tarafından `verified: false` olarak fail-closed reddedilir.

## 8. Bilinen Sınırlamalar ve Dürüstlük Uyarıları

- **Replay doğrulaması ≠ bağımsız matematiksel/ampirik doğruluk kanıtı:** Aynı deterministik motorla iz yeniden oynatımı bütünlük, revizyon uyumu ve kurcalama koruması sağlar; dış dünyadaki felsefi veya olgusal doğruluğu tek başına kanıtlamaz.
- **Doğal dil yorumu kesin değildir:** `buildPropositionDraft()` muhafazakâr bir Türkçe aday ayrıştırıcıdır; karmaşık, belirsiz, niceleyicili veya üçüncü şahsa atfedilen ifadeleri `unformalized` bırakır ve kullanıcı onayı olmadan kesinleştirmez.
- **Sürümleme:** `0.1.0-rc.1` ön-sürüm aşamasındadır; Kararlı (Stable) olarak işaretlenen export'lar geriye dönük uyumluluk hedefiyle korunur, Deneysel (Experimental) alanlar minor sürümlerde genişletilebilir.
