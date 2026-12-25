import type { EntityPrinting } from 'salvageunion-reference'
import { CITE_SEPARATOR, citeLine } from 'salvageunion-reference'
import { bookHrefs } from '../../lib/bookHref'
import { InlineRef } from './InlineRef'

/**
 * A Page's printings under its title, on the cut-out (EDL E20): where the
 * book prints it, read before the rules are. A phone shows the first; the
 * foot's citation holds them all, and is the one that prints.
 */
export function PlateCite({ printings }: { printings: readonly EntityPrinting[] }) {
  const line = citeLine(printings)
  if (!line) return null
  const hrefs = bookHrefs(printings)
  return (
    <p className="su-plate-cite">
      {line.split(CITE_SEPARATOR).map((part, i) => {
        const href = hrefs[i]
        // The page never leaves its book's last word, nor a line starts with the dot.
        const words = part.replace(/ · /, '\u00a0·\u00a0')
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a static split of one line
          <span key={i}>
            {i > 0 && <b> {CITE_SEPARATOR.trim()} </b>}
            {href ? <InlineRef href={href}>{words}</InlineRef> : words}
          </span>
        )
      })}
    </p>
  )
}
