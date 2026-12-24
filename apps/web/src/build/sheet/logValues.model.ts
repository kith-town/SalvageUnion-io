/** Reading a logged value: whether two are one, a thing's own id, a field as a list. */

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export const idOf = (item: unknown): string | undefined =>
  typeof item === 'object' && item !== null && typeof (item as { id?: unknown }).id === 'string'
    ? (item as { id: string }).id
    : undefined

export const list = (value: unknown): unknown[] | null =>
  value === undefined || value === null ? [] : Array.isArray(value) ? value : null
