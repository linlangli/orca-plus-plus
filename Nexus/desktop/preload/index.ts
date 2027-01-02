import { contextBridge, ipcRenderer } from 'electron'
import type { TerminalOutput } from '../../protocol/terminal'
import type { NexusBridge } from '../../protocol'

if (process.platform === 'darwin') {
  ipcRenderer.on('nexus:traffic', (_, show: boolean) =>
    document.documentElement.classList.toggle('traffic-visible', show)
  )
}
let alias = ''
const bridge: NexusBridge = {
  identity: (action) => ipcRenderer.invoke('nexus:identity', action),
  runBrowser: (id, guest) => ipcRenderer.invoke('nexus:runBrowser', alias, id, guest),
  terminal: (id, input) => ipcRenderer.invoke('nexus:terminal', alias, id, input),
  onTerminal: (handler) => {
    const receive = (_event: Electron.IpcRendererEvent, data: TerminalOutput) => handler(data)
    ipcRenderer.on('nexus:output', receive)
    return () => {
      ipcRenderer.removeListener('nexus:output', receive)
    }
  },
  routing: (sessionId, choice, options) =>
    ipcRenderer.invoke('nexus:routing', alias, { sessionId, choice, providers: true, ...options }),
  impact: (id) => ipcRenderer.invoke('nexus:impact', alias, id),
  probeProvider: (input) => ipcRenderer.invoke('nexus:probeProvider', alias, input),
  resetRadar: (force = false) => ipcRenderer.invoke('nexus:resetRadar', force),
  openReplyLink: (url) => ipcRenderer.invoke('nexus:openReplyLink', url),
  openRadarLink: (url) => ipcRenderer.invoke('nexus:openRadarLink', url),
  tokenHistory: (query) => ipcRenderer.invoke('nexus:tokenHistory', alias, query),
  accountOverview: () => ipcRenderer.invoke('nexus:accountOverview', alias),
  proxy: (action) => ipcRenderer.invoke('nexus:proxy', alias, action),
  importOrca: (renew) => ipcRenderer.invoke('nexus:importOrca', alias, renew),
  profiles: (action) => ipcRenderer.invoke('nexus:profiles', alias, action),
  account: (action, profile, answer) =>
    ipcRenderer.invoke('nexus:account', alias, action, profile, answer),
  openLogin: (profile) => ipcRenderer.invoke('nexus:openLogin', alias, profile),
  planWorktree: (input) => ipcRenderer.invoke('nexus:planWorktree', alias, input),
  archive: (id, archived) => ipcRenderer.invoke('nexus:archive', alias, id, archived),
  createWorktree: (input, expected) =>
    ipcRenderer.invoke('nexus:createWorktree', alias, input, expected),
  review: (target) => ipcRenderer.invoke('nexus:review', alias, target),
  confirm: (target, stamp) => ipcRenderer.invoke('nexus:confirm', alias, target, stamp),
  managePeer: (action) => ipcRenderer.invoke('nexus:managePeer', action),
  copyPairingLink: () => ipcRenderer.invoke('nexus:copyPairingLink'),
  setupServe: () => ipcRenderer.invoke('nexus:setupServe'),
  computer: (alias) => ipcRenderer.invoke('nexus:computer', alias),
  network: (action) => ipcRenderer.invoke('nexus:network', action),
  hosts: () => ipcRenderer.invoke('nexus:hosts'),
  attention: (name) => ipcRenderer.invoke('nexus:attention', name),
  selectHost: (name) => {
    alias = name
  },
  previewHost: (name, after, hostId, known) =>
    ipcRenderer.invoke('nexus:snapshot', name, after, hostId, known),
  snapshot: (after, hostId, known) =>
    ipcRenderer.invoke('nexus:snapshot', alias, after, hostId, known),
  work: (id, action) => ipcRenderer.invoke('nexus:work', alias, id, action),
  organize: (id, action) => ipcRenderer.invoke('nexus:organize', alias, id, action),
  selectDirectory: () => ipcRenderer.invoke('nexus:directory', alias),
  chooseFolder: (projectId) => ipcRenderer.invoke('nexus:folder', alias, projectId),
  deleteChat: (id, runId) => ipcRenderer.invoke('nexus:deleteChat', alias, id, runId),
  integrations: (action) => ipcRenderer.invoke('nexus:integrations', alias, action),
  bot: (action) => ipcRenderer.invoke('nexus:bot', alias, action),
  newChat: (bot) => ipcRenderer.invoke('nexus:chat', alias, bot),
  branchHistory: (id) => ipcRenderer.invoke('nexus:branchHistory', alias, id),
  merge: (input) => ipcRenderer.invoke('nexus:merge', alias, input),
  rename: (entity, id, title) => ipcRenderer.invoke('nexus:rename', alias, entity, id, title),
  project: (id, action) => ipcRenderer.invoke('nexus:project', alias, id, action),
  replyImage: (workspaceId, path) =>
    ipcRenderer.invoke('nexus:replyImage', alias, workspaceId, path),
  files: (workspaceId, query) => ipcRenderer.invoke('nexus:files', alias, workspaceId, query),
  newSession: (workspaceId) => ipcRenderer.invoke('nexus:new', alias, workspaceId),
  send: (sessionId, prompt, citations, operationId, images) =>
    ipcRenderer.invoke('nexus:send', alias, sessionId, prompt, citations, operationId, images),
  deliver: (sessionId, action) => ipcRenderer.invoke('nexus:deliver', alias, sessionId, action),
  stop: (runId) => ipcRenderer.invoke('nexus:stop', alias, runId),
  decide: (approvalId, allow) => ipcRenderer.invoke('nexus:decide', alias, approvalId, allow)
}
contextBridge.exposeInMainWorld('nexus', bridge)

declare global {
  var nexus: NexusBridge
}
