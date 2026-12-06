/**
 * Download Manager: uses Chrome Downloads API to track initiation, progress,
 * completion, and interruption, cleanly linked to originating automation sessions.
 */

export class DownloadManager {
  constructor(onUpdateCallback) {
    this.onUpdate = onUpdateCallback || (() => {});
    this.downloads = new Map(); // downloadId -> DownloadRecord
    this.waiters = []; // Array<{ sessionId, mode: 'start'|'complete', resolve, reject, timer, startedAfter }>
    this.bindListeners();
  }

  bindListeners() {
    chrome.downloads.onCreated.addListener((item) => this.handleCreated(item));
    chrome.downloads.onChanged.addListener((delta) => this.handleChanged(delta));
  }

  handleCreated(item) {
    const record = {
      id: item.id,
      filename: item.filename || item.url?.split('/').pop() || `download-${item.id}`,
      url: item.url || '',
      state: 'initiated', // 'initiated' | 'in_progress' | 'complete' | 'interrupted'
      bytesReceived: item.bytesReceived || 0,
      totalBytes: item.totalBytes || -1,
      error: item.error || null,
      createdAt: Date.now(),
      completedAt: null,
    };
    this.downloads.set(item.id, record);
    this.onUpdate('download_initiated', record);

    // Resolve any "wait for download start" waiters
    this.resolveWaiters('start', record);
  }

  async handleChanged(delta) {
    let record = this.downloads.get(delta.id);
    if (!record) {
      const [item] = await chrome.downloads.search({ id: delta.id });
      record = {
        id: delta.id,
        filename: item?.filename || `download-${delta.id}`,
        url: item?.url || '',
        state: item?.state || 'in_progress',
        bytesReceived: item?.bytesReceived || 0,
        totalBytes: item?.totalBytes || -1,
        error: item?.error || null,
        createdAt: Date.now(),
        completedAt: null,
      };
      this.downloads.set(delta.id, record);
    }

    if (delta.filename?.current) {
      record.filename = delta.filename.current;
    }
    if (delta.state?.current) {
      record.state = delta.state.current;
    }
    if (delta.error?.current) {
      record.error = delta.error.current;
    }

    // Refresh progress bytes
    try {
      const [latest] = await chrome.downloads.search({ id: delta.id });
      if (latest) {
        record.bytesReceived = latest.bytesReceived || record.bytesReceived;
        record.totalBytes = latest.totalBytes ?? record.totalBytes;
        if (latest.filename) record.filename = latest.filename;
      }
    } catch {
      // Ignore transient query errors
    }

    if (record.state === 'complete') {
      record.completedAt = Date.now();
      this.onUpdate('download_complete', record);
      this.resolveWaiters('complete', record);
    } else if (record.state === 'interrupted') {
      this.onUpdate('download_interrupted', record);
      this.rejectWaiters(record);
    } else {
      this.onUpdate('download_progress', record);
    }
  }

  resolveWaiters(mode, record) {
    const remaining = [];
    for (const waiter of this.waiters) {
      const matchesTime = record.createdAt >= waiter.startedAfter - 1500;
      const matchesId = !waiter.downloadId || waiter.downloadId === record.id;
      if (waiter.mode === mode && matchesTime && matchesId) {
        clearTimeout(waiter.timer);
        waiter.resolve(record);
      } else {
        remaining.push(waiter);
      }
    }
    this.waiters = remaining;
  }

  rejectWaiters(record) {
    const remaining = [];
    for (const waiter of this.waiters) {
      const matchesTime = record.createdAt >= waiter.startedAfter - 1500;
      const matchesId = !waiter.downloadId || waiter.downloadId === record.id;
      if (matchesTime && matchesId) {
        clearTimeout(waiter.timer);
        waiter.reject(
          new Error(`DOWNLOAD_INTERRUPTED: ${record.filename} (${record.error || 'unknown error'})`)
        );
      } else {
        remaining.push(waiter);
      }
    }
    this.waiters = remaining;
  }

  async initiateDownload({ url, filename }) {
    const downloadId = await chrome.downloads.download({
      url,
      filename: filename || undefined,
      conflictAction: 'uniquify',
    });
    return downloadId;
  }

  waitForDownload({ sessionId, mode = 'complete', timeoutMs = 60000, downloadId = null }) {
    const startedAfter = Date.now();
    // Check if already completed immediately
    if (downloadId && this.downloads.has(downloadId)) {
      const existing = this.downloads.get(downloadId);
      if (mode === 'start') return Promise.resolve(existing);
      if (mode === 'complete' && existing.state === 'complete') return Promise.resolve(existing);
      if (existing.state === 'interrupted') {
        return Promise.reject(new Error(`DOWNLOAD_INTERRUPTED: ${existing.filename}`));
      }
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer);
        reject(new Error(`DOWNLOAD_TIMEOUT: Download did not ${mode} within ${timeoutMs}ms`));
      }, timeoutMs);

      this.waiters.push({
        sessionId,
        mode,
        downloadId,
        startedAfter,
        resolve,
        reject,
        timer,
      });
    });
  }

  getActiveDownloads() {
    return Array.from(this.downloads.values()).sort((a, b) => b.createdAt - a.createdAt);
  }
}
