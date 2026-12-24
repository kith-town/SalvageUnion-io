/**
 * The Training Bay's pilots, a card each: their picture, their Class and live
 * HP and AP, the Campaign they are in and the doors (Play, their sheet), and
 * beside them the Mech they fly with its own readings. A pilot with no Mech
 * has the way to add one there. The name on the band's cut-out opens the
 * sheet; every other act is the ⋯ menu's.
 */

import type { Mech } from 'game-domain/schemas/mech'
import type { MechPattern } from 'game-domain/schemas/pattern'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { ReactNode } from 'react'
import { UnitDown } from '../../components/entity/UnitDown'
import type { HeaderMenuItem } from '../../components/index'
import { Button, HeaderMenu, InlineRef, Text, TitledBox } from '../../components/index'
import { MechPicture, PilotPortrait } from '../../components/shared/PilotFace'
import { chassisArt } from '../../lib/photos/defaultArt'
import { chassisFact, pilotFact } from '../../lib/shelves/shelfItems'
import type { UnitReading } from '../../lib/units/unitModel'
import { buildShelvesCopy } from '../../messages/build-shelves'
import { CrewSlot } from '../../play/games/CrewPlate'
import { UnitVitals } from '../../play/games/UnitVitals'
import { mechPatternStamp } from '../sheet/bandStamps.model'
import { PlayDoor } from './ShelfLedger'

type Flown = { mech: Mech; readings: readonly UnitReading[] }

export type PilotCard = {
  pilot: Pilot
  /** By callsign, as everywhere a pilot is named (r8 F1). */
  name: string
  readings: readonly UnitReading[]
  /** The Mech they fly. */
  flown: Flown | undefined
  /** Their own labels (`Shared by link`). */
  labels: string | undefined
  game: { value: string; href: string } | undefined
  /** Their Play door's address; none signed out. */
  play: string | undefined
  /** The way to give them a Mech, where a write could land. */
  addMech: ReactNode
  menu: HeaderMenuItem[][]
}

/** What a Mech is: the pattern it was built from, else its chassis where its name does not say it. */
function mechFact(mech: Mech, patterns: readonly MechPattern[]): string | undefined {
  const chassis = chassisFact(mech.chassisRef)
  const pattern = mechPatternStamp(mech, id => patterns.find(p => p.id === id))?.name
  const parts = [chassis === mech.name ? undefined : chassis, pattern && `“${pattern}”`]
  return parts.filter(Boolean).join(' ') || undefined
}

function MechHalf({ mech, readings, patterns }: Flown & { patterns: readonly MechPattern[] }) {
  const fact = mechFact(mech, patterns)
  return (
    <div className="su-pilot-card__mech">
      <div className="su-pilot-card__facts">
        <p className="su-pilot-card__name">
          <InlineRef href={`/mechs/${mech.id}`}>{mech.name}</InlineRef>
        </p>
        <div className="su-pilot-card__line">
          {fact && <Text variant="note">{fact}</Text>}
          <UnitDown readings={readings} />
        </div>
        <UnitVitals readings={readings} />
      </div>
      <MechPicture photo={mech.photo} art={chassisArt(mech.chassisRef)?.url} />
    </div>
  )
}

export function PilotCards({
  cards,
  patterns,
  empty
}: {
  cards: readonly PilotCard[]
  patterns: readonly MechPattern[]
  empty: string
}) {
  return (
    <section id="shelf-pilots" aria-label={buildShelvesCopy('pilots')}>
      {cards.length === 0 && <Text variant="hint">{empty}</Text>}
      <ul className="su-pilot-cards">
        {cards.map(({ pilot, name, readings, flown, labels, game, play, addMech, menu }) => (
          <li key={pilot.id}>
            <TitledBox
              title={name}
              titleAs="h2"
              titleContent={<InlineRef href={`/pilots/${pilot.id}`}>{name}</InlineRef>}
              tone="pilot"
              body="flush"
              bodyClassName="su-pilot-card"
              chips={<UnitDown readings={readings} />}
              controls={
                menu.length > 0 && (
                  <HeaderMenu
                    variant="overflow"
                    trigger={null}
                    label={buildShelvesCopy('moreFor', { name })}
                    sections={menu}
                  />
                )
              }
            >
              <div className="su-pilot-card__pilot">
                <PilotPortrait photo={pilot.photo} classRef={pilot.classRef} />
                <div className="su-pilot-card__facts">
                  <div className="su-pilot-card__line">
                    <Text variant="note">
                      {[pilotFact(pilot), labels].filter(Boolean).join(' · ')}
                    </Text>
                  </div>
                  <UnitVitals readings={readings} />
                  {game && (
                    <Text variant="note">
                      {buildShelvesCopy('inCampaign')}{' '}
                      <InlineRef href={game.href}>{game.value}</InlineRef>
                    </Text>
                  )}
                  <div className="su-pilot-card__doors">
                    {play && <PlayDoor href={play} name={name} gameId={pilot.gameId ?? null} />}
                    <Button
                      href={`/pilots/${pilot.id}`}
                      variant="ghost"
                      size="compact"
                      aria-label={buildShelvesCopy('sheetOf', { name })}
                    >
                      {buildShelvesCopy('sheet')}
                    </Button>
                  </div>
                </div>
              </div>
              {flown ? (
                <MechHalf {...flown} patterns={patterns} />
              ) : (
                addMech && (
                  <div className="su-pilot-card__mech">
                    <CrewSlot words={buildShelvesCopy('noMechOfTheirs')}>{addMech}</CrewSlot>
                  </div>
                )
              )}
            </TitledBox>
          </li>
        ))}
      </ul>
    </section>
  )
}
