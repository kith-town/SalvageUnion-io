/**
 * Which copies of a part this tab has taken back off a Mech (a Fit, a craft or
 * an addition undone). Each left the Mech with so many copies, its number; one
 * taken back from before it moves the later ones down, where a copy taken off
 * by hand means a later one may be gone.
 */

/** By Mech and part: each copy's number, and when it was taken back. */
const back = new Map<string, { copy: number; at: number }[]>()

const keyOf = (mechId: string, slug: string) => `${mechId}:${slug}`

/** The copy numbered `copy` has been taken back off. */
export function mountTakenBack(mechId: string, slug: string, copy: number): void {
  const key = keyOf(mechId, slug)
  back.set(key, [...(back.get(key) ?? []), { copy, at: Date.now() }])
}

/** Its taking back has been undone: it is on again. */
export function mountMadeAgain(mechId: string, slug: string, copy: number): void {
  const key = keyOf(mechId, slug)
  const all = back.get(key) ?? []
  const at = all.findLastIndex(each => each.copy === copy)
  if (at !== -1) back.set(key, all.toSpliced(at, 1))
}

/** The number the copy that went on `since` as `copy` has now. */
export function copyNow(mechId: string, slug: string, copy: number, since: number): number {
  const before = (back.get(keyOf(mechId, slug)) ?? []).filter(
    each => each.copy < copy && each.at >= since
  )
  return copy - before.length
}
