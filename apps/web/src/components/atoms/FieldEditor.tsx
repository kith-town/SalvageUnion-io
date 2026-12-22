import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import { font, radius, size, space, weight } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { Input, Textarea } from './inputs'
import { INPUT_FOCUS } from './interaction'

/**
 * The edit state's readout, the tap target that opens the editor: a 44px
 * minimum, filling its value box. Its alignment and colour are
 * `.su-field__readout`'s (`fill` and `prominent` restyle them through the box).
 * font-medium, not bold: a sheet is mostly filled-in fields, and at bold every
 * value competed with the ink stamps labelling it.
 */
const READOUT = {
  borderRadius: radius.card,
  cursor: 'pointer',
  display: 'inline-flex',
  fontFamily: font.body,
  fontWeight: weight.medium,
  minHeight: size.full,
  paddingInline: space[12],
  width: '100%'
} satisfies CSSProperties

const READOUT_EMPTY = { ...READOUT, fontWeight: weight.normal } satisfies CSSProperties

/** A multiline value keeps the lines it was written in, as the read state does. */
const READOUT_PROSE = { ...READOUT, whiteSpace: 'pre-line' } satisfies CSSProperties

const FULL_WIDTH = { width: '100%' } satisfies CSSProperties

const NO_RESIZE = { resize: 'none' } satisfies CSSProperties

/**
 * Field's edit state: the click-to-edit / commit engine inside the one value
 * box. The border is drawn ONCE: at rest the box (`.su-field__box`) frames
 * the readout; while editing the `Input` / `Textarea` IS the bordered control
 * and the box holds it with no frame of its own, so there is never a
 * box-in-box border. A press or a click opens it. Enter (without Shift, in a
 * textarea) and a blur save; Escape closes and drops the draft.
 */
export function FieldEditor({
  value,
  onSave,
  multiline,
  placeholder,
  ariaLabel,
  className,
  startEditing,
  maxLength
}: {
  value: string
  onSave: (next: string) => Promise<void> | void
  multiline: boolean
  placeholder: string
  ariaLabel: string
  className: string
  startEditing: boolean
  maxLength: number | undefined
}) {
  const [editing, setEditing] = useState(startEditing)
  const [draft, setDraft] = useState(startEditing ? value : '')
  /**
   * A paragraph typed and not saved: a refused save leaves the stored value, or
   * the one somebody else saved first, and opening the field again gives the
   * words back. They go once stored, or on Escape. `over` is the value they
   * were typed over.
   */
  const unsaved = useRef<{ words: string; over: string } | null>(null)
  useEffect(() => {
    if (value.trim() === unsaved.current?.words.trim()) unsaved.current = null
  }, [value])
  const inputRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)

  // Opened as it mounts: the value selected, so typing replaces it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on mount
  useEffect(() => {
    if (!startEditing) return
    const field = inputRef.current ?? areaRef.current
    field?.focus({ preventScroll: true })
    field?.select()
  }, [])

  function open() {
    setDraft(unsaved.current?.words ?? value)
    setEditing(true)
    setTimeout(() => {
      inputRef.current?.focus()
      areaRef.current?.focus()
    }, 0)
  }

  function cancel() {
    unsaved.current = null
    setEditing(false)
    setDraft('')
  }

  async function commit(raw: string) {
    unsaved.current = multiline && raw.trim() !== value.trim() ? { words: raw, over: value } : null
    setEditing(false)
    setDraft('')
    await onSave(raw)
  }

  /**
   * Leaving saves, but for words given back and not touched since, over a value
   * somebody else has saved meanwhile: a look must not write over theirs. Enter does.
   */
  function leave(raw: string) {
    const kept = unsaved.current
    if (kept === null || raw !== kept.words || value === kept.over) return void commit(raw)
    setEditing(false)
    setDraft('')
  }

  if (!editing) {
    const hasValue = value.trim().length > 0
    return (
      <div className={cn('su-field__box', className)}>
        {/* biome-ignore lint/a11y/useSemanticElements: the readout holds the value as text the print sheet keeps (a <button> is hidden there, see the picker above); role, tab stop and keys make it the control */}
        <span
          role="button"
          tabIndex={0}
          aria-label={ariaLabel}
          // Prose is a block, not a control on a line (the sibling-height law reads this).
          data-multiline={multiline || undefined}
          onClick={open}
          // The press opens it too: leaving another open field closes that one on
          // the press, the page moves under the pointer, and no click is ever sent.
          onMouseDown={e => {
            if (e.button === 0) open()
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              open()
            }
          }}
          className={cn(
            'su-field__readout su-field__readout--editable',
            !hasValue && 'su-field__readout--empty',
            INPUT_FOCUS
          )}
          style={hasValue ? (multiline ? READOUT_PROSE : READOUT) : READOUT_EMPTY}
        >
          {hasValue ? value : placeholder}
        </span>
      </div>
    )
  }

  return (
    <div className={className} style={FULL_WIDTH}>
      {multiline ? (
        <Textarea
          ref={areaRef}
          value={draft}
          rows={3}
          maxLength={maxLength}
          aria-label={ariaLabel}
          placeholder={placeholder}
          onChange={e => setDraft(e.target.value)}
          onBlur={e => leave(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void commit(draft)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancel()
            }
          }}
          style={NO_RESIZE}
        />
      ) : (
        <Input
          ref={inputRef}
          value={draft}
          maxLength={maxLength}
          aria-label={ariaLabel}
          placeholder={placeholder}
          onChange={e => setDraft(e.target.value)}
          onBlur={e => leave(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void commit(draft)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancel()
            }
          }}
        />
      )}
    </div>
  )
}
