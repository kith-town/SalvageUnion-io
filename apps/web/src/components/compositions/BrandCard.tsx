import { PRODUCT } from 'game-domain/product'
import type { CSSProperties } from 'react'
import { borderWidth, color, font, space, weight } from '../../design/tokens'
import { MARK_SRC } from '../../lib/documentHead'
import { compositionsCopy } from '../../messages/components-compositions'
import { capsLabel } from '../atoms/capsLabel'
import { CHAPTER_BAND_COLOR } from '../atoms/chapterBandColor'
import { Speckle } from '../atoms/Speckle'
import { BRAND_ART, OG_CARD_HEIGHT, OG_CARD_WIDTH, OG_GUTTER, OG_NOTCH_INSET } from './ogCardText'

/**
 * BrandCard — the site's own link preview: the picture a link unfurls with
 * when the page it opens has no card of its own (the SRD's home, chapter and
 * rules pages; every app route but a shared sheet or invite, which carry
 * their own).
 *
 * The home's painting, with the site's name cut out of its foot and one line
 * saying what the site is, then the book's five chapter colours in book order
 * over the Union bar's ink row: the mark, and that this is a fan's project.
 *
 * `/og-card?brand` draws it and the build photographs it to `/og-image.png`
 * (`astro/build/ogCards.ts`). It is never committed: the painting is Leyline
 * Press's, and artwork never lives in git. Without the painting it stands on
 * the rules blue.
 */

/** The frame: a poster's, as `OgCard`'s. */
const FRAME_WIDTH = borderWidth.poster

/** The chapter colours along the foot, in the book's order. */
const FOOT_TONES = ['rules', 'pilot', 'mech', 'crawler', 'denizen'] as const

const CARD = {
  backgroundColor: CHAPTER_BAND_COLOR.rules,
  borderColor: color.ink,
  borderStyle: 'solid',
  borderWidth: FRAME_WIDTH,
  boxSizing: 'border-box',
  color: color.ink, // design-tokens-ignore(one-look-ground): a share image has the light look alone
  display: 'flex',
  flexDirection: 'column',
  height: OG_CARD_HEIGHT,
  isolation: 'isolate',
  overflow: 'hidden',
  position: 'relative',
  width: OG_CARD_WIDTH
} satisfies CSSProperties

/** The painting's room: everything over the foot, the notch on its foot. */
const SCENE = {
  alignItems: 'flex-end',
  // The painting as a ground, not an <img>: one that never came draws nothing.
  backgroundImage: `url("${BRAND_ART}")`,
  backgroundPosition: '80% 60%',
  backgroundSize: 'cover',
  display: 'flex',
  flex: '1 1 auto',
  minHeight: 0,
  paddingInline: OG_GUTTER
} satisfies CSSProperties

const NOTCH = {
  backgroundColor: color.wkBg,
  padding: `${space[20]} ${OG_NOTCH_INSET} ${space[16]}`
} satisfies CSSProperties

const NAME = {
  fontSize: '112px',
  fontWeight: weight.extrabold,
  lineHeight: 0.92,
  margin: 0
} satisfies CSSProperties
const NAME_CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

const LINE = {
  fontFamily: font.cond,
  fontSize: '40px',
  fontWeight: weight.semibold,
  lineHeight: 1.2,
  margin: 0
} satisfies CSSProperties

const TONES = { display: 'flex', flex: '0 0 12px' } satisfies CSSProperties

const FOOT = {
  alignItems: 'center',
  backgroundColor: color.inkDeep,
  color: color.paper,
  display: 'flex',
  flex: '0 0 96px',
  gap: space[16],
  isolation: 'isolate',
  justifyContent: 'space-between',
  padding: `0 ${OG_GUTTER}`,
  position: 'relative'
} satisfies CSSProperties

const FAN = { ...LINE, fontSize: '36px' } satisfies CSSProperties

export function BrandCard() {
  return (
    <div data-brand-card="" style={CARD}>
      <div style={SCENE}>
        <div style={NOTCH}>
          <p className={NAME_CAPS} style={NAME}>
            {PRODUCT.wordmark}
          </p>
          <p style={LINE}>{compositionsCopy('brandLine')}</p>
        </div>
      </div>
      <div aria-hidden="true" style={TONES}>
        {FOOT_TONES.map(tone => (
          <span key={tone} style={{ backgroundColor: CHAPTER_BAND_COLOR[tone], flex: '1 1 0' }} />
        ))}
      </div>
      <div style={FOOT}>
        <Speckle grain="paper" />
        <img src={MARK_SRC} alt="" width={56} height={56} />
        <p style={FAN}>{compositionsCopy('brandFan')}</p>
      </div>
    </div>
  )
}
