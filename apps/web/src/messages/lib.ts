/** The words of apps/web/src/lib: the message catalogue (ADR-054). */

import { messages } from './define'

/** The words of the loose modules of `lib/`: one that belongs to an area's folder says its words from that area's module. */
export const libCopy = messages({
  pilots: 'Pilots',
  mechs: 'Mechs',
  unionCrawler: 'Union Crawler',
  npcsAndCreatures: 'NPCs & Creatures',
  // The book's titles for those sections: search finds them by either.
  bookPilotBay: 'Pilot Bay',
  bookMechWorkshop: 'Mech Workshop',
  bookDenizens: 'Denizens of the Wasteland',
  previewTitle: '{name} · {kind}',
  searchPrintedIn: '{kind} in the {book}, p.{page}.',
  searchPatternOf: 'A pattern of the {host}.',
  searchToldIn: 'Told in the guide {guide}.',
  referenceSection: 'Reference section',
  defaultDescription:
    'The rules reference and character manager for the Salvage Union TTRPG: every chassis, System, Module and ability, and the app to run Pilots, Mechs and Crawlers.',
  leylinePress: 'Leyline Press',
  alexConnolly: 'Alex Connolly',
  hamishFrater: 'Hamish Frater',
  francescoSilva: 'Francesco Silva',
  aledLawlor: 'Aled Lawlor',
  peterLee: 'Peter Lee',
  mykellPledger: 'Mykell Pledger',
  salvageUnion: 'Salvage Union',
  systemReferenceDocument: 'System Reference Document',
  today: 'Today',
  yesterday: 'Yesterday',
  justNow: 'just now',
  heroSearchPlaceholder: 'Gopher, Hacker, Heat, Bio-Titan…',
  techLevel: 'Tech Level {level}',
  hybridClasses: 'Hybrid Classes',
  coreClasses: 'Core Classes',
  changeNotSaved: 'That change could not be saved.',
  // A unit at 0 SP or 0 HP, wherever it is listed (r6 C6).
  down: 'Down',
  needsRepair: 'needs repair'
})
