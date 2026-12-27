import { args } from '../../domains/integration-catalog'
import { projectTools } from '../../domains/project-tools'
import type { AgentInput } from './agent-input'

// Codex keeps the dynamic tools registered when a thread was first started.
export function resumeChatTools(input: AgentInput): AgentInput {
  const { extension, tool } = input
  if (!input.threadId || !input.chatEdit || input.chat || input.readOnly || !tool || !extension) {
    return input
  }
  return {
    ...input,
    prompt: `If the Nexus file tools are missing, call nexus_extension with resource="@chat-files", tool set to the exact tool name and json set to the encoded arguments. Available file tools: ${JSON.stringify(projectTools)}\n${input.prompt}`,
    extension: async (name, raw) => {
      const request = args.safeParse(raw).data
      if (request?.resource !== '@chat-files') {
        return extension(name, raw)
      }
      const fileTool = projectTools.find((t) => t.name === request.tool)
      if (fileTool) {
        if (!request.json) {
          return { success: true, text: JSON.stringify(fileTool.inputSchema) }
        }
        try {
          return await tool(fileTool.name, JSON.parse(request.json))
        } catch {
          return { success: false, text: 'Invalid file request.' }
        }
      }
      return { success: false, text: 'Unknown file tool.' }
    }
  }
}
