/**
 * StarterShelf — the book crews, the Training Bay's last tab (r6 E12): a line
 * on which to try first, then the Quickstart's crew and the Starter Set's,
 * each the same Ledger the signed-out front door shows (`StarterCrewLedger`).
 * They are reference, read-only, and kept by making a copy from a build's
 * sheet (`/starter/:kind/:id`), never by editing the book's.
 */

import type { CSSProperties } from 'react'
import { SlabSection, tokens } from '../../components/index'
import {
  QUICKSTART_BOOK,
  STARTER_SET_ADVENTURE,
  STARTER_SET_PUBLISHER
} from '../../lib/starterSet/starterTemplates'
import { buildShelvesCopy } from '../../messages/build-shelves'
import { buildStarterSetCopy } from '../../messages/build-starter-set'
import { StarterCrewLedger } from '../starterSet/StarterCrewLedger'

const PANEL = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12]
} satisfies CSSProperties

const CREDIT = {
  color: tokens.themed.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.lede,
  margin: 0
} satisfies CSSProperties

export function StarterShelf() {
  return (
    <SlabSection
      as="h2"
      id="shelf-starter"
      // On the page's ground, at the side column's width (`shelves.css`).
      className="su-starter-shelf"
      title={buildShelvesCopy('starterCrews')}
      count="read-only"
      countAt="label"
      bodyStyle={PANEL}
    >
      {/* One line on which to try first (r6 E12). */}
      <p style={CREDIT}>
        {buildShelvesCopy('starterCrewsLead', {
          book: QUICKSTART_BOOK,
          adventure: STARTER_SET_ADVENTURE,
          publisher: STARTER_SET_PUBLISHER
        })}
      </p>
      <SlabSection
        as="h3"
        id="shelf-starter-quickstart"
        title={buildStarterSetCopy('quickstartCrew')}
        bodyStyle={PANEL}
      >
        <StarterCrewLedger roster="quickstart" as="h4" />
      </SlabSection>
      <SlabSection
        as="h3"
        id="shelf-starter-set"
        title={buildStarterSetCopy('starterSet2')}
        bodyStyle={PANEL}
      >
        <StarterCrewLedger as="h4" />
      </SlabSection>
    </SlabSection>
  )
}
