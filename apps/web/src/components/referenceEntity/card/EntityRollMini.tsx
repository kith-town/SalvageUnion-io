import type { RefMetaEntity } from 'salvageunion-reference'
import { resolveTable } from 'salvageunion-reference'
import { tablePeekAddress } from '../../entity/peekContext'
import { CardRollTable } from './CardRollTable'

/**
 * An entity's own ROLL TABLE as its Mini (hard rule R8: nested in a card, a
 * Mini), for a host that draws the entity as a Mini rather than a Card: a
 * crawler bay's Trading Bay Table, on the line under the bay's Mini in its
 * `MiniGroup`, never inside the Mini (E6). Its name Peeks the rows; its
 * roll is in its strip. Only sheets draw it, under the item's own name, so a
 * roll that is off (the entity is down, or the sheet's Roll makes it) leaves
 * no words behind, and a whole table (`full`) is its rows, never named twice.
 * Nothing when the entity has no table.
 */
export function EntityRollMini({
  entity,
  disabled = false,
  full = false
}: {
  /** In an opened row the table prints whole, rows and all. */
  full?: boolean
  entity: RefMetaEntity
  /** The entity is down (a damaged bay), or the sheet rolls it elsewhere: no roll here. */
  disabled?: boolean
}) {
  const table = resolveTable(entity)
  if (!table) return null
  const name =
    'tableName' in entity && typeof entity.tableName === 'string' ? entity.tableName : entity.name
  return (
    <CardRollTable
      table={table}
      name={name}
      size="compact"
      disabled={disabled}
      nested={!full}
      underItsName
      {...(full ? {} : { peekAt: tablePeekAddress(entity) })}
    />
  )
}
