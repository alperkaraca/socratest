# SADE SDK — Controlled Private Pilot Guide (Phase 5E)

**Proje ve Geliştirici:** SocraTest / SADE — **Alper Karaca** (https://github.com/alperkaraca)  
**Kaynak Depo:** https://github.com/alperkaraca/socratest  
**SADE Public API Sürümü:** `0.1.0-rc.1` (Ön-Sürüm — Kontrollü Özel Pilot Adayı; genel npm yayını yapılmamıştır)  
**Hedef Node.js Politikası:** Node.js **22 LTS**, **24 LTS** ve **26 Active LTS** (`>=22.0.0`)

## 1. Pilot Kapsamı ve Dürüstlük Beyanı

Bu belgedeki Pilot A–D senaryoları **otomatik ve sentetik (automated/synthetic) doğrulama pilotlarıdır**. Henüz harici insan geliştiricilerle canlı üretim pilotu yürütülmemiştir; bu nedenle genel npm yayını veya `1.0.0` kararlılık beyanı yapılmamaktadır.

| Pilot | Tüketici Profili | Doğrulama Kapsamı | Durum |
|---|---|---|---|
| **Pilot A** | Bağımsız Node.js ESM Tüketicisi (`@sade-local-rc/core` tarball) | `createSession`, `accept`, Modus Ponens (`entailed`), `verifyProofTrace`, JSON snapshot/restore, 0 sızıntı | **Automated PASS** |
| **Pilot B** | Strict TypeScript Tüketicisi (`tsc --strict --noEmit`) | 48/48 public export tip eşleşmesi, discriminated union AST, `unknown` restore girdisi, 7 `@ts-expect-error` negatif kontrolü + tarball `dist/index.d.ts` çözümlemesi | **Automated PASS** |
| **Pilot C** | Bağımsız Tarayıcı ESM (Gerçek Headless Chromium) | SocraTest UI ve `browser-engine.js` olmadan izole `dist/index.js` yüklemesi, 0 ağ isteği, 0 konsol/sayfa hatası | **Automated PASS** |
| **Pilot D** | Çoklu Oturumlu Servis (`examples/sade-multi-session-service.mjs`) | Kiracı izolasyonu (`tenant-alpha` / `tenant-beta`), kapsamlı kanıt kimliği (`${tenantId}:${proofId}`), JSON snapshot/restore, atomik rollback, temizlik | **Automated PASS** |

## 2. Kontrollü Özel Pilot Kurulum Akışı (Yerel Tarball)

1. İzole geçici dizinde SDK paketini derleyin (depo köküne `dist/` veya `.tgz` yazılmaz):
   ```bash
   node scripts/build-sade-sdk.mjs --out /tmp/sade-pilot-stage
   ```
2. Tarball oluşturun ve tüketici projesine kurun:
   ```bash
   npm pack --ignore-scripts /tmp/sade-pilot-stage/sade-package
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
