import { VALID_CLAIM_TYPE_VALUES, extractClaimBreakdown } from './claim-extractor.mjs';

export const MAX_CLAIM_LENGTH = 1000;

let claimRowCounter = 0;

export function createClaimRow({ text = '', type = 'factual', suggested = false } = {}) {
  claimRowCounter += 1;
  return {
    id: `claim-${claimRowCounter}`,
    text,
    type: VALID_CLAIM_TYPE_VALUES.has(type) ? type : 'factual',
    suggested: Boolean(suggested),
    touched: false,
  };
}

export function createInitialBreakdownFromSubmission(submission) {
  if (!submission || !submission.answerText) {
    return {
      claims: [],
      additionalClaims: [],
      stats: { rawSentenceCount: 0, filteredCount: 0, clusterCount: 0, groupedCount: 0 },
    };
  }

  const extracted = extractClaimBreakdown(submission.answerText);
  return {
    claims: extracted.claims.map((item) =>
      createClaimRow({
        text: item.text,
        type: item.type,
        suggested: true,
      })
    ),
    additionalClaims: extracted.additionalClaims.map((item, index) => ({
      id: `extra-${index + 1}`,
      text: item.text,
      type: VALID_CLAIM_TYPE_VALUES.has(item.type) ? item.type : 'factual',
      reason: item.reason,
    })),
    stats: extracted.stats,
  };
}

export function createInitialClaimsFromSubmission(submission) {
  return createInitialBreakdownFromSubmission(submission).claims;
}

export function validateClaimRow(claim) {
  const rawText = typeof claim.text === 'string' ? claim.text : '';
  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      valid: false,
      trimmed,
      error: 'Enter claim text or remove this row.',
    };
  }

  if (rawText.length > MAX_CLAIM_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `Keep each claim at ${MAX_CLAIM_LENGTH.toLocaleString()} characters or fewer.`,
    };
  }

  if (!VALID_CLAIM_TYPE_VALUES.has(claim.type)) {
    return {
      valid: false,
      trimmed,
      error: 'Select a valid claim label.',
    };
  }

  return {
    valid: true,
    trimmed,
    error: null,
  };
}

export function evaluateClaimBreakdown(claims) {
  const checks = claims.map((claim) => ({
    id: claim.id,
    touched: claim.touched,
    ...validateClaimRow(claim),
  }));

  const hasClaims = claims.length > 0;
  const allValid = hasClaims && checks.every((item) => item.valid);

  return {
    valid: allValid,
    hasClaims,
    checks,
  };
}

/**
 * Build the structured Module 2 output contract passed to source review (Module 3+).
 *
 * Output shape:
 * {
 *   submissionId: string,
 *   submittedAt: string,
 *   reviewedAt: string,
 *   answerText: string,
 *   sourceUrls: string[],
 *   sources: Array<{ id: string, url: string, rawInput: string, hostname: string }>,
 *   claims: Array<{ id: string, text: string, type: 'factual' | 'comparison' | 'opinion' | 'prediction' }>,
 *   metadata: { ... }
 * }
 */
export function buildClaimBreakdownPayload(submission, claims, evaluation) {
  if (!submission || !evaluation.valid) {
    return null;
  }

  const cleanClaims = claims.map((claim, index) => ({
    id: claim.id || `claim-${index + 1}`,
    text: evaluation.checks[index].trimmed,
    type: claim.type,
  }));

  return {
    submissionId: submission.id,
    submittedAt: submission.submittedAt,
    reviewedAt: new Date().toISOString(),
    answerText: submission.answerText,
    sourceUrls: submission.sources.map((source) => source.url),
    sources: submission.sources.map((source) => ({ ...source })),
    claims: cleanClaims,
    metadata: {
      ...submission.metadata,
      claimCount: cleanClaims.length,
      extractionMethod: 'local-topic-grouping-heuristic',
    },
  };
}
