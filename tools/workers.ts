/**
 * Every Cloudflare Worker: its directory under `apps/` (what the deploy ships,
 * the `deploy` matrix entry) and the ci.yml filter group that gates its CI
 * build. The one list: the `workers` gate (the kit's, gates.config.ts), the
 * type generator (tools/check-generated.ts) and CI's path-filter check
 * (tools/workflowPathFilters.ts) all read it, so a third Worker cannot skip
 * any of them. In the deploy's order.
 */
export const WORKERS = [
  { app: 'web', ciFilter: 'web' },
  { app: 'discord-bot', ciFilter: 'workers' },
] as const

/** `WORKERS` as repo-relative app directories, e.g. `apps/web`. */
export const WORKER_APPS = WORKERS.map(({ app }) => `apps/${app}` as const)
