/**
 * NpcSheet — a built NPC's own page, `/npcs/:id` (ADR-044;
 * `docs/architecture/npc-builder.md` §4.2), on the shell every Live Sheet
 * shares (hard rule R11): `LiveSheet`'s split view, Read | Edit and the
 * corner actions (Share, then Move, Make a copy and Delete under "⋯").
 *
 * - The band names it once (the sheet's one h1), hatched as a full user-made
 *   page (ruleset §3.9). The side half has its portrait, what it was built from,
 *   its Campaign, "Made by [maker]" and the HOMEBREW stamp, and its HP (`Strip`).
 * - The page: its identity lines (`NpcLines`: role, keepsake, motto, detail,
 *   facts; its name a field in Edit) and its traits.
 * - Its actions as cards with their rules (`RuleCards`), as every sheet's
 *   things are.
 * - Down at 0 HP is the one unit-out treatment.
 *
 * Read is the printed sheet: an empty line is left out, and only its HP
 * writes, as on a Pilot's (each change said with Undo); Edit gives the
 * fields and the photo control back, and its
 * stats and actions (`NpcSheetDesign`, r6 B12): one Edit edits everything.
 * "⋯" holds "Redesign from a template", the designer on this NPC
 * (`NpcRedesignPage`). A crewmate's
 * NPC, read live from the Game's listing, and a shared one at `/p/npc/:id`
 * render read-only with no toggle, and say why.
 */

import type { Npc } from 'game-domain/schemas/npc'
import type { CrewSlot } from 'game-domain/schemas/softLink'
import type { CSSProperties } from 'react'
import { lazy, Suspense, useState } from 'react'
import { toEntityModel } from 'salvageunion-reference'
import { STRIP_ART, Strip } from '../../components/app'
import type { LedgerColumn, LedgerRow } from '../../components/index'
import {
  Button,
  EmptyState,
  InlineRef,
  Skeleton,
  Tags,
  toast,
  tokens,
  traitTags
} from '../../components/index'
import { EntityPhoto } from '../../components/shared/EntityPhoto'
import type { Confirm } from '../../components/shared/useConfirm'
import { changeUndoToast } from '../../lib/changeUndoToast'
import { copyBeside, namesOn } from '../../lib/copyEntity'
import { curlyQuotes } from '../../lib/curlyQuotes'
import { ROW_ACTION_COPY } from '../../lib/games/rowActionCopy'
import type { NpcView } from '../../lib/npcs/npcModel'
import {
  isNpcDown,
  isRedesignable,
  npcAsReferenceEntity,
  npcCurrentHP,
  npcDesignHref,
  resolveNpcAction,
  slotPhrase
} from '../../lib/npcs/npcModel'
import { npcTemplateArt } from '../../lib/photos/defaultArt'
import { runWrite } from '../../lib/runWrite'
import { npcCopy } from '../../messages/build-npc'
import { buildSheetCopy } from '../../messages/build-sheet'
import { KIT_PATH } from '../../play/games/prep/gamePrep.model'
import { useEncounters } from '../../replica/collections'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import { isSignedIn } from '../../replica/sync'
import { useSync } from '../../replica/syncContext'
import { useUnits } from '../../replica/units'
import { Cost } from '../dash/Cost'
import { Dash, DashColumn } from '../dash/Dash'
import { RowRules } from '../dash/RowRules'
import { RuleCards } from '../dash/RuleCards'
import { MoveToContainerControl } from '../entityContainer/MoveToContainerControl'
import { deleteUnitNow, undoesDelete } from '../mech/deleteMech.model'
import { encountersFielding } from '../prep/encounter.model'
import { useEncounterGame } from '../prep/useEncounterGame'
import { ShareStatusDialog } from '../sharing/ShareStatusDialog'
import { npcStamp } from '../sheet/bandStamps.model'
import { LiveSheet } from '../sheet/LiveSheet'
import { NpcLines } from '../sheet/NpcLines'
import { usePrinting } from '../sheet/printing.model'
import { SheetActionsMenu } from '../sheet/SheetActionsMenu'
import { SheetModeToggle } from '../sheet/SheetModeToggle'
import { useSheetMode } from '../sheet/sheetMode.model'
import { SHEET_VITALS } from '../sheet/sheetVitals.model'
import { usePhone } from '../sheet/usePhone'
import { NOTE } from './npcStyles.model'
import { deleteNpcDesign } from './redesign.model'

// Edit's stat block: only an Edit press loads the designer's fields.
const NpcSheetDesign = lazy(() =>
  import('./NpcSheetDesign').then(m => ({ default: m.NpcSheetDesign }))
)

/** Where the NPC crews, when it does. */
export type NpcCrewing = {
  crawlerId: string
  crawlerName: string
  slot: CrewSlot
}

type NpcSheetProps = {
  npc: Npc
  /** "Made by [madeBy]". */
  madeBy: string
  /** A crewmate's or a shared NPC: no toggle, no edit, move or delete. */
  readOnly: boolean
  /** The crawler slot it fills, if any. */
  crewing?: NpcCrewing
  /** Opens the shared confirm the move and the delete go through. */
  confirm?: Confirm
  /** After the delete lands — where to go is the route's call. */
  onDeleted?: () => void
  /** Open a copy this page just made (its toast's "Open the copy"). */
  onOpenCopy?: (npcId: string) => void
  /**
   * Why a read-only page cannot be changed, as a note atop it (a shared NPC);
   * a crewmate's reads it on the crew sheet's banner instead (`CrewSheetBanner`).
   */
  readOnlyNote?: string
}

const ACTION_COLUMNS: readonly LedgerColumn[] = [{ key: 'cost', label: npcCopy('cost') }]

const NPC_PAGES = ['sheet'] as const

const SHEET = {
  containerType: 'inline-size',
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[24]
} satisfies CSSProperties

/** How long the copy's toast stays: long enough to reach for "Open the copy". */
const COPY_TOAST_MS = 20_000

const ACTIONS = {
  alignItems: 'center',
  display: 'flex',
  gap: tokens.space[8]
} satisfies CSSProperties

export function NpcSheet({
  npc,
  madeBy,
  readOnly: readOnlyProp,
  crewing,
  confirm,
  onDeleted,
  onOpenCopy,
  readOnlyNote
}: NpcSheetProps) {
  const [shareOpen, setShareOpen] = useState(false)
  // "Add an action" opens Edit on the actions, not at the top of its fields.
  const [adding, setAdding] = useState(false)
  const { canWrite, status } = useSync()
  const sheetMode = useSheetMode()
  const view: NpcView = npc
  // As on every sheet (`Sheet.tsx`): Read until Edit is pressed, and nothing
  // writes while the server of record cannot be reached.
  const writesBlocked = !canWrite && status !== 'syncing'
  // Paper is always the Read view (r4 E9).
  const printing = usePrinting()
  const editing = !printing && (sheetMode === null || sheetMode.editing)
  const writes = !readOnlyProp && !writesBlocked && !printing
  const editable = writes && editing

  function patch(fields: Partial<Npc>) {
    runWrite(() => useUnits.getState().update('npc', npc.id, fields, LIVE_SHEET_MANUAL))
  }

  /** Make a copy: a new, separate NPC (glossary 5), in the Game this one is in (MD3-12). */
  function copy() {
    runWrite(async () => {
      const taken = namesOn(useUnits.getState().list('npc'))
      const created = await useUnits
        .getState()
        .create('npc', copyBeside(npc, npc.name, taken) as never)
      toast.success(npcCopy('madeACopy', { name: npc.name }), {
        // With the way to the copy it stays as a toast with an action does (K5).
        ...(onOpenCopy
          ? { action: { label: npcCopy('openTheCopy'), onClick: () => onOpenCopy(created.id) } }
          : { duration: COPY_TOAST_MS })
      })
    })
  }

  /**
   * Delete: at once, its notice's Undo the way back, when nothing else holds
   * the NPC (`undoesDelete`); else it asks once, naming the encounters and
   * the crew it leaves with it (MD3-08), which no Undo could put back.
   */
  async function remove() {
    // A list that will not load names none; the delete still clears what it finds.
    await useEncounters
      .getState()
      .hydrate()
      .catch(() => undefined)
    const fielding = encountersFielding(useEncounters.getState().encounters, npc.id)
    if (!crewing && undoesDelete('npc', npc, fielding.length > 0)) {
      runWrite(() => deleteUnitNow('npc', npc.id), onDeleted)
      return
    }
    const asked = ROW_ACTION_COPY.deleteNpc(
      npc.name,
      fielding.map(encounter => encounter.name)
    )
    confirm?.({
      ...asked,
      body: crewing
        ? [
            npcCopy('deleteBodyCrewing', {
              slot: slotPhrase(crewing.slot),
              crawler: crewing.crawlerName
            }),
            ...asked.body
          ]
        : asked.body,
      onConfirm: async () => {
        await deleteNpcDesign(npc.id)
        onDeleted?.()
      }
    })
  }

  // The Game it is kept in, when the viewer runs it: the band's chip, and the
  // way back is that Game's Prep (as an encounter's sheet, MD2-14).
  const inGame = useEncounterGame(npc, isSignedIn(status) && !readOnlyProp)
  // Beside a name in one column there is room for Edit and the ⋯: the rest are its first lines.
  const phone = usePhone()
  const wayBack = (
    <Button
      href={inGame?.href ?? KIT_PATH}
      back
      variant={phone ? 'ghost' : 'ink'}
      size={phone ? 'full' : 'compact'}
    >
      {inGame ? npcCopy('gamePrep') : npcCopy('mediatorsKit')}
    </Button>
  )
  const modeToggle =
    sheetMode !== null && !readOnlyProp && !writesBlocked ? (
      <>
        {/* The way back to where it is kept: its Game's Prep, else the Kit (ADR-067 §5). */}
        {!phone && wayBack}
        <SheetModeToggle mode={sheetMode} />
      </>
    ) : undefined

  // The corner (as on every sheet): Share inline, the admin moves under "⋯".
  const shareInMenu = phone && confirm !== undefined
  const share = !writesBlocked && (
    <Button
      {...(shareInMenu ? { variant: 'ghost' as const } : { className: 'su-page-action' })}
      onClick={() => setShareOpen(true)}
      aria-label={npcCopy('share2', { name: npc.name })}
    >
      {npcCopy('share')}
    </Button>
  )
  const actions = readOnlyProp ? undefined : (
    <div style={ACTIONS}>
      {!shareInMenu && share}
      {confirm && (
        <SheetActionsMenu>
          {phone && modeToggle && wayBack}
          {shareInMenu && share}
          <MoveToContainerControl
            entityType="npc"
            entityId={npc.id}
            entity={npc}
            confirm={confirm}
          />
          {/* A new template on this NPC (MD2-03), in Sheet view too: a fresh copy
              opens there (MD3-06). Its stats and actions are Edit's (r6 B12). */}
          {!writesBlocked && isRedesignable(npc) && (
            <Button
              variant="ghost"
              href={npcDesignHref(npc.id)}
              aria-label={npcCopy('editDesignOf', { name: npc.name })}
            >
              {npcCopy('editDesign')}
            </Button>
          )}
          {!writesBlocked && (
            <Button
              variant="ghost"
              onClick={copy}
              aria-label={npcCopy('makeACopyOf', { name: npc.name })}
            >
              {npcCopy('makeACopy')}
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() => void remove()}
            aria-label={npcCopy('delete3', { name: npc.name })}
          >
            {npcCopy('delete2')}
          </Button>
        </SheetActionsMenu>
      )}
    </div>
  )

  const hp = npcCurrentHP(view)
  // One built from a mech-scale denizen takes Structure Points (MD2-05).
  const vital = npc.damageType === 'SP' ? 'sp' : 'hp'
  const npcActions = npc.actions
    .map(slug => resolveNpcAction(slug))
    .filter(action => action !== null)
    .map(action => ({ ...action, schemaName: 'actions' }))
  // An action's "(Veteran)" says whose it is in the book: here it is this NPC's.
  const actionRows: LedgerRow[] = npcActions.map((action, index) => {
    const { cost, ref } = toEntityModel(action)
    return {
      id: `${action.id}-${index}`,
      name: action.name.replace(/\s*\([^()]+\)$/, ''),
      entityRef: ref,
      cells: [cost ? <Cost key="cost" cost={cost} /> : ''],
      detail: <RowRules entity={action} />
    }
  })
  const changeHP = (next: number) => {
    patch({ currentHP: next })
    changeUndoToast({
      id: `npc:${npc.id}:currentHP`,
      label: SHEET_VITALS[vital].short,
      from: hp,
      to: next,
      undo: value => patch({ currentHP: value })
    })
  }
  const traits = traitTags(toEntityModel(npcAsReferenceEntity(view)).traits)

  const portrait = {
    photo: npc.photo,
    fallback: npcTemplateArt(npc.templateRef),
    name: npc.name
  }
  const lines = (
    <NpcLines
      bayName={npc.name}
      title={npc.position}
      role={npc.position ?? ''}
      name={npc.name}
      hp={hp}
      maxHp={npc.hitPoints}
      keepsake={npc.keepsake ?? ''}
      motto={npc.motto ?? ''}
      detail={npc.description ?? ''}
      facts={npc.facts ?? []}
      // The name is the band's; in Edit it is also a field here.
      identity
      {...(editable
        ? {
            onNameChange: (next: string) => {
              if (next.trim()) patch({ name: next.trim() })
            },
            onKeepsakeChange: (next: string) => patch({ keepsake: next.trim() || undefined }),
            onMottoChange: (next: string) => patch({ motto: next.trim() || undefined }),
            onDetailChange: (next: string) => patch({ description: next.trim() || undefined }),
            onFactsChange: (next: string[]) => patch({ facts: next })
          }
        : {})}
    />
  )

  return (
    <>
      <LiveSheet
        variant="npc"
        pages={NPC_PAGES}
        name={npc.name}
        band={{ actions: modeToggle, game: inGame }}
        actions={actions}
        kindDetail={npcStamp(npc.templateRef)}
        userMade={{ madeBy }}
        out={isNpcDown(view) ? { stamp: 'Down', note: npcCopy('at0HpNothingIs') } : undefined}
        renderBody={() => (
          <section
            aria-label={npcCopy('npcSheet', { name: npc.name })}
            className="su-sheet-section"
            style={SHEET}
          >
            {readOnlyProp && readOnlyNote && (
              <p role="note" style={NOTE}>
                {readOnlyNote}
              </p>
            )}
            <Strip
              label={buildSheetCopy('unitVitals', { name: npc.name })}
              art={<EntityPhoto {...portrait} frame={STRIP_ART} />}
              vitals={
                npc.hitPoints > 0
                  ? [
                      {
                        key: vital,
                        label: SHEET_VITALS[vital].short,
                        name: SHEET_VITALS[vital].label,
                        value: hp,
                        max: npc.hitPoints,
                        ...(writes ? { onChange: changeHP } : {})
                      }
                    ]
                  : []
              }
            />
            <Dash side={false}>
              <DashColumn label={npc.name}>
                {editable ? (
                  // The picture is changed on the page: the side half only shows it.
                  <div className="su-story">
                    <div className="su-story__picture">
                      <EntityPhoto
                        {...portrait}
                        onChange={photo =>
                          useUnits.getState().update('npc', npc.id, { photo }, LIVE_SHEET_MANUAL)
                        }
                      />
                    </div>
                    <div className="su-story__lines">{lines}</div>
                  </div>
                ) : (
                  lines
                )}
                {traits.length > 0 && <Tags tags={traits} linkable />}
                {crewing && (
                  <p style={NOTE}>
                    {npcCopy('crewsSlotOn', { slot: slotPhrase(crewing.slot) })}{' '}
                    <InlineRef href={`/crawlers/${crewing.crawlerId}`}>
                      {curlyQuotes(crewing.crawlerName)}
                    </InlineRef>
                    {npcCopy('whoeverRunsThatCrawler')}
                  </p>
                )}
                {editable && isRedesignable(npc) ? (
                  <Suspense fallback={<Skeleton shape="rows" />}>
                    <NpcSheetDesign
                      key={npc.id}
                      npc={npc}
                      onLand={adding ? () => setAdding(false) : undefined}
                    />
                  </Suspense>
                ) : npcActions.length > 0 ? (
                  <RuleCards
                    whole={printing}
                    open
                    as="h2"
                    title={npcCopy('actions')}
                    columns={ACTION_COLUMNS}
                    groups={[{ key: 'actions', rows: actionRows }]}
                  />
                ) : (
                  writes &&
                  sheetMode !== null &&
                  isRedesignable(npc) && (
                    <EmptyState
                      variant="inline"
                      body={npcCopy('noActionsYet')}
                      action={
                        <Button
                          onClick={() => {
                            setAdding(true)
                            sheetMode.setEditing(true)
                          }}
                        >
                          {npcCopy('addAnAction')}
                        </Button>
                      }
                    />
                  )
                )}
              </DashColumn>
            </Dash>
          </section>
        )}
      />
      {!readOnlyProp && (
        <ShareStatusDialog
          kind="npc"
          id={npc.id}
          name={npc.name}
          gameId={npc.gameId ?? null}
          open={shareOpen}
          onOpenChange={setShareOpen}
        />
      )}
    </>
  )
}
