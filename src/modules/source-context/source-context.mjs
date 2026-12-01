import { CLAIM_TYPES } from '../claim-breakdown/claim-extractor.mjs';
import {
  RETRIEVAL_STATUS_LABELS,
  applyMetadataResult,
  buildSourceContextPayload,
  createInitialSourceItem,
  evaluateSourceContextState,
  requestSourceMetadata,
} from './source-context-model.mjs';

const CLAIM_TYPE_LABELS = Object.fromEntries(
  CLAIM_TYPES.map((item) => [item.value, item.label])
);

/**
 * Mounts Module 3 (Source Context) into the provided DOM container.
 *
 * @param {HTMLElement} container
 * @param {object} options
 * @param {(payload: object) => void} [options.onContinue] Callback receiving reviewed source context, claims, and answer.
 * @param {() => void} [options.onEdit] Callback invoked when active sources change after continuing.
 * @returns {{ setClaimBreakdown: (claimBreakdown: object | null) => void, focusHeading: () => void, destroy: () => void }}
 */
export function mountSourceContext(container, { onContinue, onEdit } = {}) {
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
          <h2 id="source-context-title" class="source-context__title" tabindex="-1">
            Source cards and context
          </h2>
          <p class="source-context__lead" data-role="context-lead"></p>
        </div>
      </div>

      <div class="notice notice--info" role="note">
        <strong>What this step shows:</strong> Source context helps you inspect what each
        submitted link appears to be (domain, title, date, and estimated source type). It does
        not by itself prove that a source is accurate, independent, or trustworthy.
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
            Continue to evidence checks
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

  function createMetaItem(termText, valueText, { muted = false, noteText = '' } = {}) {
    const item = document.createElement('div');
    item.className = 'source-card__meta-item';

    const dt = document.createElement('dt');
    dt.className = 'source-card__meta-term';
    dt.textContent = termText;

    const dd = document.createElement('dd');
    dd.className = muted
      ? 'source-card__meta-val source-card__meta-val--muted'
      : 'source-card__meta-val';
    dd.textContent = valueText;

    item.append(dt, dd);

    if (noteText) {
      const note = document.createElement('span');
      note.className = 'source-card__meta-note';
      note.textContent = noteText;
      item.append(note);
    }

    return item;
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

    const top = document.createElement('div');
    top.className = 'source-card__top';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'source-card__title-group';

    const indexLabel = document.createElement('span');
    indexLabel.className = 'source-card__index';
    indexLabel.textContent = `Source ${index + 1}`;

    const cardTitle = document.createElement('h3');
    if (item.title) {
      cardTitle.className = 'source-card__title';
      cardTitle.textContent = item.title;
    } else {
      cardTitle.className = 'source-card__title source-card__title--unavailable';
      cardTitle.textContent =
        item.retrievalStatus === 'loading'
          ? 'Checking page title…'
          : 'Page title: Unavailable';
    }

    titleGroup.append(indexLabel, cardTitle);

    const badges = document.createElement('div');
    badges.className = 'source-card__badges';

    const statusBadge = document.createElement('span');
    statusBadge.className = getBadgeClass(item.retrievalStatus);
    statusBadge.textContent =
      RETRIEVAL_STATUS_LABELS[item.retrievalStatus] || 'Unavailable';

    badges.append(statusBadge);
    top.append(titleGroup, badges);

    const metaGrid = document.createElement('dl');
    metaGrid.className = 'source-card__meta-grid';

    metaGrid.append(
      createMetaItem('Domain (from link)', item.hostname || 'Unavailable', {
        muted: !item.hostname,
      }),
      createMetaItem(
        'Publisher (retrieved)',
        item.publisher || (item.retrievalStatus === 'loading' ? 'Checking…' : 'Unavailable'),
        { muted: !item.publisher }
      ),
      createMetaItem(
        'Publication / update date',
        item.publishedAt || (item.retrievalStatus === 'loading' ? 'Checking…' : 'Unavailable'),
        { muted: !item.publishedAt }
      ),
      createMetaItem(
        'Source type (heuristic estimate)',
        item.sourceType.label,
        {
          noteText: `${item.sourceType.basis} Not a credibility rating.`,
        }
      )
    );

    const description = document.createElement('p');
    if (item.description) {
      description.className = 'source-card__description';
      description.textContent = item.description;
    } else {
      description.className = 'source-card__description source-card__description--unavailable';
      description.textContent =
        item.retrievalStatus === 'loading'
          ? 'Description: Checking page metadata…'
          : 'Description: Not retrieved.';
    }

    const retrievalNote = document.createElement('p');
    retrievalNote.className = 'source-card__retrieval-note';
    retrievalNote.textContent = item.retrievalNote;

    const footer = document.createElement('div');
    footer.className = 'source-card__footer';

    const link = document.createElement('a');
    link.className = 'source-card__link';
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = `Open source (${item.hostname || 'link'}) in new tab`;

    const actions = document.createElement('div');
    actions.className = 'source-card__actions';

    if (item.retrievalStatus !== 'loading') {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn btn--secondary';
      retryBtn.textContent = item.retrievalStatus === 'unavailable' ? 'Retry lookup' : 'Refresh metadata';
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
    removeBtn.className = 'btn btn--ghost';
    removeBtn.textContent = 'Remove';
    removeBtn.setAttribute('aria-label', `Remove ${item.hostname || `source ${index + 1}`} from analysis`);
    removeBtn.addEventListener('click', () => {
      const idx = sourceItems.findIndex((entry) => entry.id === item.id);
      if (idx === -1) return;
      sourceItems[idx] = { ...sourceItems[idx], removed: true };
      notifyDirty();
      render();
    });

    actions.append(removeBtn);
    footer.append(link, actions);

    li.append(top, metaGrid, description, retrievalNote, footer);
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

    // Preserve active metadata if the exact same reviewed breakdown is already loaded.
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

    // Fetch metadata per source independently so one failure does not block others.
    for (const item of sourceItems) {
      fetchMetadataForItem(item, runToken);
    }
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
