/**
 * Variable Manager: resolves {{variable}} templates across tabs/pages and applies
 * string transformations (trim, uppercase, lowercase, replace, substring).
 */

import { getGlobalVariables, saveGlobalVariables } from '../storage/settings.js';

export function applyTransformation(rawValue, transform = {}) {
  let str = rawValue == null ? '' : String(rawValue);
  if (!transform || !transform.type || transform.type === 'none') return str;

  switch (transform.type) {
    case 'trim':
      return str.trim();
    case 'uppercase':
      return str.toUpperCase();
    case 'lowercase':
      return str.toLowerCase();
    case 'replace': {
      const find = String(transform.find ?? '');
      const replaceWith = String(transform.replaceWith ?? '');
      if (!find) return str;
      return str.split(find).join(replaceWith);
    }
    case 'substring': {
      const start = Number(transform.start ?? 0);
      const end = transform.end !== undefined && transform.end !== '' ? Number(transform.end) : undefined;
      return str.substring(start, end);
    }
    default:
      return str;
  }
}

export class VariableManager {
  async getMergedVariables(session) {
    const globalVars = await getGlobalVariables();
    return {
      ...globalVars,
      ...(session?.variables || {}),
      page_number: String(session?.currentPage ?? 1),
      button_serial: String(session?.currentButtonSerial ?? 0),
      record_number: String((session?.completedButtons ?? 0) + 1),
    };
  }

  async resolveTemplate(input, session) {
    if (typeof input !== 'string' || !input.includes('{{')) return input;
    const vars = await this.getMergedVariables(session);
    return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key) => {
      return vars[key] !== undefined ? String(vars[key]) : '';
    });
  }

  async setVariable(session, name, value, { persistGlobal = false, transform = null } = {}) {
    if (!name) return '';
    const finalVal = applyTransformation(value, transform);
    if (session) {
      session.variables[name] = finalVal;
    }
    if (persistGlobal) {
      const globals = await getGlobalVariables();
      globals[name] = finalVal;
      await saveGlobalVariables(globals);
    }
    return finalVal;
  }
}
