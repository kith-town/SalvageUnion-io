/**
 * Where the face sits in each full-figure pilot artwork, for `PilotFace`: a
 * square as [left, top, side], every one a fraction of the image's width.
 * Placed by eye on the CDN's art; measure a new artwork the same way. Art with
 * no entry draws the top of the figure.
 */
const FACES: Readonly<Record<string, readonly [left: number, top: number, side: number]>> = {
  'classes/cyborg': [0.307, 0, 0.3],
  'classes/engineer': [0.195, 0.036, 0.34],
  'classes/fabricator': [0.385, 0.086, 0.3],
  'classes/hacker': [0.165, 0.239, 0.28],
  'classes/hauler': [0.405, 0.076, 0.33],
  'classes/ranger': [0.345, 0.403, 0.235],
  'classes/salvager': [0.225, 0.302, 0.28],
  'classes/scout': [0.358, 0.371, 0.28],
  'classes/smuggler': [0.28, 0, 0.24],
  'classes/soldier': [0.32, 0, 0.3],
  'classes/union-rep': [0.225, 0.095, 0.32],
  'starter-set/pilots/bonesaw': [0.403, 0, 0.3],
  'starter-set/pilots/driftwood': [0.365, 0, 0.25],
  'starter-set/pilots/hotdog': [0.32, 0.068, 0.19],
  'starter-set/pilots/judge': [0.286, 0, 0.235],
  'starter-set/pilots/pickle': [0.324, 0, 0.265],
  'starter-set/pilots/razor': [0.355, 0.004, 0.29]
}

const percent = (n: number) => `${Math.round(n * 10_000) / 100}%`

/** The image's box inside a square frame that shows the face alone; null for art not placed. */
export function faceCrop(url: string): { left: string; top: string; width: string } | null {
  const key = Object.keys(FACES).find(art => url.endsWith(`/${art}.webp`))
  const face = key ? FACES[key] : undefined
  if (!face) return null
  const [left, top, side] = face
  return { left: percent(-left / side), top: percent(-top / side), width: percent(1 / side) }
}
