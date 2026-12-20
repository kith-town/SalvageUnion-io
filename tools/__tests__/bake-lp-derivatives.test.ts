/** The artwork bake: which keys are masters, and what a run writes. */
import { describe, expect, test } from 'bun:test'
import type { S3Client } from 'bun'
import sharp from 'sharp'
import type { BakeBucket } from '../bake-lp-derivatives'
import { bake, bucketOn, derivativesOf, isMaster, main } from '../bake-lp-derivatives'
import { captured } from './fixtureTree'

describe('isMaster', () => {
  test('a WebP that is not a derivative', () => {
    expect(isMaster('chassis/mule.webp')).toBe(true)
    expect(isMaster('chassis/mule-440q80.webp')).toBe(false)
    expect(isMaster('chassis/mule-1760q80.webp')).toBe(false)
    expect(isMaster('chassis/mule-880.webp')).toBe(false)
    expect(isMaster('chassis/mule.png')).toBe(false)
    expect(isMaster('robots.txt')).toBe(false)
  })
})

test('derivativesOf names each render width', () => {
  expect(derivativesOf('chassis/mule.webp')).toEqual([
    { width: 440, key: 'chassis/mule-440q80.webp' },
    { width: 880, key: 'chassis/mule-880q80.webp' },
    { width: 1760, key: 'chassis/mule-1760q80.webp' },
  ])
})

test('bake shrinks to the width as WebP and never enlarges', async () => {
  const master = await sharp({
    create: { width: 1000, height: 500, channels: 3, background: '#808080' },
  })
    .webp()
    .toBuffer()
  const small = await sharp(await bake(master, 440)).metadata()
  expect([small.format, small.width, small.height]).toEqual(['webp', 440, 220])
  const big = await sharp(await bake(master, 1760)).metadata()
  expect(big.width).toBe(1000)
})

describe('main', () => {
  function bucket(keys: string[], broken: string[] = []) {
    const written: string[] = []
    const asked: string[] = []
    const connect = (name: string): BakeBucket => {
      asked.push(name)
      return {
        list: async () => keys.map((key) => ({ key })),
        bytes: async (key) => {
          if (broken.includes(key)) throw new Error('gone')
          return new Uint8Array([1])
        },
        write: async (key) => {
          written.push(key)
        },
      }
    }
    return { connect, written, asked }
  }
  const resize = async () => new Uint8Array([2])
  const run = (argv: string[], connect: (b: string) => BakeBucket) => {
    const io = captured()
    return main(argv, { connect, resize, ...io }).then((code) => ({ code, ...io }))
  }

  test('bakes only the derivatives that are missing', async () => {
    const b = bucket(['a/x.webp', 'a/x-440q80.webp', 'a/x-880.webp', 'b/y.webp', 'robots.txt'])
    const r = await run([], b.connect)
    expect(r.code).toBe(0)
    expect(b.asked).toEqual(['su-lp-assets'])
    expect(b.written).toEqual([
      'a/x-880q80.webp',
      'a/x-1760q80.webp',
      'b/y-440q80.webp',
      'b/y-880q80.webp',
      'b/y-1760q80.webp',
    ])
  })

  test('writes nothing when every derivative is there', async () => {
    const b = bucket(['a/x.webp', 'a/x-440q80.webp', 'a/x-880q80.webp', 'a/x-1760q80.webp'])
    const r = await run(['--bucket', 'other'], b.connect)
    expect(r.code).toBe(0)
    expect(b.asked).toEqual(['other'])
    expect(b.written).toEqual([])
  })

  test('--force rebakes, --dry-run writes nothing', async () => {
    const keys = ['a/x.webp', 'a/x-440q80.webp', 'a/x-880q80.webp', 'a/x-1760q80.webp']
    const forced = bucket(keys)
    await run(['--force'], forced.connect)
    expect(forced.written).toHaveLength(3)
    const dry = bucket(['a/x.webp'])
    const r = await run(['--dry-run'], dry.connect)
    expect(dry.written).toEqual([])
    expect(r.out.join('\n')).toContain('would bake 3 derivative(s) of 1 master(s)')
  })

  test('a failed master is reported and fails the run', async () => {
    const b = bucket(['a/x.webp', 'b/y.webp'], ['a/x.webp'])
    const r = await run([], b.connect)
    expect(r.code).toBe(1)
    expect(b.written).toHaveLength(3)
    expect(r.err.join('\n')).toContain('a/x.webp: gone')
  })

  test('an empty bucket or a bare --bucket is an error', async () => {
    expect((await run([], bucket(['robots.txt']).connect)).code).toBe(1)
    const b = bucket(['a/x.webp'])
    expect((await run(['--bucket'], b.connect)).code).toBe(1)
    expect(b.asked).toEqual([])
  })
})

test('bucketOn reads, lists and writes WebP through the client', async () => {
  const wrote: Array<[string, unknown]> = []
  const client = {
    list: async () => ({ contents: [{ key: 'a/x.webp', size: 3 }], isTruncated: false }),
    file: () => ({ bytes: async () => new Uint8Array([7]) }),
    write: async (key: string, _bytes: Uint8Array, opts: unknown) => {
      wrote.push([key, opts])
    },
  } as unknown as S3Client
  const b = bucketOn(client)
  expect((await b.list()).map((o) => o.key)).toEqual(['a/x.webp'])
  expect(await b.bytes('a/x.webp')).toEqual(new Uint8Array([7]))
  await b.write('a/x-440q80.webp', new Uint8Array([1]))
  expect(wrote).toEqual([['a/x-440q80.webp', { type: 'image/webp' }]])
})

test('main asks for the R2 credentials before touching the real bucket', async () => {
  const saved = process.env.R2_ACCOUNT_ID
  delete process.env.R2_ACCOUNT_ID
  try {
    await expect(main(['--dry-run'], captured())).rejects.toThrow(/missing R2 credential/)
  } finally {
    if (saved !== undefined) process.env.R2_ACCOUNT_ID = saved
  }
})
