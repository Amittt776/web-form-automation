/**
 * IndexedDB storage layer for execution history, checkpoints, logs, and datasets.
 * Works inside both Manifest V3 Service Workers and extension dashboard pages.
 */

const DB_NAME = 'ChromeFlowAutomationDB';
const DB_VERSION = 1;

export const STORES = {
  HISTORY: 'execution_history',
  CHECKPOINTS: 'checkpoints',
  LOGS: 'execution_logs',
  DATASETS: 'datasets',
};

let dbPromise = null;

export function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORES.HISTORY)) {
        const historyStore = db.createObjectStore(STORES.HISTORY, { keyPath: 'id' });
        historyStore.createIndex('sessionId', 'sessionId', { unique: false });
        historyStore.createIndex('workflowId', 'workflowId', { unique: false });
        historyStore.createIndex('startedAt', 'startedAt', { unique: false });
        historyStore.createIndex('status', 'status', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.CHECKPOINTS)) {
        const cpStore = db.createObjectStore(STORES.CHECKPOINTS, { keyPath: 'sessionId' });
        cpStore.createIndex('windowId', 'windowId', { unique: false });
        cpStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.LOGS)) {
        const logStore = db.createObjectStore(STORES.LOGS, { keyPath: 'id', autoIncrement: true });
        logStore.createIndex('sessionId', 'sessionId', { unique: false });
        logStore.createIndex('windowId', 'windowId', { unique: false });
        logStore.createIndex('timestamp', 'timestamp', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.DATASETS)) {
        const dataStore = db.createObjectStore(STORES.DATASETS, { keyPath: 'key' });
        dataStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });

  return dbPromise;
}

async function runTx(storeName, mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = operation(store);

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCheckpoint(checkpoint) {
  const record = {
    ...checkpoint,
    updatedAt: Date.now(),
  };
  return runTx(STORES.CHECKPOINTS, 'readwrite', (store) => store.put(record));
}

export async function getCheckpoint(sessionId) {
  return runTx(STORES.CHECKPOINTS, 'readonly', (store) => store.get(sessionId));
}

export async function getAllCheckpoints() {
  return runTx(STORES.CHECKPOINTS, 'readonly', (store) => store.getAll());
}

export async function deleteCheckpoint(sessionId) {
  return runTx(STORES.CHECKPOINTS, 'readwrite', (store) => store.delete(sessionId));
}

export async function appendLog(entry) {
  const record = {
    sessionId: entry.sessionId,
    windowId: entry.windowId ?? null,
    tabId: entry.tabId ?? null,
    level: entry.level || 'info',
    message: entry.message,
    actionId: entry.actionId || null,
    timestamp: entry.timestamp || Date.now(),
  };
  return runTx(STORES.LOGS, 'readwrite', (store) => store.add(record));
}

export async function getLogsBySession(sessionId, limit = 500) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.LOGS, 'readonly');
    const store = tx.objectStore(STORES.LOGS);
    const index = store.index('sessionId');
    const req = index.getAll(IDBKeyRange.only(sessionId));
    req.onsuccess = () => {
      const results = req.result || [];
      resolve(results.slice(-limit));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getRecentLogs(limit = 500) {
  const all = await runTx(STORES.LOGS, 'readonly', (store) => store.getAll());
  return (all || []).sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
}

export async function pruneOldLogs(retentionDays = 14) {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.LOGS, 'readwrite');
    const store = tx.objectStore(STORES.LOGS);
    const index = store.index('timestamp');
    const range = IDBKeyRange.upperBound(cutoff);
    const cursorReq = index.openCursor(range);
    let deleted = 0;

    cursorReq.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        cursor.delete();
        deleted++;
        cursor.continue();
      } else {
        resolve(deleted);
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });
}

export async function saveExecutionHistory(record) {
  return runTx(STORES.HISTORY, 'readwrite', (store) => store.put(record));
}

export async function getExecutionHistory(limit = 200) {
  const all = await runTx(STORES.HISTORY, 'readonly', (store) => store.getAll());
  return (all || []).sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0)).slice(0, limit);
}

export async function clearExecutionHistory() {
  await runTx(STORES.HISTORY, 'readwrite', (store) => store.clear());
  await runTx(STORES.LOGS, 'readwrite', (store) => store.clear());
}

export async function saveDataset(key, data) {
  return runTx(STORES.DATASETS, 'readwrite', (store) =>
    store.put({ key, data, updatedAt: Date.now() })
  );
}

export async function getDataset(key) {
  const res = await runTx(STORES.DATASETS, 'readonly', (store) => store.get(key));
  return res ? res.data : null;
}
