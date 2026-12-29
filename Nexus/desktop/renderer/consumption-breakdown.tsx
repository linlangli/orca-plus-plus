import { useContext, useState } from 'react'
import type { TokenReport } from '../../protocol/token-report'
import { AccountData } from './account-data'
import { Button } from '@/components/ui/button'
const number = new Intl.NumberFormat('zh-CN')
export function Split({ input, output }: { input: number; output: number }) {
  return (
    <div className="mt-1 flex gap-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <i className="size-2 rounded-full bg-theme-accent" />
        输入 <b className="font-medium text-foreground">{number.format(input)}</b>
      </span>
      <span className="flex items-center gap-1.5">
        <i className="size-2 rounded-full bg-status-success" />
        输出 <b className="font-medium text-foreground">{number.format(output)}</b>
      </span>
    </div>
  )
}
function share(amount: number, total: number) {
  const value = (amount / total) * 100
  if (value > 0 && value < 0.1) {
    return '<0.1%'
  }
  if (value > 99.9 && value < 100) {
    return '>99.9%'
  }
  return `${Number(value.toFixed(1))}%`
}
export function Breakdown({ report, total }: { report: TokenReport; total: number }) {
  const [by, setBy] = useState<'profile' | 'model' | 'project'>('model')
  const data = useContext(AccountData)
  const groups = report.groups[by].map(({ key, total }) => ({
    key: JSON.stringify([key]),
    total,
    name:
      by === 'profile'
        ? (data?.profiles.find((p) => p.id === key)?.name ?? '已删除账户')
        : (key ?? '独立聊天')
  }))
  return (
    <section className="my-3">
      <div className="mb-2 flex gap-1">
        {(['model', 'project', 'profile'] as const).map((key, i) => (
          <Button
            key={key}
            size="sm"
            variant={key === by ? 'secondary' : 'ghost'}
            onClick={() => setBy(key)}
          >
            {['模型', '项目', '账户'][i]}
          </Button>
        ))}
      </div>
      <div className="max-h-36 overflow-auto">
        {groups.map((g) => (
          <div key={g.key} className="mb-2">
            <div className="flex justify-between gap-2">
              <span className="truncate">{g.name}</span>
              <span>
                {number.format(g.total)} · {share(g.total, total)}
              </span>
            </div>
            <div className="mt-1 h-1 rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-theme-accent"
                style={{ width: `${(g.total / total) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
