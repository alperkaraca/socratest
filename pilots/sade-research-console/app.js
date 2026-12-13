/**
 * SADE Research Console — Frontend Controller (Phase 5G.2)
 *
 * Strictly reuses:
 *   - `./vendor/eval/eval-engine.js` (bundled directly from evaluation/protocols/human-pilot-schema.mjs + pilot-analytics.mjs)
 *   - `./vendor/eval/active-protocol.json` (fail-closed manifest-verified active Track A 1.1.0 protocol)
 *   - `./session-machine.mjs` (ExperimentSessionMachine & ResearchConsoleStore)
 *
 * Zero external network calls, zero telemetry, zero duplicated statistical logic.
 */

import {
  validateEvaluationRecord,
  validateEvaluationDataset,
  validateSafetyEvent,
  analyzePilotEvaluationDataset
} from "./vendor/eval/eval-engine.js";
import {
  SESSION_STATES,
  ExperimentSessionMachine,
  ResearchConsoleStore,
  generateParticipantCode
} from "./session-machine.mjs";

const STORAGE_KEY = "sade_research_console_store_v1";

/**
 * Non-leading Turkish participant task prompts for Track A 1.1.0.
 * Strictly NO expected answers, NO rubric spoilers, NO auto-solve cues.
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

let activeProtocol = null;
let store = null;
let machine = null;
let participantCounter = 1;
let observerUnlocked = false;
let timerInterval = null;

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

function formatTimer(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function persistStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store.exportBundle()));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

function loadPersistedStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    store.importBundle(parsed, validateEvaluationDataset);
  } catch {
    // Start clean if persisted bundle is incompatible with active protocol
  }
}

function startNewSession({ participantCode = null, evidenceProvenance = null } = {}) {
  const prov = evidenceProvenance || $("obs-provenance-select").value || "human_participant";
  const code = participantCode || generateParticipantCode(participantCounter++);
  const alloc = store.allocateSession(code);

  machine = new ExperimentSessionMachine({
    protocol: activeProtocol,
    participantCode: code,
    sessionId: alloc.sessionId,
    evidenceProvenance: prov,
    appVersion: activeProtocol.appVersion || "7.0.0"
  });

  $("consent-explicit").checked = false;
  $("consent-freetext").checked = false;
  $("btn-grant-consent").disabled = true;
  $("participant-review-note").classList.add("hidden");
  resetEvalForm();
  renderAll();
}

function resetEvalForm() {
  $("eval-task-status").value = "";
  $("eval-assistance").value = "";
  $("eval-error-cat").value = "";
  $("eval-duration-ms").value = "";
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
    fb.placeholder = "Kişisel kimlik bilgisi içermeyen gözlem notu (isteğe bağlı, en fazla 500 karakter)";
  } else {
    fb.disabled = true;
    fb.value = "";
    fb.placeholder = "Katılımcı serbest metin onayı vermediği için kilitlidir.";
  }
}

function getNextPendingTask() {
  if (!activeProtocol || !machine) return null;
  return activeProtocol.tasks.find((t) => !machine.completedTaskIds.has(t.taskId)) || null;
}

function renderTopbar() {
  if (!activeProtocol || !machine) return;
  $("badge-protocol").textContent = `${activeProtocol.protocolId}@${activeProtocol.version} · ${activeProtocol.fingerprint.slice(0, 10)}`;
  $("badge-session-state").textContent = machine.state;
  $("badge-provenance").textContent = machine.evidenceProvenance;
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
      CONSENT_DECLINED: "Katılım onayı verilmediği için hiçbir deney verisi kaydedilmemiştir.",
      WITHDRAWN: "İsteğiniz üzerine çalışma durduruldu. Ek veri toplanmayacaktır.",
      SAFETY_STOPPED: `Güvenlik olayı (${machine.stopReason || "safety_stop"}) nedeniyle oturum durduruldu ve normal tamamlanmadan ayrı olarak işaretlendi.`,
      COMPLETED: "Katılımınız için teşekkür ederiz. Tüm veriler yalnızca bu bilgisayarda yerel olarak tutulmaktadır."
    };
    $("terminal-title").textContent = titles[state] || "Oturum Sonlandı";
    $("terminal-message").textContent = msgs[state] || "";
  }

  // Render 6-task checklist
  const completedCount = machine.completedTaskIds.size;
  const totalTasks = activeProtocol.tasks.length;
  $("participant-progress-text").textContent = `${completedCount} / ${totalTasks} görev kaydedildi`;
  $("participant-progress-fill").style.width = `${Math.round((completedCount / totalTasks) * 100)}%`;

  const list = $("participant-task-steps");
  list.innerHTML = "";
  for (const t of activeProtocol.tasks) {
    const li = document.createElement("li");
    li.className = "task-step-item";
    if (machine.completedTaskIds.has(t.taskId)) li.classList.add("done");
    if (machine.activeTaskId === t.taskId) li.classList.add("active");

    const nameSpan = document.createElement("span");
    nameSpan.textContent = t.taskId;
    const statusSpan = document.createElement("span");
    statusSpan.className = "mono";
    statusSpan.textContent = machine.completedTaskIds.has(t.taskId)
      ? "Kaydedildi"
      : machine.activeTaskId === t.taskId
      ? "Aktif"
      : "Bekliyor";
    li.append(nameSpan, statusSpan);
    list.appendChild(li);
  }

  const activeTask = activeProtocol.tasks.find((t) => t.taskId === machine.activeTaskId);
  const nextTask = getNextPendingTask();

  if (activeTask) {
    $("active-task-id-badge").textContent = activeTask.taskId;
    $("active-task-title").textContent = activeTask.title;
    $("active-task-prompt").textContent = PARTICIPANT_TASK_PROMPTS[activeTask.taskId] || "";
    $("active-task-timer").textContent = formatTimer(machine.getElapsedMs());
    $("btn-participant-start-task").disabled = true;
    $("btn-participant-ready-review").disabled = false;
  } else if (nextTask) {
    $("active-task-id-badge").textContent = nextTask.taskId;
    $("active-task-title").textContent = `Sıradaki Görev: ${nextTask.taskId}`;
    $("active-task-prompt").textContent = PARTICIPANT_TASK_PROMPTS[nextTask.taskId] || "";
    $("active-task-timer").textContent = "00:00";
    $("btn-participant-start-task").disabled = false;
    $("btn-participant-ready-review").disabled = true;
  } else {
    $("active-task-id-badge").textContent = "Tümü Kaydedildi";
    $("active-task-title").textContent = "Tüm görevler değerlendirildi";
    $("active-task-prompt").textContent = "Gözlemci oturumu tamamlayabilir.";
    $("active-task-timer").textContent = "00:00";
    $("btn-participant-start-task").disabled = true;
    $("btn-participant-ready-review").disabled = true;
  }
}

function renderObserverView() {
  if (!machine) return;
  $("obs-participant-code").textContent = machine.participantCode;
  $("obs-session-id").textContent = machine.sessionId;
  const primaryId = store.primarySessionByParticipant[machine.participantCode];
  $("obs-session-role").textContent =
    primaryId === machine.sessionId ? "Birincil Oturum (Primary)" : "Tekrar Oturumu (İzole)";
  $("obs-session-state").textContent = machine.state;
  $("obs-provenance-select").value = machine.evidenceProvenance;

  $("btn-obs-pause-task").disabled = machine.state !== SESSION_STATES.IN_PROGRESS || !machine.activeTaskId;
  $("btn-obs-resume-task").disabled = machine.state !== SESSION_STATES.TASK_PAUSED;
  $("btn-obs-complete-session").disabled = machine.state !== SESSION_STATES.IN_PROGRESS;
  $("btn-obs-withdraw").disabled =
    machine.state === SESSION_STATES.AWAITING_CONSENT ||
    machine.state === SESSION_STATES.CONSENT_DECLINED ||
    machine.state === SESSION_STATES.COMPLETED ||
    machine.state === SESSION_STATES.WITHDRAWN ||
    machine.state === SESSION_STATES.SAFETY_STOPPED;

  if (machine.activeTaskId) {
    $("eval-task-id").value = machine.activeTaskId;
  } else {
    const nextTask = getNextPendingTask();
    if (nextTask) $("eval-task-id").value = nextTask.taskId;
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
  const participants = [...new Set(store.records.map((r) => r.participantCode))].sort();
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
    primarySessionByParticipant: store.primarySessionByParticipant
  });
  const h = analysis.human;
  const gate = h.acceptanceGates.overallPilotGate;
  const humanVerdict =
    h.participantCount === 0 &&
    h.privacyIncidentCount === 0 &&
    h.dataLossEventCount === 0 &&
    h.unhandledAppErrorCount === 0 &&
    h.proofReplayMismatchCount === 0
      ? "NOT_CONDUCTED"
      : gate === "EXPLORATORY_PILOT_GATES_MET"
      ? "EXPLORATORY_PILOT_PASSED"
      : gate === "FAIL"
      ? "PILOT_GATES_FAILED"
      : "IN_PROGRESS_INSUFFICIENT_SAMPLE";

  const cards = [
    { label: "İnsan Pilotu Durumu", value: humanVerdict },
    {
      label: "Değerlendirilebilir İnsan Katılımcı",
      value: `${h.participantCount} (Simülasyon: ${analysis.syntheticOrSimulated.participantCount})`
    },
    {
      label: "Kritik Görev Yardımsız Tamamlama",
      value:
        h.criticalTasksParticipantCompletion.rate === null
          ? "Değerlendirilmedi (null)"
          : `${Math.round(h.criticalTasksParticipantCompletion.rate * 100)}%`
    },
    {
      label: "Koşullu Çıkarım Anlama Oranı",
      value:
        h.conditionalEntailmentParticipantComprehension.rate === null
          ? "Değerlendirilmedi (null)"
          : `${Math.round(h.conditionalEntailmentParticipantComprehension.rate * 100)}%`
    },
    {
      label: "Tekrar Oturumu (İzole)",
      value: String(h.repeatedSessionSummary.repeatedSessionCount)
    },
    {
      label: "Güvenlik Olayları (Gizlilik / Veri / Replay)",
      value: `${h.privacyIncidentCount} / ${h.dataLossEventCount} / ${h.proofReplayMismatchCount}`
    }
  ];

  const kpiWrap = $("dashboard-cards");
  kpiWrap.innerHTML = "";
  for (const c of cards) {
    const div = document.createElement("div");
    div.className = "kpi-card";
    div.innerHTML = `<div class="kpi-label">${c.label}</div><div class="kpi-value">${c.value}</div>`;
    kpiWrap.appendChild(div);
  }

  const gatesWrap = $("dashboard-gates");
  gatesWrap.innerHTML = "";
  for (const [k, v] of Object.entries(h.acceptanceGates || {})) {
    const pill = document.createElement("span");
    pill.className = `gate-pill ${v === true || v === "PASS" ? "gate-pass" : v === false || v === "FAIL" ? "gate-fail" : "gate-pending"}`;
    pill.textContent = `${k}: ${String(v)}`;
    gatesWrap.appendChild(pill);
  }

  $("dashboard-json-summary").textContent = JSON.stringify({ humanVerdict, analysis }, null, 2);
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

function loadIsolatedSyntheticDemo() {
  const demoCode = "SIM-01";
  const alloc = store.allocateSession(demoCode);
  const demoMachine = new ExperimentSessionMachine({
    protocol: activeProtocol,
    participantCode: demoCode,
    sessionId: alloc.sessionId,
    evidenceProvenance: "simulated_run",
    appVersion: activeProtocol.appVersion || "7.0.0"
  });
  demoMachine.grantConsent({ freeTextFeedbackConsent: false });
  for (const t of activeProtocol.tasks) {
    demoMachine.startTask(t.taskId);
    demoMachine.recordTaskOutcome(
      {
        taskId: t.taskId,
        taskStatus: "completed",
        assistanceLevel: "L0_none",
        errorCategory: "none",
        comprehensionScore: t.comprehensionTask ? 2 : null,
        durationMs: 12000
      },
      validateEvaluationRecord
    );
  }
  demoMachine.completeSession();
  store.commitSession(demoMachine);
  persistStore();
  showAlert(
    "İzole sentetik doğrulama kaydı (simulated_run) yüklendi. Gerçek insan pilotu metriklerinden tamamen ayrıdır.",
    "info"
  );
  renderAll();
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

  // Populate task selectors from verified protocol
  const evalTaskSel = $("eval-task-id");
  const safetyTaskSel = $("safety-task-id");
  for (const t of activeProtocol.tasks) {
    const opt1 = document.createElement("option");
    opt1.value = t.taskId;
    opt1.textContent = `${t.taskId} — ${t.title}`;
    evalTaskSel.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = t.taskId;
    opt2.textContent = t.taskId;
    safetyTaskSel.appendChild(opt2);
  }

  startNewSession({ evidenceProvenance: "human_participant" });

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
    startNewSession({ evidenceProvenance: machine.evidenceProvenance });
  });

  $("btn-grant-consent").addEventListener("click", () => {
    clearAlert();
    machine.grantConsent({ freeTextFeedbackConsent: $("consent-freetext").checked });
    store.commitSession(machine);
    persistStore();
    renderAll();
  });

  $("btn-decline-consent").addEventListener("click", () => {
    clearAlert();
    machine.declineConsent();
    renderAll();
  });

  // Participant task actions
  $("btn-participant-start-task").addEventListener("click", () => {
    const nextTask = getNextPendingTask();
    if (!nextTask) return;
    machine.startTask(nextTask.taskId);
    $("participant-review-note").classList.add("hidden");
    renderAll();
  });

  $("btn-participant-ready-review").addEventListener("click", () => {
    $("participant-review-note").classList.remove("hidden");
  });

  $("btn-withdraw-participant").addEventListener("click", () => {
    machine.withdraw("participant_requested_withdrawal");
    store.commitSession(machine);
    persistStore();
    showAlert("Katılımcı çalışmadan çekildi. Ek veri toplanmayacaktır.", "info");
    renderAll();
  });

  // Observer session controls
  $("obs-provenance-select").addEventListener("change", () => {
    if (machine.records.length > 0) {
      showAlert("Kayıt alınmış oturumun provenance etiketi değiştirilemez; yeni oturum başlatın.", "error");
      $("obs-provenance-select").value = machine.evidenceProvenance;
      return;
    }
    machine.evidenceProvenance = $("obs-provenance-select").value;
    renderTopbar();
  });

  $("btn-obs-new-participant").addEventListener("click", () => {
    clearAlert();
    startNewSession({ evidenceProvenance: $("obs-provenance-select").value });
    showAlert(`Yeni katılımcı oturumu hazır: ${machine.participantCode} (${machine.sessionId})`, "info");
  });

  $("btn-obs-repeat-session").addEventListener("click", () => {
    clearAlert();
    startNewSession({
      participantCode: machine.participantCode,
      evidenceProvenance: $("obs-provenance-select").value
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
    machine.completeSession();
    store.commitSession(machine);
    persistStore();
    showAlert(`Oturum tamamlandı: ${machine.sessionId}`, "success");
    renderAll();
  });

  $("btn-obs-withdraw").addEventListener("click", () => {
    machine.withdraw("observer_recorded_withdrawal");
    store.commitSession(machine);
    persistStore();
    showAlert("Oturum katılımcı çekilmesi (WITHDRAWN) olarak sonlandırıldı.", "info");
    renderAll();
  });

  // Evaluation form
  $("eval-task-id").addEventListener("change", syncComprehensionAndFeedbackControls);
  $("eval-comprehension").addEventListener("change", syncComprehensionAndFeedbackControls);

  $("obs-eval-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    clearAlert();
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
    const compRaw = $("eval-comprehension").value;
    const comprehensionScore = compRaw === "" ? null : Number(compRaw);
    const feedbackRaw = $("eval-feedback").value.trim();
    const structuredFeedback = machine.freeTextFeedbackConsent && feedbackRaw ? { clarityTag: "partially_clear", frictionCategory: "other", shortNote: feedbackRaw.slice(0, 280) } : null;

    try {
      machine.recordTaskOutcome(
        {
          taskId,
          taskStatus,
          assistanceLevel,
          errorCategory,
          comprehensionScore,
          structuredFeedback,
          durationMs
        },
        validateEvaluationRecord
      );
      store.commitSession(machine);
      persistStore();
      resetEvalForm();
      showAlert(`${taskId} şema doğrulamasından geçerek kaydedildi.`, "success");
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
      const event = machine.triggerSafetyStop(
        {
          eventType: $("safety-event-type").value,
          severity: $("safety-severity").value,
          taskId: $("safety-task-id").value || null
        },
        validateSafetyEvent
      );
      store.commitSession(machine);
      persistStore();
      showAlert(
        `Güvenlik olayı (${event.eventType}) kaydedildi; oturum SAFETY_STOPPED durumuna alındı.`,
        "error"
      );
      renderAll();
    } catch (err) {
      showAlert(`Güvenlik olayı reddedildi: ${err.message}`, "error");
    }
  });

  // Local Data Management
  $("btn-export-bundle").addEventListener("click", () => {
    const bundle = store.exportBundle();
    const jsonText = JSON.stringify(bundle, null, 2);
    $("bundle-json-box").value = jsonText;

    const blob = new Blob([jsonText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sade-research-bundle-${activeProtocol.version}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showAlert("Doğrulanmış yerel JSON paketi dışa aktarıldı.", "success");
  });

  $("btn-import-bundle").addEventListener("click", () => {
    clearAlert();
    try {
      const parsed = JSON.parse($("bundle-json-box").value);
      const resInfo = store.importBundle(parsed, validateEvaluationDataset);
      persistStore();
      showAlert(
        `Paket doğrulandı ve içe aktarıldı (${resInfo.importedRecords} kayıt, ${resInfo.importedSafetyEvents} güvenlik olayı).`,
        "success"
      );
      renderAll();
    } catch (err) {
      showAlert(`İçe aktarım reddedildi: ${err.message}`, "error");
    }
  });

  $("btn-delete-participant").addEventListener("click", () => {
    const code = $("delete-participant-select").value;
    if (!code) return;
    const removed = store.deleteParticipant(code, { preserveSafetyEvents: true });
    persistStore();
    showAlert(`${code} katılımcısına ait ${removed} görev kaydı yerel depodan silindi.`, "info");
    renderAll();
  });

  $("btn-reset-all").addEventListener("click", () => {
    store.resetAll();
    localStorage.removeItem(STORAGE_KEY);
    startNewSession({ evidenceProvenance: $("obs-provenance-select").value });
    showAlert("Tüm yerel deney verileri ve güvenlik günlükleri temizlendi.", "info");
  });

  $("btn-load-synthetic-demo").addEventListener("click", loadIsolatedSyntheticDemo);
  $("btn-refresh-dashboard").addEventListener("click", renderDashboard);

  // Live timer tick
  timerInterval = setInterval(() => {
    if (machine && machine.activeTaskId && machine.state === SESSION_STATES.IN_PROGRESS) {
      $("active-task-timer").textContent = formatTimer(machine.getElapsedMs());
    }
  }, 500);

  // Expose read-only diagnostic hook for automated Chromium E2E verification
  window.__SADE_RESEARCH_CONSOLE__ = {
    getState: () => ({
      sessionState: machine?.state,
      participantCode: machine?.participantCode,
      sessionId: machine?.sessionId,
      evidenceProvenance: machine?.evidenceProvenance,
      protocolVersion: activeProtocol?.version,
      protocolFingerprint: activeProtocol?.fingerprint,
      recordCount: store?.records.length ?? 0,
      safetyEventCount: store?.safetyEvents.length ?? 0
    }),
    exportBundle: () => store?.exportBundle()
  };
}

init().catch((err) => {
  showAlert(`Konsol başlatma hatası: ${err.message}`, "error");
});
