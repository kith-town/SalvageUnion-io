/** Reading a logged value: whether two are one, a thing's own id, a field as a list. */

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export const idOf = (item: unknown): string | undefined =>
  typeof item === 'object' && item !== null && typeof (item as { id?: unknown }).id === 'string'
    ? (item as { id: string }).id
    : undefined

export const list = (value: unknown): unknown[] | null =>
  value === undefined || value === null ? [] : Array.isArray(value) ? value : null

export type Keyed = Record<string, unknown>

/** A value as a record, an absent one as an empty one; null where it is neither. */
export const keyed = (value: unknown): Keyed | null =>
  value === undefined || value === null
    ? {}
    : typeof value === 'object' && !Array.isArray(value)
      ? (value as Keyed)
      : null

/** What `from` holds that `to` does not, by value, counting repeats. */
export function without(from: readonly unknown[], to: readonly unknown[]): unknown[] {
  const left = [...to]
  return from.filter(item => {
    const at = left.findIndex(other => same(item, other))
    if (at === -1) return true
    left.splice(at, 1)
    return false
  })
}
