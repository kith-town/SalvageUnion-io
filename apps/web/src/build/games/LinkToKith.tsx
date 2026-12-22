/**
 * "Link to Kith.town", before New Campaign (kith.md §12). Campaigns are kept on
 * Kith.town, so nobody starts one before they link their account, which the
 * kit's dialog (`<st-link-dialog>`, the same on every game site) asks once.
 * After that it asks only which campaign, when they run some on Kith.town that
 * no game site has; and while Kith.town isn't answering it says to wait.
 */

import { LinkDialog } from 'kithtown/kith/ui/react/link-dialog'
import { buildGamesCopy } from '../../messages/build-games'
import type { LinkingToKith } from './useLinkToKith'

export function LinkToKith({ link }: { link: LinkingToKith }) {
  return (
    <LinkDialog
      className="su-link-dialog"
      open={link.open}
      site={buildGamesCopy('kithSite')}
      keeps={buildGamesCopy('kithSiteKeeps')}
      returns={buildGamesCopy('kithCharactersReturn')}
      linked={link.start.linked}
      away={link.start.away}
      tables={link.start.tables}
      busy={link.pending}
      error={link.error ?? undefined}
      onStLink={event => link.choose(event.detail)}
      onStRetry={link.retry}
      onStCancel={link.close}
    />
  )
}
