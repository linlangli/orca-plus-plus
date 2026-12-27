import { Box, UserRound } from 'lucide-react'
import { iconOf, profileIcons } from './profile-icons'
import type { ProfileInfo } from '../../protocol/profiles'
import { shortName } from './account-name'
export function modelTitle(model?: string) {
  if (!model) {
    return '默认模型'
  }
  return model
    .replace(
      /^claude-(haiku|opus|sonnet)-(\d+)-(\d+)(?:-\d{8})?/i,
      (_, family: string, major: string, minor: string) =>
        `Claude ${family[0].toUpperCase()}${family.slice(1)} ${major}.${minor}`
    )
    .replace(/^gemini-/i, 'Gemini ')
    .replace(/^gpt-/i, 'GPT-')
    .replace(/^deepseek-/i, 'DeepSeek ')
    .replace(/-([a-z])([a-z]*)$/i, (_, a: string, b: string) => ` ${a.toUpperCase()}${b}`)
}
export function ModelLabel({
  name,
  profile,
  model,
  effort
}: {
  name: string
  profile?: ProfileInfo
  model?: string
  effort?: string
}) {
  const Icon = profile ? profileIcons[iconOf(profile)].Icon : UserRound
  return (
    <>
      <span className="flex min-w-0 items-center gap-2 @max-2xs:flex-col @max-2xs:items-start @max-2xs:gap-0.5">
        <span className="inline-flex min-w-0 max-w-32 @max-2xs:max-w-full items-center gap-1.5 text-muted-foreground">
          <Icon className="size-3.5 shrink-0" />
          <span className="truncate">{shortName(name)}</span>
        </span>
        <span aria-hidden className="h-3.5 w-px shrink-0 bg-border @max-2xs:hidden" />
        <span className="inline-flex min-w-0 max-w-48 @max-2xs:max-w-full items-center gap-1.5 font-medium text-foreground">
          <Box className="size-3.5 shrink-0 text-muted-foreground @max-sm:hidden @max-2xs:block" />
          <span className="truncate">{modelTitle(model)}</span>
        </span>
      </span>
      {effort && (
        <span className="shrink-0 rounded bg-foreground/5 px-1 text-2xs text-muted-foreground">
          {effort}
        </span>
      )}
    </>
  )
}
