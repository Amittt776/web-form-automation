/**
 * Selector Engine: resolves elements across 11 selector strategies, generates resilient
 * selectors avoiding unstable page structure, and builds stable element fingerprints.
 */
(() => {
  if (window.__CFSelectorEngine) return;

  function normalizeText(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    if (!el || !(el instanceof Element)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  }

  function escapeCss(val) {
    if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(val);
    return String(val).replace(/([ !"#$%&'()*+,.\/:;<=>?@[\\\]^`{|}~])/g, '\\$1');
  }

  function resolveAll(selectorConfig) {
    if (!selectorConfig) return [];
    const cfg =
      typeof selectorConfig === 'string'
        ? { strategy: 'css', value: selectorConfig }
        : selectorConfig;

    const strategy = cfg.strategy || 'css';
    const value = String(cfg.value || '').trim();
    if (!value) return [];

    let matches = [];
    try {
      switch (strategy) {
        case 'css':
          matches = Array.from(document.querySelectorAll(value));
          break;
        case 'xpath': {
          const snapshot = document.evaluate(
            value,
            document,
            null,
            XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
            null
          );
          for (let i = 0; i < snapshot.snapshotLength; i++) {
            const node = snapshot.snapshotItem(i);
            if (node instanceof Element) matches.push(node);
          }
          break;
        }
        case 'id': {
          const cleanId = value.replace(/^#/, '');
          const el = document.getElementById(cleanId);
          matches = el ? [el] : [];
          break;
        }
        case 'className': {
          const cleanClass = value.replace(/^\./, '').trim();
          matches = Array.from(document.getElementsByClassName(cleanClass));
          break;
        }
        case 'buttonText': {
          const target = normalizeText(value).toLowerCase();
          const candidates = document.querySelectorAll(
            'button, [role="button"], input[type="button"], input[type="submit"], a.btn, a[role="button"]'
          );
          matches = Array.from(candidates).filter((el) => {
            const text = normalizeText(el.innerText || el.textContent || el.value || '').toLowerCase();
            return cfg.exact ? text === target : text.includes(target);
          });
          break;
        }
        case 'linkText': {
          const target = normalizeText(value).toLowerCase();
          const candidates = document.querySelectorAll('a, [role="link"]');
          matches = Array.from(candidates).filter((el) => {
            const text = normalizeText(el.innerText || el.textContent || '').toLowerCase();
            return cfg.exact ? text === target : text.includes(target);
          });
          break;
        }
        case 'inputName':
          matches = Array.from(document.querySelectorAll(`[name="${escapeCss(value)}"]`));
          break;
        case 'placeholder':
          matches = Array.from(document.querySelectorAll(`[placeholder="${escapeCss(value)}"]`));
          if (matches.length === 0) {
            matches = Array.from(document.querySelectorAll('[placeholder]')).filter((el) =>
              normalizeText(el.getAttribute('placeholder')).toLowerCase().includes(value.toLowerCase())
            );
          }
          break;
        case 'ariaLabel':
          matches = Array.from(document.querySelectorAll(`[aria-label="${escapeCss(value)}"]`));
          if (matches.length === 0) {
            matches = Array.from(document.querySelectorAll('[aria-label]')).filter((el) =>
              normalizeText(el.getAttribute('aria-label')).toLowerCase().includes(value.toLowerCase())
            );
          }
          break;
        case 'dataAttr': {
          // Format: data-key=value or data-key
          const eqIdx = value.indexOf('=');
          if (eqIdx > 0) {
            const attrName = value.slice(0, eqIdx).trim();
            const attrVal = value.slice(eqIdx + 1).trim();
            const prefixed = attrName.startsWith('data-') ? attrName : `data-${attrName}`;
            matches = Array.from(document.querySelectorAll(`[${prefixed}="${escapeCss(attrVal)}"]`));
          } else {
            const prefixed = value.startsWith('data-') ? value : `data-${value}`;
            matches = Array.from(document.querySelectorAll(`[${prefixed}]`));
          }
          break;
        }
        case 'attribute': {
          // Format: attr=value or attr*=value
          const containsIdx = value.indexOf('*=');
          const eqIdx = value.indexOf('=');
          if (containsIdx > 0) {
            const attrName = value.slice(0, containsIdx).trim();
            const attrVal = value.slice(containsIdx + 2).trim();
            matches = Array.from(document.querySelectorAll(`[${attrName}*="${escapeCss(attrVal)}"]`));
          } else if (eqIdx > 0) {
            const attrName = value.slice(0, eqIdx).trim();
            const attrVal = value.slice(eqIdx + 1).trim();
            matches = Array.from(document.querySelectorAll(`[${attrName}="${escapeCss(attrVal)}"]`));
          } else {
            matches = Array.from(document.querySelectorAll(`[${value}]`));
          }
          break;
        }
        default:
          matches = Array.from(document.querySelectorAll(value));
      }
    } catch {
      matches = [];
    }

    if (cfg.onlyVisible) {
      matches = matches.filter(isVisible);
    }

    return matches;
  }

  function resolveOne(selectorConfig) {
    const matches = resolveAll(selectorConfig);
    if (matches.length === 0) return null;
    const idx =
      typeof selectorConfig === 'object' && Number.isInteger(selectorConfig.index)
        ? selectorConfig.index
        : 0;
    return matches[idx] || null;
  }

  function looksDynamicId(id) {
    if (!id) return true;
    // Avoid IDs with long random hashes or purely numeric volatile suffixes
    if (/^[0-9]+$/.test(id)) return true;
    if (/[0-9a-f]{8,}/i.test(id)) return true;
    if (/^(ember|react|mui|radix|headlessui)[:_-]?\d+/i.test(id)) return true;
    return false;
  }

  function generateResilientSelector(el) {
    if (!el || !(el instanceof Element)) {
      return { strategy: 'css', value: '', matchCount: 0 };
    }

    const tag = el.tagName.toLowerCase();

    // 1. Stable ID
    if (el.id && !looksDynamicId(el.id)) {
      const css = `#${escapeCss(el.id)}`;
      if (document.querySelectorAll(css).length === 1) {
        return { strategy: 'id', value: el.id, cssFallback: css, matchCount: 1 };
      }
    }

    // 2. Stable data-* attributes (data-testid, data-action, data-record-id, etc.)
    const preferredDataAttrs = ['data-testid', 'data-test', 'data-action', 'data-cy', 'data-role'];
    for (const attr of preferredDataAttrs) {
      const val = el.getAttribute(attr);
      if (val) {
        const css = `[${attr}="${escapeCss(val)}"]`;
        const count = document.querySelectorAll(css).length;
        if (count >= 1) {
          return { strategy: 'dataAttr', value: `${attr}=${val}`, cssFallback: css, matchCount: count };
        }
      }
    }

    // 3. Input name
    const nameAttr = el.getAttribute('name');
    if (nameAttr && ['input', 'textarea', 'select', 'button'].includes(tag)) {
      const css = `${tag}[name="${escapeCss(nameAttr)}"]`;
      const count = document.querySelectorAll(css).length;
      if (count >= 1) {
        return { strategy: 'inputName', value: nameAttr, cssFallback: css, matchCount: count };
      }
    }

    // 4. ARIA label
    const aria = el.getAttribute('aria-label');
    if (aria) {
      const css = `${tag}[aria-label="${escapeCss(aria)}"]`;
      const count = document.querySelectorAll(css).length;
      if (count >= 1) {
        return { strategy: 'ariaLabel', value: aria, cssFallback: css, matchCount: count };
      }
    }

    // 5. Button or Link text
    const text = normalizeText(el.innerText || el.textContent || '');
    if (text && text.length <= 48) {
      if (tag === 'button' || el.getAttribute('role') === 'button') {
        const matches = resolveAll({ strategy: 'buttonText', value: text, exact: true });
        return { strategy: 'buttonText', value: text, matchCount: matches.length };
      }
      if (tag === 'a') {
        const matches = resolveAll({ strategy: 'linkText', value: text, exact: true });
        return { strategy: 'linkText', value: text, matchCount: matches.length };
      }
    }

    // 6. Placeholder for inputs
    const placeholder = el.getAttribute('placeholder');
    if (placeholder) {
      const matches = resolveAll({ strategy: 'placeholder', value: placeholder });
      return { strategy: 'placeholder', value: placeholder, matchCount: matches.length };
    }

    // 7. Semantic class combination (filtering utility/random classes)
    const stableClasses = Array.from(el.classList || []).filter(
      (c) => c.length > 2 && !/^(hover:|focus:|active:|sm:|md:|lg:|xl:|css-|sc-|_[a-z0-9]{5,})/i.test(c)
    );
    if (stableClasses.length > 0) {
      const selector = `${tag}.${stableClasses.slice(0, 2).map(escapeCss).join('.')}`;
      const count = document.querySelectorAll(selector).length;
      return { strategy: 'css', value: selector, matchCount: count };
    }

    // 8. Scoped relative path (max depth 3, avoiding brittle full-document chains)
    const parts = [];
    let current = el;
    let depth = 0;
    while (current && current.nodeType === 1 && depth < 3 && current !== document.body) {
      let part = current.tagName.toLowerCase();
      if (current.id && !looksDynamicId(current.id)) {
        part = `#${escapeCss(current.id)}`;
        parts.unshift(part);
        break;
      }
      const cls = Array.from(current.classList || []).find((c) => c.length > 2 && !/\d{4,}/.test(c));
      if (cls) {
        part += `.${escapeCss(cls)}`;
      }
      parts.unshift(part);
      current = current.parentElement;
      depth++;
    }
    const cssPath = parts.join(' > ');
    return {
      strategy: 'css',
      value: cssPath,
      matchCount: document.querySelectorAll(cssPath).length,
    };
  }

  function getElementFingerprint(el, fallbackIndex = 0) {
    if (!el) return `idx_${fallbackIndex}`;
    const dataId =
      el.getAttribute('data-record-id') ||
      el.getAttribute('data-id') ||
      el.getAttribute('data-key') ||
      el.getAttribute('data-row-id') ||
      el.id;
    const href = el.getAttribute('href') || '';
    const text = normalizeText(el.innerText || el.textContent || el.value || '').slice(0, 60);
    const row = el.closest('tr, [role="row"], li, .record-row');
    const rowText = row ? normalizeText(row.innerText || '').slice(0, 80) : '';
    const raw = [dataId, href, text, rowText].filter(Boolean).join('|');
    return raw || `el_${el.tagName.toLowerCase()}_${fallbackIndex}`;
  }

  function describeElement(el) {
    if (!el) return null;
    const attrs = {};
    for (const attr of Array.from(el.attributes || [])) {
      if (['id', 'name', 'type', 'role', 'href', 'placeholder', 'aria-label'].includes(attr.name) || attr.name.startsWith('data-')) {
        attrs[attr.name] = attr.value;
      }
    }
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      classes: Array.from(el.classList || []).slice(0, 6),
      text: normalizeText(el.innerText || el.textContent || el.value || '').slice(0, 120),
      attributes: attrs,
      disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true'),
      visible: isVisible(el),
      fingerprint: getElementFingerprint(el),
    };
  }

  window.__CFSelectorEngine = {
    resolveAll,
    resolveOne,
    generateResilientSelector,
    getElementFingerprint,
    describeElement,
    isVisible,
    normalizeText,
  };
})();
