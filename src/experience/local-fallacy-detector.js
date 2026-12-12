/**
 * Local Heuristic Fallacy Risk Detector (Phase 5B).
 *
 * Product-layer heuristic pattern detector for Turkish dialogue inputs.
 * Strictly separated from SADE Core formal proofs — outputs heuristic risk
 * signals only, never formal logical validity judgments.
 */

export function detectLocalFallacy(text) {
  const t = String(text || "").toLocaleLowerCase("tr-TR");
  if (t.length < 18) return null;
  if (/(ya .{2,35} ya da |sadece iki seçenek|başka yol yok|ya hep ya hiç)/.test(t)) {
    return {
      detected: true,
      name: "Yanlış İkilem (False Dilemma)",
      explanation: "İki uç dışında üçüncü veya ara bir olasılığı baştan dışlamış olabilirsin; acaba iki ucun ötesinde başka bir seçenek mümkün mü?"
    };
  }
  if (/(herkes bilir|çoğunluk böyle|toplumun tamamı|herkes öyle)/.test(t)) {
    return {
      detected: true,
      name: "Çoğunluğa Başvurma (Ad Populum)",
      explanation: "Bir görüşün yaygın kabul görmesi, onun mantıksal olarak doğru veya ahlaken geçerli olduğunu tek başına kanıtlamaz."
    };
  }
  if (/(hiçbir zaman|her zaman böyledir|tüm insanlar|asla değişmez|istisnasız herkes)/.test(t)) {
    return {
      detected: true,
      name: "Acele Genelleme",
      explanation: "Mutlak ifadeler ('her zaman', 'tüm insanlar') tek bir karşıt örnekle sarsılabilir; bu kuralın istisnası olabilir mi?"
    };
  }
  if (/(izin verirsek sonu|bunu yaparsak her şey çöker|arkası gelir ve felaket)/.test(t)) {
    return {
      detected: true,
      name: "Kaygan Zemin (Slippery Slope)",
      explanation: "İlk adımdan en uç felaket senaryosuna zorunlu bir nedensellik bağı varsayılıyor; aradaki adımlar gerçekten kaçınılmaz mı?"
    };
  }
  if (/(uzmanlar diyor|otorite|tarih boyunca böyle kabul edildi|gelenek böyle)/.test(t)) {
    return {
      detected: true,
      name: "Otoriteye / Geleneğe Başvurma",
      explanation: "Bir düşüncenin saygın bir kaynaktan veya gelenekten gelmesi değerli bir işarettir, ama kendi içinde gerekçe yerine geçmez."
    };
  }
  return null;
}
