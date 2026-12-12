/**
 * Dialogue View Presentation Module (Frontend Modularization Phase 3A).
 * Pure markup builders for the active Socratic dialogue stage, stepper,
 * reflection card, Omega semantic draft reviewer, and status footer.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildDialogueStepperMarkup({
  stages = [],
  currentStage = 1,
  escapeHtml = defaultEscapeHtml
} = {}) {
  return (stages || []).map((st, idx) => {
    const num = idx + 1;
    const isDone = num < currentStage;
    const isActive = num === currentStage;
    const dotStyle = isActive
      ? "background: var(--terracotta); color: #FCF9F2; border-color: var(--terracotta);"
      : isDone
        ? "background: var(--olive); color: #FCF9F2; border-color: var(--olive);"
        : "background: var(--surface); color: var(--ink-muted); border-color: var(--border-strong);";
    return `
          <div class="flex items-center ${idx < stages.length - 1 ? "flex-1" : ""}">
            <div class="flex flex-col items-center gap-1">
              <div class="w-7 h-7 rounded-full border text-xs font-serif-display font-bold flex items-center justify-center transition-all" style="${dotStyle}">
                ${isDone ? "✓" : escapeHtml(st.roman)}
              </div>
              <span class="text-[10px] uppercase tracking-wider font-medium hidden sm:block" style="color: ${isActive ? "var(--ink)" : "var(--ink-muted)"};">${escapeHtml(st.name)}</span>
            </div>
            ${idx < stages.length - 1 ? `<div class="h-px flex-1 mx-2 transition-colors" style="background: ${isDone ? "var(--olive)" : "var(--border)"};"></div>` : ""}
          </div>
        `;
  }).join("");
}

export function buildDialogueLoadingMarkup({
  stageCounterLabel = "",
  guidedDialogue = false,
  stepperHtml = "",
  socratestImg = "",
  hasTranscript = false,
  escapeHtml = defaultEscapeHtml
} = {}) {
  return `
          <section class="animate-stage">
            <div class="mb-6">
              <div class="flex items-center justify-between gap-2 mb-4">
                <span class="text-xs font-medium" style="color: var(--ink-muted);">Hibrit motor hazırlanıyor...</span>
                <span class="text-xs font-medium" style="color: var(--ink-muted);">${escapeHtml(stageCounterLabel)}</span>
              </div>
              ${guidedDialogue ? "" : `<div class="flex items-center justify-between px-1">${stepperHtml}</div>`}
            </div>

            <div class="marble-card rounded-3xl p-10 sm:p-12 text-center">
              <div class="w-16 h-16 rounded-full overflow-hidden border-2 mx-auto mb-4 thinking-pulse" style="border-color: var(--gold);">
                <img src="${socratestImg}" alt="Socrates düşünüyor" class="w-full h-full object-cover" />
              </div>
              <h2 class="font-serif-display text-2xl sm:text-3xl font-semibold mb-2" style="color: var(--ink);">
                Socrates ilkelerini tartıyor...
              </h2>
              <p class="text-xs sm:text-sm max-w-md mx-auto" style="color: var(--ink-muted);">
                ${hasTranscript
                  ? "Bu oturumdaki önceki yanıtların ışığında yeni bir Sokratik soru hazırlanıyor."
                  : "Seçtiğin konu için ilk Sokratik soru hazırlanıyor."}
              </p>
            </div>
          </section>
        `;
}

export function buildDialogueReflectionMarkup({
  node = null,
  socratestImg = "",
  lastFallacyNote = null,
  lastFollowUpHint = null,
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!node?.reflection) return "";
  return `
        <div class="mb-5 p-4 sm:p-5 rounded-2xl border flex items-start gap-3.5" style="background: color-mix(in srgb, var(--gold-soft) 55%, var(--surface)); border-color: var(--border);">
          <div class="w-10 h-10 rounded-full overflow-hidden border shrink-0 mt-0.5" style="border-color: var(--gold);">
            <img src="${socratestImg}" alt="Socrates" class="w-full h-full object-cover" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 mb-1 flex-wrap">
              <span class="text-[11px] uppercase tracking-[0.16em] font-semibold" style="color: var(--gold);">Socrates'in Çıkarımı</span>
              ${node.elenchusBadge ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--terracotta-soft); color: var(--terracotta);">ÇELİŞKİ TESPİTİ</span>` : ""}
            </div>
            <p class="text-sm leading-relaxed" style="color: var(--ink);">${escapeHtml(node.reflection)}</p>
            ${node.elenchusBadge ? `
              <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div class="p-2.5 rounded-xl border" style="background: var(--surface); border-color: var(--border);">
                  <span class="block text-[10px] uppercase tracking-wider font-semibold mb-0.5" style="color: var(--ink-muted);">1. Kabul Edilen İlke</span>
                  <span style="color: var(--ink);">${escapeHtml(node.elenchusBadge.a)}</span>
                </div>
                <div class="p-2.5 rounded-xl border" style="background: var(--surface); border-color: var(--terracotta);">
                  <span class="block text-[10px] uppercase tracking-wider font-semibold mb-0.5" style="color: var(--terracotta);">2. Gerilim Yaratan İlke</span>
                  <span style="color: var(--ink);">${escapeHtml(node.elenchusBadge.b)}</span>
                </div>
              </div>
            ` : ""}
            ${lastFallacyNote ? `
              <div class="mt-3 p-3 rounded-xl border text-xs" style="background: var(--surface); border-color: var(--gold);">
                <div class="flex items-center gap-1.5 font-semibold mb-0.5" style="color: var(--gold);">
                  <i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i>
                  <span>Mantık & Safsata Notu: ${escapeHtml(lastFallacyNote.name)}</span>
                </div>
                <p style="color: var(--ink-secondary);">${escapeHtml(lastFallacyNote.explanation)}</p>
              </div>
            ` : ""}
            ${lastFollowUpHint ? `
              <div class="mt-3 p-3 rounded-xl border text-xs" style="background: var(--surface); border-color: var(--terracotta);">
                <div class="flex items-center gap-1.5 font-semibold mb-0.5" style="color: var(--terracotta);">
                  <i data-lucide="compass" class="w-3.5 h-3.5"></i>
                  <span>Sokratik Takip İpucu</span>
                </div>
                <p style="color: var(--ink-secondary);">${escapeHtml(lastFollowUpHint.prompt)}</p>
              </div>
            ` : ""}
          </div>
        </div>
      `;
}

export function buildOmegaDraftReviewMarkup({
  pendingOmegaDraft = null,
  semanticLocalOnly = false,
  semanticCategoryLabelsTr = {},
  summarizeSemanticDraftsTr = () => "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!pendingOmegaDraft || !Array.isArray(pendingOmegaDraft.claims)) return "";

  return `
              <div id="omegaDraftReviewCard" class="mt-3 p-4 sm:p-5 rounded-2xl border space-y-3.5 animate-stage" style="background: var(--bg); border-color: var(--gold);">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div class="text-xs font-semibold flex items-center gap-1.5 mb-1" style="color: var(--gold);">
                      <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                      <span>Seni doğru anladığımdan emin olalım (${pendingOmegaDraft.claims.length} ${pendingOmegaDraft.claims.length > 1 ? "ayrı iddia" : "iddia"})</span>
                    </div>
                    <p class="text-[11px] leading-relaxed" style="color: var(--ink-muted);">
                      ${escapeHtml(pendingOmegaDraft.summaryTr || summarizeSemanticDraftsTr(pendingOmegaDraft.claims))}
                    </p>
                  </div>
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span id="semanticSourceBadge" class="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border" style="${pendingOmegaDraft.provider === "gemini" ? "background: var(--olive-soft); border-color: var(--olive); color: var(--olive);" : "background: var(--surface); border-color: var(--border-strong); color: var(--ink-secondary);"}">
                      ${pendingOmegaDraft.isLoadingSemantic ? "Gemini Semantik Analiz bekleniyor…" : escapeHtml(pendingOmegaDraft.sourceLabel || "Yerel Semantik Yedek")}
                    </span>
                  </div>
                </div>
                ${pendingOmegaDraft.isFallback && pendingOmegaDraft.fallbackDetail ? `
                  <div class="text-[11px] px-3 py-1.5 rounded-lg border" style="background: var(--surface); border-color: var(--border); color: var(--ink-muted);">
                    ${escapeHtml(pendingOmegaDraft.fallbackDetail)}
                  </div>
                ` : ""}
                <div class="space-y-3">
                  ${pendingOmegaDraft.claims.map((claim, idx) => `
                    <div class="p-3 rounded-xl border space-y-2.5" style="background: var(--surface); border-color: var(--border);">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <label class="flex items-center gap-2 cursor-pointer text-[11px] font-semibold" style="color: var(--terracotta);">
                          <input id="draftIncludeCheckbox_${idx}" type="checkbox" class="draft-include-checkbox rounded" data-claim-idx="${idx}" ${claim.included !== false ? "checked" : ""} />
                          <span class="uppercase tracking-[0.12em] text-[10px] font-bold">İddia ${idx + 1}</span>
                        </label>
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="px-2 py-0.5 rounded-full text-[10px] border" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
                            ${escapeHtml(semanticCategoryLabelsTr[claim.semanticCategory] || "Önerme")}
                          </span>
                          ${claim.kind === "unformalized" ? `
                            <span class="px-2 py-0.5 rounded-full text-[10px] border" style="background: var(--gold-soft); border-color: var(--gold); color: var(--ink);">
                              Biçimsel çıkarıma katılmaz
                            </span>
                          ` : ""}
                        </div>
                      </div>
                      <p class="text-xs italic leading-relaxed" style="color: var(--ink);">“${escapeHtml(claim.quote)}”</p>
                      ${claim.fuzzyCandidate && claim.fuzzyCandidate.isFuzzyCandidate ? `
                        <div data-fuzzy-draft-card="true" class="p-2.5 rounded-xl border text-[11px] space-y-2" style="background: var(--gold-soft); border-color: var(--olive); color: var(--ink);">
                          <div class="font-semibold">Dereceli Kavram Netleştirmesi (${escapeHtml(claim.fuzzyCandidate.targetConceptLabel || claim.fuzzyCandidate.targetConcept || "Kavram")} · Bağlam: ${escapeHtml(claim.fuzzyCandidate.context || "genel")})</div>
                          <p class="leading-relaxed">${escapeHtml(claim.fuzzyCandidate.clarificationQuestionTr || "Bu kavramın farklı koşullarda kısmen gerçekleşebileceğini mi düşünüyorsun?")}</p>
                          <div class="space-y-1">
                            <label for="draftFuzzyQualitative_${idx}" class="block text-[10px] font-semibold">Nitel değerlendirme (sayısal atama yapmaz):</label>
                            <select id="draftFuzzyQualitative_${idx}" data-fuzzy-qualitative-select="true" class="w-full rounded-lg border px-2 py-1 text-xs" style="background: var(--bg); border-color: var(--border); color: var(--ink);">
                              <option value="skip">Seçmeden devam et (sayısal modelleme yok)</option>
                              <option value="degrees_exist">Evet, bu kavramın dereceleri vardır.</option>
                              <option value="depends_on_context">Koşullara göre değişir.</option>
                              <option value="binary_reject">Hayır, ya vardır ya yoktur (dereceli adayı reddet).</option>
                              <option value="unsure">Henüz emin değilim.</option>
                              <option value="own_explanation">Kendi açıklamamı yapmak istiyorum.</option>
                            </select>
                          </div>
                          <details class="pt-1" data-formal-details="true">
                            <summary class="cursor-pointer select-none font-medium text-[10px]" style="color: var(--ink-secondary);">İsteğe bağlı sayısal derece ayrıntısı (0–1)</summary>
                            <div class="mt-2 space-y-2">
                              <label class="flex items-center gap-1.5 cursor-pointer font-medium">
                                <input id="draftEnableFuzzyNumeric_${idx}" type="checkbox" />
                                <span>Bu bağlam için kendi derece değerimi (0–1) onaylayarak ekle</span>
                              </label>
                              <div id="draftFuzzyNumericFields_${idx}" class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                <div>
                                  <label for="draftFuzzyContext_${idx}" class="block text-[10px] font-semibold">Bağlam etiketi</label>
                                  <input id="draftFuzzyContext_${idx}" type="text" maxlength="48" value="${escapeHtml(claim.fuzzyCandidate.context || claim.scope || "düşünsel")}" class="w-full rounded-lg border px-2 py-1 text-xs" style="background: var(--bg); border-color: var(--border); color: var(--ink);" />
                                </div>
                                <div>
                                  <label for="draftFuzzyDegree_${idx}" class="block text-[10px] font-semibold">Üyelik derecesi (0.00 – 1.00, boş bırakılabilir)</label>
                                  <input id="draftFuzzyDegree_${idx}" type="number" min="0" max="1" step="0.05" placeholder="Örn: 0.80" class="w-full rounded-lg border px-2 py-1 text-xs" style="background: var(--bg); border-color: var(--border); color: var(--ink);" />
                                </div>
                              </div>
                            </div>
                          </details>
                        </div>
                      ` : (claim.formalAstCandidate && claim.formalAstCandidate.ast ? `
                        <details class="p-2.5 rounded-xl border text-[11px]" data-formal-details="true" style="background: var(--bg); border-color: var(--border);">
                          <summary class="cursor-pointer select-none font-medium" style="color: var(--ink-secondary);">Biçimsel temsil ve SADE ayrıntıları (isteğe bağlı)</summary>
                          <div class="mt-2 space-y-1.5">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                              <span class="font-semibold" style="color: var(--olive);">Biçimsel Mantık Önizlemesi (${escapeHtml(claim.formalAstCandidate.logicType)})</span>
                              <code class="text-[10px] px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border); color: var(--ink);">${escapeHtml(claim.formalAstCandidate.formula)}</code>
                            </div>
                            <p class="leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(claim.formalAstCandidate.explanationTr || "")}</p>
                            <label class="flex items-center gap-1.5 cursor-pointer font-medium" style="color: var(--ink);">
                              <input id="draftConfirmAstCheckbox_${idx}" type="checkbox" ${claim.confirmFormalAst !== false ? "checked" : ""} />
                              <span>Bu biçimsel mantık temsilini onaylıyorum (SADE çoklu-mantık çıkarımına katılsın)</span>
                            </label>
                          </div>
                        </details>
                      ` : (claim.kind === "unformalized" && claim.formalizationReason ? `
                        <p class="text-[11px] leading-relaxed" style="color: var(--ink-muted);">
                          ${escapeHtml(claim.formalizationReason)}
                        </p>
                      ` : ""))}
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div class="space-y-1">
                          <label for="draftScopeInput_${idx}" class="block font-semibold text-[11px]" style="color: var(--ink);">1. Hangi durum için geçerli?</label>
                          <input id="draftScopeInput_${idx}" type="text" maxlength="50" value="${escapeHtml(claim.scope)}" placeholder="Örn: genel, baskı altında, iş..." class="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none" style="background: var(--bg); border-color: var(--border); color: var(--ink);" />
                          <div class="flex flex-wrap gap-1">
                            <button type="button" data-claim-idx="${idx}" data-scope-preset="genel" class="draft-scope-preset px-2 py-0.5 rounded-full text-[10px] border transition-colors" style="background: var(--bg); border-color: var(--border); color: var(--ink-muted);">Her zaman</button>
                            <button type="button" data-claim-idx="${idx}" data-scope-preset="belirsiz" class="draft-scope-preset px-2 py-0.5 rounded-full text-[10px] border transition-colors" style="background: var(--bg); border-color: var(--border); color: var(--ink-muted);">Duruma göre</button>
                          </div>
                        </div>
                        <div class="space-y-1">
                          <label for="draftModalitySelect_${idx}" class="block font-semibold text-[11px]" style="color: var(--ink);">2. Bu cümleyle ne yapıyorsun?</label>
                          <select id="draftModalitySelect_${idx}" class="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none" style="background: var(--bg); border-color: var(--border); color: var(--ink);">
                            <option value="descriptive" ${claim.modality === "descriptive" ? "selected" : ""}>Olan bir durumu anlatıyorum</option>
                            <option value="normative" ${claim.modality === "normative" ? "selected" : ""}>Olması gereken bir kural koyuyorum</option>
                            <option value="evaluative" ${claim.modality === "evaluative" ? "selected" : ""}>İyi / kötü diye değer biçiyorum</option>
                          </select>
                        </div>
                        <div class="space-y-1">
                          <label for="draftPolaritySelect_${idx}" class="block font-semibold text-[11px]" style="color: var(--ink);">3. Yargının yönü ne?</label>
                          <select id="draftPolaritySelect_${idx}" class="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none" style="background: var(--bg); border-color: var(--border); color: var(--ink);">
                            <option value="affirmative" ${!claim.negated ? "selected" : ""}>Olumlu — bunu savunuyorum</option>
                            <option value="negated" ${claim.negated ? "selected" : ""}>Olumsuz — buna karşı çıkıyorum</option>
                          </select>
                        </div>
                      </div>
                      <details class="text-[11px] pt-1" style="color: var(--ink-muted);">
                        <summary class="cursor-pointer select-none font-medium" style="color: var(--ink-secondary);">Teknik semantik ayrıntılar (isteğe bağlı)</summary>
                        <div class="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-2 rounded-lg border text-[10px]" style="background: var(--bg); border-color: var(--border);">
                          <div><strong>Tür:</strong> ${escapeHtml(claim.kind || "unformalized")}</div>
                          <div><strong>Durum:</strong> ${escapeHtml(claim.formalizationStatus || "formalized")}</div>
                          <div><strong>Konuşmacı:</strong> ${escapeHtml(claim.speaker || "user")}${claim.attribution ? ` (${escapeHtml(claim.attribution)})` : ""}</div>
                          <div><strong>Niceleyici:</strong> ${escapeHtml(claim.quantifier || "unspecified")}</div>
                          <div><strong>Olumsuzlama:</strong> ${escapeHtml(claim.negationScope || "none")}</div>
                          <div><strong>Epistemik:</strong> ${escapeHtml(claim.epistemicStatus || "certain")}</div>
                          <div><strong>Zaman:</strong> ${escapeHtml(claim.temporalContext || "genel")}</div>
                          <div><strong>Durum Bağlamı:</strong> ${escapeHtml(claim.situationalContext || "genel")}</div>
                          <div><strong>Atom:</strong> <code>${escapeHtml(claim.atom || "—")}</code></div>
                        </div>
                      </details>
                    </div>
                  `).join("")}
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]" style="color: var(--ink-muted);">
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input id="semanticLocalOnlyToggle" type="checkbox" ${semanticLocalOnly ? "checked" : ""} />
                    <span>Önerme ayrıştırmasını yalnızca bu cihazda yap (önizleme metni sunucuya gönderilmez)</span>
                  </label>
                </div>
                ${pendingOmegaDraft.stale ? `
                  <div class="text-[11px] px-3 py-1.5 rounded-lg border" style="background: var(--gold-soft); border-color: var(--gold); color: var(--ink);">
                    Metin değişti — onayladığında taslak güncel metne göre yenilenecektir.
                  </div>
                ` : ""}
                <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button id="cancelDraftBtn" type="button" class="btn-ghost px-3.5 py-1.5 rounded-full text-xs font-medium">Vazgeç</button>
                  <button id="skipFormalSendBtn" type="button" class="btn-ghost px-3.5 py-1.5 rounded-full text-xs font-medium" style="border-color: var(--border-strong); color: var(--ink-secondary);">Biçimsel Analiz Olmadan Gönder</button>
                  <button id="confirmDraftSendBtn" type="button" class="btn-primary px-4 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5">
                    <span>Seçilenleri Onayla ve Gönder</span>
                    <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            `;
}

export function buildDialogueViewMarkup({
  consistency = 100,
  activeModeStages = [],
  dialogueMode = "standard",
  stage = 1,
  adaptiveDeepeningUsed = false,
  guidedDialogue = false,
  isLoading = false,
  hasTranscript = false,
  node = null,
  socratestImg = "",
  greekLetters = [],
  devMode = false,
  activeSource = "local",
  lastFallacyNote = null,
  lastFollowUpHint = null,
  rememberedGuidedPreference = null,
  privacyMode = "hybrid",
  customDraft = "",
  pendingOmegaDraft = null,
  semanticLocalOnly = false,
  semanticCategoryLabelsTr = {},
  summarizeSemanticDraftsTr = () => "",
  axiomsCount = 0,
  tensionsCount = 0,
  guidedFollowUpControlsHtml = "",
  guidedPreferenceMemoryHtml = "",
  followUpFeedbackHtml = "",
  knowledgeNotesHtml = "",
  reasoningProfileHtml = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const baseDisplayStages = dialogueMode === "devils_advocate" ? Math.max(5, stage) : activeModeStages.length;
  const isExtraDeepeningTurn = Boolean(adaptiveDeepeningUsed && stage > baseDisplayStages);
  const totalDisplayStages = Math.max(baseDisplayStages, stage);
  const stageCounterLabel = isExtraDeepeningTurn
    ? "Ek Derinleşme Turu"
    : `${guidedDialogue ? "Soru" : "Aşama"} ${stage} / ${totalDisplayStages}`;

  const stepperHTML = buildDialogueStepperMarkup({
    stages: activeModeStages,
    currentStage: stage,
    escapeHtml
  });

  if (isLoading) {
    return buildDialogueLoadingMarkup({
      stageCounterLabel,
      guidedDialogue,
      stepperHtml: stepperHTML,
      socratestImg,
      hasTranscript,
      escapeHtml
    });
  }

  if (!node) return "";

  const reflectionHTML = buildDialogueReflectionMarkup({
    node,
    socratestImg,
    lastFallacyNote,
    lastFollowUpHint,
    escapeHtml
  });

  const optionsHTML = (node.options || []).map((opt, idx) => `
        <button type="button" data-option-index="${idx}" class="choice-card w-full text-left p-4 sm:p-5 rounded-2xl flex items-start gap-3.5 group">
          <span class="greek-badge w-8 h-8 rounded-full flex items-center justify-center font-serif-display text-lg font-bold shrink-0 mt-0.5 transition-colors">
            ${escapeHtml(greekLetters[idx] || (idx + 1))}
          </span>
          <div class="flex-1 min-w-0">
            <div class="font-medium text-sm sm:text-[15px] leading-snug mb-1" style="color: var(--ink);">${escapeHtml(opt.label)}</div>
            ${opt.sub ? `<div class="text-xs sm:text-[13px] leading-relaxed" style="color: var(--ink-muted);">${escapeHtml(opt.sub)}</div>` : ""}
          </div>
          <i data-lucide="chevron-right" class="w-4 h-4 shrink-0 mt-1.5 opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" style="color: var(--terracotta);"></i>
        </button>
      `).join("");

  const sourceBadge = devMode
    ? (activeSource === "gemini"
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--olive-soft); color: var(--olive);">Gemini Hibrit</span>`
        : `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--gold-soft); color: var(--gold);">Yerleşik Motor</span>`)
    : "";

  const omegaDraftHtml = buildOmegaDraftReviewMarkup({
    pendingOmegaDraft,
    semanticLocalOnly,
    semanticCategoryLabelsTr,
    summarizeSemanticDraftsTr,
    escapeHtml
  });

  return `
        <section class="animate-stage">
          <div class="mb-6">
            <div class="flex items-center justify-between gap-2 mb-4">
              <div class="flex items-center gap-2">
                ${stage > 1 ? `
                  <button id="stepBackBtn" type="button" class="btn-ghost px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5">
                    <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                    <span>Önceki Adım</span>
                  </button>
                ` : guidedDialogue ? "" : `
                  <button id="shuffleQuestionBtn" type="button" class="btn-ghost px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5">
                    <i data-lucide="shuffle" class="w-3.5 h-3.5" style="color: var(--terracotta);"></i>
                    <span>Rastgele Soru Değiştir</span>
                  </button>
                `}
              </div>
              <div class="flex items-center gap-2 flex-wrap justify-end">
                ${sourceBadge}
                ${dialogueMode === "devils_advocate" ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--terracotta-soft); color: var(--terracotta);">Devil's Advocate</span>` : ""}
                ${dialogueMode === "devils_advocate" && stage >= 4 ? `
                  <button id="finishEarlyTopBtn" type="button" class="px-3 py-1 rounded-full text-xs font-semibold border transition-all hover:opacity-90 flex items-center gap-1" style="background: var(--olive-soft); border-color: var(--olive); color: var(--olive);">
                    <span>Senteze Geç</span>
                    <i data-lucide="arrow-right" class="w-3 h-3"></i>
                  </button>
                ` : ""}
                <span class="text-xs font-medium" style="color: var(--ink-muted);">${escapeHtml(stageCounterLabel)}</span>
              </div>
            </div>

            ${guidedDialogue ? "" : `<div class="flex items-center justify-between px-1">${stepperHTML}</div>`}
          </div>

          ${reflectionHTML}

          <div class="marble-card rounded-3xl p-6 sm:p-8 mb-5">
            ${guidedDialogue ? "" : `<div class="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] font-semibold mb-3" style="color: var(--terracotta);">
              <span class="w-1.5 h-1.5 rounded-full" style="background: var(--terracotta);"></span>
              <span>${escapeHtml(node.tag)}</span>
            </div>`}

            <h2 ${guidedDialogue ? 'id="guidedQuestion" aria-live="polite"' : ""} class="font-serif-display text-2xl sm:text-[32px] font-semibold leading-[1.24] tracking-tight mb-3" style="color: var(--ink);">
              ${escapeHtml(node.question)}
            </h2>

            ${node.context ? `<p class="text-xs sm:text-sm italic leading-relaxed" style="color: var(--ink-muted);">${escapeHtml(node.context)}</p>` : ""}
            ${node.guidedBase ? `
              <p id="guidedFollowUpExample" class="mt-2 text-sm leading-relaxed" style="color: var(--ink-secondary);"
                ${node.adaptiveFollowUp?.hint ? "" : "hidden"}>${escapeHtml(node.adaptiveFollowUp?.hint || "")}</p>
              ${guidedFollowUpControlsHtml}
              ${node.guidedBase.variants || rememberedGuidedPreference ? guidedPreferenceMemoryHtml : ""}
            ` : ""}
            ${node.adaptiveFollowUp ? `
              <details id="adaptiveFollowUpReason" class="mt-3 text-sm" style="color: var(--ink-secondary);">
                <summary class="cursor-pointer font-semibold" style="color: var(--ink);">Neden bu soru?</summary>
                ${node.adaptiveFollowUp.sources ? `
                  <ul class="mt-2 space-y-1">
                    ${node.adaptiveFollowUp.sources.map((source) => `
                      <li class="border-l-2 pl-3 break-words" style="border-color: var(--gold);">
                        <span class="font-semibold">${escapeHtml(source.stage)}. adım</span> · <q>${escapeHtml(source.quote)}</q>
                      </li>
                    `).join("")}
                  </ul>
                ` : node.adaptiveFollowUp.quote ? `
                  <blockquote class="mt-2 border-l-2 pl-3" style="border-color: var(--gold);">
                    <span class="font-semibold">Yanıtındaki gerekçe</span> · <q>${escapeHtml(node.adaptiveFollowUp.quote)}</q>
                  </blockquote>
                ` : ""}
                <p ${node.guidedBase ? 'id="guidedFollowUpExplanation"' : ""} class="mt-2">${escapeHtml(node.adaptiveFollowUp.explanation)}</p>
              </details>
            ` : ""}
            ${followUpFeedbackHtml}
          </div>

          ${optionsHTML ? `<div class="space-y-3 mb-5">
            ${optionsHTML}
          </div>` : ""}

          <!-- Serbest Tartışma Kutusu -->
          <div class="marble-card rounded-2xl p-4 sm:p-5 mb-6">
            ${guidedDialogue ? "" : knowledgeNotesHtml}
            <div class="flex items-center justify-between gap-2 mb-2.5 mt-3">
              <div class="flex items-center gap-2">
                <span class="greek-badge w-6 h-6 rounded-full flex items-center justify-center font-serif-display text-sm font-bold">Ω</span>
                <span class="text-xs font-semibold uppercase tracking-[0.14em]" style="color: var(--ink-secondary);">${optionsHTML ? "Veya Kendi Düşünceni Yaz" : "Kendi Yanıtını Yaz"}</span>
              </div>
              <span id="customCharCount" class="text-[11px]" style="color: var(--ink-muted);">0 / 280</span>
            </div>
            ${guidedDialogue ? "" : `<div class="flex flex-wrap items-center justify-between gap-2 mb-2.5 px-2.5 py-1.5 rounded-xl border text-[11px]" style="background: var(--bg); border-color: var(--border); color: var(--ink-muted);">
              <label for="privacyModeSelect" class="font-medium flex items-center gap-1.5" style="color: var(--ink-secondary);">
                <i data-lucide="shield-check" class="w-3.5 h-3.5" style="color: var(--olive);"></i>
                <span>Gizlilik & Çalışma Modu:</span>
              </label>
              <select id="privacyModeSelect" class="rounded-lg border px-2 py-1 text-[11px] focus:outline-none" style="background: var(--surface); border-color: var(--border); color: var(--ink);">
                <option value="hybrid" ${privacyMode === "hybrid" ? "selected" : ""}>Hibrit (Semantik + Diyalog sunucu destekli)</option>
                <option value="semantic_local" ${privacyMode === "semantic_local" ? "selected" : ""}>Semantik Yalnızca Yerel (Önerme analizi yerel; diyalog hibrit)</option>
                <option value="full_local" ${privacyMode === "full_local" ? "selected" : ""}>Tamamen Yerel (Metin sunucuya gönderilmez)</option>
              </select>
            </div>
            <p id="dialogueModeScopeNote" class="text-[11px] mb-2.5 leading-relaxed" style="color: var(--ink-muted);">
              ${privacyMode === "full_local"
                ? "Tamamen Yerel mod: Bu adımdaki serbest yanıtın ve sonraki soru üretimi yalnızca tarayıcında işlenir; metin sunucuya gönderilmez."
                : (privacyMode === "semantic_local"
                    ? "Semantik Yalnızca Yerel mod: Önerme ayrıştırması tarayıcıda yapılır (sunucuya gitmez); ancak sonraki diyalog sorusu için yanıt hibrit servise gönderilebilir."
                    : "Hibrit mod: Metnin hem önerme netleştirme hem de sonraki Sokratik soru üretimi için sunucuya gönderilebilir.")}
            </p>`}
            <div class="flex flex-col sm:flex-row gap-2.5">
              <textarea id="customAnswerInput" aria-label="Yanıtın" rows="2" maxlength="280" placeholder="${guidedDialogue && stage === 1 ? "Bence … çünkü …" : optionsHTML ? "Şıklar düşünceni tam yansıtmıyorsa kendi argümanını buraya yaz..." : "Bu soruya kendi cümlelerinle yanıt ver..."}" class="flex-1 rounded-xl border px-3.5 py-2.5 text-sm resize-none focus:outline-none transition-colors" style="background: var(--bg); border-color: var(--border); color: var(--ink);">${pendingOmegaDraft ? escapeHtml(pendingOmegaDraft.rawText) : escapeHtml(customDraft || "")}</textarea>
              <div class="flex sm:flex-col gap-2 shrink-0 sm:self-end">
                ${guidedDialogue ? "" : `<button id="previewDraftBtn" type="button" class="btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5" style="border-color: var(--gold); color: var(--ink);" title="Cümlenin kapsamını ve anlamını göndermeden önce kontrol et">
                  <i data-lucide="check-circle-2" class="w-3.5 h-3.5" style="color: var(--gold);"></i>
                  <span>Önermeyi Netleştir</span>
                </button>`}
                <button id="submitCustomBtn" type="button" class="btn-primary px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5">
                  <span>Yanıtla</span>
                  <i data-lucide="send" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
            ${omegaDraftHtml}
          </div>

          ${guidedDialogue ? "" : `
          ${reasoningProfileHtml}

          <div class="mt-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs" style="background: var(--surface); border-color: var(--border); color: var(--ink-muted);">
            <div class="flex items-center gap-3 flex-wrap">
              <span class="flex items-center gap-1.5">
                <span class="w-2 h-2 rounded-full" style="background: var(--olive);"></span>
                <span>Tutarlılık: <strong style="color: var(--ink);">%${consistency}</strong></span>
              </span>
              <span>·</span>
              <span>Çıkarılan Aksiyom: <strong style="color: var(--ink);">${axiomsCount}</strong></span>
              ${tensionsCount ? `
                <span>·</span>
                <span style="color: var(--terracotta);">Gerilim: <strong>${tensionsCount}</strong></span>
              ` : ""}
            </div>
            <div class="flex items-center gap-3">
              ${dialogueMode === "devils_advocate" && stage >= 4 ? `
                <button id="finishEarlyBtn" type="button" class="px-3 py-1 rounded-full text-xs font-semibold border transition-colors" style="background: var(--olive-soft); border-color: var(--olive); color: var(--olive);">
                  Senteze Geç →
                </button>
              ` : ""}
              <button id="inlineInspectBtn" type="button" class="font-medium underline underline-offset-4 hover:opacity-80" style="color: var(--gold);">
                Algoritma analizini gör
              </button>
            </div>
          </div>`}
        </section>
      `;
}
