import {
  AutomationSession,
  ExecutionHistoryRecord,
  ExecutionLogEntry,
  ExtensionSettings,
  WorkflowDefinition,
} from '../types/automation';

const DB_NAME = 'ChromeFlowLocalStore';
const DB_VERSION = 1;

const STORES = {
  HISTORY: 'execution_history',
  LOGS: 'execution_logs',
  CHECKPOINTS: 'checkpoints',
  KV: 'kv_store',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.HISTORY)) {
        db.createObjectStore(STORES.HISTORY, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.LOGS)) {
        const logs = db.createObjectStore(STORES.LOGS, { keyPath: 'id', autoIncrement: true });
        logs.createIndex('sessionId', 'sessionId', { unique: false });
        logs.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.CHECKPOINTS)) {
        db.createObjectStore(STORES.CHECKPOINTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.KV)) {
        db.createObjectStore(STORES.KV, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

async function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const row = await runTx<{ key: string; value: T } | undefined>(STORES.KV, 'readonly', (s) =>
    s.get(key)
  );
  return row ? row.value : null;
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  await runTx(STORES.KV, 'readwrite', (s) => s.put({ key, value }));
}

export async function saveWorkflowsLocal(workflows: WorkflowDefinition[]): Promise<void> {
  await kvSet('workflows', workflows);
}

export async function loadWorkflowsLocal(): Promise<WorkflowDefinition[] | null> {
  return kvGet<WorkflowDefinition[]>('workflows');
}

export async function saveSettingsLocal(settings: ExtensionSettings): Promise<void> {
  await kvSet('settings', settings);
}

export async function loadSettingsLocal(): Promise<ExtensionSettings | null> {
  return kvGet<ExtensionSettings>('settings');
}

export async function saveVariablesLocal(vars: Record<string, string>): Promise<void> {
  await kvSet('variables', vars);
}

export async function loadVariablesLocal(): Promise<Record<string, string> | null> {
  return kvGet<Record<string, string>>('variables');
}

export async function saveOriginsLocal(origins: string[]): Promise<void> {
  await kvSet('authorized_origins', origins);
}

export async function loadOriginsLocal(): Promise<string[] | null> {
  return kvGet<string[]>('authorized_origins');
}

export async function saveCheckpointLocal(session: AutomationSession): Promise<void> {
  await runTx(STORES.CHECKPOINTS, 'readwrite', (s) => s.put(session));
}

export async function loadCheckpointsLocal(): Promise<AutomationSession[]> {
  return (await runTx<AutomationSession[]>(STORES.CHECKPOINTS, 'readonly', (s) => s.getAll())) || [];
}

export async function deleteCheckpointLocal(sessionId: string): Promise<void> {
  await runTx(STORES.CHECKPOINTS, 'readwrite', (s) => s.delete(sessionId));
}

export async function appendLogLocal(entry: ExecutionLogEntry): Promise<ExecutionLogEntry> {
  const id = await runTx<IDBValidKey>(STORES.LOGS, 'readwrite', (s) => s.add(entry));
  return { ...entry, id: Number(id) };
}

export async function loadRecentLogsLocal(limit = 350): Promise<ExecutionLogEntry[]> {
  const all = (await runTx<ExecutionLogEntry[]>(STORES.LOGS, 'readonly', (s) => s.getAll())) || [];
  return all.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
}

export async function saveHistoryLocal(record: ExecutionHistoryRecord): Promise<void> {
  await runTx(STORES.HISTORY, 'readwrite', (s) => s.put(record));
}

export async function loadHistoryLocal(limit = 200): Promise<ExecutionHistoryRecord[]> {
  const all = (await runTx<ExecutionHistoryRecord[]>(STORES.HISTORY, 'readonly', (s) => s.getAll())) || [];
  return all.sort((a, b) => b.startedAt - a.startedAt).slice(0, limit);
}

export async function clearHistoryAndLogsLocal(): Promise<void> {
  await runTx(STORES.HISTORY, 'readwrite', (s) => s.clear());
  await runTx(STORES.LOGS, 'readwrite', (s) => s.clear());
}
