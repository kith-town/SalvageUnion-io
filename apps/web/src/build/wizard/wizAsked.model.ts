/**
 * A locked Next still takes a press: it goes to what the step waits for and
 * says so there. `WizAskedContext` is that reason once Next was pressed, so a
 * required field left empty says it under itself.
 */
import { createContext, useContext } from 'react'
import { scrollToAsked } from './wizPrompt.model'

/** What the step waits for, once a press on its locked Next asked; else undefined. */
export const WizAskedContext = createContext<string | undefined>(undefined)

/** A required field's error: the reason, once Next asked and while the field is empty. */
export function useAskedError(value: string): string | undefined {
  const asked = useContext(WizAskedContext)
  return value.trim() === '' ? asked : undefined
}

/** A field's own gate's reason, once Next asked for that and not for another field. */
export function useAskedGate(gate: { ok: boolean; reason?: string }): string | undefined {
  const asked = useContext(WizAskedContext)
  return !gate.ok && gate.reason === asked ? asked : undefined
}

type Fillable = HTMLInputElement | HTMLTextAreaElement

/** What a press can go to: a choice or a field, never a link or a rule's toggle. */
const CHOICES = ['input:not([disabled])', 'button:not([disabled], [aria-expanded])']

/** The control the step waits for: its empty required field, else the first choice in it. */
function askedControl(scope: ParentNode): HTMLElement | null {
  const required = scope.querySelectorAll<Fillable>('input[required], textarea[required]')
  for (const field of required) if (field.value.trim() === '') return field
  // The step's list first: a link to its rule may stand above it.
  for (const place of [scope.querySelector('.su-ledger'), scope])
    for (const selector of CHOICES) {
      const found = place?.querySelector<HTMLElement>(selector)
      if (found) return found
    }
  return null
}

/** Bring what the step waits for to the reader, the focus with it. */
export function goToAsked(step: Element | null, targetId: string | undefined): void {
  const target = targetId === undefined ? null : document.getElementById(targetId)
  const control =
    target instanceof HTMLInputElement ? target : askedControl(target ?? step ?? document)
  const shown = target ?? control
  if (shown) scrollToAsked(shown)
  control?.focus({ preventScroll: true })
}
