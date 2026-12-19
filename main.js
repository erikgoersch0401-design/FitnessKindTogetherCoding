const { app, BrowserWindow, ipcMain, dialog, shell, Notification } = require("electron");
const path = require("path");
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const http = require("http");
const { execFile, spawn } = require("child_process");

function logMainProcessError(tag, err) {
  try {
    const msg = err && err.stack ? err.stack : String(err || "Unbekannter Fehler");
    const logDir = app && typeof app.getPath === "function" ? app.getPath("userData") : os.tmpdir();
    const logFile = path.join(logDir, "main-error.log");
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] [${tag}] ${msg}\n`, "utf8");
  } catch (_) {}
}

process.on("uncaughtException", (err) => {
  logMainProcessError("uncaughtException", err);
});

process.on("unhandledRejection", (reason) => {
  logMainProcessError("unhandledRejection", reason);
});

function resolvePowerShellExe() {
  if (process.platform === "win32") {
    const sysRoot = process.env.SystemRoot || "C:\\Windows";
    const full = path.join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    try {
      if (fs.existsSync(full)) return full;
    } catch (_) {}
  }
  return "powershell.exe";
}

function safeSpawnDetached(cmd, args, opts = {}) {
  try {
    const child = spawn(cmd, args, opts);
    child.on("error", (err) => {
      logMainProcessError(`spawn:${cmd}`, err);
    });
    if (opts && opts.detached && typeof child.unref === "function") {
      try { child.unref(); } catch (_) {}
    }
    return { ok: true, child };
  } catch (err) {
    logMainProcessError(`spawn-sync:${cmd}`, err);
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

if (process.platform === "win32") {
  try {
    app.setAppUserModelId("de.fitnesskind.togethercoding.desktop");
  } catch (_) {}
}

const APP_STAND = "19.12.2026 00:02 Uhr MEZ";
const DEFAULT_OWNER = "erikgoersch0401-design";
const SELF_REPO_NAME = "FitnessKindTogetherCoding";

const SELF_APP_DEF = {
  id: SELF_REPO_NAME,
  name: "FitnessKind Together Coding",
  repo: SELF_REPO_NAME,
  branch: "main",
  kind: "together-coding",
  isSelfApp: true,
  restartHint: "UI-Updates werden sofort live ohne Neustart übernommen; nur bei Electron-Kern-Updates startet der Installer neu."
};

function isSelfAppTool(toolOrId) {
  if (!toolOrId) return false;
  if (typeof toolOrId === "string") {
    return toolOrId.trim().toLowerCase() === SELF_REPO_NAME.toLowerCase();
  }
  if (toolOrId.isSelfApp === true) return true;
  const candidate = String(toolOrId.id || toolOrId.repo || "").trim().toLowerCase();
  return candidate === SELF_REPO_NAME.toLowerCase();
}

// Nur die 4 verwalteten FitnessKind-Systeme — Together Coding erkennt sich selbst ueber SELF_APP_DEF und wird NICHT als separates System gelistet.
const MANAGED_TOOLS = [
  {
    id: "FitnessKindV6",
    name: "FitnessKind Android App (FitnessKindV6)",
    repo: "FitnessKindV6",
    branch: "master",
    kind: "android",
    restartHint: "Nach dem Update in Android Studio Gradle synchronisieren und die App neu bauen (Build -> Rebuild Project)."
  },
  {
    id: "WebToolFK",
    name: "FitnessKind Studiomanager & WebApp (WebToolFK)",
    repo: "WebToolFK",
    branch: "master",
    kind: "web",
    restartHint: "Nach dem Update im Browser Strg+F5 drücken. Bei Änderungen am Mail-Dienst den Mail-Dienst neu starten."
  },
  {
    id: "WebToolFKWindowsApp",
    name: "FitnessKind Studio Manager Windows App",
    repo: "WebToolFKWindowsApp",
    branch: "main",
    kind: "windows-electron",
    restartHint: "Nach dem Update die Windows-App vollständig schließen und neu starten (bei Setup-Änderung npm run build:win)."
  },
  {
    id: "WebAppFKWindowsApp",
    name: "FitnessKind Member App Windows App",
    repo: "WebAppFKWindowsApp",
    branch: "main",
    kind: "windows-electron",
    restartHint: "Nach dem Update die Member-App vollständig schließen und neu starten."
  }
];

let mainWindow = null;
let cachedConfig = null;
let cachedGhCheck = { at: 0, ok: false, message: "" };
const lastNotifiedCommits = new Map();

// Einmaliger Formatter (spart Windows-ICU-Overhead bei jedem Klick)
let berlinFormatter = null;
try {
  berlinFormatter = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
} catch (_) {
  berlinFormatter = null;
}

function formatBerlinNow(date = new Date()) {
  try {
    if (berlinFormatter) return berlinFormatter.format(date) + " Uhr (Europe/Berlin)";
  } catch (_) {}
  return date.toISOString();
}

function getConfigPath() {
  return path.join(app.getPath("userData"), "together-coding-config.json");
}

function getCloudConfigPath() {
  return path.join(app.getPath("userData"), "cloud-config.local.json");
}

function readLocalCloudConfig() {
  const pathsToCheck = [
    getCloudConfigPath(),
    path.join(app.getPath("userData"), "cloud-config.local.js"),
    path.join(__dirname, "renderer", "cloud-config.local.js")
  ];
  for (const p of pathsToCheck) {
    try {
      if (!fs.existsSync(p)) continue;
      const raw = fs.readFileSync(p, "utf8");
      if (p.endsWith(".json")) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.apiKey && parsed.projectId) return { exists: true, path: p, config: parsed };
      } else {
        const m = raw.match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]);
          if (parsed && parsed.apiKey && parsed.projectId) return { exists: true, path: p, config: parsed };
        }
      }
    } catch (_) {}
  }
  return { exists: false, path: "", config: null };
}

function readConfig() {
  if (cachedConfig) return cachedConfig;
  const defaultBase = path.join(os.homedir(), "FitnessKind-Projekte");
  const defaults = {
    githubOwner: DEFAULT_OWNER,
    workspaceRoot: defaultBase,
    checkIntervalMinutes: 10,
    windowsNotificationsEnabled: true,
    scanConsentGiven: false,
    approvedScanRoots: [],
    toolPaths: {
      androidStudio: "",
      git: "",
      node: "",
      repos: {}
    },
    packageStore: {
      provider: "local",
      localDir: path.join(defaultBase, "Paket-Speicher"),
      googleDriveFolderUrl: "",
      oneDriveFolderUrl: ""
    }
  };
  try {
    const p = getConfigPath();
    if (!fs.existsSync(p)) {
      cachedConfig = defaults;
      return defaults;
    }
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    cachedConfig = {
      ...defaults,
      ...raw,
      toolPaths: {
        ...defaults.toolPaths,
        ...(raw.toolPaths || {}),
        repos: { ...(raw.toolPaths?.repos || {}) }
      },
      packageStore: {
        ...defaults.packageStore,
        ...(raw.packageStore || {})
      }
    };
    return cachedConfig;
  } catch (_) {
    cachedConfig = defaults;
    return defaults;
  }
}

async function writeConfig(next) {
  const current = readConfig();
  const merged = {
    ...current,
    ...next,
    toolPaths: {
      ...current.toolPaths,
      ...(next.toolPaths || {}),
      repos: {
        ...(current.toolPaths.repos || {}),
        ...(next.toolPaths?.repos || {})
      }
    },
    packageStore: {
      ...current.packageStore,
      ...(next.packageStore || {})
    }
  };
  cachedConfig = merged;
  const cfgPath = getConfigPath();
  await fsp.mkdir(path.dirname(cfgPath), { recursive: true });
  await fsp.writeFile(cfgPath, JSON.stringify(merged, null, 2), "utf8");
  return merged;
}

// Non-blocking child process helper:
// - windowsHide: true (verhindert aufblitzende CMD-Fenster & Fokusverlust unter Windows!)
// - GIT_TERMINAL_PROMPT=0 / GH_PROMPT_DISABLED=1 (verhindert endlose Hänger bei Auth-Prompts!)
// - Kurze sinnvolle Timeouts (Standard 8s statt 60s)
function execAsync(cmd, args, opts = {}) {
  const timeout = Number(opts.timeout || 8000);
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GCM_INTERACTIVE: "never",
      GH_PROMPT_DISABLED: "1",
      ...(opts.env || {})
    };
    execFile(
      cmd,
      args,
      {
        timeout,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        ...opts,
        env
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err ? (err.code || 1) : 0,
          stdout: String(stdout || "").trim(),
          stderr: String(stderr || (err ? err.message : "")).trim()
        });
      }
    );
  });
}

function parseReadmeSummary(markdown) {
  const text = String(markdown || "");
  const goalMatches = text.match(/Goal erreicht[^\n]*/gi) || [];
  const goalLine = goalMatches.length ? goalMatches[goalMatches.length - 1].trim() : "";

  // 1) Bevorzugt aktuelles Banner oben: "Zuletzt am **18. Dezember 2026 um 18:45 Uhr (MEZ)**"
  const bannerMatch = text.match(/Zuletzt am\s+\*{0,2}([^*\n]+?(?:Uhr[^\n*]*)?)\*{0,2}\s+auf GitHub/i);
  // 2) Alle numerischen Zeitstempel (TT.MM.JJJJ ... HH:MM oder YYYY-MM-DD HH:MM) -> immer den LETZTEN (neuesten!) nehmen
  const numMatches = text.match(/(?:\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})(?:[^\n]{0,25}\d{2}:\d{2}(?:\s*Uhr(?:\s*MEZ)?)?)?/g) || [];
  const latestNumeric = numMatches.length ? numMatches[numMatches.length - 1].trim() : "";

  const headingMatch = text.match(/^#\s+(.+)$/m);
  return {
    title: headingMatch ? headingMatch[1].trim() : "",
    goalLine,
    hasGoalReached: goalMatches.length > 0,
    latestTimestamp: (bannerMatch && bannerMatch[1].trim()) || latestNumeric
  };
}

// Vollstaendig asynchrones Kopieren, damit die UI bei Backups/Paketen NIEMALS einfriert!
async function copyDirRecursiveAsync(src, dest, skipNames = new Set(["node_modules", ".git", "dist", "build"])) {
  await fsp.mkdir(dest, { recursive: true });
  const entries = await fsp.readdir(src, { withFileTypes: true });
  let counter = 0;
  for (const entry of entries) {
    if (skipNames.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursiveAsync(s, d, skipNames);
    } else if (entry.isFile()) {
      await fsp.copyFile(s, d);
    }
    counter += 1;
    if (counter % 25 === 0) {
      await new Promise((r) => setImmediate(r));
    }
  }
}

async function checkGhAuthCached(force = false) {
  const now = Date.now();
  if (!force && now - cachedGhCheck.at < 30000) {
    return cachedGhCheck;
  }
  const ghStatus = await execAsync("gh", ["auth", "status"], { timeout: 5000 });
  cachedGhCheck = {
    at: Date.now(),
    ok: ghStatus.ok,
    message: ghStatus.ok
      ? (ghStatus.stdout || ghStatus.stderr || "GitHub CLI angemeldet")
      : (ghStatus.stderr || "GitHub CLI (gh) nicht angemeldet — offizieller Login erforderlich.")
  };
  return cachedGhCheck;
}

// Single-Instance-Lock: Verhindert doppelte Instanzen und holt ein offenes Fenster sofort nach vorne!
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 660,
    show: false,
    backgroundColor: "#f8fafc",
    title: "FitnessKind Together Coding",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  let shown = false;
  const revealWindow = () => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    mainWindow.show();
    mainWindow.focus();
  };

  mainWindow.once("ready-to-show", revealWindow);
  setTimeout(revealWindow, 700);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(String(url || ""))) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadFile(resolveRendererIndexPath());
}

function getLiveRendererDir() {
  return path.join(app.getPath("userData"), "live-renderer");
}

function getSavedSessionPath() {
  return path.join(app.getPath("userData"), "session.local.json");
}

function getJustUpdatedPath() {
  return path.join(app.getPath("userData"), "last-update.local.json");
}

function readBundledBuildMeta() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, "build-meta.json"), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed;
  } catch (_) {}
  return { version: app.getVersion(), commit: "", shortCommit: "", builtAt: "" };
}

function readLiveRendererMeta() {
  try {
    const metaPath = path.join(getLiveRendererDir(), "meta.json");
    if (!fs.existsSync(metaPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    return parsed && parsed.commit ? parsed : null;
  } catch (_) {
    return null;
  }
}

function isLiveRendererValidForBundled(live, bundled) {
  if (!live || !live.commit || !live.updatedAtIso) return false;
  // Wenn ein neueres Setup (.exe) installiert wurde, hat es einen anderen baseBundledCommit oder neueres builtAt -> altes live-renderer verwerfen!
  if (bundled && bundled.commit && live.baseBundledCommit && live.baseBundledCommit !== bundled.commit) {
    return false;
  }
  if (bundled && bundled.builtAt && live.updatedAtIso < bundled.builtAt) {
    return false;
  }
  return true;
}

function resolveRendererIndexPath() {
  const bundled = readBundledBuildMeta();
  const live = readLiveRendererMeta();
  const liveDir = getLiveRendererDir();
  const liveIndex = path.join(liveDir, "index.html");
  const liveApp = path.join(liveDir, "app.js");
  const liveStyle = path.join(liveDir, "style.css");
  if (
    isLiveRendererValidForBundled(live, bundled) &&
    fs.existsSync(liveIndex) &&
    fs.existsSync(liveApp) &&
    fs.existsSync(liveStyle)
  ) {
    return liveIndex;
  }
  // Veralteten live-renderer sauber entfernen, damit ein neues .exe-Setup niemals ueberdeckt wird
  if (live && fs.existsSync(liveDir)) {
    try { fs.rmSync(liveDir, { recursive: true, force: true }); } catch (_) {}
  }
  return path.join(__dirname, "renderer", "index.html");
}

function readEffectiveBuildMeta() {
  const bundled = readBundledBuildMeta();
  const live = readLiveRendererMeta();
  if (isLiveRendererValidForBundled(live, bundled)) {
    return {
      version: bundled.version || app.getVersion(),
      commit: live.commit,
      shortCommit: live.commit.slice(0, 7),
      builtAt: live.updatedAtIso || bundled.builtAt || "",
      source: "live-renderer"
    };
  }
  return {
    version: bundled.version || app.getVersion(),
    commit: bundled.commit || "",
    shortCommit: bundled.shortCommit || (bundled.commit ? bundled.commit.slice(0, 7) : ""),
    builtAt: bundled.builtAt || "",
    source: "bundled"
  };
}

function emitToolUpdateProgress(toolId, payload) {
  if (!toolId) return;
  try {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send("tc:tool-update-progress", {
        toolId,
        percent: Math.max(0, Math.min(100, Number(payload?.percent || 0))),
        message: String(payload?.message || ""),
        error: Boolean(payload?.error),
        done: Boolean(payload?.done),
        updatedAt: formatBerlinNow()
      });
    }
  } catch (err) {
    logMainProcessError("emitToolUpdateProgress", err);
  }
}

function emitSelfUpdateProgress(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send("tc:self-update-progress", payload);
    }
  } catch (err) {
    logMainProcessError("emitSelfUpdateProgress", err);
  }
  emitToolUpdateProgress("FitnessKindTogetherCoding", payload);
}

function showWindowsNotification(opts = {}) {
  try {
    if (!Notification || !Notification.isSupported()) {
      return { ok: false, supported: false, error: "System-Benachrichtigungen werden auf diesem System nicht unterstützt." };
    }
    const title = String(opts.title || "FitnessKind Together Coding").trim();
    const body = String(opts.body || "").trim();
    const iconPath = path.join(__dirname, "build", "icon.png");
    const n = new Notification({
      title,
      body,
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
      silent: Boolean(opts.silent)
    });
    n.on("click", () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        if (opts.focusTab) {
          mainWindow.webContents.send("tc:focus-tab", String(opts.focusTab));
        }
      }
    });
    n.show();
    return { ok: true, supported: true, shownAt: formatBerlinNow() };
  } catch (err) {
    return { ok: false, supported: false, error: err && err.message ? err.message : String(err) };
  }
}

function maybeNotifyWindowsUpdates(toolsList, opts = {}) {
  const cfg = readConfig();
  if (cfg.windowsNotificationsEnabled === false && !opts.force) {
    return { notified: false, reason: "disabled" };
  }
  const list = Array.isArray(toolsList) ? toolsList : [];
  const outdated = list.filter((t) => t && t.updateAvailable && (t.remoteHead || t.remoteFullHead));

  // Erledigte Tools aus dem Deduplizierungs-Speicher entfernen, damit spaetere neue Commits wieder gemeldet werden
  const outdatedIds = new Set(outdated.map((t) => t.id));
  for (const id of Array.from(lastNotifiedCommits.keys())) {
    if (!outdatedIds.has(id)) lastNotifiedCommits.delete(id);
  }

  if (!outdated.length) {
    return { notified: false, reason: "all_up_to_date" };
  }

  const newlyFound = outdated.filter((t) => {
    const key = t.remoteFullHead || t.remoteHead || "";
    return Boolean(opts.force) || lastNotifiedCommits.get(t.id) !== key;
  });

  if (!newlyFound.length) {
    return { notified: false, reason: "already_notified" };
  }

  outdated.forEach((t) => {
    lastNotifiedCommits.set(t.id, t.remoteFullHead || t.remoteHead || "");
  });

  const summary = outdated.map((t) => `${t.repo} (${t.remoteHead || "neu"})`).join(", ");
  const title = outdated.length === 1
    ? `FitnessKind Update verfügbar: ${outdated[0].repo}`
    : `FitnessKind Updates verfügbar (${outdated.length})`;
  const body = `Aktuell neues Update für: ${summary}. Klicken zum Öffnen & Aktualisieren.`;
  const res = showWindowsNotification({ title, body, focusTab: "tools" });
  return { notified: Boolean(res.ok), count: outdated.length, tools: outdated.map((t) => t.repo), result: res };
}

app.whenReady().then(() => {
  if (!gotLock) return;
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (webToolPreviewServer) {
    try { webToolPreviewServer.close(); } catch (_) {}
    webToolPreviewServer = null;
  }
});

// ================= IPC HANDLERS =================

ipcMain.handle("tc:getEnv", async () => {
  const cfg = readConfig();
  const cloud = readLocalCloudConfig();
  const buildMeta = readEffectiveBuildMeta();
  let notificationsSupported = false;
  try { notificationsSupported = Boolean(Notification && Notification.isSupported()); } catch (_) {}
  return {
    isDesktop: true,
    appVersion: app.getVersion(),
    appStand: APP_STAND,
    currentCommit: buildMeta.shortCommit || "",
    currentFullCommit: buildMeta.commit || "",
    buildSource: buildMeta.source || "bundled",
    notificationsSupported,
    platform: process.platform,
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron,
    userDataDir: app.getPath("userData"),
    hasLocalCloudConfig: cloud.exists,
    localCloudConfig: cloud.config,
    selfApp: SELF_APP_DEF,
    managedTools: MANAGED_TOOLS.filter((t) => !isSelfAppTool(t)),
    config: cfg,
    checkedAt: formatBerlinNow()
  };
});

ipcMain.handle("tc:saveConfig", async (_ev, patch) => {
  const saved = await writeConfig(patch || {});
  return { ok: true, config: saved, savedAt: formatBerlinNow() };
});

ipcMain.handle("tc:pickFolder", async (_ev, title) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || "Ordner auswählen",
    properties: ["openDirectory", "createDirectory"]
  });
  if (res.canceled || !res.filePaths || !res.filePaths.length) {
    return { canceled: true, path: "" };
  }
  return { canceled: false, path: res.filePaths[0] };
});

function parseCloudConfigContent(raw, filePath) {
  const txt = String(raw || "");
  if (!txt.trim()) return null;
  let parsed = null;
  try {
    if (String(filePath || "").toLowerCase().endsWith(".json")) {
      parsed = JSON.parse(txt);
    } else {
      const m = txt.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          parsed = JSON.parse(m[0]);
        } catch (_) {
          // Fallback für JS-Objektliterale ohne doppelte Anführungszeichen bei Schlüsseln
          const extract = (key) => {
            const re = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`);
            const hit = m[0].match(re);
            return hit ? hit[1].trim() : "";
          };
          parsed = {
            apiKey: extract("apiKey"),
            projectId: extract("projectId"),
            authDomain: extract("authDomain"),
            storageBucket: extract("storageBucket"),
            messagingSenderId: extract("messagingSenderId"),
            appId: extract("appId")
          };
        }
      }
    }
  } catch (_) {
    parsed = null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const apiKey = String(parsed.apiKey || "").trim();
  const projectId = String(parsed.projectId || "").trim();
  if (!apiKey || !projectId) return null;
  if (/^(your_|placeholder|xxx|demo)/i.test(apiKey) || apiKey.length < 16) return null;
  return {
    apiKey,
    projectId,
    authDomain: String(parsed.authDomain || "").trim(),
    storageBucket: String(parsed.storageBucket || "").trim(),
    messagingSenderId: String(parsed.messagingSenderId || "").trim(),
    appId: String(parsed.appId || "").trim()
  };
}

function collectDefaultPcScanRoots(cfg) {
  const seen = new Set();
  const list = [];
  const addDir = (p, maxDepth = 3) => {
    const clean = String(p || "").trim();
    if (!clean) return;
    const norm = path.normalize(clean);
    const key = process.platform === "win32" ? norm.toLowerCase() : norm;
    if (seen.has(key)) return;
    try {
      if (fs.existsSync(norm) && fs.statSync(norm).isDirectory()) {
        seen.add(key);
        list.push({ dir: norm, maxDepth });
      }
    } catch (_) {}
  };

  const home = os.homedir();
  if (cfg?.workspaceRoot) addDir(cfg.workspaceRoot, 3);
  if (cfg?.packageStore?.localDir) addDir(cfg.packageStore.localDir, 2);
  if (Array.isArray(cfg?.approvedScanRoots)) {
    cfg.approvedScanRoots.forEach((r) => addDir(r, 3));
  }
  if (cfg?.toolPaths?.repos) {
    Object.values(cfg.toolPaths.repos).forEach((rp) => {
      if (rp) addDir(path.dirname(rp), 2);
    });
  }

  // Standard-Benutzerordner & Projektverzeichnisse
  [
    path.join(home, "FitnessKind-Projekte"),
    path.join(home, "FitnessKind"),
    path.join(home, "erikgoersch0401-design"),
    path.join(home, "Desktop"),
    path.join(home, "Documents"),
    path.join(home, "Dokumente"),
    path.join(home, "Downloads"),
    path.join(home, "Projects"),
    path.join(home, "Projekte"),
    path.join(home, "StudioProjects"),
    path.join(home, "AndroidStudioProjects"),
    path.join(home, "source", "repos"),
    path.join(home, "dev"),
    path.join(home, "GitHub"),
    home
  ].forEach((d, idx) => addDir(d, idx < 10 ? 3 : 2));

  // OneDrive & Google Drive lokale Sync-Ordner
  [
    process.env.OneDrive,
    process.env.OneDriveConsumer,
    process.env.OneDriveCommercial,
    path.join(home, "OneDrive"),
    path.join(home, "Google Drive"),
    path.join(home, "Meine Ablage"),
    "G:\\Meine Ablage",
    "G:\\My Drive"
  ].forEach((d) => addDir(d, 2));

  // AppData & Windows-Programme für Cloud-Configs & Tools
  const appData = process.env.APPDATA || "";
  const localAppData = process.env.LOCALAPPDATA || "";
  const progFiles = process.env.ProgramFiles || "";
  const progFiles86 = process.env["ProgramFiles(x86)"] || "";
  [
    app.getPath("userData"),
    appData && path.join(appData, "FitnessKind Studio Manager"),
    appData && path.join(appData, "FitnessKind Member App"),
    appData && path.join(appData, "FitnessKind Together Coding"),
    appData && path.join(appData, "FitnessKind WebTool"),
    appData && path.join(appData, "FitnessKind App"),
    localAppData && path.join(localAppData, "Programs"),
    localAppData && path.join(localAppData, "Android"),
    progFiles && path.join(progFiles, "Android"),
    progFiles && path.join(progFiles, "Git"),
    progFiles && path.join(progFiles, "nodejs"),
    progFiles86 && path.join(progFiles86, "Android")
  ].forEach((d) => addDir(d, 2));

  // Top-Level-Projektordner auf gängigen Windows-Laufwerken (flach & sicher ohne Systemordner)
  if (process.platform === "win32") {
    ["C:\\", "D:\\", "E:\\", "F:\\", "G:\\"].forEach((drv) => addDir(drv, 2));
  }
  return list;
}

const SKIP_SCAN_DIRS = new Set([
  "node_modules", ".git", "windows", "system32", "syswow64", "winsxs", "programdata",
  "perflogs", "$recycle.bin", "system volume information", "recovery", "msocache",
  "temp", "tmp", "cache", "caches", "code cache", "gpucache", "crashpad", "blob_storage",
  "appdata", ".gradle", ".m2", ".npm", ".cache", "build", "target", "out", "__pycache__",
  "venv", ".venv", "backups"
]);

function isRepoCheckoutQuality(dirPath, tool) {
  let score = 1;
  try {
    if (fs.existsSync(path.join(dirPath, ".git"))) score += 5;
    if (fs.existsSync(path.join(dirPath, "README.md"))) score += 2;
    if (tool.id === "fitnesskind-android" && (fs.existsSync(path.join(dirPath, "settings.gradle")) || fs.existsSync(path.join(dirPath, "settings.gradle.kts")))) score += 4;
    if (tool.id !== "fitnesskind-android" && (fs.existsSync(path.join(dirPath, "package.json")) || fs.existsSync(path.join(dirPath, "app", "index.html")))) score += 4;
    if (/backup|wiederhergestellt|paket-speicher/i.test(dirPath)) score -= 6;
  } catch (_) {}
  return score;
}

// EXPLICIT OPT-IN PC SEARCH ONLY — vollständig asynchron & präzise auch OHNE manuell hinzugefügte Ordner!
ipcMain.handle("tc:scanApprovedPaths", async (_ev, payload) => {
  const { consentConfirmed, approvedRoots, scope = "all", autoFullPc = true } = payload || {};
  if (consentConfirmed !== true) {
    return {
      ok: false,
      error: "PC-Suche wurde ohne ausdrückliche Freigabe abgelehnt. Bitte zuerst die Freigabe-Checkbox bestätigen."
    };
  }

  const cur = readConfig();
  const manualRoots = Array.isArray(approvedRoots)
    ? approvedRoots.map((r) => String(r || "").trim()).filter((r) => r && fs.existsSync(r))
    : [];

  const scanEntries = [];
  const seenEntries = new Set();
  const pushEntry = (dir, maxDepth) => {
    const norm = path.normalize(dir);
    const key = process.platform === "win32" ? norm.toLowerCase() : norm;
    if (seenEntries.has(key)) return;
    seenEntries.add(key);
    scanEntries.push({ dir: norm, maxDepth });
  };

  // Manuelle Ordner zuerst (höchste Priorität), danach automatisch alle Standard-PC-Orte
  manualRoots.forEach((r) => pushEntry(r, 3));
  if (autoFullPc || !manualRoots.length) {
    collectDefaultPcScanRoots(cur).forEach((entry) => pushEntry(entry.dir, entry.maxDepth));
  }

  if (!scanEntries.length) {
    return {
      ok: false,
      error: "Es wurden keine zugänglichen Verzeichnisse für die Suche gefunden."
    };
  }

  const wantPaths = scope === "all" || scope === "paths";
  const wantConnections = scope === "all" || scope === "connections";
  const wantPackages = scope === "all" || scope === "packages";

  const found = {
    scope,
    autoFullPc: Boolean(autoFullPc || !manualRoots.length),
    androidStudio: "",
    git: "",
    node: "",
    gh: "",
    githubOwner: "",
    workspaceRoot: "",
    repos: {},
    cloudConfig: null,
    cloudConfigSource: "",
    cloudConfigSources: [],
    packageStore: {
      localDir: "",
      googleDriveFolderUrl: "",
      oneDriveFolderUrl: "",
      discoveredPackagesCount: 0
    },
    scannedRootsCount: scanEntries.length,
    scannedDirsCount: 0,
    scannedRoots: scanEntries.slice(0, 25).map((e) => e.dir),
    checkedAt: formatBerlinNow()
  };

  // 1. CLI-Tools & Android Studio schnell erkennen
  if (wantPaths || wantConnections) {
    const whichCmd = process.platform === "win32" ? "where" : "which";
    const [gitRes, nodeRes, ghRes] = await Promise.all([
      execAsync(whichCmd, ["git"], { timeout: 4000 }),
      execAsync(whichCmd, ["node"], { timeout: 4000 }),
      execAsync(whichCmd, ["gh"], { timeout: 4000 })
    ]);
    if (gitRes.ok && gitRes.stdout) found.git = gitRes.stdout.split(/\r?\n/)[0].trim();
    if (nodeRes.ok && nodeRes.stdout) found.node = nodeRes.stdout.split(/\r?\n/)[0].trim();
    if (ghRes.ok && ghRes.stdout) found.gh = ghRes.stdout.split(/\r?\n/)[0].trim();

    if (!found.git && process.platform === "win32" && fs.existsSync("C:\\Program Files\\Git\\cmd\\git.exe")) {
      found.git = "C:\\Program Files\\Git\\cmd\\git.exe";
    }
    if (!found.node && process.platform === "win32" && fs.existsSync("C:\\Program Files\\nodejs\\node.exe")) {
      found.node = "C:\\Program Files\\nodejs\\node.exe";
    }
    const resolvedStudio = resolveAndroidStudioExe(cur);
    if (resolvedStudio) found.androidStudio = resolvedStudio;

    if (wantConnections && found.gh) {
      const ghUser = await execAsync("gh", ["api", "user", "--jq", ".login"], { timeout: 4000 });
      if (ghUser.ok && ghUser.stdout && /^[a-zA-Z0-9-]+$/.test(ghUser.stdout.trim())) {
        found.githubOwner = ghUser.stdout.trim();
      }
    }
  }

  // 2. Direkte Cloud-Config-Prüfung in AppData / Projekt-Standardpfaden
  const cloudCandidates = [];
  const considerCloudFile = (filePath) => {
    try {
      if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return;
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = parseCloudConfigContent(raw, filePath);
      if (!parsed) return;
      const stat = fs.statSync(filePath);
      const score = (parsed.projectId === "fitnessapp-c2e81" ? 100 : 10)
        + (parsed.appId ? 5 : 0)
        + (parsed.storageBucket ? 3 : 0);
      cloudCandidates.push({ config: parsed, source: filePath, score, mtimeMs: stat.mtimeMs || 0 });
    } catch (_) {}
  };

  if (wantConnections) {
    const appData = process.env.APPDATA || "";
    const directCloudDirs = [
      app.getPath("userData"),
      path.join(__dirname, "renderer"),
      appData && path.join(appData, "FitnessKind Studio Manager"),
      appData && path.join(appData, "FitnessKind Member App"),
      appData && path.join(appData, "FitnessKind Together Coding"),
      appData && path.join(appData, "FitnessKind WebTool"),
      appData && path.join(appData, "FitnessKind App")
    ].filter(Boolean);
    for (const d of directCloudDirs) {
      considerCloudFile(path.join(d, "cloud-config.local.json"));
      considerCloudFile(path.join(d, "cloud-config.local.js"));
    }
  }

  // 3. Direkte OneDrive- & Google-Drive-Sync-Erkennung für den Paket-Speicher
  if (wantPackages) {
    const home = os.homedir();
    const pickBestSubdir = (baseDir) => {
      if (!baseDir || !fs.existsSync(baseDir)) return "";
      const preferred = [
        path.join(baseDir, "FitnessKind-Pakete"),
        path.join(baseDir, "FitnessKind Pakete"),
        path.join(baseDir, "FitnessKind"),
        path.join(baseDir, "Paket-Speicher")
      ];
      for (const p of preferred) {
        try {
          if (fs.existsSync(p) && fs.statSync(p).isDirectory()) return p;
        } catch (_) {}
      }
      return baseDir;
    };

    const oneDriveBase = [
      process.env.OneDrive,
      process.env.OneDriveConsumer,
      process.env.OneDriveCommercial,
      path.join(home, "OneDrive")
    ].find((p) => p && fs.existsSync(p));
    if (oneDriveBase) {
      found.packageStore.oneDriveFolderUrl = pickBestSubdir(oneDriveBase);
    }

    const gDriveBase = [
      "G:\\Meine Ablage",
      "G:\\My Drive",
      path.join(home, "Google Drive"),
      path.join(home, "Meine Ablage")
    ].find((p) => p && fs.existsSync(p));
    if (gDriveBase) {
      found.packageStore.googleDriveFolderUrl = pickBestSubdir(gDriveBase);
    }
  }

  // 4. Kontrollierte, asynchrone Tiefensuche (ohne UI-Freeze, überspringt System-/Cache-Ordner)
  const repoNames = new Set(MANAGED_TOOLS.filter((t) => !isSelfAppTool(t)).map((t) => t.repo.toLowerCase()));
  const repoScores = {};
  const queue = scanEntries.map((e) => ({ dir: e.dir, depth: 0, maxDepth: e.maxDepth }));
  const visited = new Set();
  let scannedDirs = 0;
  let bestPkgDirScore = -1;
  const discoveredPkgFiles = new Set();

  while (queue.length > 0 && scannedDirs < 1200) {
    const { dir, depth, maxDepth } = queue.shift();
    const visitKey = process.platform === "win32" ? dir.toLowerCase() : dir;
    if (visited.has(visitKey) || depth > maxDepth) continue;
    visited.add(visitKey);
    scannedDirs += 1;

    let entries = [];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (_) {
      continue;
    }

    for (const ent of entries) {
      const nameLower = ent.name.toLowerCase();
      const full = path.join(dir, ent.name);

      if (ent.isFile()) {
        if (wantConnections && (nameLower === "cloud-config.local.json" || nameLower === "cloud-config.local.js" || nameLower === "firebase-applet-config.json")) {
          considerCloudFile(full);
        }
        if (wantPackages) {
          if (nameLower === "packages-manifest.json") {
            const score = 100;
            if (score > bestPkgDirScore) {
              bestPkgDirScore = score;
              found.packageStore.localDir = dir;
            }
          } else if (/(fitnesskind|webtoolfk|webappfk).*\.(exe|apk|zip)$/i.test(ent.name)) {
            discoveredPkgFiles.add(full);
          }
        }
        continue;
      }

      if (!ent.isDirectory()) continue;
      if (SKIP_SCAN_DIRS.has(nameLower) || nameLower.startsWith(".") || nameLower.startsWith("$")) continue;

      if (wantPaths && repoNames.has(nameLower)) {
        const tool = MANAGED_TOOLS.find((t) => !isSelfAppTool(t) && t.repo.toLowerCase() === nameLower);
        if (tool) {
          const score = isRepoCheckoutQuality(full, tool);
          if (!found.repos[tool.id] || score > (repoScores[tool.id] || -999)) {
            found.repos[tool.id] = full;
            repoScores[tool.id] = score;
          }
          // Auch direkt nach lokaler Cloud-Config in bekannten Repo-Unterordnern schauen
          if (wantConnections) {
            considerCloudFile(path.join(full, "app", "cloud-config.local.js"));
            considerCloudFile(path.join(full, "app", "cloud-config.local.json"));
            considerCloudFile(path.join(full, "renderer", "cloud-config.local.js"));
            considerCloudFile(path.join(full, "renderer", "cloud-config.local.json"));
          }
        }
      }

      if (wantPaths && !found.androidStudio && (nameLower.includes("android studio") || nameLower === "android-studio")) {
        const binWin = path.join(full, "bin", "studio64.exe");
        const binLin = path.join(full, "bin", "studio.sh");
        if (fs.existsSync(binWin)) found.androidStudio = binWin;
        else if (fs.existsSync(binLin)) found.androidStudio = binLin;
        else found.androidStudio = full;
      }

      if (wantPackages && (nameLower === "paket-speicher" || nameLower === "fitnesskind-pakete" || nameLower === "fitnesskind pakete" || nameLower === "packages")) {
        const score = nameLower.includes("paket") ? 50 : 20;
        if (score > bestPkgDirScore) {
          bestPkgDirScore = score;
          found.packageStore.localDir = full;
        }
      }

      if (depth < maxDepth) {
        queue.push({ dir: full, depth: depth + 1, maxDepth });
      }
    }

    if (scannedDirs % 25 === 0) {
      await new Promise((r) => setImmediate(r));
    }
  }

  found.scannedDirsCount = scannedDirs;

  // 5. Gemeinsamen Workspace-Ordner aus gefundenen Repos ableiten
  const repoPaths = Object.values(found.repos);
  if (repoPaths.length > 0) {
    const parentCounts = {};
    repoPaths.forEach((rp) => {
      const parent = path.dirname(rp);
      parentCounts[parent] = (parentCounts[parent] || 0) + 1;
    });
    const bestParent = Object.entries(parentCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (bestParent) found.workspaceRoot = bestParent;

    // GitHub-Owner aus git remote origin auslesen, falls noch nicht bekannt
    if (wantConnections && !found.githubOwner) {
      const rem = await execAsync("git", ["-C", repoPaths[0], "remote", "get-url", "origin"], { timeout: 3000 });
      if (rem.ok && rem.stdout) {
        const m = rem.stdout.match(/github\.com[:/]([^/]+)\//i);
        if (m && m[1]) found.githubOwner = m[1].trim();
      }
    }
  }

  // 6. Beste Cloud-Konfiguration auswählen (ohne jemals Roh-Schlüssel zu loggen)
  if (cloudCandidates.length > 0) {
    cloudCandidates.sort((a, b) => (b.score - a.score) || (b.mtimeMs - a.mtimeMs));
    found.cloudConfig = cloudCandidates[0].config;
    found.cloudConfigSource = cloudCandidates[0].source;
    found.cloudConfigSources = Array.from(new Set(cloudCandidates.map((c) => c.source))).slice(0, 8);
  }

  // 7. Paket-Speicher Fallback auf <workspaceRoot>/Paket-Speicher
  if (wantPackages) {
    if (!found.packageStore.localDir) {
      const baseWs = found.workspaceRoot || cur.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte");
      found.packageStore.localDir = path.join(baseWs, "Paket-Speicher");
    }
    found.packageStore.discoveredPackagesCount = discoveredPkgFiles.size;
  }

  // 8. Gefundene Werte sauber in die lokale Konfiguration übernehmen
  const configPatch = {
    scanConsentGiven: true
  };
  if (manualRoots.length > 0) {
    configPatch.approvedScanRoots = manualRoots;
  }
  if (wantPaths) {
    if (found.workspaceRoot) configPatch.workspaceRoot = found.workspaceRoot;
    configPatch.toolPaths = {
      androidStudio: found.androidStudio || cur.toolPaths.androidStudio,
      git: found.git || cur.toolPaths.git,
      node: found.node || cur.toolPaths.node,
      repos: { ...cur.toolPaths.repos, ...found.repos }
    };
  }
  if (wantConnections && found.githubOwner) {
    configPatch.githubOwner = found.githubOwner;
  }
  if (wantPackages) {
    configPatch.packageStore = {
      ...cur.packageStore,
      localDir: found.packageStore.localDir || cur.packageStore.localDir,
      googleDriveFolderUrl: cur.packageStore.googleDriveFolderUrl || found.packageStore.googleDriveFolderUrl,
      oneDriveFolderUrl: cur.packageStore.oneDriveFolderUrl || found.packageStore.oneDriveFolderUrl
    };
  }
  await writeConfig(configPatch);

  return { ok: true, found };
});

ipcMain.handle("tc:checkGitHubCli", async () => {
  // Parallel statt seriell (3x schneller!)
  const [gh, gitVer, nodeVer] = await Promise.all([
    checkGhAuthCached(true),
    execAsync("git", ["--version"], { timeout: 4000 }),
    execAsync("node", ["--version"], { timeout: 4000 })
  ]);
  return {
    checkedAt: formatBerlinNow(),
    ghAuthenticated: gh.ok,
    ghMessage: gh.message,
    gitVersion: gitVer.ok ? gitVer.stdout : "Git nicht gefunden",
    nodeVersion: nodeVer.ok ? nodeVer.stdout : "Node.js nicht gefunden"
  };
});

ipcMain.handle("tc:fetchRepoReadmes", async () => {
  const cfg = readConfig();
  const owner = cfg.githubOwner || DEFAULT_OWNER;
  const checkedAt = formatBerlinNow();

  // Einmal vorab pruefen, ob gh ueberhaupt verfuegbar/angemeldet ist
  const ghState = await checkGhAuthCached(false);

  // Alle verwalteten FitnessKind-Repos PARALLEL abfragen (Together Coding selbst wird ueber SELF_APP_DEF ausgeschlossen)
  const results = await Promise.all(
    MANAGED_TOOLS.filter((t) => !isSelfAppTool(t)).map(async (tool) => {
      const localPath = (cfg.toolPaths && cfg.toolPaths.repos && cfg.toolPaths.repos[tool.id])
        || path.join(cfg.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"), tool.repo);
      const localExists = fs.existsSync(localPath);
      let localHead = "";
      let localFullHead = "";
      let localDirty = false;
      let localReadme = null;

      const localTask = localExists
        ? (async () => {
            const [headRes, dirtyRes] = await Promise.all([
              execAsync("git", ["-C", localPath, "rev-parse", "HEAD"], { timeout: 4000 }),
              execAsync("git", ["-C", localPath, "status", "--porcelain"], { timeout: 5000 })
            ]);
            if (headRes.ok && headRes.stdout) {
              localFullHead = headRes.stdout.trim();
              localHead = localFullHead.slice(0, 7);
            }
            if (dirtyRes.ok) localDirty = dirtyRes.stdout.length > 0;
            const rPath = path.join(localPath, "README.md");
            try {
              const raw = await fsp.readFile(rPath, "utf8");
              localReadme = parseReadmeSummary(raw);
            } catch (_) {}
          })()
        : Promise.resolve();

      let remoteReadme = null;
      let remoteFullHead = "";
      let remoteHead = "";
      let remoteCommitMessage = "";
      let remoteError = "";
      const remoteSource = `GitHub ${owner}/${tool.repo} (${tool.branch})`;

      const remoteTask = ghState.ok
        ? (async () => {
            const [commitRes, readmeRes] = await Promise.all([
              execAsync(
                "gh",
                ["api", `repos/${owner}/${tool.repo}/commits/${tool.branch}`, "-H", "Cache-Control: no-cache"],
                { timeout: 8000 }
              ),
              execAsync(
                "gh",
                [
                  "api",
                  `repos/${owner}/${tool.repo}/readme?ref=${tool.branch}`,
                  "-H",
                  "Accept: application/vnd.github.raw+json",
                  "-H",
                  "Cache-Control: no-cache"
                ],
                { timeout: 8000 }
              )
            ]);
            if (commitRes.ok && commitRes.stdout) {
              try {
                const c = JSON.parse(commitRes.stdout);
                remoteFullHead = String(c.sha || "").trim();
                remoteHead = remoteFullHead.slice(0, 7);
                remoteCommitMessage = String(c.commit?.message || "").split("\n")[0].trim();
              } catch (_) {}
            }
            if (readmeRes.ok && readmeRes.stdout) {
              remoteReadme = parseReadmeSummary(readmeRes.stdout);
            } else if (!remoteFullHead) {
              remoteError = readmeRes.stderr || commitRes.stderr || "GitHub-Abruf fehlgeschlagen.";
            }
          })()
        : Promise.resolve().then(async () => {
            // Fallback ueber git ls-remote (echter Commit-SHA auch ohne gh CLI!)
            const ls = await execAsync(
              "git",
              ["ls-remote", `https://github.com/${owner}/${tool.repo}.git`, `refs/heads/${tool.branch}`],
              { timeout: 6000 }
            );
            if (ls.ok && ls.stdout) {
              remoteFullHead = ls.stdout.split(/\s+/)[0] || "";
              remoteHead = remoteFullHead.slice(0, 7);
            } else {
              remoteError = "Bereit — für GitHub-Live-Abruf einmalig 'gh auth login --web' ausführen.";
            }
          });

      await Promise.all([localTask, remoteTask]);

      // Fuer Together Coding selbst immer den tatsaechlich laufenden App-Stand (build-meta / live-renderer) als Wahrheit nutzen,
      // damit nach einem Live-Update ohne Neustart sofort 'aktuell' & 'Oeffnen' angezeigt wird!
      let effectiveLocalExists = localExists;
      let effectiveLocalHead = localHead;
      let effectiveLocalFullHead = localFullHead;
      if (tool.id === "FitnessKindTogetherCoding") {
        const selfMeta = readEffectiveBuildMeta();
        effectiveLocalExists = true;
        if (selfMeta && selfMeta.commit) {
          effectiveLocalFullHead = selfMeta.commit;
          effectiveLocalHead = selfMeta.shortCommit || selfMeta.commit.slice(0, 7);
        }
      }

      // Primaere Wahrheit: kryptographischer Git-Commit-SHA! Sekundaer: neuester README-Zeitstempel.
      const shaDiffers = Boolean(
        remoteFullHead &&
        (!effectiveLocalExists || !effectiveLocalFullHead || effectiveLocalFullHead !== remoteFullHead)
      );
      const readmeDiffers = tool.id === "FitnessKindTogetherCoding"
        ? false
        : Boolean(
            remoteReadme &&
            remoteReadme.latestTimestamp &&
            (!effectiveLocalExists || !localReadme || localReadme.latestTimestamp !== remoteReadme.latestTimestamp)
          );
      const updateAvailable = shaDiffers || readmeDiffers;
      const platformInfo = detectToolPlatformFromCode(localPath, tool);
      let androidStudioState = null;
      if (platformInfo.platformKey === "android_mobile" || platformInfo.isMobileOnly) {
        androidStudioState = await inspectAndroidStudioProjectWindow(localPath, tool, { focusIfFound: false });
      }

      return {
        ...tool,
        owner,
        localPath,
        localExists: effectiveLocalExists,
        localHead: effectiveLocalHead,
        localFullHead: effectiveLocalFullHead,
        localDirty,
        localReadme,
        remoteHead,
        remoteFullHead,
        remoteCommitMessage,
        remoteReadme,
        remoteSource,
        remoteError,
        updateAvailable,
        platformInfo,
        androidStudioState,
        checkedAt
      };
    })
  );

  const notificationInfo = maybeNotifyWindowsUpdates(results);
  return { ok: true, tools: results, checkedAt, notificationInfo };
});

function findWindowsAppExecutable(targetDir, tool) {
  const localAppData = process.env.LOCALAPPDATA || "";
  const progFiles = process.env.ProgramFiles || "";
  const progFiles86 = process.env["ProgramFiles(x86)"] || "";
  const isStudio = tool && tool.id === "WebToolFKWindowsApp";
  const isMember = tool && tool.id === "WebAppFKWindowsApp";

  const displayNames = isStudio
    ? ["FitnessKind Studio Manager", "FitnessKind WebTool"]
    : isMember
      ? ["FitnessKind Member App", "FitnessKind App"]
      : [tool && tool.name ? tool.name : ""].filter(Boolean);

  // Versuche zusaetzlich productName direkt aus package.json zu lesen (Code-basiert!)
  if (targetDir && fs.existsSync(path.join(targetDir, "package.json"))) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(targetDir, "package.json"), "utf8"));
      const prod = pkg && pkg.build && pkg.build.productName ? String(pkg.build.productName).trim() : "";
      if (prod && !displayNames.includes(prod)) displayNames.unshift(prod);
    } catch (_) {}
  }

  const exeCandidates = [];
  for (const name of displayNames) {
    if (!name) continue;
    if (localAppData) exeCandidates.push(path.join(localAppData, "Programs", name, `${name}.exe`));
    if (progFiles) exeCandidates.push(path.join(progFiles, name, `${name}.exe`));
    if (progFiles86) exeCandidates.push(path.join(progFiles86, name, `${name}.exe`));
    if (targetDir) exeCandidates.push(path.join(targetDir, "dist", "win-unpacked", `${name}.exe`));
  }

  const installedExe = exeCandidates.find((p) => {
    try { return Boolean(p && fs.existsSync(p)); } catch (_) { return false; }
  }) || "";

  let localElectronExe = "";
  if (targetDir) {
    const elecCandidates = process.platform === "win32"
      ? [path.join(targetDir, "node_modules", "electron", "dist", "electron.exe")]
      : [path.join(targetDir, "node_modules", "electron", "dist", "electron")];
    localElectronExe = elecCandidates.find((p) => {
      try { return Boolean(p && fs.existsSync(p)); } catch (_) { return false; }
    }) || "";
  }

  let rendererDir = "";
  let rendererEntry = "";
  if (targetDir) {
    const rDir = path.join(targetDir, "renderer");
    const preferredEntry = isMember ? "webapp.html" : "index.html";
    if (fs.existsSync(path.join(rDir, preferredEntry))) {
      rendererDir = rDir;
      rendererEntry = preferredEntry;
    } else if (fs.existsSync(path.join(rDir, "index.html"))) {
      rendererDir = rDir;
      rendererEntry = "index.html";
    } else if (fs.existsSync(path.join(rDir, "webapp.html"))) {
      rendererDir = rDir;
      rendererEntry = "webapp.html";
    }
  }

  return { installedExe, localElectronExe, rendererDir, rendererEntry };
}

function detectToolPlatformFromCode(targetDir, tool) {
  const dirExists = Boolean(targetDir && fs.existsSync(targetDir));
  if (dirExists) {
    // 1. Windows Desktop-App (Electron) im Code erkennen (package.json + electron + main.js)
    const pkgPath = path.join(targetDir, "package.json");
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
        const deps = Object.assign({}, pkg.dependencies || {}, pkg.devDependencies || {});
        const hasElectron = Boolean(deps.electron || deps["electron-builder"] || (pkg.build && pkg.build.win));
        const hasMainJs = fs.existsSync(path.join(targetDir, pkg.main || "main.js"));
        if (hasElectron && hasMainJs) {
          const exeInfo = findWindowsAppExecutable(targetDir, tool);
          return {
            platformKey: "windows_desktop",
            runnableOnWindows: true,
            isMobileOnly: false,
            platformLabel: exeInfo.installedExe
              ? "Windows Desktop-App (installierte .exe bereit)"
              : (exeInfo.localElectronExe
                ? "Windows Desktop-App (lokales Electron bereit)"
                : "Windows Desktop-App (Direktstart über Browser-Fallback bereit)"),
            platformBadge: "Windows-App",
            platformSource: "Code-Analyse (package.json / Electron)",
            openLabelHint: "Oeffnen",
            hasInstalledExe: Boolean(exeInfo.installedExe),
            hasLocalElectron: Boolean(exeInfo.localElectronExe)
          };
        }
      } catch (_) {}
    }

    // 2. Browser-WebApp im Code erkennen (app/index.html oder index.html)
    const webAppDir = fs.existsSync(path.join(targetDir, "app", "index.html"))
      ? path.join(targetDir, "app")
      : (fs.existsSync(path.join(targetDir, "index.html")) ? targetDir : "");
    if (webAppDir) {
      return {
        platformKey: "browser_web",
        runnableOnWindows: true,
        isMobileOnly: false,
        platformLabel: "Browser-Anwendung (direkt unter Windows im Browser startbar)",
        platformBadge: "Browser-App",
        platformSource: "Code-Analyse (HTML / WebApp)",
        openLabelHint: "Im Browser öffnen"
      };
    }

    // 3. Reine Android / Handy-App im Code erkennen (AndroidManifest.xml / build.gradle — ohne Windows/Browser-Entry)
    const hasAndroidManifest = fs.existsSync(path.join(targetDir, "app", "src", "main", "AndroidManifest.xml"));
    const hasAndroidGradle = fs.existsSync(path.join(targetDir, "app", "build.gradle.kts"))
      || fs.existsSync(path.join(targetDir, "app", "build.gradle"));
    if (hasAndroidManifest || hasAndroidGradle) {
      const releaseApk = path.join(targetDir, "app", "build", "outputs", "apk", "release", "app-release.apk");
      const debugApk = path.join(targetDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
      return {
        platformKey: "android_mobile",
        runnableOnWindows: false,
        isMobileOnly: true,
        platformLabel: "Handy-App (Android — Release-APK via GitHub / Android Studio)",
        platformBadge: "Nur Handy (Android)",
        platformSource: "Code-Analyse (AndroidManifest / Gradle)",
        openLabelHint: "In Android Studio öffnen",
        hasReleaseApk: fs.existsSync(releaseApk),
        releaseApkPath: fs.existsSync(releaseApk) ? releaseApk : "",
        hasDebugApk: fs.existsSync(debugApk),
        debugApkPath: fs.existsSync(debugApk) ? debugApk : ""
      };
    }
  }

  // Fallback solange der lokale Ordner noch nicht geklont wurde
  const kind = (tool && tool.kind) || "";
  if (kind === "android") {
    return {
      platformKey: "android_mobile",
      runnableOnWindows: false,
      isMobileOnly: true,
      platformLabel: "Handy-App (Android — nur Smartphone / Android Studio)",
      platformBadge: "Nur Handy (Android)",
      platformSource: "Projekt-Katalog",
      openLabelHint: "In Android Studio öffnen"
    };
  }
  if (kind === "windows-electron") {
    const exeInfo = findWindowsAppExecutable("", tool);
    return {
      platformKey: "windows_desktop",
      runnableOnWindows: true,
      isMobileOnly: false,
      platformLabel: exeInfo.installedExe ? "Windows Desktop-App (installierte .exe bereit)" : "Windows Desktop-App",
      platformBadge: "Windows-App",
      platformSource: "Projekt-Katalog",
      openLabelHint: "Oeffnen",
      hasInstalledExe: Boolean(exeInfo.installedExe)
    };
  }
  return {
    platformKey: "browser_web",
    runnableOnWindows: true,
    isMobileOnly: false,
    platformLabel: "Browser-Anwendung (direkt unter Windows im Browser startbar)",
    platformBadge: "Browser-App",
    platformSource: "Projekt-Katalog",
    openLabelHint: "Im Browser öffnen"
  };
}

const previewServersByRoot = new Map();

function ensureWebToolPreviewServer(appDir, entryFile = "index.html") {
  const absRoot = path.resolve(appDir);
  const safeEntry = String(entryFile || "index.html").replace(/^\/+/, "");
  return new Promise((resolve, reject) => {
    const existing = previewServersByRoot.get(absRoot);
    if (existing && existing.port > 0) {
      return resolve(`http://127.0.0.1:${existing.port}/${safeEntry}`);
    }
    const MIME = {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".svg": "image/svg+xml",
      ".ico": "image/x-icon",
      ".glb": "model/gltf-binary",
      ".mp3": "audio/mpeg",
      ".wav": "audio/wav",
      ".woff2": "font/woff2"
    };
    const srv = http.createServer((req, res) => {
      const clean = (req.url || "/").split("?")[0];
      const rel = clean === "/" ? safeEntry : clean.replace(/^\/+/, "");
      const filePath = path.resolve(absRoot, rel);
      if (!filePath.startsWith(absRoot)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          "Cache-Control": "no-store"
        });
        res.end(data);
      });
    });
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      previewServersByRoot.set(absRoot, { server: srv, port: addr.port });
      resolve(`http://127.0.0.1:${addr.port}/${safeEntry}`);
    });
  });
}

function resolveAndroidStudioExe(cfg) {
  const candidates = [];
  if (cfg && cfg.toolPaths && cfg.toolPaths.androidStudio) {
    const p = String(cfg.toolPaths.androidStudio).trim();
    if (p) {
      candidates.push(p);
      candidates.push(path.join(p, "bin", "studio64.exe"));
      candidates.push(path.join(p, "bin", "studio.sh"));
    }
  }
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || "";
    const progFiles = process.env.ProgramFiles || "C:\\Program Files";
    candidates.push(
      path.join(progFiles, "Android", "Android Studio", "bin", "studio64.exe"),
      path.join(localAppData, "Programs", "Android Studio", "bin", "studio64.exe"),
      path.join(progFiles, "Android", "Android Studio1", "bin", "studio64.exe")
    );
  }
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch (_) {}
  }
  return "";
}

function collectAndroidProjectMatchNames(targetDir, tool) {
  const names = new Set();
  const addClean = (val) => {
    const s = String(val || "").trim();
    if (s.length >= 3) names.add(s);
  };
  if (tool && tool.repo) addClean(tool.repo);
  if (targetDir) {
    addClean(path.basename(targetDir));
    try {
      const ideaNameFile = path.join(targetDir, ".idea", ".name");
      if (fs.existsSync(ideaNameFile)) {
        addClean(fs.readFileSync(ideaNameFile, "utf8").split(/\r?\n/)[0]);
      }
    } catch (_) {}
    for (const gradleName of ["settings.gradle.kts", "settings.gradle"]) {
      try {
        const gf = path.join(targetDir, gradleName);
        if (fs.existsSync(gf)) {
          const content = fs.readFileSync(gf, "utf8");
          const m = content.match(/rootProject\.name\s*=\s*["']([^"']+)["']/);
          if (m && m[1]) addClean(m[1]);
        }
      } catch (_) {}
    }
  }
  return Array.from(names);
}

function matchAndroidStudioTitleToProject(windowTitle, projectNames) {
  const title = String(windowTitle || "").trim();
  if (!title) return false;
  if (/^Welcome to Android Studio/i.test(title)) return false;
  for (const name of projectNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Android Studio Fenstertitel beginnen mit dem Projektnamen (z. B. "FitnessKindV6 – VitalwerteActivity.kt")
    // oder fuehren ihn in Klammern/nach Trennzeichen auf ("... [FitnessKindV6.app.main]").
    const startsWithProject = new RegExp(`^${escaped}(?:\\s|$|[-–—:\\[\\(])`, "i");
    const bracketOrSep = new RegExp(`[\\[\\(\\s–—-]${escaped}(?:[\\.\\]\\)\\s–—-]|$)`, "i");
    if (startsWithProject.test(title) || bracketOrSep.test(title)) {
      return true;
    }
  }
  return false;
}

async function inspectAndroidStudioProjectWindow(targetDir, tool, options = {}) {
  const focusIfFound = Boolean(options && options.focusIfFound);
  const projectNames = collectAndroidProjectMatchNames(targetDir, tool);
  const emptyState = {
    studioRunning: false,
    projectOpen: false,
    otherProjectsOpen: false,
    matchedTitle: "",
    otherTitles: [],
    broughtToFront: false,
    projectNames,
    checkedAt: formatBerlinNow()
  };

  if (process.platform !== "win32") {
    return emptyState;
  }

  // Liest ALLE sichtbaren Top-Level-Fenster aller studio64/studio-Prozesse per Win32 EnumWindows aus
  // (ein einzelner studio64.exe-Prozess kann mehrere Projekte gleichzeitig offen haben!).
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$procs = @(Get-Process -Name 'studio64','studio' -ErrorAction SilentlyContinue)
if ($procs.Count -eq 0) {
  Write-Output '{"studioRunning":false,"windows":[]}'
  exit 0
}
$pids = @($procs | ForEach-Object { [uint32]$_.Id })
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class FkStudioWinHelper {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  public class WinItem {
    public long hwnd;
    public uint pid;
    public string title;
  }

  public static List<WinItem> ListWindows(uint[] targetPids) {
    var set = new HashSet<uint>(targetPids);
    var res = new List<WinItem>();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (!set.Contains(pid)) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string t = sb.ToString().Trim();
      if (!string.IsNullOrEmpty(t)) {
        res.Add(new WinItem { hwnd = hWnd.ToInt64(), pid = pid, title = t });
      }
      return true;
    }, IntPtr.Zero);
    return res;
  }

  public static bool FocusWindow(long hwndVal) {
    IntPtr hWnd = new IntPtr(hwndVal);
    if (hWnd == IntPtr.Zero) return false;
    if (IsIconic(hWnd)) {
      ShowWindow(hWnd, 9); // SW_RESTORE
    } else {
      ShowWindow(hWnd, 5); // SW_SHOW
    }
    IntPtr fg = GetForegroundWindow();
    uint curThread = GetCurrentThreadId();
    uint fgPid = 0;
    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
    uint targetPid = 0;
    uint targetThread = GetWindowThreadProcessId(hWnd, out targetPid);
    bool attachedFg = false;
    bool attachedTarget = false;
    try {
      if (fgThread != 0 && fgThread != curThread) attachedFg = AttachThreadInput(curThread, fgThread, true);
      if (targetThread != 0 && targetThread != curThread) attachedTarget = AttachThreadInput(curThread, targetThread, true);
      keybd_event(0x12, 0, 0, UIntPtr.Zero);
      keybd_event(0x12, 0, 2, UIntPtr.Zero);
      BringWindowToTop(hWnd);
      return SetForegroundWindow(hWnd);
    } finally {
      if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
      if (attachedFg) AttachThreadInput(curThread, fgThread, false);
    }
  }
}
"@ -Language CSharp
$wins = @([FkStudioWinHelper]::ListWindows([uint32[]]$pids))
$payload = [ordered]@{
  studioRunning = $true
  windows = @($wins | ForEach-Object { [ordered]@{ hwnd = $_.hwnd; pid = $_.pid; title = $_.title } })
}
$payload | ConvertTo-Json -Depth 4 -Compress
`.trim();

  const encoded = Buffer.from(psScript, "utf16le").toString("base64");
  const probe = await execAsync(
    resolvePowerShellExe(),
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
    { timeout: 6000 }
  );
  if (!probe.ok || !probe.stdout) {
    return emptyState;
  }

  let parsed = null;
  try {
    const jsonStart = probe.stdout.indexOf("{");
    parsed = JSON.parse(jsonStart >= 0 ? probe.stdout.slice(jsonStart) : probe.stdout);
  } catch (_) {
    return emptyState;
  }

  if (!parsed || !parsed.studioRunning) {
    return emptyState;
  }

  const windows = Array.isArray(parsed.windows) ? parsed.windows : [];
  const matched = windows.find((w) => matchAndroidStudioTitleToProject(w.title, projectNames)) || null;
  const otherTitles = windows
    .filter((w) => !matched || w.hwnd !== matched.hwnd)
    .map((w) => String(w.title || "").trim())
    .filter((t) => t && !/^Welcome to Android Studio/i.test(t));

  let broughtToFront = false;
  if (matched && focusIfFound) {
    const hwndNum = Number(matched.hwnd || 0);
    if (hwndNum > 0) {
      const focusPs = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class FkFocusOnly {
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static bool Focus(long hwndVal) {
    IntPtr hWnd = new IntPtr(hwndVal);
    if (hWnd == IntPtr.Zero) return false;
    if (IsIconic(hWnd)) ShowWindow(hWnd, 9);
    else ShowWindow(hWnd, 5);
    IntPtr fg = GetForegroundWindow();
    uint curT = GetCurrentThreadId();
    uint fgPid = 0; uint fgT = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
    uint tgtPid = 0; uint tgtT = GetWindowThreadProcessId(hWnd, out tgtPid);
    bool a1 = false; bool a2 = false;
    try {
      if (fgT != 0 && fgT != curT) a1 = AttachThreadInput(curT, fgT, true);
      if (tgtT != 0 && tgtT != curT) a2 = AttachThreadInput(curT, tgtT, true);
      keybd_event(0x12, 0, 0, UIntPtr.Zero);
      keybd_event(0x12, 0, 2, UIntPtr.Zero);
      BringWindowToTop(hWnd);
      return SetForegroundWindow(hWnd);
    } finally {
      if (a2) AttachThreadInput(curT, tgtT, false);
      if (a1) AttachThreadInput(curT, fgT, false);
    }
  }
}
"@ -Language CSharp
if ([FkFocusOnly]::Focus(${hwndNum})) { Write-Output 'FOCUSED' } else { Write-Output 'NOT_FOCUSED' }
`.trim();
      const focusEnc = Buffer.from(focusPs, "utf16le").toString("base64");
      const focusRes = await execAsync(
        resolvePowerShellExe(),
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", focusEnc],
        { timeout: 5000 }
      );
      broughtToFront = Boolean(focusRes.ok && /FOCUSED/.test(focusRes.stdout || ""));
    }
  }

  return {
    studioRunning: true,
    projectOpen: Boolean(matched),
    otherProjectsOpen: otherTitles.length > 0,
    matchedTitle: matched ? String(matched.title || "").trim() : "",
    otherTitles,
    broughtToFront,
    projectNames,
    checkedAt: formatBerlinNow()
  };
}

function parseGitProgressLine(chunkText) {
  const txt = String(chunkText || "");
  const m = txt.match(/(Counting objects|Compressing objects|Receiving objects|Resolving deltas|Updating files):\s+(\d{1,3})%/i);
  if (!m) return null;
  const phase = m[1];
  const pct = Math.max(0, Math.min(100, Number(m[2])));
  return { phase, pct };
}

const activeDownloadProcesses = new Set();
let downloadAbortRequested = false;

function registerDownloadProcess(child) {
  if (!child) return;
  activeDownloadProcesses.add(child);
  const cleanup = () => activeDownloadProcesses.delete(child);
  child.once("close", cleanup);
  child.once("exit", cleanup);
  child.once("error", cleanup);
}

function abortAllActiveDownloads(reason = "Download abgebrochen.") {
  downloadAbortRequested = true;
  for (const child of Array.from(activeDownloadProcesses)) {
    try {
      if (process.platform === "win32" && child.pid) {
        safeSpawnDetached("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
    } catch (_) {}
  }
  activeDownloadProcesses.clear();
  return { ok: true, aborted: true, message: reason };
}

function getToolDir(cfg, tool) {
  const c = cfg || readConfig();
  return (c.toolPaths && c.toolPaths.repos && c.toolPaths.repos[tool.id])
    || path.join(c.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"), tool.repo);
}

function execAsyncCancellable(cmd, args, opts = {}) {
  const timeoutMs = Number((opts && opts.timeout) || 180000);
  return new Promise((resolve) => {
    if (downloadAbortRequested) {
      return resolve({ ok: false, aborted: true, code: -1, stdout: "", stderr: "Download wurde abgebrochen." });
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    let child = null;
    try {
      child = spawn(cmd, args, {
        cwd: opts && opts.cwd ? opts.cwd : undefined,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: "0",
          GCM_INTERACTIVE: "never",
          GH_PROMPT_DISABLED: "1",
          ...((opts && opts.env) || {})
        }
      });
      registerDownloadProcess(child);
    } catch (err) {
      return resolve({ ok: false, aborted: false, code: -1, stdout: "", stderr: err && err.message ? err.message : String(err) });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch (_) {}
    }, timeoutMs);

    if (child.stdout) child.stdout.on("data", (b) => { stdout += b.toString("utf8"); });
    if (child.stderr) child.stderr.on("data", (b) => { stderr += b.toString("utf8"); });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, aborted: downloadAbortRequested, code: -1, stdout: stdout.trim(), stderr: (err && err.message) || stderr.trim() });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const wasAborted = downloadAbortRequested;
      resolve({
        ok: !timedOut && !wasAborted && code === 0,
        aborted: wasAborted,
        code: typeof code === "number" ? code : -1,
        stdout: opts && opts.rawStdout ? stdout : stdout.trim(),
        stderr: wasAborted
          ? "Download wurde abgebrochen."
          : (timedOut ? "Zeitueberschreitung beim Download." : stderr.trim())
      });
    });
  });
}

function execGitWithProgress(args, opts, onProgress) {
  return new Promise((resolve) => {
    if (downloadAbortRequested) {
      return resolve({ ok: false, aborted: true, stdout: "", stderr: "Download wurde abgebrochen.", code: -1 });
    }
    const timeoutMs = (opts && opts.timeout) || 180000;
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    let child = null;
    try {
      child = spawn("git", args, {
        cwd: opts && opts.cwd ? opts.cwd : undefined,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: "0",
          GCM_INTERACTIVE: "never",
          GH_PROMPT_DISABLED: "1"
        }
      });
      registerDownloadProcess(child);
    } catch (err) {
      return resolve({ ok: false, aborted: false, stdout: "", stderr: err && err.message ? err.message : String(err), code: -1 });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch (_) {}
    }, timeoutMs);

    const handleChunk = (buf, isErr) => {
      const str = buf.toString("utf8");
      if (isErr) stderr += str; else stdout += str;
      if (typeof onProgress === "function") {
        const parts = str.split(/[\r\n]+/);
        for (const p of parts) {
          const parsed = parseGitProgressLine(p);
          if (parsed) onProgress(parsed);
        }
      }
    };
    if (child.stdout) child.stdout.on("data", (b) => handleChunk(b, false));
    if (child.stderr) child.stderr.on("data", (b) => handleChunk(b, true));
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, aborted: downloadAbortRequested, stdout: stdout.trim(), stderr: (err && err.message) || stderr.trim(), code: -1 });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const wasAborted = downloadAbortRequested;
      resolve({
        ok: !timedOut && !wasAborted && code === 0,
        aborted: wasAborted,
        stdout: stdout.trim(),
        stderr: wasAborted
          ? "Download wurde abgebrochen."
          : (timedOut ? "Zeitueberschreitung bei Git-Befehl." : stderr.trim()),
        code: typeof code === "number" ? code : -1
      });
    });
  });
}

async function syncWindowsAppLiveRenderer(tool, targetDir, headShort) {
  if (!tool || !targetDir || !fs.existsSync(targetDir)) return { synced: [] };
  const appDataBase = process.env.APPDATA || path.dirname(app.getPath("userData"));
  if (!appDataBase) return { synced: [] };

  const targets = [];
  if (tool.repo === "WebToolFKWindowsApp") {
    const src = path.join(targetDir, "renderer");
    if (fs.existsSync(path.join(src, "index.html"))) {
      targets.push({ src, dest: path.join(appDataBase, "FitnessKind Studio Manager", "live-renderer"), appName: "FitnessKind Studio Manager" });
    }
  } else if (tool.repo === "WebAppFKWindowsApp") {
    const src = path.join(targetDir, "renderer");
    if (fs.existsSync(path.join(src, "webapp.html"))) {
      targets.push({ src, dest: path.join(appDataBase, "FitnessKind Member App", "live-renderer"), appName: "FitnessKind Member App" });
    }
  } else if (tool.repo === "WebToolFK") {
    const src = path.join(targetDir, "app");
    if (fs.existsSync(path.join(src, "index.html"))) {
      targets.push({ src, dest: path.join(appDataBase, "FitnessKind Studio Manager", "live-renderer"), appName: "FitnessKind Studio Manager" });
    }
    if (fs.existsSync(path.join(src, "webapp.html"))) {
      targets.push({ src, dest: path.join(appDataBase, "FitnessKind Member App", "live-renderer"), appName: "FitnessKind Member App" });
    }
  }

  const synced = [];
  for (const t of targets) {
    try {
      await fsp.mkdir(t.dest, { recursive: true });
      const entries = await fsp.readdir(t.src, { withFileTypes: true });
      for (const ent of entries) {
        const lower = ent.name.toLowerCase();
        if (lower === "cloud-config.local.js" || lower === "cloud-config.local.json" || lower === "src" || lower === "build.gradle.kts" || lower === ".gitignore" || lower === "proguard-rules.pro") {
          continue;
        }
        const fromPath = path.join(t.src, ent.name);
        const toPath = path.join(t.dest, ent.name);
        if (ent.isDirectory()) {
          await copyDirRecursiveAsync(fromPath, toPath);
        } else if (ent.isFile()) {
          await fsp.copyFile(fromPath, toPath);
        }
      }
      await fsp.writeFile(
        path.join(t.dest, "live-meta.json"),
        JSON.stringify({
          sourceRepo: tool.repo,
          commit: headShort || "",
          syncedAt: formatBerlinNow(),
          syncedAtMs: Date.now()
        }, null, 2),
        "utf8"
      );
      synced.push(t.appName);
    } catch (err) {
      logMainProcessError(`sync-live-renderer:${t.appName}`, err);
    }
  }
  return { synced };
}

async function downloadOrUpdateToolCore(toolId, allowWithBackup, opts = {}) {
  downloadAbortRequested = false;
  const willLaunch = Boolean(opts && opts.willLaunch);
  if (isSelfAppTool(toolId)) {
    return {
      ok: false,
      aborted: true,
      error: "Together Coding ist die laufende Hauptanwendung selbst — bitte den Update-Button oben rechts verwenden."
    };
  }
  const tool = MANAGED_TOOLS.find((t) => t.id === toolId);
  if (!tool) return { ok: false, aborted: true, error: "Unbekanntes Tool." };

  const cfg = readConfig();
  const owner = cfg.githubOwner || DEFAULT_OWNER;
  const targetDir = getToolDir(cfg, tool);
  const repoUrl = `https://github.com/${owner}/${tool.repo}.git`;

  if (!fs.existsSync(targetDir)) {
    emitToolUpdateProgress(tool.id, { percent: 8, message: `Bereite Download für ${tool.repo} vor...` });
    await fsp.mkdir(path.dirname(targetDir), { recursive: true });
    let lastSentPct = 10;
    const cloneRes = await execGitWithProgress(
      ["clone", "--progress", "--branch", tool.branch, repoUrl, targetDir],
      { timeout: 180000 },
      ({ phase, pct }) => {
        const mapped = /Resolving|Updating/i.test(phase)
          ? Math.round(62 + (pct / 100) * 26)
          : Math.round(12 + (pct / 100) * 50);
        if (mapped > lastSentPct) {
          lastSentPct = mapped;
          emitToolUpdateProgress(tool.id, { percent: mapped, message: `Lade ${tool.repo} (${phase}: ${pct}%)...` });
        }
      }
    );
    if (!cloneRes.ok || cloneRes.aborted || downloadAbortRequested) {
      const reason = cloneRes.stderr || cloneRes.stdout || "Unbekannter Fehler";
      abortAllActiveDownloads(`Download wegen Fehler abgebrochen: ${reason}`);
      // Unvollständigen abgebrochenen Download-Ordner sauber entfernen
      try { await fsp.rm(targetDir, { recursive: true, force: true }); } catch (_) {}
      emitToolUpdateProgress(tool.id, { percent: 0, error: true, aborted: true, done: true, message: `Download wegen Fehler abgebrochen: ${reason}` });
      return {
        ok: false,
        aborted: true,
        error: `Download wegen Fehler abgebrochen: ${reason}`,
        restartHint: tool.restartHint
      };
    }
    emitToolUpdateProgress(tool.id, { percent: willLaunch ? 90 : 95, message: "Speichere lokalen Projektpfad & synce Desktop-UI..." });
    await writeConfig({ toolPaths: { repos: { [tool.id]: targetDir } } });
    const headClone = await execAsync("git", ["-C", targetDir, "rev-parse", "--short", "HEAD"], { timeout: 4000 });
    const headShort = headClone.ok ? headClone.stdout : "";
    const liveSync = await syncWindowsAppLiveRenderer(tool, targetDir, headShort);
    if (!willLaunch) {
      emitToolUpdateProgress(tool.id, { percent: 100, done: true, message: `Heruntergeladen${headShort ? " (" + headShort + ")" : ""}${liveSync.synced.length ? " · Desktop-App live synchronisiert" : ""}.` });
    }
    return {
      ok: true,
      action: "clone",
      targetDir,
      headShort,
      liveSyncedApps: liveSync.synced,
      output: cloneRes.stdout || "Repository erfolgreich heruntergeladen.",
      restartHint: tool.restartHint,
      completedAt: formatBerlinNow()
    };
  }

  emitToolUpdateProgress(tool.id, { percent: 10, message: "Prüfe lokale Änderungen (git status)..." });
  const statusRes = await execAsync("git", ["-C", targetDir, "status", "--porcelain"], { timeout: 8000 });
  const dirtyLines = statusRes.ok && statusRes.stdout ? statusRes.stdout.split(/\r?\n/).filter(Boolean) : [];
  if (dirtyLines.length > 0 && !allowWithBackup) {
    emitToolUpdateProgress(tool.id, {
      percent: 15,
      error: true,
      done: true,
      message: `${dirtyLines.length} ungesicherte lokale Änderungen — Backup-Bestätigung nötig.`
    });
    return {
      ok: false,
      needsBackupConfirmation: true,
      dirtyFiles: dirtyLines.slice(0, 20),
      targetDir,
      message: `Im lokalen Ordner liegen ${dirtyLines.length} ungesicherte Änderungen vor. Vor dem Update wird automatisch ein Backup erstellt, damit nichts verloren geht.`
    };
  }

  // Schneller Vergleich: wenn sauber und bereits exakt auf origin/<branch>, sofort ohne Backup-Kopie weiter!
  emitToolUpdateProgress(tool.id, { percent: 24, message: `Prüfe neuesten Stand auf GitHub (${tool.branch})...` });
  let lastFetchPct = 24;
  const fetchRes = await execGitWithProgress(
    ["-C", targetDir, "fetch", "--progress", "origin", tool.branch],
    { timeout: 30000 },
    ({ pct }) => {
      const mapped = Math.round(24 + (pct / 100) * 14);
      if (mapped > lastFetchPct) {
        lastFetchPct = mapped;
        emitToolUpdateProgress(tool.id, { percent: mapped, message: `Lade GitHub-Metadaten (${pct}%)...` });
      }
    }
  );
  if (!fetchRes.ok || fetchRes.aborted || downloadAbortRequested) {
    const reason = fetchRes.stderr || fetchRes.stdout || "GitHub-Fetch fehlgeschlagen.";
    abortAllActiveDownloads(`Download wegen Fehler abgebrochen: ${reason}`);
    emitToolUpdateProgress(tool.id, { percent: 0, error: true, aborted: true, done: true, message: `Download wegen Fehler abgebrochen: ${reason}` });
    return {
      ok: false,
      aborted: true,
      error: `Download wegen Fehler abgebrochen: ${reason}`,
      restartHint: tool.restartHint
    };
  }
  if (dirtyLines.length === 0 && fetchRes.ok) {
    const [localSha, remoteSha] = await Promise.all([
      execAsync("git", ["-C", targetDir, "rev-parse", "HEAD"], { timeout: 4000 }),
      execAsync("git", ["-C", targetDir, "rev-parse", `origin/${tool.branch}`], { timeout: 4000 })
    ]);
    if (localSha.ok && remoteSha.ok && localSha.stdout && localSha.stdout === remoteSha.stdout) {
      const shortSha = localSha.stdout.slice(0, 7);
      const liveSync = await syncWindowsAppLiveRenderer(tool, targetDir, shortSha);
      emitToolUpdateProgress(tool.id, {
        percent: willLaunch ? 90 : 100,
        done: !willLaunch,
        message: `Bereits auf dem neuesten Stand (${shortSha})${liveSync.synced.length ? " · Desktop-App synchronisiert" : ""}.`
      });
      return {
        ok: true,
        action: "already_up_to_date",
        targetDir,
        headShort: shortSha,
        liveSyncedApps: liveSync.synced,
        output: `Bereits auf dem neuesten Stand (${shortSha}).`,
        restartHint: tool.restartHint,
        completedAt: formatBerlinNow()
      };
    }
  }

  // Asynchrones Backup vor jedem echten Update
  emitToolUpdateProgress(tool.id, { percent: 45, message: "Erstelle automatisches Sicherheits-Backup..." });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const backupDir = path.join(cfg.workspaceRoot || path.dirname(targetDir), "backups", `${tool.repo}_${stamp}`);
  try {
    await copyDirRecursiveAsync(targetDir, backupDir);
  } catch (bkErr) {
    abortAllActiveDownloads(`Backup fehlgeschlagen: ${bkErr.message}`);
    emitToolUpdateProgress(tool.id, { percent: 0, error: true, aborted: true, done: true, message: "Download wegen Backup-Fehler abgebrochen." });
    return { ok: false, aborted: true, error: `Download wegen Backup-Fehler abgebrochen: ${bkErr.message}` };
  }

  if (dirtyLines.length > 0) {
    emitToolUpdateProgress(tool.id, { percent: 62, message: "Sichere lokale Änderungen im Git-Stash..." });
    await execAsync("git", ["-C", targetDir, "stash", "push", "-u", "-m", `TogetherCoding-AutoBackup-${stamp}`], { timeout: 15000 });
  }
  emitToolUpdateProgress(tool.id, { percent: 68, message: `Wechsle auf Branch ${tool.branch}...` });
  const checkoutRes = await execAsync("git", ["-C", targetDir, "checkout", tool.branch], { timeout: 15000 });
  if (!checkoutRes.ok || downloadAbortRequested) {
    const reason = checkoutRes.stderr || "Branch-Wechsel fehlgeschlagen.";
    abortAllActiveDownloads(`Download wegen Fehler abgebrochen: ${reason}`);
    emitToolUpdateProgress(tool.id, { percent: 0, error: true, aborted: true, done: true, message: `Download wegen Fehler abgebrochen (Backup gesichert): ${reason}` });
    return {
      ok: false,
      aborted: true,
      backupDir,
      error: `Download wegen Fehler abgebrochen (Backup liegt sicher unter ${backupDir}): ${reason}`,
      restartHint: tool.restartHint
    };
  }
  emitToolUpdateProgress(tool.id, { percent: 74, message: `Übernehme Updates von GitHub (${tool.branch})...` });
  let lastPullPct = 74;
  const pullRes = await execGitWithProgress(
    ["-C", targetDir, "pull", "--progress", "--ff-only", "origin", tool.branch],
    { timeout: 60000 },
    ({ phase, pct }) => {
      const mapped = Math.round(74 + (pct / 100) * 16);
      if (mapped > lastPullPct) {
        lastPullPct = mapped;
        emitToolUpdateProgress(tool.id, { percent: mapped, message: `Aktualisiere Dateien (${phase}: ${pct}%)...` });
      }
    }
  );

  if (!pullRes.ok || pullRes.aborted || downloadAbortRequested) {
    const reason = pullRes.stderr || pullRes.stdout || "Git-Pull fehlgeschlagen.";
    abortAllActiveDownloads(`Download wegen Fehler abgebrochen: ${reason}`);
    emitToolUpdateProgress(tool.id, { percent: 0, error: true, aborted: true, done: true, message: `Download wegen Fehler abgebrochen (Backup gesichert): ${reason}` });
    return {
      ok: false,
      aborted: true,
      backupDir,
      error: `Download wegen Fehler abgebrochen (Backup liegt sicher unter ${backupDir}): ${reason}`,
      restartHint: tool.restartHint
    };
  }

  const headAfter = await execAsync("git", ["-C", targetDir, "rev-parse", "--short", "HEAD"], { timeout: 4000 });
  const headShort = headAfter.ok ? headAfter.stdout : "";
  const liveSync = await syncWindowsAppLiveRenderer(tool, targetDir, headShort);
  emitToolUpdateProgress(tool.id, {
    percent: willLaunch ? 92 : 100,
    done: !willLaunch,
    message: `Aktualisiert${headShort ? " (" + headShort + ")" : ""}${liveSync.synced.length ? " · Desktop-App live synchronisiert" : ""}.`
  });
  return {
    ok: true,
    action: "update",
    targetDir,
    backupDir,
    headShort,
    liveSyncedApps: liveSync.synced,
    stashedLocalChanges: dirtyLines.length > 0,
    output: pullRes.stdout || "Repository erfolgreich aktualisiert.",
    restartHint: tool.restartHint,
    completedAt: formatBerlinNow()
  };
}

async function launchToolCore(tool, targetDir, cfg) {
  const platformInfo = detectToolPlatformFromCode(targetDir, tool);

  if (isSelfAppTool(tool)) {
    return {
      ok: true,
      launchMode: "self_running",
      launchTarget: targetDir,
      platformInfo,
      message: "FitnessKind Together Coding läuft bereits aktuell."
    };
  }

  // 1. Mobile-only (Android / Handy-App erkannt über AndroidManifest / Gradle)
  if (platformInfo.platformKey === "android_mobile" || platformInfo.isMobileOnly) {
    const studioExe = resolveAndroidStudioExe(cfg);
    const studioCheck = await inspectAndroidStudioProjectWindow(targetDir, tool, { focusIfFound: true });

    // Fall A: Genau DIESES Projekt ist bereits in Android Studio geöffnet -> NICHT doppelt starten, sondern Fenster aufploppen lassen!
    if (studioCheck.projectOpen) {
      return {
        ok: true,
        alreadyOpen: true,
        broughtToFront: studioCheck.broughtToFront,
        launchMode: "android_studio_focus",
        launchTarget: studioExe || targetDir,
        platformInfo,
        androidStudioState: studioCheck,
        message: studioCheck.broughtToFront
          ? `${tool.repo} ist bereits in Android Studio geöffnet (${studioCheck.matchedTitle}) — bestehendes Fenster wurde in den Vordergrund geholt (kein Doppelstart).`
          : `${tool.repo} ist bereits in Android Studio geöffnet (${studioCheck.matchedTitle}) — kein erneuter Start ausgeführt.`
      };
    }

    if (studioExe) {
      safeSpawnDetached(studioExe, [targetDir], { detached: true, stdio: "ignore", windowsHide: false });

      // Fall B: Android Studio läuft zwar, aber NUR mit anderen Projekten -> dieses Projekt gezielt darin öffnen
      if (studioCheck.studioRunning) {
        const otherPreview = studioCheck.otherTitles.slice(0, 2).join(", ");
        return {
          ok: true,
          alreadyOpen: false,
          otherProjectsOpen: true,
          launchMode: "android_studio_new_project",
          launchTarget: studioExe,
          platformInfo,
          androidStudioState: studioCheck,
          message: otherPreview
            ? `Android Studio war mit anderem Projekt geöffnet (${otherPreview}) — ${tool.repo} wird jetzt zusätzlich in Android Studio geöffnet.`
            : `Android Studio lief ohne ${tool.repo} — Projekt wird jetzt darin geöffnet.`
        };
      }

      // Fall C: Android Studio lief noch gar nicht -> regulär mit Projekt starten
      return {
        ok: true,
        alreadyOpen: false,
        otherProjectsOpen: false,
        launchMode: "android_studio",
        launchTarget: studioExe,
        platformInfo,
        androidStudioState: studioCheck,
        message: `Handy-App (Android) im Code erkannt — ${tool.repo} wird in Android Studio geöffnet.`
      };
    }
    const openTarget = platformInfo.hasDebugApk ? path.dirname(platformInfo.debugApkPath) : targetDir;
    await shell.openPath(openTarget);
    return {
      ok: true,
      launchMode: "mobile_only_folder",
      launchTarget: openTarget,
      platformInfo,
      androidStudioState: studioCheck,
      message: `Handy-App (Android) im Code erkannt — läuft nur auf Android-Smartphone oder im Emulator (Ordner geöffnet; für Direktstart Android Studio unter 'PC-Suche & Pfade' hinterlegen).`
    };
  }

  // 2. Browser-Anwendung (direkt im Standard-Browser ueber internen HTTP-Server — KEIN CMD-Fenster!)
  if (platformInfo.platformKey === "browser_web") {
    const appDir = fs.existsSync(path.join(targetDir, "app", "index.html"))
      ? path.join(targetDir, "app")
      : (fs.existsSync(path.join(targetDir, "index.html")) ? targetDir : "");
    if (appDir) {
      try {
        const url = await ensureWebToolPreviewServer(appDir, "index.html");
        await shell.openExternal(url);
        return {
          ok: true,
          launchMode: "local_browser_server",
          launchTarget: url,
          platformInfo,
          message: `${tool.name} direkt im Browser geöffnet (${url}) — ohne CMD.`
        };
      } catch (_) {
        const indexHtml = path.join(appDir, "index.html");
        await shell.openPath(indexHtml);
        return {
          ok: true,
          launchMode: "file_open",
          launchTarget: indexHtml,
          platformInfo,
          message: `${tool.name} direkt im Browser geöffnet (${indexHtml}).`
        };
      }
    }
    await shell.openPath(targetDir);
    return { ok: true, launchMode: "folder_fallback", launchTarget: targetDir, platformInfo, message: `Ordner geöffnet (${targetDir}).` };
  }

  // 3. Windows Desktop-App (Electron): KEIN CMD-Fenster! Direkt installierte .exe -> lokales electron.exe -> Browser-Fallback
  if (platformInfo.platformKey === "windows_desktop") {
    const exeInfo = findWindowsAppExecutable(targetDir, tool);

    if (exeInfo.installedExe) {
      safeSpawnDetached(exeInfo.installedExe, [], {
        cwd: path.dirname(exeInfo.installedExe),
        detached: true,
        stdio: "ignore",
        windowsHide: false
      });
      return {
        ok: true,
        launchMode: "installed_exe",
        launchTarget: exeInfo.installedExe,
        platformInfo,
        message: `${tool.name} direkt als Windows-Anwendung gestartet (ohne CMD).`
      };
    }

    if (exeInfo.localElectronExe && fs.existsSync(targetDir)) {
      safeSpawnDetached(exeInfo.localElectronExe, [targetDir], {
        cwd: targetDir,
        detached: true,
        stdio: "ignore",
        windowsHide: true
      });
      return {
        ok: true,
        launchMode: "local_electron_direct",
        launchTarget: exeInfo.localElectronExe,
        platformInfo,
        message: `${tool.name} direkt über lokales Electron gestartet (ohne CMD).`
      };
    }

    if (exeInfo.rendererDir && exeInfo.rendererEntry) {
      try {
        const url = await ensureWebToolPreviewServer(exeInfo.rendererDir, exeInfo.rendererEntry);
        await shell.openExternal(url);
        return {
          ok: true,
          launchMode: "windows_browser_fallback",
          launchTarget: url,
          platformInfo,
          message: `${tool.name} direkt im Browser gestartet (${url}) — installierte Windows-.exe wurde auf diesem PC noch nicht gefunden.`
        };
      } catch (_) {}
    }

    await shell.openPath(targetDir);
    return {
      ok: true,
      launchMode: "folder_fallback",
      launchTarget: targetDir,
      platformInfo,
      message: `Ordner geöffnet (${targetDir}) — bitte einmalig die Windows-Setup-.exe installieren.`
    };
  }

  await shell.openPath(targetDir);
  return { ok: true, launchMode: "folder_fallback", launchTarget: targetDir, platformInfo, message: `Ordner geöffnet (${targetDir}).` };
}

ipcMain.handle("tc:downloadOrUpdateTool", async (_ev, payload) => {
  const { toolId, allowWithBackup } = payload || {};
  return await downloadOrUpdateToolCore(toolId, allowWithBackup, { willLaunch: false });
});

ipcMain.handle("tc:updateAndOpenTool", async (_ev, payload) => {
  const { toolId, allowWithBackup } = payload || {};

  // Fuer Together Coding selbst direkt den In-App-Updater ausfuehren (wird nicht in MANAGED_TOOLS gelistet)
  if (isSelfAppTool(toolId)) {
    emitToolUpdateProgress(SELF_REPO_NAME, { percent: 25, message: "Prüfe neuesten Together-Coding-Stand..." });
    const check = await checkSelfUpdateCore({ forceFresh: true });
    if (check.ok && !check.hasUpdate) {
      emitToolUpdateProgress(SELF_REPO_NAME, { percent: 100, done: true, message: `Bereits aktuell (${check.remoteShortCommit}).` });
      return {
        ok: true,
        action: "already_up_to_date",
        launched: true,
        launchMessage: `FitnessKind Together Coding ist bereits auf dem neuesten Stand (${check.remoteShortCommit}).`,
        completedAt: formatBerlinNow()
      };
    }
    emitToolUpdateProgress(SELF_REPO_NAME, { percent: 50, message: "Update gefunden — öffne Update-Dialog..." });
    return {
      ok: true,
      triggerSelfUpdate: true,
      selfUpdateCheck: check,
      completedAt: formatBerlinNow()
    };
  }

  const tool = MANAGED_TOOLS.find((t) => t.id === toolId);
  if (!tool) return { ok: false, error: "Unbekanntes Tool." };

  const updateRes = await downloadOrUpdateToolCore(toolId, allowWithBackup, { willLaunch: true });
  if (!updateRes || !updateRes.ok) {
    return updateRes;
  }

  emitToolUpdateProgress(tool.id, { percent: 95, message: `Starte ${tool.repo}...` });
  const cfg = readConfig();
  const launchRes = await launchToolCore(tool, updateRes.targetDir, cfg);
  emitToolUpdateProgress(tool.id, { percent: 100, done: true, message: launchRes?.message || `${tool.repo} gestartet.` });
  return {
    ...updateRes,
    launched: Boolean(launchRes && launchRes.ok),
    launchMode: launchRes?.launchMode || "",
    launchTarget: launchRes?.launchTarget || "",
    launchMessage: launchRes?.message || `${tool.name} gestartet.`,
    completedAt: formatBerlinNow()
  };
});

ipcMain.handle("tc:packageStoreAction", async (_ev, payload) => {
  const { action, toolId, packageId, authorName } = payload || {};
  const cfg = readConfig();
  const storeDir = (cfg.packageStore && cfg.packageStore.localDir)
    || path.join(cfg.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"), "Paket-Speicher");
  await fsp.mkdir(storeDir, { recursive: true });
  const manifestPath = path.join(storeDir, "packages-manifest.json");

  const readManifest = async () => {
    try {
      const raw = await fsp.readFile(manifestPath, "utf8");
      return JSON.parse(raw);
    } catch (_) {
      return [];
    }
  };
  const writeManifest = async (list) => {
    await fsp.writeFile(manifestPath, JSON.stringify(list, null, 2), "utf8");
  };

  if (action === "list") {
    return {
      ok: true,
      storeDir,
      packages: await readManifest(),
      checkedAt: formatBerlinNow()
    };
  }

  if (action === "upload") {
    const tool = MANAGED_TOOLS.find((t) => t.id === toolId);
    if (!tool) return { ok: false, error: "Bitte ein gültiges Tool zum Verpacken auswählen." };
    const srcDir = (cfg.toolPaths && cfg.toolPaths.repos && cfg.toolPaths.repos[tool.id])
      || path.join(cfg.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"), tool.repo);
    if (!fs.existsSync(srcDir)) {
      return { ok: false, error: `Lokaler Ordner für ${tool.repo} nicht gefunden: ${srcDir}` };
    }
    const id = `pkg_${tool.repo}_${Date.now()}`;
    const destDir = path.join(storeDir, id);
    await copyDirRecursiveAsync(srcDir, destDir);
    const list = await readManifest();
    const entry = {
      id,
      toolId: tool.id,
      repo: tool.repo,
      branch: tool.branch,
      provider: cfg.packageStore?.provider || "local",
      path: destDir,
      author: String(authorName || "Coding-Nutzer"),
      createdAt: formatBerlinNow(),
      createdAtMs: Date.now()
    };
    list.unshift(entry);
    await writeManifest(list.slice(0, 100));
    return { ok: true, entry, packages: list.slice(0, 100) };
  }

  if (action === "restore") {
    const list = await readManifest();
    const pkg = list.find((p) => p.id === packageId);
    if (!pkg || !fs.existsSync(pkg.path)) {
      return { ok: false, error: "Paket wurde im Paket-Speicher nicht gefunden." };
    }
    const targetDir = path.join(
      cfg.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"),
      "Wiederhergestellt",
      pkg.id
    );
    await copyDirRecursiveAsync(pkg.path, targetDir);
    return {
      ok: true,
      restoredPath: targetDir,
      completedAt: formatBerlinNow()
    };
  }

  return { ok: false, error: "Unbekannte Paket-Speicher-Aktion." };
});

ipcMain.handle("tc:saveCloudConfig", async (_ev, cfgObj) => {
  const clean = {
    apiKey: String(cfgObj?.apiKey || "").trim(),
    authDomain: String(cfgObj?.authDomain || "").trim(),
    projectId: String(cfgObj?.projectId || "").trim(),
    storageBucket: String(cfgObj?.storageBucket || "").trim(),
    messagingSenderId: String(cfgObj?.messagingSenderId || "").trim(),
    appId: String(cfgObj?.appId || "").trim()
  };
  if (!clean.apiKey || !clean.projectId) {
    return { ok: false, error: "apiKey und projectId sind erforderlich." };
  }
  // Speichern in userData (schreibbar auch im gepackten Windows-Installer app.asar!)
  const outPath = getCloudConfigPath();
  await fsp.mkdir(path.dirname(outPath), { recursive: true });
  await fsp.writeFile(outPath, JSON.stringify(clean, null, 2), "utf8");
  return { ok: true, path: outPath, savedAt: formatBerlinNow() };
});

ipcMain.handle("tc:openPath", async (_ev, targetPath) => {
  if (!targetPath || !fs.existsSync(targetPath)) {
    return { ok: false, error: "Pfad existiert nicht." };
  }
  await shell.openPath(targetPath);
  return { ok: true };
});

ipcMain.handle("tc:openExternal", async (_ev, url) => {
  const u = String(url || "").trim();
  if (!/^https:\/\//i.test(u)) return { ok: false, error: "Nur HTTPS-Links erlaubt." };
  await shell.openExternal(u);
  return { ok: true };
});

ipcMain.handle("tc:sendWindowsNotification", async (_ev, payload) => {
  const p = payload || {};
  return showWindowsNotification({
    title: p.title || "FitnessKind Together Coding",
    body: p.body || "Windows-Benachrichtigungen sind aktiv.",
    focusTab: p.focusTab || "tools",
    silent: Boolean(p.silent)
  });
});

ipcMain.handle("tc:getSavedSession", async () => {
  try {
    const p = getSavedSessionPath();
    if (!fs.existsSync(p)) return { ok: true, session: null };
    const parsed = JSON.parse(await fsp.readFile(p, "utf8"));
    return { ok: true, session: parsed && parsed.email ? parsed : null };
  } catch (_) {
    return { ok: true, session: null };
  }
});

ipcMain.handle("tc:saveSession", async (_ev, sessionObj) => {
  try {
    if (!sessionObj || typeof sessionObj !== "object" || !sessionObj.email) {
      return { ok: false, error: "Ungültige Sitzung." };
    }
    const p = getSavedSessionPath();
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, JSON.stringify({ ...sessionObj, savedAtIso: new Date().toISOString() }, null, 2), "utf8");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle("tc:clearSession", async () => {
  try {
    const p = getSavedSessionPath();
    if (fs.existsSync(p)) await fsp.rm(p, { force: true });
    return { ok: true };
  } catch (_) {
    return { ok: true };
  }
});

ipcMain.handle("tc:consumeJustUpdated", async () => {
  try {
    const p = getJustUpdatedPath();
    if (!fs.existsSync(p)) return { ok: true, info: null };
    const info = JSON.parse(await fsp.readFile(p, "utf8"));
    try { await fsp.rm(p, { force: true }); } catch (_) {}
    return { ok: true, info };
  } catch (_) {
    return { ok: true, info: null };
  }
});

function isAppCodeFile(filePath) {
  const f = String(filePath || "").replace(/\\/g, "/");
  if (!f) return false;
  if (/^(agent-history\/|README\.md$|GEMINI\.md$|\.gitignore$|\.github\/)/i.test(f)) return false;
  return /^(main\.js|preload\.js|package\.json|renderer\/|build\/)/i.test(f);
}

async function checkSelfUpdateCore(opts = {}) {
  const forceFresh = Boolean(opts && opts.forceFresh);
  const cfg = readConfig();
  const owner = cfg.githubOwner || DEFAULT_OWNER;
  const slug = `${owner}/${SELF_REPO_NAME}`;
  const current = readEffectiveBuildMeta();
  const checkedAt = formatBerlinNow();

  const gh = await checkGhAuthCached(forceFresh);
  let remoteCommit = "";
  let remoteMessage = "";
  let remoteDate = "";
  let changedFiles = [];

  if (gh.ok) {
    const cRes = await execAsync(
      "gh",
      ["api", `repos/${slug}/commits/main`, "-H", "Cache-Control: no-cache"],
      { timeout: 8000 }
    );
    if (cRes.ok && cRes.stdout) {
      try {
        const cData = JSON.parse(cRes.stdout);
        remoteCommit = String(cData.sha || "").trim();
        remoteMessage = String(cData.commit?.message || "").split("\n")[0].trim();
        remoteDate = String(cData.commit?.committer?.date || "").trim();
      } catch (_) {}
    }
    if (remoteCommit && current.commit && remoteCommit !== current.commit) {
      const cmp = await execAsync(
        "gh",
        ["api", `repos/${slug}/compare/${current.commit}...${remoteCommit}`, "-H", "Cache-Control: no-cache"],
        { timeout: 8000 }
      );
      if (cmp.ok && cmp.stdout) {
        try {
          const cmpData = JSON.parse(cmp.stdout);
          changedFiles = (cmpData.files || []).map((f) => String(f.filename || "")).filter(Boolean);
        } catch (_) {}
      }
    }
  } else {
    const ls = await execAsync("git", ["ls-remote", `https://github.com/${slug}.git`, "refs/heads/main"], { timeout: 8000 });
    if (ls.ok && ls.stdout) {
      remoteCommit = ls.stdout.split(/\s+/)[0] || "";
    }
  }

  if (!remoteCommit) {
    return {
      ok: false,
      currentCommit: current.shortCommit || "unbekannt",
      currentFullCommit: current.commit || "",
      buildSource: current.source || "unbekannt",
      hasUpdate: false,
      checkedAt,
      error: "GitHub-Update-Prüfung benötigt einmalig 'gh auth login --web' (oder Git-Zugang)."
    };
  }

  // SICHERHEITSREGEL: Wenn lokale Build-ID (current.commit) fehlt/unbekannt ist, NIEMALS 'aktuell' behaupten!
  const localCommitMissing = !current.commit || current.commit.length < 7;
  const appCodeChangedFiles = changedFiles.filter(isAppCodeFile);
  const onlyNonCodeChanges = !localCommitMissing && changedFiles.length > 0 && appCodeChangedFiles.length === 0;
  const hasUpdate = localCommitMissing
    ? true
    : (remoteCommit !== current.commit && !onlyNonCodeChanges);
  const coreChanged = localCommitMissing || appCodeChangedFiles.some((f) => /^(main\.js|preload\.js|package\.json|build\/)/i.test(f));
  const updateMode = !hasUpdate
    ? "up_to_date"
    : (coreChanged ? "installer" : "live_renderer");

  // Windows-Benachrichtigung pro neuem App-Code-Commit-SHA auch fuer Together Coding selbst!
  if (hasUpdate && cfg.windowsNotificationsEnabled !== false && remoteCommit) {
    if (lastNotifiedCommits.get(SELF_REPO_NAME) !== remoteCommit) {
      lastNotifiedCommits.set(SELF_REPO_NAME, remoteCommit);
      showWindowsNotification({
        title: "Together Coding Update verfügbar",
        body: `Neuer Stand ${remoteCommit.slice(0, 7)} bereit (${updateMode === "live_renderer" ? "2-Sek. Live-Update" : "1-Klick-Setup"}). Klicken zum Öffnen.`,
        focusTab: "tools"
      });
    }
  } else if (!hasUpdate) {
    lastNotifiedCommits.delete(SELF_REPO_NAME);
  }

  return {
    ok: true,
    repo: slug,
    currentVersion: current.version,
    currentCommit: current.shortCommit || "unbekannt",
    currentFullCommit: current.commit || "",
    buildSource: current.source || "unbekannt",
    localCommitMissing,
    remoteCommit,
    remoteShortCommit: remoteCommit.slice(0, 7),
    remoteMessage,
    remoteDate,
    hasUpdate,
    updateMode,
    changedFiles: appCodeChangedFiles,
    canHotUpdate: gh.ok,
    checkedAt
  };
}

ipcMain.handle("tc:checkSelfUpdate", async (_ev, opts) => {
  return await checkSelfUpdateCore(opts || { forceFresh: true });
});

function resolveToolShortcutTarget(toolId, cfg) {
  const tool = isSelfAppTool(toolId)
    ? SELF_APP_DEF
    : (MANAGED_TOOLS.find((t) => t.id === toolId) || SELF_APP_DEF);
  if (!tool) return null;
  const repoDir = getToolDir(cfg || readConfig(), tool);
  const iconCandidates = [
    path.join(repoDir, "build", "icon.ico"),
    process.resourcesPath ? path.join(process.resourcesPath, "icon.ico") : "",
    path.join(__dirname, "build", "icon.ico")
  ].filter(Boolean);
  const iconPath = iconCandidates.find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } }) || "";

  if (isSelfAppTool(tool)) {
    const exe = app.isPackaged ? process.execPath : path.join(repoDir, "Start-Together-Coding.cmd");
    return {
      shortcutName: "FitnessKind Together Coding",
      targetPath: fs.existsSync(exe) ? exe : process.execPath,
      workingDir: fs.existsSync(exe) ? path.dirname(exe) : process.cwd(),
      iconPath,
      description: "FitnessKind Together Coding"
    };
  }

  if (tool.id === "WebToolFKWindowsApp" || tool.id === "WebAppFKWindowsApp") {
    const isStudio = tool.id === "WebToolFKWindowsApp";
    const displayName = isStudio ? "FitnessKind Studio Manager" : "FitnessKind Member App";
    const localAppData = process.env.LOCALAPPDATA || "";
    const installedExe = localAppData
      ? path.join(localAppData, "Programs", displayName, `${displayName}.exe`)
      : "";
    const unpackedExe = path.join(repoDir, "dist", "win-unpacked", `${displayName}.exe`);
    const cmdFile = path.join(repoDir, isStudio ? "Start-WebTool-Windows.cmd" : "Start-FitnessKind-App-Windows.cmd");
    const chosen = [installedExe, unpackedExe, cmdFile].find((p) => p && fs.existsSync(p)) || repoDir;
    return {
      shortcutName: displayName,
      targetPath: chosen,
      workingDir: fs.existsSync(chosen) && fs.statSync(chosen).isFile() ? path.dirname(chosen) : repoDir,
      iconPath,
      description: displayName
    };
  }

  return {
    shortcutName: tool.name,
    targetPath: fs.existsSync(repoDir) ? repoDir : process.execPath,
    workingDir: fs.existsSync(repoDir) ? repoDir : process.cwd(),
    iconPath,
    description: tool.name
  };
}

async function applyWindowsShortcutOptions(opts = {}) {
  try {
    const toolId = String(opts.toolId || SELF_REPO_NAME);
    const pinDesktop = Boolean(opts.pinDesktop);
    const pinTaskbar = Boolean(opts.pinTaskbar);
    const cfg = readConfig();
    const target = resolveToolShortcutTarget(toolId, cfg);

    if (!target) {
      return { ok: false, error: "Zielanwendung nicht gefunden." };
    }
    if (!pinDesktop && !pinTaskbar) {
      return { ok: true, desktopCreated: false, startMenuCreated: false, taskbarPinned: false, details: "Keine Verknüpfungs-Aktion gewählt." };
    }
    if (process.platform !== "win32") {
      return {
        ok: true,
        desktopCreated: false,
        startMenuCreated: false,
        taskbarPinned: false,
        details: "Desktop- und Startleisten-Verknüpfungen werden unter Windows automatisch ausgeführt."
      };
    }

    const escPs = (v) => String(v || "").replace(/'/g, "''");
    const psScript = [
      "$ErrorActionPreference = 'SilentlyContinue';",
      "$shell = New-Object -ComObject WScript.Shell;",
      `$name = '${escPs(target.shortcutName)}';`,
      `$targetPath = '${escPs(target.targetPath)}';`,
      `$workDir = '${escPs(target.workingDir)}';`,
      `$iconPath = '${escPs(target.iconPath)}';`,
      `$desc = '${escPs(target.description)}';`,
      "$desktopOk = $false; $startMenuOk = $false; $taskbarOk = $false;",
      pinDesktop ? [
        "$desktopDir = [Environment]::GetFolderPath('Desktop');",
        "$deskLnk = Join-Path $desktopDir ($name + '.lnk');",
        "$s = $shell.CreateShortcut($deskLnk);",
        "$s.TargetPath = $targetPath;",
        "$s.WorkingDirectory = $workDir;",
        "$s.Description = $desc;",
        "if ($iconPath -and (Test-Path $iconPath)) { $s.IconLocation = $iconPath };",
        "$s.Save();",
        "if (Test-Path $deskLnk) { $desktopOk = $true };"
      ].join(" ") : "",
      pinTaskbar ? [
        "$startPrograms = Join-Path ([Environment]::GetFolderPath('Programs')) 'FitnessKind';",
        "if (-not (Test-Path $startPrograms)) { New-Item -ItemType Directory -Path $startPrograms -Force | Out-Null };",
        "$startLnk = Join-Path $startPrograms ($name + '.lnk');",
        "$sm = $shell.CreateShortcut($startLnk);",
        "$sm.TargetPath = $targetPath;",
        "$sm.WorkingDirectory = $workDir;",
        "$sm.Description = $desc;",
        "if ($iconPath -and (Test-Path $iconPath)) { $sm.IconLocation = $iconPath };",
        "$sm.Save();",
        "if (Test-Path $startLnk) { $startMenuOk = $true };",
        "try {",
        "  $shApp = New-Object -ComObject Shell.Application;",
        "  $folder = $shApp.Namespace($startPrograms);",
        "  $item = $folder.ParseName($name + '.lnk');",
        "  if ($item) {",
        "    foreach ($v in $item.Verbs()) {",
        "      $vn = ($v.Name -replace '&','');",
        "      if ($vn -match 'Taskleiste anheften|Pin to taskbar|Startleiste') { $v.DoIt(); $taskbarOk = $true; break }",
        "    }",
        "  }",
        "} catch {}"
      ].join(" ") : "",
      "Write-Output (ConvertTo-Json -Compress @{ desktopCreated=$desktopOk; startMenuCreated=$startMenuOk; taskbarPinned=$taskbarOk })"
    ].filter(Boolean).join(" ");

    const res = await execAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", psScript],
      { timeout: 15000 }
    );

    let parsed = { desktopCreated: false, startMenuCreated: false, taskbarPinned: false };
    if (res.ok && res.stdout) {
      try {
        const lastLine = res.stdout.trim().split(/\r?\n/).pop();
        parsed = Object.assign(parsed, JSON.parse(lastLine));
      } catch (_) {}
    }

    const parts = [];
    if (pinDesktop) {
      parts.push(parsed.desktopCreated ? "Desktop-Verknüpfung erstellt" : "Desktop-Verknüpfung geprüft");
    }
    if (pinTaskbar) {
      if (parsed.taskbarPinned) {
        parts.push("An Startleiste / Taskleiste angeheftet");
      } else if (parsed.startMenuCreated) {
        parts.push("Im Startmenue (FitnessKind) angeheftet (unter Windows 11 ggf. Rechtsklick -> An Taskleiste anheften)");
      } else {
        parts.push("Startleisten-Verknüpfung angefordert");
      }
    }
    return {
      ok: true,
      shortcutName: target.shortcutName,
      desktopCreated: Boolean(parsed.desktopCreated),
      startMenuCreated: Boolean(parsed.startMenuCreated),
      taskbarPinned: Boolean(parsed.taskbarPinned),
      details: parts.join(" · ")
    };
  } catch (err) {
    return {
      ok: false,
      error: "Verknüpfungs-Fehler: " + (err && err.message ? err.message : String(err)),
      details: "Verknüpfung konnte nicht erstellt werden."
    };
  }
}

ipcMain.handle("tc:applyPostUpdateOptions", async (_ev, payload) => {
  try {
    const opts = payload && typeof payload === "object" ? payload : {};
    const toolId = String(opts.toolId || SELF_REPO_NAME);
    const launchNow = opts.launchNow !== false;
    const pinDesktop = Boolean(opts.pinDesktop);
    const pinTaskbar = Boolean(opts.pinTaskbar);

    const shortcutRes = await applyWindowsShortcutOptions({ toolId, pinDesktop, pinTaskbar });
    let launchRes = null;

    if (launchNow) {
      if (isSelfAppTool(toolId)) {
        const liveIndex = path.join(getLiveRendererDir(), "index.html");
        if (mainWindow && !mainWindow.isDestroyed() && fs.existsSync(liveIndex)) {
          try { await mainWindow.webContents.session.clearCache(); } catch (_) {}
          mainWindow.loadFile(liveIndex);
          launchRes = { ok: true, message: "Together Coding mit neuem Stand gestartet." };
        } else {
          launchRes = { ok: true, message: "Together Coding läuft bereits." };
        }
      } else {
        const cfg = readConfig();
        const tool = MANAGED_TOOLS.find((t) => t.id === toolId);
        if (tool) {
          launchRes = await launchToolCore(tool, getToolDir(cfg, tool), cfg);
        }
      }
    }

    return {
      ok: true,
      toolId,
      launchNow,
      shortcuts: shortcutRes,
      launch: launchRes
    };
  } catch (err) {
    return {
      ok: false,
      error: "Post-Update-Optionen fehlgeschlagen: " + (err && err.message ? err.message : String(err))
    };
  }
});

ipcMain.handle("tc:abortActiveDownload", async (_ev, payload) => {
  const reason = (payload && payload.reason)
    ? String(payload.reason)
    : "Download durch Nutzer oder Fehler abgebrochen.";
  const res = abortAllActiveDownloads(reason);
  emitSelfUpdateProgress({
    percent: 0,
    done: true,
    error: true,
    aborted: true,
    message: reason
  });
  return res;
});

ipcMain.handle("tc:installSelfUpdate", async (_ev, opts) => {
  downloadAbortRequested = false;
  let stagingDir = "";
  let dlDir = "";

  const abortSelfUpdate = async (rawReason, prefix = "Download wegen Fehler abgebrochen") => {
    const cleanReason = String(rawReason || "Unbekannter Fehler").trim();
    const fullMsg = cleanReason.startsWith("Download")
      ? cleanReason
      : `${prefix}: ${cleanReason}`;
    abortAllActiveDownloads(fullMsg);
    if (stagingDir) {
      try { await fsp.rm(stagingDir, { recursive: true, force: true }); } catch (_) {}
      stagingDir = "";
    }
    if (dlDir) {
      try { await fsp.rm(dlDir, { recursive: true, force: true }); } catch (_) {}
      dlDir = "";
    }
    emitSelfUpdateProgress({
      percent: 0,
      done: true,
      error: true,
      aborted: true,
      message: fullMsg
    });
    return { ok: false, aborted: true, error: fullMsg };
  };

  try {
    const forceReinstall = Boolean(opts && opts.force);
    const launchNow = !(opts && opts.launchNow === false);
    const pinDesktop = !(opts && opts.pinDesktop === false);
    const pinTaskbar = !(opts && opts.pinTaskbar === false);

    emitSelfUpdateProgress({ percent: 10, message: "Prüfe neuesten Stand auf GitHub..." });
    const check = await checkSelfUpdateCore({ forceFresh: true });
    if (downloadAbortRequested) {
      return await abortSelfUpdate("Download wurde abgebrochen.", "Download abgebrochen");
    }
    if (!check.ok) {
      return await abortSelfUpdate(check.error || "GitHub-Prüfung fehlgeschlagen.");
    }
    if (!check.hasUpdate && !forceReinstall) {
      emitSelfUpdateProgress({ percent: 100, done: true, message: `Bereits exakt auf Commit ${check.currentCommit}.` });
      return { ok: true, alreadyCurrent: true, currentCommit: check.currentCommit, checkedAt: check.checkedAt };
    }

    const gh = await checkGhAuthCached(true);
    if (downloadAbortRequested) {
      return await abortSelfUpdate("Download wurde abgebrochen.", "Download abgebrochen");
    }
    if (!gh.ok) {
      return await abortSelfUpdate("Für das automatische In-App-Update bitte einmalig 'gh auth login --web' ausführen.");
    }

    // Weg A: Atomares Live-UI-Update über temporaeren Staging-Ordner (bei JEDEM Fehler sofortiger Abbruch + Cleanup!)
    const effectiveMode = forceReinstall ? "installer" : check.updateMode;
    if (effectiveMode === "live_renderer") {
      const liveDir = getLiveRendererDir();
      stagingDir = path.join(os.tmpdir(), `fk-tc-live-stage-${Date.now()}`);
      await fsp.mkdir(stagingDir, { recursive: true });
      const filesToPull = ["index.html", "app.js", "agent.js", "style.css"];
      let idx = 0;
      for (const fName of filesToPull) {
        if (downloadAbortRequested) {
          return await abortSelfUpdate("Download wurde abgebrochen.", "Download abgebrochen");
        }
        idx += 1;
        emitSelfUpdateProgress({
          percent: 18 + idx * 14,
          message: `Lade aktuelle Oberflaeche (${fName})...`
        });
        const res = await execAsyncCancellable(
          "gh",
          ["api", `repos/${check.repo}/contents/renderer/${fName}?ref=main`, "-H", "Accept: application/vnd.github.raw+json", "-H", "Cache-Control: no-cache"],
          { timeout: 25000, rawStdout: true }
        );
        if (!res.ok || res.aborted || downloadAbortRequested || !res.stdout || res.stdout.trim().length < 20) {
          return await abortSelfUpdate(
            res.aborted
              ? "Download wurde abgebrochen."
              : `Download von renderer/${fName} fehlgeschlagen (${res.stderr || "leere oder beschaedigte Antwort"})`
          );
        }
        await fsp.writeFile(path.join(stagingDir, fName), res.stdout, "utf8");
      }

      if (downloadAbortRequested) {
        return await abortSelfUpdate("Download wurde abgebrochen.", "Download abgebrochen");
      }

      // Erst wenn ALLE 4 Dateien vollständig & valide im Staging liegen, atomar in liveDir übernehmen
      emitSelfUpdateProgress({ percent: 80, message: "Prüfe Dateien und übernehme Live-Update..." });
      await fsp.mkdir(liveDir, { recursive: true });
      for (const fName of filesToPull) {
        await fsp.copyFile(path.join(stagingDir, fName), path.join(liveDir, fName));
      }
      const bundledMeta = readBundledBuildMeta();
      const metaObj = {
        commit: check.remoteCommit,
        shortCommit: check.remoteShortCommit,
        baseBundledCommit: bundledMeta.commit || "",
        updatedAtIso: new Date().toISOString(),
        updatedAt: formatBerlinNow()
      };
      await fsp.writeFile(path.join(liveDir, "meta.json"), JSON.stringify(metaObj, null, 2), "utf8");
      try {
        await fsp.writeFile(getJustUpdatedPath(), JSON.stringify({
          fromCommit: check.currentCommit || "",
          toCommit: check.remoteShortCommit,
          mode: "live_renderer",
          updatedAt: metaObj.updatedAt
        }, null, 2), "utf8");
      } catch (_) {}
      try { await fsp.rm(stagingDir, { recursive: true, force: true }); } catch (_) {}
      stagingDir = "";

      cachedGhCheck = { at: 0, ok: false, message: "" };
      lastNotifiedCommits.delete(SELF_REPO_NAME);

      emitSelfUpdateProgress({ percent: 88, message: "Wende Desktop- & Startleisten-Optionen an..." });
      const shortcutRes = await applyWindowsShortcutOptions({
        toolId: SELF_REPO_NAME,
        pinDesktop,
        pinTaskbar
      });

      if (launchNow && mainWindow && !mainWindow.isDestroyed()) {
        emitSelfUpdateProgress({ percent: 95, message: "Starte aktualisierte Oberfläche sofort..." });
        try {
          await mainWindow.webContents.session.clearCache();
        } catch (_) {}
        setTimeout(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.once("did-finish-load", () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send("tc:live-updated", {
                  commit: check.remoteShortCommit,
                  fullCommit: check.remoteCommit,
                  updatedAt: metaObj.updatedAt,
                  shortcutDetails: shortcutRes.details || ""
                });
              }
            });
            mainWindow.loadFile(path.join(liveDir, "index.html"));
          }
        }, 350);
      }

      const cfgNow = readConfig();
      if (cfgNow.windowsNotificationsEnabled !== false) {
        showWindowsNotification({
          title: "Together Coding aktualisiert",
          body: `Neuer Stand ${check.remoteShortCommit} installiert.${shortcutRes.details ? " " + shortcutRes.details : ""}`,
          focusTab: "tools"
        });
      }
      emitSelfUpdateProgress({
        percent: 100,
        done: true,
        message: launchNow
          ? `Update auf ${check.remoteShortCommit} abgeschlossen – wird jetzt gestartet!`
          : `Update auf ${check.remoteShortCommit} abgeschlossen (bereit zum Starten).`
      });
      return {
        ok: true,
        mode: "live_renderer",
        newCommit: check.remoteShortCommit,
        updatedAt: metaObj.updatedAt,
        launchNow,
        shortcuts: shortcutRes
      };
    }

    // Weg B: Nahtloses 1-Klick-Voll-Update (.exe) — lädt NIEMALS einen alten Build herunter!
    emitSelfUpdateProgress({ percent: 25, message: "Prüfe fertigen Windows-Build auf GitHub..." });
    const runsRes = await execAsyncCancellable(
      "gh",
      ["run", "list", "--repo", check.repo, "--branch", "main", "--limit", "8", "--json", "databaseId,headSha,status,conclusion,workflowName"],
      { timeout: 15000 }
    );
    if (!runsRes.ok || runsRes.aborted || downloadAbortRequested) {
      return await abortSelfUpdate(runsRes.stderr || "GitHub-Actions-Abfrage fehlgeschlagen.");
    }

    let matchedRunId = "";
    let matchedRunSha = "";
    let buildStillRunning = false;
    let runningSha = "";
    if (runsRes.stdout) {
      try {
        const arr = JSON.parse(runsRes.stdout);
        if (Array.isArray(arr) && arr.length) {
          const setupRuns = arr.filter((r) => !r.workflowName || /build windows setup/i.test(r.workflowName));
          const inProg = setupRuns.find((r) => r.status === "in_progress" || r.status === "queued" || r.status === "waiting");
          if (inProg) {
            buildStillRunning = true;
            runningSha = String(inProg.headSha || "").slice(0, 7);
          }
          // Bevorzugt exakter Treffer auf remoteCommit; alternativ neuester erfolgreicher Build, sofern neuer als aktuell installiert!
          const exactSuccess = setupRuns.find((r) => r.status === "completed" && r.conclusion === "success" && r.headSha === check.remoteCommit);
          const latestSuccess = setupRuns.find((r) => r.status === "completed" && r.conclusion === "success");
          if (exactSuccess) {
            matchedRunId = String(exactSuccess.databaseId);
            matchedRunSha = String(exactSuccess.headSha || "").slice(0, 7);
          } else if (latestSuccess && !buildStillRunning && (forceReinstall || latestSuccess.headSha !== check.currentFullCommit)) {
            // Prüfen, ob zwischen latestSuccess.headSha und remoteCommit überhaupt App-Code geändert wurde (z.B. wenn danach nur ein PDF-Bericht kam)
            let codeDiffAfterBuild = true;
            try {
              const cmpAfter = await execAsyncCancellable(
                "gh",
                ["api", `repos/${check.repo}/compare/${latestSuccess.headSha}...${check.remoteCommit}`, "-H", "Cache-Control: no-cache"],
                { timeout: 8000 }
              );
              if (cmpAfter.ok && cmpAfter.stdout) {
                const cmpObj = JSON.parse(cmpAfter.stdout);
                const appDiff = (cmpObj.files || []).map((f) => String(f.filename || "")).filter(isAppCodeFile);
                codeDiffAfterBuild = appDiff.length > 0;
              }
            } catch (_) {}
            if (!codeDiffAfterBuild || forceReinstall) {
              matchedRunId = String(latestSuccess.databaseId);
              matchedRunSha = String(latestSuccess.headSha || "").slice(0, 7);
            }
          }
        }
      } catch (_) {}
    }

    if (!matchedRunId) {
      if (buildStillRunning) {
        return await abortSelfUpdate(
          `Das neue Windows-Setup (${runningSha || check.remoteShortCommit}) wird gerade noch auf GitHub gebaut (dauert ca. 1–2 Minuten). Bitte gleich erneut klicken — kein alter Stand wird geladen.`
        );
      }
      return await abortSelfUpdate(
        `Für Commit ${check.remoteShortCommit} liegt noch kein fertiger Windows-Setup-Build auf GitHub vor. Bitte kurz warten und erneut klicken.`
      );
    }

    dlDir = path.join(os.tmpdir(), `fk-together-update-${Date.now()}`);
    await fsp.mkdir(dlDir, { recursive: true });
    emitSelfUpdateProgress({ percent: 50, message: `Lade Windows-Setup (Stand ${matchedRunSha || check.remoteShortCommit}) herunter...` });

    // Bevorzugt direkter Download aus Release v1.0.0 (schneller & zuverlässiger), Fallback auf exakten Actions-Run
    let dlOk = false;
    const relMetaRes = await execAsyncCancellable(
      "gh",
      ["release", "download", "v1.0.0", "--repo", check.repo, "--pattern", "build-meta.json", "--dir", dlDir, "--clobber"],
      { timeout: 15000 }
    );
    let releaseMatchesBuild = false;
    if (relMetaRes.ok && fs.existsSync(path.join(dlDir, "build-meta.json"))) {
      try {
        const rm = JSON.parse(await fsp.readFile(path.join(dlDir, "build-meta.json"), "utf8"));
        if (rm && rm.shortCommit && rm.shortCommit === matchedRunSha) {
          releaseMatchesBuild = true;
        }
      } catch (_) {}
    }
    if (releaseMatchesBuild) {
      const relExeRes = await execAsyncCancellable(
        "gh",
        ["release", "download", "v1.0.0", "--repo", check.repo, "--pattern", "*.exe", "--dir", dlDir, "--clobber"],
        { timeout: 180000 }
      );
      dlOk = Boolean(relExeRes.ok && !relExeRes.aborted && !downloadAbortRequested);
    }
    if (!dlOk) {
      if (downloadAbortRequested) {
        return await abortSelfUpdate("Download wurde abgebrochen.", "Download abgebrochen");
      }
      const dlRes = await execAsyncCancellable("gh", ["run", "download", matchedRunId, "--repo", check.repo, "--dir", dlDir], { timeout: 180000 });
      if (!dlRes.ok || dlRes.aborted || downloadAbortRequested) {
        return await abortSelfUpdate(dlRes.stderr || dlRes.stdout || "Installer-Download fehlgeschlagen.");
      }
    }

    let exePath = "";
    const findExe = async (dir) => {
      const items = await fsp.readdir(dir, { withFileTypes: true });
      for (const it of items) {
        const full = path.join(dir, it.name);
        if (it.isDirectory()) await findExe(full);
        else if (it.isFile() && /\.exe$/i.test(it.name)) exePath = full;
      }
    };
    await findExe(dlDir);
    if (!exePath || !fs.existsSync(exePath)) {
      return await abortSelfUpdate("Keine .exe-Setup-Datei im heruntergeladenen Build gefunden.");
    }
    const exeStat = await fsp.stat(exePath);
    if (!exeStat || exeStat.size < 500 * 1024) {
      return await abortSelfUpdate(`Heruntergeladene Setup-Datei ist unvollständig (${exeStat ? exeStat.size : 0} Bytes).`);
    }

    // Veralteten live-renderer sofort entfernen, damit das neue Setup sauber mit seinem neuen Stand startet!
    try { await fsp.rm(getLiveRendererDir(), { recursive: true, force: true }); } catch (_) {}

    // Nach dem automatischen Wiederöffnen zeigt die App direkt die Erfolgsbestätigung (Anmeldung bleibt in session.local.json erhalten!)
    try {
      await fsp.writeFile(getJustUpdatedPath(), JSON.stringify({
        fromCommit: check.currentCommit || "",
        toCommit: matchedRunSha || check.remoteShortCommit,
        mode: "installer",
        updatedAt: formatBerlinNow()
      }, null, 2), "utf8");
    } catch (_) {}

    const installerArgs = ["/S"];
    if (!pinDesktop) installerArgs.push("/NO_DESKTOP=1");
    if (pinTaskbar) installerArgs.push("/PIN_TASKBAR=1");

    emitSelfUpdateProgress({
      percent: 95,
      message: launchNow
        ? "Installiere Update still im Hintergrund und starte Together Coding automatisch neu..."
        : "Installiere Update still im Hintergrund..."
    });

    if (process.platform === "win32") {
      const localAppData = process.env.LOCALAPPDATA || "";
      const installedExeDefault = localAppData
        ? path.join(localAppData, "Programs", "FitnessKind Together Coding", "FitnessKind Together Coding.exe")
        : "";
      const relaunchExe = app.isPackaged ? process.execPath : installedExeDefault;
      const escPs = (v) => String(v || "").replace(/'/g, "''");
      const psArgsArr = installerArgs.map((a) => `'${escPs(a)}'`).join(",");
      const psHelperPath = path.join(os.tmpdir(), `fk-tc-silent-update-${Date.now()}.ps1`);
      const psScript = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        "Start-Sleep -Milliseconds 1200",
        `$exe = '${escPs(exePath)}'`,
        `$dlDir = '${escPs(dlDir)}'`,
        `$relaunch = '${escPs(relaunchExe)}'`,
        `$fallbackExe = '${escPs(installedExeDefault)}'`,
        `$launchNow = ${launchNow ? "$true" : "$false"}`,
        `$p = Start-Process -FilePath $exe -ArgumentList @(${psArgsArr}) -PassThru -Wait`,
        "Start-Sleep -Milliseconds 600",
        "if ($launchNow) {",
        "  if ($relaunch -and (Test-Path $relaunch)) { Start-Process -FilePath $relaunch }",
        "  elseif ($fallbackExe -and (Test-Path $fallbackExe)) { Start-Process -FilePath $fallbackExe }",
        "}",
        "Start-Sleep -Milliseconds 1500",
        "Remove-Item -LiteralPath $dlDir -Recurse -Force -ErrorAction SilentlyContinue",
        "Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue"
      ].join("\r\n");
      await fsp.writeFile(psHelperPath, psScript, "utf8");
      const helperRes = safeSpawnDetached(
        resolvePowerShellExe(),
        ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", psHelperPath],
        { detached: true, stdio: "ignore", windowsHide: true }
      );
      if (!helperRes.ok) {
        safeSpawnDetached(exePath, installerArgs, { detached: true, stdio: "ignore", windowsHide: false });
      }
    } else {
      safeSpawnDetached(exePath, installerArgs, { detached: true, stdio: "ignore", windowsHide: false });
    }

    setTimeout(() => app.quit(), 450);
    return {
      ok: true,
      mode: "installer",
      exePath,
      newCommit: matchedRunSha || check.remoteShortCommit,
      launchNow,
      pinDesktop,
      pinTaskbar
    };
  } catch (err) {
    return await abortSelfUpdate(err && err.message ? err.message : String(err));
  }
});

// ================= 1-KLICK GITHUB-LOGIN & CODING-AGENT BACKEND =================

ipcMain.handle("tc:launchGhAuthLogin", async () => {
  const ghVer = await execAsync("gh", ["--version"], { timeout: 4000 });
  if (!ghVer.ok) {
    return {
      ok: false,
      ghInstalled: false,
      installUrl: "https://cli.github.com/",
      deviceUrl: "https://github.com/login/device",
      error: "GitHub CLI (gh) ist auf diesem PC noch nicht installiert. Bitte zuerst mit 1 Klick installieren (winget oder cli.github.com)."
    };
  }
  cachedGhCheck = { at: 0, ok: false, message: "" };
  try {
    if (process.platform === "win32") {
      const psCmd = [
        "Write-Host '=== FitnessKind Together Coding: GitHub-Anmeldung ===' -ForegroundColor Cyan;",
        "Write-Host '1. Einmal-Code kopieren und Enter drücken (Browser öffnet github.com/login/device).' -ForegroundColor Yellow;",
        "Write-Host '2. Im Browser mit GitHub-Konto anmelden und Code bestätigen.' -ForegroundColor Yellow;",
        "Write-Host '3. Danach in Together Coding auf Verbindung prüfen klicken.' -ForegroundColor Green;",
        "Write-Host '';",
        "gh auth login --web -h github.com -p https;",
        "Write-Host '';",
        "Write-Host 'Anmelde-Schritt beendet. Du kannst dieses Fenster jetzt schließen.' -ForegroundColor Green"
      ].join(" ");
      safeSpawnDetached("cmd.exe", ["/c", "start", "GitHub Anmeldung", resolvePowerShellExe(), "-NoExit", "-Command", psCmd], {
        detached: true,
        stdio: "ignore",
        windowsHide: false
      });
      return {
        ok: true,
        ghInstalled: true,
        deviceUrl: "https://github.com/login/device",
        message: "PowerShell mit 'gh auth login --web' wurde geöffnet. Folge den Schritten im Fenster und klicke danach auf 'Verbindung prüfen'."
      };
    }
    return {
      ok: false,
      ghInstalled: true,
      deviceUrl: "https://github.com/login/device",
      error: "Bitte fuehre 'gh auth login --web' im Terminal aus."
    };
  } catch (err) {
    return {
      ok: false,
      ghInstalled: true,
      deviceUrl: "https://github.com/login/device",
      error: "PowerShell konnte nicht gestartet werden: " + (err && err.message ? err.message : String(err))
    };
  }
});

ipcMain.handle("tc:launchGhInstall", async () => {
  try {
    if (process.platform === "win32") {
      const psCmd = [
        "Write-Host '=== Installiere offizielle GitHub CLI (gh) ===' -ForegroundColor Cyan;",
        "winget install --id GitHub.cli -e --accept-source-agreements --accept-package-agreements;",
        "Write-Host '';",
        "Write-Host 'Installation beendet! Bitte Together Coding danach neu starten oder PowerShell neu öffnen für gh auth login --web.' -ForegroundColor Green"
      ].join(" ");
      safeSpawnDetached("cmd.exe", ["/c", "start", "GitHub CLI Installation", resolvePowerShellExe(), "-NoExit", "-Command", psCmd], {
        detached: true,
        stdio: "ignore",
        windowsHide: false
      });
      return {
        ok: true,
        installUrl: "https://cli.github.com/",
        message: "PowerShell-Installation für GitHub CLI (winget install GitHub.cli) wurde gestartet."
      };
    }
    return { ok: false, installUrl: "https://cli.github.com/", error: "Bitte GitHub CLI über https://cli.github.com/ installieren." };
  } catch (err) {
    return {
      ok: false,
      installUrl: "https://cli.github.com/",
      error: "Installation konnte nicht gestartet werden: " + (err && err.message ? err.message : String(err))
    };
  }
});

function detectImpactHints(toolId, changedFiles) {
  const files = Array.isArray(changedFiles) ? changedFiles : [];
  const hints = [];
  if (files.some((f) => /^(main\.js|preload\.js|package\.json)$/i.test(f))) {
    hints.push("Electron-Kern geändert (Voll-Setup/.exe erforderlich)");
  } else if (toolId === "FitnessKindTogetherCoding" && files.some((f) => /^renderer\//i.test(f))) {
    hints.push("Reines Oberflaechen-Update (~2 Sek. Live-Update ohne Neustart)");
  }
  if (files.some((f) => /mail-service\//i.test(f))) {
    hints.push("Mail-Dienst geändert — lokalen Mail-Dienst neu starten");
  }
  if (files.some((f) => /(firestore|storage)\.rules$/i.test(f))) {
    hints.push("Firebase-Sicherheitsregeln geändert");
  }
  if (files.some((f) => /\.(kt|java|gradle|kts)$/i.test(f))) {
    hints.push("Android/Kotlin-Code geändert — Gradle-Sync & Neu-Build in Android Studio");
  }
  if (toolId === "WebToolFK" && files.some((f) => /^app\//i.test(f))) {
    hints.push("WebToolFK/app geändert — Paritaet mit Windows-Apps prüfen");
  }
  return hints;
}

ipcMain.handle("tc:agentRunDiagnostics", async () => {
  const checkedAt = formatBerlinNow();
  const cfg = readConfig();
  const cloud = readLocalCloudConfig();
  const buildMeta = readEffectiveBuildMeta();
  const androidStudio = resolveAndroidStudioExe(cfg);

  const [ghVer, ghAuth, gitVer, nodeVer] = await Promise.all([
    execAsync("gh", ["--version"], { timeout: 4000 }),
    checkGhAuthCached(true),
    execAsync("git", ["--version"], { timeout: 4000 }),
    execAsync("node", ["--version"], { timeout: 4000 })
  ]);

  const localRepos = await Promise.all(
    MANAGED_TOOLS.map(async (tool) => {
      const localPath = (cfg.toolPaths && cfg.toolPaths.repos && cfg.toolPaths.repos[tool.id])
        || path.join(cfg.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"), tool.repo);
      const exists = fs.existsSync(localPath);
      let head = "";
      let branch = "";
      let dirtyFiles = [];
      if (exists) {
        const [hRes, bRes, sRes] = await Promise.all([
          execAsync("git", ["-C", localPath, "rev-parse", "--short", "HEAD"], { timeout: 4000 }),
          execAsync("git", ["-C", localPath, "branch", "--show-current"], { timeout: 4000 }),
          execAsync("git", ["-C", localPath, "status", "--porcelain"], { timeout: 5000 })
        ]);
        if (hRes.ok) head = hRes.stdout.trim();
        if (bRes.ok) branch = bRes.stdout.trim();
        if (sRes.ok && sRes.stdout) dirtyFiles = sRes.stdout.split(/\r?\n/).filter(Boolean).slice(0, 15);
      }
      return {
        id: tool.id,
        repo: tool.repo,
        expectedBranch: tool.branch,
        localPath,
        exists,
        head,
        branch,
        wrongBranch: Boolean(exists && branch && branch !== tool.branch),
        dirtyCount: dirtyFiles.length,
        dirtyFiles
      };
    })
  );

  const issues = [];
  if (!ghVer.ok) {
    issues.push({ severity: "err", code: "gh_missing", title: "GitHub CLI (gh) fehlt", detail: "Ohne gh CLI funktionieren automatische In-App-Updates und private GitHub-API-Abrufe nicht.", action: "launch_gh_install" });
  } else if (!ghAuth.ok) {
    issues.push({ severity: "err", code: "gh_not_logged_in", title: "GitHub nicht angemeldet", detail: "Einmalige Anmeldung über 'gh auth login --web' erforderlich (kein Passwort gespeichert).", action: "launch_gh_auth" });
  }
  if (!gitVer.ok) {
    issues.push({ severity: "err", code: "git_missing", title: "Git nicht gefunden", detail: "Git wird zum Laden und Aktualisieren der 5 FitnessKind-Repositories benötigt.", action: "switch_tab:paths" });
  }
  if (!buildMeta.commit) {
    issues.push({ severity: "warn", code: "build_meta_missing", title: "Lokale Build-ID unbekannt", detail: "Installiere das neueste Together-Coding-Setup, damit Commit-Vergleiche exakt funktionieren.", action: "open_self_update" });
  }
  if (!cloud.exists) {
    issues.push({ severity: "warn", code: "cloud_config_missing", title: "Firebase-Cloud lokal nicht verbunden", detail: "Optional für zentrale Coding-Nutzer-Synchronisation in Verbindungen hinterlegbar.", action: "switch_tab:connections" });
  }
  if (!androidStudio) {
    issues.push({ severity: "warn", code: "android_studio_missing", title: "Android Studio Pfad nicht hinterlegt", detail: "Für direkten Start von FitnessKindV6 unter 'PC-Suche & Pfade' eintragen.", action: "switch_tab:paths" });
  }
  localRepos.forEach((r) => {
    if (r.wrongBranch) {
      issues.push({ severity: "warn", code: "wrong_branch_" + r.id, title: `${r.repo} auf falschem Branch (${r.branch} statt ${r.expectedBranch})`, detail: "Update wechselt automatisch zurück auf den Ziel-Branch.", action: "update_tool:" + r.id });
    }
    if (r.dirtyCount > 0) {
      issues.push({ severity: "warn", code: "dirty_" + r.id, title: `${r.repo}: ${r.dirtyCount} ungesicherte Änderung(en)`, detail: r.dirtyFiles.slice(0, 4).join(", "), action: "update_tool:" + r.id });
    }
  });

  return {
    ok: true,
    checkedAt,
    ghInstalled: ghVer.ok,
    ghVersion: ghVer.ok ? ghVer.stdout.split(/\r?\n/)[0] : "",
    ghAuthenticated: ghAuth.ok,
    ghMessage: ghAuth.message || "",
    gitVersion: gitVer.ok ? gitVer.stdout : "",
    nodeVersion: nodeVer.ok ? nodeVer.stdout : process.versions.node,
    androidStudioPath: androidStudio,
    cloudConnected: cloud.exists,
    buildMeta,
    notificationsEnabled: cfg.windowsNotificationsEnabled !== false,
    localRepos,
    issues
  };
});

ipcMain.handle("tc:agentInspectAllTools", async () => {
  const checkedAt = formatBerlinNow();
  const cfg = readConfig();
  const owner = cfg.githubOwner || DEFAULT_OWNER;
  const ghState = await checkGhAuthCached(true);
  const selfMeta = readEffectiveBuildMeta();

  const reports = await Promise.all(
    MANAGED_TOOLS.map(async (tool) => {
      const localPath = (cfg.toolPaths && cfg.toolPaths.repos && cfg.toolPaths.repos[tool.id])
        || path.join(cfg.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"), tool.repo);
      let localExists = fs.existsSync(localPath);
      let localFullHead = "";
      let localHead = "";
      let dirtyFiles = [];
      let localRecentCommits = [];

      if (localExists) {
        const [hRes, sRes, logRes] = await Promise.all([
          execAsync("git", ["-C", localPath, "rev-parse", "HEAD"], { timeout: 4000 }),
          execAsync("git", ["-C", localPath, "status", "--porcelain"], { timeout: 5000 }),
          execAsync("git", ["-C", localPath, "log", "-n", "3", "--pretty=format:%h|%s"], { timeout: 4000 })
        ]);
        if (hRes.ok && hRes.stdout) {
          localFullHead = hRes.stdout.trim();
          localHead = localFullHead.slice(0, 7);
        }
        if (sRes.ok && sRes.stdout) dirtyFiles = sRes.stdout.split(/\r?\n/).filter(Boolean).slice(0, 15);
        if (logRes.ok && logRes.stdout) {
          localRecentCommits = logRes.stdout.split(/\r?\n/).filter(Boolean).map((line) => {
            const [sha, ...rest] = line.split("|");
            return { sha, message: rest.join("|") };
          });
        }
      }

      if (tool.id === "FitnessKindTogetherCoding") {
        localExists = true;
        if (selfMeta && selfMeta.commit) {
          localFullHead = selfMeta.commit;
          localHead = selfMeta.shortCommit || selfMeta.commit.slice(0, 7);
        }
      }

      let remoteFullHead = "";
      let remoteHead = "";
      let remoteCommits = [];
      let aheadBy = 0;
      let changedFiles = [];
      let remoteError = "";

      if (ghState.ok) {
        const listRes = await execAsync(
          "gh",
          ["api", `repos/${owner}/${tool.repo}/commits?sha=${tool.branch}&per_page=5`, "-H", "Cache-Control: no-cache"],
          { timeout: 8000 }
        );
        if (listRes.ok && listRes.stdout) {
          try {
            const arr = JSON.parse(listRes.stdout);
            if (Array.isArray(arr) && arr.length) {
              remoteFullHead = String(arr[0].sha || "");
              remoteHead = remoteFullHead.slice(0, 7);
              remoteCommits = arr.map((c) => ({
                sha: String(c.sha || "").slice(0, 7),
                message: String(c.commit?.message || "").split("\n")[0].trim(),
                date: String(c.commit?.committer?.date || "")
              }));
            }
          } catch (_) {}
        } else {
          remoteError = listRes.stderr || "GitHub-Commit-Abruf fehlgeschlagen.";
        }

        if (remoteFullHead && localFullHead && remoteFullHead !== localFullHead) {
          const cmpRes = await execAsync(
            "gh",
            ["api", `repos/${owner}/${tool.repo}/compare/${localFullHead}...${remoteFullHead}`, "-H", "Cache-Control: no-cache"],
            { timeout: 8000 }
          );
          if (cmpRes.ok && cmpRes.stdout) {
            try {
              const cmp = JSON.parse(cmpRes.stdout);
              aheadBy = Number(cmp.ahead_by || 0);
              changedFiles = (cmp.files || []).slice(0, 25).map((f) => ({
                filename: String(f.filename || ""),
                status: String(f.status || ""),
                additions: Number(f.additions || 0),
                deletions: Number(f.deletions || 0)
              }));
            } catch (_) {}
          }
        }
      } else {
        const ls = await execAsync("git", ["ls-remote", `https://github.com/${owner}/${tool.repo}.git`, `refs/heads/${tool.branch}`], { timeout: 6000 });
        if (ls.ok && ls.stdout) {
          remoteFullHead = ls.stdout.split(/\s+/)[0] || "";
          remoteHead = remoteFullHead.slice(0, 7);
        } else {
          remoteError = "GitHub-Anmeldung (gh auth login --web) für Detail-Diff erforderlich.";
        }
      }

      const updateAvailable = Boolean(remoteFullHead && (!localExists || !localFullHead || localFullHead !== remoteFullHead));
      const fileNames = changedFiles.map((f) => f.filename);
      const impactHints = detectImpactHints(tool.id, fileNames);

      return {
        id: tool.id,
        name: tool.name,
        repo: tool.repo,
        branch: tool.branch,
        localExists,
        localHead,
        remoteHead,
        updateAvailable,
        aheadBy,
        changedFiles,
        impactHints,
        remoteCommits,
        localRecentCommits,
        dirtyCount: dirtyFiles.length,
        dirtyFiles,
        remoteError
      };
    })
  );

  return {
    ok: true,
    checkedAt,
    ghAuthenticated: ghState.ok,
    reports
  };
});

ipcMain.handle("tc:agentSearchLocalCode", async (_ev, payload) => {
  const query = String(payload?.query || "").trim();
  const filterToolId = String(payload?.toolId || "").trim();
  if (!query || query.length < 2) {
    return { ok: false, error: "Bitte mindestens 2 Zeichen für die Suche eingeben.", matches: [] };
  }
  const cfg = readConfig();
  const needle = query.toLowerCase();
  const skipDirs = new Set([".git", "node_modules", "dist", "build", ".gradle", "backups", ".idea"]);
  const textExts = new Set([".js", ".ts", ".kt", ".java", ".html", ".css", ".json", ".md", ".xml", ".yml", ".yaml", ".rules", ".cmd", ".ps1"]);
  const matches = [];
  const toolsToScan = filterToolId
    ? MANAGED_TOOLS.filter((t) => t.id === filterToolId)
    : MANAGED_TOOLS;

  for (const tool of toolsToScan) {
    if (matches.length >= 35) break;
    const rootDir = (cfg.toolPaths && cfg.toolPaths.repos && cfg.toolPaths.repos[tool.id])
      || path.join(cfg.workspaceRoot || path.join(os.homedir(), "FitnessKind-Projekte"), tool.repo);
    if (!fs.existsSync(rootDir)) continue;

    const stack = [{ dir: rootDir, depth: 0 }];
    let visitedFiles = 0;
    while (stack.length > 0 && matches.length < 35 && visitedFiles < 600) {
      const cur = stack.pop();
      if (cur.depth > 5) continue;
      let entries = [];
      try { entries = await fsp.readdir(cur.dir, { withFileTypes: true }); } catch (_) { continue; }
      for (const e of entries) {
        if (matches.length >= 35) break;
        const full = path.join(cur.dir, e.name);
        if (e.isDirectory()) {
          if (!skipDirs.has(e.name)) stack.push({ dir: full, depth: cur.depth + 1 });
        } else if (e.isFile()) {
          const ext = path.extname(e.name).toLowerCase();
          if (!textExts.has(ext)) continue;
          visitedFiles += 1;
          const rel = path.relative(rootDir, full);
          if (rel.toLowerCase().includes(needle)) {
            matches.push({ toolId: tool.id, repo: tool.repo, file: rel, line: 0, preview: "Dateiname-Treffer" });
            continue;
          }
          try {
            const st = await fsp.stat(full);
            if (st.size > 350000) continue;
            const raw = await fsp.readFile(full, "utf8");
            const idx = raw.toLowerCase().indexOf(needle);
            if (idx >= 0) {
              const before = raw.slice(0, idx);
              const lineNo = before.split("\n").length;
              const lineText = (raw.split("\n")[lineNo - 1] || "").trim().slice(0, 120);
              matches.push({ toolId: tool.id, repo: tool.repo, file: rel, line: lineNo, preview: lineText });
            }
          } catch (_) {}
        }
      }
    }
  }

  return { ok: true, query, count: matches.length, matches, checkedAt: formatBerlinNow() };
});

// ================= AGENT-HISTORIE BACKUP & PDF-ARCHIV =================

function getAgentHistoryDir() {
  return path.join(app.getPath("userData"), "agent-history");
}

function getAgentHistoryPdfsDir() {
  return path.join(getAgentHistoryDir(), "pdfs");
}

function escapeHtmlBasic(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = await fsp.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed != null ? parsed : fallback;
  } catch (_) {
    return fallback;
  }
}

async function loadMergedAgentHistory() {
  const dir = getAgentHistoryDir();
  await fsp.mkdir(getAgentHistoryPdfsDir(), { recursive: true });

  const localSessions = await readJsonSafe(path.join(dir, "sessions.json"), []);
  const ghSynced = await readJsonSafe(path.join(dir, "github-index.json"), []);
  const bundled = await readJsonSafe(path.join(__dirname, "agent-history", "index.json"), []);

  const byId = new Map();
  const addItem = (item, defaultSource) => {
    if (!item || !item.id) return;
    const normalized = {
      ...item,
      source: item.source || defaultSource
    };
    byId.set(String(item.id), normalized);
  };

  // Reihenfolge: bundled < github-synced < local (lokale Änderungen/PDF-Pfade überschreiben ältere Staende)
  (Array.isArray(bundled) ? bundled : []).forEach((it) => addItem(it, "github_report"));
  (Array.isArray(ghSynced) ? ghSynced : []).forEach((it) => addItem(it, "github_report"));
  (Array.isArray(localSessions) ? localSessions : []).forEach((it) => addItem(it, "local_agent"));

  const items = Array.from(byId.values()).sort((a, b) => {
    const ta = String(a.createdAtIso || a.updatedAtIso || "");
    const tb = String(b.createdAtIso || b.updatedAtIso || "");
    return tb.localeCompare(ta);
  });

  return { dir, items };
}

function buildSessionPdfHtml(session) {
  const msgs = Array.isArray(session.messages) ? session.messages : [];
  const repos = Array.isArray(session.repos) ? session.repos : [];
  const commits = Array.isArray(session.commits) ? session.commits : [];

  const msgHtml = msgs.map((m) => {
    const isUser = m.role === "user";
    return `
      <div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;border:1px solid ${isUser ? "#111827" : "#cbd5e1"};background:${isUser ? "#111827" : "#ffffff"};color:${isUser ? "#ffffff" : "#0f172a"};">
        <div style="font-size:10.5px;color:${isUser ? "#cbd5e1" : "#64748b"};margin-bottom:4px;">
          <strong>${escapeHtmlBasic(m.author || (isUser ? "Nutzer" : "FitnessKind Coding-Agent"))}</strong> · ${escapeHtmlBasic(m.timestamp || "")}
        </div>
        <div style="font-size:12px;line-height:1.5;white-space:pre-wrap;">${escapeHtmlBasic(m.text || "")}</div>
      </div>
    `;
  }).join("");

  return `<!DOCTYPE html>
  <html lang="de"><head><meta charset="UTF-8" />
  <style>
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    .hdr { border-bottom: 3px solid #dc2626; padding-bottom: 10px; margin-bottom: 14px; }
    .hdr h1 { margin: 0 0 4px 0; font-size: 18px; color: #111827; }
    .meta { color: #475569; font-size: 11px; }
    .pill { display: inline-block; padding: 2px 7px; border-radius: 999px; background: #f1f5f9; border: 1px solid #cbd5e1; font-size: 10.5px; margin-right: 4px; }
    .summary { background: #f8fafc; border-left: 4px solid #dc2626; padding: 10px 12px; margin-bottom: 14px; border-radius: 6px; }
  </style></head>
  <body>
    <div class="hdr">
      <h1>FitnessKind Agent-Historie · ${escapeHtmlBasic(session.title || "Verlaufsbericht")}</h1>
      <div class="meta">Erstellt: ${escapeHtmlBasic(session.createdAt || formatBerlinNow())} · Quelle: ${escapeHtmlBasic(session.source || "Together Coding")} · ID: ${escapeHtmlBasic(session.id || "-")}</div>
    </div>
    ${session.summary ? `<div class="summary"><strong>Zusammenfassung:</strong><br/>${escapeHtmlBasic(session.summary)}</div>` : ""}
    ${(repos.length || commits.length) ? `<div style="margin-bottom:12px;">
      ${repos.map((r) => `<span class="pill">Repo: ${escapeHtmlBasic(r)}</span>`).join("")}
      ${commits.map((c) => `<span class="pill">Commit: ${escapeHtmlBasic(c)}</span>`).join("")}
    </div>` : ""}
    <h2 style="font-size:14px;margin:10px 0 8px;">Verlauf (${msgs.length} Einträge)</h2>
    ${msgHtml || "<p style='color:#64748b;'>Keine Chat-Nachrichten enthalten.</p>"}
  </body></html>`;
}

async function generatePdfFromSession(session) {
  const pdfDir = getAgentHistoryPdfsDir();
  await fsp.mkdir(pdfDir, { recursive: true });
  const safeId = String(session.id || `session_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  const fileName = `${safeId}.pdf`;
  const outPath = path.join(pdfDir, fileName);

  const html = buildSessionPdfHtml(session);
  const tmpHtml = path.join(os.tmpdir(), `fk-agent-pdf-${Date.now()}.html`);
  await fsp.writeFile(tmpHtml, html, "utf8");

  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1100,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  try {
    await win.loadFile(tmpHtml);
    const pdfBuf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: "A4",
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 }
    });
    await fsp.writeFile(outPath, pdfBuf);
    return { ok: true, pdfPath: outPath, pdfFile: `pdfs/${fileName}`, pdfSizeBytes: pdfBuf.length };
  } finally {
    try { win.destroy(); } catch (_) {}
    try { await fsp.unlink(tmpHtml); } catch (_) {}
  }
}

ipcMain.handle("tc:historyList", async () => {
  const { dir, items } = await loadMergedAgentHistory();
  return {
    ok: true,
    backupDir: dir,
    items,
    count: items.length,
    checkedAt: formatBerlinNow()
  };
});

ipcMain.handle("tc:historySaveSession", async (_ev, payload) => {
  const session = payload && payload.session ? payload.session : null;
  const exportPdf = Boolean(payload && payload.exportPdf);
  if (!session || !session.id) return { ok: false, error: "Ungueltige Verlaufsdaten." };

  const dir = getAgentHistoryDir();
  await fsp.mkdir(getAgentHistoryPdfsDir(), { recursive: true });
  const sessionsPath = path.join(dir, "sessions.json");
  const list = await readJsonSafe(sessionsPath, []);
  const arr = Array.isArray(list) ? list : [];

  const nowIso = new Date().toISOString();
  const entry = {
    id: String(session.id),
    title: String(session.title || `Coding-Agent Verlauf (${formatBerlinNow()})`).slice(0, 140),
    source: "local_agent",
    createdAt: String(session.createdAt || formatBerlinNow()),
    createdAtIso: String(session.createdAtIso || nowIso),
    updatedAt: formatBerlinNow(),
    updatedAtIso: nowIso,
    summary: String(session.summary || "").slice(0, 800),
    repos: Array.isArray(session.repos) ? session.repos.slice(0, 10) : [],
    commits: Array.isArray(session.commits) ? session.commits.slice(0, 15) : [],
    messages: Array.isArray(session.messages) ? session.messages.slice(-200) : [],
    pdfFile: session.pdfFile || "",
    pdfPath: session.pdfPath || "",
    pdfSizeBytes: Number(session.pdfSizeBytes || 0)
  };

  if (exportPdf) {
    try {
      const pdfRes = await generatePdfFromSession(entry);
      if (pdfRes && pdfRes.ok) {
        entry.pdfFile = pdfRes.pdfFile;
        entry.pdfPath = pdfRes.pdfPath;
        entry.pdfSizeBytes = pdfRes.pdfSizeBytes;
      }
    } catch (pdfErr) {
      return { ok: false, error: "PDF-Export fehlgeschlagen: " + (pdfErr && pdfErr.message ? pdfErr.message : String(pdfErr)) };
    }
  }

  const idx = arr.findIndex((x) => x && x.id === entry.id);
  if (idx >= 0) {
    if (!entry.pdfPath && arr[idx].pdfPath) {
      entry.pdfPath = arr[idx].pdfPath;
      entry.pdfFile = arr[idx].pdfFile;
      entry.pdfSizeBytes = arr[idx].pdfSizeBytes;
    }
    arr[idx] = entry;
  } else {
    arr.unshift(entry);
  }
  await fsp.writeFile(sessionsPath, JSON.stringify(arr.slice(0, 150), null, 2), "utf8");
  const merged = await loadMergedAgentHistory();
  return { ok: true, entry, items: merged.items, backupDir: merged.dir, savedAt: formatBerlinNow() };
});

ipcMain.handle("tc:historyExportPdf", async (_ev, payload) => {
  const sessionId = String(payload?.sessionId || "").trim();
  const { dir, items } = await loadMergedAgentHistory();
  const target = items.find((x) => x && x.id === sessionId);
  if (!target) return { ok: false, error: "Verlauf nicht gefunden." };

  const pdfRes = await generatePdfFromSession(target);
  if (!pdfRes.ok) return { ok: false, error: "PDF konnte nicht erzeugt werden." };

  // Falls lokaler Verlauf, PDF-Pfad direkt sichern
  if (target.source === "local_agent") {
    const sessionsPath = path.join(dir, "sessions.json");
    const arr = await readJsonSafe(sessionsPath, []);
    const idx = arr.findIndex((x) => x && x.id === sessionId);
    if (idx >= 0) {
      arr[idx].pdfFile = pdfRes.pdfFile;
      arr[idx].pdfPath = pdfRes.pdfPath;
      arr[idx].pdfSizeBytes = pdfRes.pdfSizeBytes;
      await fsp.writeFile(sessionsPath, JSON.stringify(arr, null, 2), "utf8");
    }
  }
  await shell.openPath(pdfRes.pdfPath);
  return { ok: true, ...pdfRes, exportedAt: formatBerlinNow() };
});

ipcMain.handle("tc:historyImportPdf", async () => {
  const pick = await dialog.showOpenDialog(mainWindow, {
    title: "PDF in Agent-Historie Backup importieren",
    properties: ["openFile"],
    filters: [{ name: "PDF-Dokumente", extensions: ["pdf"] }]
  });
  if (pick.canceled || !pick.filePaths || !pick.filePaths.length) {
    return { ok: false, canceled: true };
  }
  const srcPath = pick.filePaths[0];
  const baseName = path.basename(srcPath);
  const safeName = `${Date.now()}_${baseName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const pdfDir = getAgentHistoryPdfsDir();
  await fsp.mkdir(pdfDir, { recursive: true });
  const destPath = path.join(pdfDir, safeName);
  await fsp.copyFile(srcPath, destPath);
  const st = await fsp.stat(destPath);

  const nowIso = new Date().toISOString();
  const entry = {
    id: `pdf_${Date.now()}`,
    title: baseName.replace(/\.pdf$/i, ""),
    source: "local_agent",
    createdAt: formatBerlinNow(),
    createdAtIso: nowIso,
    updatedAt: formatBerlinNow(),
    updatedAtIso: nowIso,
    summary: `Importiertes PDF-Backup (${baseName}, ${Math.round(st.size / 1024)} KB).`,
    repos: ["FitnessKindTogetherCoding"],
    commits: [],
    pdfFile: `pdfs/${safeName}`,
    pdfPath: destPath,
    pdfSizeBytes: st.size,
    messages: [
      {
        role: "agent",
        author: "Agent-Historie Backup",
        timestamp: formatBerlinNow(),
        text: `PDF-Dokument "${baseName}" wurde erfolgreich im lokalen Agent-Historie Backup gesichert.`
      }
    ]
  };

  const sessionsPath = path.join(getAgentHistoryDir(), "sessions.json");
  const arr = await readJsonSafe(sessionsPath, []);
  arr.unshift(entry);
  await fsp.writeFile(sessionsPath, JSON.stringify(arr.slice(0, 150), null, 2), "utf8");
  const merged = await loadMergedAgentHistory();
  return { ok: true, entry, items: merged.items };
});

ipcMain.handle("tc:historySyncGitHub", async () => {
  const cfg = readConfig();
  const owner = cfg.githubOwner || DEFAULT_OWNER;
  const slug = `${owner}/${SELF_REPO_NAME}`;
  const gh = await checkGhAuthCached(true);
  if (!gh.ok) {
    const merged = await loadMergedAgentHistory();
    return {
      ok: false,
      ghRequired: true,
      items: merged.items,
      backupDir: merged.dir,
      error: "Fuer den Live-Abruf neuer Agent-PDFs von GitHub bitte einmalig 'gh auth login --web' ausfuehren (lokale & mitgelieferte Verlaeufe sind bereits sichtbar)."
    };
  }
  const res = await execAsync(
    "gh",
    ["api", `repos/${slug}/contents/agent-history/index.json?ref=main`, "-H", "Accept: application/vnd.github.raw+json", "-H", "Cache-Control: no-cache"],
    { timeout: 10000 }
  );
  if (!res.ok || !res.stdout) {
    const merged = await loadMergedAgentHistory();
    return { ok: false, items: merged.items, backupDir: merged.dir, error: res.stderr || "GitHub agent-history/index.json noch nicht vorhanden." };
  }
  try {
    const parsed = JSON.parse(res.stdout);
    if (Array.isArray(parsed)) {
      const dir = getAgentHistoryDir();
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(path.join(dir, "github-index.json"), JSON.stringify(parsed, null, 2), "utf8");
    }
  } catch (err) {
    return { ok: false, error: "Ungueltiges JSON in agent-history/index.json: " + err.message };
  }
  const merged = await loadMergedAgentHistory();
  return { ok: true, items: merged.items, backupDir: merged.dir, syncedAt: formatBerlinNow() };
});

ipcMain.handle("tc:historyOpenPdf", async (_ev, payload) => {
  const pdfPath = String(payload?.pdfPath || "").trim();
  const pdfFile = String(payload?.pdfFile || "").trim().replace(/^\/+/, "");

  // 1. Direkt vorhandene lokale Datei öffnen
  if (pdfPath && fs.existsSync(pdfPath)) {
    await shell.openPath(pdfPath);
    return { ok: true, openedPath: pdfPath };
  }

  const localCachePath = pdfFile ? path.join(getAgentHistoryDir(), pdfFile) : "";
  if (localCachePath && fs.existsSync(localCachePath)) {
    await shell.openPath(localCachePath);
    return { ok: true, openedPath: localCachePath };
  }

  // 2. Falls mitgeliefert in app.asar -> erst in userData extrahieren (Windows shell.openPath kann nicht direkt aus asar öffnen!)
  const bundledPath = pdfFile ? path.join(__dirname, "agent-history", pdfFile) : "";
  if (bundledPath && fs.existsSync(bundledPath)) {
    await fsp.mkdir(path.dirname(localCachePath), { recursive: true });
    const buf = await fsp.readFile(bundledPath);
    await fsp.writeFile(localCachePath, buf);
    await shell.openPath(localCachePath);
    return { ok: true, openedPath: localCachePath, source: "bundled" };
  }

  // 3. Live von GitHub herunterladen (base64 contents API)
  if (pdfFile) {
    const cfg = readConfig();
    const owner = cfg.githubOwner || DEFAULT_OWNER;
    const slug = `${owner}/${SELF_REPO_NAME}`;
    const gh = await checkGhAuthCached(true);
    if (!gh.ok) {
      return { ok: false, ghRequired: true, error: "PDF liegt auf GitHub — bitte einmalig 'gh auth login --web' ausfuehren." };
    }
    const res = await execAsync(
      "gh",
      ["api", `repos/${slug}/contents/agent-history/${pdfFile}?ref=main`, "-H", "Cache-Control: no-cache"],
      { timeout: 25000 }
    );
    if (res.ok && res.stdout) {
      try {
        const obj = JSON.parse(res.stdout);
        if (obj && obj.content) {
          const buf = Buffer.from(String(obj.content).replace(/\s+/g, ""), "base64");
          await fsp.mkdir(path.dirname(localCachePath), { recursive: true });
          await fsp.writeFile(localCachePath, buf);
          await shell.openPath(localCachePath);
          return { ok: true, openedPath: localCachePath, source: "github" };
        }
      } catch (_) {}
    }
  }
  return { ok: false, error: "PDF-Datei wurde lokal und auf GitHub nicht gefunden." };
});

ipcMain.handle("tc:historyDeleteLocal", async (_ev, payload) => {
  const sessionId = String(payload?.sessionId || "").trim();
  const sessionsPath = path.join(getAgentHistoryDir(), "sessions.json");
  const arr = await readJsonSafe(sessionsPath, []);
  const filtered = (Array.isArray(arr) ? arr : []).filter((x) => x && x.id !== sessionId);
  await fsp.writeFile(sessionsPath, JSON.stringify(filtered, null, 2), "utf8");
  const merged = await loadMergedAgentHistory();
  return { ok: true, items: merged.items };
});
