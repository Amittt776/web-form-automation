/**
 * Content Script Entry Point: listens for commands from the Service Worker
 * and delegates to selector-engine, dom-observer, page-interactions, and element-picker.
 */
(() => {
  if (window.__CFContentScriptLoaded) return;
  window.__CFContentScriptLoaded = true;

  let testHighlights = [];

  function clearTestHighlights() {
    testHighlights.forEach((box) => box.remove());
    testHighlights = [];
  }

  function flashTestHighlights(elements) {
    clearTestHighlights();
    elements.slice(0, 50).forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      const box = document.createElement('div');
      Object.assign(box.style, {
        position: 'fixed',
        top: `${rect.top}px`,
        left: `${rect.left}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        border: '2px solid #16a34a',
        backgroundColor: 'rgba(22, 163, 74, 0.14)',
        pointerEvents: 'none',
        zIndex: '2147483645',
        borderRadius: '3px',
      });
      const tag = document.createElement('span');
      tag.textContent = String(idx + 1);
      Object.assign(tag.style, {
        position: 'absolute',
        top: '-16px',
        left: '0',
        backgroundColor: '#16a34a',
        color: '#ffffff',
        fontSize: '10px',
        fontFamily: 'monospace',
        padding: '1px 4px',
        borderRadius: '2px',
      });
      box.appendChild(tag);
      document.documentElement.appendChild(box);
      testHighlights.push(box);
    });
    setTimeout(clearTestHighlights, 3500);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    handleContentMessage(message)
      .then((data) => sendResponse({ ok: true, ...data }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    return true;
  });

  async function handleContentMessage(message) {
    const engine = window.__CFSelectorEngine;
    const observer = window.__CFDomObserver;
    const interactions = window.__CFPageInteractions;
    const picker = window.__CFElementPicker;

    switch (message.type) {
      case 'CF_PING':
        return { pong: true, url: window.location.href };

      case 'CF_PICKER_START':
        picker.start();
        return { started: true };

      case 'CF_PICKER_STOP':
        picker.stop();
        return { stopped: true };

      case 'CF_TEST_SELECTOR_IN_PAGE': {
        const matches = engine.resolveAll(message.selector);
        flashTestHighlights(matches);
        return {
          matchCount: matches.length,
          samples: matches.slice(0, 10).map((el, i) => ({
            serial: i + 1,
            ...engine.describeElement(el),
          })),
        };
      }

      case 'CF_SCAN_LIST': {
        const matches = engine.resolveAll(message.selector);
        const items = matches.map((el, idx) => ({
          serial: idx + 1,
          index: idx,
          fingerprint: engine.getElementFingerprint(el, idx),
          ...engine.describeElement(el),
        }));
        return {
          total: items.length,
          items,
          pageFingerprint: observer.getPageFingerprint(),
          url: window.location.href,
        };
      }

      case 'CF_INTERACT':
        return interactions.executeInteraction(message.command);

      case 'CF_WAIT_CONDITION':
        return observer.waitForCondition(message.options);

      case 'CF_PAGE_FINGERPRINT':
        return {
          fingerprint: observer.getPageFingerprint(),
          url: window.location.href,
          title: document.title,
        };

      case 'CF_CHECK_SECURITY':
        return interactions.detectSecurityChallenge();

      default:
        throw new Error(`Unknown content command: ${message.type}`);
    }
  }
})();
