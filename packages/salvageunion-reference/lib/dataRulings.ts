/**
 * Owner rulings on game data: every change to a rules value in `data/` that
 * models the book by the owner's decision, rather than transcribing a number
 * the book prints.
 *
 * The package rule is that data copies the books and never changes to fix a
 * display. Some rules the data cannot copy as printed: the book gives class
 * gear no Tech Level at all, only "a Tech Level equal to your Union Crawler".
 * Modelling such a rule is a decision, and the owner makes it. This file is
 * the record of each one: what changed, the pages it models, and when the
 * owner ruled. `dataRulings.test.ts` holds the data to every entry, so a
 * ruled value cannot drift or be "corrected" back.
 *
 * A data change recorded here is ruled: review it against its entry (does the
 * data match, does the citation hold), not as an unsanctioned rules change.
 * A rules-value change with no entry still needs the owner.
 */

export type DataRuling = {
  /** What the ruling decides, in a line. */
  summary: string
  /** The owner's ruling date (YYYY-MM-DD) and the PR that landed it. */
  ruled: string
  pr: number
  /** The book pages the change models. */
  cites: readonly string[]
  /** The records it changes, by schema and name, with what each now holds. */
  records: readonly { schema: string; name: string; holds: Record<string, unknown> }[]
}

const CLASS_GEAR = [
  'Auto-Turret',
  'Camo Suit',
  'Custom Missile Launcher',
  'Custom Sniper Rifle',
  'Hacking Kit',
  'Holo Companion',
  'Knife Missile',
  'Miniaturised EMP',
  'Stealth Field Generator',
  'Survey Drone',
  'Teleport Beacon',
  'Wingsuit'
] as const

/** The Create a Pilot guide's Tech 1 starting list, without the class gear it carried. */
const STARTING_LIST_DROPPED = [
  'Auto-Turret',
  'Camo Suit',
  'Custom Missile Launcher',
  'Hacking Kit',
  'Knife Missile',
  'Stealth Field Generator',
  'Survey Drone',
  'Teleport Beacon',
  'Wingsuit'
] as const

export const DATA_RULINGS: readonly DataRuling[] = [
  {
    summary:
      "Class-granted gear's Tech Level is C, the Union Crawler's (shown CL); Mecha Companion's floor is Tech 3.",
    ruled: '2026-11-28',
    pr: 1982,
    cites: [
      'Core Book p.30 (Auto-Turret: a Tech Level equal to your Union Crawler)',
      'Core Book p.48 (Survey Drone)',
      'Core Book p.50 (Custom Sniper Rifle: at each Tech Level)',
      'Core Book p.55 (Custom Missile Launcher)',
      'Core Book p.68 (Mecha Companion: Tech 3 minimum)'
    ],
    records: [
      ...CLASS_GEAR.map(name => ({ schema: 'equipment', name, holds: { techLevel: 'C' } })),
      {
        schema: 'equipment',
        name: 'Mecha Companion',
        holds: { techLevel: 'C', minimumTechLevel: 3 }
      }
    ]
  },
  {
    summary:
      "Create a Pilot's Tech 1 Pilot Equipment step no longer lists class-granted gear: it comes with its ability (R63).",
    ruled: '2026-11-28',
    pr: 1982,
    cites: [
      'Core Book p.19 (choose two Tech 1 Pilot Equipment)',
      'Core Book pp.78-87 (the Pilot Equipment list, which prints none of them)'
    ],
    records: STARTING_LIST_DROPPED.map(name => ({
      schema: 'guides',
      name: 'Create a Pilot',
      holds: { notListed: name }
    }))
  }
]
