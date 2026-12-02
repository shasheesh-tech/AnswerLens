import test from 'node:test';
import assert from 'node:assert/strict';

import { createAppState, isStepUnlocked } from '../src/app/app-state.mjs';
import { normalizeHttpUrl } from '../src/shared/validation.mjs';
import { DEMO_INPUT_EXAMPLE } from '../src/modules/answer-input/demo-data.mjs';
import {
  buildSubmissionPayload,
  createInitialInputState,
  createSourceRow,
  evaluateInputState,
} from '../src/modules/answer-input/answer-input-model.mjs';
import { extractClaimBreakdown } from '../src/modules/claim-breakdown/claim-extractor.mjs';
import {
  buildClaimBreakdownPayload,
  createInitialBreakdownFromSubmission,
  evaluateClaimBreakdown,
} from '../src/modules/claim-breakdown/claim-breakdown-model.mjs';
import {
  applyMetadataResult,
  buildSourceContextPayload,
  createInitialSourceItem,
} from '../src/modules/source-context/source-context-model.mjs';
import { isPrivateOrReservedIp } from '../server-metadata.mjs';
import {
  buildEvidenceChecksPayload,
  createEvidenceAnalysis,
} from '../src/modules/evidence-checks/evidence-checks-model.mjs';
import { buildSummaryReportData } from '../src/modules/summary-report/summary-report-model.mjs';
import { buildDocxReportBytes } from '../src/modules/summary-report/docx-exporter.mjs';
import { buildDemoWalkthroughData } from '../src/modules/demo-example/demo-fixtures.mjs';

test('demo walkthrough resets cleanly before a fresh user submission', () => {
  const store = createAppState();
  const demo = buildDemoWalkthroughData();

  store.loadDemoWalkthrough(demo);
  assert.equal(store.getState().demoActive, true);
  assert.equal(store.getState().claimBreakdown.claims.length, 4);

  store.clearSubmission();
  assert.equal(store.getState().demoActive, false);
  assert.equal(store.getState().submission, null);
  assert.equal(store.getState().claimBreakdown, null);
  assert.equal(store.getState().sourceContext, null);
  assert.equal(store.getState().evidenceChecks, null);

  store.setSubmission({
    id: 'manual-1',
    submittedAt: '2026-12-02T12:00:00.000Z',
    answerText: 'Manual test answer.',
    characterCount: 19,
    sources: [{ id: 's1', url: 'https://example.org/test', rawInput: 'https://example.org/test', hostname: 'example.org' }],
    metadata: { inputMode: 'manual', sourceCount: 1, scopeNote: 'Manual' },
  });

  assert.equal(store.getState().demoActive, false);
  assert.equal(store.getState().activeStep, 'claims');
  assert.equal(store.getState().submission.id, 'manual-1');
  assert.equal(store.getState().evidenceChecks, null);
});

test('staged navigation advances, preserves backward navigation, invalidates on edit, and supports recovery state', () => {
  const store = createAppState();
  assert.equal(store.getState().activeStep, 'input');
  assert.equal(isStepUnlocked(store.getState(), 'claims'), false);

  // Attempting to jump to a locked stage triggers recovery state without fabricating data
  const jumped = store.setActiveStep('report');
  assert.equal(jumped, false);
  assert.equal(store.getState().requestedStep, 'report');

  // Demo walkthrough unlocks all 5 steps and starts at Claim review
  const demo = buildDemoWalkthroughData();
  store.loadDemoWalkthrough(demo);
  assert.equal(store.getState().activeStep, 'claims');
  assert.equal(store.getState().requestedStep, null);
  assert.equal(isStepUnlocked(store.getState(), 'report'), true);

  // Navigating backward to input preserves claims, sources, and evidence
  assert.equal(store.setActiveStep('input'), true);
  assert.equal(store.getState().activeStep, 'input');
  assert.equal(store.getState().claimBreakdown.claims.length, 4);
  assert.ok(store.getState().evidenceChecks);

  // Navigating forward to report works without losing data
  assert.equal(store.setActiveStep('report'), true);
  assert.equal(store.getState().activeStep, 'report');

  // Editing an earlier stage invalidates stale downstream results
  assert.equal(store.setActiveStep('claims'), true);
  store.clearClaimBreakdown();
  assert.equal(store.getState().claimBreakdown, null);
  assert.equal(store.getState().sourceContext, null);
  assert.equal(store.getState().evidenceChecks, null);
  assert.equal(store.getState().demoActive, false);
  assert.equal(isStepUnlocked(store.getState(), 'sources'), false);

  // Editing input invalidates submission and locks downstream steps
  assert.equal(store.setActiveStep('input'), true);
  store.invalidateFromInput();
  assert.equal(store.getState().submission, null);
  assert.equal(isStepUnlocked(store.getState(), 'claims'), false);
});

test('summary report reflects normal user findings accurately without a trust score', () => {
  const context = {
    submissionId: 'user-run-1',
    submittedAt: '2026-12-02T10:00:00.000Z',
    reviewedAt: '2026-12-02T10:01:00.000Z',
    contextReviewedAt: '2026-12-02T10:02:00.000Z',
    answerText: 'Solar panels reduce electricity bills. Utility rebates vary by state.',
    sourceUrls: ['https://www.energy.gov/eere/solar', 'https://example.org/unavailable'],
    claims: [
      { id: 'c1', text: 'Federal tax credits and rebates can reduce solar installation costs.', type: 'factual' },
      { id: 'c2', text: 'Unverified claim with no matching summary.', type: 'factual' },
    ],
    sources: [
      {
        id: 's1',
        url: 'https://www.energy.gov/eere/solar',
        hostname: 'www.energy.gov',
        retrievalStatus: 'retrieved',
        title: 'Homeowner Solar Guide',
        publishedAt: '2025-05-01',
        description: 'Solar installation costs can be reduced through federal tax credits and state rebates.',
        sourceType: { category: 'official', label: 'Official organization', isEstimate: true, basis: 'Estimated from public-sector domain.' },
      },
      {
        id: 's2',
        url: 'https://example.org/unavailable',
        hostname: 'example.org',
        retrievalStatus: 'unavailable',
        retrievalNote: 'Timed out while trying to reach the source page.',
        title: null,
        publishedAt: null,
        description: null,
        sourceType: { category: 'unclassified', label: 'Unclassified', isEstimate: true, basis: 'Insufficient signals.' },
      },
    ],
    metadata: { inputMode: 'manual', sourceCount: 2, claimCount: 2 },
  };

  const analysis = createEvidenceAnalysis(context);
  const evidencePayload = buildEvidenceChecksPayload(context, analysis);
  const report = buildSummaryReportData(evidencePayload);

  assert.equal(report.overview.title, 'AnswerLens Report');
  assert.equal(report.overview.isDemo, false);
  assert.deepEqual(report.overview.indicators, ['Heuristic', 'Limited data']);
  assert.equal(report.claimFindings[0].overallStatus, 'some_support');
  assert.equal(report.claimFindings[1].overallStatus, 'insufficient_evidence');
  assert.match(report.takeaway, /Across 2 reviewed claims/);
  assert.equal(report.nextChecks.some((step) => step.id === 'check-unretrieved-sources'), true);
});

test('DOCX exporter builds a valid PKZIP archive with required WordprocessingML parts', () => {
  const demo = buildDemoWalkthroughData();
  // Inject special XML characters into one claim text to verify safe XML escaping
  demo.evidenceChecks.claimAssessments[0].claimText += ' <Test & "Escape">';
  const report = buildSummaryReportData(demo.evidenceChecks);
  const bytes = buildDocxReportBytes(demo.evidenceChecks, report);

  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 1000);
  // Local file header PK\x03\x04 at offset 0
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  const decoded = new TextDecoder('utf-8').decode(bytes);
  assert.match(decoded, /\[Content_Types\]\.xml/);
  assert.match(decoded, /word\/document\.xml/);
  assert.match(decoded, /word\/_rels\/document\.xml\.rels/);
  assert.match(decoded, /&lt;Test &amp; &quot;Escape&quot;&gt;/);
  assert.match(decoded, /AnswerLens Report/);
});

test('validation and SSRF IP guards reject malformed URLs and local/private IPs', () => {
  assert.equal(normalizeHttpUrl('example.com').valid, false);
  assert.equal(normalizeHttpUrl('https://example.org/path').valid, true);
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.ok(extractClaimBreakdown('Product A lasts 14 hours. It is better than B.').claims.length === 2);
});

test('demo input example validates, advances to claims, preserves back navigation, and resets cleanly into a normal full pipeline run', () => {
  const store = createAppState();

  // 1. Load demo input example into Module 1 state & validate
  const demoInputState = {
    ...createInitialInputState(),
    answerText: DEMO_INPUT_EXAMPLE.answerText,
    sources: DEMO_INPUT_EXAMPLE.sourceUrls.map((url) => createSourceRow(url)),
    inputMode: 'demo',
  };
  const demoEval = evaluateInputState(demoInputState);
  assert.equal(demoEval.valid, true);
  assert.equal(demoEval.formState, 'ready');

  const demoSubmission = buildSubmissionPayload(demoInputState, demoEval);
  assert.ok(demoSubmission);
  assert.equal(demoSubmission.sources.length, 4);
  assert.equal(demoSubmission.metadata.inputMode, 'demo');

  // 2. Analyze answer stores submission and advances from input -> claims
  store.setSubmission(demoSubmission);
  assert.equal(store.getState().activeStep, 'claims');
  assert.equal(store.getState().submission.id, demoSubmission.id);

  const demoBreakdown = createInitialBreakdownFromSubmission(demoSubmission);
  const demoClaimsEval = evaluateClaimBreakdown(demoBreakdown.claims);
  assert.equal(demoClaimsEval.valid, true);
  const demoClaimPayload = buildClaimBreakdownPayload(
    demoSubmission,
    demoBreakdown.claims,
    demoClaimsEval
  );
  assert.ok(demoClaimPayload);
  store.setClaimBreakdown(demoClaimPayload);
  assert.equal(store.getState().activeStep, 'sources');

  // 3. Navigate back to input and verify submission & claims remain intact
  assert.equal(store.setActiveStep('input'), true);
  assert.equal(store.getState().activeStep, 'input');
  assert.equal(store.getState().submission.id, demoSubmission.id);
  assert.ok(store.getState().claimBreakdown);

  // 4. Edit input invalidates downstream state, then switch to a fresh manual submission
  store.invalidateFromInput();
  assert.equal(store.getState().submission, null);
  assert.equal(store.getState().claimBreakdown, null);
  assert.equal(isStepUnlocked(store.getState(), 'claims'), false);

  const manualInputState = {
    ...createInitialInputState(),
    answerText: 'Community solar programs lower monthly electric bills. Savings depend on local utility rules.',
    sources: [
      createSourceRow('https://www.energy.gov/eere/solar'),
      createSourceRow('https://example.org/unavailable'),
    ],
    inputMode: 'manual',
  };
  const manualEval = evaluateInputState(manualInputState);
  assert.equal(manualEval.valid, true);
  const manualSubmission = buildSubmissionPayload(manualInputState, manualEval);
  store.setSubmission(manualSubmission);
  assert.equal(store.getState().activeStep, 'claims');

  // 5. Complete Claims -> Sources -> Evidence -> Report -> DOCX export
  const manualBreakdown = createInitialBreakdownFromSubmission(manualSubmission);
  const manualClaimPayload = buildClaimBreakdownPayload(
    manualSubmission,
    manualBreakdown.claims,
    evaluateClaimBreakdown(manualBreakdown.claims)
  );
  store.setClaimBreakdown(manualClaimPayload);
  assert.equal(store.getState().activeStep, 'sources');

  const sourceItems = manualClaimPayload.sources.map((src, idx) => {
    const initial = createInitialSourceItem(src);
    if (idx === 0) {
      return applyMetadataResult(initial, {
        status: 'retrieved',
        finalUrl: src.url,
        domain: src.hostname,
        title: 'Community Solar Overview',
        publisher: 'U.S. Department of Energy',
        publishedAt: '2025-05-01',
        description: 'Community solar programs help households lower monthly electric bills.',
        retrievedAt: '2026-12-02T12:00:00.000Z',
        note: 'Public metadata retrieved.',
      });
    }
    return applyMetadataResult(initial, {
      status: 'unavailable',
      finalUrl: src.url,
      domain: src.hostname,
      title: null,
      publisher: null,
      publishedAt: null,
      description: null,
      retrievedAt: '2026-12-02T12:00:00.000Z',
      note: 'Timed out reaching source page.',
    });
  });

  const sourceContextPayload = buildSourceContextPayload(manualClaimPayload, sourceItems);
  assert.ok(sourceContextPayload);
  store.setSourceContext(sourceContextPayload);
  assert.equal(store.getState().activeStep, 'evidence');

  const evidenceAnalysis = createEvidenceAnalysis(sourceContextPayload);
  const evidencePayload = buildEvidenceChecksPayload(sourceContextPayload, evidenceAnalysis);
  store.setEvidenceChecks(evidencePayload);
  assert.equal(store.getState().activeStep, 'report');

  const report = buildSummaryReportData(evidencePayload);
  assert.equal(report.overview.isDemo, false);
  assert.ok(report.claimFindings.length >= 1);

  const docxBytes = buildDocxReportBytes(evidencePayload, report);
  assert.ok(docxBytes instanceof Uint8Array);
  assert.equal(docxBytes[0], 0x50);
  assert.equal(docxBytes[1], 0x4b);
});
