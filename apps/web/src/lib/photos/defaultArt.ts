/**
 * The art a player-built entity shows when it has no photo of its own — what
 * an uploaded photo replaces (`EntityPhoto`). Each is the reference entity the
 * build came from: a pilot's class, a mech's (or pattern's) chassis, a
 * crawler's type, a built NPC's book template. Where that entity has no artwork there is no default,
 * and the sheet makes room for a photo only while it is being edited.
 */

import type { NpcTemplateRef } from 'game-domain/schemas/npc'
import type { RefMetaEntity } from 'salvageunion-reference'
import { findEntityBySlug, getAssetUrl, getCutoutUrl } from 'salvageunion-reference'
import { resolveChassisRef, resolveCrawlerRef } from 'salvageunion-reference/rules'
import type { DefaultArt } from '../../components/shared/EntityPhoto'
import { resolveClass } from '../classRef'
import { isDenizenKind } from '../npcs/npcModel'
import { readReference } from '../readReference'

function artOf(entity: RefMetaEntity | null | undefined): DefaultArt | undefined {
  if (!entity) return undefined
  const url = getCutoutUrl(entity) ?? getAssetUrl(entity)
  if (url === undefined) return undefined
  return { url, alt: `${'name' in entity ? entity.name : 'Reference'} artwork` }
}

/** A pilot's class art: the sheet opens on it until the player adds a portrait. */
export function classArt(classRef: string): DefaultArt | undefined {
  return readReference('photo:class', () => artOf(resolveClass(classRef)), undefined)
}

/** A mech's or pattern's chassis art. */
export function chassisArt(chassisRef: string): DefaultArt | undefined {
  return readReference('photo:chassis', () => artOf(resolveChassisRef(chassisRef)), undefined)
}

/** A crawler type's art, where the crawler has a type. */
export function crawlerTypeArt(type: string | undefined): DefaultArt | undefined {
  if (type === undefined) return undefined
  return readReference('photo:crawler', () => artOf(resolveCrawlerRef(type)), undefined)
}

/** A built NPC's book template's art, where it started from a standalone NPC. */
export function npcTemplateArt(templateRef: NpcTemplateRef | undefined): DefaultArt | undefined {
  if (templateRef === undefined || !isDenizenKind(templateRef.schema)) return undefined
  const schema = templateRef.schema
  return readReference(
    'photo:npc',
    () => artOf(findEntityBySlug(schema, templateRef.slug) as RefMetaEntity | null),
    undefined
  )
}
