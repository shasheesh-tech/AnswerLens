import { analyzeEvidenceAndInfluence } from './evidence-analyzer.mjs';

export function createEvidenceAnalysis(sourceContext) {
  if (!sourceContext) {
    return null;
  }

  const claims = Array.isArray(sourceContext.claims) ? sourceContext.claims : [];
  const sources = Array.isArray(sourceContext.sources) ? sourceContext.sources : [];

  return analyzeEvidenceAndInfluence({ claims, sources });
}

/**
 * Build the structured Module 4 output contract passed to Module 5 (Summary Report).
 */
export function buildEvidenceChecksPayload(sourceContext, analysis) {
  if (!sourceContext || !analysis) {
    return null;
  }

  const canContinue =
    sourceContext.claims.length > 0 && sourceContext.sources.length > 0;
  if (!canContinue) {
    return null;
  }

  return {
    submissionId: sourceContext.submissionId,
    submittedAt: sourceContext.submittedAt,
    reviewedAt: sourceContext.reviewedAt,
    contextReviewedAt: sourceContext.contextReviewedAt,
    evidenceCheckedAt: new Date().toISOString(),
    answerText: sourceContext.answerText,
    sourceUrls: [...sourceContext.sourceUrls],
    claims: sourceContext.claims.map((claim) => ({ ...claim })),
    sources: sourceContext.sources.map((source) => ({
      ...source,
      sourceType: source.sourceType ? { ...source.sourceType } : null,
      provenance: source.provenance ? { ...source.provenance } : null,
    })),
    claimAssessments: analysis.claimAssessments.map((assessment) => ({
      ...assessment,
      counts: { ...assessment.counts },
      caveats: assessment.caveats.map((c) => ({ ...c })),
      sourceAssessments: assessment.sourceAssessments.map((sa) => ({
        ...sa,
        sourceType: sa.sourceType ? { ...sa.sourceType } : null,
        influenceSignals: sa.influenceSignals.map((sig) => ({ ...sig })),
      })),
    })),
    summaryStats: { ...analysis.summaryStats },
    metadata: {
      ...sourceContext.metadata,
      evidenceMethod: 'retrieved-metadata-heuristic',
      fullTextFetched: false,
    },
  };
}
