import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  InteractionResponseType,
  InteractionType,
  MessageFlags
} from 'discord-api-types/v10'
import { SIGNATURE_HEADER, TIMESTAMP_HEADER } from 'kithtown/bot'
import type { Env } from './env'

/**
 * `/health`'s test command: a private `/su roll`, signed and answered the way
 * Discord's own commands are.
 *
 * It is signed with a key made for this one check, which the check alone is told
 * to accept, so no lasting second key can command the bot. Private, so the roll
 * is posted to no channel.
 */

const TEST_COMMAND = {
  id: '0',
  type: InteractionType.ApplicationCommand,
  token: 'health-check',
  user: { id: '0', username: 'health-check' },
  data: {
    id: '0',
    name: 'su',
    type: ApplicationCommandType.ChatInput,
    options: [
      {
        name: 'roll',
        type: ApplicationCommandOptionType.Subcommand,
        options: [{ name: 'private', type: ApplicationCommandOptionType.Boolean, value: true }]
      }
    ]
  }
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}

/** Whether `answer`, given the signed test command, replies with a roll. */
export async function commandAnswers(
  env: Env,
  answer: (request: Request, env: Env) => Promise<Response>
): Promise<boolean> {
  // The cast: the lib's `generateKey` types do not know that Ed25519 makes a pair.
  const keys = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify'
  ])) as unknown as CryptoKeyPair
  const publicKey = (await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer

  const body = JSON.stringify({ ...TEST_COMMAND, application_id: env.DISCORD_APPLICATION_ID })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = await crypto.subtle.sign(
    { name: 'Ed25519' },
    keys.privateKey,
    new TextEncoder().encode(timestamp + body)
  )

  const response = await answer(
    new Request('https://bot/', {
      method: 'POST',
      headers: { [SIGNATURE_HEADER]: hex(signature), [TIMESTAMP_HEADER]: timestamp },
      body
    }),
    { ...env, DISCORD_PUBLIC_KEY: hex(publicKey) }
  )
  if (!response.ok) return false
  const reply = (await response.json()) as { type: number; data?: { flags?: number } }
  // A command that throws answers in plain text; a roll is a Components V2 message.
  return (
    reply.type === InteractionResponseType.ChannelMessageWithSource &&
    ((reply.data?.flags ?? 0) & MessageFlags.IsComponentsV2) !== 0
  )
}
