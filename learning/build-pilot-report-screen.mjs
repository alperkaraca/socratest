import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export async function buildPilotReportScreen() {
  const template = await readFile(new URL("pilot-report-screen.html", import.meta.url), "utf8");
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
    entryPoints: [fileURLToPath(new URL("pilot-report-screen.js", import.meta.url))],
    bundle: true,
    platform: "browser",
    format: "iife",
    write: false
  });
  return template.replace("<!-- PILOT_SCREEN_SCRIPT -->",
    () => `<script>${outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}</script>`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const filename = process.argv[2] ?? "SocraTest-Pilot-Raporlari.html";
  await writeFile(filename, await buildPilotReportScreen(), "utf8");
  console.log(filename);
}
