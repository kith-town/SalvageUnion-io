/**
 * GamePrep — a Game's Prep, a tab of its page (ADR-067 §3-4): the one
 * home for what its Mediator prepares for this Game. Its encounters in the
 * order they are planned, the NPCs designed for it, the Game's notes and its
 * sessions.
 *
 * Encounters and NPCs are still the Mediator's own records (their Kit lists
 * them across every Game, ADR-059); this page shows the ones marked for this
 * Game and is where they are ordered. The plan (`GamePlanSections`) is kept
 * in the Game's room. It is the table runner's
 * tab: nobody else has it (`GameHub`).
 */

import { gamePath } from 'game-domain/entityKinds'
import type { Encounter } from 'game-domain/schemas/encounter'
import type { Npc } from 'game-domain/schemas/npc'
import type { CSSProperties } from 'react'
import { useId, useState } from 'react'
import { blankEncounter, encounterHref } from '../../../build/prep/encounter.model'
import { inEdit } from '../../../build/prep/useOpenInEdit'
import { typeNameOnArrival } from '../../../build/sheet/nameOnArrival.model'
import { undoToast } from '../../../build/sheet/undoToast.model'
import type { HeaderMenuItem } from '../../../components/index'
import {
  Button,
  Field,
  HeaderMenu,
  InlineRef,
  Select,
  SlabSection,
  Text,
  tokens
} from '../../../components/index'
import { useConfirm } from '../../../components/shared/useConfirm'
import { useGo } from '../../../components/shared/useGo'
import { curlyQuotes } from '../../../lib/curlyQuotes'
import { useHydrateEntities, useOwnUnits } from '../../../lib/entities'
import { useHydrateOnMount } from '../../../lib/entities/useHydrateEntities'
import { runWrite } from '../../../lib/runWrite'
import { npcReading } from '../../../lib/shelves/shelfItems'
import { buildShelvesCopy } from '../../../messages/build-shelves'
import { playGamesCopy } from '../../../messages/play-games'
import { useEncounters } from '../../../replica/collections'
import { useSync } from '../../../replica/syncContext'
import { npcOnWiki, wikiDraftsOf, wikiSearch } from '../gameWiki.model'
import { GamePlanSections } from './GamePlanSections'
import { gameEncounters, lastOrder, looseEncounters, moveEncounter } from './gamePrep.model'

const { space } = tokens

const TAKE_IN = {
  alignItems: 'end',
  display: 'flex',
  flexWrap: 'wrap',
  gap: space[8]
} satisfies CSSProperties
const TAKE_IN_FIELD = { flex: '1 1 12rem', minWidth: 0 } satisfies CSSProperties

/** An encounter in a few quiet words: what is in it so far. */
function encounterFacts({ opposition, tables }: Encounter): string {
  const against =
    opposition.length === 0
      ? playGamesCopy('noOppositionYet')
      : playGamesCopy('oppositionOf', { count: opposition.length })
  if (tables.length === 0) return against
  const pinned =
    tables.length === 1
      ? playGamesCopy('oneTable')
      : playGamesCopy('tablesOf', { count: tables.length })
  return `${against} · ${pinned}`
}

function npcFacts(npc: Npc): string {
  const { label, value } = npcReading(npc)
  return [npc.position, `${label} ${value}`].filter(Boolean).join(' · ')
}

type PrepRow = {
  id: string
  name: string
  href: string
  facts: string
  menu?: HeaderMenuItem[][]
}

/** What is prepared, a line each: its name, and at the line's end what it is. */
function PrepRows({ label, rows }: { label: string; rows: readonly PrepRow[] }) {
  return (
    <ul className="su-prep-rows" aria-label={label}>
      {rows.map(row => (
        <li key={row.id}>
          <span className="su-prep-rows__name">
            <InlineRef href={row.href}>{curlyQuotes(row.name)}</InlineRef>
          </span>
          <span className="su-prep-rows__facts">{row.facts}</span>
          {row.menu && (
            <HeaderMenu
              variant="overflow"
              size="compact"
              trigger={null}
              label={buildShelvesCopy('moreFor', { name: row.name })}
              sections={row.menu}
            />
          )}
        </li>
      ))}
    </ul>
  )
}

export function GamePrep({ gameId, hasWiki = false }: { gameId: string; hasWiki?: boolean }) {
  const id = useId()
  const { canWrite } = useSync()
  const { confirm, dialog } = useConfirm()
  const go = useGo()
  useHydrateEntities(['npc'])
  const hydrated = useHydrateOnMount(() => useEncounters.getState().hydrate())
  const all = useEncounters(s => s.encounters)
  const inGame = gameEncounters(all, gameId)
  const loose = looseEncounters(all)
  const npcs = useOwnUnits('npc').filter(n => n.gameId === gameId)
  const [taking, setTaking] = useState('')
  const chosen = loose.find(e => e.id === taking) ?? loose[0]

  const update = (encounterId: string, patch: Partial<Encounter>) =>
    useEncounters.getState().update(encounterId, patch)
  const writable = (run: () => void): (() => void) | undefined => (canWrite ? run : undefined)

  async function newEncounter() {
    const created = await useEncounters
      .getState()
      .create({ ...blankEncounter(), gameId, order: lastOrder(inGame) })
    // A blank encounter has nothing to read: it opens in Edit, its name selected (r8 C2).
    typeNameOnArrival(created.id)
    go(encounterHref(created.id))
  }

  /** Move one a place: every encounter whose place changed is written. */
  const move = (encounterId: string, by: -1 | 1) =>
    runWrite(async () => {
      for (const { id: moved, order } of moveEncounter(inGame, encounterId, by)) {
        await update(moved, { order })
      }
    })

  function menu(encounter: Encounter, at: number): HeaderMenuItem[][] {
    return [
      [
        { id: 'open', label: 'Open', onSelect: () => go(inEdit(encounterHref(encounter.id))) },
        {
          id: 'up',
          label: playGamesCopy('moveUp'),
          onSelect: at > 0 ? writable(() => move(encounter.id, -1)) : undefined
        },
        {
          id: 'down',
          label: playGamesCopy('moveDown'),
          onSelect: at < inGame.length - 1 ? writable(() => move(encounter.id, 1)) : undefined
        }
      ],
      [
        {
          id: 'out',
          label: playGamesCopy('takeOutOfThisGame'),
          onSelect: writable(() =>
            runWrite(async () => {
              const { gameId: was, order } = encounter
              await update(encounter.id, { gameId: undefined, order: undefined })
              // At once, as every prep edit is, with the way back (MD2-20).
              undoToast(
                playGamesCopy('tookOutOfThisGame', { name: encounter.name }),
                () => runWrite(() => update(encounter.id, { gameId: was, order })),
                encounter.id
              )
            })
          )
        }
      ]
    ]
  }

  /** An NPC's page on the campaign's wiki, filled in and hidden until its Mediator saves it. */
  const npcMenu = (npc: Npc): HeaderMenuItem[][] => [
    [
      {
        id: 'wiki',
        label: playGamesCopy('addToWiki'),
        onSelect: () =>
          runWrite(async () => {
            const { startWikiPage } = await import('kithtown/kith/ui/wiki')
            const view = startWikiPage(wikiDraftsOf(gameId), npcOnWiki(npc))
            go(gamePath(gameId), wikiSearch(view))
          })
      }
    ]
  ]

  return (
    <>
      <SlabSection
        as="h2"
        id="prep-encounters"
        title={playGamesCopy('encounters')}
        lined
        actions={
          canWrite ? (
            <Button variant="default" size="compact" onClick={() => runWrite(newEncounter)}>
              {playGamesCopy('newEncounterForThisGame')}
            </Button>
          ) : undefined
        }
      >
        {inGame.length > 0 ? (
          <PrepRows
            label={playGamesCopy('encounters')}
            rows={inGame.map((e, at) => ({
              id: e.id,
              name: e.name,
              // From Prep it opens in Edit (r7 C13).
              href: inEdit(encounterHref(e.id)),
              facts: encounterFacts(e),
              menu: menu(e, at)
            }))}
          />
        ) : (
          hydrated && <Text variant="note">{playGamesCopy('noEncountersForThisGame')}</Text>
        )}
      </SlabSection>
      {canWrite && chosen !== undefined && (
        <div style={TAKE_IN}>
          <div style={TAKE_IN_FIELD}>
            <Field label={playGamesCopy('fromYourKit')} htmlFor={`${id}-take`}>
              <Select id={`${id}-take`} value={chosen.id} onChange={e => setTaking(e.target.value)}>
                {loose.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button
            size="compact"
            onClick={() =>
              runWrite(async () => {
                await update(chosen.id, { gameId, order: lastOrder(inGame) })
                setTaking('')
              })
            }
          >
            {playGamesCopy('addToThisGame')}
          </Button>
        </div>
      )}
      <SlabSection
        as="h2"
        id="prep-npcs"
        title={playGamesCopy('npcs')}
        lined
        actions={
          <Button
            href={`/npcs/new?game=${encodeURIComponent(gameId)}`}
            variant="default"
            size="compact"
          >
            {playGamesCopy('designAnNpc')}
          </Button>
        }
      >
        {npcs.length > 0 ? (
          <PrepRows
            label={playGamesCopy('npcs')}
            rows={npcs.map(n => ({
              id: n.id,
              name: n.name,
              href: inEdit(`/npcs/${n.id}`),
              facts: npcFacts(n),
              ...(hasWiki ? { menu: npcMenu(n) } : {})
            }))}
          />
        ) : (
          <Text variant="note">{playGamesCopy('noNpcsForThisGame')}</Text>
        )}
      </SlabSection>
      {/* The plan: the Campaign's notes and its session plans. */}
      <GamePlanSections gameId={gameId} canWrite={canWrite} confirm={confirm} />
      {dialog}
    </>
  )
}
