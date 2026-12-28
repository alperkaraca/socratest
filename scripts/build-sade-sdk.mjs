/**
 * SADE — Single-Source Typed SDK Builder (Phase 5E)
 *
 * Project: SocraTest / SADE
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 *
 * Builds an isolated, self-contained `@sade-local-rc/core` package inside a
 * temporary (or explicitly specified) staging directory. Never writes permanent
 * `dist/` or `*.tgz` artifacts to the repository root.
 *
 * Usage:
 *   node scripts/build-sade-sdk.mjs [--out /path/to/staging/dir] [--json]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import { SADE_PUBLIC_API_VERSION } from "../src/sade/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, "..");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function buildSdkReadme(version) {
  return `# @sade-local-rc/core

**SADE** (*Socratic Argumentation & Deductive Engine*) — Bağımsız Nöro-Sembolik Muhakeme Çekirdeği

- **Sürüm:** \`${version}\` (Özel geliştirme sürüm adayı)
- **Kullanım:** Yalnızca proje sahibinin yetkilendirdiği SADE projelerinde dahili kullanım.
- **Proje ve Geliştirici:** SocraTest / SADE — **Alper Karaca** (https://github.com/alperkaraca)
- **Kaynak Depo:** https://github.com/alperkaraca/socratest
- **Hedef Node.js Politikası:** Node.js 22 LTS, 24 LTS ve 26 Active LTS (\`>=22.0.0\`) — Node 18 ve 20 EOL'dir.
- **TypeScript Desteği:** \`dist/index.d.ts\` tüm public export'lar için strict tip sözleşmesi sunar.

## Temel Kullanım (ESM & TypeScript)

\`\`\`js
import { createSession, AST, evaluateQuery, verifyProofTrace } from "@sade-local-rc/core";

const session = createSession();
session.accept({
  kind: "literal",
  atom: "seffaflik",
  statement: "Şeffaflık vardır.",
  quote: "Şeffaflık vardır.",
  negated: false,
  modality: "descriptive",
  scope: "kamusal_etik",
  ast: AST.prop("seffaflik")
}, "Şeffaflık vardır.", "user");
\`\`\`

## Bilimsel Dürüstlük Notu

Deterministik proof, fuzzy ve strategy yeniden oynatım doğrulaması yalnızca aynı girdiler ve kurallar altında hesaplama bütünlüğünü ve kurcalama tespitini garanti eder; kullanıcı iddialarının dış dünyada ampirik veya felsefi olarak doğru olduğunu kanıtlamaz.
`;
}

/**
 * Builds the isolated `@sade-local-rc/core` SDK package into `outDir/sade-package`.
 * Throws if `outDir` resolves inside `REPO_ROOT` to preserve repository hygiene.
 */
export async function buildSadeSdkPackage(options = {}) {
  const createdTemp = !options.outDir;
  const baseDir = options.outDir
    ? path.resolve(options.outDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), "sade-sdk-stage-"));

  const relToRepo = path.relative(REPO_ROOT, baseDir);
  if (!relToRepo.startsWith("..") && !path.isAbsolute(relToRepo)) {
    throw new Error(
      `Refusing to write SDK build artifacts inside repository root: ${baseDir}`
    );
  }

  const packageDir = path.join(baseDir, "sade-package");
  const distDir = path.join(packageDir, "dist");
  fs.mkdirSync(distDir, { recursive: true });

  const entryPoint = path.join(REPO_ROOT, "src/sade/index.js");
  const typesSource = path.join(REPO_ROOT, "types/sade-public-api.d.ts");
  if (!fs.existsSync(typesSource)) {
    throw new Error(`Missing canonical type definitions: ${typesSource}`);
  }

  const bundleOut = path.join(distDir, "index.js");
  const typesOut = path.join(distDir, "index.d.ts");

  await esbuild({
    absWorkingDir: REPO_ROOT,
    entryPoints: [entryPoint],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: ["es2022"],
    outfile: bundleOut,
    sourcemap: false,
    legalComments: "inline",
    charset: "utf8",
    metafile: false
  });

  fs.copyFileSync(typesSource, typesOut);

  const pkgJson = {
    name: "@sade-local-rc/core",
    version: SADE_PUBLIC_API_VERSION,
    private: true,
    type: "module",
    description:
      "SADE — Independent Neuro-Symbolic Reasoning Engine Core (SocraTest / Alper Karaca)",
    author: {
      name: "Alper Karaca",
      url: "https://github.com/alperkaraca"
    },
    homepage: "https://github.com/alperkaraca/socratest",
    repository: {
      type: "git",
      url: "git+https://github.com/alperkaraca/socratest.git"
    },
    engines: {
      node: ">=22.0.0"
    },
    main: "./dist/index.js",
    types: "./dist/index.d.ts",
    exports: {
      ".": {
        types: "./dist/index.d.ts",
        import: "./dist/index.js"
      }
    },
    files: ["dist/index.js", "dist/index.d.ts", "README.md"],
    sideEffects: false
  };

  fs.writeFileSync(
    path.join(packageDir, "package.json"),
    JSON.stringify(pkgJson, null, 2) + "\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(packageDir, "README.md"),
    buildSdkReadme(SADE_PUBLIC_API_VERSION),
    "utf8"
  );

  const jsBuf = fs.readFileSync(bundleOut);
  const dtsBuf = fs.readFileSync(typesOut);
  const jsGzip = zlib.gzipSync(jsBuf, { level: 9 });

  return {
    baseDir,
    packageDir,
    createdTemp,
    version: SADE_PUBLIC_API_VERSION,
    files: {
      bundle: {
        path: bundleOut,
        bytes: jsBuf.length,
        gzipBytes: jsGzip.length,
        sha256: sha256(jsBuf)
      },
      types: {
        path: typesOut,
        bytes: dtsBuf.length,
        sha256: sha256(dtsBuf)
      }
    }
  };
}

// CLI execution
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  let outDir = null;
  let asJson = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--out" && args[i + 1]) {
      outDir = args[i + 1];
      i += 1;
    } else if (args[i] === "--json") {
      asJson = true;
    }
  }

  const result = await buildSadeSdkPackage({ outDir });
  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`SADE SDK Builder — SocraTest / SADE by Alper Karaca (https://github.com/alperkaraca)`);
    console.log(`Version: ${result.version}`);
    console.log(`Package Dir: ${result.packageDir}`);
    console.log(
      `dist/index.js: ${result.files.bundle.bytes} bytes (gzip ${result.files.bundle.gzipBytes} bytes) sha256=${result.files.bundle.sha256}`
    );
    console.log(
      `dist/index.d.ts: ${result.files.types.bytes} bytes sha256=${result.files.types.sha256}`
    );
  }
}
