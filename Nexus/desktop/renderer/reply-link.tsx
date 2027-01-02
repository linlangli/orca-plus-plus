import { useState, type ReactNode } from 'react'
import { safePage } from '../../protocol/preview'

export function ReplyLink({
  href,
  bare,
  text,
  children
}: {
  href: string
  bare: boolean
  text: string
  children: ReactNode
}) {
  const [failed, setFailed] = useState(false)
  const suffix = bare ? (text.match(/[。，、；：！？）》」』】]+$/u)?.[0] ?? '') : ''
  const value = (suffix ? href.slice(0, -suffix.length) : href).replaceAll('&amp;', '&')
  const url = value.startsWith('//')
    ? `https:${value}`
    : /^www\./i.test(value)
      ? `https://${value}`
      : value
  if (!safePage(url)) {
    return <span title={href}>{children}</span>
  }
  function open() {
    setFailed(false)
    void window.nexus.openReplyLink(url).catch(() => setFailed(true))
  }
  return (
    <>
      <a
        href={url}
        title={url}
        rel="noreferrer"
        className="cursor-pointer underline decoration-muted-foreground/50 underline-offset-3 hover:text-theme-accent hover:decoration-current focus-visible:outline-ring"
        onClick={(event) => {
          event.preventDefault()
          open()
        }}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault()
            open()
          }
        }}
      >
        {suffix ? text.slice(0, -suffix.length) : children}
      </a>
      {suffix}
      {failed && (
        <span role="alert" className="ml-1 text-xs text-destructive">
          无法打开网页，请重试
        </span>
      )}
    </>
  )
}
