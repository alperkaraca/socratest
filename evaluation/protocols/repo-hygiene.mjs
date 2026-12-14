/**
 * SADE Repository Privacy Hygiene Audit (Phase 5G.1.5)
 *
 * `.gitignore` prevents accidental `git add`, but does NOT block `git add -f`.
 * This utility inspects Git-tracked files to detect any participant export files
 * that were force-added or accidentally committed to the repository.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..", "..");

const PARTICIPANT_EXPORT_PATTERNS = [
  /^evaluation\/participant-exports\//,
  /(^|\/)[^/]+\.participant-export\.json$/,
  /(^|\/)sade-research-bundle[^/]*\.json$/
];

export function findTrackedParticipantExports(trackedFiles) {
  if (!Array.isArray(trackedFiles)) {
    throw new TypeError("trackedFiles must be an array of repository-relative paths.");
  }
  const normalized = trackedFiles.map((f) => String(f).replace(/\\/g, "/"));
  return normalized.filter((filePath) =>
    PARTICIPANT_EXPORT_PATTERNS.some((pattern) => pattern.test(filePath))
  );
}

export function auditRepositoryParticipantExportHygiene(repoRoot = DEFAULT_ROOT) {
  const out = execFileSync("git", ["ls-files"], {
    cwd: repoRoot,
    encoding: "utf8"
  });
  const trackedFiles = out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const violations = findTrackedParticipantExports(trackedFiles);
  return {
    clean: violations.length === 0,
    trackedFileCount: trackedFiles.length,
    violations
  };
}
