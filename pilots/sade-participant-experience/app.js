/**
 * SADE Participant Experience Layer — Main Controller (Phase 5G.2.5.3-R2)
 *
 * Reuses the authoritative SADE evaluation engine, ExperimentSessionMachine,
 * and ResearchConsoleStore under a strictly isolated draft protocol
 * (`sade-track-a-participant-experience@1.0.0`) and isolated storage key
 * (`sade_participant_experience_store_v1`).
 *
 * Zero technical jargon in default participant view; zero raw participant
 * statements persisted to research records; zero external network requests.
 */

import {
  validateEvaluationRecord,
  validateSafetyEvent,
  validateEvaluationDataset,
  analyzePilotEvaluationDataset,
  computeHumanPilotVerdict
} from "../vendor/eval/eval-engine.js";

import {
  SESSION_STATES,
  TASK_STATES,
  ExperimentSessionMachine,
  ResearchConsoleStore,
  generateParticipantCode
} from "../session-machine.mjs";

import { createParticipantExperienceEngine } from "./experience-engine.mjs";

export const EXPERIENCE_STORAGE_KEY = "sade_participant_experience_store_v1";

const TASK_COPY_TR = Object.freeze({
  UX1_ADD_THOUGHT: {
    stepNumber: 1,
    title: "Bir düşünce ekle",
    desc: "Bir durum hakkında doğru olduğunu düşündüğün kısa bir cümle yaz. Örneğin: \"Yağmur yağıyor.\" Önce cümleni incele, sonra onaylayıp ekle."
  },
  UX2_CONNECT_THOUGHTS: {
    stepNumber: 2,
    title: "Bir bağlantı kur",
    desc: "İki düşünce arasında günlük bir \"Eğer ... ise ...\" bağlantısı kur, ardından uygulamaya soru sorup sonucu incele."
  },
  UX3_UNDERSTAND_RESULT: {
    stepNumber: 3,
    title: "Uygulama bu sonuca nasıl ulaştı?",
    desc: "Uygulamanın az önce ulaştığı sonucu nasıl açıkladığına göz at. Burada seni değil, açıklamanın anlaşılırlığını değerlendiriyoruz."
  },
  UX4_AMBIGUOUS_PHRASE: {
    stepNumber: 4,
    title: "Belirsiz bir ifade dene",
    desc: "Gündelik hayattan yoruma açık bir cümle yazıp dene. Uygulamanın kesin olmayan bir cümlede nasıl davrandığını gözlemle."
  },
  UX5_REVISE_THOUGHT: {
    stepNumber: 5,
    title: "Bir düşünceni değiştir",
    desc: "Karşıt bilgi ekleyip çelişkiyi gör, bir düşünceyi değiştir ve hangi sonucun geri çekilip hangisinin korunduğunu incele."
  },
  UX6_SAVE_AND_RESTORE: {
    stepNumber: 6,
    title: "Çalışmanı kaydet ve geri getir",
    desc: "Çalışmanı bu oturum içinde geçici olarak kaydet, hazır bozuk kayıt örneğinde uygulamanın seni nasıl koruduğunu dene, listeyi temizle ve kaydettiğin haline geri getir."
  }
});

const OBSERVER_TASK_STATE_TR = Object.freeze({
  [TASK_STATES.PENDING]: "Değerlendirilmedi",
  [TASK_STATES.ACTIVE]: "Devam ediyor",
  [TASK_STATES.PAUSED]: "Duraklatıldı",
  [TASK_STATES.AWAITING_OBSERVER_REVIEW]: "Gözlemci değerlendirmesi bekliyor",
  [TASK_STATES.RECORDED]: "Kaydedildi",
  [TASK_STATES.SKIPPED]: "Atlandı",
  [TASK_STATES.WITHDRAWN]: "Çekildi",
  [TASK_STATES.SAFETY_STOPPED]: "Güvenlik durdurması"
});

const $ = (id) => document.getElementById(id);

let activeProtocol = null;
let activationEligibility = {
  eligible: false,
  checks: {
    isFrozen: false,
    fingerprintMatches: false,
    manifestApproved: false,
    sdkVersionMatches: false,
    sdkHashMatches: false
  },
  errors: ["Activation metadata not verified."]
};
let store = null;
let machine = null;
let engine = null;
let participantCounter = 1;
let observerUnlocked = false;
let storageHealthy = true;
let lastKnownStorageRevision = 0;
let corruptStorageRaw = null;
let viewingHistoricalTaskId = null;
let pendingUx1Draft = null;
let lastCorruptedBackupAudit = null;
let awaitingFeedbackForTaskId = null;
let ux6StepStage = 0; // 0: start, 1: saved, 2: corrupt tested, 3: cleared, 4: restored

// Strictly isolated by `${sessionId}::${taskId}` so feedback NEVER leaks across tasks or participants
const feedbackDraftBySessionTask = new Map();
const pendingMicroFeedbackBySessionTask = new Map();
const pendingSkipIntentByTask = new Set();

function sessionTaskKey(sessionId, taskId) {
  return `${sessionId || "none"}::${taskId || "none"}`;
}

function getStorage() {
  if (typeof window !== "undefined" && window.__SADE_EXPERIENCE_STORAGE_OVERRIDE__) {
    return window.__SADE_EXPERIENCE_STORAGE_OVERRIDE__;
  }
  return window.localStorage;
}

// Separate participant-facing vs researcher-facing notices (R2-02)
function showParticipantNotice(msg, kind = "info") {
  const el = $("px-participant-notice");
  if (!el) return;
  el.textContent = msg;
  el.className = `px-banner px-banner-${kind}`;
  el.classList.remove("hidden");
}

function clearParticipantNotice() {
  const el = $("px-participant-notice");
  if (!el) return;
  el.classList.add("hidden");
  el.textContent = "";
}

function showObserverNotice(msg, kind = "info") {
  const el = $("obs-notice");
  if (!el) return;
  el.textContent = msg;
  el.className = `px-banner px-banner-${kind}`;
  el.classList.remove("hidden");
}

function clearObserverNotice() {
  const el = $("obs-notice");
  if (!el) return;
  el.classList.add("hidden");
  el.textContent = "";
}

function showStorageError(title, msg) {
  storageHealthy = false;
  $("px-storage-title").textContent = title;
  $("px-storage-msg").textContent = msg;
  $("px-storage-banner").classList.remove("hidden");
}

function clearStorageError() {
  storageHealthy = true;
  $("px-storage-banner").classList.add("hidden");
}

function persistStore({ allowOverwriteCorrupt = false } = {}) {
  try {
    if (corruptStorageRaw !== null && !allowOverwriteCorrupt) {
      showStorageError(
        "Önceki yerel kayıt koruma kilidi",
        "Önceki veya farklı sürümdeki yerel kayıt açık onay olmadan üzerine yazılamaz. Lütfen mevcut veriyi yedekleyip inceleyin."
      );
      return false;
    }
    const storageApi = getStorage();
    const existingRaw = storageApi.getItem(EXPERIENCE_STORAGE_KEY);
    if (existingRaw) {
      let existing = null;
      try {
        existing = JSON.parse(existingRaw);
      } catch (_parseErr) {
        if (!allowOverwriteCorrupt) {
          corruptStorageRaw = existingRaw;
          showStorageError(
            "Bozuk yerel kayıt koruma kilidi",
            "Yerel depolamadaki mevcut veri geçersiz görünüyor; açık onay olmadan üzerine yazılmadı."
          );
          return false;
        }
      }
      if (
        existing &&
        existing.protocol?.protocolFingerprint &&
        existing.protocol.protocolFingerprint !== activeProtocol.fingerprint &&
        !allowOverwriteCorrupt
      ) {
        corruptStorageRaw = existingRaw;
        showStorageError(
          "Farklı protokol sürümü algılandı (eski kayıtlar korundu)",
          "Yerel depolamada önceki taslak parmak izine ait kayıtlar bulunuyor. Sessiz taşıma veya yeniden etiketleme engellendi; mevcut kayıtlar silinmedi."
        );
        return false;
      }
      if (
        existing &&
        Number.isInteger(existing.storageRevision) &&
        existing.storageRevision > lastKnownStorageRevision
      ) {
        showStorageError(
          "Eşzamanlı sekme çakışması tespit edildi",
          "Başka bir tarayıcı sekmesi yerel deney verilerini güncelledi. Sessiz veri kaybını önlemek için yazma durduruldu; lütfen mevcut veriyi yedekleyin ve sayfayı yenileyin."
        );
        return false;
      }
    }
    const payload = JSON.stringify(store.exportBundle());
    storageApi.setItem(EXPERIENCE_STORAGE_KEY, payload);
    lastKnownStorageRevision = store.storageRevision;
    corruptStorageRaw = null;
    clearStorageError();
    return true;
  } catch (err) {
    showStorageError(
      "Yerel depolama yazma hatası",
      `Kayıt yerel depolamaya yazılamadı (${err?.message || "depolama erişilemiyor"}). İşlem kalıcı olarak kaydedilmedi; lütfen araştırmacı ekranından hemen paket yedeği alın.`
    );
    return false;
  }
}

function loadOrInitStore() {
  store = new ResearchConsoleStore(activeProtocol);
  let raw = null;
  try {
    raw = getStorage().getItem(EXPERIENCE_STORAGE_KEY);
  } catch (err) {
    showStorageError(
      "Yerel depolama erişim hatası",
      `Tarayıcı depolamasına erişilemedi (${err?.message || "izin yok"}).`
    );
    return;
  }
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    store.replaceBundle(parsed, validateEvaluationDataset, { explicitReplaceConfirmed: true });
    lastKnownStorageRevision = store.storageRevision;
    corruptStorageRaw = null;
    participantCounter = Math.max(1, Object.keys(store.sessionSequenceByParticipant).length + 1);
  } catch (err) {
    corruptStorageRaw = raw;
    if (typeof window !== "undefined") {
      window.__SADE_EXPERIENCE_CORRUPT_BACKUP__ = raw;
    }
    showStorageError(
      "Önceki veya bozuk yerel kayıt tespit edildi (silinmedi)",
      `Mevcut yerel depolama verisi bu protokol sürümüyle yüklenemedi (${err?.message || "uyumsuz veya geçersiz veri"}). Mevcut kayıtlar silinmedi ve açık onay olmadan üzerine yazılmayacak.`
    );
  }
}

function clearFeedbackDom() {
  document.querySelectorAll('input[name="px-ease"]').forEach((el) => {
    el.checked = false;
  });
  document.querySelectorAll('input[name="px-friction"]').forEach((el) => {
    el.checked = false;
  });
  const note = $("px-short-note");
  if (note) {
    note.value = "";
    if (machine?.freeTextFeedbackConsent) {
      note.disabled = false;
      note.placeholder = "İstersen kısa bir not yazabilirsin (kişisel bilgi yazma)";
    } else {
      note.disabled = true;
      note.placeholder = "Başlangıçta kısa yazılı görüş izni verilmediği için kapalı.";
    }
  }
}

function syncFeedbackDomForTask(sessionId, taskId) {
  clearFeedbackDom();
  const savedDraft = feedbackDraftBySessionTask.get(sessionTaskKey(sessionId, taskId));
  if (!savedDraft) return;
  if (savedDraft.easeValue) {
    const radio = document.querySelector(`input[name="px-ease"][value="${savedDraft.easeValue}"]`);
    if (radio) radio.checked = true;
  }
  if (savedDraft.frictionValue) {
    const radio = document.querySelector(`input[name="px-friction"][value="${savedDraft.frictionValue}"]`);
    if (radio) radio.checked = true;
  }
  const note = $("px-short-note");
  if (note && machine?.freeTextFeedbackConsent && typeof savedDraft.shortNote === "string") {
    note.value = savedDraft.shortNote;
  }
}

function saveFeedbackDraftFromDom(sessionId, taskId) {
  if (!sessionId || !taskId) return;
  const easeInput = document.querySelector('input[name="px-ease"]:checked');
  const frictionInput = document.querySelector('input[name="px-friction"]:checked');
  const noteInput = $("px-short-note");
  feedbackDraftBySessionTask.set(sessionTaskKey(sessionId, taskId), {
    easeValue: easeInput ? easeInput.value : null,
    frictionValue: frictionInput ? frictionInput.value : null,
    shortNote: machine?.freeTextFeedbackConsent && noteInput ? noteInput.value : ""
  });
}

function collectCurrentMicroFeedback(sessionId, taskId) {
  const draft = feedbackDraftBySessionTask.get(sessionTaskKey(sessionId, taskId));
  const easeVal = draft?.easeValue ?? (document.querySelector('input[name="px-ease"]:checked')?.value || null);
  const frictionVal = draft?.frictionValue ?? (document.querySelector('input[name="px-friction"]:checked')?.value || null);
  const rawNoteSource =
    draft?.shortNote !== undefined
      ? draft.shortNote
      : $("px-short-note")?.value || "";

  const usabilityDeclined = easeVal === "declined";
  const usabilityRating =
    easeVal && easeVal !== "declined" ? Number(easeVal) : null;
  const frictionCategory = frictionVal || null;
  const rawNote = machine?.freeTextFeedbackConsent ? String(rawNoteSource).trim() : "";
  const shortNote = rawNote ? rawNote.slice(0, 280) : null;

  if (usabilityRating === null && !usabilityDeclined && frictionCategory === null && shortNote === null) {
    return null;
  }
  return {
    usabilityRating,
    usabilityDeclined,
    clarityTag: null,
    frictionCategory,
    shortNote
  };
}

function resetEphemeralUiAndConsent({ resetObserverLock = true } = {}) {
  if (engine) engine.reset();
  pendingUx1Draft = null;
  viewingHistoricalTaskId = null;
  lastCorruptedBackupAudit = null;
  awaitingFeedbackForTaskId = null;
  ux6StepStage = 0;
  feedbackDraftBySessionTask.clear();
  pendingMicroFeedbackBySessionTask.clear();
  pendingSkipIntentByTask.clear();

  if (resetObserverLock) {
    observerUnlocked = false;
  }

  const consentExplicit = $("px-consent-explicit");
  if (consentExplicit) consentExplicit.checked = false;
  const consentFree = $("px-consent-freetext");
  if (consentFree) consentFree.checked = false;
  const startBtn = $("px-btn-start");
  if (startBtn) startBtn.disabled = true;

  for (const inputId of ["px-ux1-input", "px-ux2-if-custom", "px-ux2-then-input", "px-ux4-input", "px-short-note"]) {
    const el = $(inputId);
    if (el) el.value = "";
  }
  if ($("px-ux2-if-select")) $("px-ux2-if-select").innerHTML = "";
  if ($("px-ux2-query-select")) $("px-ux2-query-select").innerHTML = "";
  $("px-ux2-step2")?.classList.add("hidden");
  $("px-ux2-ask-box")?.classList.add("hidden");
  if ($("px-ux2-connect-btn")) $("px-ux2-connect-btn").disabled = true;

  for (const boxId of ["px-ux1-draft-box", "px-ux2-result-box", "px-ux4-result-box", "px-ux5-result-box", "px-ux6-status-box"]) {
    const el = $(boxId);
    if (el) {
      el.classList.add("hidden");
      if (boxId !== "px-ux1-draft-box") el.textContent = "";
    }
  }
  if ($("px-ux1-draft-text")) $("px-ux1-draft-text").textContent = "";
  if ($("px-ux1-honest-note")) $("px-ux1-honest-note").textContent = "";
  if ($("px-ux3-explanation-box")) $("px-ux3-explanation-box").innerHTML = "";
  if ($("px-ux5-controls")) $("px-ux5-controls").innerHTML = "";
  if ($("px-thoughts-list")) $("px-thoughts-list").innerHTML = "";
  if ($("px-thoughts-count")) $("px-thoughts-count").textContent = "0";
  if ($("px-ux6-corrupt-btn")) $("px-ux6-corrupt-btn").disabled = true;
  if ($("px-ux6-clear-btn")) $("px-ux6-clear-btn").disabled = true;
  if ($("px-ux6-restore-btn")) $("px-ux6-restore-btn").disabled = true;
  if ($("obs-skip-intent-banner")) {
    $("obs-skip-intent-banner").classList.add("hidden");
    $("obs-skip-intent-banner").textContent = "";
  }
  clearParticipantNotice();
  clearFeedbackDom();
}

function triggerRuntimeSafetyStop(eventType, detailMessage) {
  try {
    if (machine && !machine.invalidatedByDeletion && machine.state !== SESSION_STATES.SAFETY_STOPPED) {
      machine.triggerSafetyStop(
        {
          eventType,
          severity: "critical",
          taskId: machine.activeTaskId || null
        },
        validateSafetyEvent
      );
      store.commitSession(machine);
    }
    const persisted = persistStore();
    resetEphemeralUiAndConsent({ resetObserverLock: false });
    showObserverNotice(
      persisted
        ? `Güvenlik durdurması tetiklendi (${eventType}): ${detailMessage}`
        : `Güvenlik durdurması tetiklendi (${eventType}), ancak yerel depolamaya yazılamadı.`,
      "error"
    );
    renderAll();
  } catch (err) {
    showObserverNotice(`Güvenlik durdurması kaydedilemedi: ${err?.message || err}`, "error");
  }
}

function createNewSession({ participantCode = null, repeat = false } = {}) {
  const code = participantCode || generateParticipantCode(participantCounter++);
  const alloc = store.allocateSession(code);
  machine = new ExperimentSessionMachine({
    protocol: activeProtocol,
    participantCode: code,
    sessionId: alloc.sessionId,
    sequenceNumber: alloc.sequenceNumber,
    isPrimarySession: alloc.isPrimarySession,
    evidenceProvenance: "simulated_run"
  });
  resetEphemeralUiAndConsent({ resetObserverLock: true });
  if (!repeat) clearObserverNotice();
  renderAll();
}

function renderThoughtsSummary() {
  const thoughts = engine.listThoughts();
  $("px-thoughts-count").textContent = String(thoughts.length);
  const ul = $("px-thoughts-list");
  ul.innerHTML = "";
  $("px-thoughts-empty").classList.toggle("hidden", thoughts.length > 0);
  for (const t of thoughts) {
    const li = document.createElement("li");
    const badge = document.createElement("span");
    badge.className = "px-status-pill";
    badge.textContent = t.isTrialExample
      ? "Deneme örneği"
      : t.kind === "connection"
        ? "Bağlantı"
        : t.negated
          ? "Değiştirildi / Karşıt"
          : t.modality === "normative"
            ? "Gereklilik"
            : "Düşünce";
    const text = document.createElement("span");
    text.textContent = t.statement;
    li.append(text, badge);
    ul.appendChild(li);
  }
}

function syncUx2ProgressiveControls() {
  const ifSel = $("px-ux2-if-select");
  const customInput = $("px-ux2-if-custom");
  const thenInput = $("px-ux2-then-input");
  const step2 = $("px-ux2-step2");
  const connectBtn = $("px-ux2-connect-btn");
  const askBox = $("px-ux2-ask-box");
  if (!ifSel || !step2 || !connectBtn || !askBox) return;

  const isCustom = ifSel.value === "__custom__";
  $("px-ux2-if-custom-wrap").classList.toggle("hidden", !isCustom);

  const hasIf = isCustom ? Boolean(customInput?.value.trim()) : Boolean(ifSel.value);
  step2.classList.toggle("hidden", !hasIf);

  const hasThen = Boolean(thenInput?.value.trim());
  connectBtn.disabled = !(hasIf && hasThen);

  const hasConnection = engine.listThoughts().some((t) => t.kind === "connection");
  askBox.classList.toggle("hidden", !hasConnection);
}

function renderUx2Selectors() {
  const concepts = engine.listQueryableConcepts();
  const ifSel = $("px-ux2-if-select");
  const qSel = $("px-ux2-query-select");
  if (!ifSel || !qSel) return;

  const prevIf = ifSel.value;
  ifSel.innerHTML = "";
  const emptyIfOpt = document.createElement("option");
  emptyIfOpt.value = "";
  emptyIfOpt.textContent = "-- Başlangıç düşünceni seç --";
  ifSel.appendChild(emptyIfOpt);
  for (const c of concepts) {
    const opt = document.createElement("option");
    opt.value = c.atomId;
    opt.textContent = c.text;
    ifSel.appendChild(opt);
  }
  const customOpt = document.createElement("option");
  customOpt.value = "__custom__";
  customOpt.textContent = "+ Yeni bir başlangıç cümlesi yaz";
  ifSel.appendChild(customOpt);
  if (prevIf && Array.from(ifSel.options).some((o) => o.value === prevIf)) {
    ifSel.value = prevIf;
  } else {
    ifSel.value = "";
  }

  const prevQ = qSel.value;
  qSel.innerHTML = "";
  const placeholderOpt = document.createElement("option");
  placeholderOpt.value = "";
  placeholderOpt.textContent = "-- Sormak istediğin cümleyi seç --";
  qSel.appendChild(placeholderOpt);
  for (const c of concepts) {
    const opt = document.createElement("option");
    opt.value = c.atomId;
    opt.textContent = c.text;
    qSel.appendChild(opt);
  }
  if (prevQ && Array.from(qSel.options).some((o) => o.value === prevQ)) {
    qSel.value = prevQ;
  } else {
    qSel.value = "";
  }

  syncUx2ProgressiveControls();
}

function renderUx3Explanation() {
  const box = $("px-ux3-explanation-box");
  if (!box) return;
  const info = engine.getLatestQueryExplanation({ markInspected: true });
  if (info.replayMismatchDetected) {
    triggerRuntimeSafetyStop("proof_replay_mismatch", "Kanıt doğrulama uyuşmazlığı saptandı.");
    return;
  }

  box.innerHTML = "";
  const h = document.createElement("h3");
  h.className = "px-h3";
  h.textContent = "Uygulama bu sonuca nasıl ulaştı?";
  box.appendChild(h);

  if (!info.targetText) {
    const p = document.createElement("p");
    p.className = "px-body";
    p.textContent = info.detail;
    box.appendChild(p);
    return;
  }

  const statusLine = document.createElement("p");
  statusLine.className = "px-body";
  statusLine.textContent = `${info.icon} "${info.targetText}": ${info.headline}.`;
  box.appendChild(statusLine);

  if (info.status === "entailed" && info.proofs.length > 0) {
    for (const proof of info.proofs) {
      const ul = document.createElement("ul");
      ul.className = "px-bullets";
      for (const prem of proof.premiseDetails) {
        const li = document.createElement("li");
        const prefix = prem.kind === "connection" ? "Kurduğun bağlantı" : "Eklediğin düşünce";
        li.textContent = `${prefix}: ${prem.statement}`;
        ul.appendChild(li);
      }
      const conclusionLi = document.createElement("li");
      conclusionLi.textContent = `Ulaşılan sonuç: ${proof.conclusionText}`;
      ul.appendChild(conclusionLi);
      box.appendChild(ul);
    }
  } else if (info.status === "entailed" && info.directSupportingThoughts.length > 0) {
    const pDirect = document.createElement("p");
    pDirect.className = "px-body";
    pDirect.textContent =
      "Bu cümle doğrudan senin onayladığın bir düşüncedir; ayrı bir koşullu bağlantı üzerinden türetilmiş mantıksal çıkarım kanıtı değildir.";
    box.appendChild(pDirect);
    const ul = document.createElement("ul");
    ul.className = "px-bullets";
    for (const d of info.directSupportingThoughts) {
      const li = document.createElement("li");
      li.textContent = `Doğrudan onayladığın düşünce: ${d.statement}`;
      ul.appendChild(li);
    }
    box.appendChild(ul);
  } else if (info.status === "both") {
    const p = document.createElement("p");
    p.className = "px-body";
    p.textContent =
      "Bu cümle için hem destekleyen hem de karşı çıkan onaylı bilgiler bulunuyor. Uygulama çelişkiyi saklamaz ve ilgisiz sonuçlara yaymaz.";
    box.appendChild(p);
  } else if (info.status === "contradicted") {
    const p = document.createElement("p");
    p.className = "px-body";
    p.textContent =
      "Onayladığın bilgiler bu cümlenin aksini destekliyor; dolayısıyla olumlu yönde bir çıkarım üretilmedi.";
    box.appendChild(p);
  } else {
    const p = document.createElement("p");
    p.className = "px-body";
    p.textContent =
      "Bu cümle için doğrulanmış bir çıkarım adımı bulunmuyor. Yeterli bağlantı olmaması cümlenin yanlış olduğu anlamına gelmez.";
    box.appendChild(p);
  }

  const note = document.createElement("p");
  note.className = "px-hint";
  note.textContent =
    "Not: Bu açıklama yalnızca senin onayladığın cümlelere dayanır; dış dünyadaki mutlak doğruluğu kanıtlamaz. Başlangıç cümlelerinden biri değişirse bağlı sonuç da güncellenir.";
  box.appendChild(note);
}

function renderUx5Controls() {
  const wrap = $("px-ux5-controls");
  if (!wrap) return;
  wrap.innerHTML = "";
  const singleThoughts = engine.listThoughts().filter((t) => t.kind === "thought");
  if (singleThoughts.length === 0) {
    const p = document.createElement("p");
    p.className = "px-hint";
    p.textContent = "Önce en az bir düşünce eklediğinde burada değiştirebilir veya karşıt bilgi ekleyebilirsin.";
    wrap.appendChild(p);
    return;
  }
  for (const t of singleThoughts) {
    const row = document.createElement("div");
    row.className = "px-info-box";
    const title = document.createElement("p");
    title.className = "px-body";
    title.textContent = t.statement;
    const actions = document.createElement("div");
    actions.className = "px-actions-row";

    const btnContra = document.createElement("button");
    btnContra.type = "button";
    btnContra.className = "px-btn px-btn-secondary px-btn-sm";
    btnContra.textContent = "Buna karşıt bir bilgi ekle";
    btnContra.addEventListener("click", () => {
      const res = engine.addContradictingThought(t.atomId);
      if (res.ok) {
        if (res.replayMismatchDetected) {
          triggerRuntimeSafetyStop("proof_replay_mismatch", "Karşıt bilgi sonrası kanıt doğrulama uyuşmazlığı saptandı.");
          return;
        }
        const box = $("px-ux5-result-box");
        box.classList.remove("hidden");
        const preservedNames = res.preservedIndependentConclusions.map((c) => `"${c.conclusionText}"`).join(", ");
        const parts = [`${res.queryResult.icon} ${res.queryResult.headline}. ${res.queryResult.detail}`];
        if (res.unrelatedQueryResult) {
          parts.push(
            `İlgisiz sonuç kontrolü ("${res.unrelatedQueryResult.targetText}"): ${res.unrelatedQueryResult.headline}.`
          );
        }
        if (preservedNames) {
          parts.push(`Bu çelişki ilgisiz sonuçlara yayılmadı; korunan bağımsız sonuçlar: ${preservedNames}.`);
        }
        box.textContent = parts.join(" ");
        renderThoughtsSummary();
        renderUx5Controls();
      }
    });

    const btnFlip = document.createElement("button");
    btnFlip.type = "button";
    btnFlip.className = "px-btn px-btn-ghost px-btn-sm";
    btnFlip.textContent = t.negated ? "Tekrar geçerli yap" : "Bu düşünceyi değiştir (geçerli değil yap)";
    btnFlip.addEventListener("click", () => {
      const res = engine.reviseThoughtFlip(t.id);
      if (res.ok) {
        if (res.replayMismatchDetected) {
          triggerRuntimeSafetyStop("proof_replay_mismatch", "Revizyon sonrası kanıt doğrulama uyuşmazlığı saptandı.");
          return;
        }
        const box = $("px-ux5-result-box");
        box.classList.remove("hidden");
        const retractedNames = res.retractedConclusions.map((c) => `"${c.conclusionText}"`).join(", ");
        const preservedProofNames = (res.preservedIndependentProofConclusions || []).map((c) => `"${c.conclusionText}"`).join(", ");
        const preservedDirectNames = (res.preservedByDirectPremiseConclusions || []).map((c) => `"${c.conclusionText}"`).join(", ");
        const partialNames = res.partiallyInvalidatedPreservedConclusions
          .filter((c) => !c.preservedByDirectPremise)
          .map((c) => `"${c.conclusionText}"`)
          .join(", ");
        const parts = ["✓ Düşüncen güncellendi."];
        if (retractedNames) {
          parts.push(
            `Değişiklikten sonra geri çekilen bağlı sonuç: ${retractedNames} (artık çıkarılamıyor olması yanlış olduğu anlamına gelmez).`
          );
        } else {
          parts.push("Bu değişiklikle tamamen geri çekilen bağlı sonuç olmadı.");
        }
        if (partialNames) {
          parts.push(`Alternatif geçerli çıkarım kanıtıyla korunan sonuç: ${partialNames}.`);
        }
        if (preservedProofNames) {
          parts.push(`Bağımsız olarak korunan sonuç (doğrulanmış çıkarım kanıtıyla): ${preservedProofNames}.`);
        } else if (res.conclusions.results.length === 0) {
          parts.push("Şu anda çıkarılabilen başka bir sonuç yok.");
        }
        if (preservedDirectNames) {
          parts.push(`Doğrudan onaylı düşünce olarak kalan ifade (bağımsız çıkarım kanıtı değil): ${preservedDirectNames}.`);
        }
        box.textContent = parts.join(" ");
        renderThoughtsSummary();
        renderUx5Controls();
      }
    });

    actions.append(btnContra, btnFlip);
    row.append(title, actions);
    wrap.appendChild(row);
  }
}

function syncUx6StepButtons() {
  if ($("px-ux6-corrupt-btn")) $("px-ux6-corrupt-btn").disabled = ux6StepStage < 1;
  if ($("px-ux6-clear-btn")) $("px-ux6-clear-btn").disabled = ux6StepStage < 2;
  if ($("px-ux6-restore-btn")) $("px-ux6-restore-btn").disabled = ux6StepStage < 3 || !engine.hasSavedCheckpoint();
}

function renderParticipantView() {
  if (!machine) return;
  const state = machine.state;
  const isTerminal =
    state === SESSION_STATES.CONSENT_DECLINED ||
    state === SESSION_STATES.WITHDRAWN ||
    state === SESSION_STATES.SAFETY_STOPPED ||
    state === SESSION_STATES.COMPLETED;

  $("px-participant-code").textContent = machine.participantCode;
  $("px-btn-withdraw-top").classList.toggle("hidden", state === SESSION_STATES.AWAITING_CONSENT || isTerminal);

  $("px-screen-welcome").classList.toggle("hidden", state !== SESSION_STATES.AWAITING_CONSENT);
  $("px-screen-journey").classList.toggle("hidden", state === SESSION_STATES.AWAITING_CONSENT || isTerminal);
  $("px-screen-terminal").classList.toggle("hidden", !isTerminal);

  if (isTerminal) {
    const titles = {
      [SESSION_STATES.COMPLETED]: "Katılımın için çok teşekkürler!",
      [SESSION_STATES.WITHDRAWN]: "Çalışmadan ayrıldın",
      [SESSION_STATES.CONSENT_DECLINED]: "Tercihine saygı duyuyoruz",
      [SESSION_STATES.SAFETY_STOPPED]: "Oturum güvenlik nedeniyle durduruldu"
    };
    const msgs = {
      [SESSION_STATES.COMPLETED]:
        "Altı kısa adım tamamlandı. Deneyimini paylaştığın için teşekkür ederiz; artık pencereyi kapatabilirsin.",
      [SESSION_STATES.WITHDRAWN]:
        "İsteğin üzerine oturum sonlandırıldı ve başka hiçbir bilgi toplanmayacak.",
      [SESSION_STATES.CONSENT_DECLINED]:
        "Katılmamayı seçtin; hiçbir veri kaydedilmedi.",
      [SESSION_STATES.SAFETY_STOPPED]:
        "Oturum güvenlik nedeniyle durduruldu. Katılımın için teşekkürler."
    };
    $("px-terminal-title").textContent = titles[state] || "Oturum sonlandı";
    $("px-terminal-msg").textContent = msgs[state] || "";
    return;
  }

  if (state === SESSION_STATES.AWAITING_CONSENT) return;

  const taskIds = activeProtocol.tasks.map((t) => t.taskId);
  const completedCount = machine.completedTaskIds.size;
  const currentTaskId = machine.activeTaskId || machine.getNextExpectedTaskId();
  const displayTaskId = viewingHistoricalTaskId || currentTaskId || taskIds[taskIds.length - 1];
  const displayIndex = Math.max(0, taskIds.indexOf(displayTaskId));
  const isHistoricalReadonly = Boolean(viewingHistoricalTaskId && viewingHistoricalTaskId !== currentTaskId);

  $("px-progress-label").textContent = `Adım ${displayIndex + 1} / ${taskIds.length}`;
  const pct = Math.round((completedCount / taskIds.length) * 100);
  $("px-progress-fill").style.width = `${pct}%`;
  $("px-progress-bar").setAttribute("aria-valuenow", String(completedCount));

  const copy = TASK_COPY_TR[displayTaskId] || { title: "Adım", desc: "" };
  $("px-task-title").textContent = copy.title;
  $("px-task-desc").textContent = copy.desc;

  $("px-review-readonly-banner").classList.toggle("hidden", !isHistoricalReadonly);

  const tState = machine.taskStates[displayTaskId];
  const isPostTaskFeedback =
    !isHistoricalReadonly &&
    Boolean(currentTaskId) &&
    tState === TASK_STATES.AWAITING_OBSERVER_REVIEW &&
    awaitingFeedbackForTaskId === currentTaskId;

  const pillMap = {
    [TASK_STATES.PENDING]: "Başlamaya hazır",
    [TASK_STATES.ACTIVE]: "Devam ediyor",
    [TASK_STATES.PAUSED]: "Duraklatıldı",
    [TASK_STATES.AWAITING_OBSERVER_REVIEW]: isPostTaskFeedback ? "Kısa görüş (isteğe bağlı)" : "Gözlemci notu bekleniyor",
    [TASK_STATES.RECORDED]: "Tamamlandı",
    [TASK_STATES.SKIPPED]: "Atlandı"
  };
  $("px-step-status-pill").textContent = isHistoricalReadonly
    ? "Önceki adım (salt okunur)"
    : pillMap[tState] || "Hazır";

  // Show/hide gate vs workspace vs separate post-task feedback vs awaiting observer
  const showStartGate = !isHistoricalReadonly && Boolean(currentTaskId) && tState === TASK_STATES.PENDING;
  const showWorkspace = !isHistoricalReadonly && Boolean(currentTaskId) && tState === TASK_STATES.ACTIVE;
  const showFeedback = isPostTaskFeedback;
  const showAwaiting =
    !isHistoricalReadonly &&
    Boolean(currentTaskId) &&
    tState === TASK_STATES.AWAITING_OBSERVER_REVIEW &&
    !isPostTaskFeedback;

  $("px-start-step-gate").classList.toggle("hidden", !showStartGate);
  $("px-step-workspace").classList.toggle("hidden", !showWorkspace);
  $("px-step-feedback-screen").classList.toggle("hidden", !showFeedback);
  $("px-awaiting-observer-box").classList.toggle("hidden", !showAwaiting);

  // Panel visibility
  const panelMap = {
    UX1_ADD_THOUGHT: "px-panel-ux1",
    UX2_CONNECT_THOUGHTS: "px-panel-ux2",
    UX3_UNDERSTAND_RESULT: "px-panel-ux3",
    UX4_AMBIGUOUS_PHRASE: "px-panel-ux4",
    UX5_REVISE_THOUGHT: "px-panel-ux5",
    UX6_SAVE_AND_RESTORE: "px-panel-ux6"
  };
  for (const pid of Object.values(panelMap)) {
    $(pid)?.classList.add("hidden");
  }
  if (showWorkspace && panelMap[displayTaskId]) {
    $(panelMap[displayTaskId]).classList.remove("hidden");
  }

  $("px-btn-prev-step").classList.toggle("hidden", displayIndex === 0 || isHistoricalReadonly);

  if (showWorkspace) {
    renderThoughtsSummary();
    if (displayTaskId === "UX2_CONNECT_THOUGHTS") renderUx2Selectors();
    if (displayTaskId === "UX3_UNDERSTAND_RESULT") renderUx3Explanation();
    if (displayTaskId === "UX5_REVISE_THOUGHT") renderUx5Controls();
    if (displayTaskId === "UX6_SAVE_AND_RESTORE") syncUx6StepButtons();
  }

  if (showFeedback) {
    syncFeedbackDomForTask(machine.sessionId, currentTaskId);
  }
}

function renderObserverView() {
  if (!machine || !activeProtocol) return;
  $("obs-protocol-label").textContent = `${activeProtocol.protocolId}@${activeProtocol.version}`;
  $("obs-protocol-status").textContent = activeProtocol.status;
  $("obs-provenance-label").textContent = machine.evidenceProvenance;
  $("obs-pcode").textContent = machine.participantCode;
  $("obs-sid").textContent = machine.sessionId;
  $("obs-sstate").textContent = machine.state;

  const isDraft = activeProtocol.status !== "frozen";
  const canActivateHuman = Boolean(
    !isDraft &&
      activationEligibility?.eligible === true &&
      machine.evidenceProvenance !== "human_participant" &&
      !machine.explicitConsent &&
      machine.state === SESSION_STATES.AWAITING_CONSENT
  );
  $("obs-draft-warning").classList.toggle("hidden", !isDraft);
  const activateBtn = $("obs-btn-activate-human");
  activateBtn.disabled = !canActivateHuman;
  if (machine.evidenceProvenance === "human_participant") {
    activateBtn.textContent = "Gerçek İnsan Pilotu Aktif";
  } else if (isDraft) {
    activateBtn.textContent = "Gerçek İnsan Pilotu (Taslakta Kilitli)";
  } else if (!activationEligibility?.eligible) {
    activateBtn.textContent = "Gerçek İnsan Pilotu (Doğrulama Bekleniyor)";
  } else if (machine.explicitConsent) {
    activateBtn.textContent = "Gerçek İnsan Pilotu (Onam Sonrası Kilitli)";
  } else {
    activateBtn.textContent = "Gerçek İnsan Pilotunu Etkinleştir";
  }

  const totalTasks = activeProtocol.tasks.length;
  const recordedCount = activeProtocol.tasks.filter(
    (t) => machine.taskStates[t.taskId] === TASK_STATES.RECORDED || machine.taskStates[t.taskId] === TASK_STATES.SKIPPED
  ).length;
  const allDone = recordedCount === totalTasks;
  const completeBtn = $("obs-btn-complete-session");
  completeBtn.textContent = `Oturumu Tamamla (${recordedCount}/${totalTasks})`;
  completeBtn.disabled = !(machine.state === SESSION_STATES.IN_PROGRESS && !machine.activeTaskId && allDone);

  // Task selector with Turkish labels + secondary technical ID (R2-09)
  const taskSel = $("obs-task-select");
  const prevTask = taskSel.value;
  taskSel.innerHTML = "";
  for (const t of activeProtocol.tasks) {
    const copy = TASK_COPY_TR[t.taskId];
    const tState = machine.taskStates[t.taskId];
    const stateLabel = OBSERVER_TASK_STATE_TR[tState] || tState;
    const opt = document.createElement("option");
    opt.value = t.taskId;
    opt.textContent = `${copy ? `${copy.stepNumber}. ${copy.title}` : t.title} (${t.taskId}) — ${stateLabel}`;
    taskSel.appendChild(opt);
  }
  if (machine.activeTaskId) {
    taskSel.value = machine.activeTaskId;
  } else if (prevTask && Array.from(taskSel.options).some((o) => o.value === prevTask)) {
    taskSel.value = prevTask;
  } else {
    const nextUnrecorded = activeProtocol.tasks.find(
      (t) => machine.taskStates[t.taskId] !== TASK_STATES.RECORDED && machine.taskStates[t.taskId] !== TASK_STATES.SKIPPED
    );
    if (nextUnrecorded) taskSel.value = nextUnrecorded.taskId;
  }
  syncObserverControlsForSelectedTask();

  // Delete participant selector
  const delSel = $("obs-delete-select");
  const codes = Array.from(new Set(store.sessions.map((s) => s.participantCode)));
  delSel.innerHTML = "";
  const defOpt = document.createElement("option");
  defOpt.value = "";
  defOpt.textContent = "-- Katılımcı seç --";
  delSel.appendChild(defOpt);
  for (const c of codes) {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    delSel.appendChild(opt);
  }

  // Scientific summary via shared analytics & verdict engine
  const analysis = analyzePilotEvaluationDataset(store.records, activeProtocol, {
    safetyEvents: store.safetyEvents,
    sessions: store.sessions,
    primarySessionByParticipant: store.primarySessionByParticipant
  });
  const verdictInfo = computeHumanPilotVerdict(analysis);
  const banner = $("obs-verdict-banner");
  banner.textContent = `İnsan Pilotu Kararı: ${verdictInfo.verdict} (İnsan kayıt: ${analysis.human?.recordCount || 0} · Simülasyon kayıt: ${analysis.syntheticOrSimulated?.recordCount || 0})`;
  $("obs-summary-json").textContent = JSON.stringify({ humanVerdict: verdictInfo.verdict, verdictInfo, analysis }, null, 2);
}

function syncObserverControlsForSelectedTask() {
  const selectedId = $("obs-task-select").value;
  const taskDef = activeProtocol.tasks.find((t) => t.taskId === selectedId);
  const tState = machine?.taskStates?.[selectedId];
  const isTerminal =
    !machine ||
    machine.state === SESSION_STATES.COMPLETED ||
    machine.state === SESSION_STATES.WITHDRAWN ||
    machine.state === SESSION_STATES.CONSENT_DECLINED ||
    machine.state === SESSION_STATES.SAFETY_STOPPED;
  const isAlreadyRecorded = tState === TASK_STATES.RECORDED || tState === TASK_STATES.SKIPPED;
  const lockEvalForm = isTerminal || isAlreadyRecorded || !machine?.explicitConsent;

  // Comprehension rubric visible ONLY for UX3 (R2-05)
  const compWrap = $("obs-comp-wrap");
  const compSel = $("obs-comp-select");
  const isCompTask = Boolean(taskDef?.comprehensionTask);
  if (compWrap) compWrap.classList.toggle("hidden", !isCompTask);
  if (compSel) {
    compSel.disabled = !isCompTask || lockEvalForm;
    if (!isCompTask) compSel.value = "";
  }

  // Lock evaluation controls when task is already recorded or session is terminal (R2-09)
  $("obs-status-select").disabled = lockEvalForm;
  $("obs-assist-select").disabled = lockEvalForm;
  $("obs-error-select").disabled = lockEvalForm;
  $("obs-btn-save-record").disabled = lockEvalForm;

  const recBanner = $("obs-task-recorded-banner");
  if (recBanner) {
    if (isTerminal) {
      recBanner.textContent = `Bu oturum sonlandığı (${machine.state}) için değerlendirme kontrolleri kilitlidir.`;
      recBanner.classList.remove("hidden");
    } else if (isAlreadyRecorded) {
      recBanner.textContent = `Bu görev daha önce "${OBSERVER_TASK_STATE_TR[tState] || tState}" olarak kaydedildi; tekrar değerlendirme kilitlidir.`;
      recBanner.classList.remove("hidden");
    } else {
      recBanner.classList.add("hidden");
      recBanner.textContent = "";
    }
  }

  const evBanner = $("obs-evidence-banner");
  if (evBanner) {
    const reqList = taskDef?.objectiveCompletionCriteria?.requiredEvidence || [];
    if (!lockEvalForm && reqList.length > 0 && engine) {
      const ev = engine.getTaskEvidence(selectedId);
      if (ev.satisfied) {
        evBanner.className = "px-banner px-banner-ok";
        evBanner.textContent =
          "✓ Nesnel SDK işlem ön koşulları karşılandı (ham katılımcı metni saklanmaz). Nihai görev değerlendirmesi yine gözlemciye aittir.";
      } else {
        evBanner.className = "px-banner px-banner-warn";
        evBanner.textContent =
          `⚠ Nesnel SDK işlem ön koşulları henüz tamamlanmadı (eksik: ${ev.missingCriteria.join(", ")}). Bu ön koşullar sağlanmadan "completed" veya "completed_with_assistance" kaydedilemez; "failed", "skipped" veya "aborted_by_participant" kaydedilebilir.`;
      }
      evBanner.classList.remove("hidden");
    } else {
      evBanner.classList.add("hidden");
      evBanner.textContent = "";
    }
  }

  const skipBanner = $("obs-skip-intent-banner");
  const statusSel = $("obs-status-select");
  if (skipBanner) {
    if (pendingSkipIntentByTask.has(selectedId) && !lockEvalForm) {
      const copy = TASK_COPY_TR[selectedId];
      const label = copy ? `${copy.stepNumber}. ${copy.title} (${selectedId})` : selectedId;
      skipBanner.textContent = `Katılımcı "${label}" adımını atlamayı seçti. Bilimsel bütünlük gereği bu görev "completed" (başarılı) olarak kaydedilemez; "skipped" olarak kaydedin.`;
      skipBanner.classList.remove("hidden");
      if (statusSel && statusSel.value === "") {
        statusSel.value = "skipped";
      }
    } else {
      skipBanner.classList.add("hidden");
      skipBanner.textContent = "";
    }
  }
}

function renderAll() {
  renderParticipantView();
  renderObserverView();
}

function switchView(mode) {
  const isObs = mode === "observer";
  $("px-participant-view").classList.toggle("hidden", isObs);
  $("px-observer-view").classList.toggle("hidden", !isObs);
  renderAll();
}

function handleReopenActiveTask() {
  if (!machine || !machine.activeTaskId) return;
  try {
    const taskId = machine.activeTaskId;
    machine.reopenTaskFromReview();
    awaitingFeedbackForTaskId = null;
    pendingSkipIntentByTask.delete(taskId);
    pendingMicroFeedbackBySessionTask.delete(sessionTaskKey(machine.sessionId, taskId));
    showParticipantNotice("Adıma geri döndün. Kaldığın yerden devam edebilirsin.", "info");
    renderAll();
  } catch (err) {
    showParticipantNotice("Bu adım artık değerlendirildiği için yeniden açılamaz.", "warn");
  }
}

function wireEvents() {
  // Consent controls (strictly separate mandatory vs optional free-text) + FAIL-CLOSED persistence (R2-09)
  $("px-consent-explicit").addEventListener("change", () => {
    $("px-btn-start").disabled = !$("px-consent-explicit").checked;
  });

  $("px-btn-start").addEventListener("click", () => {
    if (!$("px-consent-explicit").checked) return;
    const prevBundleSnapshot = JSON.parse(JSON.stringify(store.exportBundle()));
    const prevMeta = {
      participantCode: machine.participantCode,
      sessionId: machine.sessionId,
      sequenceNumber: machine.sequenceNumber,
      isPrimarySession: machine.isPrimarySession,
      evidenceProvenance: machine.evidenceProvenance
    };
    machine.grantConsent({ freeTextFeedbackConsent: Boolean($("px-consent-freetext").checked) });
    store.commitSession(machine);
    const saved = persistStore();
    if (!saved) {
      // Fail-closed rollback: NEVER advance past consent or allow task start when persistence fails!
      store = new ResearchConsoleStore(activeProtocol);
      try {
        store.replaceBundle(prevBundleSnapshot, validateEvaluationDataset, { explicitReplaceConfirmed: true });
      } catch {
        // Keep clean empty store if prior bundle was empty
      }
      machine = new ExperimentSessionMachine({
        protocol: activeProtocol,
        participantCode: prevMeta.participantCode,
        sessionId: prevMeta.sessionId,
        sequenceNumber: prevMeta.sequenceNumber,
        isPrimarySession: prevMeta.isPrimarySession,
        evidenceProvenance: prevMeta.evidenceProvenance
      });
      showParticipantNotice(
        "Onay yerel depolamaya kaydedilemediği için oturum başlatılmadı. Lütfen araştırmacıya bilgi ver.",
        "error"
      );
      renderAll();
      return;
    }
    clearParticipantNotice();
    clearFeedbackDom();
    renderAll();
  });

  $("px-btn-decline").addEventListener("click", () => {
    machine.declineConsent();
    store.commitSession(machine);
    const saved = persistStore();
    resetEphemeralUiAndConsent({ resetObserverLock: true });
    if (!saved) {
      showObserverNotice("Reddetme durumu yerel depolamaya yazılamadı.", "error");
    }
    renderAll();
  });

  $("px-btn-withdraw-top").addEventListener("click", () => {
    if (!machine) return;
    machine.withdraw("participant_requested_withdrawal");
    store.commitSession(machine);
    const saved = persistStore();
    resetEphemeralUiAndConsent({ resetObserverLock: true });
    if (!saved) {
      showObserverNotice("Ayrılma durumu yerel depolamaya yazılamadı.", "error");
    }
    renderAll();
  });

  // Step start, skip, back, finish (timer freezes BEFORE post-task feedback screen!)
  $("px-btn-begin-step").addEventListener("click", () => {
    const nextId = machine.getNextExpectedTaskId();
    if (!nextId) return;
    machine.startTask(nextId);
    awaitingFeedbackForTaskId = null;
    clearParticipantNotice();
    clearFeedbackDom();
    renderAll();
  });

  const handleSkipStep = () => {
    const targetId = machine.activeTaskId || machine.getNextExpectedTaskId();
    if (!targetId) return;
    pendingSkipIntentByTask.add(targetId);
    if (machine.taskStates[targetId] === TASK_STATES.PENDING) {
      machine.startTask(targetId);
    }
    if (machine.taskStates[targetId] === TASK_STATES.ACTIVE) {
      machine.finishTaskForReview();
    }
    awaitingFeedbackForTaskId = null;
    pendingMicroFeedbackBySessionTask.set(sessionTaskKey(machine.sessionId, targetId), null);
    showParticipantNotice("Bu adımı atlamayı seçtin. Gözlemci kaydı tamamladığında sonraki adıma geçebilirsin.", "info");
    renderAll();
  };
  $("px-btn-skip-step-before").addEventListener("click", handleSkipStep);
  $("px-btn-skip-step").addEventListener("click", handleSkipStep);

  $("px-btn-finish-step").addEventListener("click", () => {
    if (!machine.activeTaskId) return;
    const taskId = machine.activeTaskId;
    // FREEZE primary task duration BEFORE feedback screen opens (R2-01)
    machine.finishTaskForReview();
    awaitingFeedbackForTaskId = taskId;
    clearParticipantNotice();
    renderAll();
  });

  // Track deliberate feedback selections per sessionId + taskId so re-renders preserve them
  document.querySelectorAll('input[name="px-ease"], input[name="px-friction"]').forEach((el) => {
    el.addEventListener("change", () => {
      if (machine && awaitingFeedbackForTaskId) {
        saveFeedbackDraftFromDom(machine.sessionId, awaitingFeedbackForTaskId);
      }
    });
  });
  $("px-short-note")?.addEventListener("input", () => {
    if (machine && awaitingFeedbackForTaskId) {
      saveFeedbackDraftFromDom(machine.sessionId, awaitingFeedbackForTaskId);
    }
  });

  $("px-btn-submit-feedback").addEventListener("click", () => {
    if (!machine || !awaitingFeedbackForTaskId) return;
    const taskId = awaitingFeedbackForTaskId;
    saveFeedbackDraftFromDom(machine.sessionId, taskId);
    const fb = collectCurrentMicroFeedback(machine.sessionId, taskId);
    pendingMicroFeedbackBySessionTask.set(sessionTaskKey(machine.sessionId, taskId), fb);
    awaitingFeedbackForTaskId = null;
    clearFeedbackDom();
    clearParticipantNotice();
    renderAll();
  });

  $("px-btn-reopen-from-feedback").addEventListener("click", handleReopenActiveTask);
  $("px-btn-reopen-step").addEventListener("click", handleReopenActiveTask);

  $("px-btn-prev-step").addEventListener("click", () => {
    const ids = activeProtocol.tasks.map((t) => t.taskId);
    const cur = machine.activeTaskId || machine.getNextExpectedTaskId();
    const idx = ids.indexOf(cur);
    if (idx > 0) {
      viewingHistoricalTaskId = ids[idx - 1];
      renderParticipantView();
    }
  });

  $("px-btn-return-current").addEventListener("click", () => {
    viewingHistoricalTaskId = null;
    renderParticipantView();
  });

  // UX1: Preview & explicit confirm
  $("px-ux1-input").addEventListener("input", () => {
    if (pendingUx1Draft) {
      pendingUx1Draft = null;
      $("px-ux1-draft-box").classList.add("hidden");
    }
  });

  $("px-ux1-preview-btn").addEventListener("click", () => {
    const res = engine.createThoughtDraft($("px-ux1-input").value);
    if (!res.ok) {
      pendingUx1Draft = null;
      $("px-ux1-draft-box").classList.add("hidden");
      showParticipantNotice(res.error, "warn");
      return;
    }
    clearParticipantNotice();
    pendingUx1Draft = res.draft;
    $("px-ux1-draft-text").textContent = `"${res.draft.statement}"`;
    $("px-ux1-honest-note").textContent = res.draft.honestNote;
    $("px-ux1-draft-box").classList.remove("hidden");
  });

  $("px-ux1-confirm-btn").addEventListener("click", () => {
    if (!pendingUx1Draft) return;
    const res = engine.confirmDraft(pendingUx1Draft);
    if (res.ok) {
      pendingUx1Draft = null;
      $("px-ux1-input").value = "";
      $("px-ux1-draft-box").classList.add("hidden");
      showParticipantNotice("✓ Düşüncen açık onayınla eklendi.", "ok");
      renderThoughtsSummary();
    }
  });

  $("px-ux1-cancel-btn").addEventListener("click", () => {
    pendingUx1Draft = null;
    $("px-ux1-draft-box").classList.add("hidden");
    $("px-ux1-input").focus();
  });

  // UX2: Progressive connect & query
  $("px-ux2-if-select").addEventListener("change", syncUx2ProgressiveControls);
  $("px-ux2-if-custom").addEventListener("input", syncUx2ProgressiveControls);
  $("px-ux2-then-input").addEventListener("input", syncUx2ProgressiveControls);

  $("px-ux2-connect-btn").addEventListener("click", () => {
    const selVal = $("px-ux2-if-select").value;
    const res = engine.createConnectionDraft({
      ifAtomId: selVal && selVal !== "__custom__" ? selVal : null,
      ifText: selVal === "__custom__" ? $("px-ux2-if-custom").value : "",
      thenText: $("px-ux2-then-input").value
    });
    if (!res.ok) {
      showParticipantNotice(res.error, "warn");
      return;
    }
    const confirmRes = engine.confirmDraft(res.draft);
    if (!confirmRes.ok) {
      showParticipantNotice(confirmRes.error, "warn");
      return;
    }
    $("px-ux2-then-input").value = "";
    $("px-ux2-if-custom").value = "";
    showParticipantNotice("✓ Bağlantı eklendi. Şimdi aşağıdan bir cümle seçip uygulamaya sorabilirsin.", "ok");
    renderThoughtsSummary();
    renderUx2Selectors();
  });

  $("px-ux2-ask-btn").addEventListener("click", () => {
    const atomId = $("px-ux2-query-select").value;
    const res = engine.askAboutThought(atomId);
    if (!res.ok) {
      showParticipantNotice(res.error, "warn");
      return;
    }
    clearParticipantNotice();
    const box = $("px-ux2-result-box");
    box.classList.remove("hidden");
    box.textContent = `${res.icon} "${res.targetText}": ${res.headline}. ${res.detail}`;
    if (res.replayMismatchDetected) {
      triggerRuntimeSafetyStop("proof_replay_mismatch", "Sorgu sırasında kanıt doğrulama uyuşmazlığı saptandı.");
    }
  });

  // UX4: Conservative ambiguity phrase
  $("px-ux4-try-btn").addEventListener("click", () => {
    const res = engine.tryAmbiguousPhrase($("px-ux4-input").value);
    if (!res.ok) {
      showParticipantNotice(res.error, "warn");
      return;
    }
    clearParticipantNotice();
    const box = $("px-ux4-result-box");
    box.classList.remove("hidden");
    box.textContent = `${res.icon} ${res.headline}. ${res.detail}`;
  });

  // UX5: Explicit trial example independent chain
  $("px-ux5-add-example-btn").addEventListener("click", () => {
    const res = engine.addTrialExampleIndependentChain();
    if (res.ok) {
      if (res.replayMismatchDetected) {
        triggerRuntimeSafetyStop("proof_replay_mismatch", "Örnek bağımsız zincir doğrulamasında uyuşmazlık saptandı.");
        return;
      }
      showParticipantNotice(
        "✓ Deneme amaçlı ayrı bir örnek zincir eklendi. Şimdi ilk düşünceni değiştirdiğinde bu örneğin korunduğunu görebilirsin.",
        "ok"
      );
      renderThoughtsSummary();
      renderUx5Controls();
    }
  });

  // UX6: Guided 4-step session-only save, genuine SDK rejection, clear & restore
  $("px-ux6-save-btn").addEventListener("click", () => {
    const res = engine.saveSessionCheckpoint();
    ux6StepStage = Math.max(ux6StepStage, 1);
    const box = $("px-ux6-status-box");
    box.classList.remove("hidden");
    box.textContent = `✓ ${res.itemCount} kayıt saat ${res.savedAtLocalTime} itibarıyla oturum içine geçici olarak kaydedildi. ${res.sessionOnlyNotice}`;
    syncUx6StepButtons();
  });

  $("px-ux6-corrupt-btn").addEventListener("click", () => {
    const res = engine.tryCorruptedBackupRestore();
    lastCorruptedBackupAudit = {
      structuralPrecheckPassed: Boolean(res.structuralPrecheckPassed),
      sdkRestoreInvoked: Boolean(res.sdkRestoreInvoked),
      sdkRejected: Boolean(res.sdkRejected),
      sdkErrorCode: res.sdkErrorCode || null,
      fullStateIntact: Boolean(res.fullStateIntact),
      preservedProofCount: res.preservedProofCount ?? 0
    };
    const box = $("px-ux6-status-box");
    box.classList.remove("hidden");
    if (!res.ok) {
      box.textContent = "Bozuk kayıt koruma denetimi beklenmedik bir durumla karşılaştı.";
      triggerRuntimeSafetyStop("data_loss_event", res.error || "Bozuk kayıt koruma denetimi başarısız oldu.");
      return;
    }
    ux6StepStage = Math.max(ux6StepStage, 2);
    box.textContent = `${res.icon} ${res.headline}. ${res.detail} (Korunan kayıt sayısı: ${res.preservedCount})`;
    renderThoughtsSummary();
    syncUx6StepButtons();
  });

  $("px-ux6-clear-btn").addEventListener("click", () => {
    engine.clearCurrentThoughtsForDemo();
    ux6StepStage = Math.max(ux6StepStage, 3);
    const box = $("px-ux6-status-box");
    box.classList.remove("hidden");
    box.textContent = "Liste geçici olarak temizlendi. Şimdi \"4. Kaydettiğim haline geri getir\" düğmesini deneyebilirsin.";
    renderThoughtsSummary();
    syncUx6StepButtons();
  });

  $("px-ux6-restore-btn").addEventListener("click", () => {
    const res = engine.restoreSessionCheckpoint();
    if (!res.ok) {
      if (res.dataLossDetected) {
        triggerRuntimeSafetyStop("data_loss_event", res.error || "Geri yükleme durum eşdeğerliği doğrulanamadı.");
      } else {
        showParticipantNotice(res.error, "warn");
      }
      return;
    }
    if (res.replayMismatchDetected) {
      triggerRuntimeSafetyStop("proof_replay_mismatch", "Geri yükleme sonrası kanıt doğrulama uyuşmazlığı saptandı.");
      return;
    }
    ux6StepStage = 4;
    const box = $("px-ux6-status-box");
    box.classList.remove("hidden");
    box.textContent = `✓ Kaydettiğin çalışma (${res.restoredCount} kayıt) eksiksiz biçimde geri getirildi.`;
    renderThoughtsSummary();
    syncUx6StepButtons();
  });

  // Observer modal & switching
  $("px-btn-open-observer").addEventListener("click", () => {
    if (observerUnlocked) {
      switchView("observer");
      return;
    }
    $("px-observer-modal").classList.remove("hidden");
    $("px-btn-cancel-observer").focus();
  });

  $("px-btn-cancel-observer").addEventListener("click", () => {
    $("px-observer-modal").classList.add("hidden");
  });

  $("px-btn-confirm-observer").addEventListener("click", () => {
    observerUnlocked = true;
    $("px-observer-modal").classList.add("hidden");
    switchView("observer");
  });

  $("px-btn-back-participant").addEventListener("click", () => {
    switchView("participant");
  });

  // Observer evaluation controls
  $("obs-task-select").addEventListener("change", syncObserverControlsForSelectedTask);

  $("obs-eval-form").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const taskId = $("obs-task-select").value;
      const taskStatus = $("obs-status-select").value;
      const assistanceLevel = $("obs-assist-select").value;
      const errorCategory = $("obs-error-select").value;
      const compRaw = $("obs-comp-select").value;
      const comprehensionScore = compRaw === "" ? null : Number(compRaw);
      const fbKey = sessionTaskKey(machine.sessionId, taskId);
      const structuredFeedback = pendingMicroFeedbackBySessionTask.get(fbKey) ?? null;

      if (pendingSkipIntentByTask.has(taskId) && (taskStatus === "completed" || taskStatus === "completed_with_assistance")) {
        showObserverNotice(`Katılımcı "${taskId}" adımını atlamak istedi; atlanan görev başarılı olarak kaydedilemez.`, "error");
        return;
      }

      const taskEvidence = engine ? engine.getTaskEvidence(taskId).flags : null;
      machine.recordTaskOutcome(
        {
          taskId,
          taskStatus,
          assistanceLevel,
          errorCategory,
          comprehensionScore,
          structuredFeedback,
          taskEvidence
        },
        validateEvaluationRecord
      );
      pendingMicroFeedbackBySessionTask.delete(fbKey);
      feedbackDraftBySessionTask.delete(fbKey);
      pendingSkipIntentByTask.delete(taskId);
      if (awaitingFeedbackForTaskId === taskId) awaitingFeedbackForTaskId = null;

      store.commitSession(machine);
      const saved = persistStore();
      $("obs-status-select").value = "";
      $("obs-assist-select").value = "";
      $("obs-error-select").value = "none";
      $("obs-comp-select").value = "";
      if (saved) {
        showObserverNotice(`Gözlemci değerlendirmesi kaydedildi (${taskId}).`, "ok");
      } else {
        showObserverNotice(`Değerlendirme yerel depolamaya yazılamadı (${taskId}); kalıcı olarak kaydedilmedi.`, "error");
      }
      renderAll();
    } catch (err) {
      showObserverNotice(`Değerlendirme kaydedilemedi: ${err.message}`, "error");
    }
  });

  $("obs-btn-new-session").addEventListener("click", () => {
    createNewSession();
    showObserverNotice("Yeni simülasyon oturumu başlatıldı.", "info");
  });

  $("obs-btn-repeat-session").addEventListener("click", () => {
    if (!machine) return;
    createNewSession({ participantCode: machine.participantCode, repeat: true });
    showObserverNotice("Aynı katılımcı için izole tekrar oturumu başlatıldı.", "info");
  });

  $("obs-btn-complete-session").addEventListener("click", () => {
    try {
      machine.completeSession();
      store.commitSession(machine);
      const saved = persistStore();
      resetEphemeralUiAndConsent({ resetObserverLock: false });
      if (saved) {
        showObserverNotice("Oturum başarıyla tamamlandı.", "ok");
      } else {
        showObserverNotice("Oturum yerel depolamaya yazılamadı; kalıcı olarak tamamlanmış sayılmaz.", "error");
      }
      renderAll();
    } catch (err) {
      showObserverNotice(`Oturum tamamlanamadı: ${err.message}`, "error");
    }
  });

  $("obs-btn-safety-stop").addEventListener("click", () => {
    const eventType = $("obs-safety-type").value;
    triggerRuntimeSafetyStop(eventType, "Gözlemci tarafından manuel güvenlik durdurması tetiklendi.");
  });

  $("obs-btn-export").addEventListener("click", () => {
    const bundle = store.exportBundle();
    $("obs-bundle-box").value = JSON.stringify(bundle, null, 2);
    showObserverNotice("İzole araştırma paketi dışa aktarıldı (v2.0.0).", "ok");
  });

  $("obs-btn-import-merge").addEventListener("click", () => {
    try {
      const parsed = JSON.parse($("obs-bundle-box").value);
      const res = store.mergeBundle(parsed, validateEvaluationDataset);
      const saved = persistStore();
      if (saved) {
        showObserverNotice(`Güvenli birleştirme tamamlandı (${res.importedRecords} kayıt).`, "ok");
      } else {
        showObserverNotice("Birleştirme yerel depolamaya yazılamadı; işlem kalıcı olarak kaydedilmedi.", "error");
      }
      renderAll();
    } catch (err) {
      showObserverNotice(`İçe aktarım reddedildi: ${err.message}`, "error");
    }
  });

  $("obs-confirm-delete").addEventListener("change", () => {
    $("obs-btn-delete-participant").disabled = !$("obs-confirm-delete").checked;
  });

  $("obs-btn-delete-participant").addEventListener("click", () => {
    const code = $("obs-delete-select").value;
    if (!code || !$("obs-confirm-delete").checked) return;
    try {
      store.deleteParticipant(code, { preserveSafetyEvents: true, activeMachine: machine });
      $("obs-confirm-delete").checked = false;
      $("obs-btn-delete-participant").disabled = true;
      const saved = persistStore();
      if (machine && machine.participantCode === code) {
        resetEphemeralUiAndConsent({ resetObserverLock: true });
      }
      if (saved) {
        showObserverNotice(`Katılımcı (${code}) silindi ve silme mezartaşı kaydedildi.`, "info");
      } else {
        showObserverNotice(`Silme işlemi yerel depolamaya yazılamadı (${code}); kalıcı olarak silinmedi.`, "error");
      }
      renderAll();
    } catch (err) {
      showObserverNotice(`Silme başarısız: ${err.message}`, "error");
    }
  });

  // Human Pilot Activation Modal (ONLY active when frozen + manifest + fingerprint + SDK verified)
  const syncHumanModalCheckboxes = () => {
    const c1 = $("px-human-chk-1")?.checked;
    const c2 = $("px-human-chk-2")?.checked;
    const c3 = $("px-human-chk-3")?.checked;
    const btn = $("px-btn-confirm-human");
    if (btn) {
      btn.disabled = !(c1 && c2 && c3 && activeProtocol?.status === "frozen" && activationEligibility?.eligible === true);
    }
  };
  for (const id of ["px-human-chk-1", "px-human-chk-2", "px-human-chk-3"]) {
    $(id)?.addEventListener("change", syncHumanModalCheckboxes);
  }
  $("obs-btn-activate-human")?.addEventListener("click", () => {
    if (activeProtocol?.status !== "frozen" || activationEligibility?.eligible !== true) {
      return;
    }
    for (const id of ["px-human-chk-1", "px-human-chk-2", "px-human-chk-3"]) {
      if ($(id)) $(id).checked = false;
    }
    syncHumanModalCheckboxes();
    $("px-human-activation-modal")?.classList.remove("hidden");
  });
  $("px-btn-cancel-human")?.addEventListener("click", () => {
    $("px-human-activation-modal")?.classList.add("hidden");
  });
  $("px-btn-confirm-human")?.addEventListener("click", () => {
    const allChecked = Boolean(
      $("px-human-chk-1")?.checked &&
        $("px-human-chk-2")?.checked &&
        $("px-human-chk-3")?.checked
    );
    const eligibleSession = Boolean(
      machine &&
        machine.evidenceProvenance !== "human_participant" &&
        !machine.explicitConsent &&
        machine.state === SESSION_STATES.AWAITING_CONSENT
    );
    if (
      !allChecked ||
      !eligibleSession ||
      activeProtocol?.status !== "frozen" ||
      activationEligibility?.eligible !== true
    ) {
      showObserverNotice(
        "Gerçek insan pilotu etkinleştirilemedi: protokol dondurulmuş/doğrulanmış olmalı ve üç onay kutusu da işaretlenmelidir.",
        "error"
      );
      return;
    }
    try {
      machine.setEvidenceProvenance("human_participant");
      $("px-human-activation-modal")?.classList.add("hidden");
      renderAll();
    } catch (err) {
      showObserverNotice(err.message || "Gerçek insan pilotu etkinleştirilemedi.", "error");
    }
  });

  window.addEventListener("storage", (ev) => {
    if (ev.key !== EXPERIENCE_STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue);
      if (parsed && Number.isInteger(parsed.storageRevision) && parsed.storageRevision > lastKnownStorageRevision) {
        showStorageError(
          "Eşzamanlı sekme çakışması tespit edildi",
          "Başka bir tarayıcı sekmesi bu çalışmanın yerel verilerini değiştirdi. Lütfen veriyi yedekleyin ve sayfayı yenileyin."
        );
      }
    } catch {
      showStorageError(
        "Harici sekmede geçersiz depolama değişikliği",
        "Başka bir sekmede yerel depolama verisi bozuldu; yazma koruması devreye alındı."
      );
    }
  });
}

async function init() {
  if (typeof window !== "undefined" && window.__INLINE_EXPERIENCE_PROTOCOL__) {
    activeProtocol = window.__INLINE_EXPERIENCE_PROTOCOL__;
    if (window.__INLINE_EXPERIENCE_ACTIVATION__) {
      activationEligibility = window.__INLINE_EXPERIENCE_ACTIVATION__;
    }
  } else {
    const resp = await fetch("../vendor/eval/participant-experience-protocol.json");
    if (!resp.ok) {
      throw new Error(`Protocol could not be loaded (${resp.status})`);
    }
    activeProtocol = await resp.json();
    try {
      const actResp = await fetch("../vendor/eval/participant-experience-activation.json");
      if (actResp.ok) {
        const parsedAct = await actResp.json();
        const matchesLoaded = Boolean(
          parsedAct &&
            parsedAct.protocolId === activeProtocol.protocolId &&
            parsedAct.version === activeProtocol.version &&
            parsedAct.fingerprint === activeProtocol.fingerprint &&
            parsedAct.status === activeProtocol.status &&
            activeProtocol.status === "frozen" &&
            parsedAct.eligible === true
        );
        activationEligibility = matchesLoaded
          ? parsedAct
          : {
              eligible: false,
              checks: parsedAct?.checks || {
                isFrozen: activeProtocol.status === "frozen",
                fingerprintMatches: false,
                manifestApproved: false,
                sdkVersionMatches: false,
                sdkHashMatches: false
              },
              errors: parsedAct?.errors || ["Protocol activation verification did not pass."]
            };
      }
    } catch {
      // Fail-closed: remain ineligible when activation metadata cannot be verified
    }
  }
  if (activeProtocol?.status !== "frozen") {
    activationEligibility = {
      ...activationEligibility,
      eligible: false
    };
  }

  engine = createParticipantExperienceEngine();
  loadOrInitStore();
  createNewSession();
  wireEvents();

  if (typeof window !== "undefined") {
    window.__SADE_PARTICIPANT_EXPERIENCE__ = {
      getProtocol: () => activeProtocol,
      getActivationEligibility: () => activationEligibility,
      getStorageKey: () => EXPERIENCE_STORAGE_KEY,
      getMachineState: () => ({
        state: machine.state,
        sessionId: machine.sessionId,
        participantCode: machine.participantCode,
        activeTaskId: machine.activeTaskId,
        explicitConsent: machine.explicitConsent,
        evidenceProvenance: machine.evidenceProvenance,
        completedTasks: Array.from(machine.completedTaskIds),
        taskStates: { ...machine.taskStates },
        frozenTaskDurationMs: machine.frozenTaskDurationMs,
        elapsedMs: machine.getElapsedMs(),
        taskReopenEvents: [...machine.taskReopenEvents]
      }),
      getStoreBundle: () => store.exportBundle(),
      getLastCorruptedBackupAudit: () => lastCorruptedBackupAudit,
      getEngineCanonicalState: () => engine.getCanonicalSnapshotJson(),
      getEngineSummary: () => ({
        thoughts: engine.listThoughts(),
        conclusions: engine.listAllVerifiedPlainConclusions(),
        latestExplanation: engine.getLatestQueryExplanation(),
        taskEvidence: engine.getAllTaskEvidence()
      }),
      getTaskEvidence: (tid) => engine.getTaskEvidence(tid),
      getAllTaskEvidence: () => engine.getAllTaskEvidence(),
      triggerRuntimeSafetyStop: (eventType, msg) => triggerRuntimeSafetyStop(eventType, msg),
      forceRerender: () => renderAll(),
      isObserverUnlocked: () => observerUnlocked,
      isStorageHealthy: () => storageHealthy
    };
    document.body.dataset.experienceReady = "1";
  }
}

if (typeof document !== "undefined") {
  init().catch((err) => {
    showStorageError("Başlatma hatası", String(err?.message || err));
  });
}
