export type NavSection =
  | 'dashboard'
  | 'builder'
  | 'monitor'
  | 'windows'
  | 'templates'
  | 'history'
  | 'variables'
  | 'settings';

export type SelectorStrategy =
  | 'css'
  | 'xpath'
  | 'id'
  | 'className'
  | 'buttonText'
  | 'linkText'
  | 'inputName'
  | 'placeholder'
  | 'ariaLabel'
  | 'dataAttr'
  | 'attribute';

export interface ElementSelector {
  strategy: SelectorStrategy;
  value: string;
  index?: number;
  exact?: boolean;
  onlyVisible?: boolean;
}

export type WaitCondition =
  | 'fixedDelay'
  | 'elementAppears'
  | 'elementDisappears'
  | 'elementEnabled'
  | 'textAppears'
  | 'urlChanges'
  | 'domChanges'
  | 'overlayDisappears'
  | 'downloadStarts'
  | 'downloadCompletes';

export type WaitMode = 'none' | 'fixedSeconds' | 'untilCondition' | 'indefinite' | 'withTimeout';

export type TimeoutPolicy = 'continue' | 'skip' | 'retry' | 'pause';

export type ErrorPolicy = 'retry' | 'skip' | 'wait_longer' | 'pause' | 'stop' | 'continue';

export type OverlayMode = 'MODE_A' | 'MODE_B' | 'MODE_C';

export interface WaitConfig {
  mode: WaitMode;
  condition: WaitCondition;
  seconds?: number;
  delayMs?: number;
  timeoutMs?: number;
  pollingIntervalMs?: number;
  unlimitedWait?: boolean;
  text?: string;
  selector?: ElementSelector;
  onTimeout: TimeoutPolicy;
}

export interface TransformConfig {
  type: 'none' | 'trim' | 'uppercase' | 'lowercase' | 'replace' | 'substring';
  find?: string;
  replaceWith?: string;
  start?: number;
  end?: number;
}

export type ActionType =
  | 'clickElement'
  | 'clickLink'
  | 'doubleClick'
  | 'typeText'
  | 'clearTextField'
  | 'copyText'
  | 'pasteText'
  | 'wait'
  | 'waitForElement'
  | 'waitForElementDisappear'
  | 'waitForText'
  | 'waitForUrlChange'
  | 'waitForDomUpdate'
  | 'scrollToElement'
  | 'scrollPage'
  | 'refreshPage'
  | 'reloadPage'
  | 'navigateToUrl'
  | 'openNewTab'
  | 'closeAutomationTab'
  | 'switchToParentTab'
  | 'downloadFile'
  | 'waitForDownload'
  | 'clickNextPage'
  | 'processVerticalList'
  | 'saveVariable'
  | 'useVariable'
  | 'conditionalAction'
  | 'repeatAction'
  | 'repeatActionSequence'
  | 'pauseWorkflow'
  | 'stopWorkflow';

export interface WorkflowAction {
  id: string;
  type: ActionType;
  label: string;
  selector?: ElementSelector;
  config: Record<string, any>;
  preWait?: WaitConfig;
  postWait?: WaitConfig;
  overlayConfig?: {
    mode: OverlayMode;
    selectors?: string[];
    maxWaitMs?: number;
  };
  errorHandling?: {
    maxRetries: number;
    retryDelayMs: number;
    unlimitedRetries: boolean;
    defaultOnError: ErrorPolicy;
  };
}

export interface BackgroundTabConfig {
  openInBackground: boolean;
  keepOriginalTabActive: boolean;
  processingMode: 'sequential' | 'concurrent';
  maxConcurrentTabs: number;
  waitForTabLoad: boolean;
  closeCompletedChildTabs: boolean;
  returnToParentTab: boolean;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  category: string;
  targetUrlPattern?: string;
  backgroundTabConfig: BackgroundTabConfig;
  initialVariables: Record<string, string>;
  actions: WorkflowAction[];
  createdAt: number;
  updatedAt: number;
}

export interface BrowserTabInfo {
  id: number;
  windowId: number;
  index: number;
  title: string;
  url: string;
  active: boolean;
  status: 'loading' | 'complete';
  openerTabId: number | null;
  automationOwned?: boolean;
}

export interface BrowserWindowInfo {
  id: number;
  label: string;
  focused: boolean;
  state: string;
  incognito: boolean;
  tabCount: number;
  tabs: BrowserTabInfo[];
}

export type SessionStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'stopped'
  | 'recovered';

export interface AutomationSession {
  id: string;
  workflowId: string;
  workflowName: string;
  windowId: number;
  mainTabId: number;
  activeTabId: number;
  mainTabTitle: string;
  mainTabUrl: string;
  childTabIds: number[];
  status: SessionStatus;
  currentActionIndex: number;
  currentActionLabel: string;
  totalActions: number;
  currentPage: number;
  totalPagesProcessed: number;
  currentButtonSerial: number;
  totalButtonsDetected: number;
  completedButtons: number;
  failedButtons: number;
  completedElementKeys: string[];
  waitState: {
    active: boolean;
    label: string;
    startedAt: number | null;
    timeoutMs: number;
  };
  downloadState: {
    activeCount: number;
    completedCount: number;
    lastFilename: string;
    status: 'idle' | 'initiated' | 'in_progress' | 'waiting' | 'complete' | 'interrupted';
  };
  variables: Record<string, string>;
  retryCounters: Record<string, number>;
  error: string | null;
  resumeMode: 'resume' | 'restart' | 'fromSerial';
  startedAt: number;
  updatedAt: number;
  completedAt: number | null;
  progressPercent: number;
}

export interface ExecutionLogEntry {
  id?: number;
  sessionId: string;
  windowId: number | null;
  tabId: number | null;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
  actionId?: string | null;
  timestamp: number;
}

export interface ExecutionHistoryRecord {
  id: string;
  sessionId: string;
  workflowId: string;
  workflowName: string;
  windowId: number;
  mainTabId: number;
  mainTabTitle: string;
  mainTabUrl: string;
  status: SessionStatus;
  pagesProcessed: number;
  buttonsCompleted: number;
  buttonsFailed: number;
  downloadsCompleted: number;
  error: string | null;
  startedAt: number;
  completedAt: number;
  durationMs: number;
}

export interface DownloadRecord {
  id: number;
  filename: string;
  url: string;
  state: 'initiated' | 'in_progress' | 'complete' | 'interrupted';
  bytesReceived: number;
  totalBytes: number;
  error: string | null;
  createdAt: number;
  completedAt: number | null;
}

export interface ExtensionSettings {
  defaultTimeoutMs: number;
  defaultPollingIntervalMs: number;
  unlimitedWaitEnabled: boolean;
  retryPolicy: {
    maxRetries: number;
    retryDelayMs: number;
    unlimitedRetries: boolean;
    defaultOnError: ErrorPolicy;
  };
  maxConcurrentTabs: number;
  backgroundTabBehavior: {
    openInBackground: boolean;
    keepOriginalTabActive: boolean;
    processingMode: 'sequential' | 'concurrent';
    waitForTabLoad: boolean;
    returnToParentTab: boolean;
  };
  defaultCloseAutomationTabs: boolean;
  downloadTimeoutMs: number;
  overlayHandling: {
    mode: OverlayMode;
    selectors: string[];
    maxWaitMs: number;
  };
  sessionRecovery: {
    enabled: boolean;
    autoResumeSafeSteps: boolean;
    checkpointIntervalSec: number;
  };
  logRetentionDays: number;
  theme: 'light' | 'dark';
}

export interface PickedElementResult {
  selector: ElementSelector & { matchCount?: number };
  element: {
    tag: string;
    id: string;
    classes: string[];
    text: string;
    attributes: Record<string, string>;
    disabled: boolean;
    visible: boolean;
    fingerprint: string;
  };
  pageUrl: string;
  pageTitle: string;
}
