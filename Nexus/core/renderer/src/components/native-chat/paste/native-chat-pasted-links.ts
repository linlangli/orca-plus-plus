const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

function linkUrl(href: string): URL | null {
  try {
    const url = new URL(href)
    return LINK_PROTOCOLS.has(url.protocol) ? url : null
  } catch {
    return null
  }
}

function markdownLink(label: string, href: string): string {
  const escapedLabel = label.replace(/[\\[\]]/g, '\\$&')
  const destination = href
    .replace(/\s/g, encodeURIComponent)
    .replaceAll('(', '%28')
    .replaceAll(')', '%29')
  return `[${escapedLabel}](${destination})`
}

/** Pasting one URL over selected words links them, as most message editors do. */
export function linkedSelectionText(selected: string, pasted: string): string | null {
  const href = pasted.trim()
  if (
    !selected.trim() ||
    /[\r\n]/.test(selected) ||
    /\s/.test(href) ||
    !linkUrl(href) ||
    linkUrl(selected.trim())
  ) {
    return null
  }
  return markdownLink(selected, href)
}
