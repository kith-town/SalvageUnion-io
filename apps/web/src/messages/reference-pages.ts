/** The words of apps/web/src/reference/pages: the message catalogue (ADR-054). */

import { messages } from './define'

export const pagesCopy = messages({
  signInTitle: 'Sign in',
  signUpTitle: 'Create account',
  resetPasswordTitle: 'Choose a new password',
  signInNote: 'Sign in to save sheets. You don’t need an account to read the Reference.',
  signInDescription: 'Sign in with your Kith.town account.',
  previousGuide: 'Previous',
  nextGuide: 'Next',
  thePageYouAreLooking: 'The page you are looking for could not be found.',
  patternOf: 'Pattern of',
  aboutSalvageunionIoAnOpen:
    'About SalvageUnion.io, a fan-made System Reference Document for Salvage Union by Leyline Press.',
  aboutTheSite: 'About SalvageUnion.io',
  inspiredByThePilotsOf: 'Inspired by the Pilots of',
  n812Haven: '#812 Haven',
  of: 'of',
  theEldridgeCoast: 'The Eldridge Coast',
  andUnionCrawlersEverywhere: 'And Union Crawlers everywhere',
  weGetByWithA: '"We get by with a little help from our friends"',
  whatIsThis: 'What is this?',
  artists: 'Artists',
  artistsIntro:
    'The art is from the Salvage Union books, and is © Leyline Press. The books list their artists together, so I do too.',
  freeAndTheBooks:
    'Everything here is free. Buy the books for the setting, the art and the adventures.',
  salvageUnion: 'Salvage Union',
  leylinePress: 'Leyline Press',
  bothAreOpenSourceAnd: 'Both are open source and contributions are welcome on',
  salvageUnionOpenGameLicence: 'Salvage Union Open Game Licence 1.0b',
  eldridgeCoastMap: 'Eldridge Coast Map',
  close: 'Close',
  shmeppyCom: 'Shmeppy.com',
  documentationForThePublicJson:
    'Documentation for the versioned public JSON API at salvageunion.io/api/v1.',
  datasetApi: 'Dataset API',
  overview: 'Overview',
  allGameDataOnSalvageunion:
    'All the game data on this site is available as JSON. You don’t need a key.',
  accessControlAllowOrigin: 'Access-Control-Allow-Origin: *',
  everyEndpointSitsUnder: 'Every endpoint sits under',
  startAtTheManifest: 'Start at the manifest:',
  tip: 'Tip:',
  versionsAndStability: 'Versions and stability',
  thisIsVersion1:
    'This is version 1. New things get added, but fields don’t get removed or renamed. If a slug changes, the old URL redirects.',
  aBreakingChangeShips: 'Breaking changes go in /api/v2/. Version 1 stays up.',
  theManifestGivesEachSchema:
    'The manifest has a sha256 for each schema, so you can check what changed.',
  theOlderUnversionedUrls:
    'The old /schema/ URLs, like {data} and {item}, still work. Use v1 for anything new.',
  endpoints: 'Endpoints',
  theManifest: 'The manifest',
  listsEverySchema: 'Every schema, with its item count, hash and URLs. Start here.',
  everyEntityOfASchema: 'Every entity of a schema',
  returnsTheFullDataArray: 'Everything in a schema, as an array.',
  example: 'Example:',
  aSchemasJsonSchema: 'A schema’s JSON Schema',
  returnsTheJsonSchemaDefinition: 'The JSON Schema for a schema.',
  oneEntity: 'One entity',
  usageExample: 'Usage example',
  fetchAllChassisDataIn: 'Fetch all chassis data in browser JavaScript:',
  availableSchemas: 'Available Schemas',
  theFollowingSchemaIdsAre: 'The schema IDs:',
  oneMoreActions:
    'There’s also actions, at {path}. It has no page and no per-entity files. Systems, Modules, Equipment and Abilities list their actions by name.',
  schemaIds: 'Schema IDs',
  schemaId: 'Schema ID',
  name: 'Name',
  description: 'Description',
  items: 'Items',
  everyEndpointIncludesHeaders:
    'All {v1} and /schema/ endpoints include the following response headers:',
  corsPolicy: 'CORS policy',
  licensing: 'Licensing',
  salvageUnionOpenGameLicence2: 'Salvage Union Open Game Licence (OGL 1.0b)',
  not: 'not',
  privacyPolicyForTheSalvage: 'What the Salvage Union Discord bot stores, and how to delete it.',
  salvageUnionBotPrivacyPolicy: 'SalvageUnion.io bot: Privacy Policy',
  lastUpdated: 'Last updated: {lastUpdated}',
  shortVersionRollingAndLooking:
    'Short version: we store nothing about you when you roll or look things up. We count how often each command is used, and in how many servers. If you sign in to SalvageUnion.io with Discord, the Bot can show your sheets and post a Campaign’s rolls and news to a channel. You can export or delete what we store from Your account.',
  whatWeCollect: 'What we collect',
  rollsAndLookups: 'Rolls and lookups',
  suRoll: '/su roll',
  suLookup: '/su lookup',
  usageCounts: 'Usage counts:',
  forEveryCommandAWeekly:
    'for every command, how many times it was used each week, and the ID of each server it was used in, with the first and last time. We never store who used it.',
  feedback: 'Feedback',
  suFeedback: '/su feedback',
  feedbackBecomesAnIssue:
    ', and “Suggest or report” on SalvageUnion.io): your note is emailed to feedback@salvageunion.io without your name or ID, and stays in that inbox. We hold it with your Discord user ID (or your account, from the site) until it’s sent, then delete the text. We delete the rest within a day. We use that day to limit how many notes one person sends.',
  yourLinkedAccount: 'Your linked account:',
  suMe: '/su me',
  suGames: '/su games',
  suSheet: '/su sheet',
  boundChannels: 'Bound channels',
  suBind: '/su bind',
  suUnbind: '/su unbind',
  campaignNews: 'Campaign rolls and news:',
  errorDiagnostics: 'Error diagnostics',
  toKeepTheBotReliable:
    'Our host (Cloudflare) logs errors, which can include details of the command that caused them. We use these only to fix bugs. Cloudflare keeps them for its standard time.',
  thirdParties: 'Third parties',
  discord: 'Discord',
  cloudflare: 'Cloudflare',
  google: 'Google',
  holdsOurInbox: '(Gmail) holds our inbox, with your feedback and anything else you write to us.',
  github: 'GitHub',
  hostsThePublicIssues:
    'hosts the public issues that older feedback became. New notes are emailed instead.',
  yourData: 'Your data',
  yourAccountPage: 'Your account',
  contactSalvageunionIo: 'admin@salvageunion.io',
  termsOfService: 'Terms of Service',
  termsOfServiceForThe:
    'Terms of Service for the Salvage Union Discord bot, an unofficial fan project.',
  salvageUnionBotTermsOf: 'SalvageUnion.io bot: Terms of Service',
  byAddingOrUsingThe:
    'By adding or using the SalvageUnion.io bot (“the Bot”) in a Discord server or via user install, you agree to these terms.',
  theService: 'The service',
  su: '/su',
  acceptableUse: 'Acceptable use',
  dontUseTheBotTo:
    'Don’t use the Bot to break Discord’s Terms of Service or Community Guidelines, to abuse or overload the service, or for any unlawful purpose. Bind a channel only where you’re allowed to post.',
  intellectualProperty: 'Intellectual property',
  salvageunionIo: 'SalvageUnion.io',
  liability: 'Liability',
  toTheMaximumExtentPermitted:
    'To the maximum extent permitted by law, the operators of the Bot are not liable for any damages arising from its use or unavailability.',
  contact: 'Contact',
  privacyPolicy: 'Privacy Policy',
  privacy: 'Privacy',
  changelog: 'What’s new',
  about: 'About',
  pageNotFoundTitle: 'Page not found',
  discordBotTermsTitle: 'Discord Bot Terms of Service',
  githubRepository: 'GitHub repository',
  table: 'table',
  coreMechanic: 'Core Mechanic',
  startTypingATableName:
    'Start typing and pick a table. NPC tables roll two d20s, one for the column and one for the entry.',
  examples: 'Examples:',
  suRollTableCriticalDamage: '/su roll table: Critical Damage',
  suRollTableGroupInitiative: '/su roll table: Group Initiative',
  cmdK: 'Cmd\u00a0K',
  suLookupEntityGreenLaser: '/su lookup entity: green laser',
  suLookupEntity: '/su lookup entity: {lowerCase}',
  suLookupEntityOverheat: '/su lookup entity: overheat',
  rollOnSalvageUnionTables: 'Roll on tables and look things up in Discord.',
  discordBot: 'Discord Bot',
  inYourServer: 'In your server',
  theBotsReplyToSu: 'The bot’s reply to /su roll',
  theBotsReplyToSu2: 'The bot’s reply to /su lookup',
  addToYourDiscordServer: 'Add to your Discord server',
  addToYourDiscordApps: 'Add to your apps',
  theSalvageunionIoBotBrings:
    'Roll on every Salvage Union table and look up anything in the Reference, in Discord.',
  itAsksForNoServer:
    'It needs permission to see channels and send messages, so it can post your Campaign’s rolls. Add it to a server, or to your own account to use it anywhere. You don’t need an account here to roll or look things up.',
  commands: 'Commands',
  withYourAccount: 'With your account',
  signIn: 'Sign in',
  goodToKnow: 'Good to know',
  itNeverReadsMessagesIts:
    'It doesn’t read your messages. It answers slash commands, and posts Campaign rolls, news and Stop Signs in the channel a Mediator picks.',
  randsum: 'RANDSUM',
  theCoreMechanic: 'The Core Mechanic',
  heat: 'Heat',
  mechDamage: 'Mech Damage',
  toughChoices: 'Tough Choices',
  salvaging: 'Salvaging',
  homeTitle: 'Salvage Union SRD and Character Manager',
  salvageUnionSrd: 'Salvage Union SRD',
  contents: 'Contents',
  referenceHome: 'Reference',
  referenceHomeDescription:
    'The Salvage Union rules: Pilots, Mechs, the Union Crawler and the Wasteland.',
  referenceImprint:
    'From {count} Salvage Union books, with page numbers. Workshop Manual {edition}.',
  atTheTable: 'At the table',
  ogCardRender: 'OG card render',
  searchResults: 'Search results',
  browseTheReference: 'Browse the Reference',
  pilotsHold: 'Classes, Abilities, Equipment',
  mechsHold: 'Chassis, Systems, Modules',
  crawlerHolds: 'Types, Bays, Tech Levels',
  npcsHold: 'NPCs, Squads, Vehicles, Bio-Titans',
  rulesHold: 'Guides, roll tables, keywords, traits',
  searchResultsDescription: 'Search the Salvage Union Reference.',
  homebrew: 'Homebrew',
  patterns: 'Patterns',
  homebrewPatternsRow: 'Mech Patterns',
  homebrewDescription: 'Mech patterns made by players. Not from the book.',
  homebrewLede:
    'Mech patterns made by players. They aren’t from the book, so ask your Mediator first. To add yours, open its Share settings, make it Public and share it on the Reference.',
  homebrewBookPatterns: 'For the book’s patterns, see',
  chassisLink: 'Chassis',
  tl: 'Tech',
  denizensLevels: 'Only Drones and Vehicles have a Tech Level. For enemy Mechs, see',
  starterTitle: 'Starter Set',
  starterStart: 'Start here',
  starterDescription:
    'The Starter Set’s rules, and where each chapter of its books is on this site.',
  starterKitStep: 'Use the Starter Kit',
  starterKitStepBody: 'The Pilots and Mechs from the box. Take one and play it.',
  starterLearnTheFirstRules: 'Learn the first rules',
  starterLearnTheFirstRulesBody:
    'The rules for your first session, and where each chapter of your books is on this site.',
  starterFirstSession: 'Your first session',
  starterPilotsHandbook: 'Pilot’s Handbook',
  starterUnionCrawler: 'Pilot’s Handbook: Union Crawler',
  starterPartsCatalogue: 'Parts Catalogue',
  starterCoreRulebook: 'Core Rulebook',
  starterTheCoreMechanic: 'The Core Mechanic',
  starterEnergyPoints: 'Energy Points',
  starterDistances: 'Distances',
  starterCreatingAPilot: 'Creating a Pilot',
  starterPilotClasses: 'Pilot Classes',
  starterPilotEquipment: 'Pilot Equipment',
  starterCallsign: 'Callsign',
  starterCreatingAUnionCrawler: 'Creating a Union Crawler',
  starterCrawlerTypes: 'Crawler Types',
  starterUpkeepAndUpgrade: 'Upkeep & Upgrade',
  starterCrawlerBays: 'Crawler Bays',
  starterDowntime: 'Downtime',
  starterCreatingAMech: 'Creating a Mech',
  starterMechChassis: 'Mech Chassis',
  starterMechSystems: 'Mech Systems',
  starterMechModules: 'Mech Modules',
  starterTraits: 'Traits',
  starterKeywords: 'Keywords',
  thisIsAnUnofficialCommunity:
    'This is an unofficial, community-built System Reference Document (SRD) for',
  aPostApocalypticMech: ', a post-apocalyptic mech tabletop RPG published by',
  itProvidesASearchable: '. It has all the game content released under the Salvage Union OGL.',
  itsAppIsTheCharacter: 'You can build Pilots, Mechs and Crawlers in the',
  thenRunThemAtThe: ', then run them in your',
  withLiveSheetsYouCan:
    '. You need an account to build. You don’t need one to read a shared sheet.',
  allGameContentIsSourced: 'All game content is sourced from Leyline Press.',
  iAmNotTheOwner:
    'I am not the owner or publisher of this content. Salvage Union and all associated names, marks, characters, and artwork are the property of Leyline Press. Game text and mechanics are used under the',
  artworkIsNotCoveredBy:
    '. Artwork is not covered by that licence and is reproduced with the special permission of Leyline Press. This is an unofficial fan project, and is not affiliated with Leyline Press.',
  createdUsing: 'Created using',
  corsIsFullyOpen: 'CORS is fully open (',
  soYouCanFetchFrom: '), so you can fetch it from anywhere.',
  everyPageOnThisSite: 'every page on this site has its data in the API. For example,',
  rendersTheHtmlIndexAnd: 'renders the HTML index, and',
  servesTheRawArray: 'serves the raw array. The same applies to individual entities:',
  isThePageAnd: 'is the page, and',
  itsData: 'its data.',
  returnsASingleEntityBy:
    'One entity, by slug. Slugs are the name in lowercase with hyphens (e.g.,',
  becomes: 'becomes',
  slugsMatchThePageUrls: '). Slugs match the page URLs on the reference site.',
  dataReturnedByThisApi: 'Data returned by this API is published under the',
  salvageUnionIsCreatedAnd: '. Salvage Union is created and published by',
  theLicenceCoversGameText: 'The licence covers game text and mechanics only. Entity artwork is',
  coveredThoseImagesAreUsed:
    'covered. Those images are used on this site with special permission from Leyline Press and may not be redistributed. Republication of licensed text must include the legal notices required by the Salvage Union Open Game Licence 1.0b.',
  weKeepNoRecord:
    '): we keep no record. A roll shows who rolled, and its “Roll again” button has the roller’s Discord ID so only they can press it. Other buttons have the table or dice in them.',
  whenYouSignInTo:
    'if you sign in to SalvageUnion.io with Discord, your account has your Discord user ID, name and avatar. The Bot uses that ID to find you in',
  and: 'and',
  andShowsOnlyWhatYour:
    ', and shows only what you’re allowed to see. If we don’t know the ID, and the command needs an account or it’s a public roll in a Campaign’s channel, the Bot asks Kith.town, which we also run, whether it’s on an account there. We don’t store that.',
  theChannelsIdAndName:
    '): the channel’s ID and name, the Campaign it posts for (or none, for solo play), who bound it and when.',
  deletesItRunByWhoever:
    'deletes it, run by the Campaign’s Mediator (for solo play, whoever bound it) or anyone with Manage Channels in that channel.',
  whatHappensInACampaign:
    'dice rolled on a Campaign’s sheets post to the channel its Mediator picked, with the Pilot’s or player’s name. Damage, repairs, joins and leaves post too, with who did it. If Kith.town gave the Campaign a channel, those go there instead.',
  theBotDoes: 'The Bot does',
  readMessageContentExcept:
    'read your messages, except one you pick with “Look up in Salvage Union”. It reads that one to answer you. It never stores messages.',
  kithTownParty: 'Kith.town',
  isAskedWhoseADiscord:
    '(which we also run) is asked whose a Discord user ID is when we don’t know it. If you use /su stop-sign in a Campaign on Kith.town, it’s told that was you, same as the button here. Only the Mediator can see that. The Discord post has no name.',
  yourUseOfTheBot: 'has its own Privacy Policy, which also covers your use of the Bot.',
  hostsTheBotAndSalvageunion:
    'hosts the Bot and SalvageUnion.io, logs their errors, and stores SalvageUnion.io accounts, Campaigns, sheets, bound channels and feedback (in Durable Objects and D1) and the photos you upload (in R2). It also sends us your feedback.',
  signedInAtSalvageunionIo: 'Signed in at SalvageUnion.io,',
  letsYouExportEverything:
    'lets you export everything your account holds or delete the account. Deleting it removes your Discord link, your solo channel and any feedback not yet posted. A Campaign’s bound channel stays with the Campaign until someone runs',
  forAnythingElseContact: '. For anything else, contact',
  seeAlsoThe: 'See also the',
  theBotProvidesDiceRolling:
    'The Bot provides dice-rolling and reference lookups for the Salvage Union tabletop roleplaying game via Discord slash commands (',
  withASalvageunionIoAccount:
    '). If you sign in to SalvageUnion.io with Discord, it also shows your account, Campaigns and sheets, and posts a Campaign’s rolls and news to a channel you pick. It is free and provided “as is,” without warranty of any kind. We may change, suspend, or discontinue the Bot at any time.',
  salvageUnionIsCopyrightedBy: 'Salvage Union is copyrighted by',
  theBotIsAnUnofficial:
    '. The Bot is an unofficial, community reference tool and is not affiliated with or endorsed by Leyline Press. Campaign data is drawn from the community reference at',
  questionsAboutTheseTerms: 'Questions about these terms:',
  featuresFixesAndSpeedUps: 'What’s changed, newest first. The full commit history is on the',
  rollsAD20OnAny: 'Rolls a d20 on any Salvage Union table. Leave',
  emptyToRollOnThe: 'empty to roll on the',
  tableTheGamesBasicD20: 'table.',
  looksUpAnyEntityIn: 'Looks up anything in the Reference, like this site’s',
  boxAutocompleteSearchesAsYou: 'box. It shows the key stats and a link to the full page.',
  theseReadYour: 'These read your',
  accountAndItsGames: 'account and its Campaigns.',
  withTheSameDiscordAccount: 'with the same Discord account to use these.',
  typing: 'Typing',
  filtersDiscordsCommandPicker: 'shows only this bot’s commands.',
  rollsBy: 'Rolls by',
  entityMetaWithStats:
    '{itemName}, a {schemaName} for the Salvage Union TTRPG. {statLine}.{traitLine}',
  entityMeta: '{itemName}, a {schemaName} in the Salvage Union tabletop RPG.',
  techLevel: 'Tech Level',
  patternMeta: '{patternName}: a {hostName} Pattern for the Salvage Union tabletop RPG.',
  listingNeedsScripts: 'JavaScript is off, so you can’t filter or sort. This is the whole list.',
  systemReferenceDocument: 'System Reference Document',
  aboutDescription:
    'About SalvageUnion.io, a fan-made rules reference and character builder for Salvage Union by Leyline Press.',
  mapOfTheEldridgeCoast: 'Map of The Eldridge Coast, created using Shmeppy.com',
  apiDescription: 'All of SalvageUnion.io’s game data as JSON.',
  datasetApiV1: 'SalvageUnion.io Dataset API v1',
  discordBotPrivacyTitle: 'Discord Bot Privacy Policy',
  changelogDescription: 'What’s changed on SalvageUnion.io.',
  discordDescription:
    'A Discord bot for Salvage Union. Roll on tables and look things up with /su.',
  salvageUnionIoDiscordBot: 'SalvageUnion.io Discord Bot',
  // /privacy/, the site's policy (the bot's own is /bot/privacy/).
  sitePrivacyDescription:
    'What SalvageUnion.io stores when you sign in: your account, sheets, Campaigns and photos, who can see them, and how to export or delete them.',
  sitePrivacyHeading: 'Privacy at SalvageUnion.io',
  sitePrivacyShort:
    'Short version: you don’t need an account to read the Reference. If you sign in, we store your account and what you make: sheets, Campaigns and photos. You can export or delete it from Your account.',
  yourAccount: 'Your account',
  sitePrivacyAccountIs:
    'You sign in with your Kith.town account (email and password, Google or Discord). This site sends your email and password to Kith.town to check, and never stores a password. Kith.town only tells us who you are.',
  sitePrivacyAccountKeeps:
    'Your account has your Kith.town account ID, and your Discord user ID, name, avatar and the email address Discord gives us, if you have them. If you sign in with Kith.town, your name and avatar come from there. They update each time you sign in.',
  sitePrivacySession:
    'Signing in sets one cookie. It lasts 30 days and renews while you use the site. We store only a hash of it. Signing out leaves a cookie that says someone signed out here, so the next sign-in asks who it is. That one goes at the next sign-in.',
  whatWeStore: 'What we store',
  sitePrivacySheetsLabel: 'Sheets:',
  sitePrivacySheets:
    'the Pilots, Mechs, Crawlers and NPCs you build, your patterns and your Homebrew.',
  sitePrivacyGamesLabel: 'Campaigns:',
  sitePrivacyGames: 'the Campaigns you run or join, their members and what is in play in them.',
  sitePrivacyPhotosLabel: 'Photos:',
  sitePrivacyPhotos: 'the pictures you upload to a sheet.',
  sitePrivacyFeedbackLabel: 'Feedback',
  sitePrivacyFeedback:
    '(“Suggest or report”): your note is emailed to feedback@salvageunion.io without your name or ID, and stays in that inbox. We hold it with your account until it’s sent, then delete the text. We delete the rest within a day. We use that day to limit how many notes one person sends.',
  sitePrivacyBot: 'The Discord bot stores a little more when you use it with your account. See the',
  sitePrivacyBotLink: 'bot’s privacy policy',
  whereItIsKept: 'Where it is kept',
  sitePrivacyHosting:
    'Cloudflare hosts SalvageUnion.io and stores accounts, Campaigns, sheets and feedback (in Durable Objects and D1) and the photos you upload (in R2).',
  sitePrivacyBackups:
    'We back up sheets and Campaigns every night to a private store, and delete each backup after 90 days. The site’s database, which holds your account, is copied every night too, and each copy is deleted after 30 days.',
  whoCanSeeIt: 'Who can see it',
  sitePrivacySeeShelfLabel: 'A sheet in your Builder:',
  sitePrivacySeeShelf: 'only you.',
  sitePrivacySeeGameLabel: 'A sheet in a Campaign:',
  sitePrivacySeeGame: 'the members of that Campaign.',
  sitePrivacySeeSharedLabel: 'A sheet you share by link:',
  sitePrivacySeeShared:
    'anyone with the link, until you unshare it. That removes the public copy right away.',
  sitePrivacySeeHomebrewLabel: 'Homebrew you share on the Reference:',
  sitePrivacySeeHomebrew: 'everyone.',
  sitePrivacySeePhotoLabel: 'A photo you upload:',
  sitePrivacySeePhoto: 'anyone who has its address.',
  onYourDevice: 'On your device',
  sitePrivacyDeviceIntro:
    'The site keeps these in your browser. The only thing it sends us is changes you made offline.',
  sitePrivacyDeviceCacheLabel: 'Saved pages:',
  sitePrivacyDeviceCache:
    'the site’s files and the pages you visit, so they open offline. If you install it as an app, every Reference page.',
  sitePrivacyDeviceCopyLabel: 'Your sheets and Campaigns:',
  sitePrivacyDeviceCopy:
    'if you’re signed in, a copy so they open offline, with any changes you made offline until they’re sent. Signing out removes it.',
  sitePrivacyDevicePrefsLabel: 'Preferences:',
  sitePrivacyDevicePrefs:
    'how you last set a list’s view and columns, and choices like that. If you’re signed in, also your name, avatar and last Campaign. Signing out removes those.',
  sitePrivacyErrors:
    'Our host (Cloudflare) logs errors. When a page breaks in your browser, it sends us the error, the page’s address without its query, and the site’s version. We use these only to fix bugs. Cloudflare keeps them for its standard time.',
  analytics: 'Analytics',
  sitePrivacyAnalytics:
    'We count page loads with Cloudflare Web Analytics. A small script reports the page’s address, the page that linked to it and how fast it loaded. Cloudflare says it sets no cookies and doesn’t follow you across sites. We only see totals.',
  sitePrivacyDiscord: 'signs you in. Discord’s Privacy Policy covers your use of Discord.',
  kithTown: 'Kith.town',
  sitePrivacyKith: 'is the campaign hub this site is part of. What we send it:',
  sitePrivacyKithStart:
    'When you start a Campaign: your Discord user ID (or Kith.town account ID). It tells us which campaigns you run there. We keep the date you linked your account, and the campaign you picked until yours is made.',
  sitePrivacyKithMake:
    'When you make a Campaign: its name and ID. Kith.town keeps a campaign for it, with its schedule, answers and recaps. Nobody can see it until you sign in there.',
  sitePrivacyKithJoin:
    'When you join or leave by invite, or get removed: that it happened, so your seat matches.',
  sitePrivacyKithPilot:
    'Your Pilot in that Campaign: their name, which anyone who can open the campaign there can see. If you share the sheet, its address too, which only people in the campaign and whoever runs its circle can see. Both come off when the Pilot dies, leaves or is deleted.',
  sitePrivacyKithPlayed:
    'After you play together in that Campaign: when it was, and who was there. It asks your Mediator for the recap and the next date.',
  sitePrivacyKithStop:
    'When you show the Stop Sign: that it was you. Only the Mediator can see that. The Discord post has no name. Kith.town also emails the Mediator, if they have an address there. If nothing reaches them, it emails anyone else who runs the circle, without your name.',
  sitePrivacyKithWaiting:
    'If you’re signed in, it tells us what is waiting in your Inbox there, for the count at the top of each page. We don’t keep it.',
  sitePrivacyKithAfter:
    'Kith.town’s change history keeps what it showed, and so may a campaign that ended there or was deleted here. Deleting your account here removes those too. For anything else Kith.town has, use its own Delete my data.',
  sitePrivacyCloudflare:
    'hosts SalvageUnion.io, stores what is listed above, logs its errors, counts its page loads and sends us your feedback.',
  koFi: 'Ko-fi',
  sitePrivacyKoFi: 'makes the support button on the About page, which loads from Ko-fi.',
  exportAndDelete: 'Export and delete',
  sitePrivacyExport: 'lets you export everything your account holds or delete the account.',
  sitePrivacyDelete:
    'Deleting it removes your sign-in, Pilots, Mechs, Crawlers, NPCs, patterns, Homebrew, shared sheets and any feedback not sent yet. Campaigns you’re in carry on. Campaigns you run go to their longest-standing member. Your Pilots leave their seats on Kith.town. Your Kith.town and Duality.town accounts stay.',
  sitePrivacyOutlast:
    'This doesn’t delete photos you uploaded, or old backups. For those, or anything else, contact'
})
