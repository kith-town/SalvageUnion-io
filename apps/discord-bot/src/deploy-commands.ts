import { deployCommandsFromEnv } from 'kithtown/bot/deploy-commands'
import { commands } from './commands/index'
import { entryPointCommand } from './entryPoint'

/**
 * Register the slash commands with Discord, the kit's way. A local CLI (`bun
 * run deploy-commands`), never imported by the Worker, so it is the one place
 * in the bot that reads `process.env`. It registers on the test server
 * (`DISCORD_GUILD_ID`) unless `DEPLOY_GLOBAL=true`.
 */

const { DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID, DEPLOY_GLOBAL } = process.env

await deployCommandsFromEnv(
  // The Entry Point command rides along: Discord launches it, so it has no handler here.
  [...Array.from(commands.values(), cmd => cmd.data.toJSON()), entryPointCommand],
  // This app's names for the kit's variables.
  {
    DISCORD_BOT_TOKEN: DISCORD_TOKEN,
    DISCORD_APPLICATION_ID: DISCORD_CLIENT_ID,
    DISCORD_GUILD_ID
  },
  [...process.argv.slice(0, 2), ...(DEPLOY_GLOBAL === 'true' ? [] : ['--guild'])]
)
