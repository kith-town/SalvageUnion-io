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
  'Short pages on using SalvageUnion.io: looking something up, building a Pilot and Mech, joining a Campaign and mediating one.'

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
      summary: 'Step by step, or copy a ready-made crew.',
      group: 'playing',
      lede: 'Build a Pilot, then a Mech, and assign the Mech to its Pilot.',
      steps: [
        {
          title: 'Start in Build.',
          text: 'Choose “+ New Pilot” or “+ New Mech”. The guided build goes one choice at a time and shows the rules for each. You can also start from a blank sheet.'
        },
        {
          title: 'Put them together.',
          text: 'Press “+ Add a Mech” on your Pilot’s line. A Mech is played by the Pilot it’s assigned to.'
        },
        {
          title: 'Open the sheet.',
          text: 'Edit changes the build at any time. The button beside it opens the sheet for play.'
        }
      ],
      notes: [
        '**Want to play right now?** Copy a crew from the [Starter Set](/starter/).',
        '**Not signed in?** Press “Create a Pilot” in Build to try the guided build. Saving it, or starting from a blank sheet, needs a free account.'
      ],
      action: { label: 'Go to Build', href: BUILD }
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
          text: 'On the Campaign’s page, press “Add from Training Bay” to move in one of yours with their Mech, or “Assign to me” on a free one.'
        }
      ],
      notes: [
        '**Your sheet stays yours.** Your crew can read it, but not change it. Your Mediator can propose a change, and you apply or decline it.',
        '**If you’re away,** your Mediator can stand in and play your Pilot. You can take back what they did from your Change Log.',
        '**If you leave,** what you brought goes back to your Training Bay.'
      ],
      action: { label: 'Open your Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'play-from-your-sheet',
      title: 'Play from your sheet',
      summary: 'Roll, take damage and track Heat from one screen.',
      group: 'playing',
      lede: 'Press “Open table” on your Pilot’s sheet, or “Join session” while one is on. Your actions, your vitals and the dice are on one screen.',
      steps: [
        {
          title: 'Say where you are.',
          text: 'Switch between On foot and Boarded. Your actions change with it.'
        },
        {
          title: 'Press Use on an action.',
          text: 'It takes you through the cost, the roll and what happens next.'
        },
        {
          title: 'Press − and + for the rest.',
          text: 'Damage, repairs and Heat are all counted there. The rest of your crew sees the numbers change.'
        }
      ],
      notes: [
        '**No Campaign?** The button says “Play solo”, and works the same way.',
        '**On Discord?** The [Discord bot](/bot/) rolls and looks things up there.'
      ],
      action: { label: 'Open your Campaigns', href: CAMPAIGNS }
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
          text: 'The first time, it links your account to Kith.town, where Campaigns are kept. Then name it, or start from a template that comes with a crew and a Crawler.'
        },
        {
          title: 'Send the invite link.',
          text: 'It’s on the Campaign’s page. Anyone who has it can sign in and join, so make a new link if it gets out.'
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
      title: 'Mediate a session',
      summary: 'Prepare a fight, run it, then lead Downtime.',
      group: 'running',
      lede: 'Prepare in Prep, then run the session from Mediate. Both are on your Campaign’s page.',
      steps: [
        {
          title: 'Build an encounter in Prep.',
          text: 'Add the opposition, the tables you’ll want and your own notes.'
        },
        {
          title: 'Open Mediate and run it.',
          text: '“Run an encounter” puts a copy of its opposition on the field, so the one you built stays as it was.'
        },
        {
          title: 'Propose what hits the crew.',
          text: 'Choose a player and send the damage or Heat. They apply it on their own sheet.'
        },
        {
          title: 'Begin Downtime.',
          text: 'Every player’s screen follows you through its steps, and you see who’s done.'
        }
      ],
      notes: ['**Something to say to everyone?** “Tell the table” puts it on every screen.'],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'what-your-crew-sees',
      title: 'What your crew sees',
      summary: 'What shows on their screens, and what stays yours.',
      group: 'running',
      lede: 'Your crew’s screens change as you play. Your side of the table stays hidden.',
      lists: [
        {
          heading: 'They see',
          items: [
            'Each other’s sheets and vitals',
            'The Union Crawler',
            'Rolls, unless they’re private',
            'The days of the sessions you’ve planned',
            'Anything you send with “Tell the table”'
          ]
        },
        {
          heading: 'Only you see',
          items: [
            'The opposition, until you show it or it goes Down',
            'Your encounters and the NPCs you designed',
            'Your Campaign notes and session notes',
            'Your private rolls'
          ]
        }
      ],
      notes: [
        '**Name your opposition with care.** The crew reads its name when it goes Down.',
        '**An NPC who crews the Crawler** is never hidden: the whole crew can see that one.'
      ],
      action: { label: 'Go to Campaigns', href: CAMPAIGNS }
    },
    {
      slug: 'where-your-builds-are-kept',
      title: 'Where your builds are kept',
      summary: 'In your account, on every device you sign in on.',
      group: 'everyone',
      lede: 'Every sheet is saved to your account as you change it. Your Pilots, Mechs and Crawlers are all in Build, in your Training Bay.',
      steps: [
        { title: 'To use another device, sign in there.', text: 'There’s nothing to move.' },
        {
          title: 'To show someone a sheet, press Share.',
          text: 'With a public link, anyone can read it without an account, but not change it.'
        },
        {
          title: 'To keep a copy of your own, export it.',
          text: 'Backups in Build saves a file, and Import brings it back.'
        }
      ],
      notes: [
        '**Halfway through a guided build?** It waits in the browser you started it in until you save it.',
        '**Lost your connection?** You can keep changing your own Pilots and Mechs, and it saves when you’re back.',
        '**Signing out** clears your builds from that browser. They stay in your account.'
      ],
      action: { label: 'Go to Build', href: BUILD }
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
          'the red button at the lower left of every page of your Campaign, in Play, and on your sheets in one',
        told: 'Every open page of the Campaign says so, and so does its Discord channel if it has one.',
        action: { label: 'Open your Campaigns', href: CAMPAIGNS }
      }),
      notes: [
        '**Take the time you need.** You or your Mediator press “Resume play” when everyone’s ready.',
        '**In Discord?** Type **/su stop-sign** and only you see the answer. Kith.town’s bot has it too, as **/stop-sign**, for anybody with the Campaign’s Discord role.',
        '**No Discord?** Somebody who doesn’t have the Campaign open won’t see it, so say out loud that you’re stopping.',
        '**Offline?** The Stop Sign can’t reach the others without a connection, so say it out loud.',
        'Based on the [X-Card](https://tinyurl.com/x-card-rpg) by John Stavropoulos.'
      ]
    }
  ]
}
