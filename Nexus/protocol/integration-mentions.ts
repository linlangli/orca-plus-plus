import type { Integration } from './integrations'

export function reference(item: Pick<Integration, 'kind' | 'name'>) {
  if (item.kind === 'skill') {
    return `$${item.name}`
  }
  return `#${/^[\p{L}_][\p{L}\p{N}._-]*$/u.test(item.name) ? item.name : JSON.stringify(item.name)}`
}

export function mentions(text: string) {
  const skills = new Set<string>()
  const servers = new Set<string>()
  const tags = new Set<string>()
  const legacy = text.match(/^\/([^\s]+)(?:\s|$)/)?.[1]
  if (legacy) {
    skills.add(legacy)
  }
  const prose = text.replace(
    /^[ \t]*\x60\x60\x60[\s\S]*?(?:\x60\x60\x60|$)|\x60[^\x60\n]*\x60|^>.*$/gm,
    ' '
  )
  for (const [, skill, marker, name] of prose.matchAll(
    /(?:^|[\s，。！？：、])(?:\$([\p{L}\p{N}._-]+)|(@mcp:|#)("(?:[^"\\]|\\.)*"|[\p{L}\p{N}._-]+))(?=$|[\s，。！？、,;:！?])/gu
  )) {
    if (skill) {
      skills.add(skill)
      continue
    }
    const target = marker === '#' && !name.startsWith('"') ? tags : servers
    if (name.startsWith('"')) {
      try {
        const decoded: unknown = JSON.parse(name)
        if (typeof decoded === 'string') {
          target.add(decoded)
        }
      } catch {
        continue
      }
    } else {
      if (marker !== '#' || !/^\d/.test(name)) {
        target.add(name)
      }
    }
  }
  return { skills, servers, tags }
}
