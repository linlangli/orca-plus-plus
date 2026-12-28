import { questions } from '../../../protocol/questions'
import type { AgentInput } from './agent-input'

export async function answerQuestions(input: AgentInput, raw: unknown) {
  const parsed = questions.safeParse(raw)
  if (input.chat || !input.askUser || !parsed.success) {
    input.onEvent('notice', '已跳过不支持的提问')
    return {}
  }
  const values = await input.askUser(parsed.data)
  return Object.fromEntries(values.map((answer, i) => [parsed.data[i].id, { answers: [answer] }]))
}
