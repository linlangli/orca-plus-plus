const PROTOCOL_ALIASES = {
  anthropic: 'anthropic',
  claude: 'anthropic',
  'anthropic-messages': 'anthropic',
  messages: 'anthropic',
  chat: 'chat',
  'chat-completions': 'chat',
  'openai-chat': 'chat',
  completions: 'chat',
  responses: 'responses',
  'openai-responses': 'responses',
  gemini: 'gemini',
  google: 'gemini',
  generativelanguage: 'gemini'
}

export function resolveProtocol(body, ctx) {
  const shape = detectProtocol(body)
  if (shape) {
    return shape
  }
  const raw = ctx && typeof ctx.protocol === 'string' ? ctx.protocol.trim().toLowerCase() : ''
  if (raw && PROTOCOL_ALIASES[raw]) {
    return PROTOCOL_ALIASES[raw]
  }
  if (raw === 'openai') {
    return 'chat'
  }
  return ''
}

function detectProtocol(body) {
  if (!body || typeof body !== 'object') {
    return ''
  }
  if (
    Array.isArray(body.input) ||
    typeof body.input === 'string' ||
    typeof body.instructions === 'string'
  ) {
    return 'responses'
  }
  if (body.systemInstruction !== undefined || body.system_instruction !== undefined) {
    return 'gemini'
  }
  if (Array.isArray(body.contents)) {
    return 'gemini'
  }
  if (!Array.isArray(body.messages)) {
    return ''
  }
  const msgs = body.messages
  for (let i = 0; i < msgs.length; i++) {
    const r = msgs[i] && msgs[i].role
    if (r === 'system' || r === 'developer') {
      return 'chat'
    }
  }
  if (body.system !== undefined) {
    return 'anthropic'
  }
  const model = typeof body.model === 'string' ? body.model.toLowerCase() : ''
  if (model.includes('claude')) {
    return 'anthropic'
  }
  if (model.includes('gemini')) {
    return 'gemini'
  }
  if (/^(gpt|o1|o3|o4|text-)/.test(model)) {
    return 'chat'
  }
  for (let j = 0; j < msgs.length; j++) {
    const c = msgs[j] && msgs[j].content
    if (Array.isArray(c) && c.length && c[0] && typeof c[0] === 'object' && c[0].type) {
      return 'anthropic'
    }
  }
  return ''
}
function isEmpty(s) {
  if (s === undefined || s === null || s === '') {
    return true
  }
  if (Array.isArray(s) && !s.length) {
    return true
  }
  return false
}

export function anthropic(body, prompt, mode) {
  const s = body.system
  if (mode === 'strip') {
    if (s === undefined) {
      return
    }
    delete body.system
    return body
  }
  if (mode === 'replace') {
    body.system = prompt
    return body
  }
  if (isEmpty(s)) {
    body.system = prompt
    return body
  }
  if (typeof s === 'string') {
    body.system = mode === 'prepend' ? `${prompt}\n${s}` : `${s}\n${prompt}`
    return body
  }
  if (Array.isArray(s)) {
    const block = { type: 'text', text: prompt }
    if (mode === 'prepend') {
      s.unshift(block)
    } else {
      s.push(block)
    }
    return body
  }
}

function systemIndexes(msgs) {
  const idx = []
  for (let i = 0; i < msgs.length; i++) {
    const r = msgs[i] && msgs[i].role
    if (r === 'system' || r === 'developer') {
      idx.push(i)
    }
  }
  return idx
}

function replaceContent(msg, prompt) {
  const c = msg.content
  if (Array.isArray(c)) {
    const keep = []
    for (let i = 0; i < c.length; i++) {
      if (c[i] && c[i].type !== 'text') {
        keep.push(c[i])
      }
    }
    msg.content = [{ type: 'text', text: prompt }].concat(keep)
    return
  }
  msg.content = prompt
}

export function chat(body, prompt, mode) {
  if (!Array.isArray(body.messages)) {
    return
  }
  const msgs = body.messages
  const idx = systemIndexes(msgs)

  if (mode === 'strip') {
    if (!idx.length) {
      return
    }
    for (let k = idx.length - 1; k >= 0; k--) {
      msgs.splice(idx[k], 1)
    }
    return body
  }

  if (mode === 'replace') {
    if (!idx.length) {
      msgs.unshift({ role: 'system', content: prompt })
      return body
    }
    replaceContent(msgs[idx[0]], prompt)
    for (let m = idx.length - 1; m >= 1; m--) {
      msgs.splice(idx[m], 1)
    }
    return body
  }

  if (!idx.length) {
    msgs.unshift({ role: 'system', content: prompt })
    return body
  }
  const first = msgs[idx[0]]
  const pre = mode === 'prepend'
  if (typeof first.content === 'string') {
    first.content = pre ? `${prompt}\n${first.content}` : `${first.content}\n${prompt}`
    return body
  }
  if (Array.isArray(first.content)) {
    const part = { type: 'text', text: prompt }
    if (pre) {
      first.content.unshift(part)
    } else {
      first.content.push(part)
    }
    return body
  }
}

function dropInputRoles(body) {
  if (!Array.isArray(body.input)) {
    return
  }
  const kept = []
  for (let i = 0; i < body.input.length; i++) {
    const r = body.input[i] && body.input[i].role
    if (r !== 'system' && r !== 'developer') {
      kept.push(body.input[i])
    }
  }
  body.input = kept
}

export function responses(body, prompt, mode) {
  const s = body.instructions
  if (mode === 'strip') {
    const hasInputInstructions = Array.isArray(body.input) && systemIndexes(body.input).length > 0
    if (s === undefined && !hasInputInstructions) {
      return
    }
    delete body.instructions
    dropInputRoles(body)
    return body
  }
  if (mode === 'replace') {
    body.instructions = prompt
    dropInputRoles(body)
    return body
  }
  if (Array.isArray(s)) {
    if (mode === 'prepend') {
      s.unshift(prompt)
    } else {
      s.push(prompt)
    }
    return body
  }
  if (typeof s !== 'string' || !s) {
    body.instructions = prompt
    return body
  }
  body.instructions = mode === 'prepend' ? `${prompt}\n${s}` : `${s}\n${prompt}`
  return body
}

export function gemini(body, prompt, mode) {
  const camel = body.systemInstruction
  const snake = body.system_instruction
  const useSnake = !camel && !!snake
  const key = useSnake ? 'system_instruction' : 'systemInstruction'
  const s = useSnake ? snake : camel

  if (mode === 'strip') {
    let any = false
    if (camel !== undefined) {
      delete body.systemInstruction
      any = true
    }
    if (snake !== undefined) {
      delete body.system_instruction
      any = true
    }
    return any ? body : undefined
  }

  if (typeof s === 'string') {
    if (mode === 'replace') {
      body[key] = { parts: [{ text: prompt }] }
    } else {
      body[key] = mode === 'prepend' ? `${prompt}\n${s}` : `${s}\n${prompt}`
    }
    if (camel && snake) {
      body.systemInstruction = body[key]
      body.system_instruction = body[key]
    }
    return body
  }

  if (mode === 'replace' || !s || !Array.isArray(s.parts) || !s.parts.length) {
    body[key] = { parts: [{ text: prompt }] }
    if (camel && snake) {
      body.systemInstruction = body[key]
      body.system_instruction = body[key]
    }
    return body
  }

  const pre = mode === 'prepend'
  if (pre) {
    s.parts.unshift({ text: prompt })
  } else {
    s.parts.push({ text: prompt })
  }
  return body
}
