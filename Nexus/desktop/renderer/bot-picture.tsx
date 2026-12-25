import { botFallback } from '../../../src/shared/bots/bot-avatar-fallback'
import type { Session } from '../../protocol'
import orbit from './orbit.png'

export function BotPicture({
  session,
  large
}: {
  session?: Pick<Session, 'title' | 'botAvatar'>
  large?: boolean
}) {
  const size = large ? 'size-8' : 'size-5'
  return session?.botAvatar === undefined ? (
    <img src={orbit} alt="" className={size} />
  ) : (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-md bg-muted ${size} ${large ? 'text-2xl' : 'text-sm'}`}
    >
      {botFallback({ name: session.title, avatar: session.botAvatar })}
    </span>
  )
}
