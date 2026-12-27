# SADE Licensing, Ownership & Attribution Decision Gate (Phase 5F)

**Project:** SocraTest / SADE  
**Creator & Lead Developer:** Alper Karaca ([https://github.com/alperkaraca](https://github.com/alperkaraca))  
**Repository:** [https://github.com/alperkaraca/socratest](https://github.com/alperkaraca/socratest)  
**License File Status:** `NO LICENSE FILE IN REPOSITORY ROOT` (verified during Phase 5F audit; intentionally NOT created automatically)  
**Private Transfer Status:** `PRIVATE_TRANSFER_APPROVED` (SC-R0.1)
**Public or Commercial Licensing Status:** `OWNER DECISION PENDING`

## SC-R0.1 private transfer decision

Proje sahibi, gelecekteki `alperkaraca/sadecore` deposu için **private** görünürlüğü ve kapalı geliştirme modelini onayladı. Kaynak ve doğrulanmış paketler sahibi tarafından yetkilendirilen SADE projeleri arasında dahili olarak kullanılabilir. Kamuya açık dağıtım, npm yayını ve ticari lisanslama kapalıdır.

Aktarımda kaynak depo ve tam commit SHA’sı, dosya yolları ve köken kayıtları, Alper Karaca geliştirici atıfları ile geçerli tüm üçüncü taraf lisans/bildirimleri korunur. Kaynak paket grafiğinde üçüncü taraf runtime modülü görülmedi. Git geçmişi ve mevcut atıflar, tüm kod parçalarının hak sahipliğini ve olası üçüncü taraf kökenini bağımsız olarak doğrulamaya yeterli kanıt sağlamıyor. Doğrulanamayan hak ve köken iddiaları açık kalır.

Bu karar kapsamında bir açık kaynak lisansı seçilmedi veya hukuki lisans metni oluşturulmadı. Dış dağıtım, yeniden lisanslama ya da hukuki metin gereksinimi doğarsa proje sahibi ayrı karar verir. Sahip tarafından verilen özel aktarım izni SC-R0.1 karar kaydıdır.

---

## 1. Current Intellectual Property & Dependency Audit

1. **Repository License State:** No `LICENSE` or `LICENSE.md` file exists at the root of `alperkaraca/socratest`. The source and SDK metadata attribute the project to Alper Karaca.
2. **Zero Bundled Third-Party Code in SADE SDK:**
   - `dist/index.js` (`459,105 bytes`, 57 internal ESM source modules under `src/`) contains **zero third-party npm runtime dependencies** (`dependencies: {}`).
   - The RC.1 module graph showed no bundled third-party libraries. Build tools are tracked separately with their applicable notices.
3. **Permanent Attribution & Non-Intrusive Policy:**
   - Author metadata (`Alper Karaca`, `https://github.com/alperkaraca`, `https://github.com/alperkaraca/socratest`) is preserved in `package.json`, `README.md`, documentation, and the pilot footer (`Powered by SADE · Developed by Alper Karaca`).
   - Importing `@sade-local-rc/core` produces **zero console/stdout output** and **zero telemetry**.

---

## 2. License Option Comparison Matrix

| License Option | Commercial Use by Others | Patent Grant | Derivative Works / Copyleft | Typical Fit for SADE | Key Trade-off |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **MIT** | Allowed (with copyright notice) | No explicit patent clause | Permissive (closed-source forks allowed) | Maximum developer adoption, simple academic & startup use | Lowest friction, but competitors can embed SADE in proprietary products without contributing back |
| **Apache-2.0** | Allowed (with notice & NOTICE file) | **Explicit patent grant** & retaliation clause | Permissive (must state changes) | Enterprise-friendly open-source SDKs & institutional adoption | Stronger patent & attribution protection than MIT; still allows proprietary closed forks |
| **MPL-2.0** | Allowed | **Explicit patent grant** | **Weak file-level copyleft** (modifications to SADE files must be shared; larger apps can stay proprietary) | Open-core reasoning engine where engine improvements return to upstream while apps remain flexible | Strong balance between adoption and protecting core engine improvements |
| **Commercial / Proprietary** | Only under paid agreement | Per contract | Closed / restricted | B2B licensing, edtech/enterprise OEM deals | Protects exclusivity, but drastically reduces organic developer adoption and community testing |
| **Dual-Licensing (e.g., AGPL-3.0 / MPL-2.0 + Commercial)** | Free under copyleft terms; paid for closed commercial use | Depends on copyleft base | Strong copyleft for free tier; commercial exception available | Monetizing enterprise/SaaS integration while keeping academic & open-source use free | Requires contributor license agreement (CLA) discipline and legal review of commercial terms |

---

## 3. Mandatory Gates Before Any Public Release

No public npm publish, public GitHub Release, or external open-source distribution may occur until **Alper Karaca** explicitly completes:

1. Selects a license option above (or custom legal terms) and commits `LICENSE` to the repository root.
2. Updates `scripts/build-sade-sdk.mjs` so the packed SDK `package.json` `license` field matches the committed `LICENSE` file and includes `LICENSE` inside the tarball.
3. Approves the public package name/scope and distribution model in `docs/sade-distribution-strategy.md`.

**Public Release Gate Verdict:** `OWNER DECISION PENDING`


---

## 4. Flexible Developer Attribution Policy (Phase 5F.5.9)

- **Official SocraTest / SADE Pilot:** Retains the non-intrusive footer `Powered by SADE · Developed by Alper Karaca` alongside `package.json`, `README.md`, and source header attribution (`Alper Karaca`, `https://github.com/alperkaraca`).
- **Third-Party Applications:** External developers integrating SADE are **encouraged** to credit `Alper Karaca` / `SADE`, but displaying a visible UI footer is **NOT** imposed as a mandatory license condition or forced advertisement.
- **Hard Prohibitions:** Zero `npm install` banners, zero console output on SDK import, zero telemetry, and zero promotional text inside `proof`, `snapshot`, or `trace` outputs.
- **License File Gate:** Still `OWNER DECISION PENDING` — no `LICENSE` file is created automatically in Phase 5F.5.
