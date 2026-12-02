import { estimateSourceType } from './source-classifier.mjs';

export const RETRIEVAL_STATUS_LABELS = Object.freeze({
  loading: 'Checking metadata…',
  retrieved: 'Metadata retrieved',
  partially_available: 'Partially available',
  unavailable: 'Could not retrieve',
});

export function createInitialSourceItem(source) {
  const sourceType = estimateSourceType({
    url: source.url,
    hostname: source.hostname,
  });

  return {
    id: source.id,
    url: source.url,
    finalUrl: source.url,
    rawInput: source.rawInput,
    hostname: source.hostname,
    retrievalStatus: 'loading',
    retrievalNote: 'Checking public webpage metadata via server…',
    retrievedAt: null,
    title: null,
    publisher: null,
    publishedAt: null,
    description: null,
    sourceType,
    removed: false,
  };
}

/**
 * Request public page metadata through the backend endpoint.
 * Falls back transparently if the server cannot reach the page or the request fails.
 */
export async function requestSourceMetadata(url) {
  try {
    const response = await fetch('/api/source-metadata', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url }),
    });

    if (!response.ok) {
      return {
        status: 'unavailable',
        finalUrl: url,
        domain: null,
        title: null,
        publisher: null,
        publishedAt: null,
        description: null,
        retrievedAt: new Date().toISOString(),
        note: 'Metadata lookup service did not return a result.',
      };
    }

    const data = await response.json();
    return {
      status: data?.status || 'unavailable',
      finalUrl: data?.finalUrl || url,
      domain: data?.domain || null,
      title: data?.title || null,
      publisher: data?.publisher || null,
      publishedAt: data?.publishedAt || null,
      description: data?.description || null,
      retrievedAt: data?.retrievedAt || new Date().toISOString(),
      note: data?.note || 'Metadata lookup completed.',
    };
  } catch {
    return {
      status: 'unavailable',
      finalUrl: url,
      domain: null,
      title: null,
      publisher: null,
      publishedAt: null,
      description: null,
      retrievedAt: new Date().toISOString(),
      note: 'Metadata retrieval was unavailable from this session.',
    };
  }
}

export function applyMetadataResult(item, result) {
  const nextHostname = result.domain || item.hostname;
  const nextFinalUrl = result.finalUrl || item.url;
  const sourceType = estimateSourceType({
    url: nextFinalUrl,
    hostname: nextHostname,
    title: result.title,
    publisher: result.publisher,
    description: result.description,
  });

  return {
    ...item,
    finalUrl: nextFinalUrl,
    hostname: nextHostname,
    retrievalStatus: result.status,
    retrievalNote: result.note,
    retrievedAt: result.retrievedAt,
    title: result.title,
    publisher: result.publisher,
    publishedAt: result.publishedAt,
    description: result.description,
    sourceType,
    isDemoFixture: false,
  };
}

export function evaluateSourceContextState(items) {
  const activeSources = items.filter((item) => !item.removed);
  const removedSources = items.filter((item) => item.removed);
  const loadingCount = activeSources.filter((item) => item.retrievalStatus === 'loading').length;

  return {
    activeCount: activeSources.length,
    removedCount: removedSources.length,
    loadingCount,
    canContinue: activeSources.length > 0 && loadingCount === 0,
    activeSources,
    removedSources,
  };
}

/**
 * Build the structured Module 3 output contract passed to Module 4 (Evidence Checks).
 */
export function buildSourceContextPayload(claimBreakdown, items) {
  const evaluation = evaluateSourceContextState(items);
  if (!claimBreakdown || !evaluation.canContinue) {
    return null;
  }

  const enrichedSources = evaluation.activeSources.map((item) => ({
    id: item.id,
    url: item.url,
    finalUrl: item.finalUrl,
    rawInput: item.rawInput,
    hostname: item.hostname,
    retrievalStatus: item.retrievalStatus,
    retrievalNote: item.retrievalNote,
    retrievedAt: item.retrievedAt,
    title: item.title,
    publisher: item.publisher,
    publishedAt: item.publishedAt,
    description: item.description,
    sourceType: { ...item.sourceType },
    isDemoFixture: Boolean(item.isDemoFixture),
    provenance: {
      domainSource: 'submitted_url',
      metadataSource:
        item.retrievalStatus === 'unavailable'
          ? 'unavailable'
          : item.isDemoFixture
            ? 'demo_fixture'
            : 'public_html_meta',
      sourceTypeSource: 'heuristic_estimate',
    },
  }));

  return {
    submissionId: claimBreakdown.submissionId,
    submittedAt: claimBreakdown.submittedAt,
    reviewedAt: claimBreakdown.reviewedAt,
    contextReviewedAt: new Date().toISOString(),
    answerText: claimBreakdown.answerText,
    sourceUrls: enrichedSources.map((source) => source.url),
    claims: claimBreakdown.claims.map((claim) => ({ ...claim })),
    sources: enrichedSources,
    removedSourceIds: evaluation.removedSources.map((item) => item.id),
    metadata: {
      ...claimBreakdown.metadata,
      sourceCount: enrichedSources.length,
      removedSourceCount: evaluation.removedSources.length,
    },
  };
}
