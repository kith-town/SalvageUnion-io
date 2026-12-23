/**
 * PlayDowntimeEquipment: the Downtime step "Obtain Pilot Equipment" with its
 * press (play.md §6). It says how many pieces the crawler's Armoury gives, and
 * up to which Tech Level (Core Book p.225, p.228); the press opens the pilot's
 * Manage Equipment at that level (`PlayDowntimeColumn`). A Damaged Armoury gives none: said on the
 * line, never a gate, since the table rules it.
 */

import { crawlerTechLevelOf } from 'game-domain/crawlerLevel'
import type { Crawler } from 'game-domain/schemas/crawler'
import { Button } from '../components/index'
import { bayGate } from '../lib/rules/crawlerEconomy'
import { playDowntimeCopy } from '../messages/play-downtime'

const ARMOURY = 'armoury'

/** The Crawler type whose Grizzled Veteran lets each Pilot take two (p.216). */
const GRIZZLED_VETERAN_TYPE = 'battle'

function armouryLine(crawler: Crawler): string {
  const { present, damaged } = bayGate(crawler, ARMOURY)
  if (!present) return playDowntimeCopy('armouryMissing', { crawler: crawler.name })
  if (damaged) return playDowntimeCopy('armouryDamaged')
  return playDowntimeCopy(
    crawler.type === GRIZZLED_VETERAN_TYPE ? 'equipmentTwo' : 'equipmentOne',
    {
      tl: crawlerTechLevelOf(crawler)
    }
  )
}

export function PlayDowntimeEquipment({
  crawler,
  onChoose,
  canWrite
}: {
  crawler: Crawler
  /** Opens the picker, which the Downtime column holds: a move to the next step never closes it. */
  onChoose: () => void
  canWrite: boolean
}) {
  return (
    <div className="su-play-resolve">
      <p className="su-play-resolve__note">{armouryLine(crawler)}</p>
      <div>
        <Button size="compact" disabled={!canWrite} onClick={onChoose}>
          {playDowntimeCopy('chooseEquipment')}
        </Button>
      </div>
    </div>
  )
}
