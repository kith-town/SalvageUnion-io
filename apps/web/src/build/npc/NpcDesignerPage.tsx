/**
 * NpcDesignerPage — `/npcs/new`, the one NPC designer with two modes
 * (`docs/architecture/npc-builder.md`).
 *
 * "Any NPC | Crawler crew" is a tab row on the band (`?view=any|crew`):
 *
 *  - **Any NPC** on the Denizens navy band — five steps from a
 *    reference template or a blank start (`AnyNpcDesigner`).
 *  - **Crawler crew** on the crawler band — a crawler's type and
 *    bay slots, designed and assigned (`CrewBoard`, `&crawler=&slot=`).
 *
 * Both bands are solid: the designer is a tool, and the hatched user-made
 * band belongs to an NPC's own page (D9). The selected tab is ink, never
 * rust; rust is only for the do-buttons (Next, Save and assign, Roll).
 *
 * Router-agnostic, as `NewEntityScreen` is: the route maps every change onto
 * the URL. Signed out, `NewEntityScreen` shows the sign-in panel instead.
 */

import type { NpcTemplateRef } from 'game-domain/schemas/npc'
import { Tab, TabList, TabPanel, Tabs } from '../../components/app'
import { ChapterBand, tokens } from '../../components/index'
import { useMe } from '../../lib/account/accountApi'
import { resolveCrawlerType } from '../../lib/crawlerRefs'
import { npcCopy } from '../../messages/build-npc'
import { isSignedIn } from '../../replica/sync'
import { useSync } from '../../replica/syncContext'
import { useUnits } from '../../replica/units'
import { AnyNpcDesigner } from './AnyNpcDesigner'
import { CrewBoard } from './CrewBoard'
import { EYEBROW, EYEBROW_LABEL, PAGE } from './npcStyles.model'

export type NpcDesignerView = 'any' | 'crew'

type NpcDesignerPageProps = {
  view: NpcDesignerView
  /** `&crawler=<id>` (crew view). */
  crawlerId: string | undefined
  /** `&slot=<bayRef|type>` (crew view). */
  slot: string | undefined
  onViewChange: (view: NpcDesignerView) => void
  onCrewSelect: (next: { crawler?: string | undefined; slot?: string | undefined }) => void
  /** An Any NPC design was saved — go to its sheet. */
  onCreated: (npcId: string) => void
  onCancel: () => void
  /** `&from=<schema>:<slug>` (any view): the denizen to design from. */
  from?: NpcTemplateRef
  /** `&game=<id>` (any view): the Game the NPC is designed for, from its Prep. */
  gameId?: string | undefined
}

export function NpcDesignerPage({
  view,
  crawlerId,
  slot,
  onViewChange,
  onCrewSelect,
  onCreated,
  onCancel,
  from,
  gameId
}: NpcDesignerPageProps) {
  const { status } = useSync()
  const signedIn = isSignedIn(status)
  const me = useMe(signedIn)
  const madeBy = me?.displayName ?? 'you'
  const crawler = useUnits(s => (crawlerId ? s.get('crawler', crawlerId) : null))
  const typeName = crawler?.type ? resolveCrawlerType(crawler.type)?.name : undefined

  const crew = view === 'crew'
  const eyebrow = crew
    ? [crawler?.name ?? npcCopy('unionCrawler'), typeName ? `${typeName} type` : null, 'Crew']
        .filter(Boolean)
        .join(' · ')
    : npcCopy('denizensNewNpc')

  return (
    <main style={PAGE}>
      <Tabs value={view} onValueChange={onViewChange}>
        <ChapterBand
          tone={crew ? 'crawler' : 'adversary'}
          // Any NPC is a wizard, whose step title is the page's h1 (WizShell).
          as={crew ? 'h1' : 'p'}
          // The crawler pink behind paper text needs the deeper crawlerBand. Passed here,
          // not set in ChapterBand, so every other crawler band keeps its tone.
          fill={crew ? tokens.color.crawlerBand : undefined}
          measure="80rem"
          eyebrow={
            <p className={EYEBROW_LABEL} style={EYEBROW}>
              {eyebrow}
            </p>
          }
          aside={
            <TabList label={npcCopy('whatToDesign')}>
              <Tab value="any">{npcCopy('anyNpc')}</Tab>
              <Tab value="crew">{npcCopy('crawlerCrew')}</Tab>
            </TabList>
          }
        >
          {crew ? npcCopy('crawlerCrew') : npcCopy('designAnNpc')}
        </ChapterBand>
        <TabPanel value="any">
          <AnyNpcDesigner
            madeBy={madeBy}
            onCreated={onCreated}
            onCancel={onCancel}
            startFrom={from}
            gameId={gameId}
          />
        </TabPanel>
        <TabPanel value="crew">
          <CrewBoard crawlerId={crawlerId} slot={slot} madeBy={madeBy} onSelect={onCrewSelect} />
        </TabPanel>
      </Tabs>
    </main>
  )
}
