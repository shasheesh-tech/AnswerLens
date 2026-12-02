import {
  CLAIM_TYPE_LABELS,
  EVIDENCE_STATUS_LABELS,
  PROVENANCE_LABELS,
  SOURCE_RELATIONSHIP_COMPACT_LABELS,
} from '../../shared/labels.mjs';
import { buildSummaryReportData } from './summary-report-model.mjs';
import { exportReportToDocx, exportReportToPdf } from './report-exporter.mjs';

const STATUS_BADGE_CLASS = Object.freeze({
  some_support: 'ev-badge ev-badge--support',
  sources_disagree: 'ev-badge ev-badge--disagree',
  related_only: 'ev-badge ev-badge--related',
  insufficient_evidence: 'ev-badge ev-badge--insufficient',
});

const REL_BADGE_CLASS = Object.freeze({
  supports: 'ev-badge ev-badge--support',
  challenges: 'ev-badge ev-badge--challenges',
  related: 'ev-badge ev-badge--related',
  not_assessed: 'ev-badge ev-badge--not-assessed',
});

function createBadge(text, cls) {
  const span = document.createElement('span');
  span.className = cls;
  span.textContent = text;
  return span;
}

/**
 * Mounts Module 5 (Redesigned Summary Report & Export) into the provided container.
 *
 * @param {HTMLElement} container
 * @param {object} options
 * @param {() => void} [options.onReviewClaims] Navigate to Module 2.
 * @param {() => void} [options.onReviewEvidence] Navigate to Module 4.
 * @param {(claimId: string) => void} [options.onJumpToClaim] Jump to a specific claim in Module 4.
 * @returns {{ setEvidenceChecks: (evidenceChecks: object | null) => void, focusHeading: () => void, destroy: () => void }}
 */
export function mountSummaryReport(
  container,
  { onReviewClaims, onReviewEvidence, onJumpToClaim } = {}
) {
  if (!container) {
    throw new Error('mountSummaryReport requires a valid DOM container.');
  }

  let currentChecks = null;
  let currentReport = null;
  let lastKey = null;

  container.innerHTML = `
    <section class="card summary-report-card" aria-labelledby="summary-report-title">
      <div class="report-header">
        <div class="report-header__top">
          <div class="report-header__title-group">
            <span class="step-badge no-print">Step 5 of 5</span>
            <div class="report-header__title-row">
              <h2 id="summary-report-title" class="report-header__title" tabindex="-1">
                AnswerLens Report
              </h2>
            </div>
            <p class="report-header__date" data-role="report-date"></p>
            <div class="report-header__indicators" data-role="report-indicators"></div>
          </div>

          <div class="summary-report__actions no-print">
            <div class="report-export-group" role="group" aria-label="Export report">
              <button type="button" class="btn btn--secondary" data-action="export-pdf" disabled>
                Export PDF
              </button>
              <button type="button" class="btn btn--primary" data-action="export-docx" disabled>
                Export Word (.docx)
              </button>
            </div>
            <button type="button" class="btn btn--ghost" data-action="review-claims">
              Review claims
            </button>
            <button type="button" class="btn btn--ghost" data-action="review-evidence">
              Detailed evidence
            </button>
          </div>
        </div>

        <p class="report-scope-note" data-role="report-scope" hidden></p>
        <p class="notice notice--error no-print" data-role="export-error" role="alert" hidden></p>
        <p class="notice notice--ready no-print" data-role="export-status" aria-live="polite" hidden></p>
      </div>

      <div class="notice notice--warn" data-role="empty-report-note" hidden>
        Not enough claim and source findings are available to generate a report.
        Complete Steps 1–4 above first.
      </div>

      <div data-role="report-body" hidden></div>
    </section>
  `;

  const titleEl = container.querySelector('#summary-report-title');
  const dateEl = container.querySelector('[data-role="report-date"]');
  const indicatorsEl = container.querySelector('[data-role="report-indicators"]');
  const scopeEl = container.querySelector('[data-role="report-scope"]');
  const exportErrorEl = container.querySelector('[data-role="export-error"]');
  const exportStatusEl = container.querySelector('[data-role="export-status"]');
  const exportPdfBtn = container.querySelector('[data-action="export-pdf"]');
  const exportDocxBtn = container.querySelector('[data-action="export-docx"]');
  const reviewClaimsBtn = container.querySelector('[data-action="review-claims"]');
  const reviewEvidenceBtn = container.querySelector('[data-action="review-evidence"]');
  const emptyNoteEl = container.querySelector('[data-role="empty-report-note"]');
  const reportBodyEl = container.querySelector('[data-role="report-body"]');

  function clearExportFeedback() {
    exportErrorEl.hidden = true;
    exportErrorEl.textContent = '';
    exportStatusEl.hidden = true;
    exportStatusEl.textContent = '';
  }

  function renderSectionHeader(titleText, countText = '') {
    const header = document.createElement('div');
    header.className = 'report-section__header';

    const title = document.createElement('h3');
    title.className = 'report-section__title';
    title.textContent = titleText;
    header.append(title);

    if (countText) {
      const count = document.createElement('span');
      count.className = 'report-section__count';
      count.textContent = countText;
      header.append(count);
    }

    return header;
  }

  function buildClaimCard(item, idx) {
    const li = document.createElement('li');
    li.className = 'report-claim-card';

    const detailId = `report-claim-detail-${idx}`;
    let expanded = false;

    const top = document.createElement('div');
    top.className = 'report-claim-card__top';

    const meta = document.createElement('div');
    meta.className = 'report-claim-card__meta';

    const indexEl = document.createElement('span');
    indexEl.className = 'report-claim-card__index';
    indexEl.textContent = `Claim ${item.claimNumber}`;

    const typePill = createBadge(
      CLAIM_TYPE_LABELS[item.claimType] || item.claimType,
      'evidence-claim__type-pill'
    );
    meta.append(indexEl, typePill);

    const statusLabel =
      EVIDENCE_STATUS_LABELS[item.overallStatus] || item.overallStatusLabel;
    const statusCls =
      STATUS_BADGE_CLASS[item.overallStatus] || STATUS_BADGE_CLASS.insufficient_evidence;
    const statusBadge = createBadge(statusLabel, statusCls);

    top.append(meta, statusBadge);

    const claimText = document.createElement('h4');
    claimText.className = 'report-claim-card__text';
    claimText.textContent = item.claimText;

    const oneLine = document.createElement('p');
    oneLine.className = 'report-claim-card__one-line';
    oneLine.textContent = item.oneLineSummary;

    const bar = document.createElement('div');
    bar.className = 'report-claim-card__bar';

    const sourceSummary = document.createElement('span');
    sourceSummary.className = 'report-claim-card__source-pills';
    const compactNames = item.sourceSummaries
      .map(
        (s) =>
          `${s.hostname} (${SOURCE_RELATIONSHIP_COMPACT_LABELS[s.relationship] || s.relationshipLabel})`
      )
      .join(' · ');
    sourceSummary.textContent = `${item.sourceCount} ${item.sourceCount === 1 ? 'source' : 'sources'}: ${compactNames}`;

    const controls = document.createElement('div');
    controls.className = 'report-claim-card__controls no-print';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn--secondary report-claim-card__toggle';
    toggleBtn.textContent = 'Show details';
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-controls', detailId);
    controls.append(toggleBtn);

    if (typeof onJumpToClaim === 'function') {
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'btn btn--ghost report-jump-btn';
      jumpBtn.textContent = 'Evidence view ↑';
      jumpBtn.addEventListener('click', () => {
        onJumpToClaim(item.claimId);
      });
      controls.append(jumpBtn);
    }

    bar.append(sourceSummary, controls);

    // Collapsible details section (kept visible automatically in @media print)
    const detail = document.createElement('div');
    detail.id = detailId;
    detail.className = 'report-claim-detail';
    detail.hidden = true;

    const srcList = document.createElement('ul');
    srcList.className = 'report-detail-sources';

    for (const sa of item.sourceSummaries) {
      const srcLi = document.createElement('li');
      srcLi.className = 'report-detail-source';

      const srcTop = document.createElement('div');
      srcTop.className = 'report-detail-source__top';

      const srcLink = document.createElement('a');
      srcLink.className = 'report-source-link';
      srcLink.href = sa.url;
      srcLink.target = '_blank';
      srcLink.rel = 'noopener noreferrer';
      srcLink.textContent = sa.hostname || sa.url;
      if (sa.title) srcLink.title = sa.title;

      const badges = document.createElement('div');
      badges.className = 'report-detail-source__badges';

      const relBadge = createBadge(
        sa.relationshipLabel,
        REL_BADGE_CLASS[sa.relationship] || REL_BADGE_CLASS.not_assessed
      );
      badges.append(relBadge);

      if (sa.isDemoFixture && sa.relationship !== 'not_assessed') {
        badges.append(createBadge('Demo data', 'provenance-tag provenance-tag--demo'));
      }
      badges.append(
        createBadge(PROVENANCE_LABELS[sa.provenance] || 'Not assessed', 'provenance-tag')
      );

      srcTop.append(srcLink, badges);

      const exp = document.createElement('p');
      exp.className = 'report-detail-source__exp';
      exp.textContent = sa.explanation;

      srcLi.append(srcTop, exp);

      if (sa.excerpt) {
        const excerpt = document.createElement('blockquote');
        excerpt.className = 'report-detail-source__excerpt';
        const prefix = sa.isDemoFixture
          ? 'Illustrative demo summary: '
          : 'Retrieved summary: ';
        excerpt.textContent = `${prefix}“${sa.excerpt}”`;
        srcLi.append(excerpt);
      }

      if (sa.influenceSignals.length > 0) {
        const sigText = document.createElement('p');
        sigText.className = 'report-detail-source__influence';
        sigText.textContent = `Visible framing: ${sa.influenceSignals
          .map((sig) => `${sig.label} (${sig.basis})`)
          .join('; ')}`;
        srcLi.append(sigText);
      }

      srcList.append(srcLi);
    }

    detail.append(srcList);

    if (item.caveats.length > 0) {
      const cavBox = document.createElement('p');
      cavBox.className = 'report-claim-card__caveats';
      cavBox.textContent = `Caveats: ${item.caveats.map((c) => c.text).join(' ')}`;
      detail.append(cavBox);
    }

    toggleBtn.addEventListener('click', () => {
      expanded = !expanded;
      detail.hidden = !expanded;
      toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      toggleBtn.textContent = expanded ? 'Hide details' : 'Show details';
    });

    li.append(top, claimText, oneLine, bar, detail);
    return li;
  }

  function render() {
    clearExportFeedback();
    indicatorsEl.replaceChildren();
    reportBodyEl.replaceChildren();

    if (!currentChecks) {
      currentReport = null;
      container.hidden = true;
      return;
    }

    container.hidden = false;
    currentReport = buildSummaryReportData(currentChecks);

    if (!currentReport || currentReport.overview.isEmpty) {
      dateEl.textContent = '';
      scopeEl.hidden = true;
      exportPdfBtn.disabled = true;
      exportDocxBtn.disabled = true;
      emptyNoteEl.hidden = false;
      reportBodyEl.hidden = true;
      return;
    }

    emptyNoteEl.hidden = true;
    reportBodyEl.hidden = false;
    exportPdfBtn.disabled = false;
    exportDocxBtn.disabled = false;

    const { overview, takeaway, claimFindings, influenceSignals, nextChecks } =
      currentReport;
    const { stats } = overview;

    dateEl.textContent = overview.analysisDate
      ? `Analysis date: ${overview.analysisDate}`
      : 'Analysis date unavailable';

    for (const indicator of overview.indicators) {
      let cls = 'report-indicator';
      if (indicator === 'Demo') cls = 'report-indicator report-indicator--demo';
      if (indicator === 'Limited data') cls = 'report-indicator report-indicator--limited';
      indicatorsEl.append(createBadge(indicator, cls));
    }

    scopeEl.hidden = false;
    scopeEl.textContent = overview.scopeNote;

    // 2. At-a-glance summary
    const summarySection = document.createElement('section');
    summarySection.className = 'report-section report-section--compact-top';
    summarySection.append(renderSectionHeader('At-a-glance summary'));

    if (overview.allSourcesUnavailable) {
      const limitedBanner = document.createElement('p');
      limitedBanner.className = 'notice notice--warn';
      limitedBanner.textContent =
        'Limited data: None of the submitted source links returned retrievable content. Statuses marked “Not enough evidence to assess” reflect missing data, not contradiction or support.';
      summarySection.append(limitedBanner);
    }

    const statGrid = document.createElement('div');
    statGrid.className = 'report-overview-grid';
    const statItems = [
      { label: 'Claims reviewed', value: stats.claimCount },
      { label: 'Some support', value: stats.someSupportCount },
      { label: 'Sources disagree', value: stats.disagreeCount },
      { label: 'Related only', value: stats.relatedOnlyCount },
      { label: 'Not enough evidence', value: stats.insufficientCount },
    ];
    for (const st of statItems) {
      const box = document.createElement('div');
      box.className = 'report-stat';

      const val = document.createElement('span');
      val.className = 'report-stat__value';
      val.textContent = String(st.value);

      const lbl = document.createElement('span');
      lbl.className = 'report-stat__label';
      lbl.textContent = st.label;

      box.append(val, lbl);
      statGrid.append(box);
    }

    const takeawayEl = document.createElement('p');
    takeawayEl.className = 'report-takeaway';
    takeawayEl.textContent = takeaway;

    summarySection.append(statGrid, takeawayEl);

    // 3. Claim findings
    const claimsSection = document.createElement('section');
    claimsSection.className = 'report-section';
    claimsSection.append(
      renderSectionHeader(
        'Claim findings',
        `${claimFindings.length} ${claimFindings.length === 1 ? 'claim' : 'claims'}`
      )
    );

    const claimsIntro = document.createElement('p');
    claimsIntro.className = 'report-section__intro';
    claimsIntro.textContent =
      '“Not enough evidence to assess” means retrieved content could not confirm or refute the claim—it is distinct from “Sources disagree.” Expand any claim for source summaries, caveats, and framing signals.';
    claimsSection.append(claimsIntro);

    const claimsList = document.createElement('ul');
    claimsList.className = 'report-claim-list';
    claimFindings.forEach((item, idx) => {
      claimsList.append(buildClaimCard(item, idx));
    });
    claimsSection.append(claimsList);

    // 4. Influence signals
    const influenceSection = document.createElement('section');
    influenceSection.className = 'report-section';
    influenceSection.append(
      renderSectionHeader(
        'Influence signals',
        `${influenceSignals.length} ${influenceSignals.length === 1 ? 'signal' : 'signals'}`
      )
    );

    const influenceCaveat = document.createElement('p');
    influenceCaveat.className = 'report-section__intro';
    influenceCaveat.textContent =
      'A visible commercial or organizational interest is context for how information may be framed—it is not proof of deliberate manipulation or inaccuracy.';
    influenceSection.append(influenceCaveat);

    if (influenceSignals.length > 0) {
      const sigList = document.createElement('ul');
      sigList.className = 'report-influence-list';

      for (const sig of influenceSignals) {
        const li = document.createElement('li');
        li.className = 'report-influence-item';

        const head = document.createElement('div');
        head.className = 'report-influence-item__head';

        const titleGroup = document.createElement('div');
        titleGroup.className = 'report-influence-item__title-group';

        const lbl = document.createElement('span');
        lbl.className = 'report-influence-item__label';
        lbl.textContent = sig.label;

        const prov = createBadge(
          PROVENANCE_LABELS[sig.provenance] || 'Heuristic',
          'provenance-tag'
        );
        titleGroup.append(lbl, prov);

        const srcLink = document.createElement('a');
        srcLink.className = 'report-source-link';
        srcLink.href = sig.url;
        srcLink.target = '_blank';
        srcLink.rel = 'noopener noreferrer';
        srcLink.textContent = sig.hostname || sig.url;

        head.append(titleGroup, srcLink);

        const detail = document.createElement('p');
        detail.className = 'report-influence-item__detail';
        detail.textContent = `Observed basis: ${sig.basis} ${sig.note}`;

        li.append(head, detail);
        sigList.append(li);
      }

      influenceSection.append(sigList);
    } else {
      const noneNotice = document.createElement('p');
      noneNotice.className = 'notice';
      noneNotice.textContent =
        'No signals identified in the available information. Because full page disclosures were not inspected, this does not establish that no conflicts exist.';
      influenceSection.append(noneNotice);
    }

    // 5. Next checks
    const nextSection = document.createElement('section');
    nextSection.className = 'report-section';
    nextSection.append(renderSectionHeader('Next checks'));

    if (nextChecks.length > 0) {
      const stepList = document.createElement('ul');
      stepList.className = 'report-next-steps';

      for (const step of nextChecks) {
        const li = document.createElement('li');
        li.className = 'report-next-step';

        const actionEl = document.createElement('p');
        actionEl.className = 'report-next-step__action';
        actionEl.textContent = step.action;

        const reasonEl = document.createElement('p');
        reasonEl.className = 'report-next-step__reason';
        reasonEl.textContent = step.reason;

        li.append(actionEl, reasonEl);
        stepList.append(li);
      }

      nextSection.append(stepList);
    } else {
      const baseline = document.createElement('p');
      baseline.className = 'notice';
      baseline.textContent =
        'Review the cited source pages directly to verify current details before relying on this answer.';
      nextSection.append(baseline);
    }

    reportBodyEl.append(
      summarySection,
      claimsSection,
      influenceSection,
      nextSection
    );
  }

  function handleExportPdf() {
    clearExportFeedback();
    try {
      exportReportToPdf(currentReport);
    } catch (err) {
      exportErrorEl.textContent =
        err?.message || 'Could not open the print dialog for PDF export.';
      exportErrorEl.hidden = false;
    }
  }

  function handleExportDocx() {
    clearExportFeedback();
    try {
      const filename = exportReportToDocx(currentChecks, currentReport);
      exportStatusEl.textContent = `Downloaded ${filename}.`;
      exportStatusEl.hidden = false;
    } catch (err) {
      exportErrorEl.textContent =
        err?.message || 'Could not generate the Word (.docx) report file.';
      exportErrorEl.hidden = false;
    }
  }

  function setEvidenceChecks(evidenceChecks) {
    if (!evidenceChecks) {
      currentChecks = null;
      currentReport = null;
      lastKey = null;
      reportBodyEl.replaceChildren();
      container.hidden = true;
      return;
    }

    const nextKey = `${evidenceChecks.submissionId}:${evidenceChecks.evidenceCheckedAt}`;
    if (nextKey === lastKey) {
      return;
    }

    lastKey = nextKey;
    currentChecks = evidenceChecks;
    render();
  }

  function handleReviewClaims() {
    if (typeof onReviewClaims === 'function') {
      onReviewClaims();
    }
  }

  function handleReviewEvidence() {
    if (typeof onReviewEvidence === 'function') {
      onReviewEvidence();
    }
  }

  exportPdfBtn.addEventListener('click', handleExportPdf);
  exportDocxBtn.addEventListener('click', handleExportDocx);
  reviewClaimsBtn.addEventListener('click', handleReviewClaims);
  reviewEvidenceBtn.addEventListener('click', handleReviewEvidence);
  render();

  return {
    setEvidenceChecks,
    focusHeading: () => {
      titleEl.focus();
    },
    destroy: () => {
      exportPdfBtn.removeEventListener('click', handleExportPdf);
      exportDocxBtn.removeEventListener('click', handleExportDocx);
      reviewClaimsBtn.removeEventListener('click', handleReviewClaims);
      reviewEvidenceBtn.removeEventListener('click', handleReviewEvidence);
      container.innerHTML = '';
    },
  };
}
