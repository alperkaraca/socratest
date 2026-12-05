import { explainProofTr } from "../reasoning/proof.js";
/**
 * Doğrulanmış deterministik SADE graf bulgularını (kapsam belirsizliği,
 * bağlam farkı, istisna, doğrudan çelişki, değer gerilimi) Sokratik takip ipuçlarına
 * ve arayüzde denetlenebilir kaynak-ilişki kartlarına çevirir.
 */

const MODALITY_LABELS = {
  descriptive: "Durum tespiti",
  normative: "Kural / norm",
  evaluative: "Değer yargısı"
};

const RELATION_LABELS = {
  contradicts: "Doğrudan Çelişki",
  conditional_tension: "Koşullu Gerilim",
  scope_uncertain: "Kapsam Belirsizliği",
  context_difference: "Bağlam Farkı",
  value_tension: "Değer Gerilimi",
  exception_to: "İstisna",
  blocks: "Kuralı Durduran İstisna",
  implies: "Mantıksal Çıkarım",
  supports: "Destekler",
  qualifies: "Koşullandırır",
  depends_on: "Dayanır",
  revises: "Revize Eder",
  synthesizes: "Sentezler"
};

export function getRelationLabelTr(relation) {
  return RELATION_LABELS[relation] || relation;
}

function summarizeNode(node) {
  return {
    id: node.id,
    quote: node.quote || node.statement,
    statement: node.statement,
    scope: node.scope || "genel",
    modality: node.modality || "descriptive",
    modalityLabel: MODALITY_LABELS[node.modality] || node.modality || "",
    negated: Boolean(node.negated),
    kind: node.kind || "literal",
    status: node.status || "user_confirmed",
    stageLabel: node.stageLabel || (node.status === "derived" ? "Türetilmiş Çıkarım" : "Onaylı Önerme"),
    ruleId: node.ruleId || null,
    proof: Array.isArray(node.proof) ? [...node.proof] : []
  };
}

export function buildSocraticFollowUpHints(graph) {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return [];
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const hints = [];

  for (const edge of graph.edges) {
    const src = byId.get(edge.source);
    const tgt = byId.get(edge.target);
    if (!src || !tgt) continue;

    const id = `sade_${edge.relation}_${edge.source}_${edge.target}`;
    const propA = summarizeNode(src);
    const propB = summarizeNode(tgt);

    if (edge.relation === "contradicts") {
      hints.push({
        id,
        type: "contradicts",
        typeLabel: RELATION_LABELS.contradicts,
        sourceId: edge.source,
        targetId: edge.target,
        propA,
        propB,
        focus: `${src.statement} ↔ ${tgt.statement}`,
        rationale: `Her iki önerme de aynı bağlamda (“${src.scope}”) ve aynı kipte (${propA.modalityLabel}) aynı atom için karşıt yargı bildiriyor.`,
        prompt: `Aynı kapsamda (“${src.scope}”) birbirini dışlayan iki yargı oluştu. Hangisini temel ilken olarak koruyorsun, yoksa aralarına bir koşul mu eklemek istersin?`
      });
    } else if (edge.relation === "conditional_tension") {
      hints.push({
        id,
        type: "conditional_tension",
        typeLabel: RELATION_LABELS.conditional_tension,
        sourceId: edge.source,
        targetId: edge.target,
        propA,
        propB,
        focus: `${src.statement} ↔ ${tgt.statement}`,
        rationale: `Aynı koşullar ve kapsam altında karşıt sonuçlara giden iki koşullu/istisnalı önerme tespit edildi.`,
        prompt: `Aynı koşullarda karşıt sonuçlara varan iki kural onayladın. Bu iki kuraldan hangisine bir istisna eklemek istersin?`
      });
    } else if (edge.relation === "scope_uncertain") {
      hints.push({
        id,
        type: "scope_uncertain",
        typeLabel: RELATION_LABELS.scope_uncertain,
        sourceId: edge.source,
        targetId: edge.target,
        propA,
        propB,
        focus: `${src.statement} ↔ ${tgt.statement}`,
        rationale: `İki önerme karşıt yönlü ancak en az birinin kapsamı “belirsiz”; kapsam netleştirilmeden kesin çelişki sayılmaz.`,
        prompt: "İki ifadenin kapsamı belirsiz görünüyor; bunları her durum için mi yoksa yalnızca belirli bir bağlam için mi savunuyorsun?"
      });
    } else if (edge.relation === "context_difference") {
      hints.push({
        id,
        type: "context_difference",
        typeLabel: RELATION_LABELS.context_difference,
        sourceId: edge.source,
        targetId: edge.target,
        propA,
        propB,
        focus: `${src.scope} / ${tgt.scope}`,
        rationale: `İlk önerme “${src.scope}” (${propA.modalityLabel}), ikinci önerme “${tgt.scope}” (${propB.modalityLabel}) bağlamında; farklı bağlam/kip taşıdıkları için mantıksal çelişki sayılmazlar.`,
        prompt: `Bir yargın “${src.scope}”, diğeri “${tgt.scope}” bağlamında geçerli görünüyor. Bu iki alan arasındaki sınırı hangi ilkeyle çiziyorsun?`
      });
    } else if (edge.relation === "value_tension") {
      hints.push({
        id,
        type: "value_tension",
        typeLabel: RELATION_LABELS.value_tension,
        sourceId: edge.source,
        targetId: edge.target,
        propA,
        propB,
        focus: `${src.statement} ↔ ${tgt.statement}`,
        rationale: `Aynı kavram (“${src.concept}”) etrafında farklı değer öncelikleri (ör. ${(src.values || []).join(", ")} vs. ${(tgt.values || []).join(", ")}) gerilim oluşturuyor; mantıksal çelişki değildir.`,
        prompt: `Aynı kavramda farklı değer önceliklerini savundun. İkisi çatıştığında hangisine öncelik verirsin?`
      });
    } else if (edge.relation === "exception_to" || edge.relation === "blocks") {
      hints.push({
        id,
        type: edge.relation,
        typeLabel: RELATION_LABELS[edge.relation],
        sourceId: edge.source,
        targetId: edge.target,
        propA,
        propB,
        focus: `${src.statement} → ${tgt.statement}`,
        rationale: `Belirtilen istisna (“${edge.detail || src.statement}”), genel kuralın bu bağlamda uygulanmasını durduruyor.`,
        prompt: "Belirttiğin istisna, genel kuralın uygulanmasını durduruyor. Bu istisna dışında kuralın hâlâ bağlayıcı olduğunu düşünüyor musun?"
      });
    }
  }
  return hints;
}

export function buildMultiLogicFollowUpHints(reasoning) {
  if (!reasoning || typeof reasoning !== "object") return [];
  const hints = [];

  for (const c of (reasoning.contradictions || []).slice(0, 2)) {
    hints.push({
      type: "formal_contradiction",
      relation: "contradicts",
      promptTr: `"${c.formula}" konusunda aynı bağlamda (${c.scope}) hem olumlu hem olumsuz bir yargı ortaya çıktı. Bu iki ifadeyi hangi koşul veya bağlam farkıyla ayırmak istersin?`
    });
  }
  for (const df of (reasoning.deonticFindings || []).slice(0, 2)) {
    hints.push({
      type: "normative_conflict",
      relation: df.relation,
      promptTr: df.subtype === "normative_exception_candidate"
        ? "Bu ilkeyi mutlak bir yükümlülük olarak mı, yoksa belirli koşullarda istisnası bulunan bir değer olarak mı görüyorsun?"
        : "Aynı bağlamda çatışan iki normatif ilke (yükümlülük/yasak/izin) belirdi. Bu ilkelerden biri belirli bir koşulda öncelikli mi olmalı?"
    });
  }
  for (const def of (reasoning.defeated || []).slice(0, 2)) {
    hints.push({
      type: "defeasible_exception",
      relation: "defeats",
      promptTr: `Genel kuralın bir istisna nedeniyle (${def.conclusionFormula}) geri çekildi. Bu kuralın sınırlarını başka hangi istisnalar belirler?`
    });
  }
  for (const cd of (reasoning.conflictingDefaults || []).slice(0, 1)) {
    hints.push({
      type: "conflicting_defaults",
      relation: "underdetermined",
      promptTr: "İki genel ilken bu durumda karşıt sonuçlar üretiyor. Hangi ilkenin hangi koşulda ağır basacağına nasıl karar verirsin?"
    });
  }
  for (const d of (reasoning.derived || []).slice(0, 2)) {
    const pr = (reasoning.proofs || []).find(p => p.conclusionId === d.id);
    hints.push({
      type: "derived_conclusion",
      relation: d.status === "defeasible" ? "derives" : "entails",
      formula: d.statement,
      explanationTr: pr ? explainProofTr(pr) : "",
      promptTr: `Onayladığın öncüllerden "${d.statement}" sonucu çıkıyor. Bu sonucu kabul ediyor musun, yoksa öncüllerden birine koşul veya istisna eklemek ister misin?`
    });
  }
  return hints;
}
