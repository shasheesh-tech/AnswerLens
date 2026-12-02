import { MAX_ANSWER_LENGTH } from '../../shared/validation.mjs';
import { DEMO_INPUT_EXAMPLE } from './demo-data.mjs';
import {
  buildSubmissionPayload,
  createInitialInputState,
  createSourceRow,
  evaluateInputState,
} from './answer-input-model.mjs';

/**
 * Mounts Module 1 (Answer and Source Input) into the provided DOM container.
 *
 * @param {HTMLElement} container
 * @param {object} options
 * @param {(submission: object) => void} [options.onAnalyze] Callback receiving the structured submission payload.
 * @param {() => void} [options.onReset] Optional callback invoked when the user clears the form.
 * @returns {{ getState: () => object, destroy: () => void }}
 */
export function mountAnswerInput(container, { onAnalyze, onReset, onEdit, onStateChange } = {}) {
  if (!container) {
    throw new Error('mountAnswerInput requires a valid DOM container.');
  }

  let state = createInitialInputState();

  container.innerHTML = `
    <section class="card answer-input-card" aria-labelledby="answer-input-title">
      <div class="answer-input__header">
        <div class="answer-input__heading-group">
          <span class="step-badge">Step 1 of 5</span>
          <h2 id="answer-input-title" class="answer-input__title" tabindex="-1">Answer and source input</h2>
          <p class="answer-input__lead">
            Provide an AI-generated response and the visible source links shown with it.
          </p>
        </div>
        <div class="answer-input__header-actions">
          <button type="button" class="btn btn--secondary" data-action="load-demo">
            Load demo example
          </button>
          <button type="button" class="btn btn--ghost" data-action="clear-form" hidden>
            Clear
          </button>
        </div>
      </div>

      <div class="notice notice--info" role="note">
        <strong>Scope note:</strong> Paste the answer and visible citations you want reviewed.
        AnswerLens can only inspect the text and links you provide here—it cannot see an AI
        assistant’s hidden searches, internal reasoning, or undisclosed sources.
      </div>

      <div class="notice notice--warn" data-role="demo-banner" hidden>
        <strong>Demo input loaded:</strong> This sample is pre-filled for demonstration. Its
        sources have not been verified or analyzed yet.
      </div>

      <form class="answer-input__form" novalidate>
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="answer-text-input">
              Paste the AI-generated answer
            </label>
            <span class="field-meta" data-role="char-count" aria-live="polite">
              0 / ${MAX_ANSWER_LENGTH.toLocaleString()} characters
            </span>
          </div>
          <textarea
            id="answer-text-input"
            name="answerText"
            class="field-textarea"
            rows="7"
            placeholder="Paste an AI assistant’s recommendation, explanation, or comparison here..."
            aria-describedby="answer-text-hint answer-text-error"
          ></textarea>
          <p id="answer-text-hint" class="field-hint">
            Keep up to ${MAX_ANSWER_LENGTH.toLocaleString()} characters. Entered text stays in the form if any link needs fixing.
          </p>
          <p id="answer-text-error" class="field-error" data-role="answer-error" role="alert" hidden></p>
        </div>

        <fieldset class="source-fieldset">
          <legend class="source-fieldset__legend">Visible source links</legend>
          <p class="field-hint">
            Add each visible URL shown with the answer (starting with <code>http://</code> or <code>https://</code>).
          </p>

          <ul class="source-list" data-role="source-list"></ul>

          <div class="notice notice--warn" data-role="empty-sources-note" hidden>
            No source link rows remain. Add at least one visible source URL to continue.
          </div>
          <p class="field-error" data-role="sources-summary-error" role="alert" hidden></p>

          <div class="source-actions">
            <button type="button" class="btn btn--secondary" data-action="add-source">
              + Add another source
            </button>
          </div>
        </fieldset>

        <div class="answer-input__footer">
          <div class="answer-input__submit-row">
            <p class="answer-input__status" data-role="form-status" aria-live="polite"></p>
            <button type="submit" class="btn btn--primary" data-action="analyze" disabled>
              Analyze answer
            </button>
          </div>
        </div>
      </form>
    </section>
  `;

  const titleEl = container.querySelector('#answer-input-title');
  const form = container.querySelector('form');
  const textarea = container.querySelector('#answer-text-input');
  const charCountEl = container.querySelector('[data-role="char-count"]');
  const answerErrorEl = container.querySelector('[data-role="answer-error"]');
  const sourceListEl = container.querySelector('[data-role="source-list"]');
  const emptySourcesNoteEl = container.querySelector('[data-role="empty-sources-note"]');
  const sourcesSummaryErrorEl = container.querySelector('[data-role="sources-summary-error"]');
  const formStatusEl = container.querySelector('[data-role="form-status"]');
  const demoBannerEl = container.querySelector('[data-role="demo-banner"]');
  const loadDemoBtn = container.querySelector('[data-action="load-demo"]');
  const clearFormBtn = container.querySelector('[data-action="clear-form"]');
  const addSourceBtn = container.querySelector('[data-action="add-source"]');
  const analyzeBtn = container.querySelector('[data-action="analyze"]');

  const rowElements = new Map();

  function createRowElement(row, index) {
    const li = document.createElement('li');
    li.className = 'source-row';
    li.dataset.rowId = row.id;

    const controls = document.createElement('div');
    controls.className = 'source-row__controls';

    const indexBadge = document.createElement('span');
    indexBadge.className = 'source-row__index';
    indexBadge.setAttribute('aria-hidden', 'true');
    indexBadge.textContent = `${index + 1}.`;

    const inputWrap = document.createElement('div');
    inputWrap.className = 'source-row__input-wrap';

    const label = document.createElement('label');
    label.className = 'sr-only';
    label.htmlFor = `source-url-${row.id}`;
    label.textContent = `Source ${index + 1} URL`;

    const input = document.createElement('input');
    input.type = 'url';
    input.id = `source-url-${row.id}`;
    input.className = 'field-input';
    input.placeholder = 'https://example.org/article';
    input.value = row.value;
    input.autocomplete = 'url';
    input.inputMode = 'url';

    const errorEl = document.createElement('p');
    errorEl.id = `source-error-${row.id}`;
    errorEl.className = 'field-error';
    errorEl.setAttribute('role', 'alert');
    errorEl.hidden = true;

    input.setAttribute('aria-describedby', errorEl.id);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn--ghost source-row__remove';
    removeBtn.textContent = 'Remove';
    removeBtn.setAttribute('aria-label', `Remove source ${index + 1}`);

    input.addEventListener('input', () => {
      row.value = input.value;
      if (state.inputMode === 'demo') {
        state.inputMode = 'manual';
      }
      if (typeof onEdit === 'function') {
        onEdit();
      }
      syncUI();
    });

    input.addEventListener('blur', () => {
      row.touched = true;
      syncUI();
    });

    removeBtn.addEventListener('click', () => {
      const idx = state.sources.findIndex((item) => item.id === row.id);
      if (idx === -1) return;
      state.sources.splice(idx, 1);
      if (state.inputMode === 'demo') {
        state.inputMode = 'manual';
      }
      rowElements.delete(row.id);
      li.remove();
      if (typeof onEdit === 'function') {
        onEdit();
      }
      syncUI();

      // Move focus cleanly to a nearby control after removing a row.
      const nextRow = state.sources[Math.min(idx, state.sources.length - 1)];
      if (nextRow && rowElements.has(nextRow.id)) {
        rowElements.get(nextRow.id).input.focus();
      } else {
        addSourceBtn.focus();
      }
    });

    inputWrap.append(label, input);
    controls.append(indexBadge, inputWrap, removeBtn);
    li.append(controls, errorEl);

    const refs = { li, indexBadge, label, input, errorEl, removeBtn };
    rowElements.set(row.id, refs);
    return refs;
  }

  function rebuildSourceListDOM() {
    rowElements.clear();
    sourceListEl.replaceChildren();
    state.sources.forEach((row, index) => {
      const refs = createRowElement(row, index);
      sourceListEl.append(refs.li);
    });
  }

  function syncUI() {
    const evaluation = evaluateInputState(state);
    const { answerCheck, sourceChecks, formState, valid, hasAtLeastOneSource } = evaluation;

    // Character counter and answer validation
    charCountEl.textContent = `${answerCheck.length.toLocaleString()} / ${answerCheck.maxLength.toLocaleString()} characters`;
    charCountEl.classList.toggle('field-meta--limit', answerCheck.length > answerCheck.maxLength);

    const showAnswerError =
      !answerCheck.valid &&
      (answerCheck.length > answerCheck.maxLength || state.answerTouched || state.hasAttemptedSubmit);

    if (showAnswerError && answerCheck.error) {
      textarea.setAttribute('aria-invalid', 'true');
      answerErrorEl.textContent = answerCheck.error;
      answerErrorEl.hidden = false;
    } else {
      textarea.removeAttribute('aria-invalid');
      answerErrorEl.textContent = '';
      answerErrorEl.hidden = true;
    }

    // Source rows synchronization
    emptySourcesNoteEl.hidden = hasAtLeastOneSource;
    if (!hasAtLeastOneSource && state.hasAttemptedSubmit) {
      sourcesSummaryErrorEl.textContent = 'Add at least one valid http:// or https:// source URL.';
      sourcesSummaryErrorEl.hidden = false;
    } else {
      sourcesSummaryErrorEl.textContent = '';
      sourcesSummaryErrorEl.hidden = true;
    }

    sourceChecks.forEach((check, index) => {
      const refs = rowElements.get(check.id);
      if (!refs) return;

      refs.indexBadge.textContent = `${index + 1}.`;
      refs.label.textContent = `Source ${index + 1} URL`;
      refs.removeBtn.setAttribute('aria-label', `Remove source ${index + 1}`);

      const showRowError = !check.valid && (check.touched || state.hasAttemptedSubmit);
      if (showRowError && check.error) {
        refs.input.setAttribute('aria-invalid', 'true');
        refs.errorEl.textContent = check.error;
        refs.errorEl.hidden = false;
      } else {
        refs.input.removeAttribute('aria-invalid');
        refs.errorEl.textContent = '';
        refs.errorEl.hidden = true;
      }
    });

    // Demo banner and clear button visibility
    demoBannerEl.hidden = state.inputMode !== 'demo';
    clearFormBtn.hidden = formState === 'empty';

    // Submit button and calm status message
    analyzeBtn.disabled = !valid;
    formStatusEl.className = 'answer-input__status';

    if (formState === 'empty') {
      formStatusEl.textContent = 'Paste an answer and add at least one visible source URL to begin.';
    } else if (formState === 'ready') {
      const count = sourceChecks.length;
      const sourceWord = count === 1 ? 'source link' : 'source links';
      formStatusEl.textContent = `Ready to analyze (${count} ${sourceWord}).`;
      formStatusEl.classList.add('answer-input__status--ready');
    } else {
      const invalidCount = sourceChecks.filter((item) => !item.valid).length;
      if (!answerCheck.valid && answerCheck.length > answerCheck.maxLength) {
        formStatusEl.textContent = 'Shorten the answer text before analyzing.';
      } else if (!answerCheck.valid) {
        formStatusEl.textContent = 'Paste the AI answer and make sure every source row has a valid link.';
      } else if (!hasAtLeastOneSource) {
        formStatusEl.textContent = 'Add at least one visible source link before analyzing.';
      } else if (invalidCount > 0) {
        formStatusEl.textContent =
          invalidCount === 1
            ? '1 source row still needs a valid http:// or https:// URL (or remove it).'
            : `${invalidCount} source rows still need valid http:// or https:// URLs (or remove them).`;
      }
      if (state.hasAttemptedSubmit) {
        formStatusEl.classList.add('answer-input__status--error');
      }
    }

    if (typeof onStateChange === 'function') {
      onStateChange(evaluation);
    }

    return evaluation;
  }

  function handleAnswerInput() {
    state.answerText = textarea.value;
    if (state.inputMode === 'demo') {
      state.inputMode = 'manual';
    }
    if (typeof onEdit === 'function') {
      onEdit();
    }
    syncUI();
  }

  function handleAnswerBlur() {
    state.answerTouched = true;
    syncUI();
  }

  function handleAddSource() {
    const newRow = createSourceRow('');
    state.sources.push(newRow);
    if (state.inputMode === 'demo') {
      state.inputMode = 'manual';
    }
    const refs = createRowElement(newRow, state.sources.length - 1);
    sourceListEl.append(refs.li);
    if (typeof onEdit === 'function') {
      onEdit();
    }
    syncUI();
    refs.input.focus();
  }

  function loadDemo({ focusAnalyze = true } = {}) {
    state = {
      answerText: DEMO_INPUT_EXAMPLE.answerText,
      answerTouched: false,
      sources: DEMO_INPUT_EXAMPLE.sourceUrls.map((url) => createSourceRow(url)),
      inputMode: 'demo',
      hasAttemptedSubmit: false,
    };
    textarea.value = state.answerText;
    rebuildSourceListDOM();
    syncUI();
    if (focusAnalyze) {
      analyzeBtn.focus();
    }
  }

  function resetForm({ focusTextarea = true } = {}) {
    state = createInitialInputState();
    textarea.value = '';
    rebuildSourceListDOM();
    syncUI();
    if (focusTextarea) {
      textarea.focus();
    }
  }

  function handleLoadDemo() {
    if (typeof onEdit === 'function') {
      onEdit();
    }
    loadDemo({ focusAnalyze: true });
  }

  function handleClearForm() {
    resetForm({ focusTextarea: true });
    if (typeof onReset === 'function') {
      onReset();
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    state.hasAttemptedSubmit = true;
    state.answerTouched = true;
    state.sources.forEach((row) => {
      row.touched = true;
    });

    const evaluation = syncUI();
    if (!evaluation.valid) {
      if (!evaluation.answerCheck.valid) {
        textarea.focus();
      } else {
        const firstInvalid = evaluation.sourceChecks.find((item) => !item.valid);
        if (firstInvalid && rowElements.has(firstInvalid.id)) {
          rowElements.get(firstInvalid.id).input.focus();
        } else {
          addSourceBtn.focus();
        }
      }
      return;
    }

    const submission = buildSubmissionPayload(state, evaluation);
    if (submission && typeof onAnalyze === 'function') {
      onAnalyze(submission);
    }
  }

  textarea.addEventListener('input', handleAnswerInput);
  textarea.addEventListener('blur', handleAnswerBlur);
  addSourceBtn.addEventListener('click', handleAddSource);
  loadDemoBtn.addEventListener('click', handleLoadDemo);
  clearFormBtn.addEventListener('click', handleClearForm);
  form.addEventListener('submit', handleSubmit);

  rebuildSourceListDOM();
  syncUI();

  return {
    loadDemo,
    resetForm,
    canContinue: () => evaluateInputState(state).valid,
    continueToNext: () => handleSubmit({ preventDefault: () => {} }),
    focusHeading: () => {
      titleEl.focus();
    },
    getState: () => ({
      ...state,
      sources: state.sources.map((row) => ({ ...row })),
    }),
    destroy: () => {
      textarea.removeEventListener('input', handleAnswerInput);
      textarea.removeEventListener('blur', handleAnswerBlur);
      addSourceBtn.removeEventListener('click', handleAddSource);
      loadDemoBtn.removeEventListener('click', handleLoadDemo);
      clearFormBtn.removeEventListener('click', handleClearForm);
      form.removeEventListener('submit', handleSubmit);
      container.innerHTML = '';
    },
  };
}
