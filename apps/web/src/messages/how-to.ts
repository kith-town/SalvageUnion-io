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
      summary: 'Search, browse by chapter, or follow a step-by-step guide.',
      group: 'playing',
      lede: 'You don’t need an account to read anything here.',
      steps: [
        {
          title: 'Search from any page.',
          text: 'Use the search box in the header, or press **Ctrl K** (**⌘ K** on a Mac).'
        },
        {
          title: 'Or browse by chapter.',
          text: 'The [Reference](/reference/) has every Ability, Chassis, System and NPC, with filters to narrow a long list.'
        },
        {
          title: 'Share what you found.',
          text: 'Each entry has its own page. Paste its address in Discord and it shows as a card.'
        }
      ],
      notes: [
        '**Looking for a procedure?** The [guides](/guides/) take you through the rules one step at a time.'
      ],
      action: { label: 'Open the Reference', href: '/reference/' }
    },
    {
      slug: 'build-your-pilot-and-mech',
      title: 'Build your Pilot and Mech',
      summary: 'Step by step, or start from a ready-made one.',
      group: 'playing',
      lede: 'Build a Pilot, then a Mech, and assign the Mech to its Pilot.',
      steps: [
        {
          title: 'Start in the Builder.',
          text: 'Choose “+ New Pilot” or “+ New Mech”. The guided build goes one choice at a time and shows the rules for each. You can also start from a blank sheet.'
        },
        {
          title: 'Put them together.',
          text: 'Press “+ Add a Mech” on your Pilot’s line. A Mech is played by the Pilot it’s assigned to.'
        },
        {
          title: 'Open the sheet.',
          text: 'Roll and count damage there as you play. Edit changes the build at any time.'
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
          text: 'It names the Campaign and its Mediator before you join.'
        },
        { title: 'Sign in and join.', text: 'With Discord, Google or an email address.' },
        {
          title: 'Bring a Pilot.',
          text: 'On the Campaign’s page, press “Add from Builder” to move in one of yours with their Mech, or “Assign to me” on a free one.'
        }
      ],
      notes: [
        '**Your sheet stays yours.** Your crew and your Mediator can read it, but not change it.',
        '**If you leave,** what you brought goes back to your Builder.'
      ],
      action: { label: 'Open your Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'play-from-your-sheet',
      title: 'Play from your sheet',
      summary: 'Roll, take damage and track Heat.',
      group: 'playing',
      lede: 'Open your Pilot from the Builder, or from your Campaign’s page. Their Mech, their Crawler and each companion have a tab on the same sheet, so you can play from one page.',
      steps: [
        {
          title: 'Press Roll.',
          text: 'Choose an action or a table. It shows what it costs before you roll, and takes the AP, EP, Heat or uses for you.'
        },
        {
          title: 'Change your numbers as they change.',
          text: 'Damage, repairs and Heat are all counted on the sheet, and your crew can open it to see where you stand.'
        }
      ],
      notes: [
        '**No Campaign?** Your sheet works the same way without one.',
        '**On Discord?** The [Discord bot](/bot/) rolls and looks things up there.'
      ],
      action: { label: 'Go to the Builder', href: BUILD }
    },
    {
      slug: 'start-a-campaign',
      title: 'Start a Campaign',
      summary: 'Name it, invite your crew, give them a Crawler.',
      group: 'running',
      lede: 'A Campaign keeps your crew, their Union Crawler and your plans in one place. Whoever starts it is its Mediator.',
      steps: [
        {
          title: 'Press “+ New Campaign”.',
          text: 'The first time, it links your account to Kith.town, where Campaigns are kept. Then name it. To start with a ready-made crew and Crawler, use the [Starter Kit](/build/starter).'
        },
        {
          title: 'Send the invite link.',
          text: 'Press “Invite” on the Campaign’s page, whichever tab is open. Anyone who has the link can sign in and join, so make a new one from the ⋯ menu if it gets out.'
        },
        {
          title: 'Add a Union Crawler.',
          text: 'Build one, or bring in one of yours. The whole crew can read it, and you keep it up to date.'
        }
      ],
      notes: ['**Somebody else’s turn?** You can hand the Campaign over to another member.'],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'mediate-a-session',
      title: 'Prepare a session',
      summary: 'Build an encounter, keep your notes, and say when you next meet.',
      group: 'running',
      lede: 'Everything you prepare is in Prep, on your Campaign’s page.',
      steps: [
        {
          title: 'Build an encounter.',
          text: 'Add the opposition, the tables you’ll want and your own notes. Keep it open while you run the fight.'
        },
        {
          title: 'Design an NPC of your own.',
          text: 'It’s kept under NPCs & Encounters on the Campaigns page, ready to add to any encounter.'
        },
        {
          title: 'Add a session plan.',
          text: 'Give it a day and your crew sees when the table next meets. Its title and note stay yours. Once Kith.town has a next session, your crew sees that day instead.'
        }
      ],
      notes: [
        '**At the table,** tell your crew what hits them. Each player marks it on their own sheet.'
      ],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'what-your-crew-sees',
      title: 'What your crew sees',
      summary: 'What they can open, and what stays yours.',
      group: 'running',
      lede: 'Your crew can open each other’s sheets. What you prepare stays hidden.',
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
            'Your encounters and the NPCs you designed',
            'Your Campaign notes and session notes'
          ]
        }
      ],
      notes: ['**An NPC who crews the Crawler** is never hidden: the whole crew can see that one.'],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'where-your-builds-are-kept',
      title: 'Where your builds are kept',
      summary: 'In your account, on every device you sign in on.',
      group: 'everyone',
      lede: 'Every sheet is saved to your account as you change it. Your Pilots, Mechs and Crawlers are all in the Builder.',
      steps: [
        { title: 'To use another device, sign in there.', text: 'There’s nothing to move.' },
        {
          title: 'To show someone a sheet, press Share.',
          text: 'With a public link, anyone can read it without an account, but not change it.'
        },
        {
          title: 'To keep a copy of your own, export it.',
          text: 'Backups in the Builder saves a file, and Import brings it back.'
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
        where:
          'the red button at the lower left of every page of your Campaign, and on your sheets in one',
        told: 'Every open page of the Campaign says so, and so does its Discord channel if it has one.',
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
