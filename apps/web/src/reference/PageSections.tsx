import { capsLabel } from '../components/index'
import { cn } from '../lib/cn'
import { componentsCopy } from '../messages/components'

/**
 * A page's sections in its side half on a wide screen, each a link to its own
 * id. A narrow screen has the page's contents button (`PageJump`), so they are
 * not drawn there.
 */
export function PageSections({ sections }: { sections: readonly { id: string; label: string }[] }) {
  return (
    <nav className="su-page-sections" aria-label={componentsCopy('onThisPage')}>
      <p className={cn('su-guide__toc-title', capsLabel())} aria-hidden="true">
        {componentsCopy('onThisPage')}
      </p>
      <ul className="su-guide__toc">
        {sections.map(({ id, label }) => (
          <li key={id}>
            <a className="su-guide__toc-link" href={`#${id}`}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
