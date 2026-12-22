/**
 * SheetTitle — a unit's name on its band, written where it is read. In Edit a
 * press on the name opens its field, at the title's own type; Enter or leaving
 * it saves, Escape keeps the old name, and an empty one is never written. A
 * unit that was just made arrives with its name selected for typing
 * (`nameOnArrival.model.ts`).
 */

import { useEffect, useState } from 'react'
import { FieldEditor } from '../../components/app'
import { buildSheetCopy } from '../../messages/build-sheet'
import { nameAwaitsTyping, nameTyped } from './nameOnArrival.model'

/** What the band writes: the unit's id, its name bare of the quotes it is set in, and the write. */
export type SheetRename = { id: string; value: string; onSave: (next: string) => void }

/** Keyed by the unit: a copy opened over its original's sheet is a fresh field (r8 E5). */
export function SheetTitle({ rename }: { rename: SheetRename }) {
  return <TitleField key={rename.id} {...rename} />
}

function TitleField({ id, value, onSave }: SheetRename) {
  const [typeName] = useState(() => nameAwaitsTyping(id))
  useEffect(() => {
    if (typeName) nameTyped(id)
  }, [typeName, id])
  return (
    <FieldEditor
      value={value}
      onSave={next => {
        const trimmed = next.trim()
        if (trimmed !== '' && trimmed !== value) onSave(trimmed)
      }}
      multiline={false}
      placeholder=""
      ariaLabel={buildSheetCopy('editName')}
      className="su-write-here su-sheet-title"
      inPlace
      startEditing={typeName}
      maxLength={undefined}
    />
  )
}
