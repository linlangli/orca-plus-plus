const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('__orcaPluginFrameTransport', {
  send: (message) => ipcRenderer.send('design-probe', message),
  subscribe: (fn) => ipcRenderer.on('design-probe', (_, message) => fn(message))
})
