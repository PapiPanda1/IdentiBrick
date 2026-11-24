const { contextBridge, ipcRenderer } = require('electron');

// Narrow bridge: the page can ask the main process to open Mecabricks or report session status.
// No credentials ever pass through here; sign-in happens on mecabricks.com itself.
contextBridge.exposeInMainWorld('brickpull', {
  mecabricks: {
    connect: () => ipcRenderer.invoke('meca:connect'),
    status: () => ipcRenderer.invoke('meca:status'),
    open: (url) => ipcRenderer.invoke('meca:open', url),
    disconnect: () => ipcRenderer.invoke('meca:disconnect'),
  },
});
