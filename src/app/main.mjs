import {
  VALID_STEP_KEYS,
  WORKFLOW_STEPS,
  createAppState,
  getHighestUnlockedStep,
  isStepUnlocked,
} from './app-state.mjs';
import { mountAnswerInput } from '../modules/answer-input/answer-input.mjs';
import { mountClaimBreakdown } from '../modules/claim-breakdown/claim-breakdown.mjs';
import { mountSourceContext } from '../modules/source-context/source-context.mjs';
import { mountEvidenceChecks } from '../modules/evidence-checks/evidence-checks.mjs';
import { mountSummaryReport } from '../modules/summary-report/summary-report.mjs';
import { mountDemoBanner } from '../modules/demo-example/demo-banner.mjs';
import { buildDemoWalkthroughData } from '../modules/demo-example/demo-fixtures.mjs';

const appState = createAppState();

const STEP_BY_KEY = Object.fromEntries(WORKFLOW_STEPS.map((s) => [s.key, s]));

const BACK_BUTTON_LABELS = Object.freeze({
  claims: '← Back to input',
  sources: '← Back to claim review',
  evidence: '← Back to source context',
  report: '← Back to evidence checks',
});

const NEXT_BUTTON_LABELS = Object.freeze({
  input: 'Continue to claim review →',
  claims: 'Continue to source context →',
  sources: 'Continue to evidence checks →',
  evidence: 'Continue to summary report →',
});

function parseStepFromHash(hash) {
  if (!hash || typeof hash !== 'string') return null;
  const match = hash.match(/^#step=([a-z]+)$/i);
  if (!match) return null;
  const key = match[1].toLowerCase();
  return VALID_STEP_KEYS.has(key) ? key : null;
}

function mountWorkflowNav(container, { onNavigate } = {}) {
  container.innerHTML = `
    <div class="workflow-nav__inner">
      <div class="workflow-status-row">
        <p class="workflow-status-text" data-role="workflow-status" aria-live="polite"></p>
        <div
          class="workflow-progress-track"
          role="progressbar"
          aria-label="Analysis progress"
          aria-valuemin="1"
          aria-valuemax="5"
          aria-valuenow="1"
          data-role="workflow-progressbar"
        >
          <div class="workflow-progress-fill" data-role="workflow-progress-fill"></div>
        </div>
      </div>
      <ol class="workflow-steps" data-role="workflow-steps"></ol>
    </div>
  `;

  const statusTextEl = container.querySelector('[data-role="workflow-status"]');
  const progressBarEl = container.querySelector('[data-role="workflow-progressbar"]');
  const progressFillEl = container.querySelector('[data-role="workflow-progress-fill"]');
  const listEl = container.querySelector('[data-role="workflow-steps"]');
  const stepRefs = new Map();

  for (const step of WORKFLOW_STEPS) {
    const li = document.createElement('li');
    li.className = 'workflow-step';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'workflow-step__btn';
    btn.dataset.step = step.key;

    const numEl = document.createElement('span');
    numEl.className = 'workflow-step__num';
    numEl.setAttribute('aria-hidden', 'true');
    numEl.textContent = String(step.number);

    const labelEl = document.createElement('span');
    labelEl.className = 'workflow-step__label';
    labelEl.textContent = step.shortLabel;

    btn.append(numEl, labelEl);
    btn.addEventListener('click', () => {
      if (typeof onNavigate === 'function') {
        onNavigate(step.key);
      }
    });

    li.append(btn);
    listEl.append(li);
    stepRefs.set(step.key, { li, btn, numEl });
  }

  function update(state) {
    const activeInfo = STEP_BY_KEY[state.activeStep] || WORKFLOW_STEPS[0];
    const hasRecovery = Boolean(state.requestedStep);

    statusTextEl.textContent = hasRecovery
      ? `${activeInfo.number} of ${WORKFLOW_STEPS.length} — ${activeInfo.label} (needs earlier step)`
      : `${activeInfo.number} of ${WORKFLOW_STEPS.length} — ${activeInfo.label}`;

    progressBarEl.setAttribute('aria-valuenow', String(activeInfo.number));
    progressFillEl.style.width = `${(activeInfo.number / WORKFLOW_STEPS.length) * 100}%`;

    const doneMap = {
      input: Boolean(state.submission),
      claims: Boolean(state.claimBreakdown),
      sources: Boolean(state.sourceContext),
      evidence: Boolean(state.evidenceChecks),
      report: false,
    };

    for (const step of WORKFLOW_STEPS) {
      const ref = stepRefs.get(step.key);
      const unlocked = isStepUnlocked(state, step.key);
      const isDone = doneMap[step.key];
      const isCurrent = step.key === state.activeStep && !hasRecovery;

      ref.li.classList.toggle('workflow-step--done', isDone && !isCurrent);
      ref.li.classList.toggle('workflow-step--current', isCurrent);
      ref.btn.disabled = !unlocked;
      ref.numEl.textContent = isDone && !isCurrent ? '✓' : String(step.number);

      if (isCurrent) {
        ref.btn.setAttribute('aria-current', 'step');
      } else {
        ref.btn.removeAttribute('aria-current');
      }
    }
  }

  return { update };
}

function mountStagePager(container, { onBack, onNext } = {}) {
  container.innerHTML = `
    <nav class="stage-pager no-print" aria-label="Stage navigation">
      <button type="button" class="btn btn--secondary stage-pager__btn" data-action="prev-stage" hidden>
        ← Back
      </button>
      <p class="stage-pager__status" data-role="pager-status"></p>
      <button type="button" class="btn btn--secondary stage-pager__btn" data-action="next-stage" hidden>
        Continue →
      </button>
    </nav>
  `;

  const prevBtn = container.querySelector('[data-action="prev-stage"]');
  const statusEl = container.querySelector('[data-role="pager-status"]');
  const nextBtn = container.querySelector('[data-action="next-stage"]');

  prevBtn.addEventListener('click', () => {
    if (typeof onBack === 'function') onBack();
  });

  nextBtn.addEventListener('click', () => {
    if (typeof onNext === 'function') onNext();
  });

  function update({ activeStep, hasRecovery, canGoNext }) {
    if (hasRecovery) {
      container.hidden = true;
      return;
    }

    container.hidden = false;
    const stepInfo = STEP_BY_KEY[activeStep] || WORKFLOW_STEPS[0];
    statusEl.textContent = `${stepInfo.number} of ${WORKFLOW_STEPS.length} — ${stepInfo.label}`;

    const backLabel = BACK_BUTTON_LABELS[activeStep];
    if (backLabel) {
      prevBtn.hidden = false;
      prevBtn.textContent = backLabel;
    } else {
      prevBtn.hidden = true;
    }

    const nextLabel = NEXT_BUTTON_LABELS[activeStep];
    if (nextLabel) {
      nextBtn.hidden = false;
      nextBtn.textContent = nextLabel;
      nextBtn.disabled = !canGoNext;
    } else {
      nextBtn.hidden = true;
    }
  }

  return { update };
}

function renderRecoveryCard(container, state, { onGoToStep, onReset } = {}) {
  if (!state.requestedStep) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  const requestedInfo = STEP_BY_KEY[state.requestedStep] || WORKFLOW_STEPS[0];
  const targetKey = getHighestUnlockedStep(state);
  const targetInfo = STEP_BY_KEY[targetKey] || WORKFLOW_STEPS[0];

  container.hidden = false;
  container.replaceChildren();

  const card = document.createElement('section');
  card.className = 'card';
  card.setAttribute('aria-labelledby', 'recovery-title');

  const badge = document.createElement('span');
  badge.className = 'step-badge';
  badge.textContent = `Step ${requestedInfo.number} unavailable`;

  const title = document.createElement('h2');
  title.id = 'recovery-title';
  title.className = 'answer-input__title';
  title.tabIndex = -1;
  title.textContent = `${requestedInfo.label} requires earlier step data`;

  const msg = document.createElement('p');
  msg.className = 'notice notice--warn';
  msg.style.marginTop = '0.75rem';
  msg.textContent = `You opened Step ${requestedInfo.number} (${requestedInfo.label}), but the required earlier information is not present in this session. Continue from Step ${targetInfo.number} (${targetInfo.label}) or start over.`;

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.flexWrap = 'wrap';
  actions.style.gap = '0.75rem';
  actions.style.marginTop = '1rem';

  const resumeBtn = document.createElement('button');
  resumeBtn.type = 'button';
  resumeBtn.className = 'btn btn--primary';
  resumeBtn.textContent = `Go to Step ${targetInfo.number}: ${targetInfo.shortLabel} →`;
  resumeBtn.addEventListener('click', () => {
    if (typeof onGoToStep === 'function') onGoToStep(targetKey);
  });

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn btn--secondary';
  resetBtn.textContent = 'Start over at Step 1';
  resetBtn.addEventListener('click', () => {
    if (typeof onReset === 'function') onReset();
  });

  actions.append(resumeBtn, resetBtn);
  card.append(badge, title, msg, actions);
  container.append(card);
}

function initApp() {
  const workflowNavMount = document.getElementById('workflow-nav');
  const demoBannerMount = document.getElementById('demo-banner-root');
  const inputMount = document.getElementById('answer-input-root');
  const claimMount = document.getElementById('claim-breakdown-root');
  const sourceMount = document.getElementById('source-context-root');
  const evidenceMount = document.getElementById('evidence-checks-root');
  const summaryMount = document.getElementById('summary-report-root');
  const recoveryMount = document.getElementById('stage-recovery-root');
  const pagerMount = document.getElementById('stage-pager-root');

  if (
    !workflowNavMount ||
    !demoBannerMount ||
    !inputMount ||
    !claimMount ||
    !sourceMount ||
    !evidenceMount ||
    !summaryMount ||
    !recoveryMount ||
    !pagerMount
  ) {
    return;
  }

  let demoBannerCtrl;
  let answerInputCtrl;
  let claimBreakdownCtrl;
  let sourceContextCtrl;
  let evidenceChecksCtrl;
  let summaryReportCtrl;
  let stagePagerCtrl;

  let initialized = false;
  let lastRenderedStep = null;
  let lastHistoryStep = 'input';
  let suppressHistoryPush = false;

  const mountByStep = {
    input: inputMount,
    claims: claimMount,
    sources: sourceMount,
    evidence: evidenceMount,
    report: summaryMount,
  };

  function focusActiveStepHeading(stepKey) {
    if (stepKey === 'input' && answerInputCtrl) answerInputCtrl.focusHeading();
    else if (stepKey === 'claims' && claimBreakdownCtrl) claimBreakdownCtrl.focusHeading();
    else if (stepKey === 'sources' && sourceContextCtrl) sourceContextCtrl.focusHeading();
    else if (stepKey === 'evidence' && evidenceChecksCtrl) evidenceChecksCtrl.focusHeading();
    else if (stepKey === 'report' && summaryReportCtrl) summaryReportCtrl.focusHeading();
  }

  function canAdvanceCurrentStep(stepKey) {
    if (!initialized) return false;
    if (stepKey === 'input') return Boolean(answerInputCtrl?.canContinue());
    if (stepKey === 'claims') return Boolean(claimBreakdownCtrl?.canContinue());
    if (stepKey === 'sources') return Boolean(sourceContextCtrl?.canContinue());
    if (stepKey === 'evidence') return Boolean(evidenceChecksCtrl?.canContinue());
    return false;
  }

  function goToPreviousStep() {
    const state = appState.getState();
    const idx = WORKFLOW_STEPS.findIndex((s) => s.key === state.activeStep);
    if (idx > 0) {
      appState.setActiveStep(WORKFLOW_STEPS[idx - 1].key);
    }
  }

  function advanceFromActiveStep() {
    const state = appState.getState();
    if (state.requestedStep) return;

    const step = state.activeStep;
    if (step === 'input') {
      if (state.submission) {
        appState.setActiveStep('claims');
      } else {
        answerInputCtrl.continueToNext();
      }
    } else if (step === 'claims') {
      if (state.claimBreakdown) {
        appState.setActiveStep('sources');
      } else {
        claimBreakdownCtrl.continueToNext();
      }
    } else if (step === 'sources') {
      if (state.sourceContext) {
        appState.setActiveStep('evidence');
      } else {
        sourceContextCtrl.continueToNext();
      }
    } else if (step === 'evidence') {
      if (state.evidenceChecks) {
        appState.setActiveStep('report');
      } else {
        evidenceChecksCtrl.continueToNext();
      }
    }
  }

  function syncPager(state) {
    stagePagerCtrl.update({
      activeStep: state.activeStep,
      hasRecovery: Boolean(state.requestedStep),
      canGoNext: canAdvanceCurrentStep(state.activeStep),
    });
  }

  function syncStageVisibility(state) {
    const hasRecovery = Boolean(state.requestedStep);

    for (const [stepKey, mount] of Object.entries(mountByStep)) {
      const isActive = !hasRecovery && stepKey === state.activeStep;
      mount.hidden = !isActive;
      mount.classList.toggle('stage-panel--active', isActive);
    }

    renderRecoveryCard(recoveryMount, state, {
      onGoToStep: (targetKey) => {
        appState.setActiveStep(targetKey);
      },
      onReset: () => {
        appState.clearSubmission();
        answerInputCtrl.resetForm({ focusTextarea: true });
      },
    });
  }

  const workflowNavCtrl = mountWorkflowNav(workflowNavMount, {
    onNavigate: (stepKey) => {
      appState.setActiveStep(stepKey);
    },
  });

  stagePagerCtrl = mountStagePager(pagerMount, {
    onBack: goToPreviousStep,
    onNext: advanceFromActiveStep,
  });

  demoBannerCtrl = mountDemoBanner(demoBannerMount, {
    onLoadDemo: () => {
      const demo = buildDemoWalkthroughData();
      answerInputCtrl.loadDemo({ focusAnalyze: false });
      appState.loadDemoWalkthrough(demo);
    },
    onResetDemo: () => {
      appState.clearSubmission();
      answerInputCtrl.resetForm({ focusTextarea: true });
    },
  });

  summaryReportCtrl = mountSummaryReport(summaryMount, {
    onReviewClaims: () => {
      appState.setActiveStep('claims');
    },
    onReviewEvidence: () => {
      appState.setActiveStep('evidence');
    },
    onJumpToClaim: (claimId) => {
      appState.setActiveStep('evidence');
      evidenceChecksCtrl.focusClaim(claimId);
    },
  });

  evidenceChecksCtrl = mountEvidenceChecks(evidenceMount, {
    onContinue: (payload) => {
      if (appState.getState().evidenceChecks) {
        appState.setActiveStep('report');
      } else {
        appState.setEvidenceChecks(payload);
      }
    },
  });

  sourceContextCtrl = mountSourceContext(sourceMount, {
    onContinue: (payload) => {
      if (appState.getState().sourceContext) {
        appState.setActiveStep('evidence');
      } else {
        appState.setSourceContext(payload);
      }
    },
    onEdit: () => {
      appState.clearSourceContext();
    },
    onStateChange: () => {
      if (initialized && appState.getState().activeStep === 'sources') {
        syncPager(appState.getState());
      }
    },
  });

  claimBreakdownCtrl = mountClaimBreakdown(claimMount, {
    onContinue: (payload) => {
      if (appState.getState().claimBreakdown) {
        appState.setActiveStep('sources');
      } else {
        appState.setClaimBreakdown(payload);
      }
    },
    onEdit: () => {
      appState.clearClaimBreakdown();
    },
    onStateChange: () => {
      if (initialized && appState.getState().activeStep === 'claims') {
        syncPager(appState.getState());
      }
    },
  });

  answerInputCtrl = mountAnswerInput(inputMount, {
    onAnalyze: (submission) => {
      if (appState.getState().submission) {
        appState.setActiveStep('claims');
      } else {
        appState.setSubmission(submission);
      }
    },
    onReset: () => {
      appState.clearSubmission();
    },
    onEdit: () => {
      appState.invalidateFromInput();
    },
    onStateChange: () => {
      if (initialized && appState.getState().activeStep === 'input') {
        syncPager(appState.getState());
      }
    },
  });

  initialized = true;

  appState.subscribe((state) => {
    workflowNavCtrl.update(state);
    demoBannerCtrl.setDemoActive(state.demoActive);

    if (state.demoActive && state.submission && state.claimBreakdown && state.sourceContext) {
      claimBreakdownCtrl.setDemoBreakdown(state.submission, state.claimBreakdown);
      sourceContextCtrl.setDemoSourceContext(state.claimBreakdown, state.sourceContext);
    } else {
      claimBreakdownCtrl.setSubmission(state.submission);
      sourceContextCtrl.setClaimBreakdown(state.claimBreakdown);
    }

    evidenceChecksCtrl.setSourceContext(state.sourceContext);
    summaryReportCtrl.setEvidenceChecks(state.evidenceChecks);

    syncStageVisibility(state);
    syncPager(state);

    const stepChanged = state.activeStep !== lastRenderedStep;
    lastRenderedStep = state.activeStep;

    if (stepChanged) {
      if (!suppressHistoryPush && typeof history !== 'undefined' && state.activeStep !== lastHistoryStep) {
        history.pushState({ step: state.activeStep }, '', `#step=${state.activeStep}`);
        lastHistoryStep = state.activeStep;
      }

      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }

      if (state.requestedStep) {
        const recoveryTitle = recoveryMount.querySelector('#recovery-title');
        if (recoveryTitle) recoveryTitle.focus();
      } else {
        focusActiveStepHeading(state.activeStep);
      }
    }
  });

  // Support browser back/forward history navigation
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', (event) => {
      const targetStep =
        event.state?.step || parseStepFromHash(window.location.hash) || 'input';
      if (!VALID_STEP_KEYS.has(targetStep)) return;
      suppressHistoryPush = true;
      lastHistoryStep = targetStep;
      appState.setActiveStep(targetStep);
      suppressHistoryPush = false;
    });

    // Safe keyboard arrow-key stage switching (ignored inside form controls & buttons)
    document.addEventListener('keydown', (event) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return;
      }
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('textarea, input, select, button, a, summary, [contenteditable="true"]')
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        goToPreviousStep();
      } else if (event.key === 'ArrowRight' && canAdvanceCurrentStep(appState.getState().activeStep)) {
        advanceFromActiveStep();
      }
    });

    const initialHashStep = parseStepFromHash(window.location.hash);
    if (initialHashStep && initialHashStep !== 'input') {
      suppressHistoryPush = true;
      lastHistoryStep = initialHashStep;
      appState.setActiveStep(initialHashStep);
      suppressHistoryPush = false;
    } else {
      history.replaceState({ step: 'input' }, '', '#step=input');
      lastHistoryStep = 'input';
    }
  }

  const initialState = appState.getState();
  lastRenderedStep = initialState.activeStep;
  workflowNavCtrl.update(initialState);
  syncStageVisibility(initialState);
  syncPager(initialState);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}

export { appState };
