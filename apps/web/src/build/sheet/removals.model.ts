/**
 * A System or Module taken off a sheet by quick presses: each press names the
 * copy it was made on, however many ahead of it have come off by its turn.
 */

import type { PartKind } from 'game-domain/itemCopies'
import { copyPlace, removeCopy } from 'game-domain/itemCopies'

type Unit = Parameters<typeof removeCopy>[0]

/** Writes what `make` makes of the unit in its loadout's turn: whether it landed. */
type WriteParts<T extends Unit> = (make: (now: T) => Partial<Unit> | null) => Promise<boolean>

/** Which copy of its part `slugs[index]` is, counting in the ones that came `off` since. */
function placeBefore(slugs: readonly string[], index: number, off: ReadonlySet<number>): number {
  let ahead = slugs.slice(0, index).filter(each => each === slugs[index]).length
  let place = 0
  while (off.has(place) || ahead > 0) {
    if (!off.has(place)) ahead -= 1
    place += 1
  }
  return place
}

/** The removals of one sheet's unit not answered yet, and the way to make the next. */
export function removalsOut() {
  // Each part's copies by their place before the first of them, those still
  // `out` and those that came `off`. A copy's key would not do: it names the
  // next copy as soon as one ahead lands.
  const removing = new Map<string, { out: Set<number>; off: Set<number> }>()

  /**
   * Take off the copy that stood at `index` on `was`, from the unit as it is
   * when `write` comes to it. Null where its removal is out already: a second
   * press before the first is answered is the same copy's.
   */
  return <T extends Unit>(
    was: T,
    kind: PartKind,
    index: number,
    write: WriteParts<T>
  ): Promise<boolean> | null => {
    const slugs = kind === 'system' ? was.systems : was.modules
    const part = `${kind}:${slugs[index]}`
    const going = removing.get(part) ?? { out: new Set(), off: new Set() }
    const place = placeBefore(slugs, index, going.off)
    if (going.out.has(place)) return null
    removing.set(part, going)
    going.out.add(place)
    const offAhead = () => [...going.off].filter(each => each < place).length
    const then = offAhead()
    return write(now => {
      const at = copyPlace(now, was, kind, index, offAhead() - then)
      return at === undefined ? null : removeCopy(now, kind, at)
    }).then(landed => {
      going.out.delete(place)
      if (landed) going.off.add(place)
      if (going.out.size === 0) removing.delete(part)
      return landed
    })
  }
}
