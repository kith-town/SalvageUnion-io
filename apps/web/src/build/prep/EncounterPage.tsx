/**
 * EncounterPage — `/encounters/:id`, one of the Mediator's encounters
 * (ADR-059), built ahead of the session.
 *
 * A Live Sheet as an NPC's is (hard rule R11), split as every sheet is: Denizens
 * navy, hatched as user-made, "Made by You" on it, Read | Edit and the "⋯"
 * (Delete) in its corner; on its side half how many it fields. Read is the printed encounter, its empty sections left out; Edit
 * gives the name field, the + buttons and every row's "⋯" back. Then
 *
 *  - **Opposition**: what it fields, each a Compact with its HP or SP to count down (`OpponentRow`) and a
 *    "⋯" menu (Rename…, Remove), drawn with + Add from a picker
 *    (`OppositionPicker`), the Mediator's own saved
 *    patterns included;
 *  - **Tables to hand**: the roll tables it pins (`EncounterTables`);
 *  - **Notes**: the Mediator's own, never shown to players, saved as
 *    they are typed (`AutosavedText`, r6 B2).
 *
 * Every edit is one store write (server-first, ADR-034), run one after
 * another so two quick adds both land.
 */

import type { Encounter, EncounterOpponent } from 'game-domain/schemas/encounter'
import { ENCOUNTER_MAX_NAME, ENCOUNTER_MAX_NOTES } from 'game-domain/schemas/encounter'
import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Grid, Strip, StripFigure } from '../../components/app'
import type { HeaderMenuItem } from '../../components/index'
import {
  Button,
  EmptyState,
  Field,
  HeaderMenu,
  SlabSection,
  Stack,
  Stat,
  Text,
  toast,
  tokens
} from '../../components/index'
import { NotFoundPanel } from '../../components/shared/RouteFallbacks'
import { useGo } from '../../components/shared/useGo'
import { useOwnUnits } from '../../lib/entities/entities'
import { areaTitle } from '../../lib/pageTitle'
import { reportWriteFailure } from '../../lib/runWrite'
import { useTabTitle } from '../../lib/useTabTitle'
import { buildPrepCopy } from '../../messages/build-prep'
import { buildSheetCopy } from '../../messages/build-sheet'
import { routesCopy } from '../../messages/routes'
import { KIT_PATH } from '../../play/games/prep/gamePrep.model'
import { OppositionPicker, RenameDialog } from '../../play/mediator/OppositionPicker'
import type { SavedPattern, TrayNpc } from '../../play/mediator/opposition.model'
import { newBuiltTrayNpc, newTrayNpc } from '../../play/mediator/opposition.model'
import { useEncounters, usePatterns } from '../../replica/collections'
import { useSync } from '../../replica/syncContext'
import { LiveSheet } from '../sheet/LiveSheet'
import { nameAwaitsTyping, nameTyped } from '../sheet/nameOnArrival.model'
import { SheetActionsMenu } from '../sheet/SheetActionsMenu'
import { SheetModeToggle } from '../sheet/SheetModeToggle'
import { SheetPickerModal } from '../sheet/SheetPickerModal'
import { useSheetModeStore } from '../sheet/sheetMode.model'
import { undoToast } from '../sheet/undoToast.model'
import { usePhone } from '../sheet/usePhone'
import { AutosavedText } from './AutosavedText'
import { deleteEncounterNow } from './deleteEncounter.model'
import { EncounterGameField } from './EncounterGame'
import { EncounterTables } from './EncounterTables'
import {
  duplicateOpponent,
  hasRoomFor,
  hpLeft,
  hpOf,
  hpPutBack,
  opponentAsTray,
  pinTable,
  restoredOpponent,
  unpinTable,
  withCopies,
  withHp
} from './encounter.model'
import { OpponentRow } from './OpponentRow'
import { useEncounterGame } from './useEncounterGame'
import { useHpCounts } from './useHpCounts'

const LIST = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8],
  listStyle: 'none',
  margin: 0,
  padding: 0
} satisfies CSSProperties

const ROW = { alignItems: 'start' } satisfies CSSProperties

const ENCOUNTER_PAGES = ['sheet'] as const

/** The sheet body, as an NPC's: its sections a column apart. */
const SHEET = {
  containerType: 'inline-size',
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[24]
} satisfies CSSProperties

const WORDS = { margin: 0, whiteSpace: 'pre-line' } satisfies CSSProperties

/** What was written, as it was typed; its section's heading names it. */
function Words({ text }: { text: string }) {
  return (
    <Text variant="body" style={WORDS}>
      {text}
    </Text>
  )
}

/** The page, or why there is none: the encounter is the owner's alone, so absent is not found. */
export function EncounterPage({ id }: { id: string }) {
  const encounter = useEncounters(s => s.encounters.find(e => e.id === id) ?? null)
  if (encounter === null) {
    return (
      <NotFoundPanel
        tone="adversary"
        title={buildPrepCopy('notFound')}
        message={buildPrepCopy('notFoundBody')}
        back={{ href: KIT_PATH, label: buildPrepCopy('backToTheTrainingBay') }}
      />
    )
  }
  return <EncounterBody encounter={encounter} />
}

function EncounterBody({ encounter }: { encounter: Encounter }) {
  // The tab names the encounter, in NPCs & Encounters (MD-02); the route's head cannot.
  useTabTitle(areaTitle(routesCopy('mediatorsKit'), encounter.name || routesCopy('encounter')))
  const { canWrite: connected } = useSync()
  // Read until Edit is pressed, as on every sheet (R11); only each opponent's HP writes in Read.
  const mode = useSheetModeStore()
  const canWrite = connected && mode.editing
  const go = useGo()
  // Just made: its name opens selected, so typing replaces "New encounter" (r8 C2, MD8-10).
  const [typeName] = useState(() => canWrite && nameAwaitsTyping(encounter.id))
  useEffect(() => {
    if (typeName) nameTyped(encounter.id)
  }, [typeName, encounter.id])
  const patterns = usePatterns(s => s.mechPatterns)
  const ownNpcs = useOwnUnits('npc')
  const [picking, setPicking] = useState(false)
  const [renaming, setRenaming] = useState<TrayNpc | null>(null)
  // Writes go one after another, each from the store's latest copy, so two
  // quick adds do not both start from the same opposition and drop one.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const write = (change: (current: Encounter) => Partial<Encounter>) => {
    const next = queue.current.then(async () => {
      const current = useEncounters.getState().get(encounter.id)
      if (current === null) return
      await useEncounters.getState().update(encounter.id, change(current))
    })
    queue.current = next.catch(reportWriteFailure)
    return next
  }
  // A write nothing waits on: the queue above tells its refusal, once, so the
  // rejection stops here rather than escaping as an unhandled one.
  const fire = (change: (current: Encounter) => Partial<Encounter>) => {
    write(change).catch(() => undefined)
  }

  const { counting, count, latest } = useHpCounts(encounter.id, write)
  const shown = withHp(encounter.opposition, counting)

  // The picker fields the Mediator's own saved patterns: an encounter is on
  // their shelf, in no Game whose crew could have shared one.
  const saved: SavedPattern[] = patterns.map(p => ({
    id: p.id,
    name: p.name,
    chassisRef: p.chassisRef,
    systems: p.systems,
    modules: p.modules,
    madeBy: 'You'
  }))
  const fielded = encounter.opposition.map(opponentAsTray)

  // At once, as every edit here is, with the way back (MD2-20): Undo puts it
  // where it stood, unless it is back already.
  const remove = (opponent: EncounterOpponent) => {
    const at = encounter.opposition.findIndex(o => o.id === opponent.id)
    // With the HP its row shows, saved yet or not.
    const removed = latest().find(o => o.id === opponent.id) ?? opponent
    fire(current => ({
      opposition: current.opposition.filter(o => o.id !== opponent.id)
    }))
    undoToast(
      buildPrepCopy('removedOpponent', { name: opponent.name }),
      () => fire(current => ({ opposition: restoredOpponent(current, removed, at) })),
      encounter.id
    )
  }

  const opponentMenu = (opponent: EncounterOpponent): HeaderMenuItem[][] => {
    if (!canWrite) return []
    return [
      [
        {
          id: 'rename',
          label: 'Rename…',
          onSelect: () => setRenaming(opponentAsTray(opponent))
        },
        {
          id: 'copy',
          label: buildPrepCopy('makeACopy'),
          onSelect: hasRoomFor(encounter)
            ? () =>
                fire(current => ({
                  opposition: duplicateOpponent(current, opponent.id, crypto.randomUUID())
                }))
            : undefined
        },
        { id: 'remove', label: 'Remove', onSelect: () => remove(opponent) }
      ]
    ]
  }

  const opponentRow = (opponent: EncounterOpponent) => (
    <OpponentRow
      opponent={withHp([opponent], counting)[0] ?? opponent}
      onHp={connected ? hp => count({ [opponent.id]: hp }) : undefined}
      menu={
        canWrite ? (
          <HeaderMenu
            variant="overflow"
            trigger={null}
            label={buildPrepCopy('moreFor', { name: opponent.name })}
            sections={opponentMenu(opponent)}
          />
        ) : undefined
      }
    />
  )

  // Anyone counted down, back to full for the next fight, with the way back.
  const worn = shown.filter(o => hpOf(o) < o.maxHp)
  const allToFull = () => {
    const had = hpLeft(worn)
    count(Object.fromEntries(worn.map(o => [o.id, o.maxHp])))
    undoToast(buildPrepCopy('allBackToFull'), () => count(hpPutBack(latest(), had)), encounter.id)
  }

  const inGame = useEncounterGame(encounter, connected)
  const phone = usePhone()
  // Where it is kept: its Game's Prep, else NPCs & Encounters.
  const home = inGame
    ? { href: inGame.href, label: buildPrepCopy('gamePrep') }
    : { href: KIT_PATH, label: buildPrepCopy('mediatorsKit') }
  // Beside a name in one column there is room for Edit and the ⋯: it is the ⋯'s first line.
  const wayBack = (
    <Button
      href={home.href}
      back
      variant={phone ? 'ghost' : 'ink'}
      size={phone ? 'full' : 'compact'}
    >
      {home.label}
    </Button>
  )

  // At once: its notice's Undo is the way back (`deleteEncounterNow`). In its
  // turn: a save still on its way would otherwise land after it and put the row back.
  const deleteEncounter = () => {
    queue.current = queue.current
      .then(() => deleteEncounterNow(encounter.id))
      .then(() => go(home.href), reportWriteFailure)
  }

  return (
    <>
      <LiveSheet
        variant="encounter"
        pages={ENCOUNTER_PAGES}
        name={encounter.name}
        userMade={{ madeBy: buildPrepCopy('you') }}
        band={
          connected
            ? {
                actions: (
                  <>
                    {/* The way back to where it is kept: its Game's Prep, else the Kit. */}
                    {!phone && wayBack}
                    <SheetModeToggle mode={mode} />
                  </>
                ),
                game: inGame
              }
            : undefined
        }
        actions={
          connected ? (
            <SheetActionsMenu>
              {phone && wayBack}
              <Button
                variant="ghost"
                onClick={deleteEncounter}
                aria-label={buildPrepCopy('deleteNamed', { name: encounter.name })}
              >
                {buildPrepCopy('delete')}
              </Button>
            </SheetActionsMenu>
          ) : undefined
        }
        renderBody={() => (
          <section aria-label={encounter.name} className="su-sheet-section" style={SHEET}>
            <Strip
              label={buildSheetCopy('unitVitals', { name: encounter.name })}
              vitals={[]}
              cells={
                <>
                  <StripFigure
                    label={buildPrepCopy('opposition')}
                    name={buildPrepCopy('opposition')}
                    value={encounter.opposition.length}
                  />
                  <StripFigure
                    label={buildPrepCopy('tablesToHand')}
                    name={buildPrepCopy('tablesToHand')}
                    value={encounter.tables.length}
                  />
                </>
              }
            />
            {canWrite && (
              <Field
                label={buildPrepCopy('name')}
                formLabel
                value={encounter.name}
                onSave={next => {
                  const name = next.trim()
                  if (name === '') {
                    toast.error(buildPrepCopy('needsAName'))
                    return
                  }
                  fire(() => ({ name }))
                }}
                startEditing={typeName}
                maxLength={ENCOUNTER_MAX_NAME}
              />
            )}
            {canWrite && (
              <EncounterGameField
                encounter={encounter}
                onChange={gameId => fire(() => ({ gameId, order: undefined }))}
              />
            )}
            <Grid min="20rem" gap={32} style={ROW}>
              <Stack gap={24}>
                {(canWrite || encounter.opposition.length > 0) && (
                  <SlabSection
                    as="h2"
                    id="encounter-opposition"
                    title={buildPrepCopy('opposition')}
                    {...(encounter.opposition.length > 0
                      ? { count: String(encounter.opposition.length) }
                      : {})}
                    lined
                    actions={
                      <>
                        {connected && worn.length > 0 && (
                          <Button size="mini" onClick={allToFull}>
                            {buildPrepCopy('allToFull')}
                          </Button>
                        )}
                        {canWrite && (
                          <Button
                            size="mini"
                            disabled={!hasRoomFor(encounter)}
                            aria-label={buildPrepCopy('addOppositionFromTheReference')}
                            onClick={() => setPicking(true)}
                          >
                            {buildPrepCopy('add')}
                          </Button>
                        )}
                      </>
                    }
                  >
                    {encounter.opposition.length === 0 ? (
                      <EmptyState variant="inline" body={buildPrepCopy('noOpposition')} />
                    ) : (
                      <ul style={LIST} aria-label={buildPrepCopy('opposition')}>
                        {encounter.opposition.map(opponent => (
                          <li key={opponent.id}>{opponentRow(opponent)}</li>
                        ))}
                      </ul>
                    )}
                  </SlabSection>
                )}
                {(canWrite || encounter.tables.length > 0) && (
                  <EncounterTables
                    tables={encounter.tables}
                    canWrite={canWrite}
                    onPin={name => fire(current => ({ tables: pinTable(current.tables, name) }))}
                    onUnpin={name =>
                      fire(current => ({ tables: unpinTable(current.tables, name) }))
                    }
                  />
                )}
              </Stack>
              <Stack gap={24}>
                {(canWrite || encounter.notes.trim() !== '') && (
                  <SlabSection
                    as="h2"
                    id="encounter-notes"
                    title={buildPrepCopy('notes')}
                    lined
                    actions={<Stat label={buildPrepCopy('onlyYou')} size="compact" />}
                  >
                    {/* Saved as typed, as the Game's notes in Prep are (r6 B2). */}
                    {canWrite ? (
                      <AutosavedText
                        label={buildPrepCopy('yourNotes')}
                        value={encounter.notes}
                        max={ENCOUNTER_MAX_NOTES}
                        onSave={notes => write(() => ({ notes }))}
                      />
                    ) : (
                      <Words text={encounter.notes} />
                    )}
                  </SlabSection>
                )}
              </Stack>
            </Grid>
          </section>
        )}
      />
      <SheetPickerModal
        open={picking}
        onClose={() => setPicking(false)}
        title={buildPrepCopy('addOppositionFromTheReference')}
        floating
      >
        <OppositionPicker
          npcs={fielded}
          saved={saved}
          yours={ownNpcs}
          // Each + is one more, numbered in place, however many are in (r8 B11).
          onAddBuilt={(npc, name) =>
            void write(current => ({
              opposition: withCopies(current.opposition, 1, names =>
                newBuiltTrayNpc(npc, names, new Date().toISOString(), name)
              )
            })).catch(() => undefined)
          }
          onAdd={(schema, entity, draw) =>
            void write(current => ({
              opposition: withCopies(current.opposition, 1, names =>
                newTrayNpc(schema, entity, names, new Date().toISOString(), draw)
              )
            })).catch(() => undefined)
          }
        />
      </SheetPickerModal>
      <RenameDialog
        key={renaming?.id ?? ''}
        npc={renaming}
        onClose={() => setRenaming(null)}
        onRename={(npc, name) =>
          write(current => ({
            opposition: current.opposition.map(o => (o.id === npc.id ? { ...o, name } : o))
          }))
        }
      />
    </>
  )
}
