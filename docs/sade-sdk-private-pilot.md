# SADE SDK — Controlled Private Pilot Guide (Phase 5E.5)

**Proje ve Geliştirici:** SocraTest / SADE — **Alper Karaca** (https://github.com/alperkaraca)  
**Kaynak Depo:** https://github.com/alperkaraca/socratest  
**SADE Public API Sürümü:** `0.1.0-rc.2` (Sahibin yetkilendirdiği SADE projelerinde dahili kullanım için özel aday).
**Hedef Node.js Politikası:** Node.js **22 LTS**, **24 LTS** ve **26 Active LTS** (`>=22.0.0`)  
**Son Doğrulanmış GitHub Actions Koşusu:** Commit `9446ded` — [Run `49054414305`](https://github.com/alperkaraca/socratest/actions/runs/49054414305) (`SUCCESS`, Node 22/24/26) | **Phase 5E.5 Adayı:** `PENDING NEW CI VERIFICATION`

## 1. Pilot Kapsamı ve Dürüstlük Beyanı

Bu belgedeki Pilot A–D senaryoları **otomatik ve sentetik (automated/synthetic) doğrulama pilotlarıdır**. Henüz harici insan geliştiricilerle canlı üretim pilotu yürütülmemiştir; bu nedenle genel npm yayını veya `1.0.0` kararlılık beyanı yapılmamaktadır.

| Pilot | Tüketici Profili | Doğrulama Kapsamı | Durum |
|---|---|---|---|
| **Pilot A** | Bağımsız Node.js ESM Tüketicisi (`@sade-local-rc/core` tarball) | `createSession`, `accept`, Modus Ponens (`entailed`), `verifyProofTrace`, JSON snapshot/restore, 0 sızıntı | **Automated PASS** |
| **Pilot B** | Strict TypeScript Tüketicisi (`tsc --strict --noEmit`) | 48/48 public export tip eşleşmesi, discriminated union AST, `unknown` restore girdisi, 7 `@ts-expect-error` negatif kontrolü + tarball `dist/index.d.ts` çözümlemesi | **Automated PASS** |
| **Pilot C** | Bağımsız Tarayıcı ESM (Gerçek Headless Chromium) | SocraTest UI ve `browser-engine.js` olmadan izole `dist/index.js` yüklemesi, 0 ağ isteği, 0 konsol/sayfa hatası | **Automated PASS** |
| **Pilot D** | Çoklu Oturumlu Servis (Repo içi `examples/sade-multi-session-service.mjs` + Depo dışı gerçek `npm install --offline` tarball tüketicisi) | Kiracı izolasyonu (`tenant-alpha` / `tenant-beta`), kapsamlı kanıt kimliği (`${tenantId}:${proofId}`), JSON snapshot/restore, atomik rollback, kurcalanmış kanıt reddi, onaysız taslak ve fuzzy/crisp izolasyonu, temizlik | **Automated PASS** |

## 2. Kontrollü Özel Pilot Kurulum Akışı (Yerel Tarball)

1. İzole geçici dizinde SDK paketini derleyin (depo köküne `dist/` veya `.tgz` yazılmaz):
   ```bash
   node scripts/build-sade-sdk.mjs --out /tmp/sade-pilot-stage
   ```
2. Tarball oluşturun ve tüketici projesine ağsız kurun:
   ```bash
   npm pack --ignore-scripts /tmp/sade-pilot-stage/sade-package
   npm install --offline --ignore-scripts --no-audit --no-fund ./sade-local-rc-core-0.1.0-rc.2.tgz
   ```
3. Tüketici projesinde hem ESM hem TypeScript strict doğrulamasını çalıştırın:
   - `import { createSession, AST, evaluateQuery, verifyProofTrace } from "@sade-local-rc/core";`
   - `session.restore(JSON.parse(externalJson))` çağrılarında `try/catch` ile atomik rollback hatalarını yakalayın.

## 3. Pilot Kabul ve Geri Çekme (Rollback) Ölçütleri

- **Zorunlu Geçiş Kapıları:**
  - `src/sade/index.js` / `@sade-local-rc/core` import edildiğinde **0 konsol çıktısı**, **0 ağ isteği** ve **0 yan etki**.
  - Onaysız önerme taslağı (`buildPropositionDraft`) asla formal çıkarıma girmez.
  - Bulanık üyelik dereceleri (`fuzzy`) asla klasik kesin doğruluk (`crisp`) olarak terfi etmez.
  - Bozuk/desteklenmeyen snapshot `session.restore()` çağrısında mevcut oturum, fuzzy ve strategy durumunu korur (atomik rollback).
- **Durdurma / Geri Çekme Tetikleyicileri:**
  - Herhangi bir kanıt yeniden oynatım (`verifyProofTrace`) tutarsızlığı, oturumlar arası kimlik/durum sızıntısı veya `snapshot` veri kaybı tespit edilirse pilot derhâl durdurulur.

## 4. Bilimsel Dürüstlük Notu

Deterministik doğrulama (`verifyProofTrace`, `verifyFuzzyTraceReplay`, `verifyStrategyTraceReplay`), kullanıcı iddialarının dış dünyada doğru olduğunu kanıtlamaz; yalnızca aynı girdiler ve kurallar altında hesaplama izinin bütünlüğünü ve kurcalanmadığını doğrular.


## 5. Phase 5E.5 Doğrulanmış CI ve Phase 5F Gerçek Ürün Pilotu Köprüsü

- **Son Doğrulanmış GitHub Actions Koşusu:** Commit `af36281` — [Run 49056062262](https://github.com/alperkaraca/socratest/actions/runs/49056062262) (`Node 22/24/26`: **533/533 PASS**, `0 annotations`).
- **Bağımsız Ürün Pilotu (Phase 5F):** `pilots/sade-argument-workbench` ve `scripts/build-sade-pilot.mjs` ile gerçek son kullanıcı arayüzü doğrulanmıştır (`docs/sade-real-world-pilot-evaluation.md`). İnsan kullanıcı pilotu henüz yürütülmemiştir (`NOT_CONDUCTED — HUMAN PILOT PENDING`), genel dağıtım ve lisans kararı `OWNER DECISION PENDING` durumundadır.


## 6. Phase 5F Doğrulanmış CI & Phase 5F.5 Sertleştirme Durumu

- **Last Verified CI (Phase 5F):** Commit `4423626` — [Run 49119213786](https://github.com/alperkaraca/socratest/actions/runs/49119213786) (`Node 22/24/26`: **543/543 PASS**).
- **Current Phase 5F.5 Candidate:** `LOCAL GATES PASS — REMOTE CI PENDING`. Pilot arayüzünde snapshot import güvenlik kapısı, Türkçe Unicode semantik kimlik, kip seçilebilir sorgulama, revizyon kaynak ayrımı, sertleştirilmiş yerel HTTP sunucusu ve rehberli başlangıç eklendi.
