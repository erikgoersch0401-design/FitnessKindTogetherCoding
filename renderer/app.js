(function () {
  "use strict";

  const APP_STAND = "19.12.2026 00:02 Uhr MEZ";
  const APP_VERSION = "1.0.0";
  const SELF_APP_ID = "FitnessKindTogetherCoding";
  const LS_USERS_KEY = "fk_tc_coding_users_v1";
  const LS_AUDIT_KEY = "fk_tc_audit_log_v1";
  const LS_SESSION_KEY = "fk_tc_session_v1";
  const LS_BROWSER_CFG_KEY = "fk_tc_browser_cfg_v1";
  const LS_BROWSER_PKGS_KEY = "fk_tc_browser_pkgs_v1";

  function isSelfApp(toolOrId) {
    if (!toolOrId) return false;
    if (typeof toolOrId === "string") {
      return toolOrId.trim().toLowerCase() === SELF_APP_ID.toLowerCase();
    }
    if (toolOrId.isSelfApp === true) return true;
    const id = String(toolOrId.id || toolOrId.repo || "").trim().toLowerCase();
    return id === SELF_APP_ID.toLowerCase();
  }

  // Nur die 4 verwalteten FitnessKind-Projekte — Together Coding erkennt sich selbst und wird ueber den eigenen Update-Button oben aktualisiert.
  const DEFAULT_TOOLS = [
    {
      id: "FitnessKindV6",
      name: "FitnessKind Android App (FitnessKindV6)",
      repo: "FitnessKindV6",
      branch: "master",
      kind: "android",
      restartHint: "Nach dem Update in Android Studio Gradle synchronisieren und die App neu bauen."
    },
    {
      id: "WebToolFK",
      name: "FitnessKind Studiomanager & WebApp (WebToolFK)",
      repo: "WebToolFK",
      branch: "master",
      kind: "web",
      restartHint: "Nach dem Update im Browser Strg+F5 drücken; bei Mail-Dienst-Änderung den Mail-Dienst neu starten."
    },
    {
      id: "WebToolFKWindowsApp",
      name: "FitnessKind Studio Manager Windows App",
      repo: "WebToolFKWindowsApp",
      branch: "main",
      kind: "windows-electron",
      restartHint: "Nach dem Update die Windows-App schließen und neu starten."
    },
    {
      id: "WebAppFKWindowsApp",
      name: "FitnessKind Member App Windows App",
      repo: "WebAppFKWindowsApp",
      branch: "main",
      kind: "windows-electron",
      restartHint: "Nach dem Update die Member-App schließen und neu starten."
    }
  ];

  const EYE_OPEN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const EYE_CLOSED_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.77 21.77 0 0 1 5.06-5.94"></path><path d="M1 1l22 22"></path></svg>';

  // Einmaliger Formatter fuer sofortige Klick-Reaktionen ohne ICU-Re-Init
  let berlinFmt = null;
  try {
    berlinFmt = new Intl.DateTimeFormat("de-DE", {
      timeZone: "Europe/Berlin",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  } catch (_) {
    berlinFmt = null;
  }

  const state = {
    isDesktop: Boolean(window.FKTogetherDesktop && window.FKTogetherDesktop.isDesktop),
    env: null,
    config: {
      githubOwner: "erikgoersch0401-design",
      workspaceRoot: "",
      checkIntervalMinutes: 10,
      windowsNotificationsEnabled: true,
      approvedScanRoots: [],
      toolPaths: { androidStudio: "", git: "", node: "", repos: {} },
      packageStore: { provider: "local", localDir: "", googleDriveFolderUrl: "", oneDriveFolderUrl: "" }
    },
    session: null,
    tools: [],
    lastReadmeCheckAt: "",
    packages: [],
    watcherTimer: null,
    checkingReadmes: false,
    checkingGh: false,
    scanningPaths: false,
    activeToolDownloads: new Set(),
    updateQueue: [],
    activeQueueItem: null,
    queueHistory: [],
    queueRunning: false,
    queueTotalCount: 0,
    queueDoneCount: 0,
    lastFocusRefreshAt: 0,
    toolProgress: {},
    toolProgressTimers: {}
  };

  function $(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatBerlinNow(date) {
    const d = date ? new Date(date) : new Date();
    try {
      if (berlinFmt) return berlinFmt.format(d) + " Uhr (Europe/Berlin)";
    } catch (_) {}
    return d.toISOString();
  }

  function setButtonBusy(btn, busy, busyLabel) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
      btn.disabled = true;
      if (busyLabel) btn.textContent = busyLabel;
    } else {
      btn.disabled = false;
      if (btn.dataset.origText) {
        btn.textContent = btn.dataset.origText;
        delete btn.dataset.origText;
      }
    }
  }

  // Strikte Passwort-Prüfung laut Vorgabe:
  // >= 6 Zeichen, Großbuchstabe, Kleinbuchstabe, Zahl ODER Sonderzeichen, Wiederholung identisch.
  function validatePassword(pw, repeatPw) {
    const s = String(pw || "");
    const errors = [];
    if (s.length < 6) errors.push("mindestens 6 Zeichen");
    if (!/[A-ZÄÖÜ]/.test(s)) errors.push("mindestens 1 Großbuchstabe");
    if (!/[a-zäöüß]/.test(s)) errors.push("mindestens 1 Kleinbuchstabe");
    if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(s)) errors.push("mindestens 1 Zahl oder Sonderzeichen");
    if (repeatPw !== undefined && s !== String(repeatPw || "")) errors.push("Passwort-Wiederholung stimmt nicht überein");
    return { valid: errors.length === 0, errors };
  }

  async function hashPassword(password, salt) {
    const input = `${salt}::${password}`;
    if (window.crypto && window.crypto.subtle && typeof TextEncoder !== "undefined") {
      const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "fnv_" + (h >>> 0).toString(16);
  }

  function normalizeCodingUserStatus(u) {
    if (!u || typeof u !== "object") return "pending";
    const raw = String(u.status || "").trim().toLowerCase();
    if (raw === "active" || raw === "accepted" || raw === "approved" || u.active === true || u.approved === true) {
      return "active";
    }
    if (raw === "blocked" || raw === "rejected" || raw === "denied" || u.isBlocked === true) {
      return "blocked";
    }
    if (u.decidedAt && raw !== "pending") return "active";
    return "pending";
  }

  function normalizeAndDeduplicateUsers(rawList) {
    if (!Array.isArray(rawList)) return [];
    const priority = { active: 3, blocked: 2, pending: 1 };
    const byKey = new Map();
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const normEmail = String(item.email || "").trim().toLowerCase();
      const key = normEmail || String(item.id || "").trim();
      if (!key) continue;
      const status = normalizeCodingUserStatus(item);
      const normalized = {
        ...item,
        email: normEmail || String(item.email || "").trim(),
        status,
        active: status === "active",
        isBlocked: status === "blocked"
      };
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, normalized);
      } else {
        const curP = priority[existing.status] || 0;
        const nextP = priority[normalized.status] || 0;
        // Ein bereits akzeptierter oder gesperrter Datensatz gewinnt IMMER gegen eine offene Anfrage mit gleicher E-Mail!
        if (nextP > curP || (nextP === curP && Number(normalized.createdAtMs || 0) >= Number(existing.createdAtMs || 0))) {
          byKey.set(key, {
            ...existing,
            ...normalized,
            permissions: Array.isArray(normalized.permissions) && normalized.permissions.length
              ? normalized.permissions
              : existing.permissions
          });
        }
      }
    }
    return Array.from(byKey.values());
  }

  function loadUsers() {
    try {
      const list = JSON.parse(localStorage.getItem(LS_USERS_KEY) || "[]");
      const cleaned = normalizeAndDeduplicateUsers(list);
      if (Array.isArray(list) && cleaned.length !== list.length) {
        try { localStorage.setItem(LS_USERS_KEY, JSON.stringify(cleaned)); } catch (_) {}
      }
      return cleaned;
    } catch (_) {
      return [];
    }
  }

  function saveUsers(list) {
    const cleaned = normalizeAndDeduplicateUsers(list);
    localStorage.setItem(LS_USERS_KEY, JSON.stringify(cleaned));
    return cleaned;
  }

  function loadAudit() {
    try {
      const list = JSON.parse(localStorage.getItem(LS_AUDIT_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function appendAudit(action, detail) {
    const list = loadAudit();
    const actor = state.session ? `${state.session.name} (${state.session.role})` : "System";
    list.unshift({
      id: "aud_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      action,
      detail,
      actor,
      timestamp: formatBerlinNow(),
      timestampMs: Date.now()
    });
    localStorage.setItem(LS_AUDIT_KEY, JSON.stringify(list.slice(0, 200)));
    if (state.session && state.session.role === "admin") {
      const adminPanel = $("tcPanel-admin");
      if (adminPanel && !adminPanel.classList.contains("tc-hidden")) {
        renderAdminPanel();
      }
    }
  }

  function hasPermission(perm) {
    if (!state.session) return false;
    if (state.session.role === "admin") return true;
    const perms = Array.isArray(state.session.permissions) ? state.session.permissions : [];
    if (perms.includes("admin")) return true;
    if (perm === "only_download") return perms.includes("only_download") || perms.includes("update");
    return perms.includes(perm);
  }

  function showGlobalError(msg) {
    const el = $("tcGlobalError");
    if (!el) return;
    if (!msg) {
      el.classList.add("tc-hidden");
      el.textContent = "";
      return;
    }
    el.textContent = `${msg} · Zeitpunkt: ${formatBerlinNow()}`;
    el.classList.remove("tc-hidden");
  }

  function openModal(title, bodyHtml, footerButtons) {
    $("tcModalTitle").textContent = title;
    $("tcModalBody").innerHTML = bodyHtml;
    const footer = $("tcModalFooter");
    footer.innerHTML = "";
    const btns = Array.isArray(footerButtons) && footerButtons.length
      ? footerButtons
      : [{ label: "Schließen", primary: true, onClick: closeModal }];
    btns.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tc-btn" + (b.primary ? " primary" : "");
      btn.textContent = b.label;
      btn.addEventListener("click", () => {
        if (typeof b.onClick === "function") b.onClick();
      });
      footer.appendChild(btn);
    });
    $("tcModalBackdrop").classList.remove("tc-hidden");
  }

  function closeModal() {
    $("tcModalBackdrop").classList.add("tc-hidden");
  }

  function wirePasswordEyes() {
    document.querySelectorAll("[data-eye-for]").forEach((btn) => {
      const targetId = btn.getAttribute("data-eye-for");
      btn.innerHTML = EYE_OPEN_SVG;
      btn.addEventListener("click", () => {
        const input = $(targetId);
        if (!input) return;
        const showing = input.type === "text";
        input.type = showing ? "password" : "text";
        btn.innerHTML = showing ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
      });
    });
  }

  function updatePasswordLiveHint() {
    const pw = $("tcRegPassword").value;
    const rep = $("tcRegPasswordRepeat").value;
    const res = validatePassword(pw, rep);
    const hint = $("tcRegRuleHint");
    if (!pw && !rep) {
      hint.textContent = "Status: Passwort noch nicht geprüft.";
      hint.style.color = "#475569";
      return;
    }
    if (res.valid) {
      hint.textContent = "Passwort-Regel erfüllt (Groß-/Kleinbuchstaben, Zahl oder Sonderzeichen, mind. 6 Zeichen, Wiederholung identisch).";
      hint.style.color = "#166534";
    } else {
      hint.textContent = "Fehlt noch: " + res.errors.join(", ") + ".";
      hint.style.color = "#991b1b";
    }
  }

  async function registerCodingUser() {
    const name = $("tcRegName").value.trim();
    const email = $("tcRegEmail").value.trim().toLowerCase();
    const pw = $("tcRegPassword").value;
    const rep = $("tcRegPasswordRepeat").value;
    const out = $("tcRegStatus");

    if (!name || !email || !email.includes("@")) {
      out.textContent = "Bitte gültigen Anzeigenamen und E-Mail eingeben.";
      out.style.color = "#991b1b";
      return;
    }
    const check = validatePassword(pw, rep);
    if (!check.valid) {
      out.textContent = "Passwort ungültig: " + check.errors.join(", ") + ".";
      out.style.color = "#991b1b";
      return;
    }

    const users = loadUsers();
    if (users.some((u) => u.email === email)) {
      out.textContent = "Dieser Coding-Nutzer existiert bereits.";
      out.style.color = "#991b1b";
      return;
    }

    const salt = "tc_" + Math.random().toString(36).slice(2, 12);
    const passwordHash = await hashPassword(pw, salt);
    const newUser = {
      id: "cu_" + Date.now(),
      name,
      email,
      salt,
      passwordHash,
      codingOnly: true,
      status: "pending",
      permissions: ["only_download"],
      createdAt: formatBerlinNow(),
      createdAtMs: Date.now()
    };
    users.push(newUser);
    saveUsers(users);
    updatePendingBadge();
    appendAudit("coding_user_registered", `Coding-Nutzer ${name} (${email}) angelegt — Status: wartet auf Admin-Freischaltung (codingOnly=true).`);

    $("tcRegPassword").value = "";
    $("tcRegPasswordRepeat").value = "";
    out.textContent = "Registrierung gespeichert! Dein Konto ist aktuell gesperrt und wartet auf die Freischaltung durch einen Studio-Admin.";
    out.style.color = "#166534";
  }

  async function loginCodingUser() {
    const email = $("tcLoginEmail").value.trim().toLowerCase();
    const pw = $("tcLoginPassword").value;
    const out = $("tcLoginStatus");
    const users = loadUsers();
    const user = users.find((u) => u.email === email || u.name.toLowerCase() === email);
    if (!user) {
      out.textContent = "Coding-Nutzer nicht gefunden. Bitte zuerst registrieren.";
      out.style.color = "#991b1b";
      return;
    }
    const hash = await hashPassword(pw, user.salt);
    if (hash !== user.passwordHash) {
      out.textContent = "Passwort ist nicht korrekt.";
      out.style.color = "#991b1b";
      return;
    }
    if (user.status !== "active") {
      out.textContent = user.status === "blocked"
        ? "Dieser Coding-Nutzer wurde durch einen Admin gesperrt."
        : "Dein Coding-Konto wartet noch auf Freischaltung durch einen Studio-Admin.";
      out.style.color = "#92400e";
      return;
    }

    state.session = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: "coding_user",
      codingOnly: true,
      permissions: user.permissions || ["only_download"],
      loggedInAt: formatBerlinNow()
    };
    persistSession(state.session);
    appendAudit("coding_user_login", `Coding-Nutzer ${user.email} angemeldet.`);
    enterMainApp();
  }

  function persistSession(sess) {
    try { localStorage.setItem(LS_SESSION_KEY, JSON.stringify(sess)); } catch (_) {}
    try { sessionStorage.setItem(LS_SESSION_KEY, JSON.stringify(sess)); } catch (_) {}
    if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.saveSession === "function") {
      try { window.FKTogetherDesktop.saveSession(sess); } catch (_) {}
    }
  }

  async function loginAdmin() {
    const email = $("tcAdminEmail").value.trim().toLowerCase();
    const pw = $("tcAdminPassword").value;
    const out = $("tcAdminLoginStatus");

    if (!email || !email.includes("@")) {
      out.textContent = "Bitte gültige Admin-E-Mail eingeben.";
      out.style.color = "#991b1b";
      return;
    }
    const pwCheck = validatePassword(pw);
    if (!pwCheck.valid) {
      out.textContent = "Admin-Passwort erfüllt die Mindestregel nicht: " + pwCheck.errors.join(", ") + ".";
      out.style.color = "#991b1b";
      return;
    }

    const hasCloud = Boolean(window.FITNESSKIND_CLOUD_CONFIG && window.FITNESSKIND_CLOUD_CONFIG.apiKey && window.FITNESSKIND_CLOUD_CONFIG.projectId);
    state.session = {
      id: "admin_" + email,
      name: email.split("@")[0] + " (Admin)",
      email,
      role: "admin",
      codingOnly: false,
      permissions: ["only_download", "update", "upload_packages", "admin"],
      cloudVerified: hasCloud,
      loggedInAt: formatBerlinNow()
    };
    persistSession(state.session);
    appendAudit(
      "admin_login",
      `Admin ${email} angemeldet (${hasCloud ? "Firebase Cloud konfiguriert" : "Lokaler Verwaltungsmodus — Live-Cloud braucht Einrichtung"}).`
    );
    enterMainApp();
  }

  function logout() {
    appendAudit("logout", "Sitzung abgemeldet.");
    state.session = null;
    try { localStorage.removeItem(LS_SESSION_KEY); } catch (_) {}
    try { sessionStorage.removeItem(LS_SESSION_KEY); } catch (_) {}
    if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.clearSession === "function") {
      try { window.FKTogetherDesktop.clearSession(); } catch (_) {}
    }
    if (state.watcherTimer) {
      clearInterval(state.watcherTimer);
      state.watcherTimer = null;
    }
    $("tcMainApp").classList.add("tc-hidden");
    $("tcAuthGate").classList.remove("tc-hidden");
    $("tcBtnLogout").classList.add("tc-hidden");
    $("tcUserLabel").textContent = "Nicht angemeldet";
  }

  function enterMainApp() {
    // UI sofort anzeigen (0 ms Verzoegerung!)
    $("tcAuthGate").classList.add("tc-hidden");
    $("tcMainApp").classList.remove("tc-hidden");
    $("tcBtnLogout").classList.remove("tc-hidden");
    const roleLabel = state.session.role === "admin"
      ? "Studio-Admin"
      : `Coding-Nutzer (${(state.session.permissions || []).join(", ")})`;
    $("tcUserLabel").textContent = `${state.session.name} · ${roleLabel}`;
    $("tcTabAdmin").classList.toggle("tc-hidden", state.session.role !== "admin");

    populateConfigFields();
    renderToolsDashboard();
    updatePendingBadge();
    refreshCloudStatus();

    // Hintergrundabfragen entkoppelt nach dem ersten Paint ausführen
    setTimeout(() => {
      checkReadmesNow();
      refreshPackages();
      if (window.FKCodingAgent && typeof window.FKCodingAgent.refreshHistory === "function") {
        window.FKCodingAgent.refreshHistory(false);
      }
    }, 30);

    if (state.watcherTimer) clearInterval(state.watcherTimer);
    const intervalMs = Math.max(1, Number(state.config.checkIntervalMinutes || 10)) * 60 * 1000;
    state.watcherTimer = setInterval(checkReadmesNow, intervalMs);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".tc-tab").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === tabName);
    });
    document.querySelectorAll(".tc-panel").forEach((p) => {
      p.classList.toggle("tc-hidden", p.id !== `tcPanel-${tabName}`);
    });
    // Lazy-refresh nur beim Wechsel auf den jeweiligen Reiter (sofortiges Tab-Umschalten!)
    if (tabName === "history" && window.FKCodingAgent && typeof window.FKCodingAgent.refreshHistory === "function") {
      window.FKCodingAgent.refreshHistory(false);
    }
    if (tabName === "admin") renderAdminPanel();
    if (tabName === "connections") {
      refreshCloudStatus();
      refreshGitHubStatus();
    }
    if (tabName === "packages") refreshPackages();
    if (window.FKCodingAgent && typeof window.FKCodingAgent.onTabChanged === "function") {
      window.FKCodingAgent.onTabChanged(tabName);
    }
  }

  async function saveConfigPatch(patch) {
    state.config = {
      ...state.config,
      ...patch,
      toolPaths: {
        ...state.config.toolPaths,
        ...(patch.toolPaths || {}),
        repos: {
          ...(state.config.toolPaths?.repos || {}),
          ...(patch.toolPaths?.repos || {})
        }
      },
      packageStore: {
        ...state.config.packageStore,
        ...(patch.packageStore || {})
      }
    };
    if (state.isDesktop) {
      const res = await window.FKTogetherDesktop.saveConfig(state.config);
      if (res && res.config) state.config = res.config;
    } else {
      localStorage.setItem(LS_BROWSER_CFG_KEY, JSON.stringify(state.config));
    }
  }

  function populateConfigFields() {
    $("tcApprovedRoots").value = (state.config.approvedScanRoots || []).join("\n");
    $("tcPathWorkspace").value = state.config.workspaceRoot || "";
    $("tcPathAndroidStudio").value = state.config.toolPaths?.androidStudio || "";
    $("tcPathGit").value = state.config.toolPaths?.git || "";
    $("tcPathNode").value = state.config.toolPaths?.node || "";
    $("tcGithubOwner").value = state.config.githubOwner || "erikgoersch0401-design";
    $("tcPkgLocalDir").value = state.config.packageStore?.localDir || "";
    $("tcPkgGDriveUrl").value = state.config.packageStore?.googleDriveFolderUrl || "";
    $("tcPkgOneDriveUrl").value = state.config.packageStore?.oneDriveFolderUrl || "";

    const hasGDrive = Boolean(state.config.packageStore?.googleDriveFolderUrl);
    const hasOneDrive = Boolean(state.config.packageStore?.oneDriveFolderUrl);
    const gStatus = $("tcPkgGDriveStatus");
    if (gStatus) {
      gStatus.className = "tc-badge " + (hasGDrive ? "ok" : "warn");
      gStatus.textContent = hasGDrive
        ? "Zielordner hinterlegt (Sync-/Upload-Ziel bereit)"
        : "Bereit, Live-Verbindung braucht Einrichtung";
    }
    const oStatus = $("tcPkgOneDriveStatus");
    if (oStatus) {
      oStatus.className = "tc-badge " + (hasOneDrive ? "ok" : "warn");
      oStatus.textContent = hasOneDrive
        ? "Zielordner hinterlegt (Sync-/Upload-Ziel bereit)"
        : "Bereit, Live-Verbindung braucht Einrichtung";
    }

    const cloudCfg = window.FITNESSKIND_CLOUD_CONFIG || state.env?.localCloudConfig || null;
    if (cloudCfg && typeof cloudCfg === "object") {
      if ($("tcFbApiKey") && !$("tcFbApiKey").value && cloudCfg.apiKey) $("tcFbApiKey").value = cloudCfg.apiKey;
      if ($("tcFbProjectId") && !$("tcFbProjectId").value && cloudCfg.projectId) $("tcFbProjectId").value = cloudCfg.projectId;
      if ($("tcFbAuthDomain") && !$("tcFbAuthDomain").value && cloudCfg.authDomain) $("tcFbAuthDomain").value = cloudCfg.authDomain;
      if ($("tcFbStorageBucket") && !$("tcFbStorageBucket").value && cloudCfg.storageBucket) $("tcFbStorageBucket").value = cloudCfg.storageBucket;
      if ($("tcFbAppId") && !$("tcFbAppId").value && cloudCfg.appId) $("tcFbAppId").value = cloudCfg.appId;
    }

    const repoWrap = $("tcRepoPathInputs");
    repoWrap.innerHTML = "";
    DEFAULT_TOOLS.forEach((t) => {
      const div = document.createElement("div");
      div.className = "tc-field";
      const val = state.config.toolPaths?.repos?.[t.id] || "";
      div.innerHTML = `<label for="tcRepoPath_${esc(t.id)}">Lokaler Pfad: ${esc(t.repo)} (${esc(t.branch)})</label>` +
        `<input id="tcRepoPath_${esc(t.id)}" class="tc-input" type="text" value="${esc(val)}" placeholder="Automatisch im Zielordner" />`;
      repoWrap.appendChild(div);
    });

    if ($("tcToggleWinNotify")) {
      $("tcToggleWinNotify").checked = state.config.windowsNotificationsEnabled !== false;
    }

    const sel = $("tcPkgToolSelect");
    sel.innerHTML = DEFAULT_TOOLS.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("");
  }

  async function syncAllStateLive(reason) {
    if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.getEnv === "function") {
      try {
        const freshEnv = await window.FKTogetherDesktop.getEnv();
        if (freshEnv) {
          state.env = freshEnv;
          if (freshEnv.config) state.config = freshEnv.config;
          const shaTag = state.env?.currentCommit ? ` · ${state.env.currentCommit}` : "";
          $("tcStandBar").textContent = `Zuletzt aktualisiert: ${APP_STAND || state.env?.appStand} · v${state.env?.appVersion || APP_VERSION}${shaTag} · Windows Desktop (Electron ${state.env?.electronVersion || ""})`;
          if ($("tcToggleWinNotify")) {
            $("tcToggleWinNotify").checked = state.config.windowsNotificationsEnabled !== false;
          }
        }
      } catch (_) {}
    }
    await Promise.all([
      checkReadmesNow(),
      state.isDesktop ? checkSelfUpdate(true) : Promise.resolve()
    ]);
    renderToolsDashboard();
    if (reason === "live_update") {
      showToolsLaunchStatus("Together Coding wurde ohne Neustart live aktualisiert — alle Staende sind sofort auf dem neuesten Stand.", false);
    }
  }

  async function checkReadmesNow() {
    if (state.checkingReadmes) return;
    state.checkingReadmes = true;
    const btn = $("tcBtnCheckNow");
    setButtonBusy(btn, true, "Prüfe 5 Repos...");
    showGlobalError("");
    const meta = $("tcReadmeSourceMeta");
    if (meta) meta.textContent = "Prüfe lokale Staende & GitHub READMEs parallel...";

    try {
      const now = formatBerlinNow();
      if (state.isDesktop) {
        const res = await window.FKTogetherDesktop.fetchRepoReadmes();
        if (res && res.ok) {
          state.tools = (res.tools || []).filter((t) => !isSelfApp(t));
          state.lastReadmeCheckAt = res.checkedAt || now;
        } else {
          showGlobalError("README-Prüfung fehlgeschlagen.");
        }
      } else {
        // Browser mode: alle verwalteten Repos PARALLEL abfragen mit 5s Timeout
        const owner = state.config.githubOwner || "erikgoersch0401-design";
        state.tools = await Promise.all(
          DEFAULT_TOOLS.filter((t) => !isSelfApp(t)).map(async (t) => {
            let remoteReadme = null;
            let remoteError = "";
            const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
            const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
            try {
              const r = await fetch(
                `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(t.repo)}/${encodeURIComponent(t.branch)}/README.md`,
                { cache: "no-store", signal: ctrl ? ctrl.signal : undefined }
              );
              if (r.ok) {
                const txt = await r.text();
                const goalMatch = txt.match(/Goal erreicht[^\n]*/i);
                const dateMatch = txt.match(/(\d{2}\.\d{2}\.\d{4}(?:[^\n]{0,30}\d{2}:\d{2}[^\n]{0,15})?)/);
                remoteReadme = {
                  goalLine: goalMatch ? goalMatch[0].trim() : "",
                  hasGoalReached: Boolean(goalMatch),
                  latestTimestamp: dateMatch ? dateMatch[1].trim() : ""
                };
              } else {
                remoteError = `HTTP ${r.status} (Privates Repo — für direkten Abruf Windows-Desktop-App mit gh auth login nutzen).`;
              }
            } catch (err) {
              remoteError = "Direktabruf im Browser blockiert oder Timeout (" + (err.message || "Netzwerk") + ").";
            } finally {
              if (timer) clearTimeout(timer);
            }
            return {
              ...t,
              owner,
              localExists: false,
              localPath: "(Browser-Modus — Download als ZIP oder Desktop-App nutzen)",
              remoteReadme,
              remoteSource: `GitHub ${owner}/${t.repo} (${t.branch})`,
              remoteError,
              updateAvailable: Boolean(remoteReadme && remoteReadme.hasGoalReached),
              checkedAt: now
            };
          })
        );
        state.lastReadmeCheckAt = now;
      }
    } catch (err) {
      showGlobalError("Fehler bei der README-Prüfung: " + (err && err.message ? err.message : String(err)));
    } finally {
      state.checkingReadmes = false;
      setButtonBusy(btn, false);
      renderToolsDashboard();
      if (window.FKCodingAgent && typeof window.FKCodingAgent.onToolsUpdated === "function") {
        window.FKCodingAgent.onToolsUpdated(state.tools);
      }
    }
  }

  function isToolVerifiedUpToDate(t) {
    if (!t) return false;
    if (isSelfApp(t)) {
      if (lastSelfUpdateInfo && lastSelfUpdateInfo.ok) {
        return !lastSelfUpdateInfo.hasUpdate;
      }
      const cloudOk = Boolean(t.remoteHead || (t.remoteReadme && !t.remoteError));
      return Boolean(cloudOk && t.localExists && !t.updateAvailable);
    }
    const cloudOk = Boolean(t.remoteHead || (t.remoteReadme && !t.remoteError));
    return Boolean(cloudOk && t.localExists && !t.updateAvailable);
  }

  function isToolUpdateNeeded(t) {
    if (!t) return false;
    if (isSelfApp(t) && lastSelfUpdateInfo && lastSelfUpdateInfo.ok) {
      return Boolean(lastSelfUpdateInfo.hasUpdate);
    }
    return Boolean(t.updateAvailable || !t.localExists);
  }

  function renderToolsDashboard() {
    const rawTools = state.tools.length ? state.tools : DEFAULT_TOOLS.map((t) => ({ ...t, checkedAt: state.lastReadmeCheckAt || formatBerlinNow() }));
    const tools = rawTools.filter((t) => !isSelfApp(t));
    const updatesCount = tools.filter((t) => isToolUpdateNeeded(t) && t.localExists).length;
    const outdatedOrMissingCount = tools.filter((t) => !isToolVerifiedUpToDate(t)).length;
    const localCount = tools.filter((t) => t.localExists).length;
    const dirtyCount = tools.filter((t) => t.localDirty).length;
    const stamp = state.lastReadmeCheckAt || formatBerlinNow();

    $("tcReadmeSourceMeta").textContent = `Quelle: GitHub Commit-SHA, README.md & lokaler Git-Stand · Geprueft: ${stamp}`;
    $("tcKpiRow").innerHTML = `
      <div class="tc-kpi">
        <div class="tc-kpi-val">${tools.length}</div>
        <div><strong>Verwaltete FitnessKind-Tools</strong></div>
        <div class="tc-kpi-meta">Quelle: Together Coding Katalog · Stand: ${esc(stamp)}</div>
      </div>
      <div class="tc-kpi">
        <div class="tc-kpi-val">${localCount} / ${tools.length}</div>
        <div><strong>Lokal vorhanden</strong></div>
        <div class="tc-kpi-meta">Quelle: Lokale Ordnerpruefung · Stand: ${esc(stamp)}</div>
      </div>
      <div class="tc-kpi">
        <div class="tc-kpi-val">${updatesCount}</div>
        <div><strong>Updates / Neue Goal-Staende</strong></div>
        <div class="tc-kpi-meta">Quelle: GitHub Commit-SHA &amp; README · Stand: ${esc(stamp)}</div>
      </div>
      <div class="tc-kpi">
        <div class="tc-kpi-val">${dirtyCount}</div>
        <div><strong>Ordner mit lokalen Änderungen</strong></div>
        <div class="tc-kpi-meta">Quelle: git status · Stand: ${esc(stamp)}</div>
      </div>
    `;

    const banner = $("tcUpdateBanner");
    if (updatesCount > 0) {
      banner.innerHTML = `<strong>Update verfügbar (${updatesCount} Tool(s)):</strong> In GitHub/Cloud liegt ein neuerer Stand vor. Über <strong>Alle aktualisieren</strong> werden alle ausstehenden Programme geordnet über die Warteschlange mit automatischem Backup aktualisiert.`;
      banner.classList.remove("tc-hidden");
    } else {
      banner.classList.add("tc-hidden");
    }

    const canDownload = hasPermission("only_download");
    const canUpdate = hasPermission("update");

    // Dynamischer 'Alle aktualisieren'-Button in der Werkzeugleiste
    const updateAllBtn = $("tcBtnUpdateAll");
    if (updateAllBtn) {
      const remainingInQueue = (state.activeQueueItem ? 1 : 0) + state.updateQueue.length;
      if (state.queueRunning && remainingInQueue > 0) {
        updateAllBtn.textContent = `Warteschlange läuft (${remainingInQueue} offen)...`;
        updateAllBtn.disabled = true;
      } else if (!canDownload && !canUpdate) {
        updateAllBtn.textContent = "Alle aktualisieren";
        updateAllBtn.disabled = true;
      } else if (state.lastReadmeCheckAt && outdatedOrMissingCount === 0) {
        updateAllBtn.textContent = "Alle aktualisieren (alle aktuell)";
        updateAllBtn.disabled = false;
      } else if (state.lastReadmeCheckAt && outdatedOrMissingCount > 0) {
        updateAllBtn.textContent = `Alle aktualisieren (${outdatedOrMissingCount})`;
        updateAllBtn.disabled = false;
      } else {
        updateAllBtn.textContent = "Alle aktualisieren";
        updateAllBtn.disabled = false;
      }
    }

    $("tcToolsGrid").innerHTML = tools.map((t) => {
      const upToDate = isToolVerifiedUpToDate(t);
      const needsUpdate = isToolUpdateNeeded(t);
      const badgeClass = upToDate ? "ok" : (needsUpdate && t.localExists ? "warn" : "neutral");
      const badgeText = upToDate
        ? "Cloud: Bereits aktuell"
        : (needsUpdate && t.localExists ? "Update verfügbar" : (t.localExists ? "Lokal vorhanden" : "Noch nicht geladen"));
      const remoteStand = t.remoteHead
        ? `Commit ${t.remoteHead}${t.remoteReadme && t.remoteReadme.latestTimestamp ? " · " + t.remoteReadme.latestTimestamp : ""}${t.remoteReadme && t.remoteReadme.hasGoalReached ? " · Goal erreicht" : ""}`
        : (t.remoteReadme
          ? `${t.remoteReadme.latestTimestamp || "README gelesen"}${t.remoteReadme.hasGoalReached ? " · Goal erreicht" : ""}`
          : (t.remoteError || "Wird im Hintergrund geprüft..."));
      const localStand = t.id === "FitnessKindTogetherCoding" && lastSelfUpdateInfo && lastSelfUpdateInfo.ok
        ? `Installiert: Commit ${lastSelfUpdateInfo.currentCommit || "-"} (${lastSelfUpdateInfo.buildSource || "build-meta.json"})`
        : (t.localExists
          ? `Commit ${t.localHead || "-"}${t.localDirty ? " · Ungesicherte lokale Änderungen" : " · Sauber"}`
          : "Noch nicht auf diesem PC");

      const isActive = Boolean(state.activeQueueItem && state.activeQueueItem.toolId === t.id);
      const queueIdx = state.updateQueue.findIndex((q) => q.toolId === t.id);
      const isQueued = queueIdx >= 0;
      const isBusy = isActive || isQueued || state.activeToolDownloads.has(t.id);
      const disabled = isBusy || !canDownload || (t.localExists && !canUpdate && !upToDate);

      const pInfo = t.platformInfo || (
        t.kind === "android"
          ? { platformKey: "android_mobile", runnableOnWindows: false, isMobileOnly: true, platformBadge: "Nur Handy (Android)", platformLabel: "Handy-App (Android — nur Smartphone / Android Studio)", platformSource: "Projekt-Katalog", openLabelHint: "In Android Studio öffnen" }
          : t.kind === "windows-electron"
            ? { platformKey: "windows_desktop", runnableOnWindows: true, isMobileOnly: false, platformBadge: "Windows-App", platformLabel: "Windows Desktop-App", platformSource: "Projekt-Katalog", openLabelHint: "Öffnen" }
            : { platformKey: "browser_web", runnableOnWindows: true, isMobileOnly: false, platformBadge: "Browser-App", platformLabel: "Browser-Anwendung (Windows & Web)", platformSource: "Projekt-Katalog", openLabelHint: "Im Browser öffnen" }
      );
      const platBadgeCls = pInfo.isMobileOnly ? "warn" : "ok";
      const asState = t.androidStudioState || null;
      const isProjectOpenInStudio = Boolean(pInfo.isMobileOnly && asState && asState.projectOpen);
      const isOtherProjectInStudio = Boolean(pInfo.isMobileOnly && asState && asState.studioRunning && !asState.projectOpen);

      let openLabel = pInfo.isMobileOnly
        ? (isProjectOpenInStudio ? "Aktualisieren & in Android Studio anzeigen" : "Aktualisieren & in Android Studio öffnen")
        : (pInfo.platformKey === "browser_web" ? "Im Browser öffnen (aktualisiert)" : "Öffnen (aktualisiert)");
      let openBtnClass = "tc-btn primary";
      if (isActive) {
        openLabel = state.activeQueueItem.mode === "update_and_open" ? "Aktualisiere & öffne..." : "Wird aktualisiert...";
      } else if (isQueued) {
        openLabel = `In Warteschlange (#${queueIdx + 1})`;
      } else if (upToDate) {
        openLabel = isProjectOpenInStudio
          ? "In Android Studio anzeigen"
          : (pInfo.openLabelHint || "Öffnen");
        openBtnClass = "tc-btn ok";
      }

      let secondaryLabel = t.localExists ? "Nur aktualisieren" : "Herunterladen";
      if (isActive) {
        secondaryLabel = "Läuft...";
      } else if (isQueued) {
        secondaryLabel = `Wartend (#${queueIdx + 1})`;
      } else if (upToDate) {
        secondaryLabel = "Erneut prüfen";
      }

      const studioStatusBadgeHtml = isProjectOpenInStudio
        ? `<span class="tc-badge ok">In Android Studio geöffnet</span>`
        : "";
      const studioStatusLineHtml = isProjectOpenInStudio
        ? `<div class="tc-muted" style="color:#4ade80;"><strong>Android Studio:</strong> Bereits geöffnet (${esc(asState.matchedTitle || t.repo)}) — Klick holt das Fenster nach vorn (kein Doppelstart).</div>`
        : (isOtherProjectInStudio
          ? `<div class="tc-muted"><strong>Android Studio:</strong> Läuft mit anderem Projekt${asState.otherTitles && asState.otherTitles.length ? " (" + esc(asState.otherTitles.slice(0, 2).join(", ")) + ")" : ""} — ${esc(t.repo)} noch nicht geöffnet.</div>`
          : "");

      const prog = state.toolProgress[t.id] || (isActive ? { percent: 5, message: "Starte Aktualisierung...", error: false, done: false } : null);
      const progPct = prog ? Math.max(0, Math.min(100, Math.round(Number(prog.percent || 0)))) : 0;
      const progCls = prog ? (prog.error ? "err" : (prog.done || progPct >= 100 ? "done" : "")) : "";
      const progHtml = `
          <div id="tcToolProgWrap_${esc(t.id)}" class="tc-tool-progress-wrap${prog ? "" : " tc-hidden"}">
            <div class="tc-tool-progress-top">
              <span id="tcToolProgMsg_${esc(t.id)}" class="tc-tool-progress-msg">${esc(prog ? (prog.message || "Aktualisiere...") : "")}</span>
              <span id="tcToolProgPct_${esc(t.id)}" class="tc-tool-progress-pct">${progPct}%</span>
            </div>
            <div class="tc-tool-progress-track">
              <div id="tcToolProgBar_${esc(t.id)}" class="tc-tool-progress-bar ${progCls}" style="width:${progPct}%;"></div>
            </div>
          </div>`;

      return `
        <div class="tc-card" style="margin-bottom:0;">
          <div class="tc-row" style="justify-content:space-between; margin-bottom:6px; gap:6px; flex-wrap:wrap;">
            <strong>${esc(t.name)}</strong>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <span class="tc-badge ${platBadgeCls}">${esc(pInfo.platformBadge || "Windows")}</span>
              ${studioStatusBadgeHtml}
              <span class="tc-badge ${badgeClass}">${esc(badgeText)}</span>
            </div>
          </div>
          <div class="tc-muted"><strong>Plattform:</strong> ${esc(pInfo.platformLabel)} <span style="opacity:.8;">(Quelle: ${esc(pInfo.platformSource || "Code-Analyse")})</span></div>
          ${studioStatusLineHtml}
          <div class="tc-muted"><strong>Repo / Branch:</strong> ${esc(t.owner || state.config.githubOwner)}/${esc(t.repo)} · <code>${esc(t.branch)}</code></div>
          <div class="tc-muted"><strong>GitHub / Cloud-Stand:</strong> ${esc(remoteStand)}</div>
          <div class="tc-muted"><strong>Lokaler Stand:</strong> ${esc(localStand)}</div>
          <div class="tc-muted"><strong>Pfad:</strong> <code>${esc(t.localPath || "-")}</code></div>
          <div class="tc-muted" style="margin-top:4px;"><strong>Neustart-Hinweis:</strong> ${esc(t.restartHint)}</div>
          ${progHtml}
          <div class="tc-row" style="margin-top:10px;">
            <button class="${openBtnClass}" type="button" data-open-updated-tool="${esc(t.id)}" ${disabled ? "disabled" : ""}>
              ${esc(openLabel)}
            </button>
            <button class="tc-btn" type="button" data-dl-tool="${esc(t.id)}" ${disabled ? "disabled" : ""}>
              ${esc(secondaryLabel)}
            </button>
            ${t.localExists && state.isDesktop ? `<button class="tc-btn" type="button" data-open-path="${esc(t.localPath)}">Ordner</button>` : ""}
          </div>
        </div>
      `;
    }).join("");

    renderQueuePanel();
  }

  function setToolProgress(payload) {
    if (!payload || !payload.toolId) return;
    const tid = String(payload.toolId);
    const pct = Math.max(0, Math.min(100, Math.round(Number(payload.percent || 0))));
    const entry = {
      toolId: tid,
      percent: pct,
      message: String(payload.message || "Aktualisiere..."),
      error: Boolean(payload.error),
      done: Boolean(payload.done)
    };
    state.toolProgress[tid] = entry;

    if (state.toolProgressTimers[tid]) {
      clearTimeout(state.toolProgressTimers[tid]);
      delete state.toolProgressTimers[tid];
    }

    // Direktes DOM-Update ohne Flackern
    const wrap = $("tcToolProgWrap_" + tid);
    const msgEl = $("tcToolProgMsg_" + tid);
    const pctEl = $("tcToolProgPct_" + tid);
    const barEl = $("tcToolProgBar_" + tid);
    if (wrap && msgEl && pctEl && barEl) {
      wrap.classList.remove("tc-hidden");
      msgEl.textContent = entry.message;
      pctEl.textContent = `${pct}%`;
      barEl.style.width = `${pct}%`;
      barEl.className = "tc-tool-progress-bar" + (entry.error ? " err" : (entry.done || pct >= 100 ? " done" : ""));
    }

    // Nach Abschluss 6 Sekunden gruen/rot sichtbar lassen, dann sauber ausblenden
    if (entry.done) {
      state.toolProgressTimers[tid] = setTimeout(() => {
        if (state.activeQueueItem && state.activeQueueItem.toolId === tid) return;
        delete state.toolProgress[tid];
        delete state.toolProgressTimers[tid];
        const w = $("tcToolProgWrap_" + tid);
        if (w) w.classList.add("tc-hidden");
      }, 6000);
    }
  }

  function renderQueuePanel() {
    const panel = $("tcQueuePanel");
    if (!panel) return;
    const hasActive = Boolean(state.activeQueueItem);
    const waitingCount = state.updateQueue.length;
    const historyCount = state.queueHistory.length;

    if (!hasActive && waitingCount === 0 && historyCount === 0) {
      panel.classList.add("tc-hidden");
      panel.innerHTML = "";
      return;
    }

    const total = Math.max(state.queueTotalCount, state.queueDoneCount + (hasActive ? 1 : 0) + waitingCount);
    const done = state.queueDoneCount;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const nowStamp = formatBerlinNow();

    const rows = [];
    if (hasActive) {
      const tool = DEFAULT_TOOLS.find((t) => t.id === state.activeQueueItem.toolId);
      const modeText = state.activeQueueItem.mode === "update_and_open" ? "Aktualisieren & Öffnen" : "Aktualisieren";
      rows.push(`
        <div class="tc-queue-item">
          <div>
            <span class="tc-badge warn" style="margin-right:6px;">Aktiv</span>
            <strong>${esc(tool ? tool.name : state.activeQueueItem.toolId)}</strong>
            <span class="tc-muted"> · ${esc(modeText)}</span>
          </div>
          <span class="tc-muted">Läuft gerade...</span>
        </div>
      `);
    }

    state.updateQueue.forEach((item, idx) => {
      const tool = DEFAULT_TOOLS.find((t) => t.id === item.toolId);
      const modeText = item.mode === "update_and_open" ? "Aktualisieren & Öffnen" : "Aktualisieren";
      rows.push(`
        <div class="tc-queue-item">
          <div>
            <span class="tc-badge neutral" style="margin-right:6px;">Warteschlange #${idx + 1}</span>
            <strong>${esc(tool ? tool.name : item.toolId)}</strong>
            <span class="tc-muted"> · ${esc(modeText)}</span>
          </div>
          <button class="tc-btn" type="button" data-dequeue-tool="${esc(item.toolId)}">Entfernen</button>
        </div>
      `);
    });

    state.queueHistory.forEach((h) => {
      const bCls = h.status === "error" ? "err" : (h.status === "needs_backup" ? "warn" : "ok");
      const bTxt = h.status === "error"
        ? "Fehler"
        : (h.status === "needs_backup"
          ? "Backup nötig"
          : (h.status === "already_up_to_date" ? "Bereits aktuell" : "Erledigt"));
      const retryBtn = h.status === "needs_backup"
        ? `<button class="tc-btn primary" type="button" data-retry-backup-tool="${esc(h.toolId)}" data-retry-mode="${esc(h.mode || "update_only")}">Backup &amp; aktualisieren</button>`
        : `<span class="tc-muted">${esc(h.completedAt || "")}</span>`;
      rows.push(`
        <div class="tc-queue-item">
          <div>
            <span class="tc-badge ${bCls}" style="margin-right:6px;">${esc(bTxt)}</span>
            <strong>${esc(h.name || h.repo || h.toolId)}</strong>
            <span class="tc-muted"> · ${esc(h.message || "")}</span>
          </div>
          ${retryBtn}
        </div>
      `);
    });

    const headerActions = [];
    if (waitingCount > 0) {
      headerActions.push(`<button id="tcBtnClearQueue" class="tc-btn" type="button">Wartende entfernen (${waitingCount})</button>`);
    }
    if (!hasActive && waitingCount === 0 && historyCount > 0) {
      headerActions.push(`<button id="tcBtnDismissQueue" class="tc-btn" type="button">Protokoll schließen</button>`);
    }

    panel.innerHTML = `
      <div class="tc-queue-header">
        <div>
          <strong>Update-Warteschlange</strong>
          <span class="tc-muted" style="margin-left:8px;">
            ${done} / ${total} abgeschlossen · ${waitingCount} wartend · Quelle: Update-Warteschlange · Stand: ${esc(nowStamp)}
          </span>
        </div>
        <div class="tc-row">${headerActions.join("")}</div>
      </div>
      <div class="tc-queue-progress-track">
        <div class="tc-queue-progress-bar" style="width:${pct}%;"></div>
      </div>
      <div class="tc-queue-list">${rows.join("")}</div>
    `;
    panel.classList.remove("tc-hidden");
  }

  function showToolsLaunchStatus(message, isError) {
    const el = $("tcToolsLaunchBanner");
    if (!el) return;
    if (!message) {
      el.classList.add("tc-hidden");
      return;
    }
    el.className = "tc-banner " + (isError ? "err" : "ok");
    el.textContent = `${message} · Stand: ${formatBerlinNow()}`;
    el.classList.remove("tc-hidden");
  }

  function enqueueToolTask(toolId, mode, opts) {
    const tool = DEFAULT_TOOLS.find((t) => t.id === toolId);
    if (!tool) return false;
    const options = opts || {};

    // Falls bereits aktiv, nicht doppelt einreihen
    if (state.activeQueueItem && state.activeQueueItem.toolId === toolId) {
      return false;
    }

    // Falls bereits in der Warteschlange: ggf. auf 'update_and_open' oder 'allowWithBackup' hochstufen
    const existing = state.updateQueue.find((q) => q.toolId === toolId);
    if (existing) {
      if (mode === "update_and_open") existing.mode = "update_and_open";
      if (options.allowWithBackup) existing.allowWithBackup = true;
      renderToolsDashboard();
      return false;
    }

    // Neuer Durchlauf, falls Warteschlange zuvor leer/beendet war
    if (!state.queueRunning && !state.activeQueueItem && state.updateQueue.length === 0) {
      state.queueHistory = [];
      state.queueTotalCount = 0;
      state.queueDoneCount = 0;
    }

    state.updateQueue.push({
      toolId,
      mode: mode === "update_and_open" ? "update_and_open" : "update_only",
      allowWithBackup: Boolean(options.allowWithBackup),
      batch: Boolean(options.batch),
      queuedAt: formatBerlinNow()
    });
    state.queueTotalCount += 1;

    renderToolsDashboard();
    processUpdateQueue();
    return true;
  }

  function removeFromQueue(toolId) {
    const idx = state.updateQueue.findIndex((q) => q.toolId === toolId);
    if (idx >= 0) {
      state.updateQueue.splice(idx, 1);
      state.queueTotalCount = Math.max(state.queueDoneCount + (state.activeQueueItem ? 1 : 0) + state.updateQueue.length, 0);
      renderToolsDashboard();
    }
  }

  function clearUpdateQueue() {
    state.updateQueue = [];
    state.queueTotalCount = state.queueDoneCount + (state.activeQueueItem ? 1 : 0);
    renderToolsDashboard();
  }

  function dismissQueuePanel() {
    if (state.queueRunning || state.activeQueueItem || state.updateQueue.length > 0) return;
    state.queueHistory = [];
    state.queueTotalCount = 0;
    state.queueDoneCount = 0;
    renderQueuePanel();
  }

  async function processUpdateQueue() {
    if (state.queueRunning) return;
    if (!state.updateQueue.length) return;

    state.queueRunning = true;
    let anyChanged = false;
    let deferredSelfUpdate = false;

    try {
      while (state.updateQueue.length > 0) {
        const task = state.updateQueue.shift();
        state.activeQueueItem = task;
        state.activeToolDownloads.add(task.toolId);
        setToolProgress({
          toolId: task.toolId,
          percent: 5,
          message: task.mode === "update_and_open" ? "Starte Aktualisierung & Öffnen..." : "Starte Aktualisierung...",
          error: false,
          done: false
        });
        renderToolsDashboard();

        const tool = DEFAULT_TOOLS.find((t) => t.id === task.toolId);
        let outcome = { status: "ok", message: "Abgeschlossen." };
        try {
          if (task.mode === "update_and_open") {
            outcome = await executeUpdateAndOpenTool(task.toolId, task.allowWithBackup, task.batch);
          } else {
            outcome = await executeToolDownloadOrUpdate(task.toolId, task.allowWithBackup, task.batch);
          }
          if (outcome && outcome.changed) anyChanged = true;
          if (outcome && outcome.triggerSelfUpdate) deferredSelfUpdate = true;
        } catch (err) {
          outcome = {
            status: "error",
            message: err && err.message ? err.message : String(err)
          };
        } finally {
          state.activeToolDownloads.delete(task.toolId);
          state.activeQueueItem = null;
          state.queueDoneCount += 1;
          state.queueHistory.push({
            toolId: task.toolId,
            repo: tool ? tool.repo : task.toolId,
            name: tool ? tool.name : task.toolId,
            mode: task.mode,
            status: outcome?.status || "ok",
            message: outcome?.message || "Abgeschlossen.",
            dirtyFiles: outcome?.dirtyFiles || [],
            completedAt: formatBerlinNow()
          });
          renderToolsDashboard();
        }
      }
    } finally {
      state.queueRunning = false;
      state.activeQueueItem = null;
      renderToolsDashboard();
    }

    if (anyChanged) {
      await syncAllStateLive("queue_finished");
    } else {
      renderToolsDashboard();
    }

    // Native Windows-Abschlussmeldung nach Sammel-Update
    const updatedOk = state.queueHistory.filter((h) => h.status === "ok");
    if (updatedOk.length > 0 && state.isDesktop && state.config.windowsNotificationsEnabled !== false && typeof window.FKTogetherDesktop.sendWindowsNotification === "function") {
      const names = updatedOk.map((h) => h.repo || h.toolId).join(", ");
      window.FKTogetherDesktop.sendWindowsNotification({
        title: `FitnessKind Updates abgeschlossen (${updatedOk.length})`,
        body: `Erfolgreich aktualisiert: ${names}. Ansicht wurde ohne Neustart aktualisiert.`,
        focusTab: "tools"
      }).catch(() => {});
    }

    if (deferredSelfUpdate) {
      checkSelfUpdate(false);
    }
  }

  async function handleUpdateAllTools() {
    if (state.queueRunning) return;

    // Zuerst frischen Cloud/GitHub-Stand pruefen, falls noch kein Stand geladen oder alles aktuell erscheint
    if (!state.lastReadmeCheckAt || !state.tools.length) {
      await checkReadmesNow();
    }
    if (state.isDesktop) {
      await checkSelfUpdate(true);
    }

    const tools = (state.tools.length ? state.tools : DEFAULT_TOOLS).filter((t) => !isSelfApp(t));
    const targets = tools.filter((t) => !isToolVerifiedUpToDate(t));

    if (targets.length === 0) {
      showToolsLaunchStatus("Alle verwalteten FitnessKind-Programme sind laut GitHub/Cloud bereits auf dem aktuellsten Stand.", false);
      renderToolsDashboard();
      return;
    }

    state.queueHistory = [];
    state.queueTotalCount = 0;
    state.queueDoneCount = 0;

    targets.forEach((t) => {
      enqueueToolTask(t.id, "update_only", { allowWithBackup: false, batch: true });
    });
    showToolsLaunchStatus(`Update-Warteschlange gestartet: ${targets.length} Programm(e) werden nacheinander aktualisiert.`, false);
  }

  function handleUpdateAndOpenTool(toolId, allowWithBackup) {
    if (isSelfApp(toolId)) {
      checkSelfUpdate(false);
      return;
    }
    const tool = DEFAULT_TOOLS.find((t) => t.id === toolId);
    if (!tool) return;
    if (!state.isDesktop || !window.FKTogetherDesktop || typeof window.FKTogetherDesktop.updateAndOpenTool !== "function") {
      handleToolDownloadOrUpdate(toolId, allowWithBackup);
      return;
    }
    enqueueToolTask(toolId, "update_and_open", { allowWithBackup: Boolean(allowWithBackup), batch: false });
  }

  function handleToolDownloadOrUpdate(toolId, allowWithBackup) {
    if (isSelfApp(toolId)) {
      checkSelfUpdate(false);
      return;
    }
    const tool = DEFAULT_TOOLS.find((t) => t.id === toolId);
    if (!tool) return;
    if (!state.isDesktop) {
      const owner = state.config.githubOwner || "erikgoersch0401-design";
      const zipUrl = `https://github.com/${owner}/${tool.repo}/archive/refs/heads/${tool.branch}.zip`;
      openModal(
        `Browser-Download: ${tool.repo}`,
        `<p>Im reinen Browser-Modus erfolgt der Download direkt über deine angemeldete GitHub-Sitzung:</p>
         <p><a href="${esc(zipUrl)}" target="_blank" rel="noopener">${esc(zipUrl)}</a></p>
         <div class="tc-banner info"><strong>Neustart-Hinweis:</strong> ${esc(tool.restartHint)}</div>
         <p class="tc-muted">Für automatische Backups, Git-Pull und lokale Ordnerpruefung starte Together Coding als Windows-Desktop-App.</p>`
      );
      return;
    }
    enqueueToolTask(toolId, "update_only", { allowWithBackup: Boolean(allowWithBackup), batch: false });
  }

  async function executeUpdateAndOpenTool(toolId, allowWithBackup, isBatch) {
    const tool = DEFAULT_TOOLS.find((t) => t.id === toolId);
    if (!tool) return { status: "error", message: "Unbekanntes Tool." };

    showToolsLaunchStatus(`Prüfe & öffne ${tool.name}...`, false);
    let res = null;
    try {
      res = await window.FKTogetherDesktop.updateAndOpenTool({ toolId, allowWithBackup });
    } catch (err) {
      res = { ok: false, error: err && err.message ? err.message : String(err) };
    }

    if (res && res.triggerSelfUpdate) {
      showToolsLaunchStatus("", false);
      if (!isBatch) {
        showSelfUpdateModal(res.selfUpdateCheck);
      }
      return {
        status: "ok",
        message: "Together Coding Self-Update gestartet.",
        triggerSelfUpdate: isBatch
      };
    }

    if (res && res.needsBackupConfirmation) {
      showToolsLaunchStatus("", false);
      if (!isBatch) {
        const filesHtml = (res.dirtyFiles || []).map((f) => `<li><code>${esc(f)}</code></li>`).join("");
        openModal(
          `Lokale Änderungen sichern & öffnen: ${tool.repo}`,
          `<div class="tc-banner warn">${esc(res.message)}</div>
           <p><strong>Betroffene Dateien:</strong></p>
           <ul>${filesHtml}</ul>
           <p class="tc-muted">Nach deiner Bestätigung wird zuerst ein vollständiges Backup angelegt, danach aktualisiert und <strong>${esc(tool.name)}</strong> direkt geöffnet.</p>`,
          [
            { label: "Abbrechen", primary: false, onClick: closeModal },
            {
              label: "Backup erstellen, aktualisieren & öffnen",
              primary: true,
              onClick: () => {
                closeModal();
                enqueueToolTask(toolId, "update_and_open", { allowWithBackup: true, batch: false });
              }
            }
          ]
        );
      }
      return {
        status: "needs_backup",
        message: "Lokale Änderungen gefunden — Backup-Bestätigung erforderlich.",
        dirtyFiles: res.dirtyFiles || []
      };
    }

    if (!res || !res.ok) {
      const errMsg = res?.error || "Unbekannter Fehler";
      showToolsLaunchStatus(`Öffnen von ${tool.repo} fehlgeschlagen: ${errMsg}`, true);
      if (!isBatch) {
        openModal(
          `Fehler beim Aktualisieren & Öffnen: ${tool.repo}`,
          `<div class="tc-banner err">${esc(errMsg)}</div>`
        );
      }
      return { status: "error", message: errMsg };
    }

    const actionLabel = res.action === "already_up_to_date"
      ? "bereits aktuell"
      : (res.action === "clone" ? "heruntergeladen" : "aktualisiert");
    const shaSuffix = res.headShort ? ` (${res.headShort})` : "";
    appendAudit("tool_update_and_open", `${tool.repo} (${actionLabel}${shaSuffix}) -> ${res.launchMessage || "geoeffnet"}`);
    showToolsLaunchStatus(`${tool.name}: ${actionLabel}${shaSuffix} — ${res.launchMessage || "direkt geoeffnet."}`, false);
    return {
      status: res.action === "already_up_to_date" ? "already_up_to_date" : "ok",
      changed: res.action !== "already_up_to_date",
      message: `${actionLabel}${shaSuffix} — ${res.launchMessage || "geoeffnet"}`
    };
  }

  async function executeToolDownloadOrUpdate(toolId, allowWithBackup, isBatch) {
    const tool = DEFAULT_TOOLS.find((t) => t.id === toolId);
    if (!tool) return { status: "error", message: "Unbekanntes Tool." };

    if (tool.id === "FitnessKindTogetherCoding") {
      const check = await checkSelfUpdate(true);
      if (check && check.ok && !check.hasUpdate) {
        return {
          status: "already_up_to_date",
          changed: false,
          message: `Together Coding bereits aktuell (${check.currentCommit}).`
        };
      }
      if (!isBatch && check) {
        showSelfUpdateModal(check);
      }
      return {
        status: "ok",
        changed: false,
        triggerSelfUpdate: isBatch,
        message: "Self-Update für Together Coding bereit."
      };
    }

    let res = null;
    try {
      res = await window.FKTogetherDesktop.downloadOrUpdateTool({ toolId, allowWithBackup });
    } catch (err) {
      res = { ok: false, error: err && err.message ? err.message : String(err) };
    }

    if (res && res.needsBackupConfirmation) {
      if (!isBatch) {
        const filesHtml = (res.dirtyFiles || []).map((f) => `<li><code>${esc(f)}</code></li>`).join("");
        openModal(
          `Lokale Änderungen sichern: ${tool.repo}`,
          `<div class="tc-banner warn">${esc(res.message)}</div>
           <p><strong>Betroffene Dateien:</strong></p>
           <ul>${filesHtml}</ul>
           <p class="tc-muted">Bei Bestätigung legt Together Coding zuerst ein vollständiges Backup an, sichert deine Änderungen im Git-Stash und holt danach den neuesten Stand von <code>${esc(tool.branch)}</code>.</p>`,
          [
            { label: "Abbrechen", primary: false, onClick: closeModal },
            {
              label: "Backup erstellen & aktualisieren",
              primary: true,
              onClick: () => {
                closeModal();
                enqueueToolTask(toolId, "update_only", { allowWithBackup: true, batch: false });
              }
            }
          ]
        );
      }
      return {
        status: "needs_backup",
        message: "Lokale Änderungen gefunden — bitte 'Backup & aktualisieren' klicken.",
        dirtyFiles: res.dirtyFiles || []
      };
    }

    if (!res || !res.ok) {
      const errMsg = res?.error || "Unbekannter Fehler";
      if (!isBatch) {
        openModal(
          `Fehler bei ${tool.repo}`,
          `<div class="tc-banner err">${esc(errMsg)}</div>`
        );
      }
      return { status: "error", message: errMsg };
    }

    const actionLabel = res.action === "already_up_to_date"
      ? "bereits aktuell"
      : (res.action === "clone" ? "heruntergeladen" : "aktualisiert");
    const shaSuffix = res.headShort ? ` (${res.headShort})` : "";
    appendAudit("tool_" + res.action, `${tool.repo} (${tool.branch}) -> ${res.targetDir}${res.backupDir ? " | Backup: " + res.backupDir : ""}`);
    if (!isBatch) {
      openModal(
        `Erfolgreich aktualisiert: ${tool.repo}`,
        `<div class="tc-banner ok">Vorgang abgeschlossen (${esc(res.completedAt)}).</div>
         <p><strong>Zielordner:</strong> <code>${esc(res.targetDir)}</code></p>
         ${res.backupDir ? `<p><strong>Gesichertes Backup:</strong> <code>${esc(res.backupDir)}</code></p>` : ""}
         ${buildPostUpdateOptionsHtml()}
         <div class="tc-banner warn" style="margin-top:10px;"><strong>Wichtiger Neustart-Hinweis:</strong> ${esc(res.restartHint)}</div>
         <div class="tc-pre">${esc(res.output || "")}</div>`,
        [
          { label: "Schließen", primary: false, onClick: closeModal },
          {
            label: "Auswahl ausführen (Starten / Anheften)",
            primary: true,
            onClick: async () => {
              const opts = readPostUpdateOptionsFromDom();
              const fb = $("tcPostUpdateShortcutFeedback");
              if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.applyPostUpdateOptions === "function") {
                const applyRes = await window.FKTogetherDesktop.applyPostUpdateOptions({
                  toolId: tool.id,
                  launchNow: opts.launchNow,
                  pinDesktop: opts.pinDesktop,
                  pinTaskbar: opts.pinTaskbar
                });
                if (fb) {
                  fb.style.color = "#166534";
                  fb.textContent = [applyRes?.shortcuts?.details, applyRes?.launch?.message].filter(Boolean).join(" · ") || "Ausgefuehrt.";
                }
                if (opts.launchNow) {
                  setTimeout(() => closeModal(), 600);
                }
              } else {
                closeModal();
              }
            }
          }
        ]
      );
      bindPostUpdateCheckboxes();
    }
    return {
      status: res.action === "already_up_to_date" ? "already_up_to_date" : "ok",
      changed: res.action !== "already_up_to_date",
      message: `${actionLabel}${shaSuffix}`
    };
  }

  function applyDiscoveredPcData(found, opts = {}) {
    if (!found || typeof found !== "object") return;
    if (found.workspaceRoot) state.config.workspaceRoot = found.workspaceRoot;
    if (found.githubOwner) state.config.githubOwner = found.githubOwner;
    if (!state.config.toolPaths) state.config.toolPaths = { androidStudio: "", git: "", node: "", repos: {} };
    if (found.androidStudio) state.config.toolPaths.androidStudio = found.androidStudio;
    if (found.git) state.config.toolPaths.git = found.git;
    if (found.node) state.config.toolPaths.node = found.node;
    if (found.repos && Object.keys(found.repos).length) {
      state.config.toolPaths.repos = { ...(state.config.toolPaths.repos || {}), ...found.repos };
    }
    if (found.packageStore) {
      if (!state.config.packageStore) state.config.packageStore = { provider: "local", localDir: "", googleDriveFolderUrl: "", oneDriveFolderUrl: "" };
      if (found.packageStore.localDir) state.config.packageStore.localDir = found.packageStore.localDir;
      if (found.packageStore.googleDriveFolderUrl && (!state.config.packageStore.googleDriveFolderUrl || opts.overwriteCloudUrls)) {
        state.config.packageStore.googleDriveFolderUrl = found.packageStore.googleDriveFolderUrl;
      }
      if (found.packageStore.oneDriveFolderUrl && (!state.config.packageStore.oneDriveFolderUrl || opts.overwriteCloudUrls)) {
        state.config.packageStore.oneDriveFolderUrl = found.packageStore.oneDriveFolderUrl;
      }
    }
    if (found.cloudConfig && found.cloudConfig.apiKey && found.cloudConfig.projectId) {
      window.FITNESSKIND_CLOUD_CONFIG = found.cloudConfig;
      if ($("tcFbApiKey")) $("tcFbApiKey").value = found.cloudConfig.apiKey || "";
      if ($("tcFbProjectId")) $("tcFbProjectId").value = found.cloudConfig.projectId || "";
      if ($("tcFbAuthDomain")) $("tcFbAuthDomain").value = found.cloudConfig.authDomain || "";
      if ($("tcFbStorageBucket")) $("tcFbStorageBucket").value = found.cloudConfig.storageBucket || "";
      if ($("tcFbAppId")) $("tcFbAppId").value = found.cloudConfig.appId || "";
      refreshCloudStatus();
    }
    populateConfigFields();
  }

  async function runOptInScan() {
    if (state.scanningPaths) return;
    const out = $("tcScanResultStatus");
    if (!$("tcScanConsentCheckbox").checked) {
      out.textContent = "Bitte zuerst die ausdrückliche Freigabe-Checkbox aktivieren. Keine heimliche Suche!";
      out.style.color = "#991b1b";
      return;
    }
    const roots = $("tcApprovedRoots").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!state.isDesktop) {
      out.textContent = "Im Browser-Modus können lokale PC-Ordner aus Sicherheitsgründen nicht automatisch durchsucht werden. Bitte Pfade manuell eintragen oder die Windows-Desktop-App verwenden.";
      out.style.color = "#92400e";
      return;
    }
    state.scanningPaths = true;
    const btn = $("tcBtnRunScan");
    setButtonBusy(btn, true, "Durchsuche PC...");
    out.textContent = roots.length
      ? `Durchsuche deine ${roots.length} Zusatz-Ordner sowie Standard-PC-Orte nach FitnessKind-Daten...`
      : "Durchsuche automatisch Benutzerordner, Laufwerke, Programme, AppData, OneDrive & Google Drive nach passenden FitnessKind-Daten...";
    out.style.color = "#475569";
    try {
      const res = await window.FKTogetherDesktop.scanApprovedPaths({
        consentConfirmed: true,
        approvedRoots: roots,
        scope: "all",
        autoFullPc: true
      });
      if (!res || !res.ok) {
        out.textContent = res?.error || "Suche abgebrochen.";
        out.style.color = "#991b1b";
        return;
      }
      const f = res.found;
      if (roots.length) state.config.approvedScanRoots = roots;
      applyDiscoveredPcData(f);
      const summaryParts = [
        `${Object.keys(f.repos || {}).length} Repo(s)`,
        f.androidStudio ? "Android Studio" : null,
        f.git ? "Git" : null,
        f.node ? "Node.js" : null,
        f.cloudConfig ? `Firebase (${f.cloudConfig.projectId})` : null,
        f.packageStore?.oneDriveFolderUrl ? "OneDrive" : null,
        f.packageStore?.googleDriveFolderUrl ? "Google Drive" : null
      ].filter(Boolean);
      appendAudit("opt_in_pc_scan", `Automatische PC-Suche abgeschlossen (${f.scannedDirsCount || 0} Verzeichnisse): ${summaryParts.join(", ") || "keine Treffer"}.`);
      out.textContent = `Suche abgeschlossen (${f.checkedAt} · ${f.scannedDirsCount || 0} Verzeichnisse geprüft): Gefunden & ausgefüllt: ${summaryParts.join(", ") || "Standard-Pfade"}. Alle Felder bleiben bearbeitbar.`;
      out.style.color = "#166534";
      refreshPackages();
    } finally {
      state.scanningPaths = false;
      setButtonBusy(btn, false);
    }
  }

  async function runAutoScanConnections() {
    if (state.scanningPaths) return;
    const out = $("tcCloudScanStatus");
    if (!$("tcCloudScanConsent")?.checked) {
      if (out) {
        out.textContent = "Bitte zuerst die Freigabe-Checkbox oben aktivieren.";
        out.style.color = "#991b1b";
      }
      return;
    }
    if (!state.isDesktop) {
      if (out) {
        out.textContent = "Automatische PC-Suche ist im Windows-Desktop-Modus verfügbar.";
        out.style.color = "#92400e";
      }
      return;
    }
    state.scanningPaths = true;
    const btn = $("tcBtnAutoScanCloud");
    setButtonBusy(btn, true, "Suche auf PC...");
    if (out) {
      out.textContent = "Suche nach lokalen Firebase-Konfigurationen (cloud-config.local.js/.json) & GitHub-Konto...";
      out.style.color = "#475569";
    }
    try {
      const res = await window.FKTogetherDesktop.scanApprovedPaths({
        consentConfirmed: true,
        approvedRoots: [],
        scope: "connections",
        autoFullPc: true
      });
      if (!res || !res.ok) {
        if (out) {
          out.textContent = res?.error || "Suche abgebrochen.";
          out.style.color = "#991b1b";
        }
        return;
      }
      const f = res.found;
      applyDiscoveredPcData(f);
      if (f.cloudConfig && f.cloudConfig.apiKey && f.cloudConfig.projectId) {
        await window.FKTogetherDesktop.saveCloudConfig(f.cloudConfig);
        refreshCloudStatus();
        appendAudit("cloud_auto_scan_found", `Firebase-Konfiguration (${f.cloudConfig.projectId}) automatisch gefunden & übernommen (Quelle: ${f.cloudConfigSource || "PC"}).`);
        if (out) {
          out.textContent = `Gefunden & ausgefüllt (${f.checkedAt}): Projekt ${f.cloudConfig.projectId} aus ${f.cloudConfigSource}${f.githubOwner ? ` · GitHub-Konto: ${f.githubOwner}` : ""}.`;
          out.style.color = "#166534";
        }
      } else {
        if (out) {
          out.textContent = `Keine lokale cloud-config.local.js/.json auf dem PC gefunden (${f.checkedAt} · ${f.scannedDirsCount || 0} Ordner geprüft).${f.githubOwner ? ` GitHub-Konto erkannt: ${f.githubOwner}.` : ""} Nutze die Anleitung unten für den Direktlink.`;
          out.style.color = "#92400e";
        }
      }
    } finally {
      state.scanningPaths = false;
      setButtonBusy(btn, false);
    }
  }

  async function runAutoScanPackages() {
    if (state.scanningPaths) return;
    const out = $("tcPkgScanStatus");
    if (!$("tcPkgScanConsent")?.checked) {
      if (out) {
        out.textContent = "Bitte zuerst die Freigabe-Checkbox oben aktivieren.";
        out.style.color = "#991b1b";
      }
      return;
    }
    if (!state.isDesktop) {
      if (out) {
        out.textContent = "Automatische PC-Suche ist im Windows-Desktop-Modus verfügbar.";
        out.style.color = "#92400e";
      }
      return;
    }
    state.scanningPaths = true;
    const btn = $("tcBtnAutoScanPackages");
    setButtonBusy(btn, true, "Suche Speicher-Ordner...");
    if (out) {
      out.textContent = "Durchsuche PC nach Paket-Ordnern, OneDrive- und Google-Drive-Sync-Verzeichnissen...";
      out.style.color = "#475569";
    }
    try {
      const res = await window.FKTogetherDesktop.scanApprovedPaths({
        consentConfirmed: true,
        approvedRoots: [],
        scope: "packages",
        autoFullPc: true
      });
      if (!res || !res.ok) {
        if (out) {
          out.textContent = res?.error || "Suche abgebrochen.";
          out.style.color = "#991b1b";
        }
        return;
      }
      const f = res.found;
      applyDiscoveredPcData(f, { overwriteCloudUrls: true });
      await saveConfigPatch({
        packageStore: {
          localDir: $("tcPkgLocalDir").value.trim(),
          googleDriveFolderUrl: $("tcPkgGDriveUrl").value.trim(),
          oneDriveFolderUrl: $("tcPkgOneDriveUrl").value.trim()
        }
      });
      populateConfigFields();
      await refreshPackages();
      const hits = [
        f.packageStore?.localDir ? `Lokal: ${f.packageStore.localDir}` : null,
        f.packageStore?.oneDriveFolderUrl ? `OneDrive: ${f.packageStore.oneDriveFolderUrl}` : null,
        f.packageStore?.googleDriveFolderUrl ? `Google Drive: ${f.packageStore.googleDriveFolderUrl}` : null
      ].filter(Boolean);
      const pkgCount = Number(f.packageStore?.discoveredPackagesCount || 0);
      appendAudit("package_store_auto_scan", `Paket-Speicher automatisch erkannt (${hits.length} Ziel(e), ${pkgCount} Paket-Datei(en) auf PC).`);
      if (out) {
        out.textContent = `Abgeschlossen (${f.checkedAt} · ${f.scannedDirsCount || 0} Ordner geprüft): ${hits.join(" · ") || "Standard-Ordner gesetzt"}${pkgCount > 0 ? ` · ${pkgCount} Setup-/Paket-Datei(en) erkannt` : ""}.`;
        out.style.color = "#166534";
      }
    } finally {
      state.scanningPaths = false;
      setButtonBusy(btn, false);
    }
  }

  async function saveEditedPaths() {
    const btn = $("tcBtnSavePaths");
    setButtonBusy(btn, true, "Speichere...");
    try {
      const repos = {};
      DEFAULT_TOOLS.forEach((t) => {
        const inp = $("tcRepoPath_" + t.id);
        if (inp && inp.value.trim()) repos[t.id] = inp.value.trim();
      });
      await saveConfigPatch({
        workspaceRoot: $("tcPathWorkspace").value.trim(),
        approvedScanRoots: $("tcApprovedRoots").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
        toolPaths: {
          androidStudio: $("tcPathAndroidStudio").value.trim(),
          git: $("tcPathGit").value.trim(),
          node: $("tcPathNode").value.trim(),
          repos
        }
      });
      $("tcSavePathsStatus").textContent = `Pfade gespeichert (${formatBerlinNow()}).`;
      appendAudit("paths_updated", "Lokale Tool- und Repo-Pfade gespeichert.");
    } finally {
      setButtonBusy(btn, false);
    }
  }

  async function refreshGitHubStatus() {
    if (state.checkingGh) return;
    const box = $("tcGhStatusBox");
    if (!state.isDesktop) {
      box.className = "tc-banner warn";
      box.textContent = `Browser-Modus: Bereit, Live-Verbindung für private Repos braucht GitHub-Desktop-Login (gh auth login) · Geprüft: ${formatBerlinNow()}`;
      return;
    }
    state.checkingGh = true;
    const btn = $("tcBtnCheckGh");
    setButtonBusy(btn, true, "Prüfe...");
    box.className = "tc-banner info";
    box.textContent = "Prüfe GitHub CLI, Git und Node.js...";
    try {
      const res = await window.FKTogetherDesktop.checkGitHubCli();
      if (res && res.ghAuthenticated) {
        box.className = "tc-banner ok";
        box.textContent = `GitHub verbunden (${res.gitVersion}, ${res.nodeVersion}) · Zuletzt geprüft: ${res.checkedAt}`;
      } else {
        box.className = "tc-banner warn";
        box.textContent = `Bereit, Live-Verbindung braucht Einrichtung: ${res?.ghMessage || "gh auth login ausführen"} · Zuletzt geprüft: ${res?.checkedAt || formatBerlinNow()}`;
      }
    } finally {
      state.checkingGh = false;
      setButtonBusy(btn, false);
    }
  }

  function refreshCloudStatus() {
    const box = $("tcCloudStatusBox");
    const cfg = window.FITNESSKIND_CLOUD_CONFIG;
    if (cfg && cfg.apiKey && cfg.projectId) {
      box.className = "tc-banner ok";
      box.textContent = `Firebase Cloud konfiguriert (Projekt: ${cfg.projectId}, lokal gespeichert) · Zuletzt geprüft: ${formatBerlinNow()}`;
    } else {
      box.className = "tc-banner warn";
      box.textContent = `Bereit, Live-Verbindung braucht Einrichtung (keine lokale Cloud-Konfiguration gefunden) · Zuletzt geprüft: ${formatBerlinNow()}`;
    }
  }

  async function saveCloudConfig() {
    const cfgObj = {
      apiKey: $("tcFbApiKey").value.trim(),
      projectId: $("tcFbProjectId").value.trim(),
      authDomain: $("tcFbAuthDomain").value.trim(),
      storageBucket: $("tcFbStorageBucket").value.trim(),
      appId: $("tcFbAppId").value.trim()
    };
    const out = $("tcCloudSaveStatus");
    if (!cfgObj.apiKey || !cfgObj.projectId) {
      out.textContent = "Bitte mindestens apiKey und projectId angeben.";
      out.style.color = "#991b1b";
      return;
    }
    const btn = $("tcBtnSaveCloud");
    setButtonBusy(btn, true, "Speichere...");
    try {
      window.FITNESSKIND_CLOUD_CONFIG = cfgObj;
      if (state.isDesktop) {
        const res = await window.FKTogetherDesktop.saveCloudConfig(cfgObj);
        if (!res || !res.ok) {
          out.textContent = res?.error || "Speichern fehlgeschlagen.";
          out.style.color = "#991b1b";
          return;
        }
        out.textContent = `Lokal gespeichert (außerhalb Repo in AppData) am ${res.savedAt}.`;
      } else {
        out.textContent = `Für diese Browser-Sitzung übernommen (${formatBerlinNow()}). Keine Schlüssel im Repo gespeichert.`;
      }
      out.style.color = "#166534";
      refreshCloudStatus();
      appendAudit("cloud_config_updated", `Firebase-Projekt ${cfgObj.projectId} lokal konfiguriert (Schlüssel maskiert).`);
    } finally {
      setButtonBusy(btn, false);
    }
  }

  async function refreshPackages() {
    if (state.isDesktop) {
      const res = await window.FKTogetherDesktop.packageStoreAction({ action: "list" });
      state.packages = (res && res.packages) || [];
    } else {
      try {
        state.packages = JSON.parse(localStorage.getItem(LS_BROWSER_PKGS_KEY) || "[]");
      } catch (_) {
        state.packages = [];
      }
    }
    renderPackagesTable();
  }

  function renderPackagesTable() {
    const wrap = $("tcPkgTableWrap");
    if (!state.packages.length) {
      wrap.innerHTML = `<div class="tc-muted">Noch keine Pakete im Speicher (0 Einträge · Stand: ${esc(formatBerlinNow())}).</div>`;
      return;
    }
    const rows = state.packages.map((p) => `
      <tr>
        <td><strong>${esc(p.repo)}</strong><br/><span class="tc-muted">${esc(p.id)}</span></td>
        <td><code>${esc(p.branch || "-")}</code></td>
        <td>${esc(p.provider || "local")}</td>
        <td>${esc(p.author || "-")}</td>
        <td>${esc(p.createdAt || "-")}</td>
        <td>
          <button class="tc-btn" type="button" data-restore-pkg="${esc(p.id)}">Wiederherstellen</button>
        </td>
      </tr>
    `).join("");
    wrap.innerHTML = `
      <div class="tc-muted" style="margin-bottom:6px;">
        Gespeicherte Pakete: ${state.packages.length} · Quelle: Paket-Speicher · Stand: ${esc(formatBerlinNow())}
      </div>
      <table class="tc-table">
        <thead><tr><th>Paket</th><th>Branch</th><th>Speicher</th><th>Autor</th><th>Zeitpunkt</th><th>Aktion</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  async function createPackage() {
    const out = $("tcPkgActionStatus");
    if (!hasPermission("upload_packages")) {
      out.textContent = "Fehlende Berechtigung: Für Paket-Upload wird das Recht 'upload_packages' benötigt.";
      out.style.color = "#991b1b";
      return;
    }
    const btn = $("tcBtnCreatePackage");
    setButtonBusy(btn, true, "Erstelle Paket...");
    out.textContent = "Paket wird erstellt...";
    out.style.color = "#475569";
    try {
      const toolId = $("tcPkgToolSelect").value;
      if (state.isDesktop) {
        const res = await window.FKTogetherDesktop.packageStoreAction({
          action: "upload",
          toolId,
          authorName: state.session?.name || "Coding-Nutzer"
        });
        if (!res || !res.ok) {
          out.textContent = res?.error || "Paket konnte nicht erstellt werden.";
          out.style.color = "#991b1b";
          return;
        }
        state.packages = res.packages || [];
        out.textContent = `Paket ${res.entry.id} erfolgreich im Paket-Speicher abgelegt (${res.entry.createdAt}).`;
        out.style.color = "#166534";
        appendAudit("package_uploaded", `Paket ${res.entry.id} für ${toolId} erstellt.`);
      } else {
        const tool = DEFAULT_TOOLS.find((t) => t.id === toolId);
        const entry = {
          id: `pkg_${toolId}_${Date.now()}`,
          toolId,
          repo: tool ? tool.repo : toolId,
          branch: tool ? tool.branch : "main",
          provider: "browser-manifest",
          author: state.session?.name || "Coding-Nutzer",
          createdAt: formatBerlinNow()
        };
        state.packages.unshift(entry);
        localStorage.setItem(LS_BROWSER_PKGS_KEY, JSON.stringify(state.packages.slice(0, 50)));
        out.textContent = `Paket-Eintrag ${entry.id} vorgemerkt. Für Datei-Archivierung Desktop-Modus oder Google Drive/OneDrive-Link nutzen.`;
        out.style.color = "#166534";
        appendAudit("package_manifest_created", `Browser-Paket-Eintrag ${entry.id} erstellt.`);
      }
      renderPackagesTable();
    } finally {
      setButtonBusy(btn, false);
    }
  }

  async function restorePackage(pkgId, triggerBtn) {
    const out = $("tcPkgActionStatus");
    if (!state.isDesktop) {
      out.textContent = "Wiederherstellen auf lokale Festplatte ist im Desktop-Modus verfügbar.";
      out.style.color = "#92400e";
      return;
    }
    setButtonBusy(triggerBtn, true, "Stelle wieder her...");
    out.textContent = "Paket wird wiederhergestellt...";
    out.style.color = "#475569";
    try {
      const res = await window.FKTogetherDesktop.packageStoreAction({ action: "restore", packageId: pkgId });
      if (!res || !res.ok) {
        out.textContent = res?.error || "Wiederherstellung fehlgeschlagen.";
        out.style.color = "#991b1b";
        return;
      }
      out.textContent = `Paket sicher wiederhergestellt nach ${res.restoredPath} (${res.completedAt}).`;
      out.style.color = "#166534";
      appendAudit("package_restored", `Paket ${pkgId} wiederhergestellt nach ${res.restoredPath}.`);
    } finally {
      setButtonBusy(triggerBtn, false);
    }
  }

  function isPendingCodingUser(u) {
    if (!u || typeof u !== "object") return false;
    return normalizeCodingUserStatus(u) === "pending" && !u.decidedAt && u.active !== true && u.isBlocked !== true;
  }

  function updatePendingBadge() {
    const badge = $("tcAdminPendingBadge");
    if (!badge) return;
    const pendingCount = loadUsers().filter(isPendingCodingUser).length;
    if (pendingCount > 0) {
      badge.textContent = String(pendingCount);
      badge.classList.remove("tc-hidden");
    } else {
      badge.textContent = "0";
      badge.classList.add("tc-hidden");
    }
  }

  function decideCodingUserRequest(uid, nextStatus) {
    const cleanNext = String(nextStatus || "").trim().toLowerCase() === "active" ? "active" : "blocked";
    const list = loadUsers();
    const target = list.find((x) => x.id === uid);
    if (!target) return null;
    const targetEmail = String(target.email || "").trim().toLowerCase();
    const prevStatus = normalizeCodingUserStatus(target);
    const nowStamp = formatBerlinNow();
    const actor = state.session ? (state.session.email || state.session.name || "Admin") : "Admin";

    // Ziel-Datensatz aktualisieren UND alle evtl. doppelten Einträge mit gleicher E-Mail bereinigen
    const updatedList = [];
    for (const item of list) {
      const itemEmail = String(item.email || "").trim().toLowerCase();
      if (item.id === uid) {
        item.status = cleanNext;
        item.active = cleanNext === "active";
        item.isBlocked = cleanNext === "blocked";
        item.decidedAt = nowStamp;
        item.decidedBy = actor;
        updatedList.push(item);
      } else if (targetEmail && itemEmail === targetEmail) {
        // Doppelter Eintrag mit derselben E-Mail (z. B. alte offene Anfrage) wird restlos entfernt
        continue;
      } else {
        updatedList.push(item);
      }
    }
    saveUsers(updatedList);

    const actionWord = cleanNext === "active" ? "akzeptiert & freigeschaltet" : "abgelehnt / gesperrt";
    appendAudit(
      cleanNext === "active" ? "coding_user_accepted" : "coding_user_blocked",
      `Anfrage von ${target.name} (${target.email}) wurde ${actionWord} (vorher: ${prevStatus}).`
    );
    const fb = $("tcAdminActionFeedback");
    if (fb) {
      fb.textContent = `Anfrage von ${target.name} (${target.email}) wurde ${actionWord} und dauerhaft aus den offenen Anfragen entfernt (${nowStamp}).`;
      fb.className = "tc-banner " + (cleanNext === "active" ? "ok" : "warn");
      fb.classList.remove("tc-hidden");
    }
    updatePendingBadge();
    renderAdminPanel();
    return target;
  }

  function renderAdminPanel() {
    updatePendingBadge();
    if (!state.session || state.session.role !== "admin") return;
    const users = loadUsers();
    const pendingUsers = users.filter(isPendingCodingUser);
    const processedUsers = users.filter((u) => !isPendingCodingUser(u));
    const stamp = formatBerlinNow();

    // 1. Offene Freischaltungs-Anfragen (streng nur offene, noch nicht entschiedene Anfragen)
    const pendingWrap = $("tcAdminPendingWrap");
    if (pendingWrap) {
      if (!pendingUsers.length) {
        pendingWrap.innerHTML = `<div class="tc-banner ok" style="margin-bottom:0;">Keine offenen Freischaltungs-Anfragen (0 · Quelle: together_coding_users · Zuletzt aktualisiert: ${esc(stamp)}).</div>`;
      } else {
        const pRows = pendingUsers.map((u) => `
          <tr>
            <td><strong>${esc(u.name)}</strong><br/><span class="tc-muted">${esc(u.email)}</span></td>
            <td><span class="tc-badge warn">Wartet auf Freischaltung</span><br/><span class="tc-muted">${esc(u.createdAt || "-")}</span></td>
            <td>
              <div class="tc-row">
                <button class="tc-btn primary" type="button" data-status-user="${esc(u.id)}" data-status-val="active">Akzeptieren &amp; freischalten</button>
                <button class="tc-btn" type="button" data-status-user="${esc(u.id)}" data-status-val="blocked">Ablehnen / Sperren</button>
              </div>
            </td>
          </tr>
        `).join("");
        pendingWrap.innerHTML = `
          <div class="tc-muted" style="margin-bottom:6px;">
            Offene Anfragen: ${pendingUsers.length} · Quelle: together_coding_users · Zuletzt aktualisiert: ${esc(stamp)}
          </div>
          <table class="tc-table">
            <thead><tr><th>Antragsteller</th><th>Eingegangen</th><th>Entscheidung</th></tr></thead>
            <tbody>${pRows}</tbody>
          </table>
        `;
      }
    }

    // 2. Bearbeitete Coding-Nutzer (Aktiv / Gesperrt)
    const wrap = $("tcAdminUsersWrap");
    if (!processedUsers.length) {
      wrap.innerHTML = `<div class="tc-muted">Noch keine bearbeiteten Coding-Nutzer (0 · Stand: ${esc(stamp)}).</div>`;
    } else {
      const rows = processedUsers.map((u) => {
        const badge = u.status === "active" ? "ok" : "err";
        const statusText = u.status === "active" ? "Aktiv (freigeschaltet)" : "Gesperrt";
        const perms = Array.isArray(u.permissions) ? u.permissions : ["only_download"];
        const permBoxes = ["only_download", "update", "upload_packages", "admin"].map((p) => `
          <label style="margin-right:8px;white-space:nowrap;">
            <input type="checkbox" data-perm-user="${esc(u.id)}" data-perm-key="${p}" ${perms.includes(p) ? "checked" : ""} /> ${p}
          </label>
        `).join("");
        return `
          <tr>
            <td><strong>${esc(u.name)}</strong><br/><span class="tc-muted">${esc(u.email)}</span></td>
            <td><span class="tc-badge ${badge}">${esc(statusText)}</span><br/><span class="tc-muted">${esc(u.decidedAt || "codingOnly: ja")}</span></td>
            <td>${permBoxes}</td>
            <td>
              <div class="tc-row">
                ${u.status !== "active"
                  ? `<button class="tc-btn primary" type="button" data-status-user="${esc(u.id)}" data-status-val="active">Reaktivieren</button>`
                  : `<button class="tc-btn" type="button" data-status-user="${esc(u.id)}" data-status-val="blocked">Sperren</button>`}
                <button class="tc-btn" type="button" data-delete-user="${esc(u.id)}">Entfernen</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
      wrap.innerHTML = `
        <div class="tc-muted" style="margin-bottom:6px;">
          Bearbeitete Coding-Nutzer: ${processedUsers.length} · Quelle: together_coding_users · Stand: ${esc(stamp)}
        </div>
        <table class="tc-table">
          <thead><tr><th>Coding-Nutzer</th><th>Status</th><th>Rechte</th><th>Verwaltung</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    }

    const audit = loadAudit();
    const auditWrap = $("tcAuditLogWrap");
    if (!audit.length) {
      auditWrap.innerHTML = `<div class="tc-muted">Noch keine Audit-Einträge.</div>`;
    } else {
      auditWrap.innerHTML = `
        <div class="tc-muted" style="margin-bottom:6px;">Einträge: ${audit.length} · Quelle: together_coding_audit · Stand: ${esc(stamp)}</div>
        <table class="tc-table">
          <thead><tr><th>Zeitpunkt</th><th>Aktion</th><th>Akteur</th><th>Detail</th></tr></thead>
          <tbody>
            ${audit.slice(0, 40).map((a) => `
              <tr>
                <td>${esc(a.timestamp)}</td>
                <td><code>${esc(a.action)}</code></td>
                <td>${esc(a.actor)}</td>
                <td>${esc(a.detail)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `;
    }
  }

  let lastSelfUpdateInfo = null;
  let selfUpdateBusy = false;

  async function checkSelfUpdate(silent) {
    const badge = $("tcSelfUpdateBadge");
    if (!state.isDesktop || !window.FKTogetherDesktop || typeof window.FKTogetherDesktop.checkSelfUpdate !== "function") {
      if (!silent) {
        openModal(
          "App aktualisieren (Browser-Modus)",
          `<p>Im Browser-Modus laedst du Updates einfach über <code>Strg+F5</code> (oder ziehst den neuesten Stand über Git).</p>
           <p class="tc-muted">In der installierten Windows-Desktop-App prüft und installiert dieser Button Updates automatisch per 1 Klick.</p>`
        );
      }
      return null;
    }

    const btn = $("tcBtnSelfUpdate");
    if (!silent) setButtonBusy(btn, true, "Prüfe Update...");
    try {
      const res = await window.FKTogetherDesktop.checkSelfUpdate({ forceFresh: !silent });
      lastSelfUpdateInfo = res;
      if (badge) {
        if (res && res.ok && res.hasUpdate) {
          badge.textContent = "Update";
          badge.classList.remove("tc-hidden");
        } else {
          badge.classList.add("tc-hidden");
        }
      }
      if (state.session) renderToolsDashboard();
      if (!silent) showSelfUpdateModal(res);
      return res;
    } catch (err) {
      if (!silent) {
        openModal("Update-Prüfung fehlgeschlagen", `<div class="tc-banner err">${esc(err?.message || String(err))}</div>`);
      }
      return null;
    } finally {
      if (!silent) setButtonBusy(btn, false);
    }
  }

  async function openExternalUrl(url) {
    const clean = String(url || "").trim();
    if (!/^https:\/\//i.test(clean)) return;
    if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.openExternal === "function") {
      await window.FKTogetherDesktop.openExternal(clean);
    } else {
      window.open(clean, "_blank", "noopener");
    }
  }

  async function triggerGhAuthLogin(feedbackEl) {
    const out = feedbackEl || $("tcGhActionFeedback");
    if (!state.isDesktop || !window.FKTogetherDesktop || typeof window.FKTogetherDesktop.launchGhAuthLogin !== "function") {
      openExternalUrl("https://github.com/login/device");
      if (out) out.textContent = "Browser-Modus: Fuehre 'gh auth login --web' in PowerShell aus und gib den Code auf github.com/login/device ein.";
      return { ok: false, error: "Desktop-Modus erforderlich." };
    }
    if (out) { out.style.color = "#475569"; out.textContent = "Starte GitHub-Anmeldung (PowerShell mit gh auth login --web)..."; }
    const res = await window.FKTogetherDesktop.launchGhAuthLogin();
    if (res && res.ok) {
      if (out) { out.style.color = "#166534"; out.textContent = res.message; }
    } else if (res && res.ghInstalled === false) {
      if (out) { out.style.color = "#92400e"; out.textContent = res.error; }
    } else {
      if (out) { out.style.color = "#991b1b"; out.textContent = res?.error || "GitHub-Anmeldung konnte nicht gestartet werden."; }
    }
    return res;
  }

  async function triggerGhInstall(feedbackEl) {
    const out = feedbackEl || $("tcGhActionFeedback");
    if (!state.isDesktop || !window.FKTogetherDesktop || typeof window.FKTogetherDesktop.launchGhInstall !== "function") {
      openExternalUrl("https://cli.github.com/");
      return { ok: false };
    }
    if (out) { out.style.color = "#475569"; out.textContent = "Starte Installation der offiziellen GitHub CLI (winget install GitHub.cli)..."; }
    const res = await window.FKTogetherDesktop.launchGhInstall();
    if (out) {
      out.style.color = res && res.ok ? "#166534" : "#991b1b";
      out.textContent = res && res.ok ? res.message : (res?.error || "Bitte über https://cli.github.com/ installieren.");
    }
    return res;
  }

  function buildGhAuthHelpHtml(extraNote) {
    return `
      <div class="tc-banner warn" style="margin-top:10px;">
        <strong>Einmalige GitHub-Anmeldung erforderlich (ca. 30 Sekunden — kein Passwort gespeichert):</strong>
        ${extraNote ? `<div style="margin-top:4px;">${esc(extraNote)}</div>` : ""}
      </div>
      <ol style="margin:6px 0 10px 18px; padding:0; font-size:13px;">
        <li>Klicke unten auf <strong>GitHub-Anmeldung starten (gh auth login --web)</strong> — es öffnet sich automatisch ein PowerShell-Fenster.</li>
        <li>Falls dort noch <em>GitHub CLI fehlt</em> erscheint, klicke zuerst auf <strong>GitHub CLI installieren</strong> (oder lade sie auf <a href="#" data-ext-url="https://cli.github.com/">cli.github.com</a> herunter).</li>
        <li>Kopiere im PowerShell-Fenster den 8-stelligen Einmal-Code, druecke <strong>Enter</strong> (oder öffne direkt <a href="#" data-ext-url="https://github.com/login/device">github.com/login/device</a>) und bestätige mit deinem GitHub-Konto.</li>
        <li>Klicke danach hier auf <strong>Verbindung prüfen &amp; Update fortsetzen</strong>.</li>
      </ol>
      <div class="tc-row" style="margin-bottom:8px;">
        <button class="tc-btn primary" type="button" data-modal-action="launch_gh_auth">GitHub-Anmeldung starten (gh auth login --web)</button>
        <button class="tc-btn" type="button" data-ext-url="https://github.com/login/device">github.com/login/device öffnen</button>
        <button class="tc-btn" type="button" data-modal-action="launch_gh_install">GitHub CLI installieren (winget)</button>
        <button class="tc-btn" type="button" data-ext-url="https://cli.github.com/">cli.github.com</button>
        <button class="tc-btn" type="button" data-modal-action="go_connections">Zum Reiter Verbindungen</button>
      </div>
      <div id="tcModalGhFeedback" class="tc-muted" style="min-height:18px;"></div>
    `;
  }

  const POST_UPDATE_PREFS_KEY = "fk_tc_post_update_opts_v1";

  function loadPostUpdatePrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(POST_UPDATE_PREFS_KEY) || "null") || {};
      return {
        launchNow: raw.launchNow !== false,
        pinDesktop: raw.pinDesktop !== false,
        pinTaskbar: raw.pinTaskbar !== false
      };
    } catch (_) {
      return { launchNow: true, pinDesktop: true, pinTaskbar: true };
    }
  }

  function savePostUpdatePrefs(opts) {
    try { localStorage.setItem(POST_UPDATE_PREFS_KEY, JSON.stringify(opts)); } catch (_) {}
  }

  function readPostUpdateOptionsFromDom() {
    const fallback = loadPostUpdatePrefs();
    const elLaunch = $("tcOptLaunchNow");
    const elDesktop = $("tcOptPinDesktop");
    const elTaskbar = $("tcOptPinTaskbar");
    const opts = {
      launchNow: elLaunch ? Boolean(elLaunch.checked) : fallback.launchNow,
      pinDesktop: elDesktop ? Boolean(elDesktop.checked) : fallback.pinDesktop,
      pinTaskbar: elTaskbar ? Boolean(elTaskbar.checked) : fallback.pinTaskbar
    };
    savePostUpdatePrefs(opts);
    return opts;
  }

  function buildPostUpdateOptionsHtml() {
    const p = loadPostUpdatePrefs();
    return `
      <div id="tcPostUpdateOptionsBox" style="margin-top:12px;padding:12px 14px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;">
        <div style="font-weight:700;font-size:13px;color:#0f172a;margin-bottom:8px;">Optionen für den Abschluss (Update läuft / danach ausführen)</div>
        <label style="display:flex;align-items:center;gap:9px;margin:6px 0;cursor:pointer;font-size:13px;color:#1e293b;">
          <input type="checkbox" id="tcOptLaunchNow" ${p.launchNow ? "checked" : ""} style="width:16px;height:16px;accent-color:#dc2626;">
          <span><strong>Jetzt starten</strong> — aktualisierte Anwendung direkt nach dem Update starten</span>
        </label>
        <label style="display:flex;align-items:center;gap:9px;margin:6px 0;cursor:pointer;font-size:13px;color:#1e293b;">
          <input type="checkbox" id="tcOptPinDesktop" ${p.pinDesktop ? "checked" : ""} style="width:16px;height:16px;accent-color:#dc2626;">
          <span><strong>Auf Desktop anheften</strong> — Desktop-Verknüpfung mit FitnessKind-Icon anlegen</span>
        </label>
        <label style="display:flex;align-items:center;gap:9px;margin:6px 0;cursor:pointer;font-size:13px;color:#1e293b;">
          <input type="checkbox" id="tcOptPinTaskbar" ${p.pinTaskbar ? "checked" : ""} style="width:16px;height:16px;accent-color:#dc2626;">
          <span><strong>An Startleiste anheften</strong> — Startmenue-Eintrag erstellen und an Startleiste / Taskleiste anheften</span>
        </label>
        <div id="tcPostUpdateShortcutFeedback" class="tc-muted" style="margin-top:6px;font-size:12px;"></div>
      </div>
    `;
  }

  function bindPostUpdateCheckboxes() {
    ["tcOptLaunchNow", "tcOptPinDesktop", "tcOptPinTaskbar"].forEach((id) => {
      const el = $(id);
      if (el) {
        el.onchange = () => readPostUpdateOptionsFromDom();
      }
    });
  }

  function showSelfUpdateModal(info) {
    if (!info || !info.ok) {
      openModal(
        "Together Coding aktualisieren — GitHub verbinden",
        `<div class="tc-banner warn">${esc(info?.error || "Update-Prüfung benötigt einmalig die GitHub-Anmeldung.")}</div>
         <p class="tc-muted">Installierter Stand: Commit <code>${esc(info?.currentCommit || state.env?.currentCommit || "unbekannt")}</code> · Geprueft: ${esc(info?.checkedAt || formatBerlinNow())}</p>
         ${buildGhAuthHelpHtml("")}`,
        [
          { label: "Schließen", primary: false, onClick: closeModal },
          { label: "Verbindung prüfen & erneut versuchen", primary: true, onClick: () => { closeModal(); checkSelfUpdate(false); } }
        ]
      );
      return;
    }

    if (!info.hasUpdate) {
      openModal(
        "Together Coding ist aktuell",
        `<div class="tc-banner ok">Installierter Commit und GitHub-Commit sind identisch.</div>
         <p><strong>Installierter Stand:</strong> Commit <code>${esc(info.currentCommit)}</code> (Quelle: ${esc(info.buildSource || "build-meta.json")})</p>
         <p><strong>GitHub-Stand (<code>main</code>):</strong> Commit <code>${esc(info.remoteShortCommit)}</code></p>
         ${info.remoteMessage ? `<p><strong>Letzte Änderung:</strong> ${esc(info.remoteMessage)}</p>` : ""}
         <p class="tc-muted">Quelle: GitHub ${esc(info.repo)} · Geprueft: ${esc(info.checkedAt)}</p>
         ${buildPostUpdateOptionsHtml()}
         <div id="tcSelfUpdateProgressWrap" class="tc-hidden" style="margin-top:12px;">
           <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
             <div id="tcSelfUpdateRunningTitle" style="font-weight:700;font-size:13.5px;color:#0f172a;">Update läuft...</div>
             <button type="button" id="tcBtnAbortSelfUpdate" class="tc-btn tc-hidden" style="padding:4px 10px;font-size:12px;border-color:#dc2626;color:#991b1b;">Download abbrechen</button>
           </div>
           <div style="background:#e2e8f0;border-radius:8px;height:10px;overflow:hidden;">
             <div id="tcSelfUpdateProgressBar" style="background:#dc2626;height:100%;width:0%;transition:width .2s;"></div>
           </div>
           <div id="tcSelfUpdateProgressText" class="tc-muted" style="margin-top:6px;">Starte Neuinstallation...</div>
         </div>
         <div id="tcSelfUpdateGhHelpWrap"></div>`,
        [
          {
            label: "Verknüpfungen jetzt anwenden",
            primary: false,
            onClick: async () => {
              const opts = readPostUpdateOptionsFromDom();
              if (state.isDesktop && window.FKTogetherDesktop.applyPostUpdateOptions) {
                const res = await window.FKTogetherDesktop.applyPostUpdateOptions({
                  toolId: "FitnessKindTogetherCoding",
                  launchNow: false,
                  pinDesktop: opts.pinDesktop,
                  pinTaskbar: opts.pinTaskbar
                });
                const fb = $("tcPostUpdateShortcutFeedback");
                if (fb) fb.textContent = res?.shortcuts?.details || "Optionen angewendet.";
              }
            }
          },
          { label: "Trotzdem neu installieren", primary: false, onClick: () => runSelfUpdateInstall(true) },
          { label: "Schließen", primary: true, onClick: closeModal }
        ]
      );
      bindPostUpdateCheckboxes();
      return;
    }

    const modeDesc = info.updateMode === "live_renderer"
      ? "Schnelles Live-Update der Oberfläche (~2 Sekunden, ohne Neustart — deine Anmeldung bleibt erhalten)."
      : "Nahtloses 1-Klick-Update (lädt das neue Setup, installiert still im Hintergrund und öffnet Together Coding automatisch wieder — ohne Setup-Assistent und ohne Neuanmeldung!).";
    const missingHint = info.localCommitMissing
      ? `<div class="tc-banner warn">Hinweis: Die lokale Build-ID war unbekannt — ein vollständiges Update wird empfohlen, damit künftige Prüfungen exakt vergleichen können.</div>`
      : "";
    const ghPreHint = info.canHotUpdate === false
      ? buildGhAuthHelpHtml("Du bist aktuell noch nicht über GitHub CLI angemeldet — melde dich unten mit 1 Klick an, damit Together Coding das Update direkt laden kann.")
      : "";

    openModal(
      "Neues Update für Together Coding verfügbar",
      `<div class="tc-banner warn"><strong>Neue Version verfügbar:</strong> <code>${esc(info.currentCommit || "unbekannt")}</code> -> <code>${esc(info.remoteShortCommit)}</code></div>
       ${missingHint}
       <p><strong>Installierter Stand:</strong> Commit <code>${esc(info.currentCommit || "unbekannt")}</code> (Quelle: ${esc(info.buildSource || "-")})</p>
       <p><strong>GitHub-Stand (<code>main</code>):</strong> Commit <code>${esc(info.remoteShortCommit)}</code></p>
       <p><strong>Änderung:</strong> ${esc(info.remoteMessage || "Aktueller Stand auf GitHub")}</p>
       <p><strong>Update-Modus:</strong> ${esc(modeDesc)}</p>
       <p class="tc-muted">Quelle: GitHub ${esc(info.repo)} · Geprüft: ${esc(info.checkedAt)}</p>
       ${buildPostUpdateOptionsHtml()}
       <div id="tcSelfUpdateProgressWrap" class="tc-hidden" style="margin-top:12px;">
         <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
           <div id="tcSelfUpdateRunningTitle" style="font-weight:700;font-size:13.5px;color:#0f172a;">Update läuft...</div>
           <button type="button" id="tcBtnAbortSelfUpdate" class="tc-btn tc-hidden" style="padding:4px 10px;font-size:12px;border-color:#dc2626;color:#991b1b;">Download abbrechen</button>
         </div>
         <div style="background:#e2e8f0;border-radius:8px;height:10px;overflow:hidden;">
           <div id="tcSelfUpdateProgressBar" style="background:#dc2626;height:100%;width:0%;transition:width .2s;"></div>
         </div>
         <div id="tcSelfUpdateProgressText" class="tc-muted" style="margin-top:6px;">Starte Update...</div>
       </div>
       <div id="tcSelfUpdatePostActions" class="tc-hidden" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;"></div>
       <div id="tcSelfUpdateGhHelpWrap">${ghPreHint}</div>`,
      info.canHotUpdate === false
        ? [
            { label: "Später", primary: false, onClick: closeModal },
            { label: "Verbindung prüfen & Update fortsetzen", primary: true, onClick: () => runSelfUpdateInstall(false) }
          ]
        : [
            { label: "Später", primary: false, onClick: closeModal },
            { label: "Jetzt automatisch aktualisieren (1 Klick)", primary: true, onClick: () => runSelfUpdateInstall(false) }
          ]
    );
    bindPostUpdateCheckboxes();
  }

  async function runSelfUpdateInstall(force) {
    if (selfUpdateBusy || !state.isDesktop) return;
    selfUpdateBusy = true;
    const postOpts = readPostUpdateOptionsFromDom();
    const wrap = $("tcSelfUpdateProgressWrap");
    const runTitle = $("tcSelfUpdateRunningTitle");
    const abortBtn = $("tcBtnAbortSelfUpdate");
    const bar = $("tcSelfUpdateProgressBar");
    const txt = $("tcSelfUpdateProgressText");
    const fb = $("tcPostUpdateShortcutFeedback");
    const postAct = $("tcSelfUpdatePostActions");
    const ghWrap = $("tcSelfUpdateGhHelpWrap");
    if (wrap) wrap.classList.remove("tc-hidden");
    if (runTitle) {
      runTitle.style.color = "#0f172a";
      runTitle.textContent = "Update läuft (Update is running)...";
    }
    if (abortBtn) {
      abortBtn.classList.remove("tc-hidden");
      abortBtn.disabled = false;
      abortBtn.textContent = "Download abbrechen";
      abortBtn.onclick = async () => {
        abortBtn.disabled = true;
        abortBtn.textContent = "Wird abgebrochen...";
        if (window.FKTogetherDesktop && typeof window.FKTogetherDesktop.abortActiveDownload === "function") {
          await window.FKTogetherDesktop.abortActiveDownload({ reason: "Download durch Nutzer abgebrochen." });
        }
      };
    }
    if (bar) {
      bar.style.background = "#16a34a";
      bar.style.width = "10%";
    }
    if (txt) {
      txt.style.color = "#475569";
      txt.textContent = force ? "Erzwinge frischen Download des Installers..." : "Update wird gestartet...";
    }
    if (postAct) {
      postAct.classList.add("tc-hidden");
      postAct.innerHTML = "";
    }

    try {
      const res = await window.FKTogetherDesktop.installSelfUpdate({
        force: Boolean(force),
        launchNow: postOpts.launchNow,
        pinDesktop: postOpts.pinDesktop,
        pinTaskbar: postOpts.pinTaskbar
      });
      if (!res || !res.ok) {
        const errText = res?.error || "Update fehlgeschlagen — Download wurde abgebrochen.";
        if (abortBtn) abortBtn.classList.add("tc-hidden");
        if (runTitle) {
          runTitle.style.color = "#991b1b";
          runTitle.textContent = res?.aborted ? "Download abgebrochen (Fehler)" : "Update unterbrochen";
        }
        if (bar) {
          bar.style.background = "#dc2626";
          bar.style.width = "100%";
        }
        if (txt) {
          txt.textContent = errText;
          txt.style.color = "#991b1b";
        }
        if (ghWrap && /gh auth login/i.test(errText)) {
          ghWrap.innerHTML = buildGhAuthHelpHtml("Fuehre einfach Schritt 1 bis 4 direkt hier aus — kein Neustart und kein Tippen nötig.");
        }
        return;
      }
      if (abortBtn) abortBtn.classList.add("tc-hidden");
      if (ghWrap) ghWrap.innerHTML = "";
      if (res.alreadyCurrent) {
        if (runTitle) {
          runTitle.style.color = "#166534";
          runTitle.textContent = "Bereits aktuell";
        }
        if (bar) {
          bar.style.background = "#16a34a";
          bar.style.width = "100%";
        }
        if (txt) txt.textContent = "Bereits aktuell!";
        return;
      }
      appendAudit("self_update_installed", `Together Coding aktualisiert (${res.mode}) -> ${res.newCommit || "neu"}.`);
      if (runTitle) {
        runTitle.style.color = "#166534";
        runTitle.textContent = "Update abgeschlossen";
      }
      if (bar) {
        bar.style.background = "#16a34a";
        bar.style.width = "100%";
      }
      if (fb && res.shortcuts && res.shortcuts.details) {
        fb.textContent = res.shortcuts.details;
        fb.style.color = "#166534";
      }
      if (txt) {
        txt.style.color = "#166534";
        txt.textContent = res.mode === "live_renderer"
          ? (res.launchNow
              ? `Live-Update auf ${res.newCommit} abgeschlossen — Anwendung wird jetzt gestartet...`
              : `Live-Update auf ${res.newCommit} abgeschlossen. Setze oben die gewuenschten Haken und klicke auf 'Jetzt starten'.`)
          : `Installer heruntergeladen (${res.newCommit}) und mit deinen gewählten Optionen gestartet...`;
      }
      if (res.mode === "live_renderer" && !res.launchNow && postAct) {
        postAct.classList.remove("tc-hidden");
        postAct.innerHTML = `<button type="button" class="tc-btn primary" id="tcBtnFinishApplyLaunch">Optionen anwenden &amp; Jetzt starten</button>`;
        const btn = $("tcBtnFinishApplyLaunch");
        if (btn) {
          btn.onclick = async () => {
            const finalOpts = readPostUpdateOptionsFromDom();
            btn.disabled = true;
            btn.textContent = "Wird ausgeführt...";
            await window.FKTogetherDesktop.applyPostUpdateOptions({
              toolId: "FitnessKindTogetherCoding",
              launchNow: finalOpts.launchNow,
              pinDesktop: finalOpts.pinDesktop,
              pinTaskbar: finalOpts.pinTaskbar
            });
            if (!finalOpts.launchNow) {
              btn.disabled = false;
              btn.textContent = "Optionen gespeichert";
              closeModal();
            }
          };
        }
      }
    } catch (err) {
      if (abortBtn) abortBtn.classList.add("tc-hidden");
      if (runTitle) {
        runTitle.style.color = "#991b1b";
        runTitle.textContent = "Download abgebrochen (Fehler)";
      }
      if (bar) {
        bar.style.background = "#dc2626";
        bar.style.width = "100%";
      }
      if (txt) {
        txt.textContent = "Download wegen Fehler abgebrochen: " + (err?.message || String(err));
        txt.style.color = "#991b1b";
      }
      if (window.FKTogetherDesktop && typeof window.FKTogetherDesktop.abortActiveDownload === "function") {
        try { await window.FKTogetherDesktop.abortActiveDownload({ reason: "Download wegen Fehler abgebrochen." }); } catch (_) {}
      }
    } finally {
      if (abortBtn) abortBtn.classList.add("tc-hidden");
      selfUpdateBusy = false;
    }
  }

  function showGitHubGuide() {
    openModal(
      "GitHub sicher verbinden (1-Klick-Assistent)",
      `${buildGhAuthHelpHtml("Together Coding speichert niemals dein GitHub-Passwort — alles läuft über den offiziellen GitHub OAuth Device Flow.")}
       <div class="tc-banner ok">Sobald die Anmeldung abgeschlossen ist, funktionieren In-App-Updates, Live-Diffs und der Coding-Agent für alle 5 privaten Repositories automatisch.</div>`,
      [
        { label: "Schließen", primary: false, onClick: closeModal },
        { label: "Verbindung jetzt testen", primary: true, onClick: () => { closeModal(); switchTab("connections"); refreshGitHubStatus(); } }
      ]
    );
  }

  function showHowToStart() {
    openModal(
      "So startest du FitnessKind Together Coding",
      `<h3>Variante A: Windows-Desktop-App</h3>
       <ol>
         <li>Installiertes Programm <strong>FitnessKind Together Coding</strong> über Desktop/Startmenue starten (oder Doppelklick auf <code>Start-Together-Coding.cmd</code>).</li>
         <li>Im Reiter <strong>Verbindungen</strong> GitHub (<code>gh auth login --web</code>) und optional deine lokale Cloud-Konfiguration prüfen.</li>
         <li>Unter <strong>Tools &amp; Updates</strong> alle 5 FitnessKind-Projekte mit automatischem Backup herunterladen und aktuell halten.</li>
         <li>Für Updates von Together Coding selbst einfach oben rechts auf <strong>App aktualisieren</strong> klicken.</li>
       </ol>
       <h3>Variante B: Direkt im Browser</h3>
       <ol>
         <li>Starte <code>npm run serve:web</code> und öffne <code>http://127.0.0.1:4179</code> (oder öffne <code>renderer/index.html</code>).</li>
         <li>Coding-Nutzer registrieren sich einmalig und warten auf Admin-Freischaltung.</li>
       </ol>`
    );
  }

  function bindAllEventsImmediately() {
    wirePasswordEyes();

    $("tcRegPassword").addEventListener("input", updatePasswordLiveHint);
    $("tcRegPasswordRepeat").addEventListener("input", updatePasswordLiveHint);
    $("tcBtnCodingRegister").addEventListener("click", registerCodingUser);
    $("tcBtnCodingLogin").addEventListener("click", loginCodingUser);
    $("tcBtnAdminLogin").addEventListener("click", loginAdmin);
    $("tcBtnLogout").addEventListener("click", logout);

    if ($("tcBtnSelfUpdate")) {
      $("tcBtnSelfUpdate").addEventListener("click", () => checkSelfUpdate(false));
    }

    // Enter-Taste fuer schnelle Anmeldung
    $("tcLoginPassword").addEventListener("keydown", (e) => { if (e.key === "Enter") loginCodingUser(); });
    $("tcAdminPassword").addEventListener("keydown", (e) => { if (e.key === "Enter") loginAdmin(); });

    document.querySelectorAll(".tc-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    if ($("tcBtnUpdateAll")) {
      $("tcBtnUpdateAll").addEventListener("click", handleUpdateAllTools);
    }
    if ($("tcToggleWinNotify")) {
      $("tcToggleWinNotify").addEventListener("change", async (ev) => {
        const enabled = Boolean(ev.target.checked);
        await saveConfigPatch({ windowsNotificationsEnabled: enabled });
        showToolsLaunchStatus(
          enabled
            ? "Windows-Benachrichtigungen aktiviert: Neue Updates werden automatisch gemeldet."
            : "Windows-Benachrichtigungen deaktiviert.",
          false
        );
      });
    }
    if ($("tcBtnTestWinNotify")) {
      $("tcBtnTestWinNotify").addEventListener("click", async () => {
        const tools = state.tools.length ? state.tools : DEFAULT_TOOLS;
        const outdated = tools.filter((t) => !isToolVerifiedUpToDate(t));
        const bodyText = outdated.length
          ? `Aktuell neues Update für: ${outdated.map((t) => `${t.repo}${t.remoteHead ? " (" + t.remoteHead + ")" : ""}`).join(", ")}.`
          : "Alle 5 FitnessKind-Programme sind aktuell. Neue Updates werden hier automatisch gemeldet.";
        if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.sendWindowsNotification === "function") {
          const res = await window.FKTogetherDesktop.sendWindowsNotification({
            title: "FitnessKind Together Coding · Update-Meldung",
            body: bodyText,
            focusTab: "tools"
          });
          if (res && res.ok) {
            showToolsLaunchStatus("Windows-Test-Benachrichtigung gesendet.", false);
          } else {
            showToolsLaunchStatus(`Benachrichtigung nicht möglich: ${res?.error || "Windows-Fokusassistent prüfen."}`, true);
          }
        } else if (typeof window.Notification !== "undefined") {
          try {
            const perm = await window.Notification.requestPermission();
            if (perm === "granted") {
              new window.Notification("FitnessKind Together Coding · Update-Meldung", { body: bodyText });
              showToolsLaunchStatus("Browser-Test-Benachrichtigung gesendet.", false);
            } else {
              showToolsLaunchStatus("Browser-Benachrichtigungen wurden abgelehnt.", true);
            }
          } catch (err) {
            showToolsLaunchStatus("Benachrichtigung fehlgeschlagen: " + (err?.message || err), true);
          }
        }
      });
    }
    $("tcBtnCheckNow").addEventListener("click", () => syncAllStateLive("manual"));
    $("tcBtnShowHowTo").addEventListener("click", showHowToStart);
    $("tcBtnRunScan").addEventListener("click", runOptInScan);
    if ($("tcBtnAutoScanCloud")) $("tcBtnAutoScanCloud").addEventListener("click", runAutoScanConnections);
    if ($("tcBtnAutoScanPackages")) $("tcBtnAutoScanPackages").addEventListener("click", runAutoScanPackages);
    $("tcBtnSavePaths").addEventListener("click", saveEditedPaths);
    $("tcBtnCheckGh").addEventListener("click", async () => {
      await saveConfigPatch({ githubOwner: $("tcGithubOwner").value.trim() || "erikgoersch0401-design" });
      refreshGitHubStatus();
    });
    if ($("tcBtnLaunchGhAuth")) {
      $("tcBtnLaunchGhAuth").addEventListener("click", () => triggerGhAuthLogin($("tcGhActionFeedback")));
    }
    if ($("tcBtnOpenGhDevice")) {
      $("tcBtnOpenGhDevice").addEventListener("click", () => openExternalUrl("https://github.com/login/device"));
    }
    if ($("tcBtnLaunchGhInstall")) {
      $("tcBtnLaunchGhInstall").addEventListener("click", () => triggerGhInstall($("tcGhActionFeedback")));
    }
    if ($("tcBtnOpenGhCliSite")) {
      $("tcBtnOpenGhCliSite").addEventListener("click", () => openExternalUrl("https://cli.github.com/"));
    }
    $("tcBtnGhGuide").addEventListener("click", showGitHubGuide);
    $("tcBtnSaveCloud").addEventListener("click", saveCloudConfig);
    $("tcBtnSavePkgConfig").addEventListener("click", async () => {
      await saveConfigPatch({
        packageStore: {
          localDir: $("tcPkgLocalDir").value.trim(),
          googleDriveFolderUrl: $("tcPkgGDriveUrl").value.trim(),
          oneDriveFolderUrl: $("tcPkgOneDriveUrl").value.trim()
        }
      });
      populateConfigFields();
      $("tcPkgActionStatus").textContent = `Paket-Speicher-Einstellungen gesichert (${formatBerlinNow()}).`;
    });
    $("tcBtnCreatePackage").addEventListener("click", createPackage);
    $("tcBtnRefreshPackages").addEventListener("click", refreshPackages);

    $("tcBtnAddScanRoot").addEventListener("click", async () => {
      if (!state.isDesktop) return;
      const res = await window.FKTogetherDesktop.pickFolder("Such-Ordner freigeben");
      if (res && !res.canceled && res.path) {
        const cur = $("tcApprovedRoots").value.trim();
        $("tcApprovedRoots").value = cur ? `${cur}\n${res.path}` : res.path;
      }
    });

    document.querySelectorAll("[data-pick-for]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!state.isDesktop) return;
        const target = $(btn.getAttribute("data-pick-for"));
        const res = await window.FKTogetherDesktop.pickFolder("Ordner auswählen");
        if (res && !res.canceled && res.path && target) target.value = res.path;
      });
    });

    // Event-Delegation fuer Warteschlange-Panel
    if ($("tcQueuePanel")) {
      $("tcQueuePanel").addEventListener("click", (ev) => {
        if (ev.target.closest("#tcBtnClearQueue")) {
          clearUpdateQueue();
          return;
        }
        if (ev.target.closest("#tcBtnDismissQueue")) {
          dismissQueuePanel();
          return;
        }
        const deqBtn = ev.target.closest("[data-dequeue-tool]");
        if (deqBtn) {
          removeFromQueue(deqBtn.getAttribute("data-dequeue-tool"));
          return;
        }
        const retryBtn = ev.target.closest("[data-retry-backup-tool]");
        if (retryBtn) {
          const tid = retryBtn.getAttribute("data-retry-backup-tool");
          const mode = retryBtn.getAttribute("data-retry-mode") || "update_only";
          enqueueToolTask(tid, mode, { allowWithBackup: true, batch: false });
        }
      });
    }

    // Event-Delegation fuer dynamische Tabellen & Tool-Karten
    $("tcToolsGrid").addEventListener("click", (ev) => {
      const openUpdatedBtn = ev.target.closest("[data-open-updated-tool]");
      if (openUpdatedBtn) {
        handleUpdateAndOpenTool(openUpdatedBtn.getAttribute("data-open-updated-tool"), false);
        return;
      }
      const dlBtn = ev.target.closest("[data-dl-tool]");
      if (dlBtn) {
        handleToolDownloadOrUpdate(dlBtn.getAttribute("data-dl-tool"), false);
        return;
      }
      const openBtn = ev.target.closest("[data-open-path]");
      if (openBtn && state.isDesktop) {
        window.FKTogetherDesktop.openPath(openBtn.getAttribute("data-open-path"));
      }
    });

    $("tcPkgTableWrap").addEventListener("click", (ev) => {
      const restoreBtn = ev.target.closest("[data-restore-pkg]");
      if (restoreBtn) {
        restorePackage(restoreBtn.getAttribute("data-restore-pkg"), restoreBtn);
      }
    });

    const handleAdminClick = (ev) => {
      const statusBtn = ev.target.closest("[data-status-user]");
      if (statusBtn) {
        decideCodingUserRequest(statusBtn.getAttribute("data-status-user"), statusBtn.getAttribute("data-status-val"));
        return;
      }
      const delBtn = ev.target.closest("[data-delete-user]");
      if (delBtn) {
        const uid = delBtn.getAttribute("data-delete-user");
        const list = loadUsers();
        const target = list.find((x) => x.id === uid);
        if (!target) return;
        saveUsers(list.filter((x) => x.id !== uid));
        appendAudit("coding_user_removed", `Coding-Nutzer ${target.email} entfernt.`);
        renderAdminPanel();
      }
    };

    if ($("tcAdminPendingWrap")) $("tcAdminPendingWrap").addEventListener("click", handleAdminClick);
    $("tcAdminUsersWrap").addEventListener("click", handleAdminClick);

    $("tcAdminUsersWrap").addEventListener("change", (ev) => {
      const cb = ev.target.closest("[data-perm-user]");
      if (!cb) return;
      const uid = cb.getAttribute("data-perm-user");
      const key = cb.getAttribute("data-perm-key");
      const list = loadUsers();
      const target = list.find((x) => x.id === uid);
      if (!target) return;
      const set = new Set(Array.isArray(target.permissions) ? target.permissions : []);
      if (cb.checked) set.add(key); else set.delete(key);
      target.permissions = Array.from(set);
      saveUsers(list);
      appendAudit("coding_user_permissions_changed", `Coding-Nutzer ${target.email} Rechte: ${target.permissions.join(", ") || "keine"}.`);
    });

    // Event-Delegation fuer direkte Links & 1-Klick-Aktionen innerhalb von Modals
    if ($("tcModalBody")) {
      $("tcModalBody").addEventListener("click", (ev) => {
        const extEl = ev.target.closest("[data-ext-url]");
        if (extEl) {
          ev.preventDefault();
          openExternalUrl(extEl.getAttribute("data-ext-url"));
          return;
        }
        const actEl = ev.target.closest("[data-modal-action]");
        if (!actEl) return;
        const act = actEl.getAttribute("data-modal-action");
        const fb = $("tcModalGhFeedback");
        if (act === "launch_gh_auth") {
          triggerGhAuthLogin(fb);
        } else if (act === "launch_gh_install") {
          triggerGhInstall(fb);
        } else if (act === "go_connections") {
          closeModal();
          if (state.session) switchTab("connections");
        }
      });
    }

    $("tcModalCloseBtn").addEventListener("click", closeModal);
    $("tcModalBackdrop").addEventListener("click", (ev) => {
      if (ev.target === $("tcModalBackdrop")) closeModal();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeModal();
    });
  }

  async function init() {
    bindAllEventsImmediately();
    updatePendingBadge();

    if (state.isDesktop) {
      $("tcStandBar").textContent = `Zuletzt aktualisiert: ${APP_STAND} · v${APP_VERSION} · Windows Desktop`;
      if (typeof window.FKTogetherDesktop.onSelfUpdateProgress === "function") {
        window.FKTogetherDesktop.onSelfUpdateProgress((p) => {
          const wrap = $("tcSelfUpdateProgressWrap");
          const runTitle = $("tcSelfUpdateRunningTitle");
          const abortBtn = $("tcBtnAbortSelfUpdate");
          const bar = $("tcSelfUpdateProgressBar");
          const txt = $("tcSelfUpdateProgressText");
          if (wrap) wrap.classList.remove("tc-hidden");
          if (p.error || p.aborted) {
            if (abortBtn) abortBtn.classList.add("tc-hidden");
            if (runTitle) {
              runTitle.style.color = "#991b1b";
              runTitle.textContent = "Download abgebrochen (Fehler)";
            }
            if (bar) {
              bar.style.background = "#dc2626";
              bar.style.width = "100%";
            }
          } else {
            if (bar) {
              bar.style.background = "#16a34a";
              if (typeof p.percent === "number") bar.style.width = `${Math.max(0, Math.min(100, p.percent))}%`;
            }
            if (p.done && abortBtn) abortBtn.classList.add("tc-hidden");
          }
          if (txt && p.message) {
            txt.textContent = p.message;
            txt.style.color = (p.error || p.aborted) ? "#991b1b" : (p.done ? "#166534" : "#475569");
          }
        });
      }
      if (typeof window.FKTogetherDesktop.onFocusTab === "function") {
        window.FKTogetherDesktop.onFocusTab((tab) => {
          if (state.session && tab) switchTab(tab);
        });
      }
      if (typeof window.FKTogetherDesktop.onLiveUpdated === "function") {
        window.FKTogetherDesktop.onLiveUpdated((info) => {
          if (state.session) {
            syncAllStateLive("live_update");
          } else if (info && info.commit) {
            showGlobalError("");
          }
        });
      }
      if (typeof window.FKTogetherDesktop.onToolUpdateProgress === "function") {
        window.FKTogetherDesktop.onToolUpdateProgress((p) => {
          setToolProgress(p);
        });
      }
      try {
        state.env = await window.FKTogetherDesktop.getEnv();
        if (state.env && state.env.config) state.config = state.env.config;
        if (state.env && state.env.localCloudConfig && !window.FITNESSKIND_CLOUD_CONFIG) {
          window.FITNESSKIND_CLOUD_CONFIG = state.env.localCloudConfig;
        }
        const shaTag = state.env?.currentCommit ? ` · ${state.env.currentCommit}` : "";
        $("tcStandBar").textContent = `Zuletzt aktualisiert: ${APP_STAND || state.env?.appStand} · v${state.env?.appVersion || APP_VERSION}${shaTag} · Windows Desktop (Electron ${state.env?.electronVersion || ""})`;
      } catch (err) {
        showGlobalError("Desktop-Umgebung konnte nicht vollständig geladen werden: " + (err?.message || err));
      }
      // Automatische Hintergrund-Updatepruefung 2s nach Start
      setTimeout(() => { checkSelfUpdate(true); }, 2000);
    } else {
      try {
        const saved = JSON.parse(localStorage.getItem(LS_BROWSER_CFG_KEY) || "null");
        if (saved) state.config = { ...state.config, ...saved };
      } catch (_) {}
      $("tcStandBar").textContent = `Zuletzt aktualisiert: ${APP_STAND} · v${APP_VERSION} · Browser-Modus`;
    }

    // Automatischer Live-Abgleich beim Zurueckwechseln ins Fenster (max. 1x pro 60s, ohne Neustart)
    window.addEventListener("focus", () => {
      if (!state.session || state.queueRunning || state.checkingReadmes) return;
      const nowMs = Date.now();
      if (nowMs - state.lastFocusRefreshAt >= 60000) {
        state.lastFocusRefreshAt = nowMs;
        syncAllStateLive("focus");
      }
    });

    // Persistente Sitzung wiederherstellen (bleibt nach jedem Live- oder Setup-Update ohne Neuanmeldung erhalten!)
    let restoredSession = null;
    if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.getSavedSession === "function") {
      try {
        const sr = await window.FKTogetherDesktop.getSavedSession();
        if (sr && sr.ok && sr.session && sr.session.id) restoredSession = sr.session;
      } catch (_) {}
    }
    if (!restoredSession) {
      try {
        const ls = JSON.parse(localStorage.getItem(LS_SESSION_KEY) || "null");
        if (ls && ls.id) restoredSession = ls;
      } catch (_) {}
    }
    if (!restoredSession) {
      try {
        const ss = JSON.parse(sessionStorage.getItem(LS_SESSION_KEY) || "null");
        if (ss && ss.id) restoredSession = ss;
      } catch (_) {}
    }
    if (restoredSession) {
      state.session = restoredSession;
      persistSession(restoredSession);
      enterMainApp();
    }

    // Falls gerade ein Update abgeschlossen wurde, sofort klar bestaetigen
    if (state.isDesktop && window.FKTogetherDesktop && typeof window.FKTogetherDesktop.consumeJustUpdated === "function") {
      try {
        const upd = await window.FKTogetherDesktop.consumeJustUpdated();
        if (upd && upd.ok && upd.info && upd.info.toCommit) {
          const msg = `Update erfolgreich abgeschlossen: Stand ${upd.info.toCommit} ist jetzt aktiv (Anmeldung automatisch beibehalten).`;
          showToolsLaunchStatus(msg, false);
          appendAudit("self_update_verified_after_restart", msg);
        }
      } catch (_) {}
    }
  }

  window.FKTogetherCoding = {
    validatePassword,
    hashPassword,
    formatBerlinNow,
    decideCodingUserRequest,
    isToolVerifiedUpToDate,
    enqueueToolTask,
    syncAllStateLive,
    setToolProgress,
    switchTab,
    handleUpdateAllTools,
    handleUpdateAndOpenTool,
    handleToolDownloadOrUpdate,
    checkSelfUpdate,
    refreshGitHubStatus,
    triggerGhAuthLogin,
    triggerGhInstall,
    openExternalUrl,
    showGitHubGuide,
    getStateSnapshot: () => ({
      isDesktop: state.isDesktop,
      activeTab: state.activeTab || "tools",
      loggedIn: Boolean(state.session && state.session.id),
      role: state.session ? state.session.role : "",
      userName: state.session ? state.session.name : "",
      tools: state.tools.length ? state.tools : DEFAULT_TOOLS,
      queueRunning: state.queueRunning,
      queueLength: state.updateQueue.length,
      activeQueueItem: state.activeQueueItem,
      lastReadmeCheckAt: state.lastReadmeCheckAt,
      env: state.env,
      config: state.config,
      lastSelfUpdateInfo
    }),
    DEFAULT_TOOLS
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
