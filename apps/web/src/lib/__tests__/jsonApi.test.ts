import { describe, expect, test } from 'bun:test'
import { z } from 'salvageunion-reference/zod'
import { emitted, outputs } from '../../../astro/lib/__tests__/emitted'
import { SITE_URL } from '../constants'
import { getEntitySchemas } from '../gameData'

/**
 * The public JSON API holds to its own published contract: every dataset and
 * item validates against its emitted schema, each schema's `$id` is the URL
 * that serves it, and every `/schema/` URL `llms.txt` teaches is one the build
 * emits. These read the endpoints exactly as the build emits them.
 */

const schemaIds = getEntitySchemas().map(schema => schema.id)
const validators = new Map(
  schemaIds.map(id => [id, z.fromJSONSchema(JSON.parse(emitted(`schema/${id}.schema.json`)))])
)

function validator(id: string): z.ZodType {
  const found = validators.get(id)
  if (!found) throw new Error(`no emitted schema for ${id}`)
  return found
}

describe('the JSON API', () => {
  test.each(schemaIds)('/schema/%s.json validates against its emitted schema', id => {
    const result = validator(id).safeParse(JSON.parse(emitted(`schema/${id}.json`)))
    expect(result.error?.issues.slice(0, 3) ?? []).toEqual([])
  })

  test('every item endpoint validates against its schema', () => {
    const failures: string[] = []
    let checked = 0
    for (const [outputPath, output] of outputs) {
      const id = outputPath.match(/^schema\/([^/]+)\/item\/[^/]+\.json$/)?.[1]
      if (!id) continue
      checked++
      const result = validator(id).safeParse([JSON.parse(output)])
      if (!result.success) failures.push(`${outputPath}: ${result.error.issues[0]?.message}`)
    }
    expect(checked).toBeGreaterThan(schemaIds.length)
    expect(failures).toEqual([])
  })

  test.each(schemaIds)('/schema/%s.schema.json names its own URL as $id', id => {
    const outputPath = `schema/${id}.schema.json`
    expect(JSON.parse(emitted(outputPath)).$id).toBe(`${SITE_URL}/${outputPath}`)
  })

  test('every /schema/… and /api/v1/… json URL in llms.txt is an emitted endpoint', () => {
    const urls = emitted('llms.txt').match(/\/(?:schema|api\/v1)\/[^\s`)]+\.json/g) ?? []
    const concrete = urls.filter(url => !url.includes('{'))
    expect(concrete.length).toBeGreaterThan(0)
    expect(concrete.filter(url => !outputs.has(url.slice(1)))).toEqual([])
  })
})
