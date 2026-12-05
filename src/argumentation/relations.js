/**
 * Socratest Sprint 04 — Argumentation Relations & Bounded Dung Grounded Semantics
 *
 * Strictly separates:
 * - supports vs attacks vs rebuts vs undercuts vs qualifies vs exception_to vs depends_on
 *   vs assumes vs defines vs context_difference vs normative_conflict vs graded_tension
 * - Support relations are NEVER implicitly merged into attack relations.
 * - Unconfirmed attack/support relations are NEVER treated as established facts in grounded semantics.
 * - IN / OUT / UNDECIDED labels represent dialectical acceptability within the confirmed
 *   attack graph ONLY — NEVER empirical truth or absolute validity.
 */
import { ARGUMENTATION_LIMITS, createArgumentRelation } from "./model.js";

const ATTACK_RELATION_TYPES = new Set(["attacks", "rebuts", "undercuts"]);
const UNDERCUT_RE = /(?:bu\s+gerekçe\s+sonucu\s+kanıtlamaz|bağlantı\s+geçersiz|bu\s+nedenle\s+çıkarılamaz|çıkarım\s+kurulamaz|gerekçe\s+yetersiz|alakasız|doğrudan\s+gerektirmez)/i;
const REBUT_RE = /(?:yanlıştır|doğru\s+değildir|geçersizdir|aksine|tam\s+tersine|kabul\s+edilemez|katılmıyorum)/i;
const QUALIFY_RE = /(?:sadece|yalnızca|belli\s+koşullarda|kısmen|genellikle|çoğu\s+zaman)/i;
const NORMATIVE_RE = /(?:malı|meli|zorunda|ödev|hak|adalet|ahlaken|yasaktır|gereklidir)/i;

/**
 * Classifies the argumentative relation between two argument components (A -> B).
 */
export function classifyArgumentRelation(sourceComp, targetComp, options = {}) {
  if (!sourceComp || !targetComp) return null;
  const ctxA = sourceComp.context || "genel";
  const ctxB = targetComp.context || "genel";

  if (ctxA !== ctxB) {
    return createArgumentRelation({
      fromId: sourceComp.componentId,
      toId: targetComp.componentId,
      relationType: "context_difference",
      context: `${ctxA}|${ctxB}`,
      confirmationStatus: "user_confirmed",
      rationaleTr: `İki ifade farklı bağlamlarda (${ctxA} ve ${ctxB}) yer aldığı için doğrudan çelişki değil, bağlam farkıdır.`
    });
  }

  const textA = sourceComp.text || "";
  const textB = targetComp.text || "";

  if (sourceComp.componentType === "exception") {
    return createArgumentRelation({
      fromId: sourceComp.componentId,
      toId: targetComp.componentId,
      relationType: "exception_to",
      context: ctxA,
      confirmationStatus: sourceComp.confirmationStatus,
      rationaleTr: "Kaynak ifade hedef iddiaya istisna getirir."
    });
  }

  if (sourceComp.componentType === "definition") {
    return createArgumentRelation({
      fromId: sourceComp.componentId,
      toId: targetComp.componentId,
      relationType: "defines",
      context: ctxA,
      confirmationStatus: sourceComp.confirmationStatus,
      rationaleTr: "Kaynak ifade hedef kavram için tanım önerir."
    });
  }

  if (UNDERCUT_RE.test(textA)) {
    return createArgumentRelation({
      fromId: sourceComp.componentId,
      toId: targetComp.componentId,
      relationType: "undercuts",
      targetEdgeId: options.targetEdgeId || null,
      context: ctxA,
      confirmationStatus: sourceComp.confirmationStatus,
      rationaleTr: "Kaynak ifade, öncül ile sonuç arasındaki çıkarım bağlantısına (undercutting) itiraz eder."
    });
  }

  if (sourceComp.componentType === "objection" || sourceComp.componentType === "counterargument" || REBUT_RE.test(textA)) {
    if (NORMATIVE_RE.test(textA) && NORMATIVE_RE.test(textB) && options.isNormativePair) {
      return createArgumentRelation({
        fromId: sourceComp.componentId,
        toId: targetComp.componentId,
        relationType: "normative_conflict",
        context: ctxA,
        confirmationStatus: sourceComp.confirmationStatus,
        rationaleTr: "İki normatif ilke/ödev arasında değer çatışması bulunuyor; bu klasik olgusal çelişki değildir."
      });
    }
    return createArgumentRelation({
      fromId: sourceComp.componentId,
      toId: targetComp.componentId,
      relationType: "rebuts",
      context: ctxA,
      confirmationStatus: sourceComp.confirmationStatus,
      rationaleTr: "Kaynak ifade hedef argümanın sonucuna yönelik bir itiraz (rebuttal) sunar; tek başına kesin çürütme değildir."
    });
  }

  if (QUALIFY_RE.test(textA) && sourceComp.componentType !== "reason") {
    return createArgumentRelation({
      fromId: sourceComp.componentId,
      toId: targetComp.componentId,
      relationType: "qualifies",
      context: ctxA,
      confirmationStatus: sourceComp.confirmationStatus,
      rationaleTr: "Kaynak ifade hedef iddianın geçerlilik kapsamını sınırlar."
    });
  }

  if (sourceComp.componentType === "reason" || sourceComp.componentType === "evidence" || sourceComp.componentType === "premise") {
    return createArgumentRelation({
      fromId: sourceComp.componentId,
      toId: targetComp.componentId,
      relationType: "supports",
      context: ctxA,
      confirmationStatus: sourceComp.confirmationStatus,
      rationaleTr: "Kaynak ifade hedef iddiayı destekler."
    });
  }

  return createArgumentRelation({
    fromId: sourceComp.componentId,
    toId: targetComp.componentId,
    relationType: "depends_on",
    context: ctxA,
    confirmationStatus: sourceComp.confirmationStatus,
    rationaleTr: "İki ifade kavramsal bağımlılık ilişkisi taşır."
  });
}

/**
 * Bounded deterministic Dung Grounded Semantics (characteristic function fixpoint).
 *
 * - Operates ONLY over confirmed argument nodes and confirmed attack relations
 *   (`attacks`, `rebuts`, `undercuts`).
 * - Support relations are STRICTLY excluded from the attack graph.
 * - Returns IN / OUT / UNDECIDED labels + explicit caveat that labels are NOT empirical truth.
 */
export function computeGroundedExtension(argumentIds = [], relations = [], options = {}) {
  const limits = { ...ARGUMENTATION_LIMITS, ...(options.limits || {}) };
  const requireConfirmed = options.requireConfirmed !== false;
  const startedAt = Date.now();

  const nodes = [...new Set(argumentIds.filter(Boolean))].slice(0, limits.MAX_ARGUMENT_NODES);
  const nodeSet = new Set(nodes);

  // Build confirmed attack adjacency ONLY (NEVER merge supports into attacks)
  const attackersOf = new Map(nodes.map(id => [id, new Set()]));
  const excludedUnconfirmedAttacks = [];

  for (const rel of Array.isArray(relations) ? relations : []) {
    if (!rel || !ATTACK_RELATION_TYPES.has(rel.relationType)) continue;
    if (!nodeSet.has(rel.fromId) || !nodeSet.has(rel.toId)) continue;
    if (requireConfirmed && rel.confirmationStatus !== "user_confirmed") {
      excludedUnconfirmedAttacks.push(rel.relationId);
      continue;
    }
    attackersOf.get(rel.toId).add(rel.fromId);
  }

  const labels = new Map(nodes.map(id => [id, "UNDECIDED"]));
  let iterations = 0;
  let changed = true;
  let resourceLimited = false;

  while (changed) {
    iterations += 1;
    if (iterations > limits.MAX_GROUNDED_ITERATIONS || Date.now() - startedAt > limits.MAX_COMPUTATION_DURATION_MS) {
      resourceLimited = true;
      break;
    }
    changed = false;

    for (const id of nodes) {
      if (labels.get(id) !== "UNDECIDED") continue;
      const attackers = [...attackersOf.get(id)];
      if (attackers.length === 0 || attackers.every(a => labels.get(a) === "OUT")) {
        labels.set(id, "IN");
        changed = true;
      } else if (attackers.some(a => labels.get(a) === "IN")) {
        labels.set(id, "OUT");
        changed = true;
      }
    }
  }

  const groundedExtension = nodes.filter(id => labels.get(id) === "IN");
  const outNodes = nodes.filter(id => labels.get(id) === "OUT");
  const undecidedNodes = nodes.filter(id => labels.get(id) === "UNDECIDED");

  return {
    semantics: "dung_grounded_bounded",
    status: resourceLimited ? "resource_limit" : "complete",
    iterations,
    labels: Object.fromEntries(labels.entries()),
    groundedExtension,
    outNodes,
    undecidedNodes,
    excludedUnconfirmedAttacks,
    caveatTr: "IN / OUT / UNDECIDED etiketleri yalnızca onaylanmış saldırı grafiğindeki diyalektik kabul edilebilirliği gösterir; ampirik gerçeklik veya mutlak doğruluk anlamına gelmez."
  };
}
