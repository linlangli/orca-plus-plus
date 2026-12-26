import type { Bot } from '../bot-types'

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export function botFallback(bot: Pick<Bot, 'name' | 'avatar'>) {
  return (
    bot.avatar || graphemes.segment(bot.name.trim()).containing(0)?.segment.toUpperCase() || '?'
  )
}
