export const WORKFLOW_STEPS = Object.freeze([
  { key: 'input', number: 1, label: 'Answer and source input', shortLabel: 'Input' },
  { key: 'claims', number: 2, label: 'Claim review', shortLabel: 'Claims' },
  { key: 'sources', number: 3, label: 'Source context', shortLabel: 'Sources' },
  { key: 'evidence', number: 4, label: 'Evidence and influence checks', shortLabel: 'Evidence' },
  { key: 'report', number: 5, label: 'Summary report', shortLabel: 'Report' },
]);

export const VALID_STEP_KEYS = new Set(WORKFLOW_STEPS.map((s) => s.key));

export function isStepUnlocked(state, stepKey) {
  if (stepKey === 'input') return true;
  if (stepKey === 'claims') return Boolean(state?.submission);
  if (stepKey === 'sources') return Boolean(state?.claimBreakdown);
  if (stepKey === 'evidence') return Boolean(state?.sourceContext);
  if (stepKey === 'report') return Boolean(state?.evidenceChecks);
  return false;
}

export function getHighestUnlockedStep(state) {
  if (state?.evidenceChecks) return 'report';
  if (state?.sourceContext) return 'evidence';
  if (state?.claimBreakdown) return 'sources';
  if (state?.submission) return 'claims';
  return 'input';
}

/**
 * Lightweight shared state store connecting AnswerLens staged workflow modules.
 */
export function createAppState() {
  let state = {
    activeStep: 'input',
    requestedStep: null,
    demoActive: false,
    submission: null,
    claimBreakdown: null,
    sourceContext: null,
    evidenceChecks: null,
  };

  const listeners = new Set();

  function notify() {
    for (const listener of listeners) {
      listener(state);
    }
  }

  return {
    getState() {
      return state;
    },
    setActiveStep(stepKey) {
      if (!VALID_STEP_KEYS.has(stepKey)) {
        return false;
      }
      if (!isStepUnlocked(state, stepKey)) {
        state = {
          ...state,
          activeStep: stepKey,
          requestedStep: stepKey,
        };
        notify();
        return false;
      }
      if (state.activeStep === stepKey && !state.requestedStep) {
        return true;
      }
      state = {
        ...state,
        activeStep: stepKey,
        requestedStep: null,
      };
      notify();
      return true;
    },
    loadDemoWalkthrough({ submission, claimBreakdown, sourceContext, evidenceChecks }) {
      state = {
        activeStep: 'claims',
        requestedStep: null,
        demoActive: true,
        submission,
        claimBreakdown,
        sourceContext,
        evidenceChecks,
      };
      notify();
    },
    setSubmission(submission) {
      state = {
        ...state,
        activeStep: 'claims',
        requestedStep: null,
        demoActive: false,
        submission,
        claimBreakdown: null,
        sourceContext: null,
        evidenceChecks: null,
      };
      notify();
    },
    clearSubmission() {
      state = {
        ...state,
        activeStep: 'input',
        requestedStep: null,
        demoActive: false,
        submission: null,
        claimBreakdown: null,
        sourceContext: null,
        evidenceChecks: null,
      };
      notify();
    },
    invalidateFromInput() {
      if (
        !state.submission &&
        !state.claimBreakdown &&
        !state.sourceContext &&
        !state.evidenceChecks &&
        !state.demoActive
      ) {
        return;
      }
      state = {
        ...state,
        activeStep: 'input',
        requestedStep: null,
        demoActive: false,
        submission: null,
        claimBreakdown: null,
        sourceContext: null,
        evidenceChecks: null,
      };
      notify();
    },
    setClaimBreakdown(claimBreakdown) {
      state = {
        ...state,
        activeStep: 'sources',
        requestedStep: null,
        demoActive: false,
        claimBreakdown,
        sourceContext: null,
        evidenceChecks: null,
      };
      notify();
    },
    clearClaimBreakdown() {
      if (!state.claimBreakdown && !state.sourceContext && !state.evidenceChecks && !state.demoActive) {
        return;
      }
      state = {
        ...state,
        requestedStep: null,
        demoActive: false,
        claimBreakdown: null,
        sourceContext: null,
        evidenceChecks: null,
      };
      notify();
    },
    setSourceContext(sourceContext) {
      state = {
        ...state,
        activeStep: 'evidence',
        requestedStep: null,
        demoActive: false,
        sourceContext,
        evidenceChecks: null,
      };
      notify();
    },
    clearSourceContext() {
      if (!state.sourceContext && !state.evidenceChecks && !state.demoActive) {
        return;
      }
      state = {
        ...state,
        requestedStep: null,
        demoActive: false,
        sourceContext: null,
        evidenceChecks: null,
      };
      notify();
    },
    setEvidenceChecks(evidenceChecks) {
      state = {
        ...state,
        activeStep: 'report',
        requestedStep: null,
        evidenceChecks,
      };
      notify();
    },
    clearEvidenceChecks() {
      if (!state.evidenceChecks) {
        return;
      }
      state = {
        ...state,
        requestedStep: null,
        evidenceChecks: null,
      };
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
