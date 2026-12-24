/**
 * FrontDoor — an area's home for a visitor who is not signed in: Build's `/`
 * and Play's `/campaigns/` (ruleset §1.8). Signed out, the app is read-only
 * (ADR-034 as amended): there is nothing of the visitor's to list, so the
 * area's home is its front door instead, one tree for both —
 *
 *  - **the area's name** cut out of one of the book's paintings, the area's
 *    rail in its tone over it, the legacy tagline quoted beside it on an ink
 *    plate (under it on a phone);
 *  - **the pitch** (`FrontPitch`): what the area is, the page's one rust
 *    action (sign in, back to this area) and, on Build's door, the Starter
 *    Kit beside it;
 *  - **the area's own steps** (`StartHere`, passed in): Build's onboarding
 *    path, Play's "At the table".
 *
 * Its words are one set (`rosterCopy`), each area's pitch by its name.
 */

import { PRODUCT } from 'game-domain/product'
import type { ReactNode } from 'react'
import { useReducer } from 'react'
import { assetUrl } from 'salvageunion-reference'
import { FrontPitch, SplitPage, StartHere } from '../../components/app'
import { Button } from '../../components/index'
import { Tagline } from '../../components/Tagline'
import { appPath } from '../../lib/appBase'
import { wizardDrafts } from '../../lib/wizard/draftSummary'
import { rosterCopy } from '../../messages/build-roster'
import { SignInControl } from '../account/SignInControl'
import { WizardDrafts } from '../wizard/WizardDrafts'

/** Each area's front door: its band, its pitch's words and where sign-in returns. */
const AREAS = {
  build: {
    name: PRODUCT.build,
    art: 'hero/build.webp',
    pitch: {
      value: rosterCopy('buildPitchValue'),
      lede: rosterCopy('buildPitchLede'),
      note: rosterCopy('buildPitchNote')
    },
    signInTo: '/',
    starterKit: true
  },
  play: {
    name: PRODUCT.play,
    art: 'hero/slide-union.webp',
    pitch: {
      value: rosterCopy('playPitchValue'),
      lede: rosterCopy('playPitchLede'),
      note: rosterCopy('playPitchNote')
    },
    signInTo: '/campaigns/',
    starterKit: false
  }
} as const

type FrontDoorProps = {
  /** The area whose front door it is: its band's tone and name, its pitch. */
  area: keyof typeof AREAS
  /** Above the pitch: what the visitor already has here (Build's kept drafts). */
  lead?: ReactNode
  /** The area's own steps, under the pitch (a `StartHere`). */
  steps: ReactNode
}

export function FrontDoor({ area, steps, lead }: FrontDoorProps) {
  const door = AREAS[area]
  return (
    <SplitPage
      tone={area}
      name={door.name}
      art={assetUrl(door.art)}
      sideLabel={door.name}
      foot={<Tagline />}
      facts={
        <FrontPitch
          value={door.pitch.value}
          actions={
            <>
              <SignInControl size="full" redirectTo={door.signInTo} />
              {door.starterKit && (
                <Button href="/starter" variant="default" size="full">
                  {rosterCopy('useTheStarterKit')}
                </Button>
              )}
            </>
          }
          note={door.pitch.note}
        >
          {door.pitch.lede}
        </FrontPitch>
      }
    >
      {lead}
      {steps}
    </SplitPage>
  )
}

/**
 * Each of Build's steps opens its builder; signed out, the builder's own
 * sign-in prompt. Playing a Game happens from the Crawler, so it is no step.
 */
const BUILD_STEPS = {
  pilot: appPath('/pilots/new'),
  mech: appPath('/mechs/new'),
  crawler: appPath('/crawlers/new')
}

/**
 * Where Build's sub-nav lands signed out: each kind's step here wears the id
 * its shelf has on the Builder (`Shelves`, `AREA_NAV.build`).
 */
const BUILD_ANCHORS = { pilot: 'shelf-pilots', mech: 'shelf-mechs', crawler: 'shelf-crawlers' }

/**
 * Build's steps as doors: Create a Pilot, Create a Mech, Join or make a
 * Crawler. Unnumbered, since none needs the one before it. The front door
 * shows them, and so does a Builder with nothing in it yet. Only the
 * front door's wear the sub-nav's ids: the Builder's shelves have them.
 */
function BuildStartHere({ id, anchored = false }: { id: string; anchored?: boolean }) {
  return (
    <StartHere
      id={id}
      hrefs={BUILD_STEPS}
      // One draft a kind is kept: its door opens that, and says so.
      titles={Object.fromEntries(
        wizardDrafts().map(draft => [
          draft.kind,
          rosterCopy('continueDraft', { label: draft.label })
        ])
      )}
      numbered={false}
      anchors={anchored ? BUILD_ANCHORS : undefined}
    />
  )
}

/**
 * What the Builder leads with: this tab's drafts (a build left
 * mid-wizard, and Resume), then the way in while it holds nothing yet.
 */
export function ShelfLead({ empty }: { empty: boolean }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  return (
    <>
      <WizardDrafts onDiscard={redraw} />
      {empty && <BuildStartHere id="shelf-start" />}
    </>
  )
}

/** Build's front door: its pitch, its steps. */
export function BuildFrontDoor() {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  return (
    <FrontDoor
      area="build"
      lead={<WizardDrafts onDiscard={redraw} />}
      steps={<BuildStartHere id="front-door-start" anchored />}
    />
  )
}
