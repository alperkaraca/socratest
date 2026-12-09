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
const decimalPercent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });
const submissions = [];
let recordControls = [];
let reading = false;
let lastStored = null;
let unreadableSession = false;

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
    for (const entry of parsePilotSession(lastStored)) submissions.push(entry);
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
    const saved = serializePilotSession(submissions);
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
      saveSession();
      refreshReports();
    });
    const remove = element("button", "Kaldır", "remove");
    remove.type = "button";
    remove.addEventListener("click", () => {
      submissions.splice(index, 1);
      saveSession();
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
  saveSession();
  render(incoming.find(entry => !entry.code));
});

find("paste-form").addEventListener("submit", event => {
  event.preventDefault();
  submissions.push({ code: codeInput.value, source: "Yapıştırılan JSON", text: pasteInput.value });
  codeInput.value = "";
  pasteInput.value = "";
  saveSession();
  render();
  codeInput.focus();
});

clearButton.addEventListener("click", () => {
  if (!window.confirm("Bu ekranın kayıtlı oturumu temizlensin mi?")) return;
  submissions.length = 0;
  saveSession();
  render();
  filesInput.focus();
});

backupLink.addEventListener("click", () => {
  backupLink.href = "data:application/json;charset=utf-8," + encodeURIComponent(serializePilotSession(submissions));
});

restoreInput.addEventListener("change", async () => {
  const file = restoreInput.files[0];
  if (!file || reading) return;
  reading = true;
  filesInput.disabled = true;
  restoreStatus.hidden = true;
  refreshReports();
  try {
    const restored = parsePilotSession(await file.text());
    if ((submissions.length || unreadableSession)
      && !window.confirm(`Bu yedekte ${restored.length} kayıt var. Ekrandaki oturum değiştirilsin mi?`)) {
      restoreStatus.textContent = "Geri yükleme iptal edildi.";
    } else {
      submissions.length = 0;
      for (const entry of restored) submissions.push(entry);
      const saved = saveSession({ replacing: true });
      restoreStatus.textContent = saved
        ? `${restored.length} kayıt geri yüklendi.`
        : `${restored.length} kayıt bu sekmeye geri yüklendi. Kapatmadan önce bir yedek indir.`;
    }
  } catch (error) {
    restoreStatus.textContent = error.message;
  } finally {
    restoreStatus.hidden = false;
    reading = false;
    restoreInput.value = "";
    filesInput.disabled = false;
    render();
  }
});

loadSession();
render();
