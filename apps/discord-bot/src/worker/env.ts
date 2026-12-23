/** The bot Worker's bindings, vars and secrets (`cloudflare.config.ts`), as its handlers read them. */
export type Env = {
  DISCORD_APPLICATION_ID: string
  DISCORD_PUBLIC_KEY: string
  /** The bot token, a secret: production's alone. */
  DISCORD_TOKEN?: string
  /** The one Staging channel's webhook, a secret: staging's alone. */
  DISCORD_WEBHOOK_URL?: string
  /** The site Worker's `BotGateway`, asked through `../play/client`. */
  SITE: Service
  /** Per-command usage. */
  USAGE: AnalyticsEngineDataset
}
