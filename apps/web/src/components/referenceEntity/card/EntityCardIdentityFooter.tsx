import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import type { Provenance } from 'salvageunion-reference'
import { citeLine, provenancePrintings } from 'salvageunion-reference'
import { BAND_FOREGROUND } from '../../../design/contrast'
import { fontSize, space, themed, weight } from '../../../design/tokens'
import { bookHrefs } from '../../../lib/bookHref'
import { cn } from '../../../lib/cn'
import type { Size } from '../../../styles/sizing'
import { CiteLine } from '../../atoms/CiteLine'
import { capsLabel } from '../../atoms/capsLabel'
import { EntitySurfaceProvider } from '../../entity/EntitySurface'
import type { EntitySurfaceValue } from '../../entity/entitySurfaceContext'
import { useEntitySurface } from '../../entity/entitySurfaceContext'
import type { CardColors } from './cardChrome'
import type { CardGrain } from './cardGrain'
import { grainClass } from './cardGrain'
import type { CardFootMeta } from './referenceEntityCardTypes'

type EntityCardIdentityFooterProps = {
  /**
   * Where it is printed (`resolveProvenance`): the book, booklet and page, and
   * its REPRINTS (`additionalSources`), cited after the book on the same line,
   * `//` between (`citeLine`): `Workshop Manual · p.65 // … (CR) · p.37`.
   */
  provenance: Provenance | undefined
  /** Write-layer: inline `[label value]` meta pairs (cost / SV) folded into the
   * footer, before the citation. */
  footMeta?: CardFootMeta[]
  /**
   * The surface is not the Reference (its `referenceLinks`), so each book
   * links to its Reference page as a plain anchor. The card passes `false`
   * inside a Peek and for a user-made entity.
   */
  outwardBooks?: boolean
  size: Size
  /**
   * USER-MADE credit (ruleset §3.9): "Made by [user]", in the place a page
   * citation takes on a canon card. It replaces the citation: a homebrew card
   * has no page to cite, and the card passes no source with it.
   */
  credit?: ReactNode
  /**
   * The head band's colours (`resolveCardColors`): the foot wears the same
   * ground and foreground (ruleset Source 2), so a card and a Peek read as one
   * coloured plate top and bottom. Absent (a head left paper) ⇒ ink type on
   * the card's own paper.
   */
  band?: CardColors
  /** The head band's speckle, worn on the foot's band too. */
  grain?: CardGrain | undefined
  /**
   * A foot whose meta is a sentence (a list's `COSTS | …`): where the line is
   * too narrow for both, the meta wraps onto a line of its own under the
   * source, which keeps its place at the band's top edge.
   */
  wrap?: boolean
  /** Each printing links to its book's page (Source 2); off inside a Peek, whose one link is its name (E16). */
  linkBooks?: boolean
}

const PAD_X: Record<Size, string> = { full: space[14], compact: space[12], mini: space[8] }

const TYPE_CAPS = {
  lineHeight: 1
} satisfies CSSProperties
const TYPE_LABEL = capsLabel()

/**
 * EntityCardIdentityFooter — the card's FOOTER (depth-0 / full cards only), in
 * the head band's colour, grain and foreground (ruleset Source 2): ink-2 type
 * on paper only where the head is paper, with no rule along its top.
 *
 * ONE line, right-aligned, and no kind (E9): every printing, the book first,
 * then each reprint, `//` between (`citeLine`) — "Workshop Manual · p.80 //
 * Starter Set (PH) · p.38". A user-made card puts its `credit`
 * ("Made by alxjrvs") where the citation goes.
 */
const CITE = { display: 'inline-block', overflowWrap: 'break-word' } satisfies CSSProperties

/**
 * The cut-out wears the ground of the body above it (ruleset Source 2), so the
 * source reads cut into the band, not laid on it: `--su-foot-ground`, a
 * card's paper (`.su-ec-frame`) or a Page's ground (the detail dialog, the
 * picker's middle column).
 */
const CUTOUT = {
  backgroundColor: 'var(--su-foot-ground)',
  color: 'var(--color-ink)',
  padding: `${space[4]} ${space[8]} ${space[6]}`,
  textAlign: 'left'
} satisfies CSSProperties

/**
 * The cut-out's slot, on a band: a flex item pulled up through the band's top
 * padding, so the paper hangs from the band's top edge. (A negative margin on
 * the inline cut-out itself moves nothing: the line's baseline places it.)
 */
const CUTOUT_SLOT = {
  alignSelf: 'flex-start',
  marginTop: `calc(-1 * ${space[8]})`
} satisfies CSSProperties

type RouterLink = NonNullable<EntitySurfaceValue['linkAs']>

/** A plain anchor: a book's page is the Reference's, outside any router. */
function DocumentAnchor({ children, ...rest }: ComponentProps<RouterLink>) {
  return <a {...rest}>{children}</a>
}

const DOCUMENT_LINKS = { linkAs: DocumentAnchor } satisfies Partial<EntitySurfaceValue>

export function EntityCardIdentityFooter({
  provenance,
  footMeta,
  outwardBooks = false,
  size,
  credit,
  band,
  grain,
  wrap = false,
  linkBooks = true
}: EntityCardIdentityFooterProps) {
  const { hrefFor } = useEntitySurface()
  const printings = provenance ? provenancePrintings(provenance) : []
  const printed = citeLine(printings)
  // The surface's routes link each book (the SRD's); the app, which has none
  // (`outwardBooks`), links each to its Reference page, as a plain anchor
  // (Source 2).
  const routed = linkBooks ? bookHrefs(printings, hrefFor) : []
  const outward = linkBooks && !routed.some(Boolean) && outwardBooks ? bookHrefs(printings) : []
  const citation =
    credit ??
    (printed ? (
      outward.some(Boolean) ? (
        <EntitySurfaceProvider value={DOCUMENT_LINKS}>
          <CiteLine text={printed} hrefs={outward} />
        </EntitySurfaceProvider>
      ) : (
        <CiteLine text={printed} hrefs={routed} />
      )
    ) : undefined)
  // Foot extras force the footer even without source/page data — they are
  // affordances, not source chrome.
  const hasFootExtras = (footMeta?.length ?? 0) > 0

  if (!citation && !hasFootExtras) return null
  const onBand = !!band?.bandColor

  return (
    <div
      // A foot band is text, never chips (C10): `chip-strips.e2e.ts` reads it.
      data-foot-band=""
      // The head's speckle, on the band only (never on paper, R10).
      data-grain={onBand ? grain : undefined}
      className={cn(onBand && grainClass(grain))}
      style={{
        // No ink rule over a card's foot, a user-made one's too.
        background: band?.bandColor,
        color: onBand ? BAND_FOREGROUND[band.onBand] : themed.ink2,
        alignItems: 'baseline',
        display: 'flex',
        // Reversed, the first line (the meta) is the lower one.
        flexWrap: wrap ? 'wrap-reverse' : undefined,
        fontSize: fontSize.caption,
        gap: space[8],
        justifyContent: 'flex-end',
        marginTop: 'auto',
        padding: `${space[8]} ${PAD_X[size]}`,
        width: '100%'
      }}
    >
      {/* Foot extras — inline meta pairs (cost / SV) folded into the row, then
          the citation on the far right. */}
      {footMeta?.map(({ label, value }, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: static per-render list; index disambiguates repeated labels
          key={`${label}-${i}`}
          style={{
            alignItems: 'baseline',
            display: 'inline-flex',
            flexShrink: wrap ? 1 : 0,
            flexWrap: wrap ? 'wrap' : undefined,
            gap: space[4],
            minWidth: wrap ? 0 : undefined
          }}
        >
          <span className={TYPE_LABEL} style={TYPE_CAPS}>
            {label}
          </span>
          <span style={{ fontWeight: weight.bold, lineHeight: 1 }}>{value}</span>
        </span>
      ))}
      {/* `contain: inline-size`: a long citation adds nothing to the card's
          min-content, so it WRAPS in the narrow column instead of widening
          the page. The citation is a readout: it never clips, so every page
          number shows. */}
      {citation && (
        <span
          style={{
            contain: 'inline-size',
            flex: wrap ? '1 1 12rem' : '1 1 0',
            minWidth: 0,
            textAlign: 'right',
            ...(onBand ? CUTOUT_SLOT : {})
          }}
        >
          {/* On a band the source sits on its own cut-out: the body's ground
              hanging from the band's top edge, ink on it, the head's notch
              mirrored at the foot. */}
          <span style={onBand ? { ...CITE, ...CUTOUT } : CITE}>{citation}</span>
        </span>
      )}
    </div>
  )
}
