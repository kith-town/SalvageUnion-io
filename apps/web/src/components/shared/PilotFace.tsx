/**
 * PilotFace — a pilot's face at a list's height (40px, ledger.md L3): their own
 * photo, else the face in their class's art (`faceCrop`). It repeats the name
 * beside it, so it is decoration to assistive tech; a pilot with neither
 * draws nothing. A picture that fails to load takes its frame with it.
 */

import type { Photo } from 'game-domain/schemas/photo'
import { photoUrl } from 'game-domain/schemas/photo'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { assetDerivativeUrl } from 'salvageunion-reference/assetDerivatives'
import { classArt } from '../../lib/photos/defaultArt'
import { faceCrop } from '../../lib/photos/faceCrop'
import { tokens } from '../index'

const FRAME = {
  backgroundColor: tokens.themed.surface,
  border: `${tokens.borderWidth.hairline} solid ${tokens.themed.ink}`,
  boxSizing: 'border-box',
  height: tokens.space[40],
  overflow: 'hidden',
  width: tokens.space[40]
} satisfies CSSProperties

const COVER = {
  height: '100%',
  objectFit: 'cover',
  objectPosition: 'top',
  width: '100%'
} satisfies CSSProperties

const CROPPED = { height: 'auto', maxWidth: 'none', position: 'relative' } satisfies CSSProperties

type OwnPicture = { photo: Photo | undefined; art: string | undefined }

type PilotPicture = { photo: Photo | undefined; classRef: string | undefined }

/** Its own photo, else its default art, skipping one that will not load. */
function useOwnPicture({ photo, art }: OwnPicture) {
  const [failed, setFailed] = useState<readonly string[]>([])
  const own = photo ? photoUrl(photo) : undefined
  const url = [own, art].find(it => it !== undefined && !failed.includes(it))
  if (url === undefined) return null
  // An uploaded file has no derivative; the CDN's art does.
  const upload = url === own && photo?.kind === 'upload'
  return {
    url,
    upload,
    src: upload ? url : assetDerivativeUrl(url, 440),
    onError: () => setFailed(gone => [...gone, url])
  }
}

const usePilotPicture = ({ photo, classRef }: PilotPicture) =>
  useOwnPicture({ photo, art: classRef === undefined ? undefined : classArt(classRef)?.url })

/** The picture filling its place from the top of the figure (a crew plate's); none draws nothing. */
export function PilotPortrait(props: PilotPicture) {
  const picture = usePilotPicture(props)
  if (picture === null) return null
  return (
    <span className="su-pilot-portrait" aria-hidden="true">
      <img src={picture.src} alt="" loading="lazy" decoding="async" onError={picture.onError} />
    </span>
  )
}

/** A Mech's picture on its pilot's card: its own photo, else its chassis's art. */
export function MechPicture(props: OwnPicture) {
  const picture = useOwnPicture(props)
  if (picture === null) return null
  return (
    <span
      className="su-pilot-card__art"
      data-own={picture.url === props.art ? undefined : ''}
      aria-hidden="true"
    >
      <img src={picture.src} alt="" loading="lazy" decoding="async" onError={picture.onError} />
    </span>
  )
}

export function PilotFace(props: PilotPicture) {
  const picture = usePilotPicture(props)
  if (picture === null) return null
  const crop = picture.upload ? null : faceCrop(picture.url)
  return (
    <span className="su-pilot-face" style={FRAME} aria-hidden="true">
      <img
        src={picture.src}
        alt=""
        loading="lazy"
        decoding="async"
        style={crop ? { ...CROPPED, ...crop } : COVER}
        onError={picture.onError}
      />
    </span>
  )
}
