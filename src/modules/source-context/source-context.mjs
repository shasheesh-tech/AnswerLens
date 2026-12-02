import { CLAIM_TYPE_LABELS } from '../../shared/labels.mjs';
import {
  RETRIEVAL_STATUS_LABELS,
  applyMetadataResult,
  buildSourceContextPayload,
  createInitialSourceItem,
  evaluateSourceContextState,
  requestSourceMetadata,
} from './source-context-model.mjs';

/**
 * Mounts Module 3 (Source Context) into the provided DOM container.
 *
 * @param {HTMLElement} container
 * @param {object} options
 * @param {(payload: object) => void} [options.onContinue] Callback receiving reviewed source context, claims, and answer.
 * @param {() => void} [options.onEdit] Callback invoked when active sources change after continuing.
 * @returns {{ setClaimBreakdown: (claimBreakdown: object | null) => void, focusHeading: () => void, destroy: () => void }}
 */
export function mountSourceContext(container, { onContinue, onEdit, onStateChange } = {}) {
  if (!container) {
    throw new Error('mountSourceContext requires a valid DOM container.');
  }

  let currentBreakdown = null;
  let sourceItems = [];
  let activeRunToken = 0;

  container.innerHTML = `
    <section class="card source-context-card" aria-labelledby="source-context-title">
      <div class="source-context__header">
        <div class="source-context__heading-group">
          <span class="step-badge">Step 3 of 5</span>
          <h2 id="source-context-title" class="source-context__title" tabindex="-1">
            Source cards and context
          </h2>
          <p class="source-context__lead" data-role="context-lead"></p>
        </div>
      </div>

      <div class="notice notice--info" role="note">
        <strong>What this step shows:</strong> Source context helps you inspect what each
        submitted link appears to be. Estimated source types are heuristic cues from the URL
        or page headers—they do not establish accuracy, independence, or credibility.
      </div>

      <details class="source-context__claims-details">
        <summary class="source-context__claims-summary" data-role="claims-summary">
          Reviewed claims for context
        </summary>
        <ol class="source-context__claims-list" data-role="claims-preview-list"></ol>
      </details>

      <ul class="source-cards-list" data-role="source-cards-list" aria-live="polite"></ul>

      <div class="notice notice--warn" data-role="no-active-sources-note" hidden>
        All sources were removed from this review. Restore a removed source below or add a new
        link in Step 1 to continue.
      </div>

      <div class="notice removed-sources-bar" data-role="removed-sources-bar" hidden>
        <strong>Removed from analysis:</strong>
        <div class="removed-sources-bar__list" data-role="removed-sources-list"></div>
      </div>

      <div class="source-context__footer">
        <div class="source-context__submit-row">
          <p class="source-context__status" data-role="source-context-status" aria-live="polite"></p>
          <button type="button" class="btn btn--primary" data-action="continue" disabled>
            Continue to evidence checks →
          </button>
        </div>
      </div>
    </section>
  `;

  const titleEl = container.querySelector('#source-context-title');
  const leadEl = container.querySelector('[data-role="context-lead"]');
  const claimsSummaryEl = container.querySelector('[data-role="claims-summary"]');
  const claimsPreviewListEl = container.querySelector('[data-role="claims-preview-list"]');
  const cardsListEl = container.querySelector('[data-role="source-cards-list"]');
  const noActiveNoteEl = container.querySelector('[data-role="no-active-sources-note"]');
  const removedBarEl = container.querySelector('[data-role="removed-sources-bar"]');
  const removedListEl = container.querySelector('[data-role="removed-sources-list"]');
  const statusEl = container.querySelector('[data-role="source-context-status"]');
  const continueBtn = container.querySelector('[data-action="continue"]');

  function notifyDirty() {
    if (typeof onEdit === 'function') {
      onEdit();
    }
  }

  function getBadgeClass(status) {
    if (status === 'retrieved') return 'status-badge status-badge--retrieved';
    if (status === 'partially_available') return 'status-badge status-badge--partial';
    if (status === 'unavailable') return 'status-badge status-badge--unavailable';
    return 'status-badge';
  }

  function createContextField(labelText, valueText, { muted = false, subtext = '' } = {}) {
    const field = document.createElement('div');
    field.className = 'source-card__context-item';

    const dt = document.createElement('dt');
    dt.className = 'source-card__context-label';
    dt.textContent = labelText;

    const dd = document.createElement('dd');
    dd.className = muted
      ? 'source-card__context-value source-card__context-value--muted'
      : 'source-card__context-value';
    dd.textContent = valueText;

    field.append(dt, dd);

    if (subtext) {
      const sub = document.createElement('span');
      sub.className = 'source-card__context-subtext';
      sub.textContent = subtext;
      field.append(sub);
    }

    return field;
  }

  function buildContextNote(item) {
    if (item.retrievalStatus === 'loading') {
      return '';
    }

    const parts = [];
    if (item.sourceType?.category && item.sourceType.category !== 'unclassified') {
      parts.push(`${item.sourceType.basis} Not a credibility rating.`);
    } else if (item.retrievalStatus !== 'unavailable') {
      parts.push('Source type could not be estimated from the URL or headers.');
    }

    if (item.retrievalStatus === 'partially_available' && item.retrievalNote) {
      parts.push(item.retrievalNote);
    }

    return parts.join(' ');
  }

  async function fetchMetadataForItem(item, runToken) {
    const result = await requestSourceMetadata(item.url);
    if (runToken !== activeRunToken) {
      return;
    }

    const idx = sourceItems.findIndex((entry) => entry.id === item.id);
    if (idx === -1) {
      return;
    }

    sourceItems[idx] = applyMetadataResult(sourceItems[idx], result);
    render();
  }

  function renderClaimsPreview() {
    claimsPreviewListEl.replaceChildren();
    if (!currentBreakdown) return;

    const claimCount = currentBreakdown.claims.length;
    claimsSummaryEl.textContent = `Reviewed claims in scope (${claimCount})`;

    for (const claim of currentBreakdown.claims) {
      const li = document.createElement('li');
      li.textContent = claim.text;

      const badge = document.createElement('span');
      badge.className = 'source-context__claims-type';
      badge.textContent = CLAIM_TYPE_LABELS[claim.type] || claim.type;
      li.append(badge);

      claimsPreviewListEl.append(li);
    }
  }

  function renderSourceCard(item, index) {
    const li = document.createElement('li');
    li.className = 'source-card';

    // 1. Header: source number, page title, and retrieval-status badge
    const header = document.createElement('div');
    header.className = 'source-card__header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'source-card__title-group';

    const eyebrowRow = document.createElement('div');
    eyebrowRow.className = 'source-card__eyebrow-row';

    const indexChip = document.createElement('span');
    indexChip.className = 'source-card__index';
    indexChip.textContent = `Source ${index + 1}`;

    const statusBadge = document.createElement('span');
    statusBadge.className = getBadgeClass(
      item.isDemoFixture && item.retrievalStatus !== 'unavailable'
        ? 'partially_available'
        : item.retrievalStatus
    );
    statusBadge.textContent =
      item.isDemoFixture && item.retrievalStatus !== 'unavailable'
        ? 'Demo data (not live)'
        : RETRIEVAL_STATUS_LABELS[item.retrievalStatus] || 'Unavailable';

    eyebrowRow.append(indexChip, statusBadge);

    const cardTitle = document.createElement('h3');
    if (item.title) {
      cardTitle.className = 'source-card__title';
      cardTitle.textContent = item.title;
    } else {
      cardTitle.className = 'source-card__title source-card__title--unavailable';
      cardTitle.textContent =
        item.retrievalStatus === 'loading'
          ? 'Checking page title…'
          : 'Page title unavailable';
    }

    titleGroup.append(eyebrowRow, cardTitle);
    header.append(titleGroup);

    // 2. Quick context row: domain/publisher, publication date, source type (3-col grid)
    const contextRow = document.createElement('dl');
    contextRow.className = 'source-card__context-grid';

    const hasPublisher = Boolean(item.publisher);
    const hasDistinctPublisher =
      hasPublisher &&
      item.publisher.toLowerCase() !== (item.hostname || '').toLowerCase();

    const domainPublisherPrimary = hasDistinctPublisher
      ? item.publisher
      : item.hostname || 'Unavailable';
    const domainPublisherSub = hasDistinctPublisher
      ? item.hostname || ''
      : hasPublisher || item.retrievalStatus === 'loading'
        ? ''
        : 'Publisher unavailable';

    const dateValue =
      item.publishedAt ||
      (item.retrievalStatus === 'loading' ? 'Checking…' : 'Unavailable');

    contextRow.append(
      createContextField('Domain / publisher', domainPublisherPrimary, {
        muted: !hasDistinctPublisher && !item.hostname,
        subtext: domainPublisherSub,
      }),
      createContextField('Publication date', dateValue, {
        muted: !item.publishedAt,
      }),
      createContextField('Source type (estimate)', item.sourceType.label, {
        muted: item.sourceType.category === 'unclassified',
      })
    );

    li.append(header, contextRow);

    // 3. Availability or estimate note (only shown where helpful)
    const noteText = buildContextNote(item);
    if (noteText) {
      const contextNote = document.createElement('p');
      contextNote.className = 'source-card__note';
      contextNote.textContent = noteText;
      li.append(contextNote);
    }

    // 4. Description and retrieval message (clearly separated)
    if (item.description) {
      const description = document.createElement('p');
      description.className = 'source-card__description';
      description.textContent = item.description;
      li.append(description);
    } else if (item.retrievalStatus === 'loading') {
      const loadingLine = document.createElement('p');
      loadingLine.className = 'source-card__loading-note';
      loadingLine.textContent = 'Retrieving public webpage metadata…';
      li.append(loadingLine);
    } else if (item.retrievalStatus === 'unavailable') {
      const failureBox = document.createElement('p');
      failureBox.className = 'source-card__failure';
      failureBox.textContent = item.retrievalNote || 'Could not retrieve webpage metadata.';
      li.append(failureBox);
    }

    // 5. Actions: Open source, Retry lookup, Remove
    const footer = document.createElement('div');
    footer.className = 'source-card__footer';

    const link = document.createElement('a');
    link.className = 'btn btn--secondary source-card__open-link';
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = item.url;
    link.setAttribute('aria-label', `Open source ${item.hostname || ''} in a new tab`.trim());
    const linkArrow = document.createElement('span');
    linkArrow.setAttribute('aria-hidden', 'true');
    linkArrow.textContent = '↗';
    link.append('Open source ', linkArrow);

    const actions = document.createElement('div');
    actions.className = 'source-card__actions';
    actions.append(link);

    if (item.retrievalStatus !== 'loading') {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn btn--secondary';
      retryBtn.textContent =
        item.retrievalStatus === 'retrieved' ? 'Refresh metadata' : 'Retry lookup';
      retryBtn.addEventListener('click', () => {
        const idx = sourceItems.findIndex((entry) => entry.id === item.id);
        if (idx === -1) return;
        sourceItems[idx] = {
          ...sourceItems[idx],
          retrievalStatus: 'loading',
          retrievalNote: 'Retrying public webpage metadata lookup…',
        };
        notifyDirty();
        render();
        fetchMetadataForItem(sourceItems[idx], activeRunToken);
      });
      actions.append(retryBtn);
    }

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn--ghost source-card__remove';
    removeBtn.textContent = 'Remove';
    removeBtn.setAttribute(
      'aria-label',
      `Remove ${item.hostname || `source ${index + 1}`} from analysis`
    );
    removeBtn.addEventListener('click', () => {
      const idx = sourceItems.findIndex((entry) => entry.id === item.id);
      if (idx === -1) return;
      sourceItems[idx] = { ...sourceItems[idx], removed: true };
      notifyDirty();
      render();
    });

    actions.append(removeBtn);
    footer.append(actions);

    li.append(footer);
    return li;
  }

  function render() {
    if (!currentBreakdown) {
      container.hidden = true;
      return;
    }

    container.hidden = false;
    const evaluation = evaluateSourceContextState(sourceItems);
    const { activeSources, removedSources, activeCount, loadingCount, canContinue } = evaluation;

    leadEl.textContent = `Inspecting ${activeCount} active visible ${activeCount === 1 ? 'source' : 'sources'} alongside ${currentBreakdown.claims.length} reviewed ${currentBreakdown.claims.length === 1 ? 'claim' : 'claims'}.`;

    cardsListEl.replaceChildren();
    activeSources.forEach((item, index) => {
      cardsListEl.append(renderSourceCard(item, index));
    });

    noActiveNoteEl.hidden = activeCount > 0;

    removedBarEl.hidden = removedSources.length === 0;
    removedListEl.replaceChildren();
    for (const removedItem of removedSources) {
      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'btn btn--secondary';
      restoreBtn.textContent = `Restore ${removedItem.hostname || removedItem.url}`;
      restoreBtn.addEventListener('click', () => {
        const idx = sourceItems.findIndex((entry) => entry.id === removedItem.id);
        if (idx === -1) return;
        sourceItems[idx] = { ...sourceItems[idx], removed: false };
        notifyDirty();
        render();
      });
      removedListEl.append(restoreBtn);
    }

    continueBtn.disabled = !canContinue;
    statusEl.className = 'source-context__status';

    if (activeCount === 0) {
      statusEl.textContent = 'Restore at least one source to continue.';
    } else if (loadingCount > 0) {
      statusEl.textContent = `Checking metadata for ${loadingCount} ${loadingCount === 1 ? 'source' : 'sources'}…`;
    } else {
      const unavailableCount = activeSources.filter(
        (item) => item.retrievalStatus === 'unavailable'
      ).length;
      if (unavailableCount > 0) {
        statusEl.textContent = `${activeCount} ${activeCount === 1 ? 'source' : 'sources'} ready (${unavailableCount} without retrieved metadata).`;
      } else {
        statusEl.textContent = `${activeCount} ${activeCount === 1 ? 'source' : 'sources'} ready for evidence checks.`;
      }
      statusEl.classList.add('source-context__status--ready');
    }

    if (typeof onStateChange === 'function') {
      onStateChange(evaluation);
    }
  }

  function setClaimBreakdown(claimBreakdown) {
    if (!claimBreakdown) {
      activeRunToken += 1;
      currentBreakdown = null;
      sourceItems = [];
      cardsListEl.replaceChildren();
      claimsPreviewListEl.replaceChildren();
      container.hidden = true;
      return;
    }

    if (
      currentBreakdown &&
      currentBreakdown.submissionId === claimBreakdown.submissionId &&
      currentBreakdown.reviewedAt === claimBreakdown.reviewedAt
    ) {
      return;
    }

    activeRunToken += 1;
    const runToken = activeRunToken;

    currentBreakdown = claimBreakdown;
    sourceItems = claimBreakdown.sources.map((source) => createInitialSourceItem(source));

    renderClaimsPreview();
    render();

    for (const item of sourceItems) {
      fetchMetadataForItem(item, runToken);
    }
  }

  function setDemoSourceContext(claimBreakdown, demoSourceContext) {
    if (!claimBreakdown || !demoSourceContext) {
      return;
    }

    if (
      currentBreakdown &&
      currentBreakdown.submissionId === claimBreakdown.submissionId &&
      currentBreakdown.reviewedAt === claimBreakdown.reviewedAt &&
      sourceItems.length > 0 &&
      sourceItems.every((item) => item.isDemoFixture)
    ) {
      return;
    }

    activeRunToken += 1;
    currentBreakdown = claimBreakdown;
    sourceItems = demoSourceContext.sources.map((source) => ({
      ...source,
      sourceType: source.sourceType ? { ...source.sourceType } : null,
      removed: false,
      isDemoFixture: true,
    }));

    renderClaimsPreview();
    render();
  }

  function handleContinue() {
    if (!currentBreakdown) return;
    const payload = buildSourceContextPayload(currentBreakdown, sourceItems);
    if (payload && typeof onContinue === 'function') {
      onContinue(payload);
    }
  }

  continueBtn.addEventListener('click', handleContinue);
  render();

  return {
    setClaimBreakdown,
    setDemoSourceContext,
    canContinue: () => Boolean(currentBreakdown && evaluateSourceContextState(sourceItems).canContinue),
    continueToNext: () => handleContinue(),
    focusHeading: () => {
      titleEl.focus();
    },
    destroy: () => {
      activeRunToken += 1;
      continueBtn.removeEventListener('click', handleContinue);
      container.innerHTML = '';
    },
  };
}
