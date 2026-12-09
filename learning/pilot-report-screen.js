import { inspectFollowUpPilotSubmissions } from "./pilot-report-intake.js";

const find = id => document.getElementById(id);
const filesInput = find("files");
const codeInput = find("paste-code");
const pasteInput = find("paste-json");
const records = find("records");
const summaryState = find("summary-state");
const summaryTable = find("summary-table");
const summaryRows = find("summary-rows");
const exportLink = find("export");
const clearButton = find("clear");
const decimalPercent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });
const submissions = [];
let recordControls = [];
let reading = false;

const states = {
  ready: "Geçerli",
  duplicate: "Tekrar · sayılmadı",
  conflict: "Çelişki",
  invalid: "Kontrol gerekli"
};

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function renderSummary({ summary, error, invalidCount, conflicts }) {
  summaryState.dataset.error = String(Boolean(error) && !reading);
  if (reading) summaryState.textContent = "Dosyalar okunuyor…";
  else if (invalidCount || conflicts.length) {
    const problems = [];
    if (conflicts.length) problems.push(`${conflicts.length} çelişen katılımcı: ${conflicts.join(", ")}`);
    if (invalidCount) problems.push(`${invalidCount} geçersiz veya eksik kayıt`);
    summaryState.textContent = `Toplam bekliyor. ${problems.join(". ")}.`;
  } else if (error) summaryState.textContent = error;
  else if (summary) {
    const { uniqueParticipants, duplicatesSkipped } = summary.intake;
    summaryState.textContent = `${uniqueParticipants} katılımcı birleştirildi. ${duplicatesSkipped} tekrar atlandı. Model sürümü: ${summary.modelVersion}.`;
  } else summaryState.textContent = "Başlamak için dosya veya mesaj ekle.";

  summaryTable.hidden = exportLink.hidden = reading || !summary;
  summaryRows.replaceChildren();
  exportLink.removeAttribute("href");
  if (reading || !summary) return;

  for (const [label, arm] of [["Model", summary.model], ["08.4", summary.standard]]) {
    const row = element("tr");
    const name = element("th", label);
    name.scope = "row";
    row.append(name);
    for (const value of [arm.exposed, arm.rated, arm.helpful,
      arm.helpfulPerExposure === null ? "—" : decimalPercent.format(arm.helpfulPerExposure)]) {
      row.append(element("td", String(value)));
    }
    summaryRows.append(row);
  }
  exportLink.href = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(summary, null, 2));
}

function refreshReports() {
  const analysis = inspectFollowUpPilotSubmissions(submissions);
  renderSummary(analysis);
  clearButton.hidden = !submissions.length || reading;
  find("records-state").textContent = submissions.length ? `${submissions.length} giriş` : "Henüz kayıt eklenmedi.";
  for (const [index, row] of analysis.rows.entries()) {
    const { status, remove } = recordControls[index];
    status.dataset.state = row.status;
    status.replaceChildren(element("strong", states[row.status]));
    if (row.message) status.append(element("span", row.message));
    else if (row.status !== "duplicate") {
      const arm = row.report.model.exposed ? "Model" : row.report.standard.exposed ? "08.4" : "Gösterim yok";
      status.append(element("span", `${arm} · ${row.report.modelVersion}`));
    }
    remove.setAttribute("aria-label", `${submissions[index].code || index + 1} kaydını kaldır`);
  }
}

function render(updatedRecord) {
  const fragment = document.createDocumentFragment();
  let focusAfter;
  recordControls = [];
  for (const [index, entry] of submissions.entries()) {
    const record = element("li", "", "record");
    const code = element("input");
    code.type = "text";
    code.value = entry.code;
    code.maxLength = 64;
    code.spellcheck = false;
    code.placeholder = "Katılımcı kodu";
    code.setAttribute("aria-label", `${index + 1}. kaydın katılımcı kodu`);
    const status = element("div", "", "row-result");
    code.addEventListener("input", () => {
      entry.code = code.value;
      refreshReports();
    });
    const remove = element("button", "Kaldır", "remove");
    remove.type = "button";
    remove.addEventListener("click", () => {
      submissions.splice(index, 1);
      render(submissions[Math.min(index, submissions.length - 1)]);
      if (!submissions.length) filesInput.focus();
    });
    if (entry === updatedRecord) focusAfter = code;
    recordControls.push({ status, remove });
    record.append(code, element("div", entry.source, "source"), status, remove);
    fragment.append(record);
  }
  records.replaceChildren(fragment);
  refreshReports();
  focusAfter?.focus();
}

filesInput.addEventListener("change", async () => {
  const files = Array.from(filesInput.files);
  if (!files.length) return;
  reading = true;
  filesInput.disabled = true;
  render();
  const incoming = await Promise.all(files.map(async file => {
    const code = /^(.*)-socratest-soru-pilotu\.(?:json|txt)$/i.exec(file.name)?.[1] ?? "";
    try {
      return { code, source: file.name, text: await file.text() };
    } catch {
      return { code, source: file.name, readError: "Dosya okunamadı. Kaldırıp yeniden ekle." };
    }
  }));
  submissions.push(...incoming);
  reading = false;
  filesInput.disabled = false;
  filesInput.value = "";
  render(incoming.find(entry => !entry.code));
});

find("paste-form").addEventListener("submit", event => {
  event.preventDefault();
  submissions.push({ code: codeInput.value, source: "Yapıştırılan JSON", text: pasteInput.value });
  codeInput.value = "";
  pasteInput.value = "";
  render();
  codeInput.focus();
});

clearButton.addEventListener("click", () => {
  submissions.length = 0;
  render();
  filesInput.focus();
});
