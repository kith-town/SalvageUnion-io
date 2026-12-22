import config from '../../../cloudflare.config'

type Worker = {
  name: string
  workersDev: boolean
  domains: string[]
  assets: { runWorkerFirst: string[] }
  triggers: { schedule: string }[]
  env: Record<string, unknown>
}

/** The site's Worker as `cloudflare.config.ts` makes it for `mode`. */
export function workerFor(mode: string): Worker {
  const made = (config as unknown as (ctx: object) => { worker: Worker })({
    mode,
    isPreview: false
  })
  return made.worker
}
