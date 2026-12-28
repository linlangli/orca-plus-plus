import { z } from 'zod'
import { questions } from '../../../protocol/questions'
import type { AgentInput } from './agent-input'

const choices = z
  .array(z.object({ name: z.string().trim().min(1), optionId: z.string().min(1).max(240) }))
  .min(1)
  .max(8)

export async function agyQuestion(input: AgentInput, title: unknown, raw: unknown) {
  const options = choices.safeParse(raw).data
  if (
    !input.askUser ||
    !options ||
    new Set(options.map((o) => o.name)).size !== options.length ||
    new Set(options.map((o) => o.optionId)).size !== options.length
  ) {
    return
  }
  const parsed = questions.safeParse([
    {
      id: 'choice',
      header: 'Antigravity',
      question: title,
      options: options.map(({ name }) => ({ label: name, description: '' }))
    }
  ])
  if (!parsed.success) {
    return
  }
  const [answer] = await input.askUser(parsed.data)
  return options.find((o) => o.name === answer)?.optionId
}
