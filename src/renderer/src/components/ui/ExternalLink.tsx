import { ExternalLink as Icon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Links never navigate the app window. They ask the main process to open the
 * address in your normal browser, and the main process only accepts https.
 */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault()
        void window.synclab.openExternal(href)
      }}
      className="inline-flex items-center gap-1 text-accent hover:underline"
    >
      {children}
      <Icon size={12} aria-hidden />
    </a>
  )
}
