import {
  achievementConfig,
  classicRules,
  playerNameMaxLength,
  type AchievementConfig,
  type GameMode,
  type RejectionReason,
} from "@ludo/shared";
import type { LeaveText } from "./LeaveButton";
import type { LockerPart } from "./locker";
import type { Tab } from "./NavBar";
import type { PurchaseReturn } from "./purchaseReturn";
import type { BuyFailure } from "./xsolla";
import type { ConnectionStatus, Notice } from "./useGameServer";

// Every piece of text the web app shows, in one place. It's in sentence case: the glossary's terms are capitalised in
// code and docs, where they mean something to developers, but not here, as Players don't know the glossary.

/** A Player name's first word, as Players are named in longer sentences. */
const firstName = (playerName: string) => playerName.trim().split(/\s+/)[0] ?? playerName;

/** Things as a list in a sentence: "A", "A and B", or "A, B and C". */
const list = (items: string[]) => {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
};

/** Player names as a list in a sentence, by their first names. */
const nameList = (playerNames: string[]) => list(playerNames.map(firstName));

/** "1 token" or "1,240 coins", and the like. */
const plural = (count: number, one: string, many: string) => {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
};

/** As `plural`, but "No wins" in place of "0 wins". */
const pluralOrNo = (count: number, one: string, many: string) => {
  return count === 0 ? `No ${many}` : plural(count, one, many);
};

/** A place, up to 10th, as text: "1st", "2nd", "3rd", "4th". */
const ordinal = (place: number) => `${place}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[place] ?? "th"}`;

/** A fraction as a share of something: "half", "a quarter", or "30%". */
const share = (fraction: number) => {
  const named: Record<number, string> = { 0.25: "a quarter of", 0.5: "half", 0.75: "three quarters of" };
  return named[fraction] ?? `${Math.round(fraction * 100)}% of`;
};

/**
 * When the Coin cap resets, in the Player's own time: "12 AM tomorrow", or "9:30 PM today", with the minutes only
 * when there are some.
 */
export const resetTime = (resetsAt: Date, now: Date) => {
  const minutes = resetsAt.getMinutes() === 0 ? undefined : "2-digit";
  const time = resetsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: minutes });
  return `${time} ${resetsAt.toDateString() === now.toDateString() ? "today" : "tomorrow"}`;
};

/** A Player as text names them, and whether they're the one reading it. */
interface NamedPlayer {
  playerName: string;
  isOwn: boolean;
}

/** "your token", or "Ginny's token". */
const tokenOf = (owner: NamedPlayer) => owner.isOwn ? "your token" : `${firstName(owner.playerName)}'s token`;

/** A Game code in two groups of three digits, as it's easier to read out. */
export const spacedGameCode = (gameCode: string) => `${gameCode.slice(0, 3)} ${gameCode.slice(3)}`;

export const connectionMessages: Record<ConnectionStatus, string> = {
  connecting: "Connecting to server…",
  connected: "Connected to server",
  disconnected: "Not connected to server · retrying",
};

export const rejectionMessages: Record<RejectionReason, string> = {
  accountAlreadyInGame: "You're already in that game, signed in to your account in another browser.",
  alreadyInActiveGame: "You're already in a game. You can only be in one game at a time.",
  alreadyRolled: "You've already rolled. Pick a token to move.",
  cosmeticAlreadyOwned: "You already own that.",
  cosmeticNotForSale: "That isn't for sale.",
  cosmeticNotOwned: "You don't own that yet.",
  gameCodeNotFound: "No game found with that code. Check it with your friend. " +
    "Games that have started or are full can't be joined.",
  gameNotInLobby: "The game has already started.",
  gameNotInPlay: "The game isn't being played right now.",
  illegalMove: "That token can't move by your roll.",
  invalidGameMode: "That game mode can't be played. Choose another.",
  invalidPlayerName: `Your player name can't be used. It must be 1 to ${playerNameMaxLength} characters long.`,
  invalidSettings: "Those settings can't be saved.",
  invalidSlot: "That can't be equipped there.",
  noActiveGame: "You're not in a game.",
  noProfile: "That player doesn't have a profile.",
  notEnoughCoins: "You don't have enough coins for that.",
  notEnoughPlayers: `The game needs at least ${classicRules.minPlayers} players to start.`,
  notHost: "Only the host can start the game.",
  notRolled: "Roll first, then pick a token to move.",
  notSignedIn: "Sign in to save your settings to your account.",
  notYourTurn: "It's not your turn.",
  serverError: "Something went wrong on the server. Try again.",
  titleNotHeld: "You don't hold that Title.",
};

export const noticeMessages: Record<Notice, string> = {
  alreadyInGame: "You're already in a game, so the join link wasn't used. Here's your game.",
};

export const commonMessages = {
  wordmark: "Ludo",
  you: "You",
  away: "Away",
  aiPlayer: "AI player",
};

export const tabMessages = {
  label: "Main",
  tabs: {
    play: "Play",
    store: "Store",
    leaderboard: "Leaderboard",
    settings: "Settings",
    profile: "Profile",
  } satisfies Record<Tab, string>,
  comingSoon: "More details coming soon.",
  back: "Back",
};

export const storeMessages = {
  loading: "Loading the Store…",
  unavailable: "The Store can't be reached right now. Try again later.",
  sandbox: "Test payments only: pay with a test card. No money is taken, and nothing is added to your Account yet.",
  buy: (name: string, price: string) => `Buy ${name} for ${price}`,
  purchaseReturns: {
    paid: "Payment received. Thank you!",
    notPaid: "Your payment wasn't completed, so nothing was taken.",
  } satisfies Record<PurchaseReturn, string>,
  failures: {
    notSignedIn: "Sign in to buy from the Store.",
    paymentsOff: "Buying is switched off right now.",
    failed: "That didn't work. Try again.",
  } satisfies Record<BuyFailure, string>,
};

export const profileMessages = {
  coins: (coins: number) => plural(coins, "coin", "coins"),
  supporter: "Supporter",
  guest: "Guest",
  signInTitle: "Sign in to get a profile",
  perks: {
    coins: "Earn coins and XP from every game",
    devices: "Keep your progress on any device",
    leaderboard: "Climb the weekly leaderboard",
    rivals: "See your record against your rivals",
    locker: "Collect cosmetics in your locker",
  },
  noPassword: "No password to make or forget.",
  level: (level: number) => `Level ${level}`,
  // The XP towards the next Level, followed by the XP icon.
  xp: (xp: number, xpForNextLevel: number) => `${xp} / ${xpForNextLevel}`,
  xpLabel: (xp: number, xpForNextLevel: number, level: number) =>
    `${xp} of ${xpForNextLevel} XP towards level ${level + 1}`,
  statsHeading: "Stats",
  statsModes: "Game mode",
  loading: "Loading…",
  failed: "This profile can't be shown right now. Try again in a moment.",
  noRivals: "Finish a game with another signed-in player to see your record against them here.",
  // An Account, such as a Rival, whose name has nothing in it to show.
  unnamedPlayer: "Unnamed player",
  played: "Games played",
  won: "Games won",
  captures: "Captures",
  tokensHome: "Tokens home",
  achievementsHeading: (earned: number) => `Achievements · ${earned} of ${Object.keys(achievementConfig).length}`,
  noAchievements: "None yet.",
  rivalsHeading: "Rivals",
  record: (wins: number, losses: number) => `${pluralOrNo(wins, "win", "wins")} · ${pluralOrNo(losses, "loss", "losses")}`,
  signOut: "Sign out",
  signOutFailed: "Signing out isn't working right now. Try again in a moment.",
};

/** What earns an Achievement, as a Locker sheet says it under a Title still to get, or its name if that's simpler. */
const earnedBy = ({ name, condition }: AchievementConfig) => {
  switch (condition.type) {
    case "wins":
      return `Win ${plural(condition.count, "game", "games")}`;
    case "winInEach":
      return `Win a game of ${list(condition.modes.map(modeName))}`;
    case "finished":
      return `Finish ${plural(condition.count, "game", "games")}`;
    case "captures":
      return `Capture ${plural(condition.count, "token", "tokens")}`;
    case "tokensHome":
      return `Get ${plural(condition.count, "token", "tokens")} home`;
    case "streak":
      return `Win ${condition.count.toLocaleString("en")} ${modeName(condition.mode)} games in a row`;
    case "rivals":
      return `Have ${plural(condition.count, "rival", "rivals")}`;
    case "winsAgainstOneRival":
      return `Beat one rival ${plural(condition.count, "time", "times")}`;
    case "toppedWeek":
      return "Top a week's leaderboard";
    case "oneGame":
      return name;
  }
};

export const lockerMessages = {
  heading: "Customise your look",
  parts: {
    title: "Title",
    avatar: "Avatar",
    profileFrame: "Profile frame",
    tokenFinish: "Token finish",
  } satisfies Record<LockerPart, string>,
  // Each part's default, which every Player has.
  defaults: {
    title: "No title",
    avatar: "Your initial",
    profileFrame: "No frame",
    tokenFinish: "No finish",
  } satisfies Record<LockerPart, string>,
  yours: "Yours",
  moreToGet: "More to get",
  equipped: "Equipped",
  // Where something the Player has came from. A Cosmetic bought says nothing.
  origins: {
    default: "None",
    level: (level: number) => `Level ${level} reward`,
    achievement: "Achievement",
    given: "Given",
  },
  // Under something the Player doesn't have yet: that it's locked, after a lock, as the call to action says what unlocks
  // it, or its price, its amount followed by the Coin, and named for screen readers.
  locked: "Locked",
  earnedBy,
  price: (price: number) => price.toLocaleString("en"),
  coins: "coins",
  // The sheet's call to action, for what's selected. Disabled for something for sale, until buying is built (#87).
  comingSoon: "Coming soon",
  equip: (name: string) => `Equip ${name}`,
  // For each part's default, saying what wearing it does.
  wearDefault: {
    title: "Remove title",
    avatar: "Use your initial",
    profileFrame: "Remove frame",
    tokenFinish: "Remove finish",
  } satisfies Record<LockerPart, string>,
  // Disabled, for something locked behind a Level. For an Achievement, it says what earns it.
  reachLevel: (level: number) => `Reach Level ${level}`,
  failed: "That can't be changed right now. Try again in a moment.",
};

export const playerSheetMessages = {
  open: (playerName: string, isOwn: boolean) => isOwn ? "Your profile" : `${playerName}'s profile`,
  guestNoProfile: "Guests don't have a profile, so there are no stats or achievements to show.",
  // In two parts, the first in bold.
  askToSignIn: "Ask them to sign in",
  askToSignInWhy: " so you can start seeing your record against each other.",
  aiPlayerNoProfile: "AI players don't have a profile, so there are no stats or achievements to show.",
  ownGuest: "You're playing as a guest, so you don't have a profile, with stats and achievements, yet.",
  ownGuestSignIn: "Sign in from the start screen to get one.",
  recordHeading: "Your record against them",
};

export const leaderboardMessages = {
  // How long until the weekly reset: "Resets in 3d 4h", "Resets in 4h 12m" or "Resets in 12m".
  resetsIn: (untilReset: number) => {
    const minutes = Math.max(1, Math.ceil(untilReset / 60_000));
    const days = Math.floor(minutes / (24 * 60));
    const hours = Math.floor(minutes / 60) % 24;
    if (days > 0) return `Resets in ${days}d ${hours}h`;
    return `Resets in ${hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`}`;
  },
  thisWeek: "This week",
  // Followed by the XP icon.
  xp: (xp: number) => xp.toLocaleString("en"),
  guestTitle: "Get on the leaderboard",
  guestPitch: "Sign in to earn XP from your games and climb this week's leaderboard.",
  notOnIt: "You're not on it yet this week. Earn XP in a game with another person to get on it.",
  empty: "No one's on it yet this week. Play a game with friends to be the first.",
  failed: "The leaderboard can't be shown right now. Try again in a moment.",
  note: "Leaderboard XP counts only games with at least one other human player.",
};

export const startMessages = {
  tagline: "Play with friends.",
  signIn: "Sign in with Google",
  signInPitch: "Sign in to use your own name, keep your progress and earn coins.",
  signInFailed: "Sign-in isn't working right now. Try again in a moment.",
  playingAs: "You'll play as",
  newName: "Pick a different random name",
  createGame: "Create a game",
  gameCodeLabel: "Join with a game code",
  gameCodePlaceholder: "6-digit code",
  joinGame: "Join",
  invalidJoinLink: "That join link isn't valid. Check it with your friend.",
  joinLinkNoReply: "The connection dropped before you could join. Try joining again.",
};

export const modeMessages = {
  title: "Choose a mode",
  subtitle: "Everyone in this game plays the same mode.",
  legend: "Game mode",
  soon: "Coming soon",
  soonNote: "Coming soon, not available yet",
  createGame: "Create game",
  // Named as the Game modes are, so not in sentence case.
  modes: {
    classic: { name: "Classic", description: "Get all four tokens home to win." },
    quick: { name: "Quick Game", description: "First token home wins." },
    oneKillWin: { name: "One Kill Win", description: "One capture and it's over." },
  },
};

/** A Game mode's name, as Players see it. */
const modeName = (mode: GameMode) => modeMessages.modes[mode].name;

export const lobbyMessages = {
  heading: "Invite friends",
  shareHint: "They join with this code.",
  mode: (mode: GameMode) => `Mode: ${modeName(mode)}`,
  gameCodeLabel: (gameCode: string) => `Game code ${gameCode.split("").join(" ")}`,
  shareJoinLink: "Share join link",
  shareTitle: "Join my game of Ludo",
  copyCode: "Copy code",
  copied: "Copied",
  playersHeading: "Players",
  playerCount: (count: number) => `${count} of ${classicRules.maxPlayers}`,
  host: "Host",
  youAreHost: "You are the host",
  hostAway: "The host is away",
  openPlace: "Waiting for a player…",
  start: (count: number) => `Start with ${count} players`,
  waitingForPlayers: "You can start the game once someone joins.",
  waitingForHost: (hostName: string) => `Waiting for ${hostName} to start`,
  orStartsByItself: `Or it starts by itself when a ${classicRules.maxPlayers}th player joins.`,
};

export const settingsMessages = {
  label: "Settings",
  button: "Settings",
  title: "Settings",
  diceOnLeft: "Dice on the left",
  diceOnLeftDetail: "Handy if you play with your left thumb.",
  autoplay: "Automatic move",
  autoplayDetail: "Moves a token for you when there's only one real option.",
  theme: "Theme",
  themeDetail: "Try a different look.",
  changeTheme: "Change",
  done: "Done",
  followsAccount: "Your settings follow your account to any device you sign in on.",
  keptInBrowser: "Your settings are kept on this device. Sign in and they'll follow you to any device.",
};

export const leaveMessages = {
  asHostInLobby: (otherNames: string[]): LeaveText => ({
    label: "Leave and cancel the game",
    button: "Leave lobby",
    title: "Cancel this game?",
    message: "You're the host, so leaving cancels the game for everyone." +
      (otherNames.length ? ` ${nameList(otherNames)} will be sent back to the start.` : ""),
    stay: "Keep the game open",
    leave: "Leave and cancel",
  }),
  inLobby: {
    label: "Leave the lobby",
    button: "Leave lobby",
    title: "Leave this lobby?",
    message: "Your place opens up for someone else. You can join again with the code while the game hasn't started.",
    stay: "Stay in the lobby",
    leave: "Leave lobby",
  } satisfies LeaveText,
  inPlay: (otherNames: string[], endsStreak: boolean): LeaveText => ({
    label: "Leave the game",
    button: "Leave game",
    title: "Leave this game?",
    message: "You'll forfeit. Your tokens come off the board and your seat stays empty. " + (
      otherNames.length === 1 ? `${nameList(otherNames)} wins.` : `${nameList(otherNames)} keep playing.`
    ) + (endsStreak ? "\nIf you're on a winning streak, it ends." : ""),
    stay: "Stay in the game",
    leave: "Leave and forfeit",
  }),
};

export const boardMessages = {
  subtitle: (mode: GameMode, playerCount: number) => `${modeName(mode)} · ${playerCount} players`,
  playersHeading: "Players",
  emptySeat: "Empty seat",
  left: "Left",
  home: (count: number) => `${count} home`,
  yourTurn: "Your turn",
  waitingForTurn: "Opponent's turn",
  isAway: (playerName: string) => `${firstName(playerName)} is away`,
  rollToStart: "Roll the die to start your turn",
  stillRolling: "Still rolling. Waiting for the result…",
  rollingDie: "Rolling the die",
  rollFailed: "Roll didn't go through. Tap the die to try again",
  retryRoll: "The roll didn't go through. Tap to try again",
  yourTurnShort: "your turn",
  rollAgain: "Roll again",
  rollAgainShort: "roll again",
  rollsAgainShort: "rolls again",
  rollingShort: "rolling…",
  pickToken: "pick a token",
  rolledShort: (number: number) => `Rolled a ${number}`,
  tapToMove: "Tap a highlighted token to move it",
  roll: "Roll",
  dieShowing: (number: number) => `Die showing ${number}`,
  dieRolledBy: (playerName: string, number: number) => `${playerName} rolled a ${number}`,
  // Said of a Cell or Yard, as Players tap those, not single Tokens.
  tokensHere: (groups: (NamedPlayer & { count: number })[]) => {
    const total = groups.reduce((sum, { count }) => sum + count, 0);
    const shares = groups.map(({ playerName, isOwn, count }) => `${count} ${isOwn ? "yours" : `${playerName}'s`}`);
    return `${plural(total, "token", "tokens")} here: ${shares.join(", ")}`;
  },
  moveFromHere: (description: string) => `Move a token from here. ${description}`,
  yardOf: (playerName: string, isOwn: boolean, count: number) =>
    `${isOwn ? "Your" : `${playerName}'s`} yard: ${plural(count, "token", "tokens")}`,
  homeLabel: (counts: (NamedPlayer & { count: number })[]) =>
    `Home: ${counts.map(({ playerName, isOwn, count }) => `${playerName}${isOwn ? " (you)" : ""} ${count}`).join(", ")}`,
};

export const resultMessages = {
  subtitle: (mode: GameMode) => modeName(mode),
  gameOver: "Game over",
  won: "The game is over",
  winner: (playerName: string, isOwn: boolean) => isOwn ? "You win" : `${playerName} wins`,
  allHome: `All ${classicRules.tokensPerSeat} tokens reached home first.`,
  othersLeft: "Everyone else left the game.",
  // Of the Capture that won a One Kill Win Game. `captured` names the owner of each Token it took: usually one, but
  // it can be two, of different Seats.
  capture: (winner: NamedPlayer, captured: NamedPlayer[]) =>
    `${winner.isOwn ? "You" : firstName(winner.playerName)} captured ${list(captured.map(tokenOf))}.`,
  standingsHeading: "Standings",
  // Read after a Player's name in the Standings, for the colour of the bar down their row: their Seat's colour as the
  // viewer sees it, named in seatView.ts.
  seatColour: (colourName: string) => `, ${colourName} Seat`,
  // A Player's Standing. Players who tied show the same one.
  standing: (standing: number) => ordinal(standing),
  // The line under a Player's name in the Standings, after "You" for the viewer.
  guest: "Guest",
  // What the viewer earned, or a Guest would have.
  youEarned: "You earned",
  youWouldHaveEarned: "You'd have earned",
  place: (standing: number) => `${ordinal(standing)} place`,
  coinsEarned: (coins: number) => `+${coins.toLocaleString("en")}`,
  coinsLabel: "coins",
  // Beside the XP icon.
  xpEarned: (xp: number) => `+${xp.toLocaleString("en")}`,
  nothingEarned: "No coins or XP this time",
  calculating: "Working out your coins and XP…",
  failed: "Your coins and XP couldn't be worked out this time.",
  // Why the viewer earned less than their Standing pays against people. `resetsAt` is when the Coin cap resets, from
  // `resetTime`.
  heldBack: (coins: number, resetsAt: string) =>
    `You've reached today's coin cap, so ${plural(coins, "coin", "coins")} ` +
    `${coins === 1 ? "was" : "were"} held back. You can earn coins again from ${resetsAt}. XP isn't capped.`,
  onlyAiOpponents: (xpFraction: number) =>
    `Games against only AI players pay no coins and ${share(xpFraction)} the XP. ` +
    "Play with at least one other person to earn coins.",
  endedEarly: "This game ended too early, when everyone else left, so it doesn't pay anyone.",
  oneKillWinNotWinner: "In One Kill Win, only the winner earns coins. Everyone who finishes still earns XP.",
  // The viewer's Level, and how far they are towards the next.
  levelUp: (level: number) => `You reached level ${level}!`,
  newLevel: "🎉 New level reached! 🎉",
  levelChip: (level: number) => `Level ${level}`,
  level: (level: number) => `Level ${level}`,
  // Followed by the XP icon.
  levelXp: (xp: number, xpForNextLevel: number) => `${xp} / ${xpForNextLevel}`,
  levelXpLabel: (xp: number, xpForNextLevel: number, level: number) =>
    `${xp} of ${xpForNextLevel} XP towards level ${level + 1}`,
  // A Guest's offer to create an Account and claim the Game.
  claim: "Sign in now to keep this game's coins and XP.",
  claimFinePrint: "* For new accounts only",
  backToStart: "Back to start",
  cancelledSubtitle: "Lobby",
  cancelledTitle: "Cancelled",
  cancelled: "Game cancelled",
  cancelledBy: (hostName: string) => `The host, ${hostName}, cancelled this game before it started.`,
};
