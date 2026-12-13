# SADE İddia Atölyesi (SADE Argument Workbench)

**Bağımsız Pilot Ürün — Phase 5F**  
**Proje ve Geliştirici:** SocraTest / SADE — **Alper Karaca** (https://github.com/alperkaraca)  
**Kaynak Depo:** https://github.com/alperkaraca/socratest

## Nedir?

**SADE İddia Atölyesi**, SocraTest web arayüzünden tamamen bağımsız çalışan, kurulu `@sade-local-rc/core` SDK paketini kullanan yerel bir biçimsel muhakeme ve kanıt inceleme atölyesidir.

- **Sıfır kaynak depo bağımlılığı:** Çalışma anında `../src/sade/index.js` dosyasına erişmez; yalnızca `npm install --offline` ile kurulan `@sade-local-rc/core` paketinden (`import map` üzerinden) yüklenir.
- **Sıfır telemetri / sıfır bulut:** Harici API, Gemini çağrısı, CDN, analitik veya bulut kaydı yoktur; yalnızca `127.0.0.1` üzerinde yerel çalışır.
- **Üç aşamalı açık onay:** `Taslak (Draft) → İnceleme (Review) → Açık Onay (Confirm)`. Onaylanmayan taslaklar asla biçimsel çıkarıma girmez.
- **Kanıt İnceleyici (Proof Inspector):** Öncülleri, çıkarım kuralını, Proof ID'yi ve canlı `verifyProofTrace()` sonucunu gösterir.
- **Revizyon, Geri Çekme ve Atomik Snapshot:** Önermeler değiştirilebilir veya kaldırılabilir; oturum JSON olarak dışa/içe aktarılabilir; bozuk snapshot mevcut oturumu korur (atomik rollback).

## Yerelde Çalıştırma

Depo kökünden:

```bash
node scripts/build-sade-pilot.mjs --serve
```

Komut, geçici bir dizinde SDK tarball'ını derler, ağsız kurar ve yalnızca `http://127.0.0.1:<port>/` adresinde çalışan yerel sunucuyu başlatır.

## Bilimsel Dürüstlük Notu

SADE İddia Atölyesi yalnızca seçtiğiniz onaylı öncüller ve mantık kuralları altında türetilen sonuçları ve kanıt izinin kurcalanmadığını doğrular; kullanıcı iddialarının dış dünyada ampirik veya felsefi olarak doğru olduğunu kanıtlamaz.
