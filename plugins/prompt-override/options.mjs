import { agentList, isEnabled, normalizeMode } from './engine/prompt-override.mjs'
import { stripTags, reminderPolicy } from './engine/reminders.mjs'

export function clientId(value) {
  const id = String(value ?? '')
    .trim()
    .toLowerCase()
  if (!/^[a-z0-9][a-z0-9._+-]{0,79}$/.test(id) || ['constructor', 'prototype'].includes(id)) {
    throw new Error('客户端标识需以字母或数字开头，只支持英文、数字和 . _ + -。')
  }
  return id
}

function tags(list) {
  if (list.length > 256 || list.some((tag) => !/^[a-zA-Z][a-zA-Z0-9_.:-]{0,99}$/.test(tag))) {
    throw new Error('清理规则只接受标签名，每份最多 256 个。')
  }
  return list
}

export function normalize(value) {
  const policy = reminderPolicy(value.replace_reminders)
  const options = {
    enabled: isEnabled(value.enabled),
    system_prompt: typeof value.system_prompt === 'string' ? value.system_prompt : '',
    mode: normalizeMode(value.mode),
    replace_reminders: policy === 'all' ? 'all' : policy !== 'off',
    preset_id: typeof value.preset_id === 'string' ? value.preset_id : '',
    agents: (agentList(value.agents) ?? []).map(clientId),
    debug: value.debug === true,
    strip_tags: tags(stripTags(value.strip_tags)),
    strip_tags_by_agent: {},
    prompts_by_agent: {}
  }
  for (const [id, list] of Object.entries(value.strip_tags_by_agent ?? {})) {
    if (Array.isArray(list)) {
      options.strip_tags_by_agent[clientId(id)] = tags(stripTags(list))
    }
  }
  for (const [id, v] of Object.entries(value.prompts_by_agent ?? {})) {
    if (typeof v === 'string') {
      options.prompts_by_agent[clientId(id)] = v
    } else if (v && typeof v === 'object') {
      options.prompts_by_agent[clientId(id)] = {
        ...(typeof v.mode === 'string' ? { mode: normalizeMode(v.mode) } : {}),
        ...(typeof v.system_prompt === 'string' ? { system_prompt: v.system_prompt } : {})
      }
    }
  }
  if (options.enabled && options.mode !== 'strip' && !options.system_prompt.trim()) {
    throw new Error('启用处理前请填写公共提示词，或选择清空模式。')
  }
  return options
}
