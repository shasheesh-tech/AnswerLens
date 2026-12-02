import { CLAIM_TYPE_LABELS } from '../../shared/labels.mjs';
import { CLAIM_TYPES } from './claim-extractor.mjs';
import {
  buildClaimBreakdownPayload,
  createClaimRow,
  createInitialBreakdownFromSubmission,
  evaluateClaimBreakdown,
} from './claim-breakdown-model.mjs';

/**
 * Mounts Module 2 (Claim Breakdown) into the provided DOM container.
 *
 * @param {HTMLElement} container
 * @param {object} options
 * @param {(payload: object) => void} [options.onContinue] Callback invoked with reviewed claims and preserved input data.
 * @param {() => void} [options.onEdit] Callback invoked when claims change after a previous continue action.
 * @returns {{ setSubmission: (submission: object | null) => void, focusHeading: () => void, getClaims: () => object[], destroy: () => void }}
 */
export function mountClaimBreakdown(container, { onContinue, onEdit, onStateChange } = {}) {
  if (!container) {
    throw new Error('mountClaimBreakdown requires a valid DOM container.');
  }

  let currentSubmission = null;
  let claims = [];
  let additionalClaims = [];
  let extractionStats = { rawSentenceCount: 0, filteredCount: 0, clusterCount: 0, groupedCount: 0 };
  let hasAttemptedContinue = false;
  let lastSubmissionId = null;

  container.innerHTML = `
    <section class="card claim-breakdown-card" aria-labelledby="claim-breakdown-title">
      <div class="claim-breakdown__header">
        <div class="claim-breakdown__heading-group">
          <span class="step-badge">Step 2 of 5</span>
          <h2 id="claim-breakdown-title" class="claim-breakdown__title" tabindex="-1">
            Claim breakdown
          </h2>
          <p class="claim-breakdown__lead">
            Review the main claims in the answer before connecting them to visible sources.
          </p>
        </div>
        <button type="button" class="btn btn--ghost" data-action="reset-claims">
          Reset extracted claims
        </button>
      </div>

      <div class="notice notice--info" role="note">
        <strong>Suggested breakdown:</strong> Claims and labels below are automatically suggested
        from the submitted text and have not been fact-checked. Edit, split, add, or remove items
        so each claim stands on its own before source review.
      </div>

      <div class="notice notice--warn" data-role="grouping-note" hidden></div>

      <section class="claim-breakdown__context" aria-labelledby="claim-context-heading">
        <div class="claim-breakdown__context-header">
          <h3 id="claim-context-heading" class="claim-breakdown__context-title">
            Submitted answer for reference
          </h3>
          <span class="claim-breakdown__context-meta" data-role="context-meta"></span>
        </div>
        <p class="claim-breakdown__answer-text" data-role="submitted-answer"></p>
      </section>

      <form class="claim-breakdown__form" novalidate>
        <ul class="claim-list" data-role="claim-list"></ul>

        <div class="notice notice--warn" data-role="empty-claims-note" hidden>
          No candidate claims were extracted or all claims were removed. Add a claim below to
          continue to source review.
        </div>
        <p class="field-error" data-role="claims-summary-error" role="alert" hidden></p>

        <div class="claim-breakdown__actions">
          <button type="button" class="btn btn--secondary" data-action="add-claim">
            + Add claim
          </button>
        </div>

        <details class="claim-breakdown__additional" data-role="additional-details" hidden>
          <summary class="claim-breakdown__additional-summary" data-role="additional-summary">
            Inspect additional detected points
          </summary>
          <p class="claim-breakdown__additional-note">
            These supporting or lower-priority statements were held out of the concise default list.
            Include any item below if you want to check it against sources.
          </p>
          <ul class="claim-breakdown__additional-list" data-role="additional-list"></ul>
        </details>

        <div class="claim-breakdown__footer">
          <div class="claim-breakdown__submit-row">
            <p class="claim-breakdown__status" data-role="claim-status" aria-live="polite"></p>
            <button type="submit" class="btn btn--primary" data-action="continue" disabled>
              Continue to source context →
            </button>
          </div>
        </div>
      </form>
    </section>
  `;

  const titleEl = container.querySelector('#claim-breakdown-title');
  const form = container.querySelector('form');
  const groupingNoteEl = container.querySelector('[data-role="grouping-note"]');
  const contextMetaEl = container.querySelector('[data-role="context-meta"]');
  const submittedAnswerEl = container.querySelector('[data-role="submitted-answer"]');
  const claimListEl = container.querySelector('[data-role="claim-list"]');
  const emptyClaimsNoteEl = container.querySelector('[data-role="empty-claims-note"]');
  const summaryErrorEl = container.querySelector('[data-role="claims-summary-error"]');
  const additionalDetailsEl = container.querySelector('[data-role="additional-details"]');
  const additionalSummaryEl = container.querySelector('[data-role="additional-summary"]');
  const additionalListEl = container.querySelector('[data-role="additional-list"]');
  const statusEl = container.querySelector('[data-role="claim-status"]');
  const resetClaimsBtn = container.querySelector('[data-action="reset-claims"]');
  const addClaimBtn = container.querySelector('[data-action="add-claim"]');
  const continueBtn = container.querySelector('[data-action="continue"]');

  const rowElements = new Map();

  function notifyDirty() {
    if (typeof onEdit === 'function') {
      onEdit();
    }
  }

  function createClaimElement(claim, index) {
    const li = document.createElement('li');
    li.className = 'claim-item';
    li.dataset.claimId = claim.id;

    const top = document.createElement('div');
    top.className = 'claim-item__top';

    const badgeGroup = document.createElement('div');
    badgeGroup.className = 'claim-item__badge-group';

    const indexLabel = document.createElement('span');
    indexLabel.className = 'claim-item__index';
    indexLabel.textContent = `Claim ${index + 1}`;

    const suggestionTag = document.createElement('span');
    suggestionTag.className = 'claim-item__suggestion-tag';
    suggestionTag.textContent = claim.suggested ? 'Suggested label' : 'Edited';

    badgeGroup.append(indexLabel, suggestionTag);

    const controls = document.createElement('div');
    controls.className = 'claim-item__controls';

    const selectLabel = document.createElement('label');
    selectLabel.className = 'claim-item__select-label';
    selectLabel.htmlFor = `claim-type-${claim.id}`;
    selectLabel.textContent = 'Label';

    const select = document.createElement('select');
    select.id = `claim-type-${claim.id}`;
    select.className = 'field-select';
    for (const optionDef of CLAIM_TYPES) {
      const option = document.createElement('option');
      option.value = optionDef.value;
      option.textContent = optionDef.label;
      select.append(option);
    }
    select.value = claim.type;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn--ghost';
    removeBtn.textContent = 'Remove';
    removeBtn.setAttribute('aria-label', `Remove claim ${index + 1}`);

    controls.append(selectLabel, select, removeBtn);
    top.append(badgeGroup, controls);

    const textLabel = document.createElement('label');
    textLabel.className = 'sr-only';
    textLabel.htmlFor = `claim-text-${claim.id}`;
    textLabel.textContent = `Claim ${index + 1} text`;

    const textarea = document.createElement('textarea');
    textarea.id = `claim-text-${claim.id}`;
    textarea.className = 'claim-item__textarea';
    textarea.rows = 2;
    textarea.placeholder = 'Write a concise, standalone claim to check against the sources...';
    textarea.value = claim.text;

    const errorEl = document.createElement('p');
    errorEl.id = `claim-error-${claim.id}`;
    errorEl.className = 'field-error';
    errorEl.setAttribute('role', 'alert');
    errorEl.hidden = true;

    textarea.setAttribute('aria-describedby', errorEl.id);

    textarea.addEventListener('input', () => {
      claim.text = textarea.value;
      claim.suggested = false;
      notifyDirty();
      syncUI();
    });

    textarea.addEventListener('blur', () => {
      claim.touched = true;
      syncUI();
    });

    select.addEventListener('change', () => {
      claim.type = select.value;
      claim.suggested = false;
      notifyDirty();
      syncUI();
    });

    removeBtn.addEventListener('click', () => {
      const idx = claims.findIndex((item) => item.id === claim.id);
      if (idx === -1) return;
      claims.splice(idx, 1);
      rowElements.delete(claim.id);
      li.remove();
      notifyDirty();
      syncUI();

      const nextClaim = claims[Math.min(idx, claims.length - 1)];
      if (nextClaim && rowElements.has(nextClaim.id)) {
        rowElements.get(nextClaim.id).textarea.focus();
      } else {
        addClaimBtn.focus();
      }
    });

    li.append(top, textLabel, textarea, errorEl);

    const refs = {
      li,
      indexLabel,
      suggestionTag,
      selectLabel,
      select,
      removeBtn,
      textLabel,
      textarea,
      errorEl,
    };
    rowElements.set(claim.id, refs);
    return refs;
  }

  function rebuildClaimListDOM() {
    rowElements.clear();
    claimListEl.replaceChildren();
    claims.forEach((claim, index) => {
      const refs = createClaimElement(claim, index);
      claimListEl.append(refs.li);
    });
  }

  function renderAdditionalClaims() {
    additionalListEl.replaceChildren();
    if (additionalClaims.length === 0) {
      additionalDetailsEl.hidden = true;
      additionalDetailsEl.open = false;
      return;
    }

    additionalDetailsEl.hidden = false;
    additionalSummaryEl.textContent = `Inspect additional detected points (${additionalClaims.length})`;

    for (const extra of additionalClaims) {
      const li = document.createElement('li');
      li.className = 'additional-claim-item';

      const body = document.createElement('div');
      body.className = 'additional-claim-item__body';

      const textEl = document.createElement('p');
      textEl.className = 'additional-claim-item__text';
      textEl.textContent = extra.text;

      const metaEl = document.createElement('span');
      metaEl.className = 'additional-claim-item__meta';
      const labelName = CLAIM_TYPE_LABELS[extra.type] || extra.type;
      metaEl.textContent = `${labelName} · ${extra.reason}`;

      body.append(textEl, metaEl);

      const includeBtn = document.createElement('button');
      includeBtn.type = 'button';
      includeBtn.className = 'btn btn--secondary';
      includeBtn.textContent = '+ Include in review';
      includeBtn.addEventListener('click', () => {
        additionalClaims = additionalClaims.filter((item) => item.id !== extra.id);
        const added = createClaimRow({
          text: extra.text,
          type: extra.type,
          suggested: true,
        });
        claims.push(added);
        const refs = createClaimElement(added, claims.length - 1);
        claimListEl.append(refs.li);
        notifyDirty();
        renderAdditionalClaims();
        syncUI();
        refs.textarea.focus();
      });

      li.append(body, includeBtn);
      additionalListEl.append(li);
    }
  }

  function syncUI() {
    if (!currentSubmission) {
      container.hidden = true;
      return { valid: false, hasClaims: false, checks: [] };
    }

    container.hidden = false;

    if (extractionStats.groupedCount > 0) {
      groupingNoteEl.hidden = false;
      groupingNoteEl.textContent = `Related points were grouped from ${extractionStats.rawSentenceCount} detected statements into a concise list of ${claims.length} main ${claims.length === 1 ? 'claim' : 'claims'}. You can expand additional detected points below or add any missing claim manually.`;
    } else {
      groupingNoteEl.hidden = true;
      groupingNoteEl.textContent = '';
    }

    const evaluation = evaluateClaimBreakdown(claims);
    const { valid, hasClaims, checks } = evaluation;

    emptyClaimsNoteEl.hidden = hasClaims;
    if (!hasClaims && hasAttemptedContinue) {
      summaryErrorEl.textContent = 'Add at least one claim before continuing to source review.';
      summaryErrorEl.hidden = false;
    } else {
      summaryErrorEl.textContent = '';
      summaryErrorEl.hidden = true;
    }

    checks.forEach((check, index) => {
      const claim = claims[index];
      const refs = rowElements.get(check.id);
      if (!refs || !claim) return;

      refs.indexLabel.textContent = `Claim ${index + 1}`;
      refs.textLabel.textContent = `Claim ${index + 1} text`;
      refs.removeBtn.setAttribute('aria-label', `Remove claim ${index + 1}`);
      refs.suggestionTag.textContent = claim.suggested ? 'Suggested label' : 'Reviewed';

      const showError = !check.valid && (check.touched || hasAttemptedContinue);
      refs.li.classList.toggle('claim-item--invalid', showError);

      if (showError && check.error) {
        refs.textarea.setAttribute('aria-invalid', 'true');
        refs.errorEl.textContent = check.error;
        refs.errorEl.hidden = false;
      } else {
        refs.textarea.removeAttribute('aria-invalid');
        refs.errorEl.textContent = '';
        refs.errorEl.hidden = true;
      }
    });

    continueBtn.disabled = !valid;
    statusEl.className = 'claim-breakdown__status';

    if (!hasClaims) {
      statusEl.textContent = 'Add at least one claim to continue.';
      if (hasAttemptedContinue) {
        statusEl.classList.add('claim-breakdown__status--error');
      }
    } else if (valid) {
      const word = claims.length === 1 ? 'claim' : 'claims';
      statusEl.textContent = `${claims.length} ${word} ready for source review.`;
      statusEl.classList.add('claim-breakdown__status--ready');
    } else {
      const invalidCount = checks.filter((item) => !item.valid).length;
      statusEl.textContent =
        invalidCount === 1
          ? '1 claim needs text or can be removed.'
          : `${invalidCount} claims need text or can be removed.`;
      if (hasAttemptedContinue) {
        statusEl.classList.add('claim-breakdown__status--error');
      }
    }

    if (typeof onStateChange === 'function') {
      onStateChange(evaluation);
    }

    return evaluation;
  }

  function setSubmission(submission) {
    if (!submission) {
      currentSubmission = null;
      lastSubmissionId = null;
      lastDemoReviewedAt = null;
      claims = [];
      additionalClaims = [];
      extractionStats = { rawSentenceCount: 0, filteredCount: 0, clusterCount: 0, groupedCount: 0 };
      hasAttemptedContinue = false;
      rowElements.clear();
      claimListEl.replaceChildren();
      additionalListEl.replaceChildren();
      container.hidden = true;
      return;
    }

    if (submission.id === lastSubmissionId) {
      return;
    }

    currentSubmission = submission;
    lastSubmissionId = submission.id;
    hasAttemptedContinue = false;

    const initial = createInitialBreakdownFromSubmission(submission);
    claims = initial.claims;
    additionalClaims = initial.additionalClaims;
    extractionStats = initial.stats;

    const sourceCount = submission.sources.length;
    const modeLabel = submission.metadata.inputMode === 'demo' ? 'Demo input' : 'Manual input';
    contextMetaEl.textContent = `${modeLabel} · ${sourceCount} ${sourceCount === 1 ? 'source link' : 'source links'}`;
    submittedAnswerEl.textContent = submission.answerText;

    rebuildClaimListDOM();
    renderAdditionalClaims();
    syncUI();
  }

  let lastDemoReviewedAt = null;

  function setDemoBreakdown(submission, demoClaimBreakdown) {
    if (!submission || !demoClaimBreakdown) {
      return;
    }

    if (
      currentSubmission &&
      currentSubmission.id === submission.id &&
      lastDemoReviewedAt === demoClaimBreakdown.reviewedAt
    ) {
      return;
    }

    currentSubmission = submission;
    lastSubmissionId = submission.id;
    lastDemoReviewedAt = demoClaimBreakdown.reviewedAt;
    hasAttemptedContinue = false;
    extractionStats = { rawSentenceCount: 0, filteredCount: 0, clusterCount: 0, groupedCount: 0 };
    additionalClaims = [];

    claims = demoClaimBreakdown.claims.map((item) => ({
      id: item.id,
      text: item.text,
      type: item.type,
      suggested: true,
      touched: false,
    }));

    const sourceCount = submission.sources.length;
    contextMetaEl.textContent = `Demo fixture · ${sourceCount} ${sourceCount === 1 ? 'source link' : 'source links'}`;
    submittedAnswerEl.textContent = submission.answerText;

    rebuildClaimListDOM();
    renderAdditionalClaims();
    syncUI();
  }

  function handleAddClaim() {
    const newClaim = createClaimRow({ text: '', type: 'factual', suggested: false });
    claims.push(newClaim);
    const refs = createClaimElement(newClaim, claims.length - 1);
    claimListEl.append(refs.li);
    notifyDirty();
    syncUI();
    refs.textarea.focus();
  }

  function handleResetClaims() {
    if (!currentSubmission) return;
    hasAttemptedContinue = false;
    const initial = createInitialBreakdownFromSubmission(currentSubmission);
    claims = initial.claims;
    additionalClaims = initial.additionalClaims;
    extractionStats = initial.stats;
    rebuildClaimListDOM();
    renderAdditionalClaims();
    notifyDirty();
    syncUI();
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!currentSubmission) return;

    hasAttemptedContinue = true;
    claims.forEach((claim) => {
      claim.touched = true;
    });

    const evaluation = syncUI();
    if (!evaluation.valid) {
      const firstInvalid = evaluation.checks.find((item) => !item.valid);
      if (firstInvalid && rowElements.has(firstInvalid.id)) {
        rowElements.get(firstInvalid.id).textarea.focus();
      } else {
        addClaimBtn.focus();
      }
      return;
    }

    const payload = buildClaimBreakdownPayload(currentSubmission, claims, evaluation);
    if (payload && typeof onContinue === 'function') {
      onContinue(payload);
    }
  }

  addClaimBtn.addEventListener('click', handleAddClaim);
  resetClaimsBtn.addEventListener('click', handleResetClaims);
  form.addEventListener('submit', handleSubmit);

  syncUI();

  return {
    setSubmission,
    setDemoBreakdown,
    canContinue: () => Boolean(currentSubmission && evaluateClaimBreakdown(claims).valid),
    continueToNext: () => handleSubmit({ preventDefault: () => {} }),
    focusHeading: () => {
      titleEl.focus();
    },
    getClaims: () => claims.map((claim) => ({ ...claim })),
    destroy: () => {
      addClaimBtn.removeEventListener('click', handleAddClaim);
      resetClaimsBtn.removeEventListener('click', handleResetClaims);
      form.removeEventListener('submit', handleSubmit);
      container.innerHTML = '';
    },
  };
}
