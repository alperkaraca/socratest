import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  REFLECTIVE_REVIEW_SCHEMA_VERSION,
  analyzeReflectiveFeedback,
  validateReflectiveReviewResult
} from "../src/strategy/reflective-feedback-review.js";
import {
  executeLayeredReflectiveReview
} from "../src/server/reflective-feedback-review-api.js";
import {
  GENERALIZATION_BENCHMARK_CASES,
  evaluateGeneralizationBenchmark
} from "../learning/evaluate-reflective-feedback.mjs";
import { PHILOSOPHER_PERSONA_CATALOG_VERSION } from "../src/experience/philosophical-affinities.js";

test("S22.2.1-1: 'Yararlı değil' ve 'Görüşümü yanlış yansıttı' türleri ayrı değerlendirme yollarından geçer", () => {
  // Bir yanıt yanlış görüş atfetmeden de gerçekten yararsız olabilir
  const genericUnhelpful = analyzeReflectiveFeedback({
    philosopherId: "socrates",
    userArgument: "Adalet yalnızca yasal eşitlik değil, başlangıç koşullarındaki eşitsizliği azaltmayı da gerektirir.",
    philosopherReply: "İlginç bir düşünce, peki sence bu gerçekten böyle mi? Biraz daha düşün.",
    feedbackType: "unhelpful",
    feedbackReason: "Başlangıç koşulları gerekçeme değinmedi, çok genel geçer bir yanıt verdi."
  });
  assert.equal(genericUnhelpful.verdict, "supported");
  assert.equal(genericUnhelpful.interpretationAssessment.feedbackTrack, "helpfulness_check");
  assert.equal(genericUnhelpful.interpretationAssessment.claimAlignment, "off_topic_or_generic");

  // Eleştirel ama gerekçeyi doğrudan ele alan bir yanıt sırf kullanıcı beğenmedi diye yararsız sayılmaz
  const criticalButHelpful = analyzeReflectiveFeedback({
    philosopherId: "kant",
    userArgument: "Kuralı esnetmek daha fazla kişiyi mutlu ediyorsa dürüstlük ilkesinden vazgeçilebilir.",
    philosopherReply: "Dürüstlük ilkesi yalnızca mutluluk sonucuna göre esnetilebilirse, söz vermenin ve güvenin evrensel dayanağı ortadan kalkmaz mı?",
    feedbackType: "unhelpful",
    feedbackReason: "Bence haksız, bu eleştiri hoşuma gitmedi."
  });
  assert.equal(criticalButHelpful.verdict, "not_supported");
  assert.equal(criticalButHelpful.interpretationAssessment.feedbackTrack, "helpfulness_check");
  assert.equal(criticalButHelpful.interpretationAssessment.claimAlignment, "aligned");

  // Aynı konuşmada misrepresented vs helpfulness ayrımı
  const misrepTrack = analyzeReflectiveFeedback({
    philosopherId: "aristotle",
    userArgument: "Müşterek ahlaki ilkeleri yok saymıyorum; yine de somut şartlara göre doğru eylem biçimi değişebilir.",
    philosopherReply: "Öyleyse herkesin kendi doğrusunu uydurabileceğini öne sürüyorsun ve hiçbir müşterek ölçü tanımıyorsun.",
    feedbackType: "misrepresented",
    feedbackReason: "Müşterek ilkeleri kabul ettiğimi yazdım."
  });
  assert.equal(misrepTrack.verdict, "supported");
  assert.equal(misrepTrack.interpretationAssessment.feedbackTrack, "misrepresentation_check");
  assert.equal(misrepTrack.interpretationAssessment.claimAlignment, "inflated_or_shifted");
});

test("S22.2.1-2: Önceki tur bağlamı (priorTurns) eksikse kesin hüküm kurulmaz; sağlandığında bağlam kullanılır", () => {
  const missingPrior = analyzeReflectiveFeedback({
    philosopherId: "socrates",
    priorTurns: [],
    userArgument: "Yukarıda belirttiğim örneğe göre bu kural burada işlemez.",
    philosopherReply: "Öyleyse tutarlı bir genel ölçütten söz etmek güçleşir.",
    feedbackType: "misrepresented",
    feedbackReason: "Önceki örneğimi yanlış yorumladı."
  });
  assert.equal(missingPrior.verdict, "insufficient_context");
  assert.equal(missingPrior.uncertainty, "high");
  assert.equal(missingPrior.interpretationAssessment.priorContextRequiredButMissing, true);

  const withPrior = analyzeReflectiveFeedback({
    philosopherId: "socrates",
    priorTurns: [
      {
        userArgument: "Temel erdem ve dürüstlük ölçütünü kabul ediyorum.",
        philosopherReply: "Bu ölçüt her durumda aynı sonucu mu verir?"
      }
    ],
    userArgument: "Yukarıda belirttiğim çerçevede, farklı durumlarda insanlar değişik çözümler seçebilir.",
    philosopherReply: "O halde bütün bireysel tanımları eşit derecede geçerli sayıyorsun ve ortak ölçütü reddediyorsun.",
    feedbackType: "misrepresented",
    feedbackReason: "İlk turda temel erdem ölçütünü kabul ettiğimi söyledim."
  });
  assert.equal(withPrior.verdict, "supported");
  assert.equal(withPrior.interpretationAssessment.priorContextUsed, true);
  assert.equal(withPrior.interpretationAssessment.priorContextRequiredButMissing, false);
});

test("S22.2.1-3: İki katmanlı semantik sağlayıcı — geçerli çıktı kabul edilir, uydurma alıntı reddedilir, erişilemezlikte sahte kesinlik üretilmez", async () => {
  const sources = {
    userArgument: "Müşterek ilkeleri koruyarak koşullara göre esnek davranabiliriz.",
    philosopherReply: "Herkesin kendi doğrusunu uydurabileceğini öne sürüyorsun.",
    openingCritique: "",
    priorTurns: []
  };

  // 1. Valid semantic provider output with verbatim quotes -> server_semantic_validated
  const validSem = await executeLayeredReflectiveReview({
    env: {
      REFLECTIVE_SEMANTIC_PROVIDER: async () => ({
        status: "ok",
        data: {
          verdict: "supported",
          feedbackTopic: "Koşullu esneklik ile keyfî görecelilik ayrımı",
          userClaimSummary: "Kullanıcı müşterek ilkeler çerçevesinde koşullu esnekliği savunuyor.",
          philosopherDisputedInference: "Filozof bunu herkesin kendi doğrusunu uydurması olarak şişiriyor.",
          distinctionsDetected: ["relativism_inflation"],
          evidence: [
            { speaker: "user", quote: "Müşterek ilkeleri koruyarak koşullara göre esnek davranabiliriz.", sourceField: "userArgument" },
            { speaker: "philosopher", quote: "Herkesin kendi doğrusunu uydurabileceğini öne sürüyorsun.", sourceField: "philosopherReply" }
          ],
          rationale: "Kullanıcı ortak ilkeleri koruduğunu belirtmesine rağmen filozof bunu sınırsız görecelilik olarak atfetmiştir.",
          counterConsiderations: ["Esnekliğin sınırları soru biçiminde sorgulanabilirdi."],
          uncertainty: "low",
          uncertaintyNote: "Metindeki atıf farkı açıkça doğrulanmıştır.",
          claimAlignment: "inflated_or_shifted"
        }
      })
    },
    sources,
    philosopherId: "socrates",
    philosopherPersonaVersion: PHILOSOPHER_PERSONA_CATALOG_VERSION,
    feedbackType: "misrepresented",
    feedbackReason: "Ortak ilkeleri reddetmedim."
  });
  assert.equal(validSem.validation.valid, true);
  assert.equal(validSem.review.analysisMode, "server_semantic_validated");
  assert.equal(validSem.review.semanticProviderStatus, "ok");
  assert.equal(validSem.review.quoteVerification.allQuotesVerified, true);
  assert.equal(validSem.review.isVerifiedTrainingLabel, false);

  // 2. Semantic provider fabricates a quote -> rejected, falls back honestly with elevated uncertainty
  const fabricatedSem = await executeLayeredReflectiveReview({
    env: {
      REFLECTIVE_SEMANTIC_PROVIDER: async () => ({
        status: "ok",
        data: {
          verdict: "supported",
          feedbackTopic: "Test",
          userClaimSummary: "Özet",
          philosopherDisputedInference: "Çıkarım",
          evidence: [
            { speaker: "user", quote: "Konuşmada hiç geçmeyen uydurma bir kullanıcı alıntısı.", sourceField: "userArgument" }
          ],
          rationale: "Uydurma alıntıya dayalı gerekçe.",
          counterConsiderations: [],
          uncertainty: "low",
          uncertaintyNote: "Sahte kesinlik."
        }
      })
    },
    sources,
    philosopherId: "socrates",
    philosopherPersonaVersion: PHILOSOPHER_PERSONA_CATALOG_VERSION,
    feedbackType: "misrepresented",
    feedbackReason: "Ortak ilkeleri reddetmedim."
  });
  assert.equal(fabricatedSem.validation.valid, true);
  assert.equal(fabricatedSem.review.analysisMode, "server_deterministic_fallback");
  assert.equal(fabricatedSem.review.semanticProviderStatus, "rejected_invalid_output");
  assert.notEqual(fabricatedSem.review.uncertainty, "low", "Reddedilen semantik çıktıda sahte düşük belirsizlik üretilmemeli");

  // 3. Semantic provider unavailable (network/503) -> conservative fallback without fake certainty
  const unavailableSem = await executeLayeredReflectiveReview({
    env: {
      REFLECTIVE_SEMANTIC_PROVIDER: async () => ({ status: "unavailable", data: null })
    },
    sources,
    philosopherId: "socrates",
    philosopherPersonaVersion: PHILOSOPHER_PERSONA_CATALOG_VERSION,
    feedbackType: "misrepresented",
    feedbackReason: "Ortak ilkeleri reddetmedim."
  });
  assert.equal(unavailableSem.validation.valid, true);
  assert.equal(unavailableSem.review.analysisMode, "server_deterministic_fallback");
  assert.equal(unavailableSem.review.semanticProviderStatus, "unavailable");
  assert.notEqual(unavailableSem.review.uncertainty, "low");

  // 4. Validator rejects low uncertainty when prior context is missing (quote presence != valid interpretation)
  const badInterpretation = validateReflectiveReviewResult(
    {
      schemaVersion: REFLECTIVE_REVIEW_SCHEMA_VERSION,
      engineVersion: "test",
      philosopherId: "socrates",
      philosopherPersonaVersion: PHILOSOPHER_PERSONA_CATALOG_VERSION,
      verdict: "not_supported",
      uncertainty: "low",
      feedbackTopic: "Test",
      userClaimSummary: "Özet",
      philosopherDisputedInference: "Çıkarım",
      evidence: [
        { speaker: "user", quote: sources.userArgument, sourceField: "userArgument" }
      ],
      interpretationAssessment: {
        priorContextRequiredButMissing: true
      },
      rationale: "Gerekçe",
      counterConsiderations: [],
      isVerifiedTrainingLabel: false
    },
    sources
  );
  assert.equal(badInterpretation.valid, false);
  assert.ok(badInterpretation.errors.includes("missing_prior_context_cannot_claim_low_uncertainty"));
});

test("S22.2.1-4: 32 yeni bağımsız Türkçe genelleme vakasında yüksek doğruluk, 0 FP, 0 FN ve eksiksiz şema/alıntı doğrulaması", () => {
  assert.ok(GENERALIZATION_BENCHMARK_CASES.length >= 30, "En az 30 yeni bağımsız vaka olmalı");
  const report = evaluateGeneralizationBenchmark();
  assert.equal(report.totalCases, 32);
  assert.equal(report.schemaFailures, 0);
  assert.equal(report.falsePositives, 0, "Yanlış olumlu (FP) olmamalı");
  assert.equal(report.falseNegatives, 0, "Yanlış olumsuz (FN) olmamalı");
  assert.ok(report.exactAccuracy >= 0.9, `Genelleme doğruluğu en az %90 olmalı, ölçülen: ${report.exactAccuracy}`);
  assert.ok(report.byTrack.misrepresented.total >= 15);
  assert.ok(report.byTrack.unhelpful.total >= 6);
});
