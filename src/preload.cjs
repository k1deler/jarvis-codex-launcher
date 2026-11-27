const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("codexBridge", {
  state: () => ipcRenderer.invoke("bridge-state"),
  retry: () => ipcRenderer.invoke("bridge-retry"),
  handoff: () => ipcRenderer.invoke("bridge-handoff"),
  exit: () => ipcRenderer.invoke("bridge-exit"),
  subscribe: (fn) =>
    ipcRenderer.on("bridge-state", (_event, value) => fn(value)),
});
