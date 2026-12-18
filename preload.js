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
  onSelfUpdateProgress: (cb) => {
    if (typeof cb !== "function") return () => {};
    const handler = (_ev, data) => cb(data);
    ipcRenderer.on("tc:self-update-progress", handler);
    return () => ipcRenderer.removeListener("tc:self-update-progress", handler);
  }
});
