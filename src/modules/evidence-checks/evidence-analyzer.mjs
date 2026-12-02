export const OVERALL_STATUS = Object.freeze({
  some_support: {
    value: 'some_support',
    label: 'Some support found',
  },
  sources_disagree: {
    value: 'sources_disagree',
    label: 'Sources disagree',
  },
  related_only: {
    value: 'related_only',
    label: 'Related evidence only',
  },
  insufficient_evidence: {
    value: 'insufficient_evidence',
    label: 'Not enough evidence to assess',
  },
});

export const SOURCE_RELATIONSHIP = Object.freeze({
  supports: {
    value: 'supports',
    label: 'Supports',
  },
  challenges: {
    value: 'challenges',
    label: 'Challenges',
  },
  related: {
    value: 'related',
    label: 'Related, but does not establish',
  },
  not_assessed: {
    value: 'not_assessed',
    label: 'Not assessed',
  },
});

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'because', 'been', 'being', 'both', 'but',
  'by', 'can', 'could', 'did', 'do', 'does', 'either', 'for', 'from', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how', 'however', 'i', 'if', 'in',
  'into', 'is', 'it', 'its', 'itself', 'just', 'may', 'might', 'more', 'most', 'much',
  'must', 'neither', 'no', 'nor', 'not', 'of', 'often', 'on', 'one', 'only', 'or', 'other',
  'our', 'out', 'over', 'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than',
  'that', 'the', 'their', 'theirs', 'them', 'then', 'there', 'these', 'they', 'this',
  'those', 'though', 'through', 'to', 'too', 'typically', 'under', 'until', 'up', 'very',
  'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why',
  'will', 'with', 'would', 'you', 'your', 'yours', 'generally', 'usually', 'overall',
  'answer', 'says', 'cited', 'review', 'configuration', 'configurations', 'model', 'models',
]);

const HEDGING_OR_UNCERTAINTY_PATTERN =
  /\b(?:may|might|could|likely|typically|generally|roughly|around|estimates?|suggests?|some models|varies|depends on|not specified|uncertain|confirmed|according to|cited)\b/i;

const CHALLENGE_CUES = [
  /\b(?:not recommended|avoid|drawback|downside|limitation|limitations|however|warning|recall|risk|fails? to|does not|doesn't|worse|slower|louder|hotter|more expensive|higher cost)\b/i,
];

const OUTDATED_YEAR_THRESHOLD = 3;

function tokenize(text) {
  if (!text || typeof text !== 'string') return [];
  const raw = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
  return [...new Set(raw.filter((token) => token.length > 2 && !STOP_WORDS.has(token)))];
}

function getSharedTokens(tokensA, tokensB) {
  const setB = new Set(tokensB);
  return tokensA.filter((token) => setB.has(token));
}

function parseSourceYear(publishedAt) {
  if (!publishedAt || typeof publishedAt !== 'string') return null;
  const match = publishedAt.match(/^(\d{4})/);
  return match ? Number.parseInt(match[1], 10) : null;
}

/**
 * Inspect visible influence or framing cues strictly from available source URL/metadata.
 * Never infers intent or invents undisclosed affiliations.
 */
export function detectVisibleInfluenceSignals(source) {
  const signals = [];
  const url = source?.url || '';
  const hostname = (source?.hostname || '').toLowerCase();
  const retrievedText = `${source?.title || ''} ${source?.publisher || ''} ${source?.description || ''}`.toLowerCase();

  let parsedUrl = null;
  try {
    parsedUrl = new URL(url);
  } catch {
    parsedUrl = null;
  }

  const category = source?.sourceType?.category || 'unclassified';

  if (category === 'commercial') {
    signals.push({
      id: `${source.id}-commercial`,
      label: 'Possible commercial interest',
      basis:
        source.sourceType?.basis ||
        'Estimated commercial domain or product/storefront URL pattern.',
      note: 'Commercial or brand sites can be useful for product specifications while having an interest in how their offerings are presented.',
      provenance: 'heuristic',
    });
  } else if (category === 'official') {
    signals.push({
      id: `${source.id}-official`,
      label: 'Official organization framing',
      basis:
        source.sourceType?.basis ||
        'Estimated public-sector or intergovernmental domain.',
      note: 'Official sources are relevant for their own rules and program details, though they may still frame their programs favorably.',
      provenance: 'heuristic',
    });
  }

  // Check explicit sponsorship or affiliate indicators in retrieved text or URL parameters
  const sponsorTextMatch = retrievedText.match(
    /\b(sponsored|paid partnership|advertisement|affiliate disclosure|affiliate links)\b/i
  );
  if (sponsorTextMatch) {
    signals.push({
      id: `${source.id}-sponsored-text`,
      label: 'Visible sponsorship or affiliate disclosure',
      basis: `Retrieved metadata text includes "${sponsorTextMatch[1]}".`,
      note: 'Disclosed commercial relationships may influence which products are highlighted.',
      provenance: 'retrieved',
    });
  } else if (parsedUrl) {
    const queryLower = parsedUrl.search.toLowerCase();
    if (/(?:aff|affiliate|sponsor|partner|ref)=/.test(queryLower)) {
      signals.push({
        id: `${source.id}-affiliate-param`,
        label: 'Possible referral or affiliate link parameter',
        basis: 'The submitted URL query string contains referral/affiliate parameters.',
        note: 'Referral parameters can indicate an affiliate relationship, though the link alone does not confirm how content was selected.',
        provenance: 'heuristic',
      });
    }
  }

  // Note if the source domain/publisher appears directly as a subject in commercial contexts
  if (
    category === 'unclassified' &&
    hostname &&
    /(?:^|\/)(?:shop|store|buy|pricing|deals)(?:\/|$)/i.test(parsedUrl?.pathname || '')
  ) {
    signals.push({
      id: `${source.id}-storefront-path`,
      label: 'Possible commercial storefront link',
      basis: 'The URL path points to a store, pricing, or purchasing section.',
      note: 'Purchasing pages focus on selling a product and are not independent reviews.',
      provenance: 'heuristic',
    });
  }

  return signals;
}

/**
 * Assess how a single Module 3 source relates to a single Module 2 claim using ONLY
 * retrieved content (never treating URL, domain, title, or sourceType alone as support).
 */
export function assessSourceForClaim(claim, source) {
  const influenceSignals = detectVisibleInfluenceSignals(source);
  const hasRetrievedSummary =
    source.retrievalStatus !== 'unavailable' &&
    typeof source.description === 'string' &&
    source.description.trim().length > 0;

  if (!hasRetrievedSummary) {
    const reason =
      source.retrievalStatus === 'unavailable'
        ? source.retrievalNote || 'Page content could not be retrieved.'
        : 'Page loaded, but no descriptive summary excerpt was retrieved to evaluate this claim.';

    return {
      sourceId: source.id,
      url: source.url,
      hostname: source.hostname,
      title: source.title || null,
      publisher: source.publisher || null,
      publishedAt: source.publishedAt || null,
      retrievalStatus: source.retrievalStatus,
      sourceType: source.sourceType ? { ...source.sourceType } : null,
      relationship: SOURCE_RELATIONSHIP.not_assessed.value,
      relationshipLabel: SOURCE_RELATIONSHIP.not_assessed.label,
      provenance: 'not_assessed',
      excerpt: null,
      excerptProvenance: 'unavailable',
      explanation: `Not enough retrieved evidence to assess: ${reason}`,
      influenceSignals,
    };
  }

  const claimTokens = tokenize(claim.text);
  const excerptText = source.description.trim();
  const excerptTokens = tokenize(excerptText);
  // Title is only used as secondary topic-matching context, never alone as evidence.
  const titleTokens = tokenize(source.title || '');

  const sharedExcerptTokens = getSharedTokens(claimTokens, excerptTokens);
  const sharedTitleTokens = getSharedTokens(claimTokens, titleTokens);
  const overlapRatio = claimTokens.length > 0 ? sharedExcerptTokens.length / claimTokens.length : 0;

  // Subjective recommendations / opinions cannot be established by a short metadata excerpt.
  if (claim.type === 'opinion') {
    if (sharedExcerptTokens.length >= 2 || (sharedExcerptTokens.length >= 1 && sharedTitleTokens.length >= 1)) {
      return {
        sourceId: source.id,
        url: source.url,
        hostname: source.hostname,
        title: source.title || null,
        publisher: source.publisher || null,
        publishedAt: source.publishedAt || null,
        retrievalStatus: source.retrievalStatus,
        sourceType: source.sourceType ? { ...source.sourceType } : null,
        relationship: SOURCE_RELATIONSHIP.related.value,
        relationshipLabel: SOURCE_RELATIONSHIP.related.label,
        provenance: 'heuristic',
        excerpt: excerptText,
        excerptProvenance: 'retrieved',
        explanation:
          'Retrieved summary discusses the same topic, but a recommendation or value judgment cannot be verified from a page summary alone.',
        influenceSignals,
      };
    }

    return {
      sourceId: source.id,
      url: source.url,
      hostname: source.hostname,
      title: source.title || null,
      publisher: source.publisher || null,
      publishedAt: source.publishedAt || null,
      retrievalStatus: source.retrievalStatus,
      sourceType: source.sourceType ? { ...source.sourceType } : null,
      relationship: SOURCE_RELATIONSHIP.not_assessed.value,
      relationshipLabel: SOURCE_RELATIONSHIP.not_assessed.label,
      provenance: 'not_assessed',
      excerpt: excerptText,
      excerptProvenance: 'retrieved',
      explanation:
        'Retrieved summary does not clearly address this recommendation.',
      influenceSignals,
    };
  }

  const excerptHasChallengeCue = CHALLENGE_CUES.some((pattern) => pattern.test(excerptText));
  const claimHasChallengeCue = CHALLENGE_CUES.some((pattern) => pattern.test(claim.text));

  // If the excerpt shares core subject tokens AND expresses a contrasting caveat/limitation
  // that the claim does not itself state, surface it conservatively as "Challenges".
  if (
    sharedExcerptTokens.length >= 2 &&
    excerptHasChallengeCue &&
    !claimHasChallengeCue &&
    claim.type === 'factual'
  ) {
    return {
      sourceId: source.id,
      url: source.url,
      hostname: source.hostname,
      title: source.title || null,
      publisher: source.publisher || null,
      publishedAt: source.publishedAt || null,
      retrievalStatus: source.retrievalStatus,
      sourceType: source.sourceType ? { ...source.sourceType } : null,
      relationship: SOURCE_RELATIONSHIP.challenges.value,
      relationshipLabel: SOURCE_RELATIONSHIP.challenges.label,
      provenance: 'heuristic',
      excerpt: excerptText,
      excerptProvenance: 'retrieved',
      explanation: `Retrieved summary shares topic terms (${sharedExcerptTokens.slice(0, 4).join(', ')}) and highlights limitations or caveats not reflected in a simple positive reading.`,
      influenceSignals,
    };
  }

  // Strong direct lexical overlap in the retrieved excerpt itself (at least 3 specific shared terms,
  // or >= 2 when the claim is very short) suggests the summary excerpt aligns with the claim.
  const strongMatch =
    sharedExcerptTokens.length >= 3 ||
    (sharedExcerptTokens.length >= 2 && overlapRatio >= 0.35);

  if (strongMatch && claim.type !== 'prediction') {
    return {
      sourceId: source.id,
      url: source.url,
      hostname: source.hostname,
      title: source.title || null,
      publisher: source.publisher || null,
      publishedAt: source.publishedAt || null,
      retrievalStatus: source.retrievalStatus,
      sourceType: source.sourceType ? { ...source.sourceType } : null,
      relationship: SOURCE_RELATIONSHIP.supports.value,
      relationshipLabel: SOURCE_RELATIONSHIP.supports.label,
      provenance: 'heuristic',
      excerpt: excerptText,
      excerptProvenance: 'retrieved',
      explanation: `Retrieved summary excerpt aligns on key terms (${sharedExcerptTokens.slice(0, 5).join(', ')}). Full page text was not inspected.`,
      influenceSignals,
    };
  }

  if (sharedExcerptTokens.length >= 1 || sharedTitleTokens.length >= 2) {
    return {
      sourceId: source.id,
      url: source.url,
      hostname: source.hostname,
      title: source.title || null,
      publisher: source.publisher || null,
      publishedAt: source.publishedAt || null,
      retrievalStatus: source.retrievalStatus,
      sourceType: source.sourceType ? { ...source.sourceType } : null,
      relationship: SOURCE_RELATIONSHIP.related.value,
      relationshipLabel: SOURCE_RELATIONSHIP.related.label,
      provenance: 'heuristic',
      excerpt: excerptText,
      excerptProvenance: 'retrieved',
      explanation:
        sharedExcerptTokens.length > 0
          ? `Retrieved summary touches related terms (${sharedExcerptTokens.slice(0, 4).join(', ')}) but does not directly establish the full claim.`
          : 'Retrieved page context appears related to the topic, though the short summary does not confirm the specific claim.',
      influenceSignals,
    };
  }

  return {
    sourceId: source.id,
    url: source.url,
    hostname: source.hostname,
    title: source.title || null,
    publisher: source.publisher || null,
    publishedAt: source.publishedAt || null,
    retrievalStatus: source.retrievalStatus,
    sourceType: source.sourceType ? { ...source.sourceType } : null,
    relationship: SOURCE_RELATIONSHIP.not_assessed.value,
    relationshipLabel: SOURCE_RELATIONSHIP.not_assessed.label,
    provenance: 'not_assessed',
    excerpt: excerptText,
    excerptProvenance: 'retrieved',
    explanation:
      'Retrieved summary excerpt does not mention the specific details in this claim.',
    influenceSignals,
  };
}

/**
 * Assess one claim across all active Module 3 sources, deriving overall status and caveats.
 */
export function assessClaimAgainstSources(claim, sources, { referenceYear = new Date().getFullYear() } = {}) {
  const sourceAssessments = sources.map((source) => assessSourceForClaim(claim, source));

  const supportCount = sourceAssessments.filter((s) => s.relationship === 'supports').length;
  const challengeCount = sourceAssessments.filter((s) => s.relationship === 'challenges').length;
  const relatedCount = sourceAssessments.filter((s) => s.relationship === 'related').length;
  const notAssessedCount = sourceAssessments.filter((s) => s.relationship === 'not_assessed').length;

  let overall = OVERALL_STATUS.insufficient_evidence;
  if (challengeCount > 0) {
    overall = OVERALL_STATUS.sources_disagree;
  } else if (supportCount > 0) {
    overall = OVERALL_STATUS.some_support;
  } else if (relatedCount > 0) {
    overall = OVERALL_STATUS.related_only;
  }

  const caveats = [];
  const unretrievedCount = sources.filter((s) => s.retrievalStatus === 'unavailable').length;
  const retrievedSummaryCount = sources.filter(
    (s) => s.retrievalStatus !== 'unavailable' && typeof s.description === 'string' && s.description.trim()
  ).length;

  if (unretrievedCount > 0) {
    caveats.push({
      code: 'unretrieved_sources',
      text: `${unretrievedCount} of ${sources.length} ${sources.length === 1 ? 'source' : 'sources'} could not be retrieved and could not be assessed.`,
      provenance: 'retrieved',
    });
  }

  if (retrievedSummaryCount > 0) {
    caveats.push({
      code: 'summary_only',
      text: 'Checks are based on short retrieved page summaries (metadata descriptions), not full article text.',
      provenance: 'heuristic',
    });
  }

  if (claim.type === 'opinion') {
    caveats.push({
      code: 'subjective_claim',
      text: 'This claim is a recommendation or value judgment; source excerpts alone cannot settle which option is best overall.',
      provenance: 'heuristic',
    });
  } else if (claim.type === 'prediction') {
    caveats.push({
      code: 'future_prediction',
      text: 'Forward-looking predictions cannot be verified by static page metadata.',
      provenance: 'heuristic',
    });
  }

  if (HEDGING_OR_UNCERTAINTY_PATTERN.test(claim.text)) {
    caveats.push({
      code: 'original_uncertainty',
      text: 'The original claim includes uncertainty or conditional phrasing (such as approximate figures or model-dependent caveats).',
      provenance: 'heuristic',
    });
  }

  if (claim.type === 'comparison' && supportCount === 0 && relatedCount > 0) {
    caveats.push({
      code: 'partial_comparison',
      text: 'Retrieved excerpts may cover only part of the comparison rather than both compared options side by side.',
      provenance: 'heuristic',
    });
  }

  if (challengeCount > 0 && supportCount === 0) {
    caveats.push({
      code: 'challenged_without_support',
      text: 'A retrieved source excerpt raises limitations or counter-cues relevant to this claim, and no other retrieved excerpt supports it.',
      provenance: 'heuristic',
    });
  }

  const datedSources = sources
    .map((source) => ({ source, year: parseSourceYear(source.publishedAt) }))
    .filter((entry) => entry.year !== null);
  const olderSources = datedSources.filter(
    (entry) => referenceYear - entry.year >= OUTDATED_YEAR_THRESHOLD
  );
  if (olderSources.length > 0) {
    const oldest = olderSources.reduce((min, cur) => (cur.year < min.year ? cur : min));
    caveats.push({
      code: 'older_source',
      text: `At least one source is dated ${oldest.source.publishedAt}; check whether newer data, pricing, or models apply.`,
      provenance: 'retrieved',
    });
  }

  if (notAssessedCount === sources.length && caveats.length === 0) {
    caveats.push({
      code: 'no_matching_evidence',
      text: 'No retrieved source excerpt addressed this claim directly.',
      provenance: 'not_assessed',
    });
  }

  return {
    claimId: claim.id,
    claimText: claim.text,
    claimType: claim.type,
    overallStatus: overall.value,
    overallStatusLabel: overall.label,
    provenance:
      overall.value === 'insufficient_evidence' ? 'not_assessed' : 'heuristic',
    counts: {
      supports: supportCount,
      challenges: challengeCount,
      related: relatedCount,
      notAssessed: notAssessedCount,
    },
    sourceAssessments,
    caveats,
  };
}

/**
 * Run Module 4 evidence and influence checks across all reviewed claims and sources.
 */
export function analyzeEvidenceAndInfluence({ claims = [], sources = [] } = {}) {
  const claimAssessments = claims.map((claim) => assessClaimAgainstSources(claim, sources));

  const retrievedSourceCount = sources.filter(
    (s) => s.retrievalStatus !== 'unavailable' && typeof s.description === 'string' && s.description.trim()
  ).length;
  const unavailableSourceCount = sources.filter(
    (s) => s.retrievalStatus === 'unavailable'
  ).length;

  return {
    claimAssessments,
    summaryStats: {
      claimCount: claims.length,
      sourceCount: sources.length,
      retrievedSourceCount,
      unavailableSourceCount,
      someSupportCount: claimAssessments.filter((c) => c.overallStatus === 'some_support').length,
      disagreeCount: claimAssessments.filter((c) => c.overallStatus === 'sources_disagree').length,
      relatedOnlyCount: claimAssessments.filter((c) => c.overallStatus === 'related_only').length,
      insufficientCount: claimAssessments.filter((c) => c.overallStatus === 'insufficient_evidence').length,
    },
  };
}
