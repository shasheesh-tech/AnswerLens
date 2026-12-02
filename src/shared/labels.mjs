export const CLAIM_TYPE_LABELS = Object.freeze({
  factual: 'Factual claim',
  comparison: 'Comparison',
  opinion: 'Recommendation or opinion',
  prediction: 'Prediction',
});

export const EVIDENCE_STATUS_LABELS = Object.freeze({
  some_support: 'Some support found',
  sources_disagree: 'Sources disagree',
  related_only: 'Related evidence only',
  insufficient_evidence: 'Not enough evidence to assess',
});

export const EVIDENCE_STATUS_SHORT_LABELS = Object.freeze({
  some_support: 'Some support',
  sources_disagree: 'Sources disagree',
  related_only: 'Related only',
  insufficient_evidence: 'Not enough evidence',
});

export const SOURCE_RELATIONSHIP_LABELS = Object.freeze({
  supports: 'Supports',
  challenges: 'Challenges',
  related: 'Related, but does not establish',
  not_assessed: 'Not assessed',
});

export const SOURCE_RELATIONSHIP_COMPACT_LABELS = Object.freeze({
  supports: 'Supports',
  challenges: 'Challenges',
  related: 'Related only',
  not_assessed: 'Not assessed',
});

export const PROVENANCE_LABELS = Object.freeze({
  retrieved: 'Retrieved',
  heuristic: 'Heuristic',
  demo: 'Demo data',
  not_assessed: 'Not assessed',
});

export function formatReportDate(isoString) {
  if (!isoString || typeof isoString !== 'string') {
    return null;
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString().slice(0, 10);
}
