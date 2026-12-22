/**
 * PilotIdentityPanel — the pilot poster's IDENTITY card body: the poster's
 * labeled fields — Class (leading the card, in Edit) / Name / Callsign / Appearance
 * (left) and Motto / Keepsake / Background with their once-per-Downtime USED
 * toggles on the right, plus a folded-in Bio field (the Bio's home: the sheet
 * has no Bio section) — rendered via the
 * shared IdentityField primitive.
 *
 * FIELD-section archetype (unified edit language). The parent
 * `SheetHero` panel's action row owns the section's Edit/Done button, so this
 * panel is CONTROLLED via the `editing` prop rather than owning its own toggle
 * state. Class is
 * picker-backed — its "Change Class" button, at the head of the card in Edit
 * (hard rule R57), opens the ONE shared picker modal
 * (changing class KEEPS abilities).
 *
 * Its body is `ClassPathPicker`, NOT the shared `EntitySearcher` that every
 * other reference-entity picker in this app routes through. This is the
 * deliberate exception: a class change is a move around the advancement ring,
 * so the options are grouped by where this pilot can actually go and a hybrid
 * destination may have to ASK which Core class they came from before it can
 * seal the right two trees. `EntitySearcher` filters and facets a flat pool —
 * it has no way to express "reachable from here", "this is the gate tree", or
 * "answer this question first", and those are the whole feature.
 *
 * readOnly (no onToggleUsed / no patch): used chips render as static 'USED'
 * stamps only when set, and `editing` has no effect (no patch means no edit
 * affordance renders regardless).
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import type { CSSProperties, ReactNode } from 'react'
import { lazy, Suspense, useState } from 'react'
import { Badge, Button, Field, Toggle, tokens } from '../../components/index'
import { resolveClass, resolveClassName } from '../../lib/classRef'
import { classChangePatch } from '../../lib/rules/classPath'
import { buildSheetCopy } from '../../messages/build-sheet'
import { selectableClasses } from '../wizard/classOptions.model'
import { PhotoBeside } from './PhotoBeside'
import { SheetPickerModal } from './SheetPickerModal'
import type { SheetPatch } from './sheetViewProps.model'
import { UsedPip } from './UsedPip'

export type UsedTraitKey = 'background' | 'motto' | 'keepsake'

/** The Class picker's body, a chunk of its own: fetched when Change Class first opens. */
const ClassPathPicker = lazy(() =>
  import('../pilot/ClassPathPicker').then(m => ({ default: m.ClassPathPicker }))
)

const USED_CHIP = { gap: tokens.space[6] } satisfies CSSProperties

const PANEL = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
  height: '100%',
  minWidth: 0
} satisfies CSSProperties

/** A field grid; its two-column split from `sm` is `.su-sheet-pilot-split`. */
const FIELD_GRID = {
  columnGap: tokens.space[16],
  display: 'grid',
  rowGap: tokens.space[12]
} satisfies CSSProperties

const ONE_COLUMN = { gridTemplateColumns: 'minmax(0, 1fr)' } satisfies CSSProperties

const FIELD_COLUMN = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
  minWidth: 0
} satisfies CSSProperties

/** The traits' row; each trait's share of it is `.su-sheet-pilot-traits`. */
const TRAITS_ROW = {
  columnGap: tokens.space[16],
  display: 'flex',
  flexWrap: 'wrap',
  minWidth: 0,
  rowGap: tokens.space[12]
} satisfies CSSProperties

const BIO = {
  display: 'flex',
  flex: '1 1 0%',
  flexDirection: 'column',
  minHeight: 0
} satisfies CSSProperties

/** Edit's leading Class row: the class's name, and the button that changes it. */
const CLASS_ROW = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[12],
  justifyContent: 'space-between',
  width: '100%'
} satisfies CSSProperties

/** The class's name, at a prominent field's rung (`Field`'s `prominent`). */
const CLASS_NAME = {
  color: tokens.color.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.title,
  lineHeight: 1.5,
  minWidth: 0,
  overflowWrap: 'anywhere'
} satisfies CSSProperties

const PICKER_ACTIONS = {
  display: 'flex',
  gap: tokens.space[8],
  justifyContent: 'flex-end',
  paddingTop: tokens.space[16]
} satisfies CSSProperties

// ---------------------------------------------------------------------------
// Used chip (once-per-Downtime toggles) — live-play control,
// always available while editable (not gated behind the section edit).
// ---------------------------------------------------------------------------

/**
 * A trait's once-per-Downtime flag: Mark used, a quiet `Toggle` led by the
 * used pip (the pip is the box; no dashed plate around it), while editable (live play, not gated behind the section edit), at
 * the Mini Size beside the field's label; it reads "Use" while free and
 * "Used" once used (r6 E20: a free one is an act, not a state), its pip
 * carries the state too, and its name says the act. Read-only, a static "Used" stamp shows only when set (an
 * unset one would be a control that isn't).
 */
export function UsedChip({
  label,
  used,
  onToggle
}: {
  label: string
  used: boolean
  onToggle?: (next: boolean) => void
}) {
  if (!onToggle) {
    if (!used) return null
    return (
      <Badge shape="chip" style={USED_CHIP}>
        <UsedPip used />
        {buildSheetCopy('used')}
      </Badge>
    )
  }
  return (
    <Toggle
      variant="quiet"
      size="mini"
      pressed={used}
      glyph={<UsedPip used={used} />}
      onClick={() => onToggle(!used)}
      aria-label={
        used ? buildSheetCopy('resetUsed', { label }) : buildSheetCopy('markUsed', { label })
      }
    >
      {used ? buildSheetCopy('used') : buildSheetCopy('use')}
    </Toggle>
  )
}

// ---------------------------------------------------------------------------
// Identity panel
// ---------------------------------------------------------------------------

type PilotIdentityPanelProps = {
  pilot: Pilot
  /**
   * Section-level edit flag, owned by the parent `SheetHero` panel's action row
   * Edit/Done button (the row lives in the panel, not here).
   */
  /** Persist a used-flag change; omit on read-only sheets (static stamps). */
  onToggleUsed?: (key: UsedTraitKey, next: boolean) => void
  /** Partial merge on this pilot; omit on read-only sheets (no edit affordance). */
  patch?: SheetPatch
  /** The pilot's picture (`EntityPhoto`), beside the field grid; the prose runs under both. */
  photo?: ReactNode
  /** A phone's About tab runs the Bio under the photo, the card's width. */
  proseUnder?: boolean
}

export function PilotIdentityPanel({
  pilot,
  onToggleUsed,
  patch,
  photo,
  proseUnder = false
}: PilotIdentityPanelProps) {
  const [classPickerOpen, setClassPickerOpen] = useState(false)
  // Class picker holds a pending selection until confirmed (destructive-ish:
  // it re-homes the pilot's class; abilities are intentionally kept).
  // The stored ref may be an id, a name or a slug; the picker speaks ids.
  const classId = resolveClass(pilot.classRef)?.id ?? pilot.classRef
  const [pendingClass, setPendingClass] = useState<string>(classId)
  // Only set when the destination is a hybrid this pilot cannot reach, so the
  // origin cannot be derived and the player has to name it.
  const [answeredOrigin, setAnsweredOrigin] = useState<string | undefined>(undefined)

  // Resolved lazily — only once the picker opens — so read-only renders
  // never touch the (possibly unloaded) reference class catalog.
  const { base, specialisations } = classPickerOpen
    ? selectableClasses(undefined, true)
    : { base: [], specialisations: [] }
  const allClasses = [...base, ...specialisations]

  const canEdit = patch !== undefined
  // The band's title is the name; a callsign that only repeats it adds nothing
  // in Read. Edit always shows it: it is the callsign's edit surface.
  const showCallsign =
    canEdit || pilot.callsign.trim().toLowerCase() !== pilot.name.trim().toLowerCase()
  // In Read a Field with no value renders nothing, so the left column can be
  // empty (a Starter pilot: callsign is the name, no pronouns). Drop it then,
  // rather than leave half the card blank beside the Motto column.
  const leftColumn = canEdit || showCallsign || (pilot.pronouns ?? '').trim() !== ''

  /** Persist a trimmed freeform field (empty allowed). */
  const saveText = (field: keyof Pilot) => (next: string) => {
    patch?.({ [field]: next.trim() })
  }
  /** Persist a required (z.string().min(1)) field — never write empty. */
  const saveRequired = (field: keyof Pilot) => (next: string) => {
    const trimmed = next.trim()
    if (trimmed) patch?.({ [field]: trimmed })
  }

  function openClassPicker() {
    setPendingClass(classId)
    setAnsweredOrigin(undefined)
    setClassPickerOpen(true)
  }

  function confirmClass() {
    if (pendingClass && pendingClass !== classId) {
      // ONE patch. `patchPilot` routes any patch containing `classRef` through
      // the soft-warning confirm, so writing the origin separately would either
      // slip past that gate or leave a pilot whose class moved and whose origin
      // did not — the unknown-origin state the field exists to prevent.
      patch?.(classChangePatch(allClasses, pendingClass, answeredOrigin, classId))
    }
    setClassPickerOpen(false)
  }

  const usedChip = (key: UsedTraitKey, label: string) => (
    <UsedChip
      label={label}
      used={pilot.usedToggles?.[key] ?? false}
      onToggle={onToggleUsed ? next => onToggleUsed(key, next) : undefined}
    />
  )

  return (
    // Full height + a flex column: the identity card is stretched to match the
    // vitals card beside it, so the panel spends that height on its fields
    // (the Bio grows into whatever is left) instead of leaving dead paper.
    <div style={PANEL}>
      {/* Class leads the card in Edit (R57): what the pilot is built as, the
          one identity fact that is not typed but chosen, said as a named
          button the reader can find on a phone without scrolling past the
          photo. Read leaves it to the band's stamp. */}
      {canEdit && (
        <Field
          label={buildSheetCopy('class')}
          value={resolveClassName(pilot.classRef)}
          readValue={
            <div style={CLASS_ROW}>
              <span style={CLASS_NAME}>{resolveClassName(pilot.classRef)}</span>
              <Button size="compact" onClick={openClassPicker}>
                {buildSheetCopy('changeClass')}
              </Button>
            </div>
          }
        />
      )}
      {/* In Edit the picture sits beside the field grid only; Appearance
          and the Bio run the card's full width under both, so no empty column
          stands under the photo. Read's fields are
          short lines, so the prose stays beside the photo. */}
      <PhotoBeside
        photo={photo}
        belowBeside={!canEdit && !proseUnder}
        below={
          <>
            {/* Appearance spans the card: it is prose, and a half-width column
                wrapped it into a narrow ribbon beside the single-line fields. */}
            <Field
              label={buildSheetCopy('appearance')}
              value={pilot.appearance}
              multiline
              onSave={canEdit ? saveText('appearance') : undefined}
            />

            {/* Bio — the freeform backstory, a full-width identity field. */}
            <div style={BIO}>
              <Field
                label={buildSheetCopy('bio')}
                value={pilot.description ?? ''}
                multiline
                fill
                onSave={canEdit ? saveText('description') : undefined}
                placeholder={buildSheetCopy('noBioWrittenYet')}
                className="su-sheet-pilot-fill"
              />
            </div>
          </>
        }
      >
        {/* Poster field grid — left / right columns; single column on mobile in
            the poster's reading order. The columns keep their natural row rhythm
            — spreading them independently pulled Keepsake/Background out of line
            with Callsign/Class, since each column distributes its own slack. All
            the leftover height goes to the Bio instead. */}
        <div
          className={leftColumn ? 'su-sheet-pilot-split' : undefined}
          style={leftColumn ? FIELD_GRID : { ...FIELD_GRID, ...ONE_COLUMN }}
        >
          {leftColumn && (
            <div style={FIELD_COLUMN}>
              {/* Callsign leads, prominent: what a pilot is called. Name lives
                here too, in Edit: this is the pilot's name edit surface (the
                band's title mirrors it). Class is not here: in Edit it leads the
                whole card, above the photo (R57).

                Read prints only what the band does not: its title is the name,
                so Callsign goes when it is the name. Repeating it straight under
                the band read as a subtitle saying the title twice. */}
              {showCallsign && (
                <Field
                  label={buildSheetCopy('callsign')}
                  value={pilot.callsign}
                  onSave={canEdit ? saveRequired('callsign') : undefined}
                  prominent
                />
              )}
              {/* Read omits the name: it is the band's title. */}
              {canEdit && (
                <Field
                  label={buildSheetCopy('name')}
                  value={pilot.name}
                  onSave={saveRequired('name')}
                />
              )}
              <Field
                label={buildSheetCopy('pronouns')}
                value={pilot.pronouns ?? ''}
                onSave={canEdit ? saveText('pronouns') : undefined}
                placeholder="—"
              />
            </div>
          )}
          {/* With nothing beside them (Read, most often), the three short
              traits share one row, so the card spends no height on their gaps;
              the Bio runs under. */}
          <div
            className={leftColumn ? undefined : 'su-sheet-pilot-traits'}
            style={leftColumn ? FIELD_COLUMN : TRAITS_ROW}
          >
            <Field
              label={buildSheetCopy('motto')}
              value={pilot.motto}
              multiline
              onSave={canEdit ? saveText('motto') : undefined}
              labelAction={usedChip('motto', 'motto')}
            />
            <Field
              label={buildSheetCopy('keepsake')}
              value={pilot.keepsake}
              multiline
              onSave={canEdit ? saveText('keepsake') : undefined}
              labelAction={usedChip('keepsake', 'keepsake')}
            />
            <Field
              label={buildSheetCopy('background')}
              value={pilot.background}
              multiline
              onSave={canEdit ? saveText('background') : undefined}
              labelAction={usedChip('background', 'background')}
            />
          </div>
        </div>
      </PhotoBeside>

      {/* Class — single-select through the ONE shared picker, same as every
          other "choose a reference entity" modal. */}
      {/* NOT `floating`. That branch renders a bare shell and hands the frame
          to a single `EntitySearcher` child; this body is a ClassPathPicker, so
          it wants the modal's own frame. And since `SheetPickerModal` has no
          `footer` prop by design (a `floating` + `footer` call would silently
          drop its confirm buttons), the actions render here,
          as the picker's siblings. */}
      <SheetPickerModal
        open={classPickerOpen}
        onClose={() => setClassPickerOpen(false)}
        title={buildSheetCopy('changeClass')}
      >
        <Suspense fallback={null}>
          <ClassPathPicker
            allClasses={allClasses}
            currentClassRef={classId}
            pendingClassRef={pendingClass}
            abilities={pilot.abilities}
            onSelect={setPendingClass}
            answeredOrigin={answeredOrigin}
            onAnswerOrigin={setAnsweredOrigin}
          />
          <div style={PICKER_ACTIONS}>
            <Button variant="ghost" size="compact" onClick={() => setClassPickerOpen(false)}>
              {buildSheetCopy('cancel')}
            </Button>
            <Button
              variant="primary"
              size="compact"
              disabled={!pendingClass || pendingClass === classId}
              onClick={confirmClass}
            >
              {buildSheetCopy('changeClass')}
            </Button>
          </div>
        </Suspense>
      </SheetPickerModal>
    </div>
  )
}
