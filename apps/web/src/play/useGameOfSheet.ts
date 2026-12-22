import { useUnits } from '../replica/units'

/** The unit lists of the replica a sheet's address names: `/pilots/<id>`. */
const SHEETS = ['pilots', 'mechs', 'crawlers', 'npcs'] as const

/** The Campaign of the unit whose sheet, or a page under it, `pathname` is; null for any other page. */
export function useGameOfSheet(pathname: string): string | null {
  const [, area, segment] = pathname.split('/')
  const list = SHEETS.find(name => name === area)
  return useUnits(state =>
    list === undefined || segment === undefined
      ? null
      : (state[list].find(unit => encodeURIComponent(unit.id) === segment)?.gameId ?? null)
  )
}
