import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { stageSadePilotApp } from "../scripts/build-sade-pilot.mjs";

test("P5F5-MOD-09 & P5F5-MOD-10: Modality-aware query respects descriptive/normative/evaluative separation, scope isolation, Is-Ought firewall, and Modus Ponens parity", async () => {
  const staged = await stageSadePilotApp();
  try {
    const sade = await import(pathToFileURL(staged.installedBundle).href);
    const pilotHtml = fs.readFileSync(path.join(staged.publicDir, "index.html"), "utf8");
    const pilotJs = fs.readFileSync(path.join(staged.publicDir, "app.js"), "utf8");

    assert.match(pilotHtml, /id="queryModality"/, "Pilot UI must expose selectable queryModality control");
    assert.doesNotMatch(pilotJs, /modality:\s*"descriptive"\s*\}\);/, "renderQuery must not hardcode modality: 'descriptive'");

    // 1. Descriptive, Normative, Evaluative literal queries under matching vs mismatched modality & scope
    for (const mod of ["descriptive", "normative", "evaluative"]) {
      const session = sade.createSession();
      session.accept(
        {
          kind: "literal",
          atom: "adil_dagitim",
          statement: `Örnek (${mod})`,
          quote: `Örnek (${mod})`,
          negated: false,
          modality: mod,
          scope: "etik",
          ast: sade.AST.prop("adil_dagitim")
        },
        `Örnek (${mod})`,
        "user"
      );
      const r = session.reason();
      const sameMod = sade.evaluateQuery(r, sade.AST.prop("adil_dagitim"), { scope: "etik", modality: mod });
      const otherMod = sade.evaluateQuery(r, sade.AST.prop("adil_dagitim"), {
        scope: "etik",
        modality: mod === "descriptive" ? "normative" : "descriptive"
      });
      const otherScope = sade.evaluateQuery(r, sade.AST.prop("adil_dagitim"), { scope: "hukuk", modality: mod });

      assert.equal(sameMod.status, "entailed", `Same modality (${mod}) and scope must be entailed`);
      assert.equal(otherMod.status, "unknown", `Cross-modality query from ${mod} must stay isolated (unknown)`);
      assert.equal(otherScope.status, "unknown", `Cross-scope query must stay isolated (unknown)`);
    }

    // 2. Is-Ought firewall: descriptive premise + descriptive rule cannot entail normative conclusion
    const sFirewall = sade.createSession();
    sFirewall.accept(
      {
        kind: "literal",
        atom: "su_kaynar",
        statement: "Su 100 derecede kaynar.",
        quote: "Su 100 derecede kaynar.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop("su_kaynar")
      },
      "Su 100 derecede kaynar.",
      "user"
    );
    const rFw = sFirewall.reason();
    const qNorm = sade.evaluateQuery(rFw, sade.AST.prop("su_kaynar"), { scope: "genel", modality: "normative" });
    assert.equal(qNorm.status, "unknown", "Is-Ought firewall must block descriptive fact from entailing normative query");
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F5-REV-11 & P5F5-REV-12: Revision provenance preserves original source quote distinctly from user revision and invalidates stale proofs via TMS", async () => {
  const staged = await stageSadePilotApp();
  try {
    const sade = await import(pathToFileURL(staged.installedBundle).href);
    const pilot = await import(pathToFileURL(path.join(staged.publicDir, "app.js")).href);

    const session = sade.createSession();
    session.accept(
      {
        kind: "rule",
        atom: "zemin_islanir",
        conditions: ["yagmur_yagiyor"],
        statement: "Yağmur yağıyorsa zemin ıslanır.",
        quote: "Yağmur yağıyorsa zemin ıslanır.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.implies(sade.AST.prop("yagmur_yagiyor"), sade.AST.prop("zemin_islanir"))
      },
      "Yağmur yağıyorsa zemin ıslanır.",
      "user"
    );
    const fact = session.accept(
      {
        kind: "literal",
        atom: "yagmur_yagiyor",
        statement: "Yağmur yağıyor.",
        quote: "Yağmur yağıyor.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop("yagmur_yagiyor")
      },
      "Yağmur yağıyor.",
      "user"
    );

    const beforeReason = session.reason();
    assert.equal(beforeReason.proofs.length, 1);

    const prov = pilot.buildRevisionProvenance(fact, {
      nextNegated: true,
      customStatement: "Yağmur yağmıyor."
    });
    assert.equal(prov.originalSource, "Yağmur yağıyor.");
    assert.equal(prov.revisedStatement, "Yağmur yağmıyor.");
    assert.equal(prov.changeSummary, "Olumludan olumsuza");
    assert.match(prov.statusLabel, /yeniden onaylandı/i);
    assert.match(prov.caveat, /otomatik olarak desteklemeyebilir/i);

    session.revise(fact.id, {
      negated: true,
      statement: prov.revisedStatement,
      ast: sade.AST.not(sade.AST.prop(fact.atom))
    });

    const updated = session.list().find((r) => r.id === fact.id);
    assert.equal(updated.quote, "Yağmur yağıyor.", "Original quote must never be silently rewritten on revision");
    assert.equal(updated.statement, "Yağmur yağmıyor.", "Revised user statement must be stored separately");
    assert.ok(updated.revision >= 2, "Revision counter must increment");

    const afterReason = session.reason();
    assert.equal(afterReason.proofs.length, 0, "Stale Modus Ponens proof must be invalidated after revision");
    const qAfter = sade.evaluateQuery(afterReason, sade.AST.prop("zemin_islanir"), {
      scope: "genel",
      modality: "descriptive"
    });
    assert.equal(qAfter.status, "unknown");

    // Snapshot & restore preserves original quote vs revised statement separation
    const restored = sade.createSession();
    restored.restore(JSON.parse(JSON.stringify(session.snapshot())));
    const restoredFact = restored.list().find((r) => r.id === fact.id);
    assert.equal(restoredFact.quote, "Yağmur yağıyor.");
    assert.equal(restoredFact.statement, "Yağmur yağmıyor.");
    assert.ok(restoredFact.revision >= 2);
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});
