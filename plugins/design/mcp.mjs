import { createConnection } from 'node:net'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { endpoint } from './endpoint.mjs'

function forward(message) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(endpoint(message.key))
    let text = ''
    socket.on('error', reject)
    socket.setTimeout(16000, () => socket.destroy(new Error('Canvas timeout')))
    socket.setEncoding('utf8')
    socket.on('data', (data) => {
      text += data.toString()
    })
    socket.on('end', () => {
      try {
        const result = JSON.parse(text)
        resolve({ isError: Boolean(result.error), content: [{ type: 'text', text }] })
      } catch {
        reject(new Error('Invalid canvas reply'))
      }
    })
    socket.end(JSON.stringify(message))
  })
}
const server = new McpServer({ name: 'orca_design', version: '0.1.0' })
const key = z.string().regex(/^[a-f0-9]{48}$/)
server.registerTool(
  'design_read',
  { description: 'Read the linked Orca Design layers and selected id.', inputSchema: { key } },
  forward
)
server.registerTool(
  'design_apply',
  {
    description:
      'Draw in visible batches. Create with {id,type:FRAME|RECTANGLE|ELLIPSE|TEXT,parent?,props:{name,x,y,width,height,fill:"#rrggbb",cornerRadius,text,fontFamily:"Inter"|"PingFang SC",fontSize,fontWeight}}. Coordinates relative to parent FRAME. Update with {id,props}, remove subtree with {id,remove:true}.',
    inputSchema: { key, operations: z.array(z.record(z.string(), z.unknown())).min(1).max(100) }
  },
  forward
)
server.connect(new StdioServerTransport()).catch((error) => {
  console.error(error)
  process.exitCode = 1
})
