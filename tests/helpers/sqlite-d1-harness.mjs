/**
 * Socratest Sprint 06 — Real SQLite 3 D1-Compatible Test Harness (§33)
 *
 * Executes actual SQLite queries and Cloudflare D1 SQL migrations against a real
 * temporary SQLite database file via Python 3's built-in `sqlite3` engine
 * (`PRAGMA foreign_keys = ON`, real transactions for `batch()`).
 *
 * This is NOT a mocked JavaScript array — every DDL statement, foreign key,
 * UNIQUE constraint, CHECK constraint, parameterized query, and rollback runs
 * inside real SQLite.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PY_BRIDGE = `
import sys, json, sqlite3

payload = json.loads(sys.stdin.readline())
db_path = payload["dbPath"]
mode = payload["mode"]

conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row
conn.execute("PRAGMA foreign_keys = ON;")

try:
    if mode == "exec_script":
        conn.executescript(payload["sql"])
        conn.commit()
        print(json.dumps({"ok": True}))
    elif mode == "single":
        cur = conn.execute(payload["sql"], payload.get("params", []))
        action = payload.get("action", "all")
        if action == "run":
            conn.commit()
            print(json.dumps({"ok": True, "meta": {"changes": cur.rowcount, "last_row_id": cur.lastrowid}}))
        elif action == "first":
            row = cur.fetchone()
            conn.commit()
            print(json.dumps({"ok": True, "row": dict(row) if row is not None else None}))
        else:
            rows = [dict(r) for r in cur.fetchall()]
            conn.commit()
            print(json.dumps({"ok": True, "results": rows}))
    elif mode == "batch":
        results = []
        conn.execute("BEGIN")
        for stmt in payload["statements"]:
            cur = conn.execute(stmt["sql"], stmt.get("params", []))
            rows = [dict(row) for row in cur.fetchall()] if cur.description else []
            results.append({"meta": {"changes": cur.rowcount}, "results": rows})
        conn.commit()
        print(json.dumps({"ok": True, "results": results}))
except Exception as e:
    conn.rollback()
    print(json.dumps({"ok": False, "error": str(e)}))
finally:
    conn.close()
`;

function invokeSqlite(payload) {
  const out = execFileSync("python3", ["-c", PY_BRIDGE], {
    input: JSON.stringify(payload) + "\n",
    encoding: "utf8",
    timeout: 30000,
    killSignal: "SIGKILL",
    maxBuffer: 16 * 1024 * 1024
  });
  const parsed = JSON.parse(out);
  if (!parsed.ok) {
    throw new Error(`SQLite error: ${parsed.error}`);
  }
  return parsed;
}

export function createLocalSqliteD1(dbName = "socratest-test") {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-d1-"));
  const dbPath = path.join(tmpDir, `${dbName}.sqlite`);

  const api = {
    dbPath,
    applyMigrationFile(sqlFilePath) {
      const sql = fs.readFileSync(sqlFilePath, "utf8");
      return invokeSqlite({ dbPath, mode: "exec_script", sql });
    },
    prepare(sql) {
      let boundParams = [];
      const stmt = {
        sql,
        get params() { return boundParams; },
        bind(...params) {
          boundParams = params.map(p => (p === undefined ? null : p));
          return stmt;
        },
        async run() {
          const res = invokeSqlite({ dbPath, mode: "single", action: "run", sql, params: boundParams });
          return { success: true, meta: res.meta };
        },
        async first() {
          const res = invokeSqlite({ dbPath, mode: "single", action: "first", sql, params: boundParams });
          return res.row;
        },
        async all() {
          const res = invokeSqlite({ dbPath, mode: "single", action: "all", sql, params: boundParams });
          return { success: true, results: res.results };
        }
      };
      return stmt;
    },
    async batch(statements = []) {
      const serialized = statements.map(s => ({ sql: s.sql, params: s.params || [] }));
      const res = invokeSqlite({ dbPath, mode: "batch", statements: serialized });
      return res.results;
    },
    cleanup() {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  };
  return api;
}
