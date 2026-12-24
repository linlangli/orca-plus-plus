import { contextBridge, ipcRenderer } from 'electron'
import type { NexusBridge } from '../../protocol'

let alias = ''
const bridge: NexusBridge = {
  account: (action) => ipcRenderer.invoke('nexus:account', alias, action),
  openLogin: () => ipcRenderer.invoke('nexus:openLogin', alias),
  planWorktree: (input) => ipcRenderer.invoke('nexus:planWorktree', alias, input),
  archive: (id, archived) => ipcRenderer.invoke('nexus:archive', alias, id, archived),
  createWorktree: (input, expected) =>
    ipcRenderer.invoke('nexus:createWorktree', alias, input, expected),
  review: (target) => ipcRenderer.invoke('nexus:review', alias, target),
  confirm: (target, stamp) => ipcRenderer.invoke('nexus:confirm', alias, target, stamp),
  hosts: () => ipcRenderer.invoke('nexus:hosts'),
  attention: (name) => ipcRenderer.invoke('nexus:attention', name),
  selectHost: (name) => {
    alias = name
  },
  snapshot: (after, hostId, known) =>
    ipcRenderer.invoke('nexus:snapshot', alias, after, hostId, known),
  chooseFolder: (projectId) => ipcRenderer.invoke('nexus:folder', alias, projectId),
  newChat: () => ipcRenderer.invoke('nexus:chat', alias),
  merge: (input) => ipcRenderer.invoke('nexus:merge', alias, input),
  rename: (entity, id, title) => ipcRenderer.invoke('nexus:rename', alias, entity, id, title),
  files: (workspaceId, query) => ipcRenderer.invoke('nexus:files', alias, workspaceId, query),
  newSession: (workspaceId) => ipcRenderer.invoke('nexus:new', alias, workspaceId),
  send: (sessionId, prompt, citations, operationId) =>
    ipcRenderer.invoke('nexus:send', alias, sessionId, prompt, citations, operationId),
  deliver: (sessionId, action) => ipcRenderer.invoke('nexus:deliver', alias, sessionId, action),
  stop: (runId) => ipcRenderer.invoke('nexus:stop', alias, runId),
  decide: (approvalId, allow) => ipcRenderer.invoke('nexus:decide', alias, approvalId, allow)
}
contextBridge.exposeInMainWorld('nexus', bridge)
