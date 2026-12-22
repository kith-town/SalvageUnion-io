import { z } from 'salvageunion-reference/zod'

/**
 * Persisted choice selections for an entity that carries `choices`
 * (e.g. granted equipment with permanent/multi-select picks).
 *
 * Mirrors the UI library's `ChoiceSelections` type exactly:
 *   Record<choiceId, selectedOptionValues[]>
 * so it can be passed straight into ReferenceEntityCard's controlled
 * `selections` prop. Free-text choices store their value as a single-element array.
 */

export const ChoiceSelectionsSchema = z.record(z.string(), z.array(z.string()))
