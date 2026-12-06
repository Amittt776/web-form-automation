# ChromeFlow Automation Manager (Manifest V3 Chrome Extension)

Centralized multi-window Chrome automation manager designed for repetitive administrative, government-office, records-processing, data-entry, vertical list, automatic pagination, and multi-tab download workflows.

---

## 1. Architecture Overview

```
extension/
├── manifest.json                 # Manifest V3 config with minimal + optional host permissions
├── assets/                       # Extension icons (16, 48, 128px PNG)
├── background/
│   ├── service-worker.js         # MV3 entry point, chrome.alarms heartbeat & recovery trigger
│   ├── window-manager.js         # Multi-window detection within the active Chrome profile
│   ├── tab-manager.js            # Parent-child tab tracking, safe close guard, scripting injection
│   ├── download-manager.js       # Chrome Downloads API initiation/progress/complete/interrupted tracker
│   ├── session-manager.js        # Strictly isolated per-window session state & checkpoints
│   └── message-router.js         # Dashboard <-> Service Worker <-> Content Script RPC router
├── content/
│   ├── selector-engine.js        # 11 selector strategies + resilient selector generator + fingerprints
│   ├── dom-observer.js           # MutationObserver + throttled wait conditions
│   ├── page-interactions.js      # Clicks, native form input dispatch, overlay modes A/B/C, CAPTCHA/OTP guard
│   ├── element-picker.js         # Visual hover inspector & selector capture overlay
│   └── content.js                # Content script message handler & selector highlight tester
├── engine/
│   ├── workflow-engine.js        # Step runner, retry policy, failure policy, CAPTCHA pause guard
│   ├── action-executor.js        # All 32 workflow actions including repeated click automation
│   ├── wait-engine.js            # Waiting conditions, live waiting timer, timeout policies
│   ├── list-processor.js         # Vertical button processor with serial checkpoints & child-tab pool
│   ├── pagination-engine.js      # Automatic pagination with duplicate-page fingerprint guard
│   ├── variable-manager.js       # {{variable}} substitution & string transforms across tabs/pages
│   └── recovery-engine.js        # MV3 service-worker restart checkpoint verification & safe recovery
├── storage/
│   ├── database.js               # IndexedDB stores (execution_history, checkpoints, logs, datasets)
│   └── settings.js               # chrome.storage.local settings, workflows, variables & permissions
└── dashboard/                    # Built centralized dashboard UI (output of npm run build:extension)
```

---

## 2. Build & Installation Instructions

### Prerequisites
- Node.js 18+
- Google Chrome 114+ (or Chromium / Edge supporting Manifest V3)

### Build the Extension Package
1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the dashboard into `extension/dashboard/`:
   ```bash
   npm run build:extension
   ```

### Load Unpacked via `chrome://extensions`
1. Open Google Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked**.
4. Select the `extension/` folder from this repository.
5. Pin **ChromeFlow Automation Manager** to the Chrome toolbar and click its icon to open the dedicated Centralized Dashboard tab.

### Grant Website Permissions (Security-First Model)
ChromeFlow uses `optional_host_permissions` instead of requesting `<all_urls>` upfront.
1. Open the Dashboard → **Settings** → **Website Permissions**.
2. Enter an authorized domain (for example `https://portal.agency.gov/*`) and click **Grant Access**.
3. Approve Chrome's native permission prompt.

> **Multi-Profile Note**: Chrome Extensions only see browser windows belonging to the current Chrome profile. Multiple windows within the same profile are fully supported; separate Chrome profiles require installing the extension in each profile separately.

---

## 3. Testing Instructions

1. **Multi-Window Isolation Test**:
   - Open two Chrome windows in the same profile.
   - Open the Dashboard → **Browser Windows** → verify both windows and all tabs appear.
   - Assign a workflow to Window 1 and another to Window 2, start both, then stop Window 1 and confirm Window 2 continues unaffected.
2. **Element Picker & Selector Test**:
   - Open **Workflow Builder**, add a **Click Element** or **Process Vertical List** action, choose a target window/tab, and click **Visual Picker**.
   - Hover over page elements to inspect tag/ID/class/match count, click to capture, then click **Test Selector** to flash live green numbered overlays on matching elements.
3. **Vertical List + Child Tab + Download + Pagination Test**:
   - Load the **Vertical List & Download Processor** template.
   - Configure the vertical list selector, child tab download wait, close child tab, and Next Page selector.
   - Start execution and watch **Live Monitor** update serial numbers, child tab counts, download status, progress bar, and timestamped execution logs.
4. **MV3 Service Worker Recovery Test**:
   - Pause or terminate the service worker in `chrome://extensions` while a session has saved checkpoints.
   - Re-open the Dashboard: the recovered session appears with its last confirmed page and button serial, ready for safe manual resume without re-running completed records.

---

## 4. Troubleshooting Guide

- **`PERMISSION_REQUIRED` error**: Add the site origin in **Settings → Website Permissions** and accept Chrome's permission prompt.
- **`RESTRICTED_PAGE` error**: Chrome prohibits content script injection on `chrome://`, `chrome-extension://`, and Chrome Web Store pages. Target an `http://` or `https://` tab.
- **Loading spinner blocks clicks**: Switch Loading Overlay Handling to **MODE A** (wait for overlay to disappear) or **MODE B** (DOM interaction mode) and add the site's spinner CSS selector in Settings.
- **CAPTCHA or OTP pauses workflow**: By design, ChromeFlow never bypasses security challenges. Complete the verification manually in the browser tab and click **Resume** in the Dashboard.
- **Child tab not closed**: ChromeFlow strictly refuses to close tabs not created/owned by the automation session.

---

## 5. Packaging & Distribution

### Chrome Web Store / Enterprise CRX Packaging
```bash
npm run build:extension
cd extension && zip -r ../chromeflow-automation-manager-v1.0.0.zip .
```

### Optional Future Electron Desktop Wrapper
To wrap the centralized controller as a standalone desktop app communicating with Chrome via Chrome DevTools Protocol (CDP) or Native Messaging:
1. Initialize an Electron shell (`electron`, `electron-builder`) loading `extension/dashboard/index.html`.
2. Register a Chrome Native Messaging host manifest (`com.chromeflow.host.json`) bridging the Electron main process to `background/service-worker.js` via `chrome.runtime.connectNative`.
3. Package installers using `electron-builder` for Windows (`.exe`/MSI), macOS (`.dmg`), and Linux (`.AppImage`).
