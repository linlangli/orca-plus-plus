import { useState, useLayoutEffect, useEffectEvent } from 'react'
import { MessageSquarePlus } from 'lucide-react'
import { IconButton } from './workbench-controls'

type Receiver = (text: string) => string
let receive: Receiver | undefined
export function useDraftReceiver(primary: boolean, insert: Receiver) {
  const accept = useEffectEvent(insert)
  useLayoutEffect(() => {
    if (!primary) {
      return
    }
    receive = (text) => accept(text)
    return () => {
      receive = undefined
    }
  }, [primary])
}
export function InsertDraft({ label, read }: { label: string; read: () => string }) {
  const [feedback, set] = useState('')
  return (
    <>
      <IconButton
        label={label}
        onClick={() => {
          const value = read().trim()
          set(!value ? '请先选择内容' : (receive?.(value) ?? '请打开主会话'))
        }}
      >
        <MessageSquarePlus />
      </IconButton>
      {feedback && (
        <button
          type="button"
          role="status"
          className="shrink-0 text-2xs text-muted-foreground"
          onClick={() => set('')}
        >
          {feedback}
        </button>
      )}
    </>
  )
}
