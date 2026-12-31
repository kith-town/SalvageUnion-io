import type {
  CommandAutocompleteInteraction,
  CommandExecuteInteraction
} from '../commands/interactions'

/**
 * Fakes for the narrow interaction contracts in `commands/interactions.ts`.
 *
 * Every command test builds its fake here, so widening the contract is a
 * one-file change — which is the point of the contract being narrow in the
 * first place.
 *
 * These satisfy the types **structurally**, with no casts. That is deliberate:
 * a cast would let a fake drift from what `worker/adapter.ts` builds and still
 * compile, and the whole reason the handlers depend on a narrow type is so
 * that cannot happen.
 */

/**
 * A recorded reply payload: a structural supertype of both `ReplyPayload` and
 * `EditReplyPayload` (readonly arrays, wide flags, and nullable content, which
 * an edit permits and a fresh reply does not), so the fakes satisfy the narrow
 * contracts with no forced cast. `embeds` is here only so a test can assert a
 * V2 reply never carries one.
 */
export type ReplyArg = {
  content?: string | null
  embeds?: readonly unknown[]
  components?: readonly unknown[]
  flags?: unknown
}

export type FakeExecute = {
  interaction: CommandExecuteInteraction
  /** Everything passed to `reply`, in order. */
  replies: ReplyArg[]
  /** Everything passed to `editReply`, in order. */
  edits: ReplyArg[]
  /** Everything passed to `followUp`, in order. */
  followUps: ReplyArg[]
  /** Which of `editReply` and `followUp` was called, in order. */
  sent: Array<'edit' | 'followUp'>
  /** Whether `deferReply` was called, and with what. */
  deferred: { called: boolean; ephemeral: boolean }
}

export type FakeExecuteOptions = {
  subcommand?: string
  subcommandGroup?: string | null
  /** Values returned by `getString`, keyed by option name. */
  strings?: Record<string, string | null>
  /** Values returned by `getBoolean`, keyed by option name. */
  booleans?: Record<string, boolean>
  userId?: string
  displayName?: string
  /** The message a context-menu command was used on; none by default. */
  targetMessage?: { content: string; author?: string } | null
  /** The channel the command ran in; `channel-1` by default. */
  channelId?: string | null
  /** That channel's name; `salvage-run` by default. */
  channelName?: string | null
  /** Whether the member holds Manage Channels there; null (a DM) by default. */
  manageChannels?: boolean | null
  /** The channel's category; none by default. */
  categoryId?: string | null
  /** Whether it ran in a thread; false by default. */
  inThread?: boolean
  /** The server; none (a DM) by default. */
  guildId?: string | null
  /** Whether the bot is installed where it ran; true by default. */
  botPresent?: boolean
  /** Whether the bot can post there; unsaid (null) by default. */
  botMayPost?: boolean | null
}

export function fakeExecute(options: FakeExecuteOptions = {}): FakeExecute {
  const replies: ReplyArg[] = []
  const edits: ReplyArg[] = []
  const followUps: ReplyArg[] = []
  const sent: Array<'edit' | 'followUp'> = []
  const deferred = { called: false, ephemeral: false }
  const strings = options.strings ?? {}
  const booleans = options.booleans ?? {}

  // Overload-declared to mirror the required-form getString that
  // `worker/adapter.ts` builds on `stringOption`, though unlike it this fake
  // returns null rather than throwing on a missing required option.
  function getString(name: string, required: true): string
  function getString(name: string, required?: boolean): string | null
  function getString(name: string): string | null {
    return strings[name] ?? null
  }

  const interaction: CommandExecuteInteraction = {
    options: {
      getSubcommand: () => options.subcommand ?? 'roll',
      getSubcommandGroup: () => options.subcommandGroup ?? null,
      getString,
      getBoolean: (name: string) => booleans[name] ?? null
    },
    user: { id: options.userId ?? 'discord-tester', displayName: options.displayName },
    channelId: options.channelId === undefined ? 'channel-1' : options.channelId,
    channelName: options.channelName === undefined ? 'salvage-run' : options.channelName,
    categoryId: options.categoryId ?? null,
    inThread: options.inThread ?? false,
    guildId: options.guildId ?? null,
    manageChannels: options.manageChannels ?? null,
    botPresent: options.botPresent ?? true,
    botMayPost: options.botMayPost ?? null,
    targetMessage: options.targetMessage ?? null,
    reply: (arg: ReplyArg) => {
      replies.push(arg)
      return Promise.resolve()
    },
    deferReply: (arg?: { flags?: unknown }) => {
      deferred.called = true
      deferred.ephemeral = arg?.flags !== undefined
      return Promise.resolve()
    },
    editReply: (arg: ReplyArg) => {
      edits.push(arg)
      sent.push('edit')
      return Promise.resolve()
    },
    followUp: (arg: ReplyArg) => {
      followUps.push(arg)
      sent.push('followUp')
      return Promise.resolve()
    }
  }

  return { interaction, replies, edits, followUps, sent, deferred }
}

export type FakeAutocomplete = {
  interaction: CommandAutocompleteInteraction
  /** Each `respond` call's choices, in order. */
  responses: { name: string; value: string }[][]
}

export function fakeAutocomplete(
  options: {
    subcommand?: string
    subcommandGroup?: string | null
    focused?: string
    userId?: string
    displayName?: string
    channelId?: string
    manageChannels?: boolean
  } = {}
): FakeAutocomplete {
  const responses: { name: string; value: string }[][] = []

  const interaction: CommandAutocompleteInteraction = {
    options: {
      getSubcommand: () => options.subcommand ?? 'roll',
      getSubcommandGroup: () => options.subcommandGroup ?? null,
      getFocused: () => options.focused ?? ''
    },
    user: { id: options.userId ?? 'discord-tester', displayName: options.displayName },
    channelId: options.channelId ?? null,
    manageChannels: options.manageChannels ?? null,
    respond: (choices: { name: string; value: string }[]) => {
      responses.push(choices)
      return Promise.resolve()
    }
  }

  return { interaction, responses }
}
