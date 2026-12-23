import type { BookCite } from 'salvageunion-reference'
import { bookQuote } from 'salvageunion-reference'
import { mechCopy } from '../../messages/build-mech'
import type { StepRule } from '../wizard/RuleBrief'

/** Where the book prints each list's rule (the lists' feet). */
export const BOOK = 'Salvage Union Workshop Manual'
export const MECH_LIST_CITES = {
  systems: { source: BOOK, page: 95, see: [{ label: mechCopy('systems'), page: [162, 187] }] },
  modules: { source: BOOK, page: 95, see: [{ label: mechCopy('modules'), page: [188, 207] }] }
} satisfies Record<string, BookCite>

/** The book's own steps a wizard step answers to. */
export type MechBookStep = 'scrap' | 'systems' | 'modules' | 'quirk' | 'appearance' | 'pattern'

/**
 * Per-step RuleBrief: the Core Book's own Mech Workshop copy, pp.94–95,
 * each quote a `bookQuote` so the rules-fidelity lock holds it to the book.
 */
export function mechRuleFor(bookStep: MechBookStep): StepRule {
  switch (bookStep) {
    case 'scrap':
      return {
        rule: bookQuote(
          { source: 'Salvage Union Workshop Manual', page: 94 },
          'You start with 20 Tech 1 Scrap. You will use this Scrap to craft your first Mech. This is built out of a Tech 1 Mech Chassis and any number of Tech 1 Systems and Modules installed on the Mech Chassis. Any spare Scrap you have after this can be stored in your Union Crawler and be used later on in the game.'
        ),
        cite: {
          source: BOOK,
          page: 94,
          see: [{ label: mechCopy('theUnionCrawler'), page: 212 }]
        }
      }
    case 'systems':
      return {
        rule: bookQuote(
          { source: 'Salvage Union Workshop Manual', page: 95 },
          'You now craft Tech 1 Systems from the System Blueprints list to install on your Mech. Each System costs its Salvage Value in Tech 1 Scrap to craft, as per the normal crafting rules. For example, a Locomotion System has a Salvage Value of 2, so costs 2 Tech 1 Scrap to craft. A Mech can only install as many Systems as it has System slots.'
        ),
        cite: {
          source: BOOK,
          page: 95,
          see: [{ label: mechCopy('theSystemList'), page: 162 }]
        }
      }
    case 'modules':
      return {
        rule: bookQuote(
          { source: 'Salvage Union Workshop Manual', page: 95 },
          'Next, you may craft Tech 1 Modules from the Module Blueprints list to install on your Mech. Each Module costs its Salvage Value in Tech 1 Scrap to craft, as per the normal crafting rules. For example, a Comms Module has a Salvage Value of 1, so costs 1 Tech 1 Scrap to craft. A Mech can only install as many Modules as it has Module Slots.'
        ),
        cite: {
          source: BOOK,
          page: 95,
          see: [{ label: mechCopy('theModulesList'), page: 188 }]
        }
      }
    case 'quirk':
      return {
        rule: bookQuote(
          { source: 'Salvage Union Workshop Manual', page: 95 },
          'In addition to the Systems and Modules you have installed in your Mech, you can also give it a unique Quirk that will make it stand out from other Mechs. For example, their comms and sensor array could look like rabbit ears or they might make beeping noises when being operated. Either roll on the Quirks Table or create one yourself.'
        ),
        cite: {
          source: BOOK,
          page: 95,
          see: [{ label: mechCopy('quirksTable'), page: 208 }]
        }
      }
    case 'appearance':
      return {
        rule: bookQuote(
          { source: 'Salvage Union Workshop Manual', page: 94 },
          'Describe the appearance of your Mech. The Mech Chassis is simply an example of the Mech in its stock form before a salvager gets their hands on it. Your Mech can take on any appearance that you can imagine.'
        ),
        cite: {
          source: BOOK,
          page: 94,
          see: [{ label: mechCopy('mechAppearanceTable'), page: 208 }]
        }
      }
    case 'pattern':
      return {
        rule: bookQuote(
          { source: 'Salvage Union Workshop Manual', page: 94 },
          'Finally give your Mech a unique pattern name that marks it as your own creation. This could be something like ‘Butcher’, ‘Slinky’, ‘Bullseye’, or ‘Roach’. For example: if you built a Mule with Zoom Optics and a Red Laser, you might want to call it a ‘Bullseye Pattern Mule’.'
        ),
        cite: {
          source: BOOK,
          page: 94,
          see: [{ label: mechCopy('patternNameTable'), page: 209 }]
        }
      }
  }
}
