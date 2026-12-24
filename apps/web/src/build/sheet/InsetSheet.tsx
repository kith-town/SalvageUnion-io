/**
 * A linked unit's sheet on a tab of its pilot's (`sheetInset.model.ts`), drawn by
 * `LiveSheet` from what it draws a page with: its band stands over the page half, its
 * colour round its name, its acts and its strip, and its pages follow, all of them.
 */

import type { CSSProperties, ReactNode } from 'react'
import { useContext, useState } from 'react'
import { StatMeanings, StripPhone, StripSlot, StripWho } from '../../components/app'
import type { EntitySurfaceValue } from '../../components/index'
import { Button, cn, EntitySurfaceProvider, KindLabel } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { SheetBannerContext } from './readOnlyBanner.model'
import { SaveSign } from './SaveSign'
import type { SheetRename } from './SheetTitle'
import { SheetTitle } from './SheetTitle'
import { SheetTabContext, SheetTabGoContext } from './sheetTab.model'
import { usePhone } from './usePhone'

/** No links out to the Reference in a sheet's body, as on its own page. */
const NO_REFERENCE_LINK: Partial<EntitySurfaceValue> = { referenceLinks: false }

export function InsetSheet({
  variant,
  kind,
  name,
  title,
  rename,
  dress,
  actions,
  page,
  edit,
  line,
  who,
  lead,
  renderBody
}: {
  variant: string
  /** Its kind, for its heading's screen-reader text. */
  kind: string
  name: string
  /** The name as it is set (a mech's in quotes). */
  title: string
  rename?: SheetRename | undefined
  dress: CSSProperties
  actions?: ReactNode
  /** Its own page's address, where it has one. */
  page?: string | undefined
  /** Edit | Done, where the page's own does not switch it. */
  edit?: ReactNode
  /** Who it is in one line under its name, where the page is one column. */
  line?: ReactNode
  who: ReactNode
  /** The body's first lines. */
  lead: ReactNode
  renderBody: () => ReactNode
}) {
  const [stats, setStats] = useState<HTMLElement | null>(null)
  const phone = usePhone()
  const banner = useContext(SheetBannerContext)
  return (
    <section
      aria-label={`${title} ${kind}`}
      className={cn(`su-sheet--${variant}`, 'su-sheet-inset')}
      style={dress}
      data-variant={variant}
    >
      {banner}
      <div className="su-sheet-inset__band">
        <div className="su-sheet-inset__head">
          <h2 className="su-sheet-inset__name">
            {rename ? <SheetTitle rename={rename} /> : title}
            <KindLabel kind={kind} />
          </h2>
          <div className="su-sheet-inset__acts">
            {actions && <SaveSign />}
            {page && (
              <Button
                href={page}
                size="compact"
                className="su-page-action"
                aria-label={buildSheetCopy('openOwnPage', { name })}
              >
                {buildSheetCopy('ownPage')}
              </Button>
            )}
            {edit}
            {actions}
          </div>
        </div>
        {line}
        <div ref={setStats} />
      </div>
      <EntitySurfaceProvider value={NO_REFERENCE_LINK}>
        {lead}
        <StatMeanings>
          <StripSlot.Provider value={stats}>
            <StripWho.Provider value={who}>
              <StripPhone.Provider value={phone ? 'marks' : null}>
                <SheetTabContext.Provider value="whole">
                  <SheetTabGoContext.Provider value={null}>
                    {/* Once its strip has its place, so it mounts there once. */}
                    {stats && renderBody()}
                  </SheetTabGoContext.Provider>
                </SheetTabContext.Provider>
              </StripPhone.Provider>
            </StripWho.Provider>
          </StripSlot.Provider>
        </StatMeanings>
      </EntitySurfaceProvider>
    </section>
  )
}
