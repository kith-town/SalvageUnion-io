/**
 * ChangeClass — in Edit, the act beside a pilot's CLASS stamp: it opens the
 * class picker, and one confirmed press writes the new class (abilities are
 * kept).
 *
 * The picker's body is `ClassPathPicker`, not the shared `EntitySearcher`: a
 * class change is a move around the advancement ring, so the options are
 * grouped by where this pilot can go, and a hybrid destination may have to ask
 * which Core class they came from before it can seal the right two trees.
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import type { CSSProperties } from 'react'
import { lazy, Suspense, useState } from 'react'
import { Button, tokens } from '../../components/index'
import { resolveClass } from '../../lib/classRef'
import { classChangePatch } from '../../lib/rules/classPath'
import { buildSheetCopy } from '../../messages/build-sheet'
import { selectableClasses } from '../wizard/classOptions.model'
import { SheetPickerModal } from './SheetPickerModal'
import type { SheetPatch } from './sheetViewProps.model'

/** The picker's body, a chunk of its own: fetched when Change Class first opens. */
const ClassPathPicker = lazy(() =>
  import('../pilot/ClassPathPicker').then(m => ({ default: m.ClassPathPicker }))
)

const PICKER_ACTIONS = {
  display: 'flex',
  gap: tokens.space[8],
  justifyContent: 'flex-end',
  paddingTop: tokens.space[16]
} satisfies CSSProperties

export function ChangeClass({ pilot, patch }: { pilot: Pilot; patch: SheetPatch }) {
  const [open, setOpen] = useState(false)
  // The stored ref may be an id, a name or a slug; the picker speaks ids.
  const classId = resolveClass(pilot.classRef)?.id ?? pilot.classRef
  const [pending, setPending] = useState<string>(classId)
  // Only set when the destination is a hybrid this pilot cannot reach, so the
  // origin cannot be derived and the player has to name it.
  const [answeredOrigin, setAnsweredOrigin] = useState<string | undefined>(undefined)
  // Resolved once the picker opens, so the sheet never waits on the catalog.
  const { base, specialisations } = open
    ? selectableClasses(undefined, true)
    : { base: [], specialisations: [] }
  const allClasses = [...base, ...specialisations]

  const show = () => {
    setPending(classId)
    setAnsweredOrigin(undefined)
    setOpen(true)
  }
  const confirm = () => {
    if (pending && pending !== classId) {
      // ONE patch. `patchPilot` routes any patch containing `classRef` through
      // the soft-warning confirm, so writing the origin separately would either
      // slip past that gate or leave a pilot whose class moved and whose origin
      // did not.
      patch(classChangePatch(allClasses, pending, answeredOrigin, classId))
    }
    setOpen(false)
  }

  return (
    <>
      <Button size="compact" onClick={show}>
        {buildSheetCopy('changeClass')}
      </Button>
      <SheetPickerModal
        open={open}
        onClose={() => setOpen(false)}
        title={buildSheetCopy('changeClass')}
      >
        <Suspense fallback={null}>
          <ClassPathPicker
            allClasses={allClasses}
            currentClassRef={classId}
            pendingClassRef={pending}
            abilities={pilot.abilities}
            onSelect={setPending}
            answeredOrigin={answeredOrigin}
            onAnswerOrigin={setAnsweredOrigin}
          />
          <div style={PICKER_ACTIONS}>
            <Button variant="ghost" size="compact" onClick={() => setOpen(false)}>
              {buildSheetCopy('cancel')}
            </Button>
            <Button
              variant="primary"
              size="compact"
              disabled={!pending || pending === classId}
              onClick={confirm}
            >
              {buildSheetCopy('changeClass')}
            </Button>
          </div>
        </Suspense>
      </SheetPickerModal>
    </>
  )
}
