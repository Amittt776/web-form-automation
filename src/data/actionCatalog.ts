import { ActionType, SelectorStrategy, WorkflowAction } from '../types/automation';

export interface ActionCatalogItem {
  type: ActionType;
  label: string;
  category:
    | 'Interaction'
    | 'Text & Forms'
    | 'Waiting'
    | 'Navigation & Tabs'
    | 'Lists & Pagination'
    | 'Downloads'
    | 'Variables & Flow';
  description: string;
  requiresSelector: boolean;
  defaultConfig: Record<string, any>;
}

export const SELECTOR_STRATEGIES: Array<{ value: SelectorStrategy; label: string; placeholder: string }> = [
  { value: 'css', label: 'CSS Selector', placeholder: '.records-table button.view-record' },
  { value: 'xpath', label: 'XPath', placeholder: '//button[contains(text(), "Download")]' },
  { value: 'id', label: 'Element ID', placeholder: 'submit-application-btn' },
  { value: 'className', label: 'Class Name', placeholder: 'record-action-btn' },
  { value: 'buttonText', label: 'Button Text', placeholder: 'Open Record' },
  { value: 'linkText', label: 'Link Text', placeholder: 'Next Page' },
  { value: 'inputName', label: 'Input Name', placeholder: 'applicant_reference_no' },
  { value: 'placeholder', label: 'Placeholder', placeholder: 'Enter registration number' },
  { value: 'ariaLabel', label: 'ARIA Label', placeholder: 'Next page' },
  { value: 'dataAttr', label: 'Data Attribute', placeholder: 'data-action=open-record' },
  { value: 'attribute', label: 'Attribute Match', placeholder: 'title*=Download PDF' },
];

export const ACTION_CATALOG: ActionCatalogItem[] = [
  // Interaction
  {
    type: 'clickElement',
    label: 'Click Element',
    category: 'Interaction',
    description: 'Single or repeated clicks with delay, DOM/URL/success checks, and duplicate-click lock.',
    requiresSelector: true,
    defaultConfig: {
      clickCount: 1,
      repeatIndefinitely: false,
      delayBetweenClicksMs: 600,
      waitForSuccessMessage: false,
      successText: '',
      continueWithoutSuccess: false,
      afterClickWait: 'none',
      refreshAfterClick: false,
      closeTabAfterClick: false,
      stopAfterSuccesses: 0,
    },
  },
  {
    type: 'clickLink',
    label: 'Click Link',
    category: 'Interaction',
    description: 'Click an anchor link or navigation target using link text or selector.',
    requiresSelector: true,
    defaultConfig: { clickCount: 1, delayBetweenClicksMs: 400, afterClickWait: 'none' },
  },
  {
    type: 'doubleClick',
    label: 'Double Click',
    category: 'Interaction',
    description: 'Dispatch full double-click event sequence on an element.',
    requiresSelector: true,
    defaultConfig: { clickCount: 1, delayBetweenClicksMs: 400 },
  },
  {
    type: 'scrollToElement',
    label: 'Scroll to Element',
    category: 'Interaction',
    description: 'Smoothly scroll a target element into the center of the viewport.',
    requiresSelector: true,
    defaultConfig: {},
  },
  {
    type: 'scrollPage',
    label: 'Scroll Page',
    category: 'Interaction',
    description: 'Scroll the page down, up, or back to the top by a pixel amount.',
    requiresSelector: false,
    defaultConfig: { direction: 'down', scrollAmount: 600 },
  },

  // Text & Forms
  {
    type: 'typeText',
    label: 'Type Text',
    category: 'Text & Forms',
    description: 'Enter text or {{variables}} into inputs/textareas with native framework event dispatch.',
    requiresSelector: true,
    defaultConfig: { text: '', pasteMode: 'replace' },
  },
  {
    type: 'clearTextField',
    label: 'Clear Text Field',
    category: 'Text & Forms',
    description: 'Clear an input, textarea, or contenteditable field cleanly.',
    requiresSelector: true,
    defaultConfig: {},
  },
  {
    type: 'copyText',
    label: 'Copy Text',
    category: 'Text & Forms',
    description: 'Extract value or text content directly from DOM into a named variable.',
    requiresSelector: true,
    defaultConfig: {
      variableName: 'copied_text',
      persistGlobal: true,
      transform: { type: 'trim', find: '', replaceWith: '' },
    },
  },
  {
    type: 'pasteText',
    label: 'Paste Text',
    category: 'Text & Forms',
    description: 'Paste text or {{copied_text}} into inputs, textareas, or contenteditable fields.',
    requiresSelector: true,
    defaultConfig: { value: '{{copied_text}}', pasteMode: 'replace' },
  },

  // Waiting
  {
    type: 'wait',
    label: 'Wait',
    category: 'Waiting',
    description: 'Pause execution for a fixed number of seconds with a live waiting timer.',
    requiresSelector: false,
    defaultConfig: { seconds: 2 },
  },
  {
    type: 'waitForElement',
    label: 'Wait for Element',
    category: 'Waiting',
    description: 'Wait until a target element appears and becomes visible in the DOM.',
    requiresSelector: true,
    defaultConfig: { timeoutMs: 15000, unlimitedWait: false, onTimeout: 'pause' },
  },
  {
    type: 'waitForElementDisappear',
    label: 'Wait for Element to Disappear',
    category: 'Waiting',
    description: 'Wait until a loading spinner, overlay, or button disappears.',
    requiresSelector: true,
    defaultConfig: { timeoutMs: 15000, unlimitedWait: false, onTimeout: 'continue' },
  },
  {
    type: 'waitForText',
    label: 'Wait for Text',
    category: 'Waiting',
    description: 'Wait until specific text or confirmation message appears on the page.',
    requiresSelector: false,
    defaultConfig: { text: 'Saved successfully', timeoutMs: 15000, unlimitedWait: false, onTimeout: 'pause' },
  },
  {
    type: 'waitForUrlChange',
    label: 'Wait for URL Change',
    category: 'Waiting',
    description: 'Wait until the active tab URL navigates or updates.',
    requiresSelector: false,
    defaultConfig: { timeoutMs: 15000, unlimitedWait: false, onTimeout: 'pause' },
  },
  {
    type: 'waitForDomUpdate',
    label: 'Wait for DOM Update',
    category: 'Waiting',
    description: 'Wait for AJAX or dynamic DOM mutations inside the current document.',
    requiresSelector: false,
    defaultConfig: { timeoutMs: 10000, unlimitedWait: false, onTimeout: 'continue' },
  },

  // Navigation & Tabs
  {
    type: 'refreshPage',
    label: 'Refresh Page',
    category: 'Navigation & Tabs',
    description: 'Refresh the active tab and wait for full load completion.',
    requiresSelector: false,
    defaultConfig: { bypassCache: false, timeoutMs: 15000 },
  },
  {
    type: 'reloadPage',
    label: 'Reload Page',
    category: 'Navigation & Tabs',
    description: 'Hard-reload the active tab bypassing cached resources.',
    requiresSelector: false,
    defaultConfig: { bypassCache: true, timeoutMs: 15000 },
  },
  {
    type: 'navigateToUrl',
    label: 'Navigate to URL',
    category: 'Navigation & Tabs',
    description: 'Navigate the target tab to a URL (supports {{variables}}).',
    requiresSelector: false,
    defaultConfig: { url: 'https://portal.agency.gov/records', timeoutMs: 20000 },
  },
  {
    type: 'openNewTab',
    label: 'Open New Tab',
    category: 'Navigation & Tabs',
    description: 'Open an automation-owned child tab in background or foreground.',
    requiresSelector: false,
    defaultConfig: { url: 'https://portal.agency.gov/form', openInBackground: true, waitForLoad: true, switchToNewTab: false },
  },
  {
    type: 'closeAutomationTab',
    label: 'Close Automation Tab',
    category: 'Navigation & Tabs',
    description: 'Safely close the current automation-owned child tab and return to parent.',
    requiresSelector: false,
    defaultConfig: {},
  },
  {
    type: 'switchToParentTab',
    label: 'Switch to Parent Tab',
    category: 'Navigation & Tabs',
    description: 'Return focus and execution target to the session parent tab.',
    requiresSelector: false,
    defaultConfig: {},
  },

  // Downloads
  {
    type: 'downloadFile',
    label: 'Download File',
    category: 'Downloads',
    description: 'Trigger a file download via direct URL or by clicking a download button.',
    requiresSelector: true,
    defaultConfig: { url: '', filename: '' },
  },
  {
    type: 'waitForDownload',
    label: 'Wait for Download',
    category: 'Downloads',
    description: 'Monitor Chrome Downloads API until download starts or finishes completely.',
    requiresSelector: false,
    defaultConfig: { waitMode: 'complete', timeoutMs: 60000, closeTabAfterDownload: true },
  },

  // Lists & Pagination
  {
    type: 'processVerticalList',
    label: 'Process Vertical List',
    category: 'Lists & Pagination',
    description: 'Detect vertical buttons/links, track serial checkpoints, process child tabs & auto-paginate.',
    requiresSelector: true,
    defaultConfig: {
      selectionMode: 'all', // 'all' | 'selected' | 'range'
      selectedSerials: '',
      rangeStart: 1,
      rangeEnd: 20,
      resumeMode: 'resume', // 'resume' | 'restart' | 'fromSerial'
      startSerial: 1,
      skipCompleted: true,
      expectNewTab: true,
      newTabTimeoutMs: 10000,
      waitForDownload: true,
      closeChildTab: true,
      delayBetweenItemsMs: 800,
      onItemError: 'continue',
      enableAutoPagination: true,
      nextPageSelector: { strategy: 'css', value: '[data-action="next-page"]' },
      pagination: {
        maxPages: 10,
        unlimitedPages: false,
        delayBetweenPagesMs: 1200,
        waitMode: 'ajaxUpdate',
        stopWhenDisappears: true,
        stopWhenDisabled: true,
      },
    },
  },
  {
    type: 'clickNextPage',
    label: 'Click Next Page',
    category: 'Lists & Pagination',
    description: 'Advance pagination with duplicate-page fingerprint guard and disabled detection.',
    requiresSelector: true,
    defaultConfig: {
      maxPages: 10,
      unlimitedPages: false,
      delayBetweenPagesMs: 1200,
      waitMode: 'ajaxUpdate',
      expectedText: '',
      stopWhenDisappears: true,
      stopWhenDisabled: true,
      startFromPage: 1,
    },
  },

  // Variables & Flow
  {
    type: 'saveVariable',
    label: 'Save Variable',
    category: 'Variables & Flow',
    description: 'Store a static or templated value into a session or global variable with transforms.',
    requiresSelector: false,
    defaultConfig: {
      variableName: 'custom_variable',
      value: '',
      persistGlobal: false,
      transform: { type: 'trim', find: '', replaceWith: '' },
    },
  },
  {
    type: 'useVariable',
    label: 'Use Variable',
    category: 'Variables & Flow',
    description: 'Inject a saved variable into a form field or pass it to subsequent actions.',
    requiresSelector: true,
    defaultConfig: { variableName: 'copied_text', pasteMode: 'replace' },
  },
  {
    type: 'conditionalAction',
    label: 'Conditional Action',
    category: 'Variables & Flow',
    description: 'Branch execution based on element presence or variable comparison.',
    requiresSelector: false,
    defaultConfig: {
      conditionType: 'elementExists',
      leftOperand: '{{copied_text}}',
      rightOperand: '',
      thenActions: [],
      elseActions: [],
    },
  },
  {
    type: 'repeatAction',
    label: 'Repeat Action',
    category: 'Variables & Flow',
    description: 'Repeat a single configured operation N times or indefinitely.',
    requiresSelector: false,
    defaultConfig: { iterations: 5, repeatIndefinitely: false, delayMs: 800 },
  },
  {
    type: 'repeatActionSequence',
    label: 'Repeat Action Sequence',
    category: 'Variables & Flow',
    description: 'Loop a block of child actions across multiple iterations.',
    requiresSelector: false,
    defaultConfig: { iterations: 3, repeatIndefinitely: false, delayMs: 1000, actions: [] },
  },
  {
    type: 'pauseWorkflow',
    label: 'Pause Workflow',
    category: 'Variables & Flow',
    description: 'Pause execution cleanly for operator verification before continuing.',
    requiresSelector: false,
    defaultConfig: { reason: 'Manual review checkpoint reached.' },
  },
  {
    type: 'stopWorkflow',
    label: 'Stop Workflow',
    category: 'Variables & Flow',
    description: 'Stop only the current window session cleanly.',
    requiresSelector: false,
    defaultConfig: { reason: 'Workflow reached stop action.' },
  },
];

export function createActionFromCatalog(type: ActionType): WorkflowAction {
  const item = ACTION_CATALOG.find((a) => a.type === type) || ACTION_CATALOG[0];
  return {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: item.type,
    label: item.label,
    selector: item.requiresSelector
      ? { strategy: 'css', value: '', index: 0, onlyVisible: true }
      : undefined,
    config: JSON.parse(JSON.stringify(item.defaultConfig)),
    preWait: {
      mode: 'none',
      condition: 'fixedDelay',
      seconds: 1,
      timeoutMs: 15000,
      pollingIntervalMs: 350,
      onTimeout: 'pause',
    },
    postWait: {
      mode: 'none',
      condition: 'fixedDelay',
      seconds: 1,
      timeoutMs: 15000,
      pollingIntervalMs: 350,
      onTimeout: 'continue',
    },
    overlayConfig: {
      mode: 'MODE_A',
      selectors: ['.loading-overlay', '.spinner-backdrop', '[aria-busy="true"]'],
      maxWaitMs: 15000,
    },
    errorHandling: {
      maxRetries: 3,
      retryDelayMs: 1500,
      unlimitedRetries: false,
      defaultOnError: 'pause',
    },
  };
}
