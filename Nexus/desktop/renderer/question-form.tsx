import { useState } from 'react'
import { MessageCircleQuestion } from 'lucide-react'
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
  const [values, setValues] = useState(() => questions.map(() => ''))
  const update = (index: number, value: string) =>
    setValues((previous) => previous.map((v, i) => (index === i ? value : v)))
  return (
    <section className="mb-3 rounded-xl bg-muted p-3 text-sm">
      <strong className="flex items-center gap-2">
        <MessageCircleQuestion className="size-4" />
        等待回答 · {host}
      </strong>
      <div className="my-2 max-h-[32vh] space-y-3 overflow-auto">
        {questions.map((q, i) => (
          <fieldset key={q.id} className="min-w-0 space-y-1" disabled={disabled}>
            <legend className="mb-1 break-words">{q.question}</legend>
            {q.options?.map((option, j) => (
              <Button
                type="button"
                key={j}
                aria-pressed={values[i] === option.label}
                variant={values[i] === option.label ? 'default' : 'outline'}
                size="sm"
                className="h-auto w-full flex-wrap justify-start gap-x-2 gap-y-0.5 py-1.5 text-left whitespace-normal"
                onClick={() => update(i, option.label)}
              >
                <span className="break-all">{option.label}</span>
                <span className="text-xs break-all opacity-80">{option.description}</span>
              </Button>
            ))}
            {(!q.options?.length || q.isOther) && (
              <Textarea
                aria-label={q.header || q.question}
                className="min-h-12 bg-background text-sm"
                placeholder="填写回答，请勿输入密钥等敏感信息"
                maxLength={2000}
                value={values[i]}
                onChange={(e) => update(i, e.target.value)}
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
          disabled={disabled || values.some((v) => !v.trim())}
          onClick={() => submit(values.map((v) => v.trim()))}
        >
          提交回答
        </Button>
      </div>
    </section>
  )
}
