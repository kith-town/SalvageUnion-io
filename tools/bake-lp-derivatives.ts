#!/usr/bin/env bun

import type { S3Client } from 'bun'
/**
 * bake-lp-derivatives — write every artwork derivative into the `su-lp-assets`
 * R2 bucket as a real object, so `assets.salvageunion.io` serves the
 * `-440q80` / `-880q80` / `-1760q80` files straight from R2 and nothing is
 * resized on request.
 *
 * ## Why
 *
 * Cloudflare Image Transformations count one unique transformation per master
 * and width each month, and three widths of the whole art library run past the
 * free 5,000 a month. A baked object costs nothing to serve, and the art
 * changes only when new art is ingested (`upload-lp-assets.ts` bakes those as
 * it uploads). So no derivative is ever made on request.
 *
 * ## What it does
 *
 * Lists the bucket, takes every `.webp` that is not itself a derivative as a
 * master, and for each width in `ASSET_RENDER_WIDTHS` that has no object yet,
 * resizes the master with sharp (never enlarging) to WebP at
 * `ASSET_RENDER_QUALITY` and writes it under `assetDerivativeUrl`'s key.
 * `--force` rebakes the ones already there. Re-runnable: a second run with
 * nothing missing writes nothing.
 *
 * ## Usage
 *
 *   op run --env-file=tools/r2.op.env -- \
 *     bun tools/bake-lp-derivatives.ts [--bucket <name>] [--force] [--dry-run]
 *
 * @public CLI entry — invoked by an operator, not imported.
 */
import { credentialsFromEnv, listObjects, r2Client } from 'gates/lib/r2'
import {
  ASSET_RENDER_QUALITY,
  ASSET_RENDER_WIDTHS,
  assetDerivativeUrl,
} from 'salvageunion-reference/assetDerivatives'
import sharp from 'sharp'

const DEFAULT_BUCKET = 'su-lp-assets'

/** A derivative's key: `-440q80.webp`, or the older bare `-440.webp`. */
const DERIVATIVE = new RegExp(`-(?:${ASSET_RENDER_WIDTHS.join('|')})(?:q\\d+)?\\.webp$`)

/** Whether `key` is a master: a WebP that is not itself a derivative. */
export function isMaster(key: string): boolean {
  return key.endsWith('.webp') && !DERIVATIVE.test(key)
}

/** One master's derivatives: each width with its object key. */
export function derivativesOf(master: string): Array<{ width: number; key: string }> {
  return ASSET_RENDER_WIDTHS.map((width) => ({ width, key: assetDerivativeUrl(master, width) }))
}

/** A master resized to `width` (never wider than it is), as WebP at the render quality. */
export async function bake(master: Uint8Array, width: number): Promise<Uint8Array> {
  const out = await sharp(master)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: ASSET_RENDER_QUALITY })
    .toBuffer()
  return new Uint8Array(out)
}

/** The bucket as the bake sees it: a listing, one object's bytes, and a write. */
export type BakeBucket = {
  list: () => Promise<Array<{ key: string }>>
  bytes: (key: string) => Promise<Uint8Array>
  write: (key: string, bytes: Uint8Array) => Promise<void>
}

/** A bucket through an R2 (S3) client. */
export function bucketOn(client: S3Client): BakeBucket {
  return {
    list: () => listObjects(client),
    bytes: (key) => client.file(key).bytes(),
    write: async (key, bytes) => {
      await client.write(key, bytes, { type: 'image/webp' })
    },
  }
}

/** Bake every missing derivative; returns the exit code. */
export async function main(
  argv: readonly string[] = process.argv.slice(2),
  {
    connect = (name) => bucketOn(r2Client(credentialsFromEnv(), name)),
    resize = bake,
    log = console.log,
    error = console.error,
  }: {
    connect?: (bucket: string) => BakeBucket
    resize?: (master: Uint8Array, width: number) => Promise<Uint8Array>
    log?: (line: string) => void
    error?: (line: string) => void
  } = {}
): Promise<number> {
  const at = argv.indexOf('--bucket')
  const bucketName = at === -1 ? DEFAULT_BUCKET : argv[at + 1]
  if (!bucketName || bucketName.startsWith('--')) {
    error('--bucket requires a value')
    return 1
  }
  const force = argv.includes('--force')
  const dryRun = argv.includes('--dry-run')

  const bucket = connect(bucketName)
  const keys = new Set((await bucket.list()).map((o) => o.key))
  const masters = [...keys].filter(isMaster).sort()
  if (masters.length === 0) {
    error(`error: bucket "${bucketName}" holds no WebP masters`)
    return 1
  }

  let baked = 0
  const failed: string[] = []
  for (const master of masters) {
    const todo = derivativesOf(master).filter((d) => force || !keys.has(d.key))
    if (todo.length === 0) continue
    try {
      if (dryRun) {
        for (const d of todo) log(`  · ${d.key} — dry run, not written`)
        baked += todo.length
        continue
      }
      const bytes = await bucket.bytes(master)
      for (const d of todo) {
        await bucket.write(d.key, await resize(bytes, d.width))
        log(`  ✓ ${d.key}`)
        baked += 1
      }
    } catch (err) {
      failed.push(`${master}: ${(err as Error).message}`)
      error(`  ✗ ${master}`)
    }
  }

  log(
    `\n${dryRun ? 'would bake' : 'baked'} ${baked} derivative(s) of ${masters.length} master(s) in "${bucketName}"`
  )
  if (failed.length > 0) {
    error(`failed:\n${failed.map((k) => `  ${k}`).join('\n')}`)
    return 1
  }
  return 0
}

if (import.meta.main) process.exit(await main())
