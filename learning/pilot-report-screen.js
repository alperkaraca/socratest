import { inspectFollowUpPilotSubmissions } from "./pilot-report-intake.js";
import { parsePilotSession, PILOT_SESSION_KEY, serializePilotSession } from "./pilot-report-session.js";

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
const sessionStatus = find("session-status");
const restoreStatus = find("session-restore-status");
const backupLink = find("session-backup");
const restoreInput = find("session-restore");
const comparisonsPanel = find("comparisons-panel");
const comparisonsList = find("comparisons");
const decimalPercent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });
const submissions = [];
let resolutions = [];
let recordControls = [];
let reading = false;
let lastStored = null;
let unreadableSession = false;

const states = {
  ready: "Geçerli",
  duplicate: "Tekrar · sayılmadı",
  conflict: "Çelişki",
  excluded: "Seçimle dışarıda",
  invalid: "Kontrol gerekli"
};

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function reportSessionStatus(message, error = false) {
  sessionStatus.textContent = message;
  sessionStatus.dataset.error = String(error);
}

function loadSession() {
  try {
    lastStored = localStorage.getItem(PILOT_SESSION_KEY);
  } catch {
    reportSessionStatus("Tarayıcı kaydı kullanılamıyor. Kayıt ekledikten sonra oturum yedeğini indir.", true);
    return;
  }
  if (lastStored === null) {
    reportSessionStatus("Kayıtlar bu tarayıcıda otomatik kaydedilir.");
    return;
  }
  try {
    const session = parsePilotSession(lastStored);
    for (const entry of session.submissions) submissions.push(entry);
    resolutions = session.resolutions;
    reportSessionStatus(`Kayıtlı oturum açıldı. ${submissions.length} kayıt geri geldi.`);
  } catch {
    unreadableSession = true;
    reportSessionStatus("Tarayıcıdaki kayıt okunamadı. Geçerli bir oturum yedeği geri yükleyebilirsin.", true);
  }
}

function saveSession({ replacing = false } = {}) {
  if (unreadableSession && !replacing) {
    reportSessionStatus("Tarayıcıdaki mevcut kayıt okunamadı. Bu sekmedeki kayıtları yedek olarak indir.", true);
    return false;
  }
  try {
    if (localStorage.getItem(PILOT_SESSION_KEY) !== lastStored) {
      reportSessionStatus("Tarayıcıdaki oturum değişti. Bu sekmedeki kayıtları yedekle veya ekranı yeniden aç.", true);
      return false;
    }
    const saved = serializePilotSession(submissions, resolutions);
    localStorage.setItem(PILOT_SESSION_KEY, saved);
    lastStored = saved;
    unreadableSession = false;
    reportSessionStatus(`Otomatik kaydedildi. ${submissions.length} kayıt.`);
    return true;
  } catch {
    reportSessionStatus("Otomatik kayıt yapılamadı. Sekmeyi kapatmadan oturum yedeğini indir.", true);
    return false;
  }
}

window.addEventListener("storage", event => {
  if ((event.key === PILOT_SESSION_KEY && event.newValue !== lastStored) || (event.key === null && lastStored !== null)) {
    reportSessionStatus("Tarayıcıdaki oturum değişti. Bu sekmedeki kayıtları yedekle veya ekranı yeniden aç.", true);
  }
});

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
    const { uniqueParticipants, duplicatesSkipped, conflictsExcluded } = summary.intake;
    const exclusionNote = conflictsExcluded ? ` Seçimle ${conflictsExcluded} kayıt toplam dışında kaldı.` : "";
    summaryState.textContent = `${uniqueParticipants} katılımcı birleştirildi. ${duplicatesSkipped} tekrar atlandı.${exclusionNote} Model sürümü: ${summary.modelVersion}.`;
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

function renderComparisons(comparisons, focusedCode) {
  comparisonsPanel.hidden = !comparisons.length;
  const fragment = document.createDocumentFragment();
  let focusAfter;
  for (const { code, candidates, selection, versions } of comparisons) {
    const group = element("section", "", "comparison");
    const header = element("div", "", "section-head");
    const heading = element("h3", code);
    heading.tabIndex = -1;
    if (code === focusedCode) focusAfter = heading;
    header.append(heading);
    const select = selected => {
      resolutions = resolutions.filter(choice => choice.code !== code);
      if (selected) resolutions.push({ code, candidates, selected });
      refreshReports({ save: true, focusedCode: code });
    };
    if (selection) {
      const undo = element("button", "Seçimi geri al", "secondary");
      undo.type = "button";
      undo.disabled = reading;
      undo.addEventListener("click", () => select(null));
      header.append(undo);
    }
    group.append(header);

    const grid = element("div", "", "comparison-grid");
    for (const { signature, report, indices } of versions) {
      const chosen = signature === selection;
      const card = element("div", "", "candidate");
      card.dataset.selected = String(chosen);
      const arm = report.model.exposed ? report.model : report.standard;
      const label = report.model.exposed ? "Model" : report.standard.exposed ? "08.4" : "Gösterim yok";
      const vote = arm.helpful ? "Yararlı" : arm.unhelpful ? "Yararlı değil" : "Oy yok";
      const sources = indices.map(index => submissions[index].source);
      card.append(
        element("h4", label),
        element("p", vote),
        element("p", `Model sürümü: ${report.modelVersion}`),
        element("p", [...new Set(sources)].join(", ")),
        ...(indices.length > 1 ? [element("p", `${indices.length} eşdeğer kayıt`)] : [])
      );
      const choice = element("button", chosen ? "Toplama dahil" : "Bu raporu tut");
      choice.type = "button";
      choice.disabled = chosen || reading;
      choice.setAttribute("aria-label", `${choice.textContent}: ${code}, ${label}, ${vote}, ${report.modelVersion}`);
      choice.addEventListener("click", () => select(signature));
      card.append(choice);
      grid.append(card);
    }
    group.append(grid);
    fragment.append(group);
  }
  comparisonsList.replaceChildren(fragment);
  focusAfter?.focus();
}

function refreshReports({ save = false, replacing = false, focusedCode } = {}) {
  const analysis = inspectFollowUpPilotSubmissions(submissions, resolutions);
  resolutions = analysis.comparisons
    .filter(comparison => comparison.selection)
    .map(({ code, candidates, selection }) => ({ code, candidates, selected: selection }));
  renderSummary(analysis);
  renderComparisons(analysis.comparisons, focusedCode);
  clearButton.hidden = !submissions.length || reading;
  backupLink.hidden = !submissions.length || reading;
  restoreInput.disabled = reading;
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
  return save && saveSession({ replacing });
}

function render(updatedRecord, options) {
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
      refreshReports({ save: true });
    });
    const remove = element("button", "Kaldır", "remove");
    remove.type = "button";
    remove.addEventListener("click", () => {
      submissions.splice(index, 1);
      render(submissions[Math.min(index, submissions.length - 1)], { save: true });
      if (!submissions.length) filesInput.focus();
    });
    if (entry === updatedRecord) focusAfter = code;
    recordControls.push({ status, remove });
    record.append(code, element("div", entry.source, "source"), status, remove);
    fragment.append(record);
  }
  records.replaceChildren(fragment);
  const saved = refreshReports(options);
  focusAfter?.focus();
  return saved;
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
  render(incoming.find(entry => !entry.code), { save: true });
});

find("paste-form").addEventListener("submit", event => {
  event.preventDefault();
  submissions.push({ code: codeInput.value, source: "Yapıştırılan JSON", text: pasteInput.value });
  codeInput.value = "";
  pasteInput.value = "";
  render(undefined, { save: true });
  codeInput.focus();
});

clearButton.addEventListener("click", () => {
  if (!window.confirm("Bu ekranın kayıtlı oturumu temizlensin mi?")) return;
  submissions.length = 0;
  render(undefined, { save: true });
  filesInput.focus();
});

backupLink.addEventListener("click", () => {
  backupLink.href = "data:application/json;charset=utf-8," + encodeURIComponent(serializePilotSession(submissions, resolutions));
});

restoreInput.addEventListener("change", async () => {
  const file = restoreInput.files[0];
  if (!file || reading) return;
  reading = true;
  filesInput.disabled = true;
  restoreStatus.hidden = true;
  refreshReports();
  let restoredCount = null;
  try {
    const restored = parsePilotSession(await file.text());
    const count = restored.submissions.length;
    if ((submissions.length || unreadableSession)
      && !window.confirm(`Bu yedekte ${count} kayıt var. Ekrandaki oturum değiştirilsin mi?`)) {
      restoreStatus.textContent = "Geri yükleme iptal edildi.";
    } else {
      submissions.length = 0;
      for (const entry of restored.submissions) submissions.push(entry);
      resolutions = restored.resolutions;
      restoredCount = count;
    }
  } catch (error) {
    restoreStatus.textContent = error.message;
  } finally {
    restoreStatus.hidden = false;
    reading = false;
    restoreInput.value = "";
    filesInput.disabled = false;
    const saved = render(undefined, { save: restoredCount !== null, replacing: true });
    if (restoredCount !== null) {
      restoreStatus.textContent = saved
        ? `${restoredCount} kayıt geri yüklendi.`
        : `${restoredCount} kayıt bu sekmeye geri yüklendi. Kapatmadan önce bir yedek indir.`;
    }
  }
});

loadSession();
render();
