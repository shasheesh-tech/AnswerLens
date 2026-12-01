import { createAppState } from './app-state.mjs';
import { mountAnswerInput } from '../modules/answer-input/answer-input.mjs';
import { mountClaimBreakdown } from '../modules/claim-breakdown/claim-breakdown.mjs';
import { mountSourceContext } from '../modules/source-context/source-context.mjs';

const appState = createAppState();

function renderEvidenceHandoff(container, sourceContext) {
  if (!sourceContext) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  container.hidden = false;
  container.replaceChildren();

  const card = document.createElement('section');
  card.className = 'card';
  card.setAttribute('aria-live', 'polite');
  card.setAttribute('aria-labelledby', 'handoff-title');

  const heading = document.createElement('h2');
  heading.id = 'handoff-title';
  heading.className = 'answer-input__title';
  heading.textContent = 'Ready for evidence checks';

  const summary = document.createElement('p');
  summary.className = 'answer-input__lead';
  const claimWord = sourceContext.claims.length === 1 ? 'claim' : 'claims';
  const sourceWord = sourceContext.sources.length === 1 ? 'source' : 'sources';
  summary.textContent = `${sourceContext.claims.length} reviewed ${claimWord} · ${sourceContext.sources.length} active ${sourceWord} with context ready for the next step.`;

  const note = document.createElement('p');
  note.className = 'notice notice--ready';
  note.style.marginTop = '1rem';
  note.textContent =
    'Module 3 preserved the answer, reviewed claims, and source context. Evidence and influence checks and the summary report will connect here in the next modules.';

  card.append(heading, summary, note);
  container.append(card);
}

function initApp() {
  const inputMount = document.getElementById('answer-input-root');
  const claimMount = document.getElementById('claim-breakdown-root');
  const sourceMount = document.getElementById('source-context-root');
  const handoffMount = document.getElementById('submission-handoff-root');

  if (!inputMount || !claimMount || !sourceMount || !handoffMount) {
    return;
  }

  const sourceContextCtrl = mountSourceContext(sourceMount, {
    onContinue: (payload) => {
      appState.setSourceContext(payload);
    },
    onEdit: () => {
      appState.clearSourceContext();
    },
  });

  const claimBreakdownCtrl = mountClaimBreakdown(claimMount, {
    onContinue: (payload) => {
      appState.setClaimBreakdown(payload);
      sourceContextCtrl.focusHeading();
    },
    onEdit: () => {
      appState.clearClaimBreakdown();
    },
  });

  appState.subscribe((state) => {
    claimBreakdownCtrl.setSubmission(state.submission);
    sourceContextCtrl.setClaimBreakdown(state.claimBreakdown);
    renderEvidenceHandoff(handoffMount, state.sourceContext);
  });

  mountAnswerInput(inputMount, {
    onAnalyze: (submission) => {
      appState.setSubmission(submission);
      claimBreakdownCtrl.focusHeading();
    },
    onReset: () => {
      appState.clearSubmission();
    },
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}

export { appState };
