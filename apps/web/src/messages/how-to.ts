/**
 * How to use SalvageUnion.io (`/how-to-use/`): short pages on what no single screen can say, on
 * the kit's `HowTo`. Never the game's rules, which these pages link to (`/guides/` walks through
 * those). A page that has to explain one confusing button is a sign to fix the button, and a
 * change to one of these flows changes its page in the same pull request.
 */

import type { HowTo } from 'kithtown/core/how-to'
import { stopSignTopic } from 'kithtown/core/how-to'
import { kithTopic } from 'kithtown/kith/core'
import { appPath } from '../lib/appBase'
import { DOC_PAGES } from '../lib/docPages'

export const HOW_TO_TITLE = 'How to use SalvageUnion.io'
export const HOW_TO_DESCRIPTION =
  'Short pages on using SalvageUnion.io: looking something up, building a Pilot and Mech, joining a Campaign and running one.'

const BUILD = appPath('/')
const CAMPAIGNS = appPath('/campaigns/')

export const HOW_TO: HowTo = {
  href: DOC_PAGES.howToUse.href,
  groups: {
    playing: 'If you’re playing',
    running: 'If you’re the Mediator',
    everyone: 'For everyone'
  },
  topics: [
    {
      slug: 'look-something-up',
      title: 'Look something up',
      summary: 'Search it or browse by chapter.',
      group: 'playing',
      lede: 'You don’t need an account to read anything here.',
      steps: [
        {
          title: 'Search from any page.',
          text: 'Use the search box in the header, or press **Ctrl K** (**⌘ K** on a Mac).'
        },
        {
          title: 'Or browse by chapter.',
          text: 'The [Reference](/reference/) has every Ability, Chassis, System and NPC. You can filter the lists.'
        },
        {
          title: 'Share what you found.',
          text: 'Every entry has its own page. Paste the link in Discord and it shows as a card.'
        }
      ],
      action: { label: 'Open the Reference', href: '/reference/' }
    },
    {
      slug: 'build-your-pilot-and-mech',
      title: 'Build your Pilot and Mech',
      summary: 'Step by step, or from a template.',
      group: 'playing',
      lede: 'Build a Pilot, then a Mech, and assign the Mech to its Pilot.',
      steps: [
        {
          title: 'Start in the Builder.',
          text: 'Press “+ New Pilot” or “+ New Mech”. The builder shows the rules for each step. You can also start from a blank sheet.'
        },
        {
          title: 'Put them together.',
          text: 'Press “+ Add a Mech” on your Pilot’s line.'
        },
        {
          title: 'Open the sheet.',
          text: 'Roll and track damage there. Press Edit to change the build.'
        }
      ],
      notes: [
        '**Want to play sooner?** “Use the Starter Kit” in the Builder gives you a premade Pilot with their Mech, or a whole crew, to play and change as your own.',
        '**Not signed in?** Press “Create a Pilot” in the Builder to try the guided build. Saving it, or starting from a blank sheet, needs a free account.'
      ],
      action: { label: 'Go to the Builder', href: BUILD }
    },
    {
      slug: 'join-a-campaign',
      title: 'Join a Campaign',
      summary: 'What your Mediator’s link does.',
      group: 'playing',
      lede: 'Your Mediator sends you a link. Open it, sign in, and join.',
      steps: [
        {
          title: 'Open the link.',
          text: 'You’ll see the Campaign and its Mediator before you join.'
        },
        { title: 'Sign in and join.', text: 'With Discord, Google or an email address.' },
        {
          title: 'Bring a Pilot.',
          text: 'On the Campaign page, press “Add from Builder” to bring your Pilot and Mech, or “Assign to me” to take a free one.'
        }
      ],
      notes: [
        '**Your sheet stays yours.** Your crew can read it. Your Mediator can edit it too, and its Change Log marks each Mediator edit. They can roll for you only when you’re out.',
        '**If you leave,** what you brought goes back to your Builder.'
      ],
      action: { label: 'Open your Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'play-from-your-sheet',
      title: 'Play from your sheet',
      summary: 'Roll, take damage and track Heat.',
      group: 'playing',
      lede: 'Open your Pilot from the Builder or the Campaign page. Their Mech, Crawler and companions are tabs on the same sheet.',
      steps: [
        {
          title: 'Press Roll.',
          text: 'Pick an action or a table. It shows the cost, and takes it off your sheet when you roll.'
        },
        {
          title: 'Change your numbers as they change.',
          text: 'Track damage, repairs and Heat on the sheet. Your crew can see it.'
        }
      ],
      notes: ['**On Discord?** The [Discord bot](/bot/) rolls and looks things up there.'],
      action: { label: 'Go to the Builder', href: BUILD }
    },
    {
      slug: 'start-a-campaign',
      title: 'Start a Campaign',
      summary: 'Name it, invite your crew, give them a Crawler.',
      group: 'running',
      lede: 'A Campaign holds your crew, their Union Crawler and your prep. Whoever starts it is the Mediator.',
      steps: [
        {
          title: 'Press “+ New Campaign”.',
          text: 'You’ll link your account to Kith.town the first time. Then name it. If you want a ready-made crew, use the [Starter Kit](/build/starter).'
        },
        {
          title: 'Send the invite link.',
          text: 'Press “Invite” on the Campaign page. Anyone with the link can join. You can make a new link from the ⋯ menu.'
        },
        {
          title: 'Add a Union Crawler.',
          text: 'Build one, or bring one of yours. The whole crew can read it. Only you can change it.'
        }
      ],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'mediate-a-session',
      title: 'Prepare a session',
      summary: 'Encounters, notes and the next session.',
      group: 'running',
      lede: 'It’s all in Prep, on your Campaign page.',
      steps: [
        {
          title: 'Build an encounter.',
          text: 'Add enemies, roll tables and notes. Use it to run the fight.'
        },
        {
          title: 'Design an NPC of your own.',
          text: 'NPCs you make are under NPCs & Encounters. You can add them to any encounter.'
        },
        {
          title: 'Roll for a player who’s out.',
          text: 'Open their sheet and press “Mediator edit”. If they said Out on Kith.town, Roll is there while you play. If your Campaign isn’t on Kith.town, press “Out today” first. The roll says you made it.'
        },
        {
          title: 'Add a session plan.',
          text: 'Players see the day. They don’t see the title or notes. If Kith.town has a next session, they see that day instead.'
        }
      ],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'run-downtime',
      title: 'Run Downtime',
      summary: 'A checklist for between sessions.',
      group: 'running',
      lede: 'Everyone can do their Downtime when it suits them, before the next session.',
      steps: [
        {
          title: 'Press “Start Downtime”.',
          text: 'It’s on your Campaign’s Party tab. The steps are the book’s: the [Downtime guide](/guides/crawler-downtime/) explains each one.'
        },
        {
          title: 'Players tick off their own steps.',
          text: 'Theirs are on their Pilot’s sheet. Anyone can tick the crew’s, on the Party tab.'
        },
        {
          title: 'See who’s left.',
          text: 'The Party tab shows what each Pilot has to do. Press “End Downtime” when you’re done.'
        }
      ],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'what-your-crew-sees',
      title: 'What your crew sees',
      summary: 'What they can open, and what stays yours.',
      group: 'running',
      lede: 'Your crew can read each other’s sheets. They can’t see your prep.',
      lists: [
        {
          heading: 'They see',
          items: [
            'Each other’s sheets and vitals',
            'The Union Crawler',
            'The day you next meet',
            'The Wiki tab, which everybody writes: only you see your notes and hidden pages',
            'Lines and veils, and your code of conduct, on the Safety tab'
          ]
        },
        {
          heading: 'Only you see',
          items: [
            'Your encounters, and the NPCs you designed unless they crew the Crawler',
            'Your Campaign notes and session notes'
          ]
        }
      ],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'where-your-builds-are-kept',
      title: 'Where your builds are kept',
      summary: 'They’re saved to your account.',
      group: 'everyone',
      lede: 'Sheets save as you change them. Your Pilots, Mechs and Crawlers are all in the Builder.',
      steps: [
        { title: 'Use another device.', text: 'Sign in there with the same account.' },
        {
          title: 'To show someone a sheet, press Share.',
          text: 'Anyone with the public link can read it. They can’t change it.'
        },
        {
          title: 'To keep a copy of your own, export it.',
          text: 'Backups in the Builder saves a file. Import loads it.'
        }
      ],
      notes: [
        '**Halfway through a guided build?** It waits in the browser you started it in until you save it.',
        '**Lost your connection?** You can keep changing your own Pilots and Mechs, and it saves when you’re back.',
        '**Signing out** clears your builds from that browser. They stay in your account.'
      ],
      action: { label: 'Go to the Builder', href: BUILD }
    },
    kithTopic({
      site: 'SalvageUnion.io',
      keeps: [
        'Your Pilots, Mechs and Union Crawlers',
        'The Campaign’s invite link, and removing a player',
        'The Campaign’s crew, encounters and notes',
        'The rules reference'
      ],
      action: { label: 'Open your Campaigns', href: CAMPAIGNS }
    }),
    {
      ...stopSignTopic({
        gm: 'Mediator',
        sign: 'Stop Sign',
        where: 'the red button at the lower left of your Campaign and its sheets',
        told: 'Everyone with the Campaign open sees it. So does its Discord channel, if it has one.',
        action: { label: 'Open your Campaigns', href: CAMPAIGNS }
      }),
      notes: [
        '**Take the time you need.** You or your Mediator press “Resume play” when everyone’s ready.',
        '**In Discord?** Type **/su stop-sign** and only you see the answer. Kith.town’s bot has it too, as **/stop-sign**, for anybody with the Campaign’s Discord role.',
        '**No Discord?** Somebody who doesn’t have the Campaign open won’t see it, so say out loud that you’re stopping.',
        '**Offline?** The Stop Sign can’t reach the others without a connection, so say it out loud.',
        '**Before you play,** the Campaign’s Safety tab has its lines and veils, for what stays out of the game or out of view. Anybody in the Campaign can add one, and nobody is told who did.',
        'Based on the [X-Card](https://tinyurl.com/x-card-rpg) by John Stavropoulos.'
      ]
    }
  ]
}
