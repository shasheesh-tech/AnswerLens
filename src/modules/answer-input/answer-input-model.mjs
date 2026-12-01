import { validateAnswerText, normalizeHttpUrl } from '../../shared/validation.mjs';

let rowCounter = 0;

export function createSourceRow(url = '') {
  rowCounter += 1;
  return {
    id: `source-${rowCounter}`,
    value: url,
    touched: false,
  };
}

export function createInitialInputState() {
  return {
    answerText: '',
    answerTouched: false,
    sources: [createSourceRow('')],
    inputMode: 'manual',
    hasAttemptedSubmit: false,
  };
}

/**
 * Evaluate the current input state without discarding any user-entered values.
 */
export function evaluateInputState(state) {
  const answerCheck = validateAnswerText(state.answerText);
  const sourceChecks = state.sources.map((row) => ({
    id: row.id,
    touched: row.touched,
    rawValue: row.value,
    ...normalizeHttpUrl(row.value),
  }));

  const hasAtLeastOneSource = sourceChecks.length > 0;
  const allSourcesValid = hasAtLeastOneSource && sourceChecks.every((item) => item.valid);
  const isEmptyForm =
    answerCheck.length === 0 &&
    sourceChecks.every((item) => item.rawInput.length === 0);

  const valid = answerCheck.valid && allSourcesValid;

  let formState = 'invalid';
  if (isEmptyForm) {
    formState = 'empty';
  } else if (valid) {
    formState = 'ready';
  }

  return {
    valid,
    formState,
    answerCheck,
    sourceChecks,
    hasAtLeastOneSource,
    allSourcesValid,
  };
}

/**
 * Build the structured submission payload passed from Module 1 to app orchestration.
 */
export function buildSubmissionPayload(state, evaluation) {
  if (!evaluation.valid) {
    return null;
  }

  const submittedAt = new Date().toISOString();
  const submissionId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `submission-${Date.now()}`;

  const sources = evaluation.sourceChecks.map((item, index) => ({
    id: item.id || `source-${index + 1}`,
    url: item.normalizedUrl,
    rawInput: item.rawInput,
    hostname: item.hostname,
  }));

  return {
    id: submissionId,
    submittedAt,
    answerText: evaluation.answerCheck.trimmed,
    characterCount: evaluation.answerCheck.trimmed.length,
    sources,
    metadata: {
      inputMode: state.inputMode === 'demo' ? 'demo' : 'manual',
      sourceCount: sources.length,
      scopeNote: 'Includes only user-provided answer text and visible source URLs.',
    },
  };
}
