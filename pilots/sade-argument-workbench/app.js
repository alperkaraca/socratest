/**
 * SADE İddia Atölyesi (SADE Argument Workbench) — Interactive Client
 *
 * Imports strictly from the installed `@sade-local-rc/core` package via the
 * browser import map. Zero SocraTest UI, zero Workers/D1, zero external calls.
 */

import {
  SADE_PUBLIC_API_VERSION,
  SCHEMA_VERSION,
  createSession,
  buildPropositionDraft,
  AST,
  formatAst,
  evaluateQuery,
  verifyProofTrace,
  explainProofTr
} from "@sade-local-rc/core";

const ALLOWED_SNAPSHOT_KEYS = new Set([
  "version",
  "schemaVersion",
  "sequence",
  "propositions",
  "relations",
  "rejected",
  "fuzzy",
  "fuzzyState",
  "strategy",
  "strategyState",
  "strategyTraceSequence",
  "exportedAt",
  "meta"
]);
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  if (Object.prototype.toString.call(v) !== "[object Object]") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === null || Object.getPrototypeOf(proto) === null;
}

/**
 * Turkish Unicode Semantic Identity normalizer (Phase 5F.5.2).
 * Applies NFC normalization and tr-TR case folding so ILIK/İLİK, SIK/SİK,
 * OLUMLU/ÖLÜMLÜ stay distinct while KİŞİ/kişi and NFC/NFD match canonically.
 * Rejects strings containing unsupported punctuation so distinct concepts never
 * silently collide into the same logical atom.
 */
export function normalizeAtom(raw) {
  if (typeof raw !== "string") return "";
  const nfc = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!nfc) return "";
  const folded = nfc.toLocaleLowerCase("tr-TR");
  if (/[^a-zçğıöşü0-9\s_-]/u.test(folded)) {
    return "";
  }
  return folded
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Pilot-boundary structural validation for imported snapshots (Phase 5F.5.1).
 * Protects live sessions from accidental clearing via `{}` / `null` / `[]` /
 * unrecognized objects while preserving SDK legacy restore compatibility.
 */
export function validateImportableSnapshot(raw, options = {}) {
  const expectedSchema = options.schemaVersion ?? SCHEMA_VERSION;
  const currentPropCount = Number(options.currentPropositionCount || 0);

  let parsed = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, code: "empty_input", error: "İçe aktarmak için önce geçerli bir snapshot JSON yapıştırın." };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      return { ok: false, code: "invalid_json", error: `Geçersiz JSON sözdizimi: ${err.message}` };
    }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, code: "invalid_type", error: "Snapshot geçerli bir JSON nesnesi olmalıdır (null, dizi veya ilkel değer kabul edilmez)." };
  }

  const keys = Object.keys(parsed);
  if (keys.length === 0) {
    return { ok: false, code: "empty_object", error: "Boş '{}' nesnesi geçerli bir SADE oturum snapshot'ı değildir; mevcut oturum korundu." };
  }

  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) {
      return { ok: false, code: "dangerous_key", error: `Güvenli olmayan anahtar reddedildi: ${key}` };
    }
    if (!ALLOWED_SNAPSHOT_KEYS.has(key)) {
      return { ok: false, code: "unrecognized_structure", error: `Tanınmayan snapshot alanı reddedildi: ${key}` };
    }
  }

  if (parsed.version !== undefined && parsed.version !== null) {
    const supported =
      parsed.version === expectedSchema ||
      parsed.version === String(expectedSchema) ||
      parsed.version === `sade-v${expectedSchema}`;
    if (!supported) {
      return { ok: false, code: "unsupported_version", error: `Desteklenmeyen snapshot sürümü: ${String(parsed.version)}` };
    }
  }

  if (!Array.isArray(parsed.propositions)) {
    return { ok: false, code: "missing_propositions", error: "Snapshot geçerli bir 'propositions' dizisi içermelidir." };
  }

  const seenIds = new Set();
  for (let i = 0; i < parsed.propositions.length; i += 1) {
    const item = parsed.propositions[i];
    if (!isPlainObject(item) || typeof item.id !== "string" || !item.id.trim() || DANGEROUS_KEYS.has(item.id)) {
      return { ok: false, code: "invalid_proposition", error: `Snapshot önerme[${i}] geçersiz kimlik veya nesne yapısına sahip.` };
    }
    if (seenIds.has(item.id)) {
      return { ok: false, code: "duplicate_id", error: `Yinelenen önerme kimliği tespit edildi: ${item.id}` };
    }
    seenIds.add(item.id);
    if (item.ast !== undefined && item.ast !== null) {
      if (!isPlainObject(item.ast) || typeof item.ast.type !== "string" || !item.ast.type.trim()) {
        return { ok: false, code: "invalid_ast", error: `Bozuk AST yapısı tespit edildi (${item.id}).` };
      }
    }
  }

  if (parsed.relations !== undefined && !Array.isArray(parsed.relations)) {
    return { ok: false, code: "invalid_relations", error: "Snapshot 'relations' alanı dizi olmalıdır." };
  }
  if (parsed.rejected !== undefined && !Array.isArray(parsed.rejected)) {
    return { ok: false, code: "invalid_rejected", error: "Snapshot 'rejected' alanı dizi olmalıdır." };
  }

  const isEmptySnapshot =
    parsed.propositions.length === 0 &&
    (!Array.isArray(parsed.relations) || parsed.relations.length === 0) &&
    (!Array.isArray(parsed.rejected) || parsed.rejected.length === 0);

  if (isEmptySnapshot && currentPropCount > 0) {
    return {
      ok: true,
      requiresEmptyConfirmation: true,
      snapshot: parsed,
      confirmationMessage:
        "Bu snapshot boş bir oturum içeriyor. Mevcut önermeleriniz ve kanıtlarınız temizlenecek. Devam etmek istiyor musunuz?"
    };
  }

  return { ok: true, requiresEmptyConfirmation: false, snapshot: parsed };
}

export const DEFAULT_QUERY_EXPLANATION =
  "Henüz bir sorgu yapılmadı. Sonuç açıklaması sorguya göre güncellenecek.";

export const SCIENTIFIC_NOTES = Object.freeze({
  entailed:
    "Bu sonuç, seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir (mantıksal olarak türetilmiştir); dış dünyadaki mutlak doğruluğu kanıtlamaz.",
  contradicted:
    "Onaylı öncülleriniz bu ifadenin değiliyle sonuçlanmaktadır; bu sonuç seçilen öncül kümesine bağlıdır ve dış dünyadaki mutlak yanlışlığı kanıtlamaz.",
  both:
    "Onaylı öncülleriniz ifadenin hem kendisini hem de olumsuzunu destekliyor. SADE paraconsistent koruma ile ilgisiz önermelere patlamayı engeller.",
  unknown:
    "Mevcut onaylı öncüller bu ifadeyi seçilen kip ve bağlamda ne türetiyor ne de çürütüyor; bu durum ifadenin yanlış olduğu anlamına gelmez.",
  incomplete:
    "Bu sorgu seçilen mantık katmanında tam olarak çözümlenemedi; sistem kesin gerçeklik iddiası üretmez.",
  unformalized:
    "Bu ifade muhafazakâr sınır gereği biçimsel mantığa dönüştürülmedi; kesin mantıksal türetim üretmez."
});

export const PROOF_RULE_LABELS_TR = Object.freeze({
  modus_ponens: "Modus Ponens (Koşuldan Sonuca)",
  modus_tollens: "Modus Tollens (Sonucun Olumsuzundan Öncüle)",
  hypothetical_syllogism: "Hipotetik Kıyas (Zincirleme Koşul)",
  conjunction_intro: "Tümel Birleştirme (∧ Girişi)",
  conjunction_elim: "Tümel Ayrıştırma (∧ Çıkışı)",
  disjunction_intro: "Tikel Ekleme (∨ Girişi)",
  disjunctive_syllogism: "Ayrık Kıyas (Disjunctive Syllogism)",
  double_negation: "Çift Olumsuzlama (¬¬P → P)",
  universal_instantiation: "Tümel Örnekleme (∀x → Birey)",
  existential_intro: "Tikel Giriş (Birey → ∃x)",
  universal_rule_composition: "Tümel Kural Bileşimi",
  predicate_horn_mp: "Yüklem Mantığı Kural Çıkarımı",
  defeasible_mp: "İstisnaya Açık (Defeasible) Çıkarım",
  conditional_obligation_mp: "Koşullu Yükümlülük Çıkarımı"
});

export function formatProofRuleLabel(proof) {
  const raw = typeof proof?.ruleName === "string" ? proof.ruleName.trim() : "";
  const lower = raw.toLowerCase();
  if (!raw || lower === "undefined" || lower === "null") {
    return "Kural bilgisi belirtilmedi";
  }
  const trLabel = PROOF_RULE_LABELS_TR[raw];
  return trLabel ? `${trLabel} (${raw})` : raw;
}

if (typeof window !== "undefined") {
  window.__SADE_WORKBENCH_HELPERS__ = Object.freeze({
    formatProofRuleLabel,
    PROOF_RULE_LABELS_TR
  });
}

export const MODALITY_LABELS = {
  descriptive: "Betimleyici (descriptive)",
  normative: "Normatif (normative)",
  evaluative: "Değerlendirici (evaluative)"
};

/**
 * Computes explicit provenance separation between original source text and a
 * user-authored revision (Phase 5F.5.4). Never rewrites original quote/sourceText.
 */
export function buildRevisionProvenance(rec, { nextNegated, customStatement } = {}) {
  const originalSource = rec.sourceText || rec.quote || rec.statement || "";
  const negatedTarget = nextNegated !== undefined ? Boolean(nextNegated) : Boolean(rec.negated);
  const polarityChanged = negatedTarget !== Boolean(rec.negated);
  const changeSummary = polarityChanged
    ? (negatedTarget ? "Olumludan olumsuza" : "Olumsuzdan olumluya")
    : "İfade güncellendi";
  const defaultRevised = negatedTarget
    ? `${originalSource} [kullanıcı revizyonu: değil]`
    : `${originalSource} [kullanıcı revizyonu: olumlu]`;
  const revisedStatement = String(customStatement || "").trim() || defaultRevised;
  return {
    originalSource,
    revisedStatement,
    changeSummary,
    statusLabel: "Kullanıcı tarafından yeniden onaylandı",
    caveat: "Özgün kaynak metin bu yeni ifadeyi otomatik olarak desteklemeyebilir."
  };
}

function initPilotApp() {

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
const queryModality = el("queryModality");
const revisionReviewCard = el("revisionReviewCard");
const revOriginalSourceText = el("revOriginalSourceText");
const revChangeSummaryText = el("revChangeSummaryText");
const revProposedStatement = el("revProposedStatement");
const btnConfirmRevision = el("btnConfirmRevision");
const btnCancelRevision = el("btnCancelRevision");
let pendingRevision = null;
const revisionMetaMap = new Map();
const queryResultBox = el("queryResultBox");
const queryFormulaText = el("queryFormulaText");
const queryStatusBadge = el("queryStatusBadge");
const queryExplanationText = el("queryExplanationText");
const scientificIntegrityText = el("scientificIntegrityText");
const scientificIntegrityContextLabel = el("scientificIntegrityContextLabel");
const removeConfirmBar = el("removeConfirmBar");
const removeConfirmText = el("removeConfirmText");
const btnConfirmRemove = el("btnConfirmRemove");
const btnCancelRemove = el("btnCancelRemove");
let pendingRemoval = null;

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
const snapshotEmptyConfirmBar = el("snapshotEmptyConfirmBar");
const snapshotEmptyConfirmText = el("snapshotEmptyConfirmText");
const btnConfirmEmptySnapshot = el("btnConfirmEmptySnapshot");
const btnCancelEmptySnapshot = el("btnCancelEmptySnapshot");
let pendingEmptySnapshot = null;

sdkVersionBadge.textContent = `SDK v${SADE_PUBLIC_API_VERSION}`;

function setStatus(message, tone = "info") {
  statusBanner.textContent = message;
  statusBanner.classList.remove("is-error", "is-success");
  if (tone === "error") statusBanner.classList.add("is-error");
  if (tone === "success") statusBanner.classList.add("is-success");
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

    const origSrc = rec.sourceText || rec.quote || "";
    const isRevised = rec.revision > 1 || (origSrc && rec.statement !== origSrc);
    let provBlock = null;
    if (isRevised) {
      const uiMeta = revisionMetaMap.get(rec.id);
      const changeLabel = uiMeta?.changeSummary || (rec.negated ? "Olumludan olumsuza" : "Olumsuzdan olumluya");
      provBlock = document.createElement("div");
      provBlock.className = "provenance-box";
      provBlock.dataset.provenance = "revised";
      const line1 = document.createElement("div");
      line1.textContent = `Orijinal kaynak: "${origSrc}"`;
      const line2 = document.createElement("div");
      line2.textContent = `Kullanıcı revizyonu: "${rec.statement}"`;
      const line3 = document.createElement("div");
      line3.textContent = `Revizyon: ${changeLabel} · Durum: Kullanıcı tarafından yeniden onaylandı`;
      const line4 = document.createElement("div");
      line4.className = "draft-meta";
      line4.textContent = "Özgün kaynak metin bu yeni ifadeyi otomatik olarak desteklemeyebilir.";
      provBlock.append(line1, line2, line3, line4);
    }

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
        const prov = buildRevisionProvenance(rec, { nextNegated: nextNeg });
        session.revise(rec.id, {
          negated: nextNeg,
          statement: prov.revisedStatement,
          ast: nextNeg ? AST.not(AST.prop(rec.atom)) : AST.prop(rec.atom)
        });
        revisionMetaMap.set(rec.id, prov);
        hideRemoveConfirm();
        renderWorkspace();
        setStatus(`${rec.id} revize edildi (orijinal kaynak korundu); kanıtlar yeniden hesaplandı.`, "success");
      });
      actions.append(btnFlip);

      const btnReviewRev = document.createElement("button");
      btnReviewRev.type = "button";
      btnReviewRev.className = "btn btn-secondary btn-sm";
      btnReviewRev.dataset.action = "revise-review";
      btnReviewRev.dataset.propId = rec.id;
      btnReviewRev.textContent = "Revizyonu İncele";
      btnReviewRev.addEventListener("click", () => {
        hideRemoveConfirm();
        const nextNeg = !rec.negated;
        const prov = buildRevisionProvenance(rec, { nextNegated: nextNeg });
        pendingRevision = { rec, nextNeg, prov };
        if (revisionReviewCard) {
          revOriginalSourceText.textContent = `Orijinal kaynak: "${prov.originalSource}"`;
          revChangeSummaryText.textContent = `Planlanan değişiklik: ${prov.changeSummary} (${rec.id})`;
          revProposedStatement.value = prov.revisedStatement;
          revisionReviewCard.classList.remove("hidden");
          revProposedStatement.focus();
        }
        setStatus("Revizyon taslağı açıldı. Onaylamadan oturum değişmez.", "info");
      });
      actions.append(btnReviewRev);
    }

    const btnRemove = document.createElement("button");
    btnRemove.type = "button";
    btnRemove.className = "btn btn-secondary btn-sm";
    btnRemove.dataset.action = "remove";
    btnRemove.dataset.propId = rec.id;
    btnRemove.textContent = "Kaldır";
    btnRemove.addEventListener("click", () => {
      pendingRemoval = {
        id: rec.id,
        statement: rec.statement,
        atom: rec.atom,
        negated: Boolean(rec.negated),
        revisedAt: revisionMetaMap.get(rec.id)?.revisedAt || null
      };
      if (removeConfirmBar && removeConfirmText) {
        removeConfirmText.textContent = `${rec.id} ("${rec.statement}") önermesini kaldırmak istiyor musunuz? Bu önermeye bağlı türetimler ve kanıtlar yeniden hesaplanır; bağımsız kanıtlar korunur.`;
        removeConfirmBar.classList.remove("hidden");
        btnCancelRemove?.focus();
      }
      setStatus(`${rec.id} kaldırma onayı bekleniyor. Onaylamadan oturum değişmez.`, "info");
    });
    actions.append(btnRemove);

    if (provBlock) li.append(head, stmt, provBlock, meta, actions);
    else li.append(head, stmt, meta, actions);
    propositionsList.append(li);
  }
}


if (btnConfirmRevision) {
  btnConfirmRevision.addEventListener("click", () => {
    if (!pendingRevision) return;
    const { rec, nextNeg } = pendingRevision;
    const prov = buildRevisionProvenance(rec, {
      nextNegated: nextNeg,
      customStatement: revProposedStatement?.value
    });
    session.revise(rec.id, {
      negated: nextNeg,
      statement: prov.revisedStatement,
      ast: nextNeg ? AST.not(AST.prop(rec.atom)) : AST.prop(rec.atom)
    });
    revisionMetaMap.set(rec.id, prov);
    pendingRevision = null;
    hideRemoveConfirm();
    revisionReviewCard?.classList.add("hidden");
    renderWorkspace();
    setStatus(`${rec.id} açık onayla revize edildi; orijinal kaynak korundu ve kanıtlar yeniden hesaplandı.`, "success");
  });
}

if (btnCancelRevision) {
  btnCancelRevision.addEventListener("click", () => {
    pendingRevision = null;
    revisionReviewCard?.classList.add("hidden");
    setStatus("Revizyon iptal edildi; mevcut önerme ve kanıtlar korundu.", "info");
  });
}

function hideRemoveConfirm() {
  pendingRemoval = null;
  removeConfirmBar?.classList.add("hidden");
}

if (btnConfirmRemove) {
  btnConfirmRemove.addEventListener("click", () => {
    if (!pendingRemoval) return;
    const target = pendingRemoval;
    const current = session.list().find((p) => p.id === target.id);
    const currentRevisedAt = revisionMetaMap.get(target.id)?.revisedAt || null;
    hideRemoveConfirm();
    if (
      !current ||
      current.statement !== target.statement ||
      Boolean(current.negated) !== target.negated ||
      currentRevisedAt !== target.revisedAt
    ) {
      setStatus(`${target.id} önermesi değiştiği için eski kaldırma onayı iptal edildi; oturum korunuyor.`, "info");
      return;
    }
    session.remove(target.id);
    renderWorkspace();
    setStatus(`${target.id} açık onayla oturumdan kaldırıldı; bağlı türetimler yeniden hesaplandı.`, "info");
  });
}

if (btnCancelRemove) {
  btnCancelRemove.addEventListener("click", () => {
    if (!pendingRemoval) return;
    const keptId = pendingRemoval.id;
    hideRemoveConfirm();
    setStatus(`${keptId} kaldırma işlemi iptal edildi; önerme ve kanıtlar korundu.`, "info");
  });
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
    const safeProofId = typeof proof?.proofId === "string" && proof.proofId.trim() ? proof.proofId.trim() : "kanit";
    idSpan.textContent = `${safeProofId} · ${formatProofRuleLabel(proof)}`;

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
    const hasValidRuleName = typeof proof?.ruleName === "string" && proof.ruleName.trim() && proof.ruleName !== "undefined" && proof.ruleName !== "null";
    const explanationStr = hasValidRuleName
      ? explainProofTr(proof)
      : `Öncüller (${premIds.join(", ") || "—"}) üzerinden türetildi (kural metaverisi belirtilmedi).`;
    const premDiv = document.createElement("div");
    premDiv.className = "draft-meta";
    premDiv.textContent = `Öncüller: ${premIds.join(", ") || "—"} | Açıklama: ${explanationStr}`;

    const provDiv = document.createElement("div");
    provDiv.className = "draft-meta proof-specific-note";
    const conclLabel = conclusion ? formatAst(conclusion.ast) : (proof.conclusionId || "sonuç");
    provDiv.textContent = replay.verified
      ? `Kanıta özgü doğrulama (${conclLabel}): Bu kanıt, seçtiğiniz öncüller ve mantık kuralları altında yeniden oynatılarak doğrulandı.`
      : `Kanıta özgü uyarı (${conclLabel}): Kanıt yeniden oynatımı doğrulanamadığı için bu sonuç doğrulanmış kabul edilmez.`;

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
    text: SCIENTIFIC_NOTES.entailed
  },
  contradicted: {
    label: "contradicted (Olumsuzu destekleniyor)",
    cls: "badge-err",
    text: SCIENTIFIC_NOTES.contradicted
  },
  both: {
    label: "both (Çelişkili destek mevcut)",
    cls: "badge-both",
    text: SCIENTIFIC_NOTES.both
  },
  unknown: {
    label: "unknown (Mevcut öncüllerden belirlenemiyor)",
    cls: "badge-warn",
    text: SCIENTIFIC_NOTES.unknown
  },
  incomplete: {
    label: "incomplete (Desteklenmeyen / Eksik Biçimselleştirme)",
    cls: "badge-warn",
    text: SCIENTIFIC_NOTES.incomplete
  },
  unformalized: {
    label: "unformalized (Biçimsel mantığa dönüştürülmedi)",
    cls: "badge-warn",
    text: SCIENTIFIC_NOTES.unformalized
  }
};

function syncExplanationElements(text, contextLabel = "Aktif Sorgu Bilimsel Açıklaması (henüz sorgu yok):") {
  if (queryExplanationText) queryExplanationText.textContent = text;
  if (scientificIntegrityText) scientificIntegrityText.textContent = text;
  if (scientificIntegrityContextLabel) scientificIntegrityContextLabel.textContent = contextLabel;
}

function renderQuery(reasonRes) {
  if (!lastQuery) {
    queryResultBox.classList.add("hidden");
    queryFormulaText.textContent = "";
    queryStatusBadge.className = "badge";
    queryStatusBadge.textContent = "";
    delete queryStatusBadge.dataset.status;
    syncExplanationElements(DEFAULT_QUERY_EXPLANATION);
    return;
  }
  const activeModality = lastQuery.modality || "descriptive";
  const qRes = evaluateQuery(reasonRes, AST.prop(lastQuery.atom), {
    scope: lastQuery.scope,
    modality: activeModality
  });
  const meta = STATUS_META[qRes.status] || STATUS_META.unknown;
  queryResultBox.classList.remove("hidden");
  queryFormulaText.textContent = `Sorgu: ${lastQuery.atom} (bağlam: ${lastQuery.scope} · kip: ${MODALITY_LABELS[activeModality] || activeModality})`;
  queryStatusBadge.className = `badge ${meta.cls}`;
  queryStatusBadge.textContent = meta.label;
  queryStatusBadge.dataset.status = qRes.status;
  syncExplanationElements(SCIENTIFIC_NOTES[qRes.status] || meta.text, `Aktif Sorgu (${lastQuery.atom} · ${qRes.status}) Bilimsel Açıklaması:`);
}

formQuery.addEventListener("submit", (e) => {
  e.preventDefault();
  const atom = normalizeAtom(queryAtom.value);
  const scope = String(queryScope.value || "genel").trim() || "genel";
  const modality = queryModality ? queryModality.value : "descriptive";
  if (!atom) {
    setStatus("Sorgulamak için geçerli bir atom adı girin (yalnızca harf, rakam, boşluk, _ ve -).", "error");
    queryAtom.focus();
    return;
  }
  lastQuery = { atom, scope, modality };
  renderWorkspace();
  setStatus(`Sorgu tamamlandı: ${atom} (${modality})`, "info");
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

function hideEmptySnapshotConfirm() {
  pendingEmptySnapshot = null;
  if (snapshotEmptyConfirmBar) snapshotEmptyConfirmBar.classList.add("hidden");
}

function applyValidatedSnapshot(snapObj, successMsg) {
  try {
    session.restore(snapObj);
    pendingDraft = null;
    hideRemoveConfirm();
    hideEmptySnapshotConfirm();
    renderDraftReview();
    renderWorkspace();
    setStatus(successMsg, "success");
  } catch (err) {
    hideEmptySnapshotConfirm();
    renderWorkspace();
    setStatus(
      `Geçersiz snapshot reddedildi (atomik rollback: önceki oturum korundu) — ${err.message}`,
      "error"
    );
  }
}

btnImportSnapshot.addEventListener("click", () => {
  hideEmptySnapshotConfirm();
  const check = validateImportableSnapshot(String(snapshotJsonArea.value || ""), {
    schemaVersion: SCHEMA_VERSION,
    currentPropositionCount: session.list().length
  });
  if (!check.ok) {
    setStatus(
      `Geçersiz snapshot reddedildi (atomik rollback: önceki oturum korundu) — ${check.error}`,
      "error"
    );
    return;
  }
  if (check.requiresEmptyConfirmation) {
    pendingEmptySnapshot = check.snapshot;
    if (snapshotEmptyConfirmText) snapshotEmptyConfirmText.textContent = check.confirmationMessage;
    if (snapshotEmptyConfirmBar) {
      snapshotEmptyConfirmBar.classList.remove("hidden");
      btnCancelEmptySnapshot?.focus();
    }
    setStatus("Boş snapshot algılandı. Mevcut verileri temizlemek için açık onayınız gerekiyor.", "info");
    return;
  }
  applyValidatedSnapshot(check.snapshot, "Snapshot başarıyla geri yüklendi.");
});

if (btnConfirmEmptySnapshot) {
  btnConfirmEmptySnapshot.addEventListener("click", () => {
    if (!pendingEmptySnapshot) return;
    lastQuery = null;
    applyValidatedSnapshot(pendingEmptySnapshot, "Boş snapshot açık onayla yüklendi; oturum temizlendi.");
  });
}

if (btnCancelEmptySnapshot) {
  btnCancelEmptySnapshot.addEventListener("click", () => {
    hideEmptySnapshotConfirm();
    setStatus("Boş snapshot içe aktarımı iptal edildi; mevcut oturum korundu.", "info");
    btnImportSnapshot.focus();
  });
}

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
  pendingRevision = null;
  hideRemoveConfirm();
  revisionMetaMap.clear();
  revisionReviewCard?.classList.add("hidden");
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


const btnViewBasic = el("btnViewBasic");
const btnViewAdvanced = el("btnViewAdvanced");
const btnStartGuidedExample = el("btnStartGuidedExample");
const guidedStepText = el("guidedStepText");
let guidedStepIndex = 0;

function setViewMode(mode) {
  const next = mode === "basic" ? "basic" : "advanced";
  document.body.dataset.viewMode = next;
  btnViewBasic?.setAttribute("aria-pressed", String(next === "basic"));
  btnViewAdvanced?.setAttribute("aria-pressed", String(next === "advanced"));
  setStatus(
    next === "basic"
      ? "Temel Mod etkin: yalnızca temel önerme, onay, sorgu ve kanıt alanları gösteriliyor (oturum verisi değişmedi)."
      : "Gelişmiş Mod etkin: kip, bağlam, AST, kanıt kimliği ve snapshot araçları görünür (oturum verisi değişmedi).",
    "info"
  );
}

btnViewBasic?.addEventListener("click", () => setViewMode("basic"));
btnViewAdvanced?.addEventListener("click", () => setViewMode("advanced"));

btnStartGuidedExample?.addEventListener("click", () => {
  if (guidedStepIndex === 0 && session.list().length > 0) {
    setStatus(
      "Mevcut oturumunuzda onaylı önermeler var; rehberli örnek mevcut verilerinizi silmez. İsterseniz önce yeni taslak olarak devam edebilir veya oturumu manuel sıfırlayabilirsiniz.",
      "info"
    );
  }
  switchMode("structured");
  if (guidedStepIndex === 0) {
    inputKind.value = "literal";
    syncKindFields();
    inputModality.value = "descriptive";
    inputScope.value = "genel";
    inputAtom.value = "yagmur_yagiyor";
    inputNegated.value = "false";
    inputStatement.value = "Yağmur yağıyor.";
    formStructured.requestSubmit();
    guidedStepIndex = 1;
    if (guidedStepText) {
      guidedStepText.textContent =
        "Adım 1/3: 'Yağmur yağıyor.' taslağı oluşturuldu. İnceleyip açıkça onaylayın, sonra 2. adım için düğmeye tekrar basın.";
    }
    btnConfirmDraft.focus();
  } else if (guidedStepIndex === 1) {
    inputKind.value = "rule";
    syncKindFields();
    inputModality.value = "descriptive";
    inputScope.value = "genel";
    inputAtom.value = "yagmur_yagiyor";
    inputConsequent.value = "zemin_islanir";
    inputStatement.value = "Yağmur yağıyorsa zemin ıslanır.";
    formStructured.requestSubmit();
    guidedStepIndex = 2;
    if (guidedStepText) {
      guidedStepText.textContent =
        "Adım 2/3: Koşullu kural (P → Q) taslağı hazır. Onayladıktan sonra 3. adımda Q ('zemin_islanir') sorgusunu çalıştırın.";
    }
    btnConfirmDraft.focus();
  } else {
    queryAtom.value = "zemin_islanir";
    queryScope.value = "genel";
    if (queryModality) queryModality.value = "descriptive";
    formQuery.requestSubmit();
    guidedStepIndex = 0;
    if (guidedStepText) {
      guidedStepText.textContent =
        "Adım 3/3: 'zemin_islanir' sorgulandı! Şimdi Kanıt İnceleyici'yi inceleyin ve P önermesini kaldırıp sonucun nasıl değiştiğini gözlemleyin.";
    }
  }
});

renderWorkspace();

// =============================================================================
// Phase 5G.2.5: Controlled Research Console Isolation Mode (?researchMode=1)
// Standalone Argument Workbench behavior is 100% unchanged when absent.
// =============================================================================
(function initControlledResearchMode() {
  try {
    const params = new URLSearchParams(window.location.search || "");
    const forcedResearch = Boolean(window.__SADE_FORCE_RESEARCH_MODE__);
    if (!forcedResearch && params.get("researchMode") !== "1") return;

    document.body.dataset.researchMode = "1";
    const onboardingBar = document.querySelector(".onboarding-bar");
    if (onboardingBar) onboardingBar.classList.add("hidden");

    const strategyHeading = document.getElementById("strategyHeading");
    const strategyCard = strategyHeading ? strategyHeading.closest("section") : null;
    if (strategyCard) strategyCard.classList.add("hidden");

    // Lock overlay prevents operating measured Workbench before task start
    const lockOverlay = document.createElement("div");
    lockOverlay.id = "researchWorkbenchLockOverlay";
    lockOverlay.setAttribute("role", "status");
    lockOverlay.setAttribute("aria-live", "polite");
    lockOverlay.style.cssText =
      "position:fixed;inset:0;background:rgba(16,36,56,0.72);color:#ffffff;display:flex;align-items:center;justify-content:center;z-index:9999;padding:24px;text-align:center;";
    lockOverlay.innerHTML =
      "<div style=\"max-width:460px;background:#102438;border:1px solid #36597a;border-radius:10px;padding:20px;\">" +
      "<h2 style=\"margin:0 0 8px;font-size:1.05rem;\">Çalışma Alanı Görev Başlatılana Kadar Kilitli</h2>" +
      "<p style=\"margin:0;font-size:0.9rem;color:#dbe7f3;\">Güvenilir süre ve görev ölçümü için sol panelden sıradaki görevi başlattığınızda İddia Atölyesi otomatik olarak açılacaktır.</p>" +
      "</div>";
    document.body.appendChild(lockOverlay);
    document.body.dataset.researchLocked = "1";

    function setWorkbenchLocked(locked) {
      lockOverlay.style.display = locked ? "flex" : "none";
      document.body.dataset.researchLocked = locked ? "1" : "0";
    }

    function resetWorkbenchCleanly() {
      session.clear();
      pendingDraft = null;
      pendingRevision = null;
      hideRemoveConfirm();
      revisionMetaMap.clear();
      revisionReviewCard?.classList.add("hidden");
      lastQuery = null;
      guidedStepIndex = 0;
      if (snapshotJsonArea) snapshotJsonArea.value = "";
      if (inputAtom) inputAtom.value = "";
      if (inputConsequent) inputConsequent.value = "";
      if (inputStatement) inputStatement.value = "";
      if (inputFreeText) inputFreeText.value = "";
      if (queryAtom) queryAtom.value = "";
      if (strategyResultBox) {
        strategyResultBox.textContent = "";
        strategyResultBox.classList.add("hidden");
      }
      renderDraftReview();
      renderWorkspace();
      setStatus("Yeni katılımcı oturumu için çalışma alanı temizlendi.", "info");
    }

    window.addEventListener("message", (event) => {
      if (event.origin !== window.location.origin && event.origin !== "null") return;
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "SADE_RESEARCH_RESET_WORKSPACE") {
        resetWorkbenchCleanly();
        if (event.source && typeof event.source.postMessage === "function") {
          event.source.postMessage({ type: "SADE_RESEARCH_WORKSPACE_RESET_ACK" }, event.origin === "null" ? "*" : event.origin);
        }
      } else if (data.type === "SADE_RESEARCH_SET_LOCK") {
        setWorkbenchLocked(Boolean(data.locked));
      }
    });

    window.__SADE_WORKBENCH_RESEARCH__ = {
      isResearchMode: () => true,
      isLocked: () => document.body.dataset.researchLocked === "1",
      resetWorkbenchCleanly,
      setWorkbenchLocked,
      getPropositionCount: () => session.list().length,
      getLastQueryStatus: () => queryStatusBadge?.dataset?.status || null,
      exportSnapshotJson: () => JSON.stringify(session.snapshot())
    };
  } catch {
    // Non-fatal in restricted environments
  }
})();

document.body.dataset.workbenchReady = "1";
window.__SADE_WORKBENCH_READY__ = true;
}

if (typeof document !== "undefined") {
  initPilotApp();
}
