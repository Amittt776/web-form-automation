import { ElementSelector, PickedElementResult, TransformConfig } from '../types/automation';

export function applyTextTransform(raw: string, transform?: TransformConfig): string {
  let str = raw ?? '';
  if (!transform || transform.type === 'none') return str;
  switch (transform.type) {
    case 'trim':
      return str.trim();
    case 'uppercase':
      return str.toUpperCase();
    case 'lowercase':
      return str.toLowerCase();
    case 'replace':
      return transform.find ? str.split(transform.find).join(transform.replaceWith ?? '') : str;
    case 'substring': {
      const start = Number(transform.start ?? 0);
      const end = transform.end !== undefined ? Number(transform.end) : undefined;
      return str.substring(start, end);
    }
    default:
      return str;
  }
}

export function resolveTemplateString(
  input: string,
  variables: Record<string, string>,
  context?: { pageNumber?: number; buttonSerial?: number; recordNumber?: number }
): string {
  if (!input || !input.includes('{{')) return input;
  const merged: Record<string, string> = {
    ...variables,
    page_number: String(context?.pageNumber ?? 1),
    button_serial: String(context?.buttonSerial ?? 0),
    record_number: String(context?.recordNumber ?? 1),
  };
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_m, key) =>
    merged[key] !== undefined ? merged[key] : ''
  );
}

function normalizeText(str: string | null | undefined): string {
  return String(str || '').replace(/\s+/g, ' ').trim();
}

export function queryElementsInRoot(
  root: ParentNode,
  selector?: ElementSelector | null
): HTMLElement[] {
  if (!selector || !selector.value?.trim()) return [];
  const val = selector.value.trim();
  const strategy = selector.strategy || 'css';
  let results: HTMLElement[] = [];

  try {
    switch (strategy) {
      case 'css':
        results = Array.from(root.querySelectorAll<HTMLElement>(val));
        break;
      case 'xpath': {
        const doc = root instanceof Document ? root : document;
        const snap = doc.evaluate(
          val,
          root,
          null,
          XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
          null
        );
        for (let i = 0; i < snap.snapshotLength; i++) {
          const n = snap.snapshotItem(i);
          if (n instanceof HTMLElement) results.push(n);
        }
        break;
      }
      case 'id': {
        const id = val.replace(/^#/, '');
        const found = root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
        results = found ? [found] : [];
        break;
      }
      case 'className':
        results = Array.from(root.querySelectorAll<HTMLElement>(`.${CSS.escape(val.replace(/^\./, ''))}`));
        break;
      case 'buttonText': {
        const target = normalizeText(val).toLowerCase();
        results = Array.from(
          root.querySelectorAll<HTMLElement>('button, [role="button"], input[type="submit"], input[type="button"]')
        ).filter((el) => {
          const text = normalizeText(el.innerText || el.textContent || (el as HTMLInputElement).value).toLowerCase();
          return selector.exact ? text === target : text.includes(target);
        });
        break;
      }
      case 'linkText': {
        const target = normalizeText(val).toLowerCase();
        results = Array.from(root.querySelectorAll<HTMLElement>('a, [role="link"]')).filter((el) => {
          const text = normalizeText(el.innerText || el.textContent).toLowerCase();
          return selector.exact ? text === target : text.includes(target);
        });
        break;
      }
      case 'inputName':
        results = Array.from(root.querySelectorAll<HTMLElement>(`[name="${CSS.escape(val)}"]`));
        break;
      case 'placeholder':
        results = Array.from(root.querySelectorAll<HTMLElement>('[placeholder]')).filter((el) =>
          normalizeText(el.getAttribute('placeholder')).toLowerCase().includes(val.toLowerCase())
        );
        break;
      case 'ariaLabel':
        results = Array.from(root.querySelectorAll<HTMLElement>('[aria-label]')).filter((el) =>
          normalizeText(el.getAttribute('aria-label')).toLowerCase().includes(val.toLowerCase())
        );
        break;
      case 'dataAttr': {
        const eq = val.indexOf('=');
        if (eq > 0) {
          const key = val.slice(0, eq).trim();
          const v = val.slice(eq + 1).trim();
          const attr = key.startsWith('data-') ? key : `data-${key}`;
          results = Array.from(root.querySelectorAll<HTMLElement>(`[${attr}="${CSS.escape(v)}"]`));
        } else {
          const attr = val.startsWith('data-') ? val : `data-${val}`;
          results = Array.from(root.querySelectorAll<HTMLElement>(`[${attr}]`));
        }
        break;
      }
      case 'attribute': {
        const contains = val.indexOf('*=');
        const eq = val.indexOf('=');
        if (contains > 0) {
          results = Array.from(
            root.querySelectorAll<HTMLElement>(
              `[${val.slice(0, contains).trim()}*="${CSS.escape(val.slice(contains + 2).trim())}"]`
            )
          );
        } else if (eq > 0) {
          results = Array.from(
            root.querySelectorAll<HTMLElement>(
              `[${val.slice(0, eq).trim()}="${CSS.escape(val.slice(eq + 1).trim())}"]`
            )
          );
        } else {
          results = Array.from(root.querySelectorAll<HTMLElement>(`[${val}]`));
        }
        break;
      }
    }
  } catch {
    results = [];
  }

  return results;
}

export function generateSelectorForElement(
  el: HTMLElement,
  scopeRoot: ParentNode = document
): PickedElementResult {
  const tag = el.tagName.toLowerCase();
  const attrs: Record<string, string> = {};
  for (const attr of Array.from(el.attributes)) {
    if (
      ['id', 'name', 'type', 'role', 'href', 'placeholder', 'aria-label'].includes(attr.name) ||
      attr.name.startsWith('data-')
    ) {
      attrs[attr.name] = attr.value;
    }
  }

  let selector: ElementSelector & { matchCount?: number } = { strategy: 'css', value: tag, matchCount: 1 };

  if (el.getAttribute('data-action')) {
    const val = `data-action=${el.getAttribute('data-action')}`;
    selector = {
      strategy: 'dataAttr',
      value: val,
      matchCount: queryElementsInRoot(scopeRoot, { strategy: 'dataAttr', value: val }).length,
    };
  } else if (el.getAttribute('data-field')) {
    const val = `data-field=${el.getAttribute('data-field')}`;
    selector = {
      strategy: 'dataAttr',
      value: val,
      matchCount: queryElementsInRoot(scopeRoot, { strategy: 'dataAttr', value: val }).length,
    };
  } else if (el.id && !/^\d+$/.test(el.id)) {
    selector = {
      strategy: 'id',
      value: el.id,
      matchCount: queryElementsInRoot(scopeRoot, { strategy: 'id', value: el.id }).length,
    };
  } else if (el.getAttribute('name')) {
    const name = el.getAttribute('name')!;
    selector = {
      strategy: 'inputName',
      value: name,
      matchCount: queryElementsInRoot(scopeRoot, { strategy: 'inputName', value: name }).length,
    };
  } else if (el.getAttribute('aria-label')) {
    const aria = el.getAttribute('aria-label')!;
    selector = {
      strategy: 'ariaLabel',
      value: aria,
      matchCount: queryElementsInRoot(scopeRoot, { strategy: 'ariaLabel', value: aria }).length,
    };
  } else if (tag === 'button' && normalizeText(el.innerText)) {
    const txt = normalizeText(el.innerText);
    selector = {
      strategy: 'buttonText',
      value: txt,
      matchCount: queryElementsInRoot(scopeRoot, { strategy: 'buttonText', value: txt }).length,
    };
  } else {
    const cls = Array.from(el.classList).filter((c) => !c.includes(':') && c.length > 2).slice(0, 2);
    const css = cls.length ? `${tag}.${cls.join('.')}` : tag;
    selector = {
      strategy: 'css',
      value: css,
      matchCount: queryElementsInRoot(scopeRoot, { strategy: 'css', value: css }).length,
    };
  }

  return {
    selector,
    element: {
      tag,
      id: el.id || '',
      classes: Array.from(el.classList).slice(0, 6),
      text: normalizeText(el.innerText || el.textContent || (el as HTMLInputElement).value).slice(0, 100),
      attributes: attrs,
      disabled: Boolean((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true'),
      visible: true,
      fingerprint: el.getAttribute('data-record-id') || el.id || `${tag}:${normalizeText(el.innerText).slice(0, 40)}`,
    },
    pageUrl: window.location.href,
    pageTitle: document.title,
  };
}
