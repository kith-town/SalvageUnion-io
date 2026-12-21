/**
 * The Crew list's lines (play.md §7) and the Play bar's "N here", from the
 * server's crew read (`crew.vitals`): pure, no React and no I/O.
 *
 * One line per other seat in the Game that somebody plays (r4 B8: a pilot
 * assigned to nobody, a pre-gen nobody took, is no crewmate at the table, and
 * read "Away"), with its player's name: whether they are here (their player
 * has the Game open, `useGamePresence`), their callsign, their mount ("Boarded
 * · Atlas", "On foot"), the one vital that flags them, and every number
 * with its maximum (HP, AP; aboard, the mech's SP, EP and Heat). Who needs looking at is `crewLines()`'s
 * verdict, the server's `attention`, so every screen at the table flags the
 * same crewmates; this only picks which number says it.
 */

import type { PairSide } from '../lib/units/crewPair'
import { playCopy } from '../messages/play'
import type { BoardSources } from './boardMenu.model'
import type { CrewLine, CrewVitals } from './useGameFeed'
import { crewLines, vitalCurrent, vitalText } from './useGameFeed'

/**
 * What needs looking at, in words: the line's problems, else its parked mech's
 * line when that is what draws the outline. Play's Crew and the Mediator's
 * seats both read it.
 */
export function problemsOf(line: CrewLine): string[] {
  if (line.problems.length > 0) return line.problems
  if (line.mechAttention && line.mech) return [line.mech]
  return []
}

/** What is wrong, in words, or null for "Fine". */
function crewProblem(line: CrewLine): string | null {
  const problems = problemsOf(line)
  return problems.length === 0 ? null : problems.join(' · ')
}

/** The one vital a crew line shows: `SP 22`, `▲ HP 4`, or a word (`▲ Shut down`). */
type CrewVital = {
  label: string
  /** The number, current only; absent when the label says it all. */
  value: string | null
  /** The ▲ and the red frame: `crewLines()` says this crewmate needs looking at. */
  attention: boolean
}

/** One crewmate as the Crew list draws them: their crew line, and how the list reads it. */
export type CrewSeatLine = CrewLine & {
  /** Who plays them, by the name the Game holds; null when the roster has none. */
  player: string | null
  /** Their player has the Game open. */
  present: boolean
  /** "Boarded · Atlas", or "On foot". */
  mount: string
  /** The mech they are aboard, or null on foot: the mount chip's value. */
  boardedIn: string | null
  vital: CrewVital
  /**
   * Every number the crew reads of them, each with its maximum ("9/10"): HP
   * and AP always, and aboard their mech's SP, EP and Heat.
   */
  vitals: { label: string; value: string }[]
  /** What is wrong, in words, or null: the line's accessible name says it. */
  problem: string | null
}

type CrewPilot = CrewVitals['pilots'][number]
type CrewMech = CrewVitals['mechs'][number]

/**
 * The vital that says why a crewmate needs looking at, or, when nothing is
 * wrong, the one that matters most where they are: their mech's SP aboard,
 * their own HP on foot.
 */
function crewVital(
  pilot: CrewPilot,
  mech: CrewMech | undefined,
  attention: boolean,
  down = false
): CrewVital {
  const hp = { label: 'HP', value: vitalCurrent('pool', pilot.currentHP, pilot.maxHP) }
  const sp =
    mech === undefined
      ? null
      : { label: 'SP', value: vitalCurrent('pool', mech.currentSP, mech.maxSP) }
  if (!attention) return { ...(pilot.boarded && sp !== null ? sp : hp), attention: false }
  // At 0 HP or 0 SP the unit is Down (r5 A1): the mark is the flag.
  if (down) return { label: playCopy('down'), value: null, attention: true }

  const flag = (v: { label: string; value: string | null }): CrewVital => ({
    ...v,
    attention: true
  })
  if (pilot.status.dead || pilot.status.injured) return flag(hp)
  if (pilot.status.ejected) return flag({ label: 'Ejected', value: null })
  const status = mech?.status ?? null
  if (mech !== undefined && status !== null) {
    if (status.destroyed)
      return flag({ label: 'SP', value: vitalCurrent('pool', mech.currentSP, mech.maxSP) })
    if (status.overheating)
      return flag({ label: 'Heat', value: vitalCurrent('gauge', mech.currentHeat, mech.maxHeat) })
    if (status.shutdown) return flag({ label: playCopy('shutDown'), value: null })
    if (sp !== null) return flag(sp)
  }
  return flag(hp)
}

/**
 * One line per crewmate but the pilot this screen plays (`selfPilotId`), in
 * the server's order, from `crew.vitals` and the seats (what each is
 * resolving). Empty until the crew read arrives.
 */
export function crewSeatLines(
  crew: CrewVitals | null,
  seats: BoardSources['seats'],
  selfPilotId: string | null,
  here: ReadonlySet<string> | null
): CrewSeatLine[] {
  if (crew === null) return []
  const mechs = new Map<string, CrewMech>()
  for (const m of crew.mechs) if (m.linkId !== null) mechs.set(m.linkId, m)
  const pilots = new Map<string, CrewPilot>()
  for (const p of crew.pilots) if (p.linkId !== null) pilots.set(p.linkId, p)

  return crewLines(crew, seats, selfPilotId).flatMap((line): CrewSeatLine[] => {
    const pilot = pilots.get(line.pilotId)
    // Only who is playing (r4 B8): an unassigned pilot is the Game page's to offer.
    if (line.self || pilot === undefined || pilot.ownerId === null) return []
    const mech = pilot.mechId === null ? undefined : mechs.get(pilot.mechId)
    const boardedIn = pilot.boarded ? (mech?.name ?? 'a mech') : null
    return [
      {
        ...line,
        player: pilot.ownerName,
        present: isHere(pilot, here),
        mount: boardedIn === null ? playCopy('onFoot') : `Boarded · ${boardedIn}`,
        boardedIn,
        vital: crewVital(pilot, mech, line.attention, line.down),
        vitals: [
          { label: 'HP', value: line.hp },
          { label: 'AP', value: line.ap },
          ...(pilot.boarded && mech !== undefined
            ? [
                { label: 'SP', value: vitalText('pool', mech.currentSP, mech.maxSP) },
                { label: 'EP', value: vitalText('pool', mech.currentEP, mech.maxEP) },
                { label: 'Heat', value: vitalText('gauge', mech.currentHeat, mech.maxHeat) }
              ]
            : [])
        ],
        problem: crewProblem(line)
      }
    ]
  })
}

/**
 * The mech side of a crewmate's pair (`crewPair`): the mech assigned to them,
 * or, aboard one the crew read does not list, that mech by name; null on foot
 * with none.
 */
export function pairedMech(line: CrewSeatLine): PairSide | null {
  if (line.unitMech !== null) return { id: line.unitMech.id, name: line.unitMech.name }
  return line.boardedIn === null ? null : { id: `${line.pilotId}:mech`, name: line.boardedIn }
}

/** The words a screen reader hears for one line, the whole of it in one go. */
export function crewLineLabel(line: CrewSeatLine): string {
  const vital =
    line.vital.value === null ? line.vital.label : `${line.vital.label} ${line.vital.value}`
  return [
    line.name,
    ...(line.player === null ? [] : [playCopy('playedBy', { name: line.player })]),
    line.present ? 'here' : 'away',
    line.mount,
    line.problem ?? (line.vital.attention ? vital : `${vital}, fine`),
    ...line.vitals.map(v => `${v.label} ${v.value}`)
  ].join(', ')
}

/** A pilot is here when the member it is assigned to has the Game open. */
function isHere(pilot: { ownerId: string | null }, here: ReadonlySet<string> | null): boolean {
  return pilot.ownerId !== null && here?.has(pilot.ownerId) === true
}

/**
 * How many players with a seat in the Game are here now, the viewer included:
 * the LIVE stamp's "N here". A player with two pilots counts once.
 */
export function hereCount(
  pilots: readonly { ownerId: string | null }[] | undefined,
  here: ReadonlySet<string> | null
): number {
  return new Set((pilots ?? []).filter(p => isHere(p, here)).map(p => p.ownerId)).size
}
