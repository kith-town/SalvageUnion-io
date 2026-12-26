import { cn } from '../lib/cn'
import { componentsCopy } from '../messages/components'
import { capsLabel } from './index'

/** A section's anchor and name, and the parts of it to jump to (its trees, its Tech Levels). */
export type PageSection = {
  id: string
  label: string
  parts?: readonly { id: string; label: string }[]
}

/**
 * A page's sections in its side half on a wide screen, each a link to its own
 * id. A narrow screen has the page's contents button (`PageJump`), so they are
 * not drawn there.
 */
export function PageSections({ sections }: { sections: readonly PageSection[] }) {
  return (
    <nav className="su-page-sections" aria-label={componentsCopy('onThisPage')}>
      <p className={cn('su-guide__toc-title', capsLabel())} aria-hidden="true">
        {componentsCopy('onThisPage')}
      </p>
      <ul className="su-guide__toc">
        {sections.map(({ id, label, parts }) => (
          <li key={id}>
            <a className="su-guide__toc-link" href={`#${id}`}>
              {label}
            </a>
            {parts && (
              <ul className="su-page-sections__parts">
                {parts.map(part => (
                  <li key={part.id}>
                    <a href={`#${part.id}`}>{part.label}</a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}
