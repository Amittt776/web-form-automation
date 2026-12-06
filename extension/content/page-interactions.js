/**
 * Page Interactions: executes clicks, typing, copy/paste, scrolling,
 * loading overlay handling (MODE A/B/C), and security challenge guards.
 */
(() => {
  if (window.__CFPageInteractions) return;

  function detectSecurityChallenge() {
    // Never bypass CAPTCHA, OTP, or authentication security challenges.
    const captchaSelectors = [
      'iframe[src*="recaptcha"]',
      'iframe[src*="hcaptcha"]',
      'iframe[src*="challenges.cloudflare.com"]',
      '.g-recaptcha',
      '.h-captcha',
      '[data-sitekey]',
    ];
    for (const sel of captchaSelectors) {
      const el = document.querySelector(sel);
      if (el && window.__CFSelectorEngine.isVisible(el)) {
        return { detected: true, kind: 'CAPTCHA', detail: `Visible CAPTCHA detected (${sel}).` };
      }
    }

    const otpInput = document.querySelector(
      'input[autocomplete="one-time-code"], input[name*="otp" i], input[id*="otp" i], input[placeholder*="OTP" i]'
    );
    if (otpInput && window.__CFSelectorEngine.isVisible(otpInput)) {
      return {
        detected: true,
        kind: 'OTP',
        detail: 'Visible OTP / verification code challenge detected.',
      };
    }

    return { detected: false };
  }

  function isOverlayElement(el, overlaySelectors = []) {
    if (!el) return false;
    for (const sel of overlaySelectors) {
      if (!sel) continue;
      try {
        if (el.matches(sel) || el.closest(sel)) return true;
      } catch {
        // Ignore invalid overlay selector
      }
    }
    return false;
  }

  function hasVisibleOverlay(overlaySelectors = []) {
    const engine = window.__CFSelectorEngine;
    for (const sel of overlaySelectors) {
      if (!sel) continue;
      const nodes = engine.resolveAll({ strategy: 'css', value: sel });
      if (nodes.some((n) => engine.isVisible(n))) return true;
    }
    return false;
  }

  async function handleOverlayBeforeAction(targetEl, overlayConfig = {}) {
    const mode = overlayConfig.mode || 'MODE_A';
    const selectors = overlayConfig.selectors || [
      '.loading-overlay',
      '.spinner-backdrop',
      '[aria-busy="true"]',
    ];
    const maxWaitMs = overlayConfig.maxWaitMs || 15000;

    if (isOverlayElement(targetEl, selectors)) {
      throw new Error('OVERLAY_GUARD: Target resolves to a loading overlay element; click aborted.');
    }

    if (!hasVisibleOverlay(selectors)) {
      return { overlayHandled: false, mode };
    }

    if (mode === 'MODE_A') {
      // Wait for loading overlay to disappear
      await window.__CFDomObserver.waitForCondition({
        condition: 'overlayDisappears',
        overlaySelectors: selectors,
        timeoutMs: maxWaitMs,
      });
      return { overlayHandled: true, mode: 'MODE_A' };
    }

    if (mode === 'MODE_B') {
      // DOM Interaction Mode: target is present in DOM; allow direct programmatic dispatch
      return { overlayHandled: true, mode: 'MODE_B', programmatic: true };
    }

    if (mode === 'MODE_C') {
      // Wait and retry
      const retryAttempts = 3;
      const stepWait = Math.max(1000, Math.floor(maxWaitMs / retryAttempts));
      for (let i = 0; i < retryAttempts; i++) {
        try {
          await window.__CFDomObserver.waitForCondition({
            condition: 'overlayDisappears',
            overlaySelectors: selectors,
            timeoutMs: stepWait,
          });
          return { overlayHandled: true, mode: 'MODE_C', attempt: i + 1 };
        } catch {
          // Retry wait
        }
      }
      throw new Error('OVERLAY_TIMEOUT: Loading overlay remained visible after retries (MODE C).');
    }

    return { overlayHandled: false, mode };
  }

  function setNativeInputValue(el, value) {
    if (el.isContentEditable) {
      el.focus();
      el.textContent = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : el instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;

    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }

    el.dispatchEvent(new Event('focus', { bubbles: true }));
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  async function executeInteraction(command) {
    const security = detectSecurityChallenge();
    if (security.detected && !command.ignoreSecurityCheck) {
      throw new Error(`SECURITY_CHALLENGE: ${security.detail} Manual intervention required.`);
    }

    const engine = window.__CFSelectorEngine;
    const { actionType, selector, value, options = {}, overlayConfig = {} } = command;

    if (actionType === 'scrollPage') {
      const amount = Number(options.scrollAmount ?? 500);
      const direction = options.direction || 'down';
      const y = direction === 'top' ? -document.body.scrollHeight : direction === 'up' ? -amount : amount;
      window.scrollBy({ top: y, behavior: 'smooth' });
      return { scrolled: true, scrollY: window.scrollY };
    }

    const el = engine.resolveOne(selector);
    if (!el) {
      throw new Error(
        `ELEMENT_NOT_FOUND: No element matched (${selector?.strategy || 'css'}: ${selector?.value || ''})`
      );
    }

    if (el.disabled || el.getAttribute('aria-disabled') === 'true') {
      throw new Error(`ELEMENT_DISABLED: Target element is disabled.`);
    }

    const overlayResult = await handleOverlayBeforeAction(el, overlayConfig);

    switch (actionType) {
      case 'clickElement':
      case 'clickLink':
      case 'clickNextPage': {
        if (!overlayResult.programmatic) {
          el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
        }
        el.focus?.();
        if (overlayResult.programmatic) {
          el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        } else {
          el.click();
        }
        return {
          clicked: true,
          element: engine.describeElement(el),
          url: window.location.href,
          overlayMode: overlayResult.mode,
        };
      }

      case 'doubleClick': {
        el.scrollIntoView({ behavior: 'auto', block: 'center' });
        el.focus?.();
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 }));
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, detail: 1 }));
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 2 }));
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, detail: 2 }));
        el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
        return { doubleClicked: true, element: engine.describeElement(el) };
      }

      case 'clearTextField': {
        el.focus?.();
        setNativeInputValue(el, '');
        return { cleared: true };
      }

      case 'typeText':
      case 'pasteText': {
        el.scrollIntoView({ behavior: 'auto', block: 'center' });
        el.focus?.();
        const existing = el.isContentEditable ? el.textContent || '' : el.value || '';
        const mode = options.pasteMode || (actionType === 'typeText' ? 'replace' : 'replace');
        const nextVal = mode === 'append' ? `${existing}${value ?? ''}` : String(value ?? '');
        setNativeInputValue(el, nextVal);
        return { written: true, length: nextVal.length };
      }

      case 'copyText': {
        let extracted = '';
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
          extracted = el.value || '';
        } else {
          extracted = engine.normalizeText(el.innerText || el.textContent || '');
        }
        return { copiedText: extracted, element: engine.describeElement(el) };
      }

      case 'scrollToElement': {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        return { scrolledToElement: true };
      }

      default:
        throw new Error(`Unsupported DOM interaction: ${actionType}`);
    }
  }

  window.__CFPageInteractions = {
    executeInteraction,
    detectSecurityChallenge,
    hasVisibleOverlay,
  };
})();
