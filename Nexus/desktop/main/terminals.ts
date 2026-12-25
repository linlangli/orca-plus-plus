import { createRequire } from 'node:module'
import { join } from 'node:path'
import { userInfo } from 'node:os'
import { realpathSync } from 'node:fs'
import type { BrowserWindow } from 'electron'
import type * as Pty from 'node-pty'
import { z } from 'zod'
import { terminalRequest, type TerminalOutput } from '../../protocol/terminal'

export function terminals(win: BrowserWindow, resolveRoot: (id: string) => Promise<string>) {
  const processes = new Map<string, Pty.IPty>()
  const buffered = new Map<string, number>()
  function stop(id: string) {
    const child = processes.get(id)
    processes.delete(id)
    buffered.delete(id)
    child?.kill()
  }
  function dispose() {
    for (const id of processes.keys()) {
      stop(id)
    }
  }
  win.on('closed', dispose)
  win.webContents.on('render-process-gone', dispose)
  win.webContents.on('did-start-navigation', (event) => {
    if (event.isMainFrame && !event.isSameDocument) {
      dispose()
    }
  })
  function send(event: TerminalOutput) {
    if (!win.isDestroyed()) {
      win.webContents.send('nexus:output', event)
    }
  }
  return async (key: unknown, input: unknown) => {
    const id = z.uuid().parse(key)
    const action = terminalRequest.parse(input)
    if (action.kind === 'start') {
      const cwd = await resolveRoot(action.workspace)
      if (realpathSync(cwd) !== cwd) {
        throw new Error('工作区路径已更改，请重新打开项目')
      }
      if (win.isDestroyed() || processes.has(id) || processes.size >= 12) {
        throw new Error('请先关闭不用的终端')
      }
      const pty: typeof Pty = createRequire(__filename)(join(__dirname, 'pty/lib/index.js'))
      const shell =
        process.platform === 'win32'
          ? process.env.ComSpec || 'cmd.exe'
          : userInfo().shell || '/bin/sh'
      const env = {
        ...process.env,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        TERM_PROGRAM: 'Nexus'
      }
      for (const key of Object.keys(env)) {
        if (
          /^(ELECTRON_|NEXUS_|ORCA_|NODE_OPTIONS$|NODE_EXTRA_CA_CERTS$|OPENAI_API_KEY$|ANTHROPIC_API_KEY$|GEMINI_API_KEY$)/i.test(
            key
          )
        ) {
          Reflect.deleteProperty(env, key)
        }
      }
      const child = pty.spawn(shell, process.platform === 'win32' ? [] : ['-l'], {
        cwd,
        env,
        name: 'xterm-256color',
        cols: action.cols,
        rows: action.rows
      })
      processes.set(id, child)
      child.onData((text) => {
        if (processes.get(id) === child) {
          const pending = (buffered.get(id) ?? 0) + text.length
          buffered.set(id, pending)
          if (pending >= 512 * 1024) {
            child.pause()
          }
          send({ id, text })
        }
      })
      child.onExit(({ exitCode }) => {
        if (processes.get(id) === child) {
          processes.delete(id)
          buffered.delete(id)
          send({ id, exit: exitCode })
        }
      })
      return
    }
    const child = processes.get(id)
    if (!child) {
      return
    }
    if (action.kind === 'consumed') {
      const before = buffered.get(id) ?? 0
      const next = Math.max(0, before - action.size)
      buffered.set(id, next)
      if (before >= 512 * 1024 && next < 512 * 1024) {
        child.resume()
      }
    } else if (action.kind === 'close') {
      stop(id)
    } else if (action.kind === 'resize') {
      child.resize(action.cols, action.rows)
    } else {
      child.write(action.text)
    }
  }
}
