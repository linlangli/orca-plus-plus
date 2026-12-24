import { contextBridge, ipcRenderer } from 'electron'
import type { NexusBridge } from '../../protocol'

let alias = ''
const bridge: NexusBridge = {
  hosts: () => ipcRenderer.invoke('nexus:hosts'),
  selectHost: (name) => {
    alias = name
  },
  snapshot: () => ipcRenderer.invoke('nexus:snapshot', alias),
  chooseFolder: () => ipcRenderer.invoke('nexus:folder', alias),
  newSession: (workspaceId) => ipcRenderer.invoke('nexus:new', alias, workspaceId),
  send: (sessionId, prompt) => ipcRenderer.invoke('nexus:send', alias, sessionId, prompt),
  stop: (runId) => ipcRenderer.invoke('nexus:stop', alias, runId),
  decide: (approvalId, allow) => ipcRenderer.invoke('nexus:decide', alias, approvalId, allow)
}
contextBridge.exposeInMainWorld('nexus', bridge)
