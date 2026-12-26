/**
 * An entity's neighbours in its listing's order: the entry before it and the
 * one after, as its listing's List runs with no sort or filter (its groups in
 * order, the ability listing by name; `SchemaViewerIsland`), drawn at the
 * Page's foot as a guide's are (`NeighbourRow`). Reading a listing through is
 * then one press a Page. An entry its listing leaves out (a nested roll
 * table, granted-only gear, R63) has none.
 *
 * Build time only: it reads the ORM.
 */

import type { RefEntity, RefMetaEntity } from 'salvageunion-reference'
import { getModel } from 'salvageunion-reference'
import type { Neighbour } from '../components/index'
import { listingEntries } from '../lib/listingEntries'
import { catalogGroupBy, groupEntities } from '../lib/listingGroups'
import { TREE_LISTINGS } from '../lib/listingView'
import { pagesCopy } from '../messages/reference-pages'

const orders = new Map<string, readonly RefEntity[]>()

/** A schema's entries in its listing's order, read once a schema. */
function listingOrder(schemaId: string): readonly RefEntity[] {
  const known = orders.get(schemaId)
  if (known) return known
  const data = listingEntries(schemaId, (getModel(schemaId)?.all() ?? []) as RefEntity[])
  const named = TREE_LISTINGS.has(schemaId)
    ? [...data].sort((a, b) => a.name.localeCompare(b.name))
    : data
  const order = groupEntities(named, catalogGroupBy(schemaId)).flatMap(group => group.items)
  orders.set(schemaId, order)
  return order
}

export function listingNeighbours(schemaId: string, item: { id: string }): Neighbour[] {
  const order = listingOrder(schemaId)
  const at = order.findIndex(entry => entry.id === item.id)
  if (at < 0) return []
  const before = order[at - 1] as RefMetaEntity | undefined
  const after = order[at + 1] as RefMetaEntity | undefined
  return [
    { label: pagesCopy('previousGuide'), entities: before ? [before] : [], back: true },
    { label: pagesCopy('nextGuide'), entities: after ? [after] : [], end: true }
  ]
}
