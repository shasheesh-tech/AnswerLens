import { DEMO_INPUT_EXAMPLE } from '../answer-input/demo-data.mjs';
import { extractClaimBreakdown } from '../claim-breakdown/claim-extractor.mjs';
import { estimateSourceType } from '../source-context/source-classifier.mjs';
import {
  buildEvidenceChecksPayload,
  createEvidenceAnalysis,
} from '../evidence-checks/evidence-checks-model.mjs';

const DEMO_SOURCE_FIXTURES = Object.freeze({
  'https://www.energy.gov/energysaver/heat-pump-water-heaters': {
    id: 'demo-source-1',
    retrievalStatus: 'retrieved',
    retrievalNote:
      'Prepared demo fixture (illustrative sample metadata — not fetched live during this run).',
    title: 'Heat Pump Water Heaters (Demo Sample)',
    publisher: 'U.S. Department of Energy (Demo Sample)',
    publishedAt: '2024-09-15',
    description:
      'Illustrative sample overview: Heat-pump water heaters move heat from surrounding air, often qualify for federal tax credits and utility rebates to offset a higher upfront purchase price, and need adequate air space where fan noise is acceptable.',
  },
  'https://www.energystar.gov/products/water_heaters/high_efficiency_electric_storage_water_heaters/how_it_works': {
    id: 'demo-source-2',
    retrievalStatus: 'retrieved',
    retrievalNote:
      'Prepared demo fixture (illustrative sample metadata — not fetched live during this run).',
    title: 'How Heat Pump Water Heaters Work (Demo Sample)',
    publisher: 'ENERGY STAR (Demo Sample)',
    publishedAt: '2025-02-10',
    description:
      'Illustrative sample guide: By moving heat from surrounding air instead of generating heat directly, hybrid heat-pump water heaters use two to three times less electricity than a conventional electric tank.',
  },
  'https://www.consumerreports.org/appliances/water-heaters/buying-guide/': {
    id: 'demo-source-3',
    retrievalStatus: 'unavailable',
    retrievalNote:
      'Demo unavailability case: simulated blocked page (HTTP 403) to demonstrate how AnswerLens handles unretrieved sources.',
    title: null,
    publisher: null,
    publishedAt: null,
    description: null,
  },
  'https://www.rheem.com/products/residential/water-heating/heat-pump-water-heaters/': {
    id: 'demo-source-4',
    retrievalStatus: 'partially_available',
    retrievalNote:
      'Prepared demo fixture (illustrative commercial sample — not fetched live during this run).',
    title: 'Hybrid Electric Heat Pump Water Heaters (Demo Sample)',
    publisher: 'Rheem Manufacturing (Demo Sample)',
    publishedAt: '2025-04-01',
    description:
      'Illustrative sample product page: Highlights energy-saving hybrid water heater models, smart controls, and potential utility rebates for residential installations.',
  },
});

/**
 * Build a complete, internally consistent walkthrough payload across Modules 1–5
 * using the existing heat-pump water-heater demo input and Module 4's real analyzer.
 */
export function buildDemoWalkthroughData() {
  const now = new Date().toISOString();
  const submissionId = 'demo-heat-pump-walkthrough';

  const sources = DEMO_INPUT_EXAMPLE.sourceUrls.map((url, index) => {
    const parsed = new URL(url);
    const fixture = DEMO_SOURCE_FIXTURES[url];
    const sourceType = estimateSourceType({
      url,
      hostname: parsed.hostname,
      title: fixture?.title || '',
      publisher: fixture?.publisher || '',
      description: fixture?.description || '',
    });

    return {
      id: fixture?.id || `demo-source-${index + 1}`,
      url: parsed.href,
      finalUrl: parsed.href,
      rawInput: url,
      hostname: parsed.hostname,
      retrievalStatus: fixture?.retrievalStatus || 'unavailable',
      retrievalNote: fixture?.retrievalNote || 'Prepared demo fixture.',
      retrievedAt: fixture?.retrievalStatus === 'unavailable' ? null : now,
      title: fixture?.title ?? null,
      publisher: fixture?.publisher ?? null,
      publishedAt: fixture?.publishedAt ?? null,
      description: fixture?.description ?? null,
      sourceType,
      isDemoFixture: true,
      provenance: {
        domainSource: 'submitted_url',
        metadataSource:
          fixture?.retrievalStatus === 'unavailable' ? 'unavailable' : 'demo_fixture',
        sourceTypeSource: 'heuristic_estimate',
      },
    };
  });

  const submission = {
    id: submissionId,
    submittedAt: now,
    answerText: DEMO_INPUT_EXAMPLE.answerText,
    characterCount: DEMO_INPUT_EXAMPLE.answerText.length,
    sources: sources.map(({ id, url, rawInput, hostname }) => ({
      id,
      url,
      rawInput,
      hostname,
    })),
    metadata: {
      inputMode: 'demo',
      isDemoFixture: true,
      sourceCount: sources.length,
      scopeNote: 'Includes only prepared demo answer text and sample source URLs.',
    },
  };

  const extracted = extractClaimBreakdown(DEMO_INPUT_EXAMPLE.answerText);
  const claims = extracted.claims.map((claim, index) => ({
    id: `demo-claim-${index + 1}`,
    text: claim.text,
    type: claim.type,
  }));

  const claimBreakdown = {
    submissionId,
    submittedAt: now,
    reviewedAt: now,
    answerText: submission.answerText,
    sourceUrls: sources.map((source) => source.url),
    sources: submission.sources.map((source) => ({ ...source })),
    claims,
    metadata: {
      ...submission.metadata,
      claimCount: claims.length,
      extractionMethod: 'local-topic-grouping-heuristic',
    },
  };

  const sourceContext = {
    submissionId,
    submittedAt: now,
    reviewedAt: now,
    contextReviewedAt: now,
    answerText: submission.answerText,
    sourceUrls: sources.map((source) => source.url),
    claims: claims.map((claim) => ({ ...claim })),
    sources,
    removedSourceIds: [],
    metadata: {
      ...claimBreakdown.metadata,
      sourceCount: sources.length,
      removedSourceCount: 0,
    },
  };

  const analysis = createEvidenceAnalysis(sourceContext);
  const evidenceChecks = buildEvidenceChecksPayload(sourceContext, analysis);

  // Propagate demo fixture marker into per-source assessments so UI labels stay honest.
  for (const assessment of evidenceChecks.claimAssessments) {
    assessment.isDemoFixture = true;
    for (const sa of assessment.sourceAssessments) {
      sa.isDemoFixture = true;
    }
  }

  return {
    submission,
    claimBreakdown,
    sourceContext,
    evidenceChecks,
  };
}
