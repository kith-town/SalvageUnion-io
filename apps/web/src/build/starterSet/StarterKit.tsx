/**
 * StarterKit — `/starter`, the builder for a player who would rather not build:
 * pick a book's premade crew, take all of it or one Pilot with their Mech, and
 * say where it goes. It is a builder like the others (`WizShell`), reached from
 * the Builder's "Use the Starter Kit", and the one place the site offers
 * the premade crews (Jrvs, Dec 24).
 *
 * The templates are Leyline Press's and are never edited: finishing copies them
 * into builds of the player's own (`copyStarter`), with the links the book draws
 * between them. Each one's read-only sheet (`/starter/:kind/:id`) opens from the
 * step that picks it. Reading and picking need no account; finishing does.
 *
 * The Starter Set's whole crew can also start a Campaign, where everyone
 * arrives unassigned for its Mediator to hand out (`templates.createGame`).
 */

import { SHELF } from 'game-domain/container'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import {
  crawlerMaxSP,
  mechMaxSP,
  pilotMaxAP,
  pilotMaxHP,
  resolveChassisRef
} from 'salvageunion-reference/rules'
import { InlineRef, Stat, Text, toast, tokens } from '../../components/index'
import { useGo } from '../../components/shared/useGo'
import { resolveClass } from '../../lib/classRef'
import { failureMessage } from '../../lib/connection/useServerAction'
import { moveDestinations } from '../../lib/games/gameRoster'
import { copyStarterCrew, starterMechOf } from '../../lib/starterSet/copyStarter'
import type { StarterRoster, StarterRosterId } from '../../lib/starterSet/starterTemplates'
import {
  QUICKSTART_BOOK,
  STARTER_ROSTERS,
  STARTER_SET_ADVENTURE,
  STARTER_SET_PUBLISHER,
  starterRoster
} from '../../lib/starterSet/starterTemplates'
import { buildStarterSetCopy } from '../../messages/build-starter-set'
import { gameTabPath } from '../../play/games/gameTabs.model'
import { useGamesQuery } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { serializeContainer } from '../entityContainer/containerKey.model'
import { NewGameControl } from '../games/NewGameControl'
import { PickList } from '../wizard/PickList'
import type { PickColumn } from '../wizard/pickLedger.model'
import { SaveSignInDialog } from '../wizard/SaveSignInDialog'
import { WizBuild } from '../wizard/WizBuild'
import { WizShell } from '../wizard/WizShell'
import type { StarterDestination } from './copyStarterTo.model'
import { copyStarterTo } from './copyStarterTo.model'
import type { StarterKitSearch } from './starterKitSearch.model'
import { starterKitPath, WHOLE_CREW } from './starterKitSearch.model'

const STEPS = [
  buildStarterSetCopy('kitStepCrew'),
  buildStarterSetCopy('kitStepWho'),
  buildStarterSetCopy('kitStepWhere')
] as const

const TITLES = [
  buildStarterSetCopy('kitPickACrew'),
  buildStarterSetCopy('kitPickWho'),
  buildStarterSetCopy('kitPickWhere')
] as const

const STACK = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[16]
} satisfies CSSProperties

/** The sheets a picked row opens, on one wrapping line. */
const SHEETS = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: `${tokens.space[4]} ${tokens.space[16]}`,
  listStyle: 'none',
  margin: 0,
  padding: 0
} satisfies CSSProperties

const PLAYS: Record<StarterRosterId, string> = {
  'starter-set': STARTER_SET_ADVENTURE,
  quickstart: QUICKSTART_BOOK
}

const CREW_COLUMNS: readonly PickColumn<StarterRoster>[] = [
  {
    key: 'from',
    label: buildStarterSetCopy('kitFrom'),
    kind: 'text',
    value: crew => PLAYS[crew.id]
  },
  {
    key: 'pilots',
    label: buildStarterSetCopy('kitPilots'),
    phone: true,
    value: crew => crew.pilots.length
  },
  {
    key: 'mechs',
    label: buildStarterSetCopy('kitMechs'),
    phone: true,
    value: crew => crew.mechs.length
  },
  {
    key: 'crawler',
    label: buildStarterSetCopy('kitCrawlers'),
    phone: true,
    value: crew => crew.crawlers.length
  }
]

/** A row of the second step: one Pilot, or the whole crew (`pilot` null). */
type Who = { id: string; pilot: Pilot | null }

const WHO_COLUMNS: readonly PickColumn<Who>[] = [
  {
    key: 'class',
    label: buildStarterSetCopy('kitClass'),
    kind: 'text',
    phone: true,
    value: ({ pilot }) => (pilot === null ? '' : (resolveClass(pilot.classRef)?.name ?? ''))
  },
  {
    key: 'hp',
    label: buildStarterSetCopy('hp'),
    value: ({ pilot }) => (pilot === null ? '' : pilotMaxHP(pilot))
  },
  {
    key: 'ap',
    label: buildStarterSetCopy('ap'),
    value: ({ pilot }) => (pilot === null ? '' : pilotMaxAP(pilot))
  },
  {
    key: 'mech',
    label: buildStarterSetCopy('mech'),
    kind: 'text',
    phone: true,
    value: ({ pilot }) => (pilot === null ? '' : (starterMechOf(pilot.id)?.name ?? ''))
  }
]

function Sheets({ builds }: { builds: readonly { kind: string; id: string; name: string }[] }) {
  return (
    <ul style={SHEETS} aria-label={buildStarterSetCopy('kitReadTheSheets')}>
      {builds.map(({ kind, id, name }) => (
        <li key={id}>
          <InlineRef href={`/starter/${kind}/${id}`}>{name}</InlineRef>
        </li>
      ))}
    </ul>
  )
}

/** Every sheet a pick brings: a Pilot's and their Mech's, or the whole crew's. */
function sheetsOf(crew: StarterRoster, pilot: Pilot | null) {
  if (pilot === null)
    return [
      ...crew.pilots.map(({ id, name }) => ({ kind: 'pilot', id, name })),
      ...crew.mechs.map(({ id, name }) => ({ kind: 'mech', id, name })),
      ...crew.crawlers.map(({ id, name }) => ({ kind: 'crawler', id, name }))
    ]
  const mech = starterMechOf(pilot.id)
  return [
    { kind: 'pilot', id: pilot.id, name: pilot.name },
    ...(mech === null ? [] : [{ kind: 'mech', ...mech }])
  ]
}

/** What is picked so far, in the side half, as the other builders' builds fill in. */
function KitBuild({ crew, pilot }: { crew: StarterRoster; pilot: Pilot | null }) {
  if (pilot === null) {
    const [crawler] = crew.crawlers
    return (
      <WizBuild name={crew.name}>
        <Stat label={buildStarterSetCopy('kitPilots')} value={crew.pilots.length} />
        <Stat label={buildStarterSetCopy('kitMechs')} value={crew.mechs.length} />
        {crawler && (
          <Stat label={buildStarterSetCopy('kitCrawlerSp')} value={crawlerMaxSP(crawler)} />
        )}
      </WizBuild>
    )
  }
  const mechId = starterMechOf(pilot.id)?.id
  const mech = crew.mechs.find(m => m.id === mechId)
  return (
    <WizBuild name={pilot.name}>
      <Stat label={buildStarterSetCopy('hp')} value={pilotMaxHP(pilot)} />
      <Stat label={buildStarterSetCopy('ap')} value={pilotMaxAP(pilot)} />
      {mech && (
        <Stat
          label={buildStarterSetCopy('sp')}
          value={mechMaxSP(mech, resolveChassisRef(mech.chassisRef))}
        />
      )}
    </WizBuild>
  )
}

type StarterKitProps = {
  search: StarterKitSearch
  /** Keep the picks in the address: a step forward is a history entry of its own. */
  onSearch: (next: StarterKitSearch, replace: boolean) => void
}

export function StarterKit({ search, onSearch }: StarterKitProps) {
  const go = useGo()
  const { status, canWrite } = useSync()
  const live = status === 'live'
  const signedOut = status === 'signedOut'
  const games = useGamesQuery('games.listMine', live ? {} : 'skip')
  const [picked, setPicked] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [askSignIn, setAskSignIn] = useState(false)
  // A crew's copies take a moment: a player who has gone on by then is left where they are.
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const land = (path: string) => {
    if (here.current) go(path)
  }

  const active = (search.step ?? 1) - 1
  const crew = search.crew === undefined ? undefined : starterRoster(search.crew)
  const pilot = crew?.pilots.find(p => p.id === search.who) ?? null
  const whole = search.who === WHOLE_CREW
  const reached = crew === undefined ? 0 : search.who === undefined ? 1 : 2

  // Where it may go is where a build of its kind may be moved: a crew with a
  // crawler only to a table you run (ADR-037), a pilot to any Campaign of yours.
  const places: StarterDestination[] = moveDestinations({
    kind: whole && crew !== undefined && crew.crawlers.length > 0 ? 'crawler' : 'pilot',
    current: SHELF,
    games: games ?? []
  })
  const place = places.find(p => serializeContainer(p.container) === picked) ?? places[0]
  // "your Builder" in a sentence (glossary §2); a Campaign by its name.
  const label =
    place === undefined || place.container.kind === 'shelf'
      ? buildStarterSetCopy('yourTrainingBay')
      : place.label

  const at = (index: number) => ({ ...search, step: index + 1 })
  const missing =
    active === 0 && crew === undefined
      ? buildStarterSetCopy('kitNeedsACrew')
      : active === 1 && search.who === undefined
        ? buildStarterSetCopy('kitNeedsWho')
        : active === 2 && status === 'offline'
          ? buildStarterSetCopy('kitOffline')
          : undefined

  async function finish() {
    if (signedOut) return setAskSignIn(true)
    if (crew === undefined || place === undefined) return
    setBusy(true)
    try {
      if (pilot !== null) {
        await copyStarterTo(
          { kind: 'pilot', templateId: pilot.id, name: pilot.name },
          place,
          go,
          () => here.current
        )
        return
      }
      if (!whole) return
      const { builds } = await copyStarterCrew(place.container, crew.id)
      toast.success(buildStarterSetCopy('copiedBuildsTo', { builds, label }))
      land(place.container.kind === 'game' ? gameTabPath(place.container.gameId, 'party') : '/')
    } catch (err) {
      toast.error(failureMessage(err, buildStarterSetCopy('theCrewCouldNotBe')))
    } finally {
      setBusy(false)
    }
  }

  const who = whole ? buildStarterSetCopy('kitWholeCrew') : pilot?.name
  return (
    <>
      <WizShell
        kind="pilot"
        eyebrow={buildStarterSetCopy('starterKit')}
        steps={STEPS}
        active={active}
        reached={reached}
        onStepClick={index => onSearch(at(index), index < active)}
        picks={[crew?.name, who, active === 2 && !signedOut ? place?.label : undefined]}
        build={crew && (pilot !== null || whole) && <KitBuild crew={crew} pilot={pilot} />}
        title={TITLES[active] ?? TITLES[0]}
        nextDisabled={missing !== undefined || (active === 2 && !signedOut && !canWrite)}
        footerNote={missing}
        busy={busy}
        onBack={active === 0 ? undefined : () => onSearch(at(active - 1), true)}
        onNext={() => (active === 2 ? void finish() : onSearch(at(active + 1), false))}
        onCancel={() => go('/')}
        submitLabel={buildStarterSetCopy(pilot === null ? 'kitAddCrew' : 'kitAddPilot')}
      >
        {active === 0 && (
          <div style={STACK}>
            <Text variant="body">
              {buildStarterSetCopy('kitIntro', { publisher: STARTER_SET_PUBLISHER })}
            </Text>
            <PickList
              title={buildStarterSetCopy('kitCrews')}
              note={buildStarterSetCopy('kitChoose1')}
              rows={STARTER_ROSTERS}
              rowKey={row => row.id}
              rowName={row => row.name}
              columns={CREW_COLUMNS}
              selected={crew?.id}
              // Another crew's pilot is no pick of this one's.
              onSelect={id => onSearch({ crew: id as StarterRosterId }, true)}
            />
          </div>
        )}
        {active === 1 && crew && (
          <PickList
            title={crew.name}
            note={buildStarterSetCopy('kitChoose1')}
            rows={[
              { id: WHOLE_CREW, pilot: null },
              ...crew.pilots.map((p): Who => ({ id: p.id, pilot: p }))
            ]}
            rowKey={row => row.id}
            rowName={row => row.pilot?.name ?? buildStarterSetCopy('kitWholeCrew')}
            columns={WHO_COLUMNS}
            selected={search.who}
            onSelect={id => onSearch({ ...search, who: id }, true)}
            detail={row => (
              <div style={STACK}>
                <Text variant="note">{buildStarterSetCopy('kitReadFirst')}</Text>
                <Sheets builds={sheetsOf(crew, row.pilot)} />
              </div>
            )}
            detailAt="always"
          />
        )}
        {active === 2 && crew && place && (
          <div style={STACK}>
            <PickList
              title={buildStarterSetCopy('kitStepWhere')}
              note={buildStarterSetCopy('kitChoose1')}
              rows={places}
              rowKey={row => serializeContainer(row.container)}
              rowName={row => row.label}
              columns={[]}
              selected={serializeContainer(place.container)}
              onSelect={setPicked}
            />
            <Text variant="body">
              {pilot !== null
                ? buildStarterSetCopy('kitPilotLands', {
                    name: pilot.name,
                    mech: starterMechOf(pilot.id)?.name ?? '',
                    label
                  })
                : buildStarterSetCopy(
                    crew.id === 'quickstart' ? 'copyTheQuickstartCrewBody' : 'copyTheWholeCrewBody',
                    { label }
                  )}
            </Text>
            {/* Only the Starter Set's crew has a table waiting for it. */}
            {whole && crew.id === 'starter-set' && !signedOut && (
              <>
                <Text variant="body">{buildStarterSetCopy('kitOrACampaign')}</Text>
                <div>
                  <NewGameControl template={{ id: 'starter-set', name: STARTER_SET_ADVENTURE }} />
                </div>
              </>
            )}
          </div>
        )}
      </WizShell>
      <SaveSignInDialog
        open={askSignIn}
        onClose={() => setAskSignIn(false)}
        pick={starterKitPath(search)}
        words={buildStarterSetCopy('kitSignIn')}
      />
    </>
  )
}
