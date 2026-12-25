import { useAccess } from './trusted-devices'
import { useEffect, useState } from 'react'
import {
  Link2,
  Network,
  ShieldCheck,
  Monitor,
  Pencil,
  RotateCw,
  Smartphone,
  Trash2
} from 'lucide-react'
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
  async function toggle(entry: HostEntry) {
    setBusy(true)
    setError('')
    try {
      if (mobile) {
        await stopMobile(entry.alias)
        return
      }
      const result = await window.nexus.mobile(entry.alias, 'start')
      setMobile(result)
      if (result) {
        show({ kind: 'mobile', entry })
      }
    } catch (reason) {
      setError(explain(reason))
      show({ kind: 'mobile', entry })
    } finally {
      setBusy(false)
    }
  }
  function actions(entry: HostEntry): Action[] {
    const run = (kind: PeerView['kind']) => () => show({ kind, entry })
    const items: Action[] = [
      { label: '编辑名称', icon: <Pencil />, run: run('rename') },
      { label: '设备详情', icon: <Monitor />, run: run('info') }
    ]
    if (!entry.alias) {
      const enabled = access.state?.enabled
      if (!access.state?.managed) {
        items.push({
          label: enabled ? '暂停远程访问' : '允许远程访问',
          icon: <Network />,
          disabled: access.busy,
          run: () => {
            void access.run({ kind: 'toggle', enabled: !enabled }).then((result) => {
              if (!result || result.error || result.enabled || result.outdated) {
                show({ kind: 'access', entry })
              }
            })
          }
        })
      }
      items.push({ label: '已授权设备', icon: <ShieldCheck />, run: run('access') })
    }
    if (mobile?.name === entry.alias) {
      items.push({ label: '手机连接信息', icon: <Smartphone />, run: run('mobile') })
    }
    const elsewhere = !!mobile && mobile.name !== entry.alias
    items.push({
      label: elsewhere ? '其他设备正在使用手机控制' : mobile ? '关闭手机控制' : '开启手机控制',
      icon: <Smartphone />,
      disabled: busy || elsewhere,
      run: () => void toggle(entry)
    })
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
  return { access, actions, displayName, renameLocal, mobile, stopMobile, error }
}
