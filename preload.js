const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("FKTogetherDesktop", {
  isDesktop: true,
  getEnv: () => ipcRenderer.invoke("tc:getEnv"),
  saveConfig: (patch) => ipcRenderer.invoke("tc:saveConfig", patch),
  pickFolder: (title) => ipcRenderer.invoke("tc:pickFolder", title),
  scanApprovedPaths: (payload) => ipcRenderer.invoke("tc:scanApprovedPaths", payload),
  checkGitHubCli: () => ipcRenderer.invoke("tc:checkGitHubCli"),
  fetchRepoReadmes: () => ipcRenderer.invoke("tc:fetchRepoReadmes"),
  downloadOrUpdateTool: (payload) => ipcRenderer.invoke("tc:downloadOrUpdateTool", payload),
  updateAndOpenTool: (payload) => ipcRenderer.invoke("tc:updateAndOpenTool", payload),
  packageStoreAction: (payload) => ipcRenderer.invoke("tc:packageStoreAction", payload),
  saveCloudConfig: (cfg) => ipcRenderer.invoke("tc:saveCloudConfig", cfg),
  openPath: (p) => ipcRenderer.invoke("tc:openPath", p),
  openExternal: (url) => ipcRenderer.invoke("tc:openExternal", url),
  checkSelfUpdate: (opts) => ipcRenderer.invoke("tc:checkSelfUpdate", opts),
  installSelfUpdate: (opts) => ipcRenderer.invoke("tc:installSelfUpdate", opts),
  abortActiveDownload: (payload) => ipcRenderer.invoke("tc:abortActiveDownload", payload),
  applyPostUpdateOptions: (payload) => ipcRenderer.invoke("tc:applyPostUpdateOptions", payload),
  getSavedSession: () => ipcRenderer.invoke("tc:getSavedSession"),
  saveSession: (session) => ipcRenderer.invoke("tc:saveSession", session),
  clearSession: () => ipcRenderer.invoke("tc:clearSession"),
  consumeJustUpdated: () => ipcRenderer.invoke("tc:consumeJustUpdated"),
  sendWindowsNotification: (payload) => ipcRenderer.invoke("tc:sendWindowsNotification", payload),
  launchGhAuthLogin: () => ipcRenderer.invoke("tc:launchGhAuthLogin"),
  launchGhInstall: () => ipcRenderer.invoke("tc:launchGhInstall"),
  agentRunDiagnostics: () => ipcRenderer.invoke("tc:agentRunDiagnostics"),
  agentInspectAllTools: () => ipcRenderer.invoke("tc:agentInspectAllTools"),
  agentSearchLocalCode: (payload) => ipcRenderer.invoke("tc:agentSearchLocalCode", payload),
  historyList: () => ipcRenderer.invoke("tc:historyList"),
  historySaveSession: (payload) => ipcRenderer.invoke("tc:historySaveSession", payload),
  historyExportPdf: (payload) => ipcRenderer.invoke("tc:historyExportPdf", payload),
  historyImportPdf: () => ipcRenderer.invoke("tc:historyImportPdf"),
  historySyncGitHub: () => ipcRenderer.invoke("tc:historySyncGitHub"),
  historyOpenPdf: (payload) => ipcRenderer.invoke("tc:historyOpenPdf", payload),
  historyDeleteLocal: (payload) => ipcRenderer.invoke("tc:historyDeleteLocal", payload),
  onSelfUpdateProgress: (cb) => {
    if (typeof cb !== "function") return () => {};
    const handler = (_ev, data) => cb(data);
    ipcRenderer.on("tc:self-update-progress", handler);
    return () => ipcRenderer.removeListener("tc:self-update-progress", handler);
  },
  onFocusTab: (cb) => {
    if (typeof cb !== "function") return () => {};
    const handler = (_ev, tab) => cb(tab);
    ipcRenderer.on("tc:focus-tab", handler);
    return () => ipcRenderer.removeListener("tc:focus-tab", handler);
  },
  onLiveUpdated: (cb) => {
    if (typeof cb !== "function") return () => {};
    const handler = (_ev, info) => cb(info);
    ipcRenderer.on("tc:live-updated", handler);
    return () => ipcRenderer.removeListener("tc:live-updated", handler);
  },
  onToolUpdateProgress: (cb) => {
    if (typeof cb !== "function") return () => {};
    const handler = (_ev, data) => cb(data);
    ipcRenderer.on("tc:tool-update-progress", handler);
    return () => ipcRenderer.removeListener("tc:tool-update-progress", handler);
  }
});
