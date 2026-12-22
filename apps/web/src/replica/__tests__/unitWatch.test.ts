import { expect, test } from 'bun:test'
import { hearRefusal, onUnitWriteRefused } from '../unitWatch'

const patch = (field: string) => [{ id: 'p', patch: { [field]: 1 } }]

test('a refusal names its fields, but not one a later write has taken over', async () => {
  const heard: [string, readonly string[]][] = []
  const stop = onUnitWriteRefused((id, fields) => heard.push([id, fields]))
  const one = Promise.withResolvers<void>()
  const two = Promise.withResolvers<void>()
  const first = hearRefusal(patch('currentHP'), one.promise)
  const saved = hearRefusal(patch('currentAP'), Promise.resolve('saved'))
  const second = hearRefusal(patch('currentHP'), two.promise)
  one.reject(new Error('refused'))
  await expect(first).rejects.toThrow()
  expect(heard).toEqual([])
  expect(await saved).toBe('saved')
  two.reject(new Error('refused'))
  await expect(second).rejects.toThrow()
  await Promise.resolve()
  expect(heard).toEqual([['p', ['currentHP']]])
  stop()
})
