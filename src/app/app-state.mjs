/**
 * Lightweight shared state store connecting AnswerLens modules.
 */
export function createAppState() {
  let state = {
    submission: null,
    claimBreakdown: null,
    sourceContext: null,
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
    setSubmission(submission) {
      state = {
        ...state,
        submission,
        claimBreakdown: null,
        sourceContext: null,
      };
      notify();
    },
    clearSubmission() {
      state = {
        ...state,
        submission: null,
        claimBreakdown: null,
        sourceContext: null,
      };
      notify();
    },
    setClaimBreakdown(claimBreakdown) {
      state = {
        ...state,
        claimBreakdown,
        sourceContext: null,
      };
      notify();
    },
    clearClaimBreakdown() {
      if (!state.claimBreakdown && !state.sourceContext) {
        return;
      }
      state = {
        ...state,
        claimBreakdown: null,
        sourceContext: null,
      };
      notify();
    },
    setSourceContext(sourceContext) {
      state = {
        ...state,
        sourceContext,
      };
      notify();
    },
    clearSourceContext() {
      if (!state.sourceContext) {
        return;
      }
      state = {
        ...state,
        sourceContext: null,
      };
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
