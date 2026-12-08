const CONTEXT = /(?:geçen (?:hafta|ay|yıl)|bu (?:olayda|vakada|sınıfta|toplantıda)|şu (?:örnekte|vakada)|örneğin|mesela|dün|bugün|hastanede|okulda|mahkemede|işyerinde|otobüste|parkta|sınıfta|toplantıda)/u;
const CONDITIONS = /(?:eğer|olursa|gerekirse|kalırsa|olduğunda|söz konusuysa|bir durumda)/u;
const TRADEOFF = /(?:hangisi|öncelik|denge|karşılaştır|ağır bas|bir yandan|öte yandan|çatış)/u;
const GENERAL = /(?:^|\s)(?:her|herkes|daima|genelde|genel olarak|istisnasız|hiçbir)(?!\p{L})/u;

export function followUpModelFeatures(quotes) {
  const text = quotes.join(" ").normalize("NFC").toLocaleLowerCase("tr-TR");
  const wordCount = text.match(/\p{L}+/gu)?.length ?? 0;
  return [
    Number(CONTEXT.test(text)),
    Number(CONDITIONS.test(text)),
    Number(TRADEOFF.test(text)),
    Number(GENERAL.test(text)),
    Math.min(wordCount, 28) / 28
  ];
}

export function contextualFollowUpScore(model, quotes) {
  const features = followUpModelFeatures(quotes);
  const logit = model.weights.reduce((sum, weight, index) => sum + weight * features[index], model.bias);
  return 1 / (1 + Math.exp(-logit));
}
