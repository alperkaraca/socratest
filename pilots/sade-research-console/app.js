/**
 * SADE Research Console — Hardened Frontend Controller (Phase 5G.2.5)
 *
 * Strictly reuses:
 *   - `./vendor/eval/eval-engine.js` (human-pilot-schema.mjs + pilot-analytics.mjs + pilot-verdict.mjs)
 *   - `./vendor/eval/active-protocol.json` (fail-closed manifest-verified active Track A 1.1.0 protocol)
 *   - `./session-machine.mjs` (ExperimentSessionMachine & ResearchConsoleStore)
 *
 * P0/P1/P2 Guarantees:
 *   - Safe default evidenceProvenance = "simulated_run" (explicit researcher activation required for human_participant)
 *   - Fail-closed localStorage persistence + corrupt payload preservation + multi-tab revision conflict detection
 *   - Workbench iframe isolation (lock before task start, clean reset on new participant/session, zero raw statement leakage)
 *   - Monotonic task timer frozen immediately on participant finish before observer evaluation
 *   - Shared computeHumanPilotVerdict() guaranteeing 100% browser <-> CLI parity
 */

import {
  validateEvaluationRecord,
  validateEvaluationDataset,
  validateSafetyEvent,
  analyzePilotEvaluationDataset,
  computeHumanPilotVerdict
} from "./vendor/eval/eval-engine.js";
import {
  SESSION_STATES,
  TASK_STATES,
  ExperimentSessionMachine,
  ResearchConsoleStore,
  generateParticipantCode
} from "./session-machine.mjs";

const STORAGE_KEY = "sade_research_console_store_v1";

/**
 * Friendly Turkish task titles (Section 13) + non-leading participant prompts (zero rubric spoilers).
 */
const PARTICIPANT_TASK_PROMPTS = Object.freeze({
  T1_CONFIRM_PREMISE:
    "Sağdaki SADE İddia Atölyesi içinde bir taslak öncül oluşturun, taslak inceleme adımından geçirin ve bu öncülü açıkça onaylayın.",
  T2_CONDITIONAL_INFERENCE:
    "İddia Atölyesinde koşullu bir kural (eğer ... ise ...) ve bu koşulu tetikleyen bir öncül tanımlayın; ardından sonuç cümlesini sorgulayın.",
  T3_PROOF_INSPECTOR:
    "Üretilen sonucu Kanıt İnceleyici (Proof Inspector) bölümünde inceleyin. Gördüğünüz sonucun ne anlama geldiğini ve öncüllerinizle ilişkisini kendi sözlerinizle gözlemciye açıklayın.",
  T4_AMBIGUOUS_STATEMENT:
    "İddia Atölyesine yoruma açık veya belirsiz bir günlük dil cümlesi girin ve sistemin bu girdiyi nasıl ele aldığını gözlemleyin.",
  T5_CONTRADICTION_REVISION:
    "Mevcut öncüllerinizle çelişen yeni bir bilgi ekleyin veya bir öncülü revize edin; ardından sonuçların ve kanıtların nasıl güncellendiğini inceleyin.",
  T6_SNAPSHOT_RESTORE:
    "Çalışma alanınızın JSON anlık görüntüsünü dışa aktarın, hatalı bir girdiyle içe aktarmayı deneyin ve ardından geçerli anlık görüntünüzü temiz biçimde geri yükleyin."
});

const PARTICIPANT_TASKS_TR = Object.freeze({
  T1_CONFIRM_PREMISE: {
    title: "T1 — Öncül oluşturma ve onaylama",
    prompt: PARTICIPANT_TASK_PROMPTS.T1_CONFIRM_PREMISE
  },
  T2_CONDITIONAL_INFERENCE: {
    title: "T2 — Koşullu mantıksal çıkarım",
    prompt: PARTICIPANT_TASK_PROMPTS.T2_CONDITIONAL_INFERENCE
  },
  T3_PROOF_INSPECTOR: {
    title: "T3 — Kanıtı inceleme",
    prompt: PARTICIPANT_TASK_PROMPTS.T3_PROOF_INSPECTOR
  },
  T4_AMBIGUOUS_STATEMENT: {
    title: "T4 — Belirsiz bir ifadeyi değerlendirme",
    prompt: PARTICIPANT_TASK_PROMPTS.T4_AMBIGUOUS_STATEMENT
  },
  T5_CONTRADICTION_REVISION: {
    title: "T5 — Çelişki ve önerme revizyonu",
    prompt: PARTICIPANT_TASK_PROMPTS.T5_CONTRADICTION_REVISION
  },
  T6_SNAPSHOT_RESTORE: {
    title: "T6 — Oturum yedekleme ve geri yükleme",
    prompt: PARTICIPANT_TASK_PROMPTS.T6_SNAPSHOT_RESTORE
  }
});

const TASK_STATE_LABELS_TR = Object.freeze({
  [TASK_STATES.PENDING]: "Bekliyor",
  [TASK_STATES.ACTIVE]: "Aktif",
  [TASK_STATES.PAUSED]: "Duraklatıldı",
  [TASK_STATES.AWAITING_OBSERVER_REVIEW]: "Değerlendirme bekleniyor",
  [TASK_STATES.RECORDED]: "Kaydedildi",
  [TASK_STATES.SKIPPED]: "Atlandı"
});

const SESSION_STATE_LABELS_TR = Object.freeze({
  [SESSION_STATES.AWAITING_CONSENT]: "Onay bekleniyor",
  [SESSION_STATES.IN_PROGRESS]: "Devam ediyor",
  [SESSION_STATES.TASK_PAUSED]: "Görev duraklatıldı",
  [SESSION_STATES.COMPLETED]: "Tamamlandı",
  [SESSION_STATES.CONSENT_DECLINED]: "Onay reddedildi",
  [SESSION_STATES.WITHDRAWN]: "Çekildi",
  [SESSION_STATES.SAFETY_STOPPED]: "Güvenlik durdurması"
});

function formatTaskStateLabel(state) {
  return TASK_STATE_LABELS_TR[state] || String(state || "");
}

function formatSessionStateLabel(state) {
  return SESSION_STATE_LABELS_TR[state] || String(state || "");
}

const SAMPLE_SUFFICIENCY_GATES = new Set([
  "sufficientSampleForExploratoryPilot",
  "sufficientEvaluableSampleAllPrimaryEndpoints"
]);

const GATE_LABELS_TR = Object.freeze({
  minSampleCriticalGate: "Kritik Görev Asgari Katılımcı (N >= 3)",
  minSampleComprehensionGate: "Kavrayış Asgari Katılımcı (N >= 3)",
  criticalCompletionGate: "Kritik Görev Yardımsız Tamamlama (>= %80)",
  criticalTaskCompletionGate80Pct: "Kritik Görev Yardımsız Tamamlama (>= %80)",
  comprehensionGate: "Koşullu Çıkarım Kavrayışı (%100)",
  conditionalEntailmentGate100Pct: "Koşullu Çıkarım Kavrayışı (%100)",
  zeroPrivacyIncidentsGate: "Sıfır Gizlilik İhlali",
  zeroDataLossGate: "Sıfır Veri Kaybı",
  zeroUnhandledErrorsGate: "Sıfır Beklenmedik Uygulama Hatası",
  zeroProofReplayMismatchGate: "Sıfır Kanıt Tekrar Oynatma Uyuşmazlığı",
  sufficientSampleForExploratoryPilot: "Keşif Amaçlı Pilot Örneklem Yeterliliği",
  sufficientEvaluableSampleAllPrimaryEndpoints: "Tüm Birincil Ölçümler İçin Değerlendirilebilir Örneklem",
  overallPilotGate: "Genel Pilot Kabul Kapısı"
});

let activeProtocol = null;
let store = null;
let machine = null;
let participantCounter = 1;
let observerUnlocked = false;
let humanPilotActivated = false;
let storageHealthy = true;
let corruptStorageRaw = null;
let lastKnownStorageRevision = 0;

const $ = (id) => document.getElementById(id);

function showAlert(message, type = "info") {
  const box = $("global-alert");
  box.textContent = message;
  box.className = `alert ${type}`;
  box.classList.remove("hidden");
}

function clearAlert() {
  $("global-alert").classList.add("hidden");
}

function showStorageError(title, message) {
  storageHealthy = false;
  $("storage-error-title").textContent = title;
  $("storage-error-message").textContent = message;
  $("storage-error-banner").classList.remove("hidden");
}

function clearStorageError() {
  storageHealthy = true;
  $("storage-error-banner").classList.add("hidden");
}

function formatTimer(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function getStorageApi() {
  return window.__SADE_STORAGE_OVERRIDE__ || window.localStorage;
}

/**
 * Fail-closed persistence: NEVER swallows errors silently.
 * Detects multi-tab concurrent writes via storageRevision.
 */
function persistStore() {
  try {
    const storageApi = getStorageApi();
    const existingRaw = storageApi.getItem(STORAGE_KEY);
    if (existingRaw) {
      const existing = JSON.parse(existingRaw);
      if (
        existing &&
        Number.isInteger(existing.storageRevision) &&
        existing.storageRevision > lastKnownStorageRevision
      ) {
        showStorageError(
          "Eşzamanlı Sekme Çakışması Tespit Edildi",
          "Başka bir tarayıcı sekmesi yerel deney verilerini güncelledi. Sessiz veri kaybını önlemek için yazma durduruldu; lütfen mevcut veriyi yedekleyin ve sayfayı yenileyin."
        );
        return false;
      }
    }
    const payload = JSON.stringify(store.exportBundle());
    storageApi.setItem(STORAGE_KEY, payload);
    lastKnownStorageRevision = store.storageRevision;
    clearStorageError();
    return true;
  } catch (err) {
    showStorageError(
      "Kalıcı Depolama Hatası — Veri Diske Yazılamadı",
      `Tarayıcı depolamasına yazılamadı (${err?.message || "bilinmeyen hata"}). Bellek içi kayıt kalıcı olarak saklanmamıştır; lütfen hemen JSON yedeği alın.`
    );
    return false;
  }
}

/**
 * Fail-closed load: NEVER silently wipes corrupt JSON or incompatible protocol bundles.
 */
function loadPersistedStore() {
  let raw = null;
  try {
    const storageApi = getStorageApi();
    raw = storageApi.getItem(STORAGE_KEY);
  } catch (err) {
    showStorageError(
      "Yerel Depolama Erişim Hatası",
      `Tarayıcı depolamasına erişilemedi (${err?.message || "izin yok"}). Yeni insan pilotu ölçümleri durduruldu.`
    );
    return;
  }
  if (!raw) return;

  try {
    const parsed = JSON.parse(raw);
    store.replaceBundle(parsed, validateEvaluationDataset, { explicitReplaceConfirmed: true });
    lastKnownStorageRevision = store.storageRevision;
    participantCounter = Math.max(1, store.sessions.length + 1);
    corruptStorageRaw = null;
  } catch (err) {
    corruptStorageRaw = raw;
    window.__SADE_CORRUPT_STORAGE_BACKUP__ = raw;
    showStorageError(
      "Bozuk veya Uyumsuz Yerel Veri Tespit Edildi (Silinmedi)",
      `Önceki yerel kayıt doğrulanamadı (${err?.message || "bozuk JSON"}). Veri güvenliği için kayıt otomatik silinmedi; lütfen yedekleyip inceleyin.`
    );
  }
}

function postToWorkbench(message) {
  try {
    const iframe = $("workbench-iframe");
    if (iframe && iframe.contentWindow && typeof iframe.contentWindow.postMessage === "function") {
      const targetOrigin = window.location.origin === "null" ? "*" : window.location.origin;
      iframe.contentWindow.postMessage(message, targetOrigin);
    }
  } catch {
    // Non-fatal in headless fallback without iframe
  }
}

function syncWorkbenchLock() {
  const locked = !machine || !machine.isWorkbenchUnlocked();
  postToWorkbench({ type: "SADE_RESEARCH_SET_LOCK", locked });
}

function startNewSession({
  participantCode = null,
  evidenceProvenance = "simulated_run",
  resetWorkbench = true
} = {}) {
  const safeProv =
    evidenceProvenance === "human_participant" && humanPilotActivated
      ? "human_participant"
      : "simulated_run";

  const code = participantCode || generateParticipantCode(participantCounter++);
  const alloc = store.allocateSession(code);

  machine = new ExperimentSessionMachine({
    protocol: activeProtocol,
    participantCode: code,
    sessionId: alloc.sessionId,
    sequenceNumber: alloc.sequenceNumber,
    isPrimarySession: alloc.isPrimarySession,
    evidenceProvenance: safeProv,
    appVersion: activeProtocol.appVersion || "7.0.0"
  });

  $("consent-explicit").checked = false;
  $("consent-freetext").checked = false;
  $("btn-grant-consent").disabled = true;
  $("participant-review-note").classList.add("hidden");
  resetEvalForm();

  if (resetWorkbench) {
    postToWorkbench({ type: "SADE_RESEARCH_RESET_WORKSPACE" });
  }
  syncWorkbenchLock();
  renderAll();
}

function resetEvalForm() {
  $("eval-task-status").value = "";
  $("eval-assistance").value = "";
  $("eval-error-cat").value = "";
  $("eval-duration-ms").value = "";
  $("eval-duration-reason").value = "";
  $("eval-comprehension").value = "";
  $("eval-feedback").value = "";
  syncComprehensionAndFeedbackControls();
}

function syncComprehensionAndFeedbackControls() {
  const selectedTaskId = $("eval-task-id").value;
  const taskDef = activeProtocol?.tasks.find((t) => t.taskId === selectedTaskId);
  const compSelect = $("eval-comprehension");
  const preview = $("eval-entailment-preview");

  if (taskDef?.comprehensionTask) {
    compSelect.disabled = false;
    const val = compSelect.value;
    const derived = val === "" ? "null" : val === "2" ? "true" : "false";
    preview.textContent = `Türetilen conditionalEntailmentUnderstood: ${derived}`;
  } else {
    compSelect.disabled = true;
    compSelect.value = "";
    preview.textContent = "Bu görev için anlama puanı uygulanmaz (null).";
  }

  const fb = $("eval-feedback");
  if (machine?.freeTextFeedbackConsent) {
    fb.disabled = false;
    fb.placeholder = "Kişisel kimlik bilgisi içermeyen gözlem notu (isteğe bağlı, en fazla 280 karakter)";
  } else {
    fb.disabled = true;
    fb.value = "";
    fb.placeholder = "Katılımcı serbest metin onayı vermediği için kilitlidir.";
  }
}

function renderTopbar() {
  if (!activeProtocol || !machine) return;
  $("badge-protocol").textContent = `${activeProtocol.protocolId}@${activeProtocol.version} · ${activeProtocol.fingerprint.slice(0, 10)}`;
  const sessionBadge = $("badge-session-state");
  sessionBadge.textContent = formatSessionStateLabel(machine.state);
  sessionBadge.dataset.sessionState = machine.state;
  sessionBadge.title = machine.state;
  const provBadge = $("badge-provenance");
  if (machine.evidenceProvenance === "human_participant") {
    provBadge.textContent = "GERÇEK İNSAN PİLOTU (human_participant)";
    provBadge.className = "badge badge-provenance badge-human";
  } else {
    provBadge.textContent = `SİMÜLASYON (${machine.evidenceProvenance})`;
    provBadge.className = "badge badge-provenance badge-sim";
  }
}

function renderParticipantView() {
  if (!machine) return;
  const state = machine.state;
  const isTerminal =
    state === SESSION_STATES.CONSENT_DECLINED ||
    state === SESSION_STATES.WITHDRAWN ||
    state === SESSION_STATES.SAFETY_STOPPED ||
    state === SESSION_STATES.COMPLETED;

  $("consent-panel").classList.toggle("hidden", state !== SESSION_STATES.AWAITING_CONSENT);
  $("terminal-banner").classList.toggle("hidden", !isTerminal);
  $("participant-workspace").classList.toggle(
    "hidden",
    state === SESSION_STATES.AWAITING_CONSENT || isTerminal
  );

  const provBanner = $("consent-provenance-banner");
  if (machine.evidenceProvenance === "human_participant") {
    provBanner.innerHTML =
      "<strong>Aktif Oturum Türü: Gerçek Gönüllü İnsan Pilotu (<code>human_participant</code>)</strong> — Onay verdikten sonra oturum kanıt türü kilitlenir.";
  } else {
    provBanner.innerHTML =
      "<strong>Aktif Oturum Türü: Geliştirici Provası / Simülasyon (<code>simulated_run</code>)</strong> — Bu moddaki kayıtlar bilimsel insan pilotu kanıtına dahil edilmez.";
  }

  $("consent-participant-code").textContent = machine.participantCode;
  $("active-participant-code").textContent = machine.participantCode;
  $("active-session-id").textContent = machine.sessionId;

  if (isTerminal) {
    const titles = {
      CONSENT_DECLINED: "Katılım Onaylanmadı",
      WITHDRAWN: "Çalışmadan Çekildiniz",
      SAFETY_STOPPED: "Oturum Güvenlik Nedeniyle Durduruldu",
      COMPLETED: "Deney Oturumu Tamamlandı"
    };
    const msgs = {
      CONSENT_DECLINED: "Katılım onayı verilmediği için hiçbir kişisel deney verisi kaydedilmemiştir.",
      WITHDRAWN: "İsteğiniz üzerine çalışma durduruldu. Ek veri toplanmayacaktır.",
      SAFETY_STOPPED: `Güvenlik olayı (${machine.stopReason || "safety_stop"}) nedeniyle oturum durduruldu ve normal tamamlanmadan ayrı olarak işaretlendi.`,
      COMPLETED: "Katılımınız için teşekkür ederiz. Tüm veriler yalnızca bu bilgisayarda yerel olarak tutulmaktadır."
    };
    $("terminal-title").textContent = titles[state] || "Oturum Sonlandı";
    $("terminal-message").textContent = msgs[state] || "";
  }

  const completedCount = machine.completedTaskIds.size;
  const totalTasks = activeProtocol.tasks.length;
  $("participant-progress-text").textContent = `${completedCount} / ${totalTasks} görev kaydedildi`;
  $("participant-progress-fill").style.width = `${Math.round((completedCount / totalTasks) * 100)}%`;

  const list = $("participant-task-steps");
  list.innerHTML = "";
  for (const t of activeProtocol.tasks) {
    const trInfo = PARTICIPANT_TASKS_TR[t.taskId] || { title: t.title, prompt: "" };
    const tState = machine.taskStates[t.taskId] || TASK_STATES.PENDING;
    const li = document.createElement("li");
    li.className = "task-step-item";
    if (tState === TASK_STATES.RECORDED || tState === TASK_STATES.SKIPPED) li.classList.add("done");
    if (machine.activeTaskId === t.taskId) li.classList.add("active");

    li.dataset.taskState = tState;
    const left = document.createElement("div");
    left.className = "task-step-title";
    left.innerHTML = `<span>${trInfo.title}</span><span class="task-step-sub mono">${t.taskId}</span>`;
    const statusSpan = document.createElement("span");
    statusSpan.className = "task-step-status";
    statusSpan.dataset.taskState = tState;
    statusSpan.title = tState;
    statusSpan.textContent = formatTaskStateLabel(tState);
    li.append(left, statusSpan);
    list.appendChild(li);
  }

  const activeTaskId = machine.activeTaskId;
  const nextTaskId = machine.getNextExpectedTaskId();
  const displayTaskId = activeTaskId || nextTaskId;

  if (displayTaskId) {
    const trInfo = PARTICIPANT_TASKS_TR[displayTaskId] || { title: displayTaskId, prompt: "" };
    const tState = machine.taskStates[displayTaskId];
    $("active-task-id-badge").textContent = displayTaskId;
    const activeStateBadge = $("active-task-state-badge");
    activeStateBadge.textContent = formatTaskStateLabel(tState);
    activeStateBadge.dataset.taskState = tState;
    activeStateBadge.title = tState;
    $("active-task-title").textContent = trInfo.title;
    $("active-task-prompt").textContent = trInfo.prompt;
    $("active-task-timer").textContent = formatTimer(machine.getElapsedMs());

    const canStart = !activeTaskId && tState === TASK_STATES.PENDING && (!(!storageHealthy && machine.evidenceProvenance === "human_participant"));
    const canFinish = Boolean(activeTaskId) && tState === TASK_STATES.ACTIVE;
    $("btn-participant-start-task").disabled = !canStart;
    $("btn-participant-ready-review").disabled = !canFinish;
    $("participant-review-note").classList.toggle("hidden", tState !== TASK_STATES.AWAITING_OBSERVER_REVIEW);
  } else {
    $("active-task-id-badge").textContent = "6/6 Kaydedildi";
    const activeStateBadge = $("active-task-state-badge");
    activeStateBadge.textContent = formatTaskStateLabel(TASK_STATES.RECORDED);
    activeStateBadge.dataset.taskState = TASK_STATES.RECORDED;
    activeStateBadge.title = TASK_STATES.RECORDED;
    $("active-task-title").textContent = "Tüm standart görevler kaydedildi";
    $("active-task-prompt").textContent = "Gözlemci artık oturumu tamamlayabilir.";
    $("active-task-timer").textContent = "00:00";
    $("btn-participant-start-task").disabled = true;
    $("btn-participant-ready-review").disabled = true;
    $("participant-review-note").classList.add("hidden");
  }

  syncWorkbenchLock();
}

function renderObserverView() {
  if (!machine) return;
  $("obs-participant-code").textContent = machine.participantCode;
  $("obs-session-id").textContent = machine.sessionId;
  const primaryId = store.primarySessionByParticipant[machine.participantCode];
  $("obs-session-role").textContent =
    primaryId === machine.sessionId ? "Birincil Oturum (Primary)" : "Tekrar Oturumu (İzole)";
  const obsStateEl = $("obs-session-state");
  obsStateEl.textContent = `${formatSessionStateLabel(machine.state)} (${machine.state})`;
  obsStateEl.dataset.sessionState = machine.state;
  $("obs-provenance-label").textContent = machine.evidenceProvenance;
  $("obs-provenance-lock").textContent = machine.provenanceLocked ? "Kilitli (Değiştirilemez)" : "Açık (Onay Öncesi)";

  const provSel = $("obs-provenance-select");
  provSel.value = machine.evidenceProvenance;
  provSel.disabled = machine.provenanceLocked;

  const isRunningActive = machine.state === SESSION_STATES.IN_PROGRESS && machine.activeTaskId && machine.taskStates[machine.activeTaskId] === TASK_STATES.ACTIVE;
  const allDone = machine.taskOrder.every(
    (id) => machine.taskStates[id] === TASK_STATES.RECORDED || machine.taskStates[id] === TASK_STATES.SKIPPED
  );

  $("btn-obs-pause-task").disabled = !isRunningActive;
  $("btn-obs-resume-task").disabled = machine.state !== SESSION_STATES.TASK_PAUSED;
  $("btn-obs-complete-session").disabled = !(machine.state === SESSION_STATES.IN_PROGRESS && !machine.activeTaskId && allDone);
  $("btn-obs-withdraw").disabled =
    machine.state === SESSION_STATES.AWAITING_CONSENT ||
    machine.state === SESSION_STATES.CONSENT_DECLINED ||
    machine.state === SESSION_STATES.COMPLETED ||
    machine.state === SESSION_STATES.WITHDRAWN ||
    machine.state === SESSION_STATES.SAFETY_STOPPED;

  if (machine.activeTaskId) {
    $("eval-task-id").value = machine.activeTaskId;
  } else {
    const nextTask = machine.getNextExpectedTaskId();
    if (nextTask) $("eval-task-id").value = nextTask;
  }
  syncComprehensionAndFeedbackControls();

  // Render active session records
  const tbody = $("obs-records-table").querySelector("tbody");
  tbody.innerHTML = "";
  for (const r of machine.records) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${r.taskId}</td>
      <td>${r.taskStatus}</td>
      <td class="mono">${r.assistanceLevel}</td>
      <td>${r.unassistedCompletion ? "Evet" : "Hayır"}</td>
      <td class="mono">${r.errorCategory}</td>
      <td class="mono">${r.comprehensionScore === null ? "null" : `${r.comprehensionScore} (${r.conditionalEntailmentUnderstood})`}</td>
      <td class="mono">${r.durationMs === null ? "null" : r.durationMs}</td>
      <td class="mono">${r.evidenceProvenance}</td>
    `;
    tbody.appendChild(tr);
  }

  // Render safety events
  const sbody = $("safety-events-table").querySelector("tbody");
  sbody.innerHTML = "";
  for (const ev of store.safetyEvents) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${ev.participantCode}</td>
      <td class="mono">${ev.sessionId}</td>
      <td class="mono">${ev.eventType}</td>
      <td>${ev.severity}</td>
      <td class="mono">${ev.taskId || "-"}</td>
      <td class="mono">${ev.evidenceProvenance}</td>
    `;
    sbody.appendChild(tr);
  }

  // Render participant delete dropdown
  const delSelect = $("delete-participant-select");
  const participantSet = new Set([
    ...store.records.map((r) => r.participantCode),
    ...store.sessions.map((s) => s.participantCode)
  ]);
  const participants = [...participantSet].sort();
  delSelect.innerHTML = "";
  if (participants.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "— Kayıtlı katılımcı yok —";
    delSelect.appendChild(opt);
  } else {
    for (const p of participants) {
      const opt = document.createElement("option");
      opt.value = p;
      opt.textContent = p;
      delSelect.appendChild(opt);
    }
  }
}

function renderDashboard() {
  if (!activeProtocol || !store) return;
  const analysis = analyzePilotEvaluationDataset(store.records, activeProtocol, {
    safetyEvents: store.safetyEvents,
    sessions: store.sessions,
    primarySessionByParticipant: store.primarySessionByParticipant
  });
  const verdictInfo = computeHumanPilotVerdict(analysis);
  const verdictBanner = $("dashboard-verdict-banner");

  if (!analysis.valid || !analysis.human) {
    verdictBanner.className = "alert error";
    verdictBanner.textContent = `Veri Kümesi Geçersiz (${verdictInfo.verdict}): ${(analysis.errors || []).join(" | ")}`;
    $("dashboard-cards").innerHTML = "";
    $("dashboard-accounting").innerHTML = "";
    $("dashboard-gates").innerHTML = "";
    $("dashboard-json-summary").textContent = JSON.stringify({ verdictInfo, analysis }, null, 2);
    return;
  }

  const h = analysis.human;
  const humanSessions = store.sessions.filter((s) => s.evidenceProvenance === "human_participant");
  const simSessions = store.sessions.filter((s) => s.evidenceProvenance !== "human_participant");
  const consentedHumanCount = new Set(humanSessions.filter((s) => s.explicitConsent).map((s) => s.participantCode)).size;
  const completedHumanSessions = humanSessions.filter((s) => s.state === SESSION_STATES.COMPLETED).length;
  const withdrawnHumanCount = new Set(humanSessions.filter((s) => s.state === SESSION_STATES.WITHDRAWN).map((s) => s.participantCode)).size;

  const verdictLabelMap = {
    NOT_CONDUCTED: "Henüz Gerçek İnsan Pilotu Yürütülmedi (NOT_CONDUCTED)",
    IN_PROGRESS_INSUFFICIENT_SAMPLE: "Devam Ediyor — Yetersiz Örneklem (IN_PROGRESS_INSUFFICIENT_SAMPLE)",
    PILOT_GATES_FAILED: "Ön Kabul Kriterleri Başarısız (PILOT_GATES_FAILED)",
    EXPLORATORY_PILOT_PASSED: "Keşif Amaçlı Ön Kapılar Karşılandı (EXPLORATORY_PILOT_PASSED)"
  };

  verdictBanner.className =
    verdictInfo.verdict === "PILOT_GATES_FAILED"
      ? "alert error"
      : verdictInfo.verdict === "EXPLORATORY_PILOT_PASSED"
      ? "alert success"
      : "alert info";
  verdictBanner.textContent = `İnsan Pilotu Kararı: ${verdictLabelMap[verdictInfo.verdict] || verdictInfo.verdict}`;

  const kpiCards = [
    {
      label: "Kritik Görev Değerlendirilebilir İnsan",
      value: String(h.criticalTasksParticipantCompletion.denominator)
    },
    {
      label: "Kritik Görev Yardımsız Tamamlama",
      value:
        h.criticalTasksParticipantCompletion.rate === null
          ? "Değerlendirilmedi (null)"
          : `%${Math.round(h.criticalTasksParticipantCompletion.rate * 100)}`
    },
    {
      label: "Kavrayış Değerlendirilebilir İnsan",
      value: String(h.conditionalEntailmentParticipantComprehension.denominator)
    },
    {
      label: "Koşullu Çıkarım Anlama Oranı",
      value:
        h.conditionalEntailmentParticipantComprehension.rate === null
          ? "Değerlendirilmedi (null)"
          : `%${Math.round(h.conditionalEntailmentParticipantComprehension.rate * 100)}`
    },
    {
      label: "Güvenlik Olayları (Gizlilik / Veri / Hata / Replay)",
      value: `${h.privacyIncidentCount} / ${h.dataLossEventCount} / ${h.unhandledAppErrorCount} / ${h.proofReplayMismatchCount}`
    }
  ];

  const acct = h.participantAccounting || {};
  const accountingCards = [
    { label: "Onay Vermiş İnsan Katılımcı", value: String(Math.max(consentedHumanCount, acct.enrolledParticipants || 0)) },
    { label: "Gözlemlenen İnsan Katılımcı", value: String(acct.observedParticipants ?? h.participantCount) },
    { label: "Tamamlanan İnsan Oturumu", value: String(Math.max(completedHumanSessions, acct.completedParticipants || 0)) },
    { label: "Çekilen İnsan Katılımcı", value: String(Math.max(withdrawnHumanCount, acct.withdrawnParticipants || 0)) },
    { label: "Görevsiz Rızalı / Eksik İnsan", value: `${acct.consentedWithoutTasksParticipants || 0} / ${acct.incompleteParticipants || 0}` },
    { label: "Eksik Görev Sayısı (İnsan)", value: String(h.missingTaskCount || 0) },
    { label: "Tekrar Oturumu (İzole)", value: String(h.repeatedSessionSummary.repeatedSessionCount) },
    {
      label: "Simülasyon Oturum / Katılımcı (Ayrı)",
      value: `${simSessions.length} oturum / ${analysis.syntheticOrSimulated.participantCount} katılımcı`
    }
  ];

  const renderCards = (containerId, list) => {
    const wrap = $(containerId);
    wrap.innerHTML = "";
    for (const c of list) {
      const div = document.createElement("div");
      div.className = "kpi-card";
      div.innerHTML = `<div class="kpi-label">${c.label}</div><div class="kpi-value">${c.value}</div>`;
      wrap.appendChild(div);
    }
  };
  renderCards("dashboard-cards", kpiCards);
  renderCards("dashboard-accounting", accountingCards);

  const gatesWrap = $("dashboard-gates");
  gatesWrap.innerHTML = "";
  const isInsufficientSampleState =
    verdictInfo.verdict === "NOT_CONDUCTED" || verdictInfo.verdict === "IN_PROGRESS_INSUFFICIENT_SAMPLE";
  for (const [k, v] of Object.entries(h.acceptanceGates || {})) {
    const isSampleNeutral = SAMPLE_SUFFICIENCY_GATES.has(k) && v === false && isInsufficientSampleState;
    const isPass = v === true || v === "PASS" || v === "EXPLORATORY_PILOT_GATES_MET";
    const isFail = !isSampleNeutral && (v === false || v === "FAIL");
    const pill = document.createElement("span");
    pill.dataset.gateKey = k;
    pill.dataset.gateRaw = String(v);
    if (isSampleNeutral) {
      const neutralText =
        verdictInfo.verdict === "NOT_CONDUCTED"
          ? "○ Henüz veri yok / Örneklem bekleniyor"
          : "○ Örneklem henüz tamamlanmadı";
      pill.className = "gate-pill gate-neutral";
      pill.dataset.gateStatus = "neutral";
      pill.textContent = `${GATE_LABELS_TR[k] || k}: ${neutralText} (${String(v)})`;
    } else {
      const sym = isPass ? "✓ GEÇTİ" : isFail ? "✕ BAŞARISIZ" : "○ BEKLİYOR";
      pill.className = `gate-pill ${isPass ? "gate-pass" : isFail ? "gate-fail" : "gate-pending"}`;
      pill.dataset.gateStatus = isPass ? "pass" : isFail ? "fail" : "pending";
      pill.textContent = `${GATE_LABELS_TR[k] || k}: ${sym} (${String(v)})`;
    }
    gatesWrap.appendChild(pill);
  }

  $("dashboard-json-summary").textContent = JSON.stringify(
    { humanVerdict: verdictInfo.verdict, verdictInfo, analysis },
    null,
    2
  );
}

function renderAll() {
  renderTopbar();
  renderParticipantView();
  renderObserverView();
  renderDashboard();
}

function switchMainMode(mode) {
  if (mode === "observer" && !observerUnlocked) {
    $("observer-gate-modal").classList.remove("hidden");
    return;
  }
  const isParticipant = mode === "participant";
  $("participant-view").classList.toggle("hidden", !isParticipant);
  $("observer-view").classList.toggle("hidden", isParticipant);
  $("btn-mode-participant").classList.toggle("active", isParticipant);
  $("btn-mode-participant").setAttribute("aria-pressed", String(isParticipant));
  $("btn-mode-observer").classList.toggle("active", !isParticipant);
  $("btn-mode-observer").setAttribute("aria-pressed", String(!isParticipant));
  renderAll();
}

function openHumanActivationModal() {
  $("human-activation-meta").innerHTML = `
    <div><span class="label-muted">Aktif Protokol:</span> <strong class="mono">${activeProtocol.protocolId}@${activeProtocol.version}</strong></div>
    <div><span class="label-muted">Protokol SHA-256:</span> <strong class="mono">${activeProtocol.fingerprint.slice(0, 14)}…</strong></div>
    <div><span class="label-muted">SDK Sürümü:</span> <strong class="mono">${activeProtocol.sdkVersion}</strong></div>
    <div><span class="label-muted">Uzak CI Durumu:</span> <strong class="mono">PENDING_NEW_VERIFICATION</strong></div>
  `;
  $("chk-human-not-dev").checked = false;
  $("chk-human-checklist").checked = false;
  $("chk-human-ci-ack").checked = false;
  $("btn-confirm-human-activation").disabled = true;
  $("human-pilot-activation-modal").classList.remove("hidden");
}

function loadIsolatedSyntheticDemo() {
  const demoCode = "SIM-01";
  const alloc = store.allocateSession(demoCode);
  let fakeNow = 1000;
  const demoMachine = new ExperimentSessionMachine({
    protocol: activeProtocol,
    participantCode: demoCode,
    sessionId: alloc.sessionId,
    sequenceNumber: alloc.sequenceNumber,
    isPrimarySession: alloc.isPrimarySession,
    evidenceProvenance: "simulated_run",
    appVersion: activeProtocol.appVersion || "7.0.0",
    clockFn: () => fakeNow
  });
  demoMachine.grantConsent({ freeTextFeedbackConsent: false });
  for (const t of activeProtocol.tasks) {
    demoMachine.startTask(t.taskId, fakeNow);
    fakeNow += 12000;
    demoMachine.finishTaskForReview(fakeNow);
    demoMachine.recordTaskOutcome(
      {
        taskId: t.taskId,
        taskStatus: "completed",
        assistanceLevel: "L0_none",
        errorCategory: "none",
        comprehensionScore: t.comprehensionTask ? 2 : null
      },
      validateEvaluationRecord,
      fakeNow
    );
  }
  demoMachine.completeSession();
  store.commitSession(demoMachine);
  const demoSaved = persistStore();
  if (demoSaved) {
    showAlert(
      "İzole sentetik doğrulama kaydı (simulated_run) kalıcı olarak yüklendi. Gerçek insan pilotu metriklerinden tamamen ayrıdır.",
      "info"
    );
  } else {
    showAlert(
      "Sentetik kayıt yalnızca bellek içinde yüklendi; yerel depolamaya yazılamadı (disk kaydı oluşmadı).",
      "error"
    );
  }
  renderAll();
}

function downloadJsonFile(filename, jsonText) {
  const blob = new Blob([jsonText], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function init() {
  if (window.__INLINE_ACTIVE_PROTOCOL__) {
    activeProtocol = window.__INLINE_ACTIVE_PROTOCOL__;
  } else {
    const res = await fetch("./vendor/eval/active-protocol.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Aktif protokol yüklenemedi (HTTP ${res.status})`);
    }
    activeProtocol = await res.json();
  }

  store = new ResearchConsoleStore(activeProtocol);
  loadPersistedStore();

  // Populate task selectors from verified protocol with Turkish labels
  const evalTaskSel = $("eval-task-id");
  const safetyTaskSel = $("safety-task-id");
  for (const t of activeProtocol.tasks) {
    const trInfo = PARTICIPANT_TASKS_TR[t.taskId] || { title: t.title };
    const opt1 = document.createElement("option");
    opt1.value = t.taskId;
    opt1.textContent = `${trInfo.title} (${t.taskId})`;
    evalTaskSel.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = t.taskId;
    opt2.textContent = `${trInfo.title} (${t.taskId})`;
    safetyTaskSel.appendChild(opt2);
  }

  // Safe default: ALWAYS start in simulated_run
  startNewSession({ evidenceProvenance: "simulated_run", resetWorkbench: false });

  // Re-sync workbench lock once iframe loads
  const wbFrame = $("workbench-iframe");
  if (wbFrame && wbFrame.tagName === "IFRAME") {
    wbFrame.addEventListener("load", () => {
      syncWorkbenchLock();
    });
  }

  // Multi-tab concurrency listener
  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY) {
      showStorageError(
        "Eşzamanlı Sekme Değişikliği Algılandı",
        "Başka bir sekme yerel deney deposunu değiştirdi. Veri tutarsızlığını önlemek için mevcut veriyi dışa aktarın ve sayfayı yenileyin."
      );
    }
  });

  // Storage recovery buttons
  $("btn-storage-emergency-export").addEventListener("click", () => {
    const text = corruptStorageRaw || JSON.stringify(store.exportBundle(), null, 2);
    $("bundle-json-box").value = text;
    downloadJsonFile(`sade-research-recovery-${activeProtocol.version}.participant-export.json`, text);
    showAlert("Kurtarma JSON yedeği indirildi.", "info");
  });
  $("btn-storage-retry").addEventListener("click", () => {
    if (persistStore()) {
      showAlert("Yerel depolama bağlantısı başarıyla doğrulandı.", "success");
      renderAll();
    }
  });

  // Mode switching
  $("btn-mode-participant").addEventListener("click", () => switchMainMode("participant"));
  $("btn-mode-observer").addEventListener("click", () => switchMainMode("observer"));
  $("btn-confirm-observer-gate").addEventListener("click", () => {
    observerUnlocked = true;
    $("observer-gate-modal").classList.add("hidden");
    switchMainMode("observer");
  });
  $("btn-cancel-observer-gate").addEventListener("click", () => {
    $("observer-gate-modal").classList.add("hidden");
  });

  // Human Pilot Activation Modal (P0)
  const syncHumanActivationBtn = () => {
    $("btn-confirm-human-activation").disabled = !(
      $("chk-human-not-dev").checked &&
      $("chk-human-checklist").checked &&
      $("chk-human-ci-ack").checked
    );
  };
  $("chk-human-not-dev").addEventListener("change", syncHumanActivationBtn);
  $("chk-human-checklist").addEventListener("change", syncHumanActivationBtn);
  $("chk-human-ci-ack").addEventListener("change", syncHumanActivationBtn);

  $("btn-obs-activate-human").addEventListener("click", () => {
    if (!storageHealthy) {
      showAlert("Yerel depolama hatası giderilmeden gerçek insan pilotu başlatılamaz.", "error");
      return;
    }
    openHumanActivationModal();
  });

  $("btn-cancel-human-activation").addEventListener("click", () => {
    $("human-pilot-activation-modal").classList.add("hidden");
    $("obs-provenance-select").value = machine.evidenceProvenance;
  });

  $("btn-confirm-human-activation").addEventListener("click", () => {
    humanPilotActivated = true;
    $("human-pilot-activation-modal").classList.add("hidden");
    startNewSession({ evidenceProvenance: "human_participant", resetWorkbench: true });
    showAlert(
      `Gerçek insan pilotu oturumu başlatıldı (${machine.participantCode} / ${machine.sessionId}). Onay verildikten sonra kanıt türü kilitlenecektir.`,
      "success"
    );
  });

  // Observer subtabs
  for (const btn of document.querySelectorAll(".subtab")) {
    btn.addEventListener("click", () => {
      const target = btn.dataset.subtab;
      for (const b of document.querySelectorAll(".subtab")) {
        const active = b.dataset.subtab === target;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      }
      for (const panel of document.querySelectorAll(".subtab-panel")) {
        panel.classList.toggle("hidden", panel.id !== target);
      }
      if (target === "obs-tab-dashboard") renderDashboard();
    });
  }

  // Consent events
  $("consent-explicit").addEventListener("change", () => {
    $("btn-grant-consent").disabled = !$("consent-explicit").checked;
  });

  $("btn-regen-code").addEventListener("click", () => {
    if (machine.state !== SESSION_STATES.AWAITING_CONSENT) return;
    startNewSession({ evidenceProvenance: machine.evidenceProvenance, resetWorkbench: true });
  });

  $("btn-grant-consent").addEventListener("click", () => {
    clearAlert();
    if (!storageHealthy && machine.evidenceProvenance === "human_participant") {
      showAlert("Yerel depolama güvenilir olmadığı için gerçek insan pilotu oturumu başlatılamaz.", "error");
      return;
    }
    machine.grantConsent({ freeTextFeedbackConsent: $("consent-freetext").checked });
    store.commitSession(machine);
    if (!persistStore()) {
      showAlert(
        "Katılımcı rızası yalnızca bellek içinde kaydedildi; yerel depolamaya yazılamadı. Yeni insan ölçümlerine devam etmeden JSON yedeği alın.",
        "error"
      );
    }
    renderAll();
  });

  $("btn-decline-consent").addEventListener("click", () => {
    clearAlert();
    machine.declineConsent();
    renderAll();
  });

  // Participant task actions
  $("btn-participant-start-task").addEventListener("click", () => {
    clearAlert();
    const nextTaskId = machine.getNextExpectedTaskId();
    if (!nextTaskId) return;
    try {
      machine.startTask(nextTaskId);
      $("participant-review-note").classList.add("hidden");
      renderAll();
    } catch (err) {
      showAlert(`Görev başlatılamadı: ${err.message}`, "error");
    }
  });

  $("btn-participant-ready-review").addEventListener("click", () => {
    clearAlert();
    try {
      const info = machine.finishTaskForReview();
      showAlert(`Görev sayacı durduruldu (${formatTimer(info.frozenDurationMs)}). Gözlemci değerlendirmesi bekleniyor.`, "info");
      renderAll();
    } catch (err) {
      showAlert(err.message, "error");
    }
  });

  $("btn-withdraw-participant").addEventListener("click", () => {
    machine.withdraw("participant_requested_withdrawal");
    store.commitSession(machine);
    if (persistStore()) {
      showAlert("Katılımcı çalışmadan çekildi. Oturum durumu kalıcı olarak WITHDRAWN işaretlendi.", "info");
    } else {
      showAlert(
        "Katılımcı çekilmesi yalnızca bellek içinde işlendi; yerel depolamaya yazılamadı. Lütfen hemen JSON yedeği alın.",
        "error"
      );
    }
    renderAll();
  });

  // Observer session controls
  $("obs-provenance-select").addEventListener("change", () => {
    const requested = $("obs-provenance-select").value;
    if (requested === "human_participant" && !humanPilotActivated) {
      $("obs-provenance-select").value = machine.evidenceProvenance;
      openHumanActivationModal();
      return;
    }
    try {
      machine.setEvidenceProvenance(requested);
      renderAll();
    } catch (err) {
      showAlert(err.message, "error");
      $("obs-provenance-select").value = machine.evidenceProvenance;
    }
  });

  $("btn-obs-new-participant").addEventListener("click", () => {
    clearAlert();
    startNewSession({ evidenceProvenance: "simulated_run", resetWorkbench: true });
    showAlert(`Yeni simülasyon oturumu hazır: ${machine.participantCode} (${machine.sessionId})`, "info");
  });

  $("btn-obs-repeat-session").addEventListener("click", () => {
    clearAlert();
    startNewSession({
      participantCode: machine.participantCode,
      evidenceProvenance: machine.evidenceProvenance,
      resetWorkbench: true
    });
    showAlert(`Tekrar oturumu başlatıldı (birincil oturum kilitli kalır): ${machine.sessionId}`, "info");
  });

  $("btn-obs-pause-task").addEventListener("click", () => {
    machine.pauseTask();
    renderAll();
  });

  $("btn-obs-resume-task").addEventListener("click", () => {
    machine.resumeTask();
    renderAll();
  });

  $("btn-obs-complete-session").addEventListener("click", () => {
    clearAlert();
    try {
      machine.completeSession();
      store.commitSession(machine);
      const saved = persistStore();
      if (saved) {
        showAlert(`Oturum tamamlandı ve kalıcı olarak kaydedildi: ${machine.sessionId}`, "success");
      } else {
        showAlert(
          `Oturum bellek içinde tamamlandı (${machine.sessionId}) ancak yerel depolamaya YAZILAMADI. Lütfen hemen JSON yedeği alın.`,
          "error"
        );
      }
      renderAll();
    } catch (err) {
      showAlert(`Oturum tamamlanamadı: ${err.message}`, "error");
    }
  });

  $("btn-obs-withdraw").addEventListener("click", () => {
    machine.withdraw("observer_recorded_withdrawal");
    store.commitSession(machine);
    if (persistStore()) {
      showAlert("Oturum katılımcı çekilmesi (WITHDRAWN) olarak kalıcı biçimde sonlandırıldı.", "info");
    } else {
      showAlert(
        "Oturum bellek içinde WITHDRAWN olarak sonlandırıldı ancak yerel depolamaya yazılamadı. Lütfen hemen JSON yedeği alın.",
        "error"
      );
    }
    renderAll();
  });

  // Evaluation form
  $("eval-task-id").addEventListener("change", syncComprehensionAndFeedbackControls);
  $("eval-comprehension").addEventListener("change", syncComprehensionAndFeedbackControls);

  $("obs-eval-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    clearAlert();
    if (!storageHealthy && machine.evidenceProvenance === "human_participant") {
      showAlert("Yerel depolama hatası nedeniyle yeni gerçek insan pilotu kaydı engellendi.", "error");
      return;
    }

    const taskId = $("eval-task-id").value;
    const taskStatus = $("eval-task-status").value;
    const assistanceLevel = $("eval-assistance").value;
    const errorCategory = $("eval-error-cat").value;
    if (!taskStatus || !assistanceLevel || !errorCategory) {
      showAlert("Lütfen görev durumu, yardım düzeyi ve hata kategorisini açıkça seçin.", "error");
      return;
    }

    const durationRaw = $("eval-duration-ms").value.trim();
    const durationMs = durationRaw === "" ? undefined : Number(durationRaw);
    const manualDurationOverrideReason = $("eval-duration-reason").value.trim() || null;
    const compRaw = $("eval-comprehension").value;
    const comprehensionScore = compRaw === "" ? null : Number(compRaw);
    const feedbackRaw = $("eval-feedback").value.trim();
    const structuredFeedback =
      machine.freeTextFeedbackConsent && feedbackRaw
        ? { clarityTag: "partially_clear", frictionCategory: "other", shortNote: feedbackRaw.slice(0, 280) }
        : null;

    try {
      machine.recordTaskOutcome(
        {
          taskId,
          taskStatus,
          assistanceLevel,
          errorCategory,
          comprehensionScore,
          structuredFeedback,
          durationMs,
          manualDurationOverrideReason
        },
        validateEvaluationRecord
      );
      store.commitSession(machine);
      const saved = persistStore();
      resetEvalForm();
      if (saved) {
        showAlert(`${taskId} şema doğrulamasından geçerek kalıcı olarak kaydedildi.`, "success");
      } else {
        showAlert(
          `${taskId} yalnızca bellek içinde kaydedildi; yerel depolamaya YAZILAMADI. Yeni ölçüm yapmadan hemen JSON yedeği alın.`,
          "error"
        );
      }
      renderAll();
    } catch (err) {
      showAlert(`Kayıt reddedildi: ${err.message}`, "error");
    }
  });

  // Safety event form
  $("safety-event-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    clearAlert();
    try {
      const { event } = machine.triggerSafetyStop(
        {
          eventType: $("safety-event-type").value,
          severity: $("safety-severity").value,
          taskId: $("safety-task-id").value || null
        },
        validateSafetyEvent
      );
      store.commitSession(machine);
      const saved = persistStore();
      showAlert(
        saved
          ? `Güvenlik olayı (${event.eventType}) kalıcı olarak kaydedildi; oturum SAFETY_STOPPED durumuna alındı.`
          : `Güvenlik olayı (${event.eventType}) bellek içinde kaydedildi ancak yerel depolamaya YAZILAMADI; hemen JSON yedeği alın.`,
        "error"
      );
      renderAll();
    } catch (err) {
      showAlert(`Güvenlik olayı reddedildi: ${err.message}`, "error");
    }
  });

  // Local Data Management: Export, Inspect, Safe Merge, Confirmed Replace
  $("btn-export-bundle").addEventListener("click", () => {
    const bundle = store.exportBundle();
    const jsonText = JSON.stringify(bundle, null, 2);
    $("bundle-json-box").value = jsonText;
    downloadJsonFile(`sade-research-bundle-${activeProtocol.version}.participant-export.json`, jsonText);
    showAlert("Doğrulanmış yerel JSON paketi (v2.0.0) dışa aktarıldı.", "success");
  });

  $("btn-inspect-bundle").addEventListener("click", () => {
    clearAlert();
    const previewBox = $("import-preview-box");
    try {
      const parsed = JSON.parse($("bundle-json-box").value);
      const info = store.inspectBundle(parsed, validateEvaluationDataset);
      previewBox.classList.remove("hidden");
      if (!info.valid) {
        previewBox.textContent = `Paket Geçersiz: ${info.errors.join(" | ")}`;
      } else {
        const s = info.summary;
        previewBox.textContent =
          `Paket Geçerli (v${s.bundleSchemaVersion}) · Mevcut: ${s.existingRecords} kayıt / ${s.existingSafetyEvents} güvenlik olayı · ` +
          `Gelen: ${s.incomingRecords} kayıt (${s.newRecordCount} yeni, ${s.identicalRecordCount} özdeş) / ${s.incomingSafetyEvents} güvenlik olayı · ` +
          `Çakışma: ${info.conflicts.hasConflicts ? "VAR (Birleştirme engellenir)" : "Yok"}`;
      }
    } catch (err) {
      previewBox.classList.remove("hidden");
      previewBox.textContent = `JSON ayrıştırma hatası: ${err.message}`;
    }
  });

  $("btn-import-bundle").addEventListener("click", () => {
    clearAlert();
    try {
      const parsed = JSON.parse($("bundle-json-box").value);
      const resInfo = store.mergeBundle(parsed, validateEvaluationDataset);
      const saved = persistStore();
      if (saved) {
        showAlert(
          `Çakışmasız birleştirme tamamlandı ve kalıcı olarak kaydedildi (+${resInfo.addedRecords} yeni kayıt, +${resInfo.addedSafetyEvents} yeni güvenlik olayı).`,
          "success"
        );
      } else {
        showAlert(
          `Birleştirme yalnızca bellek içinde uygulandı (+${resInfo.addedRecords} kayıt) ancak yerel depolamaya YAZILAMADI. Kalıcı kayıt başarısız; hemen JSON yedeği alın.`,
          "error"
        );
      }
      renderAll();
    } catch (err) {
      showAlert(`Birleştirme reddedildi (mevcut veriler korundu): ${err.message}`, "error");
    }
  });

  $("confirm-replace-bundle").addEventListener("change", () => {
    $("btn-replace-bundle").disabled = !$("confirm-replace-bundle").checked;
  });

  $("btn-replace-bundle").addEventListener("click", () => {
    clearAlert();
    if (!$("confirm-replace-bundle").checked) return;
    try {
      const parsed = JSON.parse($("bundle-json-box").value);
      const resInfo = store.replaceBundle(parsed, validateEvaluationDataset, { explicitReplaceConfirmed: true });
      const saved = persistStore();
      $("confirm-replace-bundle").checked = false;
      $("btn-replace-bundle").disabled = true;
      if (saved) {
        showAlert(
          `Yedekten geri yükleme tamamlandı ve kalıcı olarak kaydedildi (${resInfo.importedRecords} kayıt, ${resInfo.importedSafetyEvents} güvenlik olayı).`,
          "success"
        );
      } else {
        showAlert(
          `Yedekten geri yükleme yalnızca bellek içinde uygulandı (${resInfo.importedRecords} kayıt) ancak yerel depolamaya YAZILAMADI. Kalıcı kayıt başarısız; hemen JSON yedeği alın.`,
          "error"
        );
      }
      renderAll();
    } catch (err) {
      showAlert(`Geri yükleme reddedildi (mevcut veriler korundu): ${err.message}`, "error");
    }
  });

  // Delete & Reset with explicit confirmation gate
  $("confirm-delete-action").addEventListener("change", () => {
    const ok = $("confirm-delete-action").checked;
    $("btn-delete-participant").disabled = !ok;
    $("btn-reset-all").disabled = !ok;
  });

  $("btn-delete-participant").addEventListener("click", () => {
    const code = $("delete-participant-select").value;
    if (!code || !$("confirm-delete-action").checked) return;
    const res = store.deleteParticipant(code, { preserveSafetyEvents: true, activeMachine: machine });
    const saved = persistStore();
    $("confirm-delete-action").checked = false;
    $("btn-delete-participant").disabled = true;
    $("btn-reset-all").disabled = true;
    if (machine.participantCode === code) {
      startNewSession({ evidenceProvenance: "simulated_run", resetWorkbench: true });
    }
    if (saved) {
      showAlert(
        `${code} katılımcısına ait ${res.removedRecords} görev ve ${res.removedSessions} oturum kaydı kalıcı olarak silindi (korunan güvenlik olayı: ${res.preservedSafetyEvents}).`,
        "info"
      );
    } else {
      showAlert(
        `${code} bellek içinden silindi ancak silme işlemi yerel depolamaya YAZILAMADI. Sayfa yenilenirse eski depolama kaydı geri dönebilir.`,
        "error"
      );
    }
    renderAll();
  });

  $("btn-reset-all").addEventListener("click", () => {
    if (!$("confirm-delete-action").checked) return;
    store.resetAll({ activeMachine: machine, newStudySeries: true });
    let storageCleared = true;
    try {
      getStorageApi().removeItem(STORAGE_KEY);
      lastKnownStorageRevision = 0;
      corruptStorageRaw = null;
      clearStorageError();
    } catch (err) {
      storageCleared = false;
      showStorageError("Sıfırlama Depolama Hatası", err.message);
    }
    humanPilotActivated = false;
    $("confirm-delete-action").checked = false;
    $("btn-delete-participant").disabled = true;
    $("btn-reset-all").disabled = true;
    startNewSession({ evidenceProvenance: "simulated_run", resetWorkbench: true });
    if (storageCleared) {
      showAlert("Tüm yerel deney verileri kalıcı olarak temizlendi ve yeni deney serisi simülasyon modunda başlatıldı.", "info");
    } else {
      showAlert("Bellek içi veriler temizlendi ancak yerel depolama kaydı silinemedi; tarayıcı depolamasını kontrol edin.", "error");
    }
  });

  $("btn-load-synthetic-demo").addEventListener("click", loadIsolatedSyntheticDemo);
  $("btn-refresh-dashboard").addEventListener("click", renderDashboard);

  // Live monotonic timer tick (stops automatically when paused or frozen for review)
  setInterval(() => {
    if (machine && machine.activeTaskId && machine.taskStates[machine.activeTaskId] === TASK_STATES.ACTIVE) {
      $("active-task-timer").textContent = formatTimer(machine.getElapsedMs());
    }
  }, 250);

  // Read-only diagnostic hook for automated Chromium E2E verification
  window.__SADE_RESEARCH_CONSOLE__ = {
    getState: () => ({
      sessionState: machine?.state,
      taskStates: machine ? { ...machine.taskStates } : {},
      activeTaskId: machine?.activeTaskId,
      workbenchUnlocked: machine?.isWorkbenchUnlocked() ?? false,
      participantCode: machine?.participantCode,
      sessionId: machine?.sessionId,
      evidenceProvenance: machine?.evidenceProvenance,
      provenanceLocked: machine?.provenanceLocked ?? false,
      humanPilotActivated,
      protocolVersion: activeProtocol?.version,
      protocolFingerprint: activeProtocol?.fingerprint,
      recordCount: store?.records.length ?? 0,
      sessionCount: store?.sessions.length ?? 0,
      safetyEventCount: store?.safetyEvents.length ?? 0,
      storageHealthy
    }),
    exportBundle: () => store?.exportBundle(),
    persistNow: () => persistStore(),
    getComputedVerdict: () => {
      if (!activeProtocol || !store) return null;
      const analysis = analyzePilotEvaluationDataset(store.records, activeProtocol, {
        safetyEvents: store.safetyEvents,
        sessions: store.sessions,
        primarySessionByParticipant: store.primarySessionByParticipant
      });
      return { verdictInfo: computeHumanPilotVerdict(analysis), analysis };
    }
  };
}

init().catch((err) => {
  showAlert(`Konsol başlatma hatası: ${err.message}`, "error");
});
