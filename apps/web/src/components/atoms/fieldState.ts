import { createContext, useContext } from 'react'

/** What a form's `Field` tells the control inside it: the lines under it, and that one is an error. */
type FieldState = { describedBy: string | undefined; invalid: boolean }

export const FieldStateContext = createContext<FieldState | null>(null)

/** The control's own attributes from its `Field`, under any the caller sets. */
export function useFieldState() {
  const state = useContext(FieldStateContext)
  if (state === null) return undefined
  return {
    'aria-describedby': state.describedBy,
    'aria-invalid': state.invalid || undefined
  }
}
