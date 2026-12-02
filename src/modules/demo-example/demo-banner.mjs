/**
 * Mounts Module 6 (Presentation Demo Bar) into the provided container.
 *
 * @param {HTMLElement} container
 * @param {object} options
 * @param {() => void} options.onLoadDemo Start or reload the prepared demo walkthrough.
 * @param {() => void} options.onResetDemo Exit demo mode and reset to a clean form.
 * @returns {{ setDemoActive: (active: boolean) => void, focusStatus: () => void, destroy: () => void }}
 */
export function mountDemoBanner(container, { onLoadDemo, onResetDemo } = {}) {
  if (!container) {
    throw new Error('mountDemoBanner requires a valid DOM container.');
  }

  let isDemoActive = false;

  container.innerHTML = `
    <section class="demo-banner" data-role="demo-banner-box" aria-labelledby="demo-banner-title">
      <div class="demo-banner__top">
        <div class="demo-banner__copy">
          <div class="demo-banner__title-row">
            <h2 id="demo-banner-title" class="demo-banner__title" tabindex="-1">
              Presentation demo
            </h2>
            <span class="demo-banner__badge" data-role="demo-badge">Prepared walkthrough</span>
          </div>
          <p class="demo-banner__text" data-role="demo-description">
            Try the prepared heat-pump water-heater walkthrough across all 5 steps—including one simulated unavailable source—even offline.
          </p>
        </div>

        <div class="demo-banner__actions">
          <button type="button" class="btn btn--secondary" data-action="load-full-demo">
            Load demo
          </button>
          <button type="button" class="btn btn--secondary" data-action="reset-demo" hidden>
            Reset / use own input
          </button>
        </div>
      </div>
    </section>
  `;

  const bannerBox = container.querySelector('[data-role="demo-banner-box"]');
  const titleEl = container.querySelector('#demo-banner-title');
  const badgeEl = container.querySelector('[data-role="demo-badge"]');
  const descEl = container.querySelector('[data-role="demo-description"]');
  const loadBtn = container.querySelector('[data-action="load-full-demo"]');
  const resetBtn = container.querySelector('[data-action="reset-demo"]');

  function render() {
    bannerBox.classList.toggle('demo-banner--active', isDemoActive);
    resetBtn.hidden = !isDemoActive;

    if (isDemoActive) {
      titleEl.textContent = 'Demo mode active';
      badgeEl.textContent = 'Demo data · Not live verification';
      descEl.textContent =
        'Showing prepared illustrative source summaries and heuristic checks (with one simulated unavailable link). Use the step bar above to jump anywhere, or edit any step to run your own analysis.';
      loadBtn.textContent = 'Reload demo';
      loadBtn.className = 'btn btn--ghost';
    } else {
      titleEl.textContent = 'Presentation demo';
      badgeEl.textContent = 'Prepared walkthrough';
      descEl.textContent =
        'Try the prepared heat-pump water-heater walkthrough across all 5 steps—including one simulated unavailable source—even offline.';
      loadBtn.textContent = 'Load demo';
      loadBtn.className = 'btn btn--secondary';
    }
  }

  function handleLoad() {
    if (typeof onLoadDemo === 'function') {
      onLoadDemo();
    }
  }

  function handleReset() {
    if (typeof onResetDemo === 'function') {
      onResetDemo();
    }
  }

  loadBtn.addEventListener('click', handleLoad);
  resetBtn.addEventListener('click', handleReset);
  render();

  return {
    setDemoActive(active) {
      const next = Boolean(active);
      if (next === isDemoActive) return;
      isDemoActive = next;
      render();
    },
    focusStatus() {
      titleEl.focus();
    },
    destroy() {
      loadBtn.removeEventListener('click', handleLoad);
      resetBtn.removeEventListener('click', handleReset);
      container.innerHTML = '';
    },
  };
}
