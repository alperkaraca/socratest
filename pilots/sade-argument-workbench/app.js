/**
 * SADE İddia Atölyesi (SADE Argument Workbench) — Interactive Client
 *
 * Imports strictly from the installed `@sade-local-rc/core` package via the
 * browser import map. Zero SocraTest UI, zero Workers/D1, zero external calls.
 */

import {
  SADE_PUBLIC_API_VERSION,
  createSession,
  buildPropositionDraft,
  AST,
  formatAst,
  evaluateQuery,
  verifyProofTrace,
  explainProofTr
} from "@sade-local-rc/core";

const session = createSession();
let pendingDraft = null;
let lastQuery = null;
let strategyTurnCounter = 0;

// DOM refs
const el = (id) => document.getElementById(id);
const statusBanner = el("statusBanner");
const sdkVersionBadge = el("sdkVersionBadge");
const tabStructured = el("tabStructured");
const tabFreeText = el("tabFreeText");
const formStructured = el("formStructured");
const formFreeText = el("formFreeText");
const inputKind = el("inputKind");
const inputModality = el("inputModality");
const inputAtom = el("inputAtom");
const inputConsequent = el("inputConsequent");
const consequentField = el("consequentField");
const negatedField = el("negatedField");
const labelAtom = el("labelAtom");
const inputScope = el("inputScope");
const inputNegated = el("inputNegated");
const inputStatement = el("inputStatement");
const inputFreeText = el("inputFreeText");

const draftReviewCard = el("draftReviewCard");
const draftSummaryText = el("draftSummaryText");
const draftAstText = el("draftAstText");
const draftWarningText = el("draftWarningText");
const btnConfirmDraft = el("btnConfirmDraft");
const btnRejectDraft = el("btnRejectDraft");

const propositionsList = el("propositionsList");
const propCountBadge = el("propCountBadge");
const emptyPropsNote = el("emptyPropsNote");

const formQuery = el("formQuery");
const queryAtom = el("queryAtom");
const queryScope = el("queryScope");
const queryResultBox = el("queryResultBox");
const queryFormulaText = el("queryFormulaText");
const queryStatusBadge = el("queryStatusBadge");
const queryExplanationText = el("queryExplanationText");

const proofsList = el("proofsList");
const proofCountBadge = el("proofCountBadge");
const emptyProofsNote = el("emptyProofsNote");

const btnSuggestQuestion = el("btnSuggestQuestion");
const strategyResultBox = el("strategyResultBox");

const snapshotJsonArea = el("snapshotJsonArea");
const btnExportSnapshot = el("btnExportSnapshot");
const btnImportSnapshot = el("btnImportSnapshot");
const btnResetSession = el("btnResetSession");
const resetConfirmBar = el("resetConfirmBar");
const btnConfirmReset = el("btnConfirmReset");
const btnCancelReset = el("btnCancelReset");

sdkVersionBadge.textContent = `SDK v${SADE_PUBLIC_API_VERSION}`;

function setStatus(message, tone = "info") {
  statusBanner.textContent = message;
  statusBanner.classList.remove("is-error", "is-success");
  if (tone === "error") statusBanner.classList.add("is-error");
  if (tone === "success") statusBanner.classList.add("is-success");
}

function normalizeAtom(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_çğıöşü]/gi, "");
}

function switchMode(mode) {
  const isStructured = mode === "structured";
  tabStructured.setAttribute("aria-selected", String(isStructured));
  tabFreeText.setAttribute("aria-selected", String(!isStructured));
  formStructured.classList.toggle("hidden", !isStructured);
  formFreeText.classList.toggle("hidden", isStructured);
}

tabStructured.addEventListener("click", () => switchMode("structured"));
tabFreeText.addEventListener("click", () => switchMode("free"));

function syncKindFields() {
  const isRule = inputKind.value === "rule";
  consequentField.classList.toggle("hidden", !isRule);
  negatedField.classList.toggle("hidden", isRule);
  labelAtom.textContent = isRule
    ? "Öncül Atom P (örn. seffaflik)"
    : "Önerme Atomu (örn. seffaflik)";
}
inputKind.addEventListener("change", syncKindFields);
syncKindFields();

function renderDraftReview() {
  if (!pendingDraft) {
    draftReviewCard.classList.add("hidden");
    return;
  }
  draftReviewCard.classList.remove("hidden");
  draftSummaryText.textContent = `İfade: "${pendingDraft.draft.statement}" | Kip: ${pendingDraft.draft.modality} | Bağlam: ${pendingDraft.draft.scope} | Biçim: ${pendingDraft.draft.kind}`;
  draftAstText.textContent = pendingDraft.draft.ast
    ? `Biçimsel AST Adayı: ${formatAst(pendingDraft.draft.ast)}`
    : "Biçimsel AST: Yok (unformalized — kesin çıkarıma otomatik katılmaz)";
  draftWarningText.textContent =
    pendingDraft.draft.kind === "unformalized"
      ? "Uyarı: Bu ifade muhafazakâr sınır gereği unformalized olarak işaretlendi; onaylarsanız kayıt altına alınır ancak kesin mantıksal türetim üretmez."
      : "Bu taslak henüz onaylanmadı. 'Açıkça Onayla ve Oturuma Ekle' düğmesine basmadan çıkarıma girmez.";
}

formStructured.addEventListener("submit", (e) => {
  e.preventDefault();
  const kind = inputKind.value;
  const modality = inputModality.value;
  const scope = String(inputScope.value || "genel").trim() || "genel";
  const atomA = normalizeAtom(inputAtom.value);
  const atomB = normalizeAtom(inputConsequent.value);
  const negated = inputNegated.value === "true";
  const rawStatement = String(inputStatement.value || "").trim();

  if (!atomA) {
    setStatus("Lütfen geçerli bir önerme atomu girin.", "error");
    inputAtom.focus();
    return;
  }
  if (kind === "rule" && !atomB) {
    setStatus("Koşullu kural için sonuç atomu (Q) zorunludur.", "error");
    inputConsequent.focus();
    return;
  }

  const statement =
    rawStatement ||
    (kind === "rule"
      ? `${atomA} ise ${atomB}.`
      : negated
      ? `${atomA} değildir.`
      : `${atomA} vardır.`);

  const draft =
    kind === "rule"
      ? {
          kind: "rule",
          atom: atomB,
          conditions: [atomA],
          statement,
          quote: statement,
          negated: false,
          modality,
          scope,
          ast: AST.implies(AST.prop(atomA), AST.prop(atomB))
        }
      : {
          kind: "literal",
          atom: atomA,
          statement,
          quote: statement,
          negated,
          modality,
          scope,
          ast: negated ? AST.not(AST.prop(atomA)) : AST.prop(atomA)
        };

  pendingDraft = { draft, source: statement };
  renderDraftReview();
  setStatus("Taslak oluşturuldu. İnceleyip açıkça onaylayabilirsiniz.", "info");
});

formFreeText.addEventListener("submit", (e) => {
  e.preventDefault();
  const rawText = String(inputFreeText.value || "").trim();
  if (!rawText) {
    setStatus("Lütfen serbest metin alanına bir ifade yazın.", "error");
    inputFreeText.focus();
    return;
  }
  const candidate = buildPropositionDraft(rawText);
  // Ensure candidate never auto-confirms and stays unformalized when unsupported
  pendingDraft = { draft: candidate, source: rawText };
  renderDraftReview();
  setStatus(
    "Serbest metinden aday taslak çıkarıldı (henüz onaylanmadı). İnceleyip karar verin.",
    "info"
  );
});

btnConfirmDraft.addEventListener("click", () => {
  if (!pendingDraft) return;
  try {
    const accepted = session.accept(pendingDraft.draft, pendingDraft.source, "user");
    pendingDraft = null;
    renderDraftReview();
    inputStatement.value = "";
    inputFreeText.value = "";
    renderWorkspace();
    setStatus(`Önerme açık onayla oturuma eklendi (${accepted.id}).`, "success");
  } catch (err) {
    setStatus(`Önerme eklenemedi: ${err.message}`, "error");
  }
});

btnRejectDraft.addEventListener("click", () => {
  if (!pendingDraft) return;
  session.reject(pendingDraft.draft, "user_rejected");
  pendingDraft = null;
  renderDraftReview();
  renderWorkspace();
  setStatus("Taslak reddedildi; çıkarıma dahil edilmedi.", "info");
});

function renderPropositions() {
  const items = session.list();
  propCountBadge.textContent = `${items.length} önerme`;
  emptyPropsNote.classList.toggle("hidden", items.length > 0);
  propositionsList.replaceChildren();

  for (const rec of items) {
    const li = document.createElement("li");
    li.className = "item";
    li.dataset.propId = rec.id;

    const head = document.createElement("div");
    head.className = "item-head";

    const idBadge = document.createElement("span");
    idBadge.className = "code-pill";
    idBadge.textContent = `${rec.id} (rev ${rec.revision})`;

    const astBadge = document.createElement("span");
    astBadge.className = "code-pill";
    astBadge.textContent = rec.ast ? formatAst(rec.ast) : "unformalized";

    head.append(idBadge, astBadge);

    const stmt = document.createElement("div");
    stmt.textContent = rec.statement;

    const meta = document.createElement("div");
    meta.className = "draft-meta";
    meta.textContent = `Biçim: ${rec.kind} · Kip: ${rec.modality} · Bağlam: ${rec.scope}`;

    const actions = document.createElement("div");
    actions.className = "btn-row";

    if (rec.kind === "literal") {
      const btnFlip = document.createElement("button");
      btnFlip.type = "button";
      btnFlip.className = "btn btn-secondary btn-sm";
      btnFlip.dataset.action = "revise-flip";
      btnFlip.dataset.propId = rec.id;
      btnFlip.textContent = rec.negated ? "Olumluya Revize Et" : "Olumsuza Revize Et";
      btnFlip.addEventListener("click", () => {
        const nextNeg = !rec.negated;
        const nextStmt = nextNeg
          ? `${rec.statement} [revize: değil]`
          : rec.statement.replace(/\s*\[revize: değil\]$/, "");
        session.revise(rec.id, {
          negated: nextNeg,
          statement: nextStmt,
          ast: nextNeg ? AST.not(AST.prop(rec.atom)) : AST.prop(rec.atom)
        });
        renderWorkspace();
        setStatus(`${rec.id} revize edildi; kanıtlar yeniden hesaplandı.`, "success");
      });
      actions.append(btnFlip);
    }

    const btnRemove = document.createElement("button");
    btnRemove.type = "button";
    btnRemove.className = "btn btn-secondary btn-sm";
    btnRemove.dataset.action = "remove";
    btnRemove.dataset.propId = rec.id;
    btnRemove.textContent = "Kaldır";
    btnRemove.addEventListener("click", () => {
      session.remove(rec.id);
      renderWorkspace();
      setStatus(`${rec.id} oturumdan kaldırıldı; türetimler güncellendi.`, "info");
    });
    actions.append(btnRemove);

    li.append(head, stmt, meta, actions);
    propositionsList.append(li);
  }
}

function renderProofs(reasonRes) {
  const confirmed = session.list();
  const recordMap = new Map([
    ...confirmed.map((r) => [r.id, r]),
    ...reasonRes.derived.map((d) => [d.id, d])
  ]);

  proofsList.replaceChildren();
  const verifiedItems = [];

  for (const proof of reasonRes.proofs) {
    const conclusion = recordMap.get(proof.conclusionId);
    const replay = conclusion
      ? verifyProofTrace(proof, recordMap, conclusion.ast)
      : { verified: false, reason: "missing_conclusion" };

    verifiedItems.push({ proof, conclusion, replay });
    const li = document.createElement("li");
    li.className = "item";
    li.dataset.proofId = proof.proofId;

    const head = document.createElement("div");
    head.className = "item-head";

    const idSpan = document.createElement("span");
    idSpan.className = "code-pill";
    idSpan.textContent = `${proof.proofId} · ${proof.rule}`;

    const verBadge = document.createElement("span");
    verBadge.className = replay.verified ? "badge badge-ok" : "badge badge-err";
    verBadge.textContent = replay.verified ? "Replay: Doğrulandı" : "Replay: Doğrulanamadı";

    head.append(idSpan, verBadge);

    const conclDiv = document.createElement("div");
    conclDiv.textContent = `Türetilen Sonuç: ${conclusion ? formatAst(conclusion.ast) : proof.conclusionId}`;

    const premIds = Array.isArray(proof.premiseIds)
      ? proof.premiseIds
      : Array.isArray(proof.premises)
      ? proof.premises
      : [];
    const premDiv = document.createElement("div");
    premDiv.className = "draft-meta";
    premDiv.textContent = `Öncüller: ${premIds.join(", ") || "—"} | Açıklama: ${explainProofTr(proof)}`;

    const provDiv = document.createElement("div");
    provDiv.className = "draft-meta";
    provDiv.textContent = replay.verified
      ? "Bu sonuç, seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir."
      : "Uyarı: Kanıt yeniden oynatımı doğrulanamadığı için bu sonuç doğrulanmış kabul edilmez.";

    li.append(head, conclDiv, premDiv, provDiv);
    proofsList.append(li);
  }

  proofCountBadge.textContent = `${verifiedItems.length} kanıt`;
  emptyProofsNote.classList.toggle("hidden", verifiedItems.length > 0);
}

const STATUS_META = {
  entailed: {
    label: "entailed (Türetildi)",
    cls: "badge-ok",
    text: "Bu sonuç, seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir."
  },
  contradicted: {
    label: "contradicted (Çelişiyor)",
    cls: "badge-err",
    text: "Onaylı öncülleriniz bu ifadenin değiliyle sonuçlanmaktadır."
  },
  both: {
    label: "both (Çelişik Öncül Gerilimi)",
    cls: "badge-both",
    text: "Onaylı öncülleriniz hem ifadeyi hem değilini destekliyor. SADE paraconsistent koruma ile ilgisiz önermelere patlamayı engeller."
  },
  unknown: {
    label: "unknown (Belirsiz / Türetilemiyor)",
    cls: "badge-warn",
    text: "Mevcut onaylı öncüller bu ifadeyi ne türetiyor ne de çürütüyor; bu durum ifadenin yanlış olduğu anlamına gelmez."
  }
};

function renderQuery(reasonRes) {
  if (!lastQuery) {
    queryResultBox.classList.add("hidden");
    return;
  }
  const qRes = evaluateQuery(reasonRes, AST.prop(lastQuery.atom), {
    scope: lastQuery.scope,
    modality: "descriptive"
  });
  const meta = STATUS_META[qRes.status] || STATUS_META.unknown;
  queryResultBox.classList.remove("hidden");
  queryFormulaText.textContent = `Sorgu: ${lastQuery.atom} (bağlam: ${lastQuery.scope})`;
  queryStatusBadge.className = `badge ${meta.cls}`;
  queryStatusBadge.textContent = meta.label;
  queryStatusBadge.dataset.status = qRes.status;
  queryExplanationText.textContent = meta.text;
}

formQuery.addEventListener("submit", (e) => {
  e.preventDefault();
  const atom = normalizeAtom(queryAtom.value);
  const scope = String(queryScope.value || "genel").trim() || "genel";
  if (!atom) {
    setStatus("Sorgulamak için geçerli bir atom adı girin.", "error");
    queryAtom.focus();
    return;
  }
  lastQuery = { atom, scope };
  renderWorkspace();
  setStatus(`Sorgu tamamlandı: ${atom}`, "info");
});

btnSuggestQuestion.addEventListener("click", () => {
  strategyTurnCounter += 1;
  const strat = session.selectStrategy({
    activeTopic: "İddia Atölyesi",
    dialogueTurnId: `wb_${strategyTurnCounter}`
  });
  strategyResultBox.classList.remove("hidden");
  const question = strat?.selected?.question || strat?.question || "Onaylı öncüllerinizi inceleyerek yeni bir koşul ekleyebilirsiniz.";
  const stratName = strat?.selected?.strategy || strat?.trace?.selectedStrategy || "belirlenmedi";
  strategyResultBox.textContent = `[Experimental · ${stratName}] ${question}`;
});

btnExportSnapshot.addEventListener("click", () => {
  const snap = session.snapshot();
  snapshotJsonArea.value = JSON.stringify(snap, null, 2);
  setStatus("Oturum snapshot JSON olarak dışa aktarıldı.", "success");
});

btnImportSnapshot.addEventListener("click", () => {
  const raw = String(snapshotJsonArea.value || "").trim();
  if (!raw) {
    setStatus("İçe aktarmak için önce geçerli bir snapshot JSON yapıştırın.", "error");
    return;
  }
  try {
    const parsed = JSON.parse(raw);
    session.restore(parsed);
    pendingDraft = null;
    renderDraftReview();
    renderWorkspace();
    setStatus("Snapshot başarıyla geri yüklendi.", "success");
  } catch (err) {
    renderWorkspace();
    setStatus(
      `Geçersiz snapshot reddedildi (atomik rollback: önceki oturum korundu) — ${err.message}`,
      "error"
    );
  }
});

btnResetSession.addEventListener("click", () => {
  resetConfirmBar.classList.remove("hidden");
  btnConfirmReset.focus();
});

btnCancelReset.addEventListener("click", () => {
  resetConfirmBar.classList.add("hidden");
  btnResetSession.focus();
});

btnConfirmReset.addEventListener("click", () => {
  session.clear();
  pendingDraft = null;
  lastQuery = null;
  snapshotJsonArea.value = "";
  strategyResultBox.classList.add("hidden");
  resetConfirmBar.classList.add("hidden");
  renderDraftReview();
  renderWorkspace();
  setStatus("Oturum temizlendi; önerme, kanıt, fuzzy ve strateji durumları sıfırlandı.", "success");
});

function renderWorkspace() {
  const reasonRes = session.reason();
  renderPropositions();
  renderProofs(reasonRes);
  renderQuery(reasonRes);
}

renderWorkspace();
