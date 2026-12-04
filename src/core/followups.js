/**
 * Doğrulanmış deterministik mantık/graf bulgularını (kapsam belirsizliği,
 * bağlam farkı, istisna, doğrudan çelişki) Sokratik takip ipuçlarına çevirir.
 */
export function buildSocraticFollowUpHints(graph) {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return [];
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const hints = [];

  for (const edge of graph.edges) {
    const src = byId.get(edge.source);
    const tgt = byId.get(edge.target);
    if (!src || !tgt) continue;

    if (edge.relation === "contradicts") {
      hints.push({
        type: "contradicts",
        focus: `${src.statement} ↔ ${tgt.statement}`,
        prompt: `Aynı kapsamda (“${src.scope}”) birbirini dışlayan iki yargı oluştu. Hangisini temel ilken olarak koruyorsun, yoksa aralarına bir koşul mu eklemek istersin?`
      });
    } else if (edge.relation === "scope_uncertain") {
      hints.push({
        type: "scope_uncertain",
        focus: `${src.statement} ↔ ${tgt.statement}`,
        prompt: "İki ifadenin kapsamı belirsiz görünüyor; bunları her durum için mi yoksa yalnızca belirli bir bağlam için mi savunuyorsun?"
      });
    } else if (edge.relation === "context_difference") {
      hints.push({
        type: "context_difference",
        focus: `${src.scope} / ${tgt.scope}`,
        prompt: `Bir yargın “${src.scope}”, diğeri “${tgt.scope}” bağlamında geçerli görünüyor. Bu iki alan arasındaki sınırı hangi ilkeyle çiziyorsun?`
      });
    } else if (edge.relation === "exception_to") {
      hints.push({
        type: "exception_to",
        focus: `${src.statement} → ${tgt.statement}`,
        prompt: "Belirttiğin istisna, genel kuralın uygulanmasını durduruyor. Bu istisna dışında kuralın hâlâ bağlayıcı olduğunu düşünüyor musun?"
      });
    }
  }
  return hints;
}
