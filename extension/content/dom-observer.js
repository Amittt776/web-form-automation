/**
 * DOM Observer: CPU-efficient MutationObserver + throttled polling watcher
 * for waiting conditions (element appear/disappear/enabled, text appear, URL change,
 * DOM update, loading overlay disappearance).
 */
(() => {
  if (window.__CFDomObserver) return;

  function waitForCondition(options = {}) {
    const {
      condition = 'elementAppears',
      selector = null,
      text = '',
      overlaySelectors = ['.loading-overlay', '.spinner-backdrop', '[aria-busy="true"]'],
      timeoutMs = 15000,
      unlimitedWait = false,
      pollingIntervalMs = 350,
      initialUrl = window.location.href,
    } = options;

    const engine = window.__CFSelectorEngine;

    return new Promise((resolve, reject) => {
      let settled = false;
      let domMutated = false;
      const startTime = Date.now();

      const checkCondition = () => {
        switch (condition) {
          case 'elementAppears': {
            const el = engine.resolveOne(selector);
            return Boolean(el && engine.isVisible(el));
          }
          case 'elementDisappears': {
            const el = engine.resolveOne(selector);
            return !el || !engine.isVisible(el);
          }
          case 'elementEnabled': {
            const el = engine.resolveOne(selector);
            if (!el) return false;
            return !el.disabled && el.getAttribute('aria-disabled') !== 'true';
          }
          case 'textAppears': {
            const target = String(text || '').trim().toLowerCase();
            if (!target) return true;
            const scope = selector?.value ? engine.resolveOne(selector) : document.body;
            const bodyText = (scope?.innerText || scope?.textContent || '').toLowerCase();
            return bodyText.includes(target);
          }
          case 'urlChanges': {
            return window.location.href !== initialUrl;
          }
          case 'domChanges': {
            return domMutated;
          }
          case 'overlayDisappears': {
            const list = Array.isArray(overlaySelectors) ? overlaySelectors : [overlaySelectors];
            for (const sel of list) {
              if (!sel) continue;
              const matches = engine.resolveAll({ strategy: 'css', value: sel });
              if (matches.some((m) => engine.isVisible(m))) {
                return false;
              }
            }
            return true;
          }
          default:
            return true;
        }
      };

      const cleanup = () => {
        if (observer) observer.disconnect();
        if (intervalId) clearInterval(intervalId);
        if (timeoutId) clearTimeout(timeoutId);
      };

      const finish = (ok, payload) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (ok) resolve(payload);
        else reject(new Error(payload));
      };

      // Immediate satisfaction check
      if (condition !== 'domChanges' && checkCondition()) {
        return finish(true, { satisfied: true, elapsedMs: 0, url: window.location.href });
      }

      const observer = new MutationObserver(() => {
        domMutated = true;
        if (checkCondition()) {
          finish(true, {
            satisfied: true,
            elapsedMs: Date.now() - startTime,
            url: window.location.href,
          });
        }
      });

      observer.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: condition === 'textAppears' || condition === 'domChanges',
      });

      const intervalId = setInterval(() => {
        if (checkCondition()) {
          finish(true, {
            satisfied: true,
            elapsedMs: Date.now() - startTime,
            url: window.location.href,
          });
        }
      }, Math.max(150, pollingIntervalMs));

      let timeoutId = null;
      if (!unlimitedWait && timeoutMs > 0) {
        timeoutId = setTimeout(() => {
          finish(false, `WAIT_TIMEOUT: Condition "${condition}" not met within ${timeoutMs}ms`);
        }, timeoutMs);
      }
    });
  }

  function getPageFingerprint() {
    const title = document.title || '';
    const url = window.location.href;
    const activePage =
      document.querySelector('[aria-current="page"], .pagination .active, .page-item.active')
        ?.textContent?.trim() || '';
    const textSample = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 350);
    return `${url}::${title}::${activePage}::${textSample}`;
  }

  window.__CFDomObserver = {
    waitForCondition,
    getPageFingerprint,
  };
})();
