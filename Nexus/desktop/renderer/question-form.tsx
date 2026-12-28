import { useState } from 'react'
import { Check, MessageCircleQuestion } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Question } from '../../protocol/questions'

export function QuestionForm({
  questions,
  host,
  disabled,
  submit
}: {
  questions: Question[]
  host: string
  disabled: boolean
  submit: (answers: string[] | false) => void
}) {
  const [fields, setFields] = useState(() =>
    questions.map((q) => ({ choice: q.options?.length ? undefined : -1, text: '' }))
  )
  const update = (index: number, choice: number, text?: string) =>
    setFields((previous) =>
      previous.map((v, i) => (index === i ? { choice, text: text ?? v.text } : v))
    )
  const values = fields.map(({ choice, text }, i) =>
    choice === -1 ? text.trim() : (questions[i].options?.[choice ?? -1]?.label ?? '')
  )
  return (
    <section className="mb-3 rounded-xl bg-muted p-3 text-sm">
      <strong className="flex items-center gap-2">
        <MessageCircleQuestion className="size-4" />
        等待回答{' '}
        {host && <span className="truncate text-xs font-normal text-muted-foreground">{host}</span>}
      </strong>
      <div className="my-2 max-h-[32vh] space-y-3 overflow-auto">
        {questions.map((q, i) => (
          <fieldset key={q.id} className="min-w-0 space-y-1" disabled={disabled}>
            <legend className="mb-1 break-words">{q.question}</legend>
            {q.options?.map((option, j) => (
              <Button
                type="button"
                key={j}
                aria-pressed={fields[i].choice === j}
                variant="ghost"
                size="sm"
                className="h-auto w-full aria-pressed:bg-background flex-wrap justify-start gap-x-2 gap-y-0.5 py-1.5 text-left whitespace-normal"
                onClick={() => update(i, j)}
              >
                <Check className={fields[i].choice === j ? 'size-3.5' : 'size-3.5 invisible'} />
                <span className="break-all">{option.label}</span>
                <span className="text-xs break-all opacity-80">{option.description}</span>
              </Button>
            ))}
            {q.isOther && !!q.options?.length && fields[i].choice !== -1 && (
              <Button
                variant="ghost"
                className="text-muted-foreground"
                size="sm"
                onClick={() => update(i, -1)}
              >
                其他回答…
              </Button>
            )}
            {fields[i].choice === -1 && (
              <Textarea
                aria-label={q.header || q.question}
                className="min-h-12 bg-background text-sm"
                placeholder="填写回答，请勿输入密钥等敏感信息"
                maxLength={2000}
                value={fields[i].text}
                onChange={(e) => update(i, -1, e.target.value)}
              />
            )}
          </fieldset>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => submit(false)}>
          跳过
        </Button>
        <Button
          size="sm"
          disabled={disabled || values.some((v) => !v)}
          onClick={() => submit(values)}
        >
          提交回答
        </Button>
      </div>
    </section>
  )
}
