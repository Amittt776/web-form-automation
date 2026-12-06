/**
 * Visual Element Picker: highlights hovered elements, displays live tag/ID/class/text/attributes
 * and match count tooltip, and captures a resilient selector on click.
 */
(() => {
  if (window.__CFElementPicker) return;

  let active = false;
  let highlightBox = null;
  let tooltip = null;
  let lastTarget = null;

  function createOverlayElements() {
    highlightBox = document.createElement('div');
    highlightBox.id = '__cf_picker_highlight';
    Object.assign(highlightBox.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483646',
      border: '2px solid #2563eb',
      backgroundColor: 'rgba(37, 99, 235, 0.14)',
      borderRadius: '4px',
      transition: 'all 60ms ease-out',
      display: 'none',
    });

    tooltip = document.createElement('div');
    tooltip.id = '__cf_picker_tooltip';
    Object.assign(tooltip.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483647',
      backgroundColor: '#0f172a',
      color: '#f8fafc',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: '11px',
      lineHeight: '1.45',
      padding: '8px 10px',
      borderRadius: '6px',
      border: '1px solid #334155',
      boxShadow: '0 8px 24px rgba(15, 23, 42, 0.35)',
      maxWidth: '380px',
      wordBreak: 'break-word',
      display: 'none',
    });

    document.documentElement.appendChild(highlightBox);
    document.documentElement.appendChild(tooltip);
  }

  function destroyOverlayElements() {
    highlightBox?.remove();
    tooltip?.remove();
    highlightBox = null;
    tooltip = null;
    lastTarget = null;
  }

  function onMouseMove(event) {
    if (!active) return;
    const target = event.target;
    if (!target || target === highlightBox || target === tooltip) return;
    lastTarget = target;

    const rect = target.getBoundingClientRect();
    highlightBox.style.display = 'block';
    highlightBox.style.top = `${rect.top}px`;
    highlightBox.style.left = `${rect.left}px`;
    highlightBox.style.width = `${rect.width}px`;
    highlightBox.style.height = `${rect.height}px`;

    const engine = window.__CFSelectorEngine;
    const desc = engine.describeElement(target);
    const generated = engine.generateResilientSelector(target);

    tooltip.textContent = '';
    const line1 = document.createElement('div');
    line1.style.fontWeight = '600';
    line1.style.color = '#93c5fd';
    line1.textContent = `<${desc.tag}>${desc.id ? ` #${desc.id}` : ''}${desc.classes.length ? ` .${desc.classes.slice(0, 2).join('.')}` : ''}`;

    const line2 = document.createElement('div');
    line2.style.marginTop = '3px';
    line2.textContent = `Selector (${generated.strategy}): ${generated.value} · Matches: ${generated.matchCount}`;

    const line3 = document.createElement('div');
    line3.style.marginTop = '2px';
    line3.style.color = '#cbd5e1';
    line3.textContent = desc.text ? `Text: "${desc.text.slice(0, 60)}"` : 'Click to capture · Press Esc to cancel';

    tooltip.append(line1, line2, line3);
    tooltip.style.display = 'block';

    const tipTop = rect.top > 90 ? rect.top - 78 : Math.min(window.innerHeight - 90, rect.bottom + 8);
    const tipLeft = Math.max(8, Math.min(window.innerWidth - 390, rect.left));
    tooltip.style.top = `${Math.max(8, tipTop)}px`;
    tooltip.style.left = `${tipLeft}px`;
  }

  function onClick(event) {
    if (!active) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const target = lastTarget || event.target;
    const engine = window.__CFSelectorEngine;
    const generated = engine.generateResilientSelector(target);
    const desc = engine.describeElement(target);

    stop();

    chrome.runtime.sendMessage({
      type: 'CF_PICKER_RESULT',
      payload: {
        selector: generated,
        element: desc,
        pageUrl: window.location.href,
        pageTitle: document.title,
      },
    });
  }

  function onKeyDown(event) {
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      stop();
    }
  }

  function start() {
    if (active) return;
    active = true;
    createOverlayElements();
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
  }

  function stop() {
    if (!active) return;
    active = false;
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    destroyOverlayElements();
  }

  window.__CFElementPicker = { start, stop, isActive: () => active };
})();
