import { useAccess } from './trusted-devices'
import { useEffect, useState } from 'react'
import { Link2, Network, Monitor, Pencil, RotateCw, Trash2 } from 'lucide-react'
import type { HostEntry } from './attention-feed'
import type { PeerView } from './peer-dialog'
import { explain } from './session-state'
import type { Action } from './workbench-controls'

type Mobile = Awaited<ReturnType<typeof window.nexus.mobile>>
const nameKey = 'nexus.localDeviceName'

export function useDeviceMenu(show: (view: PeerView) => void) {
  const access = useAccess()
  const [localName, setLocalName] = useState(() => localStorage.getItem(nameKey) || '')
  const [mobile, setMobile] = useState<Mobile>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const expires = mobile?.expires
  useEffect(() => {
    let live = true
    const refresh = async () => {
      try {
        const state = await window.nexus.mobile('', 'status')
        if (live) {
          setMobile(state)
        }
      } catch (reason) {
        if (live) {
          setError(explain(reason))
        }
      }
    }
    if (!busy) {
      void refresh()
    }
    const timer = expires && !busy ? window.setInterval(refresh, 2000) : undefined
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [expires, busy])

  function renameLocal(value: string) {
    if (!value) {
      throw new Error('请输入设备名称')
    }
    localStorage.setItem(nameKey, value)
    setLocalName(value)
  }
  function displayName(entry: HostEntry) {
    return entry.alias || localName || entry.tasks?.hostName.replace(/\.local$/i, '') || '本机'
  }
  async function stopMobile(alias: string) {
    await window.nexus.mobile(alias, 'stop')
    setMobile(null)
  }
  async function toggleMobile(alias: string) {
    if (busy || (mobile && mobile.name !== alias)) {
      return
    }
    setBusy(true)
    setError('')
    try {
      if (mobile) {
        await stopMobile(alias)
        return
      }
      setMobile(await window.nexus.mobile(alias, 'start'))
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setBusy(false)
    }
  }
  function actions(entry: HostEntry, grouped = false): Action[] {
    const run = (kind: PeerView['kind']) => () => show({ kind, entry })
    const items: Action[] = [
      { label: '编辑名称', icon: <Pencil />, run: run('rename') },
      { label: '设备详情', icon: <Monitor />, run: run('info') }
    ]
    if (!grouped) {
      items.push({ label: '远程访问', icon: <Network />, run: run('access') })
    }
    if (entry.alias) {
      items.push(
        entry.tasks
          ? { label: '断开连接', icon: <Link2 />, run: run('disconnect') }
          : { label: '重新连接', icon: <RotateCw />, run: run('reconnect') },
        { label: '移除远程设备', icon: <Trash2 />, destructive: true, run: run('delete') }
      )
    }
    return items
  }
  return {
    access,
    actions,
    displayName,
    renameLocal,
    mobile,
    stopMobile,
    toggleMobile,
    mobileBusy: busy,
    mobileError: error
  }
}
