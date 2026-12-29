import { tokenQuery, tokenReport } from '../../protocol/token-report'
import { localOnly, type hostConnections } from './host-connections'
import { shell, powerMonitor, Notification, type BrowserWindow } from 'electron'
import { radarLink, radarResult, type RadarResult } from '../../protocol/reset-radar'
function resetMonitor(win: BrowserWindow, read: (force: boolean) => Promise<unknown>) {
  let previous: RadarResult['snapshot']
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Promise<RadarResult> | undefined
  function refresh(force = false) {
    if (pending) {
      return pending
    }
    clearTimeout(timer)
    let wait = 60000
    pending = read(force)
      .then((value) => {
        const result = radarResult.parse(value)
        const { snapshot } = result
        wait = Math.max(1000, result.retryAt - Date.now())
        if (snapshot && !result.stale) {
          const recent = snapshot.history[0]
          const plan = snapshot.scheduled
          if (
            previous &&
            process.env.ORCA_BACKGROUND_LAUNCH !== '1' &&
            Notification.isSupported()
          ) {
            const fresh = recent && recent.at > (previous.history[0]?.at ?? 0)
            const next = plan && plan.id !== previous.scheduled?.id && plan.at > previous.updated
            if (fresh || next) {
              const body = fresh
                ? recent.banked
                  ? '社区新增重置卡记录'
                  : '社区新增活动重置记录'
                : '收到活动预告，时间待确认'
              new Notification({ title: 'Codex 重置雷达', body }).show()
            }
          }
          previous = snapshot
        }
        return result
      })
      .finally(() => {
        pending = undefined
        if (!win.isDestroyed()) {
          timer = setTimeout(() => poll(false), wait)
        }
      })
    return pending
  }
  function poll(force: boolean) {
    void refresh(force).catch(() => undefined)
  }
  const resume = () => poll(true)
  powerMonitor.on('resume', resume)
  win.once('closed', () => {
    clearTimeout(timer)
    powerMonitor.off('resume', resume)
  })
  poll(false)
  return refresh
}

export function registerUsage(
  win: BrowserWindow,
  request: ReturnType<typeof hostConnections>['request'],
  handle: (channel: string, run: (...args: unknown[]) => Promise<unknown>) => void
) {
  const refreshRadar = resetMonitor(win, (force) => request('', { method: 'resetRadar', force }))
  handle('resetRadar', (force) => refreshRadar(force === true))
  handle('openRadarLink', async (url) => shell.openExternal(radarLink.parse(url)))
  handle('tokenHistory', async (name, input) =>
    tokenReport.parse(
      await request(localOnly(name), { method: 'tokenHistory', query: tokenQuery.parse(input) })
    )
  )
}
