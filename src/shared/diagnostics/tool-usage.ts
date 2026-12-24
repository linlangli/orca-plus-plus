export type ToolUsage = {
  kind: 'skill' | 'mcp'
  name: string
  server: string
  calls: number
  failed: number
  input: number
  output: number
  last: number
}
