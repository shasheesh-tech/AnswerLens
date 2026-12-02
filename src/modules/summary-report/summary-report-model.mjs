import {
  EVIDENCE_STATUS_LABELS,
  formatReportDate,
} from '../../shared/labels.mjs';

function buildNeutralTakeaway({ stats, influenceSignals, isDemoFixture, allSourcesUnavailable }) {
  if (stats.claimCount === 0 || stats.sourceCount === 0) {
    return 'Not enough reviewed claims and visible sources were supplied to summarize findings.';
  }

  if (allSourcesUnavailable) {
    return `None of the ${stats.sourceCount} visible ${stats.sourceCount === 1 ? 'source' : 'sources'} returned retrievable webpage text, so none of the ${stats.claimCount} reviewed ${stats.claimCount === 1 ? 'claim' : 'claims'} could be assessed from source content.`;
  }

  const bucketParts = [];
  if (stats.someSupportCount > 0) {
    bucketParts.push(
      `${stats.someSupportCount} ${isDemoFixture ? 'matched illustrative demo summaries' : 'had some support in retrieved summaries'}`
    );
  }
  if (stats.disagreeCount > 0) {
    bucketParts.push(`${stats.disagreeCount} showed source disagreement or counter-cues`);
  }
  if (stats.relatedOnlyCount > 0) {
    bucketParts.push(`${stats.relatedOnlyCount} had related evidence only`);
  }
  if (stats.insufficientCount > 0) {
    bucketParts.push(`${stats.insufficientCount} did not have enough evidence to assess`);
  }

  const claimWord = stats.claimCount === 1 ? 'claim' : 'claims';
  let sentence = `Across ${stats.claimCount} reviewed ${claimWord}, ${bucketParts.join('; ')}.`;

  const qualifiers = [];
  if (stats.unavailableSourceCount > 0) {
    qualifiers.push(
      `${stats.unavailableSourceCount} of ${stats.sourceCount} visible sources could not be retrieved`
    );
  }
  if (influenceSignals.length > 0) {
    qualifiers.push(
      `${influenceSignals.length} visible framing or commercial-interest ${influenceSignals.length === 1 ? 'signal was' : 'signals were'} noted`
    );
  }

  if (qualifiers.length > 0) {
    sentence += ` Note that ${qualifiers.join(', and ')}.`;
  }

  return sentence;
}

function buildOneLineClaimExplanation(assessment, isDemoFixture) {
  const { counts, overallStatus, claimType } = assessment;

  if (overallStatus === 'some_support') {
    const label = isDemoFixture ? 'illustrative demo' : 'retrieved';
    return `${counts.supports} ${label} ${counts.supports === 1 ? 'summary aligns' : 'summaries align'} with key terms in this claim (full page text not checked).`;
  }

  if (overallStatus === 'sources_disagree') {
    if (counts.supports > 0 && counts.challenges > 0) {
      return `${counts.supports} source ${counts.supports === 1 ? 'aligns' : 'align'} with this claim while ${counts.challenges} ${counts.challenges === 1 ? 'raises' : 'raise'} counter-cues or limitations.`;
    }
    return `${counts.challenges} source ${counts.challenges === 1 ? 'raises' : 'raise'} limitations or counter-cues not reflected in this claim.`;
  }

  if (overallStatus === 'related_only') {
    if (claimType === 'opinion') {
      return `Recommendation or value judgment; ${counts.related} ${counts.related === 1 ? 'source covers' : 'sources cover'} the topic without settling a best choice.`;
    }
    return `${counts.related} ${counts.related === 1 ? 'source touches' : 'sources touch'} on the topic without directly establishing this specific claim.`;
  }

  return 'Not enough retrieved source content to assess this claim.';
}

/**
 * Build the redesigned 5-part Module 5 summary report strictly from Module 4 findings.
 * Never fabricates evidence, scores, intent, or external sources.
 */
export function buildSummaryReportData(evidenceChecks) {
  if (!evidenceChecks) {
    return null;
  }

  const claimAssessments = Array.isArray(evidenceChecks.claimAssessments)
    ? evidenceChecks.claimAssessments
    : [];
  const sources = Array.isArray(evidenceChecks.sources) ? evidenceChecks.sources : [];
  const stats = evidenceChecks.summaryStats || {
    claimCount: claimAssessments.length,
    sourceCount: sources.length,
    retrievedSourceCount: 0,
    unavailableSourceCount: 0,
    someSupportCount: 0,
    disagreeCount: 0,
    relatedOnlyCount: 0,
    insufficientCount: 0,
  };

  const isEmpty = claimAssessments.length === 0 || sources.length === 0;
  const isDemo = evidenceChecks.metadata?.inputMode === 'demo';
  const isDemoFixture = Boolean(evidenceChecks.metadata?.isDemoFixture);
  const fullTextFetched = Boolean(evidenceChecks.metadata?.fullTextFetched);
  const allSourcesUnavailable =
    sources.length > 0 && stats.unavailableSourceCount === sources.length;

  const analysisDate = formatReportDate(
    evidenceChecks.evidenceCheckedAt || evidenceChecks.submittedAt
  );

  const indicators = [];
  if (isDemoFixture || isDemo) {
    indicators.push('Demo');
  }
  indicators.push('Heuristic');
  if (!fullTextFetched || stats.unavailableSourceCount > 0) {
    indicators.push('Limited data');
  }

  const overview = {
    title: 'AnswerLens Report',
    analysisDate,
    isEmpty,
    isDemo,
    isDemoFixture,
    allSourcesUnavailable,
    fullTextFetched,
    indicators,
    stats: { ...stats },
    scopeNote:
      'Findings are based only on the pasted answer, supplied visible links, and public metadata summaries available to AnswerLens. Hidden AI searches and internal reasoning cannot be observed, and no trust score or truth verdict is assigned.',
  };

  // Deduplicated visible influence signals recorded in Module 4
  const influenceMap = new Map();
  for (const assessment of claimAssessments) {
    for (const sa of assessment.sourceAssessments) {
      for (const sig of sa.influenceSignals || []) {
        const key = `${sa.sourceId}:${sig.label}`;
        if (!influenceMap.has(key)) {
          influenceMap.set(key, {
            id: sig.id,
            sourceId: sa.sourceId,
            hostname: sa.hostname,
            title: sa.title,
            url: sa.url,
            label: sig.label,
            basis: sig.basis,
            note: sig.note,
            provenance: sig.provenance,
            isDemoFixture: Boolean(sa.isDemoFixture),
          });
        }
      }
    }
  }
  const influenceSignals = [...influenceMap.values()];

  const takeaway = buildNeutralTakeaway({
    stats,
    influenceSignals,
    isDemoFixture,
    allSourcesUnavailable,
  });

  // Ordered per-claim findings with compact summary + expandable full details
  const claimFindings = claimAssessments.map((assessment, idx) => {
    const sourceSummaries = assessment.sourceAssessments.map((sa) => ({
      sourceId: sa.sourceId,
      hostname: sa.hostname,
      url: sa.url,
      title: sa.title,
      retrievalStatus: sa.retrievalStatus,
      relationship: sa.relationship,
      relationshipLabel: sa.relationshipLabel,
      provenance: sa.provenance,
      isDemoFixture: Boolean(sa.isDemoFixture),
      explanation: sa.explanation,
      excerpt: sa.excerpt,
      influenceSignals: (sa.influenceSignals || []).map((sig) => ({ ...sig })),
    }));

    return {
      claimId: assessment.claimId,
      claimNumber: idx + 1,
      claimText: assessment.claimText,
      claimType: assessment.claimType,
      overallStatus: assessment.overallStatus,
      overallStatusLabel:
        EVIDENCE_STATUS_LABELS[assessment.overallStatus] ||
        assessment.overallStatusLabel,
      provenance: assessment.provenance,
      isDemoFixture: Boolean(assessment.isDemoFixture || isDemoFixture),
      counts: { ...assessment.counts },
      oneLineSummary: buildOneLineClaimExplanation(assessment, isDemoFixture),
      sourceCount: sourceSummaries.length,
      sourceSummaries,
      caveats: assessment.caveats.map((c) => ({ ...c })),
    };
  });

  // Short, prioritized next checks derived strictly from actual gaps (capped at 5)
  const nextChecks = [];
  const unavailableSources = sources.filter((s) => s.retrievalStatus === 'unavailable');

  if (unavailableSources.length > 0) {
    const hosts = unavailableSources.map((s) => s.hostname || s.url).join(', ');
    nextChecks.push({
      id: 'check-unretrieved-sources',
      action: `Open unretrieved source links directly (${hosts}).`,
      reason:
        'AnswerLens could not load webpage content for those links, so they remain Not assessed.',
    });
  }

  const disagreeClaims = claimAssessments.filter(
    (c) => c.overallStatus === 'sources_disagree'
  );
  if (disagreeClaims.length > 0) {
    const nums = disagreeClaims
      .map((c) => `Claim ${claimAssessments.indexOf(c) + 1}`)
      .join(', ');
    nextChecks.push({
      id: 'resolve-disagreement',
      action: `Compare primary source details for ${nums}.`,
      reason:
        'Retrieved summaries raised caveats or counter-cues alongside those claims.',
    });
  }

  const hasUncertaintyOrPartialComparison = claimAssessments.some((c) =>
    c.caveats.some(
      (cav) =>
        cav.code === 'original_uncertainty' || cav.code === 'partial_comparison'
    )
  );
  if (hasUncertaintyOrPartialComparison) {
    nextChecks.push({
      id: 'confirm-exact-specs',
      action: 'Verify exact model numbers, configurations, and side-by-side specifications.',
      reason:
        'Claims contain conditional phrasing, approximate figures, or partial comparison coverage.',
    });
  }

  const commercialOrSponsorSignals = influenceSignals.filter(
    (sig) =>
      sig.label.toLowerCase().includes('commercial') ||
      sig.label.toLowerCase().includes('sponsor') ||
      sig.label.toLowerCase().includes('affiliate')
  );
  if (commercialOrSponsorSignals.length > 0) {
    const hosts = [...new Set(commercialOrSponsorSignals.map((s) => s.hostname))].join(', ');
    nextChecks.push({
      id: 'cross-check-commercial',
      action: `Cross-check claims from ${hosts} against independent tests or reviews.`,
      reason:
        'Commercial or promotional framing cues were observed on those links.',
    });
  }

  if (stats.retrievedSourceCount > 0 && !fullTextFetched && nextChecks.length < 5) {
    nextChecks.push({
      id: 'read-full-pages',
      action: 'Read the full text on retrieved source pages before deciding.',
      reason:
        'Checks inspected short metadata summaries rather than full article bodies or methodology.',
    });
  }

  const olderCaveat = claimAssessments
    .flatMap((c) => c.caveats)
    .find((cav) => cav.code === 'older_source');
  if (olderCaveat && nextChecks.length < 5) {
    nextChecks.push({
      id: 'check-recency',
      action: 'Check for newer updates or current pricing on older cited pages.',
      reason: olderCaveat.text,
    });
  }

  const hasOpinionClaim = claimAssessments.some((c) => c.claimType === 'opinion');
  if (hasOpinionClaim && nextChecks.length < 5) {
    nextChecks.push({
      id: 'weigh-subjective-priorities',
      action: 'Weigh recommendation claims against your own priorities and constraints.',
      reason:
        'Subjective recommendations cannot be proven true or false from source metadata.',
    });
  }

  return {
    overview,
    takeaway,
    claimFindings,
    influenceSignals,
    nextChecks: nextChecks.slice(0, 5),
  };
}
