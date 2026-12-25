import { UserRound, BriefcaseBusiness, CodeXml, Star, Rocket, Bot } from 'lucide-react'
import type { ProfileInfo } from '../../protocol/profiles'

export const profileIcons = {
  user: { Icon: UserRound, label: '个人' },
  work: { Icon: BriefcaseBusiness, label: '工作' },
  code: { Icon: CodeXml, label: '开发' },
  star: { Icon: Star, label: '星标' },
  rocket: { Icon: Rocket, label: '火箭' },
  bot: { Icon: Bot, label: '机器人' }
}

export function iconOf(profile?: ProfileInfo) {
  return profile?.icon ?? (profile?.id === 'default' ? 'user' : 'work')
}
