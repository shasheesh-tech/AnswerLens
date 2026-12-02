import {
  CLAIM_TYPE_LABELS,
  EVIDENCE_STATUS_SHORT_LABELS,
  PROVENANCE_LABELS,
  SOURCE_RELATIONSHIP_COMPACT_LABELS,
} from '../../shared/labels.mjs';
import {
  buildEvidenceChecksPayload,
  createEvidenceAnalysis,
} from './evidence-checks-model.mjs';

const COMPACT_OVERALL_LABELS = EVIDENCE_STATUS_SHORT_LABELS;
const COMPACT_RELATIONSHIP_LABELS = SOURCE_RELATIONSHIP_COMPACT_LABELS;

const SHARED_CAVEAT_CODES = new Set([
  'unretrieved_sources',
  'summary_only',
  'older_source',
]);

const CLAIM_SPECIFIC_CAVEAT_PRIORITY = [
  'challenged_without_support',
  'subjective_claim',
  'future_prediction',
  'partial_comparison',
  'original_uncertainty',
];

function getOverallBadgeClass(status) {
  if (status === 'some_support') return 'ev-badge ev-badge--support';
  if (status === 'sources_disagree') return 'ev-badge ev-badge--disagree';
  if (status === 'related_only') return 'ev-badge ev-badge--related';
  return 'ev-badge ev-badge--insufficient';
}

function getRelationshipBadgeClass(relationship) {
  if (relationship === 'supports') return 'ev-badge ev-badge--support';
  if (relationship === 'challenges') return 'ev-badge ev-badge--challenges';
  if (relationship === 'related') return 'ev-badge ev-badge--related';
  return 'ev-badge ev-badge--not-assessed';
}

function createProvenanceTag(provenanceKey) {
  const tag = document.createElement('span');
  tag.className = 'provenance-tag';
  tag.textContent = PROVENANCE_LABELS[provenanceKey] || 'Not assessed';
  return tag;
}

function formatCompactSourceSummary(counts) {
  const parts = [];
  if (counts.supports > 0) parts.push(`${counts.supports} support`);
  if (counts.challenges > 0) parts.push(`${counts.challenges} challenge`);
  if (counts.related > 0) parts.push(`${counts.related} related`);
  if (counts.notAssessed > 0) parts.push(`${counts.notAssessed} not assessed`);
  return parts.length > 0 ? parts.join(' · ') : '0 sources';
}

function pickMaterialClaimCaveat(caveats) {
  for (const code of CLAIM_SPECIFIC_CAVEAT_PRIORITY) {
    const found = caveats.find((c) => c.code === code);
    if (found) return found;
  }
  return null;
}

function collectSharedCaveats(analysis) {
  const seen = new Map();
  for (const assessment of analysis.claimAssessments) {
    for (const caveat of assessment.caveats) {
      if (SHARED_CAVEAT_CODES.has(caveat.code) && !seen.has(caveat.code)) {
        seen.set(caveat.code, caveat.text);
      }
    }
  }
  return [...seen.values()];
}

/**
 * Mounts Module 4 (Evidence and Influence Checks) into the provided DOM container.
 *
 * @param {HTMLElement} container
 * @param {object} options
 * @param {(payload: object) => void} [options.onContinue] Callback receiving structured evidence findings for Module 5.
 * @returns {{ setSourceContext: (sourceContext: object | null) => void, focusHeading: () => void, destroy: () => void }}
 */
export function mountEvidenceChecks(container, { onContinue } = {}) {
  if (!container) {
    throw new Error('mountEvidenceChecks requires a valid DOM container.');
  }

  let currentContext = null;
  let currentAnalysis = null;
  let lastContextKey = null;

  const detailControllers = [];

  container.innerHTML = `
    <section class="card evidence-checks-card" aria-labelledby="evidence-checks-title">
      <div class="evidence-checks__header">
        <div class="evidence-checks__heading-group">
          <span class="step-badge">Step 4 of 5</span>
          <h2 id="evidence-checks-title" class="evidence-checks__title" tabindex="-1">
            Evidence and influence checks
          </h2>
          <p class="evidence-checks__lead" data-role="evidence-lead"></p>
        </div>
        <button
          type="button"
          class="btn btn--secondary"
          data-action="toggle-all-details"
          aria-pressed="false"
          hidden
        >
          Show all details
        </button>
      </div>

      <div class="evidence-overview" data-role="evidence-overview" hidden></div>

      <section class="evidence-shared-limits" data-role="shared-limits" aria-labelledby="shared-limits-title" hidden>
        <h3 id="shared-limits-title" class="evidence-shared-limits__title">
          Assessment scope &amp; shared limitations
        </h3>
        <ul class="evidence-shared-limits__list" data-role="shared-limits-list"></ul>
      </section>

      <div class="notice notice--warn" data-role="empty-evidence-note" hidden>
        At least one reviewed claim and one active visible source are needed to run evidence checks.
      </div>

      <ol class="evidence-claims-list" data-role="claims-results-list" aria-live="polite"></ol>

      <div class="evidence-checks__footer">
        <div class="evidence-checks__submit-row">
          <p class="evidence-checks__status" data-role="evidence-status" aria-live="polite"></p>
          <button type="button" class="btn btn--primary" data-action="continue" disabled>
            Continue to summary report →
          </button>
        </div>
      </div>
    </section>
  `;

  const titleEl = container.querySelector('#evidence-checks-title');
  const leadEl = container.querySelector('[data-role="evidence-lead"]');
  const toggleAllBtn = container.querySelector('[data-action="toggle-all-details"]');
  const overviewEl = container.querySelector('[data-role="evidence-overview"]');
  const sharedLimitsEl = container.querySelector('[data-role="shared-limits"]');
  const sharedLimitsListEl = container.querySelector('[data-role="shared-limits-list"]');
  const emptyNoteEl = container.querySelector('[data-role="empty-evidence-note"]');
  const claimsListEl = container.querySelector('[data-role="claims-results-list"]');
  const statusEl = container.querySelector('[data-role="evidence-status"]');
  const continueBtn = container.querySelector('[data-action="continue"]');

  function syncToggleAllButton() {
    if (detailControllers.length === 0) {
      toggleAllBtn.hidden = true;
      return;
    }

    toggleAllBtn.hidden = false;
    const allExpanded = detailControllers.every((ctrl) => ctrl.isExpanded());
    toggleAllBtn.textContent = allExpanded ? 'Hide all details' : 'Show all details';
    toggleAllBtn.setAttribute('aria-pressed', allExpanded ? 'true' : 'false');
  }

  function renderOverview(stats) {
    overviewEl.replaceChildren();
    if (!stats || stats.claimCount === 0) {
      overviewEl.hidden = true;
      return;
    }

    overviewEl.hidden = false;
    const items = [
      { label: 'Claims reviewed', value: stats.claimCount },
      { label: 'Some support', value: stats.someSupportCount },
      { label: 'Sources disagree', value: stats.disagreeCount },
      { label: 'Related only', value: stats.relatedOnlyCount },
      { label: 'Not enough evidence', value: stats.insufficientCount },
    ];

    for (const stat of items) {
      const box = document.createElement('div');
      box.className = 'evidence-overview__stat';

      const val = document.createElement('span');
      val.className = 'evidence-overview__value';
      val.textContent = String(stat.value);

      const lbl = document.createElement('span');
      lbl.className = 'evidence-overview__label';
      lbl.textContent = stat.label;

      box.append(val, lbl);
      overviewEl.append(box);
    }
  }

  function renderSharedLimits(analysis) {
    sharedLimitsListEl.replaceChildren();
    const { summaryStats } = analysis;

    if (summaryStats.claimCount === 0 || summaryStats.sourceCount === 0) {
      sharedLimitsEl.hidden = true;
      return;
    }

    sharedLimitsEl.hidden = false;
    const bullets = [
      'Checks compare claims only against retrieved page summaries—not full article text, hidden AI searches, or a trust score.',
      ...collectSharedCaveats(analysis),
    ];

    for (const text of bullets) {
      const li = document.createElement('li');
      li.textContent = text;
      sharedLimitsListEl.append(li);
    }
  }

  function renderSourceRow(sa, claimIndex, sourceIndex, claimCaveats) {
    const li = document.createElement('li');
    li.className = 'evidence-source-item';

    const detailId = `ev-detail-${claimIndex}-${sourceIndex}`;
    let expanded = false;

    const bar = document.createElement('div');
    bar.className = 'evidence-source-item__bar';

    const identity = document.createElement('div');
    identity.className = 'evidence-source-item__identity';

    const domain = document.createElement('span');
    domain.className = 'evidence-source-item__domain';
    domain.textContent = sa.hostname || sa.url;
    if (sa.title) {
      domain.title = sa.title;
    }

    identity.append(domain);

    if (sa.influenceSignals.length > 0) {
      const cue = document.createElement('span');
      cue.className = 'evidence-source-item__cue';
      cue.textContent = sa.influenceSignals[0].label;
      identity.append(cue);
    }

    const controls = document.createElement('div');
    controls.className = 'evidence-source-item__controls';

    const relBadge = document.createElement('span');
    relBadge.className = getRelationshipBadgeClass(sa.relationship);
    relBadge.textContent =
      COMPACT_RELATIONSHIP_LABELS[sa.relationship] || sa.relationshipLabel;

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn--ghost evidence-source-item__toggle';
    toggleBtn.textContent = 'Details';
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-controls', detailId);

    controls.append(relBadge, toggleBtn);
    bar.append(identity, controls);

    // Collapsible detail drawer
    const detail = document.createElement('div');
    detail.id = detailId;
    detail.className = 'evidence-source-detail';
    detail.hidden = true;

    const metaLine = document.createElement('p');
    metaLine.className = 'evidence-source-detail__meta';
    const metaParts = [sa.title ? sa.title : 'Page title unavailable'];
    if (sa.publishedAt) metaParts.push(`Date: ${sa.publishedAt}`);
    if (sa.sourceType?.label) metaParts.push(`Estimated type: ${sa.sourceType.label}`);
    metaLine.textContent = metaParts.join(' · ');
    detail.append(metaLine);

    const grid = document.createElement('div');
    grid.className = 'evidence-source-detail__grid';

    // Evidence basis panel
    const evidencePanel = document.createElement('div');
    evidencePanel.className = 'evidence-panel';

    const evHead = document.createElement('div');
    evHead.className = 'evidence-panel__head';

    const evTitle = document.createElement('h4');
    evTitle.className = 'evidence-panel__heading';
    evTitle.textContent = 'Evidence basis';
    evHead.append(evTitle);

    if (sa.isDemoFixture && sa.relationship !== 'not_assessed') {
      const demoTag = document.createElement('span');
      demoTag.className = 'provenance-tag';
      demoTag.textContent = 'Demo data';
      evHead.append(demoTag);
    }
    evHead.append(createProvenanceTag(sa.provenance));

    const evText = document.createElement('p');
    evText.className =
      sa.relationship === 'not_assessed'
        ? 'evidence-panel__text evidence-panel__text--muted'
        : 'evidence-panel__text';
    evText.textContent = sa.explanation;

    evidencePanel.append(evHead, evText);

    if (sa.excerpt) {
      const excerptQuote = document.createElement('blockquote');
      excerptQuote.className = 'evidence-excerpt';
      const prefix = sa.isDemoFixture
        ? `Illustrative demo summary (${sa.hostname || 'source'})`
        : `Retrieved summary (${sa.hostname || 'source'})`;
      excerptQuote.textContent = `${prefix}: “${sa.excerpt}”`;
      evidencePanel.append(excerptQuote);
    }

    // Visible influence & framing panel
    const influencePanel = document.createElement('div');
    influencePanel.className = 'evidence-panel';

    const infHead = document.createElement('div');
    infHead.className = 'evidence-panel__head';

    const infTitle = document.createElement('h4');
    infTitle.className = 'evidence-panel__heading';
    infTitle.textContent = 'Visible influence & framing';
    infHead.append(infTitle);
    influencePanel.append(infHead);

    if (sa.influenceSignals.length > 0) {
      const sigList = document.createElement('ul');
      sigList.className = 'influence-signal-list';
      for (const sig of sa.influenceSignals) {
        const sigLi = document.createElement('li');
        sigLi.className = 'influence-signal-item';

        const sigHead = document.createElement('div');
        sigHead.className = 'influence-signal-item__head';

        const sigLabel = document.createElement('span');
        sigLabel.className = 'influence-signal-item__label';
        sigLabel.textContent = sig.label;

        sigHead.append(sigLabel, createProvenanceTag(sig.provenance));

        const sigDetail = document.createElement('p');
        sigDetail.className = 'influence-signal-item__detail';
        sigDetail.textContent = `Basis: ${sig.basis} ${sig.note}`;

        sigLi.append(sigHead, sigDetail);
        sigList.append(sigLi);
      }
      influencePanel.append(sigList);
    } else {
      const noneText = document.createElement('p');
      noneText.className = 'evidence-panel__text evidence-panel__text--muted';
      noneText.textContent =
        'No visible commercial or sponsorship signals observed in available URL or metadata.';
      influencePanel.append(noneText);
    }

    grid.append(evidencePanel, influencePanel);
    detail.append(grid);

    // Relevant caveats inside expanded view
    const detailCaveats = [];
    if (sa.retrievalStatus === 'unavailable') {
      detailCaveats.push(
        'Source caveat: Page metadata could not be retrieved, so this source could not be assessed against the claim.'
      );
    } else if (sa.retrievalStatus === 'partially_available' && !sa.excerpt) {
      detailCaveats.push(
        'Source caveat: Only partial header fields were retrieved (no summary excerpt available).'
      );
    }
    const materialClaimCaveat = pickMaterialClaimCaveat(claimCaveats);
    if (materialClaimCaveat) {
      detailCaveats.push(materialClaimCaveat.text);
    }

    if (detailCaveats.length > 0) {
      const cavEl = document.createElement('p');
      cavEl.className = 'evidence-detail-caveat';
      cavEl.textContent = detailCaveats.join(' ');
      detail.append(cavEl);
    }

    function setExpanded(nextExpanded) {
      expanded = nextExpanded;
      detail.hidden = !expanded;
      toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      toggleBtn.textContent = expanded ? 'Hide details' : 'Details';
    }

    toggleBtn.addEventListener('click', () => {
      setExpanded(!expanded);
      syncToggleAllButton();
    });

    detailControllers.push({
      isExpanded: () => expanded,
      setExpanded,
    });

    li.append(bar, detail);
    return li;
  }

  function renderClaimCard(assessment, claimIndex) {
    const li = document.createElement('li');
    li.className = 'evidence-claim-card';
    li.id = `evidence-claim-${assessment.claimId}`;
    li.tabIndex = -1;

    const top = document.createElement('div');
    top.className = 'evidence-claim__top';

    const identity = document.createElement('div');
    identity.className = 'evidence-claim__identity';

    const indexEl = document.createElement('span');
    indexEl.className = 'evidence-claim__index';
    indexEl.textContent = `Claim ${claimIndex + 1}`;

    const typePill = document.createElement('span');
    typePill.className = 'evidence-claim__type-pill';
    typePill.textContent = CLAIM_TYPE_LABELS[assessment.claimType] || assessment.claimType;

    identity.append(indexEl, typePill);

    const overallBadge = document.createElement('span');
    overallBadge.className = getOverallBadgeClass(assessment.overallStatus);
    overallBadge.textContent =
      COMPACT_OVERALL_LABELS[assessment.overallStatus] || assessment.overallStatusLabel;

    top.append(identity, overallBadge);

    const claimText = document.createElement('h3');
    claimText.className = 'evidence-claim__text';
    claimText.textContent = assessment.claimText;

    const summaryRow = document.createElement('div');
    summaryRow.className = 'evidence-claim__summary-row';

    const countsEl = document.createElement('p');
    countsEl.className = 'evidence-claim__counts';
    countsEl.textContent = formatCompactSourceSummary(assessment.counts);
    summaryRow.append(countsEl);

    const overviewCol = document.createElement('div');
    overviewCol.className = 'evidence-claim__overview';
    overviewCol.append(top, claimText, summaryRow);

    const materialCaveat = pickMaterialClaimCaveat(assessment.caveats);
    if (materialCaveat) {
      const cavNote = document.createElement('p');
      cavNote.className = 'evidence-claim__material-caveat';
      cavNote.textContent = materialCaveat.text;
      overviewCol.append(cavNote);
    }

    const sourceList = document.createElement('ul');
    sourceList.className =
      assessment.sourceAssessments.length > 5
        ? 'evidence-source-list evidence-source-list--scrollable'
        : 'evidence-source-list';

    assessment.sourceAssessments.forEach((sa, sourceIdx) => {
      sourceList.append(renderSourceRow(sa, claimIndex, sourceIdx, assessment.caveats));
    });

    li.append(overviewCol, sourceList);
    return li;
  }

  function render() {
    detailControllers.length = 0;

    if (!currentContext || !currentAnalysis) {
      container.hidden = true;
      return;
    }

    container.hidden = false;
    const { claimAssessments, summaryStats } = currentAnalysis;

    leadEl.textContent = `Compact overview of ${summaryStats.claimCount} reviewed ${summaryStats.claimCount === 1 ? 'claim' : 'claims'} across ${summaryStats.sourceCount} visible ${summaryStats.sourceCount === 1 ? 'source' : 'sources'}. Expand any source for excerpts and framing notes.`;

    const hasEmptyInputs =
      summaryStats.claimCount === 0 || summaryStats.sourceCount === 0;
    emptyNoteEl.hidden = !hasEmptyInputs;

    renderOverview(summaryStats);
    renderSharedLimits(currentAnalysis);

    claimsListEl.replaceChildren();
    claimAssessments.forEach((assessment, idx) => {
      claimsListEl.append(renderClaimCard(assessment, idx));
    });

    syncToggleAllButton();

    continueBtn.disabled = hasEmptyInputs;
    statusEl.className = 'evidence-checks__status';

    if (hasEmptyInputs) {
      statusEl.textContent = 'Claims and active sources are required before continuing.';
    } else {
      statusEl.textContent = `Evidence review ready for ${summaryStats.claimCount} ${summaryStats.claimCount === 1 ? 'claim' : 'claims'}.`;
      statusEl.classList.add('evidence-checks__status--ready');
    }
  }

  function handleToggleAll() {
    if (detailControllers.length === 0) return;
    const allExpanded = detailControllers.every((ctrl) => ctrl.isExpanded());
    const target = !allExpanded;
    for (const ctrl of detailControllers) {
      ctrl.setExpanded(target);
    }
    syncToggleAllButton();
  }

  function setSourceContext(sourceContext) {
    if (!sourceContext) {
      currentContext = null;
      currentAnalysis = null;
      lastContextKey = null;
      detailControllers.length = 0;
      claimsListEl.replaceChildren();
      container.hidden = true;
      return;
    }

    const nextKey = `${sourceContext.submissionId}:${sourceContext.contextReviewedAt}`;
    if (nextKey === lastContextKey) {
      return;
    }

    lastContextKey = nextKey;
    currentContext = sourceContext;
    currentAnalysis = createEvidenceAnalysis(sourceContext);
    render();
  }

  function handleContinue() {
    if (!currentContext || !currentAnalysis) return;
    const payload = buildEvidenceChecksPayload(currentContext, currentAnalysis);
    if (payload && typeof onContinue === 'function') {
      onContinue(payload);
    }
  }

  toggleAllBtn.addEventListener('click', handleToggleAll);
  continueBtn.addEventListener('click', handleContinue);
  render();

  return {
    setSourceContext,
    canContinue: () =>
      Boolean(
        currentAnalysis &&
          currentAnalysis.summaryStats.claimCount > 0 &&
          currentAnalysis.summaryStats.sourceCount > 0
      ),
    continueToNext: () => handleContinue(),
    focusHeading: () => {
      titleEl.focus();
    },
    focusClaim: (claimId) => {
      const target = container.querySelector(`#evidence-claim-${CSS.escape(claimId)}`);
      if (target) {
        target.focus();
      } else {
        titleEl.focus();
      }
    },
    destroy: () => {
      toggleAllBtn.removeEventListener('click', handleToggleAll);
      continueBtn.removeEventListener('click', handleContinue);
      container.innerHTML = '';
    },
  };
}
