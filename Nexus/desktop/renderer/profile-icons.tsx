import { Network, UserRound, BriefcaseBusiness, CodeXml, Star, Rocket, Bot } from 'lucide-react'
import type { ProfileInfo } from '../../protocol/profiles'

import openai from './openai.png'
import claude from './claude.png'
import antigravity from './antigravity.png'
function mark(src: string) {
  return function ProviderMark({ className }: { className?: string }) {
    return (
      <img
        alt=""
        src={src}
        className={`${className} object-contain ${src === openai ? 'dark:invert' : ''}`}
      />
    )
  }
}
export const profileIcons = {
  chatgpt: { Icon: mark(openai), label: 'ChatGPT' },
  responses: { Icon: mark(openai), label: 'ChatGPT API' },
  anthropic: { Icon: mark(claude), label: 'Anthropic' },
  antigravity: { Icon: mark(antigravity), label: 'Antigravity' },
  relay: { Icon: Network, label: 'Relay' },
  user: { Icon: UserRound, label: '个人' },
  work: { Icon: BriefcaseBusiness, label: '工作' },
  code: { Icon: CodeXml, label: '开发' },
  star: { Icon: Star, label: '星标' },
  rocket: { Icon: Rocket, label: '火箭' },
  bot: { Icon: Bot, label: '机器人' }
}

export function iconOf(profile?: ProfileInfo) {
  return profile?.icon ?? profile?.provider ?? 'user'
}
