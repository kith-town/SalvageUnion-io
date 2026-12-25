import { assetDerivativeUrl } from 'salvageunion-reference/assetDerivatives'
import { space, widthAtLeast } from '../../../design/tokens'
import { cn } from '../../../lib/cn'
import type { CSSVarStyle } from '../../../styles/cssVars'
import { assetSrcSetFor } from '../../compositions/assetSrcSet'
import { heroArtCrop } from '../../compositions/heroArtCrop'
import { grainClass } from '../../referenceEntity/card/cardGrain'
import { HomebrewStamp } from '../../referenceEntity/card/HomebrewStamp'
import { useEntitySurface } from '../entitySurfaceContext'
import { LinkSurface } from '../modes/link'
import { useLinkTarget } from '../modes/linkTarget'
import { FactLine } from '../parts/FactLine'
import { INDEX_NAME, INDEX_NAME_CAPS } from '../parts/indexName'
import { Lead } from '../parts/Lead'
import { bandFrame, cutoutPlace, holeBand, paintFor } from '../parts/paint'
import { tileFacts } from '../parts/tileFacts'
import type { EntityFormModel, EntityMode, EntityOmit } from '../types'

export type CompactIndexProps = {
  model: EntityFormModel
  /** `link` on a listing; an index Compact has no select mode. */
  mode?: CompactIndexMode
  omit?: readonly EntityOmit[]
  /** The opening prose under the cells, while browsing (E11). */
  lead?: boolean
  /**
   * The art loads at once and first, for an index Compact in a listing's opening row:
   * that art is the page's largest paint, and a lazy image is only requested
   * after layout.
   */
  priority?: boolean
  /** Art the site holds for an entity whose data names none (a book's cover). */
  artUrl?: string
}

type CompactIndexMode = Extract<EntityMode, { kind: 'read' | 'link' }>

const READ: CompactIndexMode = { kind: 'read' }

/**
 * The 440 derivative is the index Compact's own rendition: a catalog column tops out
 * near 22rem, so 440 covers it at 1x–1.25x and 880 at 2x and up. The art is
 * cropped to its ink (`tileArtWindow`); in a phone's 2:1 band that
 * draws about half the viewport wide: 50vw is that slot too.
 */
const SIZES = `${widthAtLeast('xl')} 22rem, 50vw`

/**
 * The art's measured ink box (`heroArtCrop`) as custom properties on the
 * tile's art window (`.su-entity-index__window` in `entity-forms.css`): it
 * takes the ink's aspect inside the art place, a square or a phone's 2:1 band,
 * and the canvas's empty margin falls outside it, so a mech is never cut off.
 * Unmeasured art has no window and draws whole in the place.
 */
function tileArtWindow(url: string): CSSVarStyle | undefined {
  const crop = heroArtCrop(url)
  if (!crop) return undefined
  const { left, top, width, height } = crop.image
  return {
    ...crop.frame,
    '--su-index-art-left': String(left),
    '--su-index-art-top': String(top),
    '--su-index-art-width': String(width),
    '--su-index-art-height': String(height)
  }
}

/**
 * INDEX COMPACT — the catalog form: the artwork is the hero. The art in a square on paper
 * (the line art multiplied onto it), or, for a cut-out, on the tone's own wall; an entity without art has no art place, so
 * its index Compact opens on the band. Then the tone band with the name notched
 * into its foot on a cut-out of the paper below, in ink — the Workshop
 * Manual's chapter band at an index Compact's scale; then its facts as one
 * quiet line ("Tech 1 · Close Range", `tileFacts`) and, while browsing, the
 * lead clamped to three lines.
 * Layout is `.su-entity-index*` (`styles/partials/entity-forms.css`).
 */
export function CompactIndex({
  model,
  mode = READ,
  omit = [],
  lead = false,
  priority = false,
  artUrl
}: CompactIndexProps) {
  const surface = useEntitySurface()
  const target = useLinkTarget(mode, model.ref)
  const paint = paintFor(model.tone, { down: false, texture: surface.texture })
  const leadText = lead ? model.lead : undefined
  // One quiet line under the name (E17), never chips. With no lead to browse by
  // (the crawler tech levels, R47) the line says every measure.
  const facts = tileFacts(model, { omit, every: lead && !leadText })
  const art =
    model.art.kind === 'none' && artUrl ? { kind: 'image' as const, url: artUrl } : model.art
  const artWindow = art.kind === 'image' ? tileArtWindow(art.url) : undefined
  const image =
    art.kind === 'image' ? (
      <img
        src={assetDerivativeUrl(art.url, 440)}
        srcSet={assetSrcSetFor(art.url)}
        sizes={SIZES}
        width={440}
        height={587}
        alt=""
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
      />
    ) : null
  return (
    <LinkSurface
      target={target}
      label={model.title}
      className={art.kind === 'image' ? 'su-entity-index' : 'su-entity-index su-entity-index--bare'}
    >
      <div
        className="su-entity-index__frame"
        data-user-made={model.userMade || undefined}
        style={bandFrame(paint.background)}
      >
        {art.kind === 'image' && (
          <span
            className="su-entity-index__art"
            {...cutoutPlace(art.url, model.tone, paint.background)}
          >
            {artWindow ? (
              <span className="su-entity-index__window" style={artWindow}>
                {image}
              </span>
            ) : (
              image
            )}
          </span>
        )}
        <div
          className={cn('su-entity-index__band', grainClass(paint.grain))}
          data-grain={paint.grain}
          // The name's cut-out is a hole: the band paints nothing, the hole
          // paints the band round itself (`entity-forms.css`).
          data-notch=""
          style={{ ...holeBand(paint.background), color: paint.color, columnGap: space[6] }}
        >
          <span className="su-entity-index__notch">
            <span
              className={cn('su-entity-index__name', INDEX_NAME_CAPS)}
              title={model.title}
              style={INDEX_NAME}
            >
              {model.title}
            </span>
            <span className="su-entity-index__hole" />
          </span>
          {/* A player made it: the one mark a tile keeps (ruleset §3.9). */}
          {model.userMade && <HomebrewStamp size="mini" />}
        </div>
        {(facts.length > 0 || leadText) && (
          <div className="su-entity-index__cells">
            <FactLine parts={facts} />
            {leadText && <Lead text={leadText} />}
          </div>
        )}
      </div>
    </LinkSurface>
  )
}
