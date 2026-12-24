/**
 * EntityPhoto — the picture on a player-built entity's sheet: its own photo
 * (`body.photo`) where it has one, else the default art the entity already
 * shows (a mech's chassis, a pattern's chassis, a built NPC's template), else —
 * only while it can be edited — an empty frame that makes room for one.
 *
 * With `onChange`, the frame carries Upload / Replace / Remove. Upload scales
 * and re-encodes the picked file (`lib/photos/uploadPhoto.ts`), stores it
 * through the Worker's R2 route (`worker/photos.ts`), and hands the resulting
 * photo to `onChange`, which writes it like any other field. Remove hands
 * `undefined`. Without `onChange` (Read, a crewmate's
 * view, the public sheet) it is the picture alone, and nothing at all when
 * there is no picture.
 */

import type { Photo } from 'game-domain/schemas/photo'
import { photoUrl } from 'game-domain/schemas/photo'
import type { CSSProperties, ReactNode } from 'react'
import { useRef, useState } from 'react'
import { isCutoutUrl } from 'salvageunion-reference'
import { useServerAction } from '../../lib/connection/useServerAction'
import { PhotoRefused, shrinkPhoto, uploadPhoto } from '../../lib/photos/uploadPhoto'
import { sharedCopy } from '../../messages/components-shared'
import { heroArtCrop } from '../compositions/heroArtCrop'
import { assetSrcSetFor, Button, EmptyState, tokens } from '../index'

/** Default art from the artwork CDN, which serves `-440q80`/`-880q80`/`-1760q80` derivatives. */
export type DefaultArt = { url: string; alt: string }

type EntityPhotoProps = {
  photo: Photo | undefined
  /** What the frame shows with no photo; omit where the entity has no art. */
  fallback?: DefaultArt | undefined
  /** The entity's name, for the picture's alt text and the controls' labels. */
  name: string
  /** Writes the photo field; omit where the entity is read-only. */
  onChange?: ((photo: Photo | undefined) => Promise<unknown>) | undefined
  /** The picture's box, where a page has its own (the pattern page's 4:3 art box). */
  frame?: CSSProperties | undefined
}

const FIGURE = {
  display: 'flex',
  flexDirection: 'column',
  margin: 0,
  minWidth: 0,
  position: 'relative'
} satisfies CSSProperties

const FRAME = {
  alignItems: 'center',
  aspectRatio: '3 / 4',
  display: 'flex',
  justifyContent: 'center',
  overflow: 'hidden',
  width: '100%'
} satisfies CSSProperties

const EMPTY = {
  ...FRAME,
  border: `${tokens.borderWidth.pill} dashed currentColor`,
  padding: tokens.space[12],
  textAlign: 'center'
} satisfies CSSProperties

const IMG = { height: '100%', objectFit: 'contain', width: '100%' } satisfies CSSProperties

/**
 * Upload, or Replace and Remove side by side, sharing the picture's width,
 * on a line of their own under the picture: over it they covered the art's
 * lower third (r2 G7).
 */
const CONTROLS = {
  display: 'flex',
  gap: tokens.space[8],
  marginTop: tokens.space[8]
} satisfies CSSProperties

const CONTROL = { flex: '1 1 0%', minWidth: 0 } satisfies CSSProperties

/** Line art's ground is the stylesheet's: the colour it prints on, a cream plate in the dark look. */
const NO_GROUND = { backgroundColor: undefined } satisfies CSSProperties

/** A photo the player can fix says why; see `PhotoRefused`. */
const PHOTO_PLAYER_ERRORS = [PhotoRefused]

/** A chassis's art is the book's black line art, printed on its canvas with a wide margin. */
const LINE_ART = /\/chassis\//

/** A frame's width over its height, out of its `aspect-ratio` ("4 / 3"). */
function frameAspect(frame: CSSProperties | undefined): number {
  const [across = 3, down = 4] = String(frame?.aspectRatio ?? FRAME.aspectRatio)
    .split('/')
    .map(Number)
  return across / down
}

/**
 * Line art, or a cut-out, cut to its ink (`heroArtCrop`), as large as its frame takes: drawn
 * on the book's canvas a Mech was half its picture's width.
 */
function artWindow(
  url: string,
  frame: CSSProperties | undefined
): { window: CSSProperties; image: CSSProperties } | null {
  const crop = heroArtCrop(url)
  if (!crop) return null
  const aspect = Number(crop.frame['--su-art-aspect'])
  return {
    window: {
      aspectRatio: aspect,
      overflow: 'hidden',
      position: 'relative',
      // A picture narrower than its frame is as tall as it, a wider one as wide.
      ...(aspect < frameAspect(frame) ? { height: '100%' } : { width: '100%' })
    },
    image: { ...crop.image, maxWidth: 'none', objectFit: 'fill', position: 'absolute' }
  }
}

/** The frame is at most this wide; `sizes` tells the browser so. */
const SIZES = `${tokens.widthAtLeast('sm')} 16rem, 100vw`

/** The cut art's window, or the picture straight in its frame. */
function Window({ cut, children }: { cut: CSSProperties | undefined; children: ReactNode }) {
  return cut ? <div style={cut}>{children}</div> : children
}

export function EntityPhoto({ photo, fallback, name, onChange, frame }: EntityPhotoProps) {
  // A photo whose file is gone (deleted alongside its last holder while a copy
  // still names it) falls back rather than showing a broken image.
  const [failed, setFailed] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const upload = useServerAction(
    async (file: File) => {
      if (!onChange) return
      await onChange(await uploadPhoto(await shrinkPhoto(file)))
      setFailed(null)
    },
    {
      failure: sharedCopy('photoNotSaved'),
      toastId: 'entity-photo',
      playerErrors: PHOTO_PLAYER_ERRORS
    }
  )
  const removal = useServerAction(async () => onChange?.(undefined), {
    failure: sharedCopy('photoNotRemoved'),
    toastId: 'entity-photo'
  })
  const busy = upload.pending || removal.pending

  const own = photo ? photoUrl(photo) : undefined
  const ownShown = own !== undefined && own !== failed
  const src = ownShown ? own : fallback?.url
  // The CDN serves derivatives; an uploaded file is already sheet-sized.
  const cdn = !ownShown || photo?.kind === 'asset'
  const line = !ownShown && src !== undefined && LINE_ART.test(src)
  const cutout = !ownShown && src !== undefined && isCutoutUrl(src)
  const cut = line || cutout ? artWindow(src, frame) : null
  if (src === undefined && onChange === undefined) return null

  return (
    <figure
      style={FIGURE}
      className="su-entity-photo"
      data-line-art={line ? '' : undefined}
      data-cutout={cutout ? '' : undefined}
    >
      {src === undefined ? (
        <div style={{ ...EMPTY, ...frame }}>
          <EmptyState variant="inline" body={sharedCopy('noPictureYet')} />
        </div>
      ) : (
        <div style={{ ...FRAME, ...frame, ...(line ? NO_GROUND : {}) }}>
          <Window cut={cut?.window}>
            <img
              src={src}
              srcSet={cdn ? assetSrcSetFor(src) : undefined}
              sizes={cdn ? SIZES : undefined}
              alt={ownShown ? name : fallback?.alt}
              style={cut?.image ?? IMG}
              onError={() => {
                if (ownShown) setFailed(own)
              }}
            />
          </Window>
        </div>
      )}
      {onChange && (
        <div style={CONTROLS}>
          <Button
            size="full"
            disabled={busy}
            onClick={() => input.current?.click()}
            aria-label={
              photo ? sharedCopy('replaceSPhoto', { name }) : sharedCopy('uploadSPhoto', { name })
            }
            style={CONTROL}
          >
            {/* The labels name the act; the picture above says what of. */}
            {upload.pending
              ? sharedCopy('uploading')
              : photo
                ? sharedCopy('replace')
                : sharedCopy('uploadPhoto')}
          </Button>
          {photo && (
            <Button
              size="full"
              disabled={busy}
              onClick={() => void removal.run()}
              aria-label={sharedCopy('removeSPhoto', { name })}
              style={CONTROL}
            >
              {removal.pending ? sharedCopy('removing') : sharedCopy('remove')}
            </Button>
          )}
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="su-sr-only"
            aria-hidden="true"
            tabIndex={-1}
            onChange={e => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) void upload.run(file)
            }}
          />
        </div>
      )}
    </figure>
  )
}
