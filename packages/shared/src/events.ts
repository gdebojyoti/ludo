// The Socket.IO event contract between the web app and the server.
// Both sides type their sockets with these, so a change here is checked on both.
import type { EquippedCosmetics, ShownCosmetics, Slot } from "./cosmetics.js";
import type { PayoutReason, Prize } from "./economy.js";
import type { GameMode, Seat, SeatToken, TokenPosition } from "./rules.js";
import type { Settings } from "./settings.js";
import type { TitleId } from "./titles.js";

/**
 * The Account a browser is signed in to, as its own Player sees it. Never its Account ID, or anything else that
 * identifies it outside Ludo.
 */
export interface AccountSnapshot {
  /**
   * The Account's Player name, its Google name, cut to `playerNameMaxLength`, by which the server enters it in every
   * Game, whatever Player name the web app sends. Null if its Google name has nothing in it to show, when the server
   * uses the one the web app sends.
   */
  playerName: string | null;
  /**
   * The settings the Account has changed, on any browser, the latest change to each winning. Those it never has are left
   * out, so the browser keeps its own.
   */
  settings: Partial<Settings>;
  /**
   * The id of the Theme Cosmetic the Account has equipped, shown in place of the settings' theme; null for none. Only ever
   * sent to the Account's own tabs.
   */
  equippedTheme: string | null;
  /** The id of the Avatar the Account has equipped, for its own Player's avatar outside a Game; null for none. */
  equippedAvatar: string | null;
  /** The id of the Profile frame the Account has equipped, likewise; null for none. */
  equippedProfileFrame: string | null;
}

/**
 * What the web app sends the server as a tab connects, as Socket.IO's `auth`. Anything else in it is ignored, and so is
 * a value it can't have.
 */
export interface HandshakeAuth {
  /**
   * True when the browser has just signed in to an Account it created to claim a Game, from the Result screen of a won
   * Game its Player didn't Leave, while it's still on that screen (see `GameSnapshot.claimable`). The server takes the
   * web app's word for it: an Account that Ludo is seeing for the first time, wherever it was created, gets the
   * config's `claimExtra` with its Sign-up bonus, once. An Account Ludo has seen before claims nothing. Ludo sees an
   * Account on the first connection signed in to it, so the claim must come with that one: a tab that connects first
   * without it, such as another tab of the game, gives the claim up.
   */
  claimGame?: boolean;
  /**
   * True while the tab shows a Game that has ended, on its Result screen or as cancelled. A connection that opens with
   * it, as one does when the tab Rejoins after its connection dropped, is sent the Player's newest Game again if that
   * one has ended, with what each Account earned as it stands then, rather than told the Player has no active Game, so
   * earnings worked out while the tab was away still reach it. Its Socket.IO `auth` is read again on each connection.
   */
  showingEndedGame?: boolean;
}

/**
 * Stages a Game goes through: in the Lobby, in play once it has started, then won by the first Player to do what its
 * Game mode asks, such as bringing all their Tokens Home in Classic, or cancelled by its Host Leaving the Lobby. A
 * Game in the Lobby or in play is active; a won or cancelled one has ended.
 */
export type GameState = "lobby" | "playing" | "won" | "cancelled";

/** A Game as one Player sees it. The server sends a fresh one after every change, and it replaces the last. */
export interface GameSnapshot {
  /** The Game mode whose rules the Game follows. */
  mode: GameMode;
  state: GameState;
  /** The six-digit Game code the Host shares, while the Game is in the Lobby; otherwise null. */
  gameCode: string | null;
  /** Whether the Player viewing this snapshot is the Host. */
  isHost: boolean;
  /** The Game's Players, in the order they joined. */
  players: SnapshotPlayer[];
  /** The Board, once the Game has started; null in the Lobby. */
  board: SnapshotBoard | null;
  /**
   * What the viewer's Account earned from the Game, once it's won. Null for a Guest or an AI Player, and before the Game
   * is won. Never anyone else's.
   */
  earnings: EarningsSnapshot | null;
  /**
   * What the viewer's Standing pays, once the Game is won, worked out from the Game alone, before the Coin cap, and why
   * it's less than it would be against humans, if it is. For an Account, what the Coin cap was applied to; for a Guest,
   * what an Account would have earned. Null for an AI Player, and before the Game is won.
   */
  payout: PayoutSnapshot | null;
  /**
   * Whether the viewer can claim the Game by creating an Account from its Result screen right away: true for a Guest
   * who didn't Leave it, once it's won, whatever it paid them. A claim doesn't pay the Game: it adds the config's
   * `claimExtra` to the new Account's Sign-up bonus (see `HandshakeAuth`). False for an Account, an AI Player, and
   * before the Game is won. A Guest who Left is never sent the won Game.
   */
  claimable: boolean;
  /**
   * The names of the Achievements the viewer's Account earned as the Game ended (ADR-0019), the newest first, sent in a
   * later snapshot than the one that ends the Game. Empty until then, if there are none, and for a Guest or an AI Player.
   * Never anyone else's.
   */
  achievements: string[];
}

/** What a Player's Standing in a won Game pays, before the Coin cap, and why it's less than it would be, if it is. */
export interface PayoutSnapshot extends Prize {
  reason: PayoutReason | null;
}

/**
 * What an Account earned from a won Game, as its Player sees it. The snapshot that ends the Game says it's being worked
 * out, and a later one what it was, or that it couldn't be worked out, such as while the database is down. A Player who
 * has gone on to another Game by then isn't sent the later one. A tab that Rejoins while showing the won Game is sent it
 * again, with its earnings as they stand then (see `HandshakeAuth.showingEndedGame`).
 */
export type EarningsSnapshot =
  | { state: "calculating" }
  | ({ state: "paid" } & Earnings)
  | { state: "failed" };

/**
 * What an Account earned from a won Game, as every Player sees it on its Seat: its Coins and XP, but not what the Coin
 * cap held back or has left, which only its own Player sees.
 */
export type SeatEarnings =
  | { state: "calculating" }
  | { state: "paid"; coins: number; xp: number }
  | { state: "failed" };

/** What an Account earned from a won Game, after the Coin cap. */
export interface Earnings {
  coins: number;
  xp: number;
  /** The Coins the Game would have paid that the Coin cap held back. */
  coinsHeldBack: number;
  /** How many more Coins the Account can earn from Games today, before the Coin cap resets. */
  coinCapLeft: number;
  /** The Account's Coin balance and all the XP it has, once the Game paid it, this Game's Coins and XP included. */
  balance: Prize;
}

/** The Board as one Player sees it. */
export interface SnapshotBoard {
  /** The Seat of the Player viewing this snapshot. */
  seat: Seat;
  /** Every Seat at the Board, by number. */
  seats: SnapshotSeat[];
  /** The Seat whose Turn it is. */
  turn: Seat;
  /** Whether the Player whose Turn it is has Rolled, and is yet to Move. */
  rolled: boolean;
  /** The latest Roll in the Game, still shown after its Turn passes; null before the first. */
  lastRoll: Roll | null;
  /** The latest Move in the Game; null before the first. */
  lastMove: Move | null;
  /**
   * The viewer's Tokens that can Move by their Roll, by their place in the Seat's list of Tokens, once they've Rolled
   * on their Turn. Empty for everyone else, and before they Roll.
   */
  moves: number[];
  /**
   * Whether the Player whose Turn it is Rolls again in it, after a Move that earned another Roll, and is yet to.
   * Shown to everyone.
   */
  extraRoll: boolean;
  /** The Seat whose Player won the Game: set exactly when the Game's state is won, and otherwise null. */
  winner: Seat | null;
}

/** A Roll, by the Seat whose Turn it was. */
export interface Roll {
  seat: Seat;
  /** The number Rolled, from 1 up to `dieFaces`. */
  number: number;
  /** Which of the Game's Rolls this is, counting from 0, so a new Roll can be told from the last one. */
  index: number;
}

/** The index the Game's next Roll, or next Move, gets: one past the latest, or 0 if there's none yet. */
export const indexAfter = (latest: Roll | Move | null) => (latest?.index ?? -1) + 1;

/** A Move, by the Seat whose Turn it was. */
export interface Move {
  seat: Seat;
  /** Which of the Seat's Tokens Moved, by its place in the Seat's list of Tokens. */
  token: number;
  from: TokenPosition;
  to: TokenPosition;
  /** The opponents' Tokens the Move Captured, from the Cell it ended on, each now back in its Yard. */
  captured: SeatToken[];
  /** Which of the Game's Moves this is, counting from 0, so a new Move can be told from the last one. */
  index: number;
}

/** One of a Game's Players, as every Player sees them. Never their player ID: that's the only proof of who they are. */
export interface SnapshotPlayer {
  playerName: string;
  isHost: boolean;
  /** Whether the Player is Away: in the Game, with no tab connected to it right now. */
  away: boolean;
  /** Whether the Player is signed in to an Account, rather than a Guest or an AI Player. Never which Account. */
  signedIn: boolean;
  /** Whether the Player is an AI Player, who joined over MCP (ADR-0008). */
  aiPlayer: boolean;
  /**
   * The name of the Title their Account shows (ADR-0019), as it was when they entered the Game or signed in to it; null
   * for a Guest, an AI Player, or an Account with no Title.
   */
  title: string | null;
  /** The Cosmetics their Account has equipped, as it has them now; none for a Guest or an AI Player. */
  cosmetics: ShownCosmetics;
}

/** One of the Seats at the Board, as every Player sees it. */
export interface SnapshotSeat {
  /** The Player name of the Player in this Seat, or of the Player who Left it; null if nobody has sat in it. */
  playerName: string | null;
  /** Whether the Seat's Player Left during play, emptying it for the rest of the Game. */
  left: boolean;
  /** Whether the Seat's Player is Away: still in it, with no tab connected right now. False for an empty Seat. */
  away: boolean;
  /**
   * Whether the Seat's Player is signed in to an Account, or was when they Left it, rather than a Guest or an AI Player.
   * Never which Account. False for an empty Seat.
   */
  signedIn: boolean;
  /** Whether the Seat's Player is an AI Player, who joined over MCP (ADR-0008). False for an empty Seat. */
  aiPlayer: boolean;
  /**
   * The name of the Title the Seat's Player's Account shows (ADR-0019), kept if they Leave it, as their Player name is;
   * null for a Guest, an AI Player, an Account with no Title, or an empty Seat.
   */
  title: string | null;
  /**
   * The Cosmetics the Seat's Player's Account has equipped, as it has them now, even if they Left it; none for a Guest, an
   * AI Player, or an empty Seat. The Token finish is drawn over the colour each viewer's screen gives the Seat (ADR-0011).
   */
  cosmetics: ShownCosmetics;
  /** Where each of the Seat's Tokens is. An empty Seat has none. */
  tokens: TokenPosition[];
  /**
   * The Seat's Standing, counting from 1, once the Game is won: Seats that tie share one. Null for a Seat nobody sat
   * in, and before the Game is won.
   */
  standing: number | null;
  /**
   * What the Seat's Player's Account earned from the Game, once it's won. Null for a Guest, an AI Player, a Player who
   * Left, an empty Seat, and before the Game is won.
   */
  earnings: SeatEarnings | null;
}

/**
 * A Player in the viewer's newest Game, the one it shows: by their Seat, once the Game has started, as the Board and
 * the Result screen show them, or by their place in `GameSnapshot.players`, as the Lobby lists them.
 */
export type PlayerInGame = { seat: Seat } | { player: number };

/** Whose Profile to open: a Player in the viewer's newest Game, or the Account with a Profile ref. */
export type ProfileOf = PlayerInGame | { profileRef: string };

/**
 * An Account's stats in one Game mode, from the results of the Games it finished in it that count (ADR-0018), those it
 * Left included.
 */
export interface ModeStats {
  played: number;
  won: number;
  /** The opponents' Tokens it Captured, in all of them. */
  captures: number;
  /** Its Tokens it brought Home, in all of them. */
  tokensHome: number;
}

/**
 * One Account's record against another, from the finished Games they both played, as Accounts, that count (ADR-0018): a
 * win for each such Game the one won, and a loss for each the other won. A Game a third Player won counts as neither.
 */
export interface RecordAgainst {
  wins: number;
  losses: number;
}

/** What any Player can see of an Account: its Profile, as the sheet opened from its Player in a Game shows it. */
export interface ProfileSnapshot {
  /** Its Player name, its Google name; null if that has nothing in it to show. */
  playerName: string | null;
  /** The name of the Title it shows (ADR-0019), which its Player picked. Null for none. */
  title: string | null;
  /** The Cosmetics it has equipped, but never its Theme. */
  cosmetics: ShownCosmetics;
  /** Its Level, from all the XP it has. */
  level: number;
  stats: Record<GameMode, ModeStats>;
  /** The names of the Achievements it has earned, the newest first. */
  achievements: string[];
  /** The viewer's record against it. Null on the viewer's own Profile, and for a viewer who is a Guest. */
  record: RecordAgainst | null;
}

/** Another Account the viewer's Account has played a finished Game with, and the viewer's record against it. */
export interface RivalSnapshot extends RecordAgainst {
  /** Its Player name, its Google name; null if that has nothing in it to show. */
  playerName: string | null;
  /** The Avatar it has equipped, by its id in the economy config; null for the default. */
  avatar: string | null;
  /** The Profile frame it has equipped, by its id in the economy config; null for none. */
  profileFrame: string | null;
  /** What its Profile is opened by, with `playerProfile`. Null if Ludo has no record of seeing the Account. */
  profileRef: string | null;
}

/**
 * What only the viewer sees of their own Account's Profile, beside its Player name, which comes with `account`, and its
 * Coins and XP, which come with `balance`.
 */
export interface OwnProfileSnapshot {
  /** The name of the Title it shows (ADR-0019), which its Player picked. Null for none. */
  title: string | null;
  /** The Cosmetics it has equipped, as everyone sees them, so never its Theme. */
  cosmetics: ShownCosmetics;
  stats: Record<GameMode, ModeStats>;
  /** The names of the Achievements it has earned, the newest first. */
  achievements: string[];
  /**
   * Its Rivals, at most `maxRivals`: those it has played the most finished Games with first, then those it played
   * most recently. AI Players and Guests are never Rivals.
   */
  rivals: RivalSnapshot[];
}

/** An Account on the Leaderboard, as any Player sees it, never with its Account ID. */
export interface LeaderboardEntry {
  /** Counting from 1: Accounts on the same XP share one, and the next is placed after all of them, as Standings are. */
  place: number;
  /** Its Player name, its Google name; null if that has nothing in it to show. */
  playerName: string | null;
  /** The Avatar it has equipped, by its id in the economy config; null for the default. */
  avatar: string | null;
  /** The Profile frame it has equipped, by its id in the economy config; null for none. */
  profileFrame: string | null;
  /** Its Level, from all the XP it has. */
  level: number;
  /** The XP it has earned this week, in Games with at least one other human Player. */
  xp: number;
  /** What its Profile is opened by, with `playerProfile`. */
  profileRef: string;
}

/**
 * This week's Leaderboard, from Wednesday 00:00 IST (see `weekStartedAt`): the Accounts that have earned XP in Games with
 * at least one other human Player, the most first, those on the same XP listed by who reached it first.
 */
export interface LeaderboardSnapshot {
  /** The top Accounts, at most the economy config's `leaderboardSize`. */
  top: LeaderboardEntry[];
  /** The viewer's own place, in the top or below it. Null for a Guest, or an Account with no XP on it this week. */
  own: LeaderboardEntry | null;
}

/** A Cosmetic in the viewer's Locker, by its id in the economy config. */
export interface LockerCosmetic {
  cosmeticId: string;
  /** The Level that gave it; null for one bought. */
  level: number | null;
}

/** A Title in the viewer's Locker, by its id in the Titles config. */
export interface LockerTitle {
  titleId: TitleId;
  /**
   * The Achievement that gave it, by its id in the Achievements config, or the one it had there before it was dropped;
   * null for one Ludo's owner gave.
   */
  achievementId: string | null;
}

/**
 * The Cosmetics the viewer's own Account owns, and has equipped, and the Titles it holds, and shows (ADR-0019). Any
 * since dropped from their config are left out.
 */
export interface LockerSnapshot {
  /** The Cosmetics it owns, by Slot, the first it got first. */
  owned: Record<Slot, LockerCosmetic[]>;
  equipped: EquippedCosmetics;
  /** The Titles it holds, the first it got first. */
  titles: LockerTitle[];
  /** The Title it shows; null for none. */
  shownTitle: TitleId | null;
}

/** The most Rivals an Account's own Profile lists. */
export const maxRivals = 10;

/**
 * Why the server refused a command. Each reason is added with the first command that can give it, except
 * `serverError`, which any command but `ping` can give.
 */
export type RejectionReason =
  | "accountAlreadyInGame"
  | "alreadyInActiveGame"
  | "alreadyRolled"
  | "cosmeticAlreadyOwned"
  | "cosmeticNotForSale"
  | "cosmeticNotOwned"
  | "gameCodeNotFound"
  | "gameNotInLobby"
  | "gameNotInPlay"
  | "illegalMove"
  | "invalidGameMode"
  | "invalidPlayerName"
  | "invalidSettings"
  | "invalidSlot"
  | "noActiveGame"
  | "noProfile"
  | "notEnoughCoins"
  | "notEnoughPlayers"
  | "notHost"
  | "notRolled"
  | "notSignedIn"
  | "notYourTurn"
  /** Something went wrong on the server, not with the command. */
  | "serverError"
  | "titleNotHeld";

/** The server's answer to a command: success with its result, or a refusal with the reason. */
export type Acknowledgement<Result extends object = object> =
  | ({ ok: true } & Result)
  | { ok: false; reason: RejectionReason };

/**
 * Events the web app sends to the server. Each is answered through its last argument, a callback, and one sent without
 * a callback is dropped. Any arguments besides the callback that it doesn't expect are ignored.
 */
export interface ClientToServerEvents {
  /** Checks the server is answering; the server acknowledges with `"pong"`. */
  ping: (ack: (reply: "pong") => void) => void;
  /**
   * Creates a Game in the Lobby, following this Game mode, with this Player as its Host, shown by this Player name.
   * Refused if the Player is already in an active Game, the Player name, once trimmed, is empty or longer than
   * `playerNameMaxLength`, or the Game mode isn't one of `gameModes`. Sent with no Game mode, as by a web app from
   * before Game modes, it creates a Classic Game.
   */
  createGame: (
    playerName: string,
    mode: GameMode,
    ack: (reply: Acknowledgement<{ game: GameSnapshot }>) => void,
  ) => void;
  /**
   * Joins the Game in the Lobby with this Game code, shown by this Player name. Refused for the same Player names as
   * `createGame`, if the Player is already in an active Game, if no Game in the Lobby has the code, or if the browser's
   * Account is already in it, from another browser. The join that fills the Lobby starts the Game, so a full Game is no
   * longer in it.
   */
  joinGame: (
    gameCode: string,
    playerName: string,
    ack: (reply: Acknowledgement<{ game: GameSnapshot }>) => void,
  ) => void;
  /**
   * Starts the Player's Game in the Lobby, giving out the Seats and picking who goes first. Refused unless the Player
   * is its Host, and it has at least `classicRules.minPlayers` Players.
   */
  startGame: (ack: (reply: Acknowledgement) => void) => void;
  /**
   * Leaves the Player's active Game. A Host Leaving the Lobby cancels the Game. Leaving during play forfeits: the
   * Player's Tokens come off the Board, their Seat stays empty, the Turn passes if it was theirs, and if only one
   * Player remains, they win. Refused if they have no active Game.
   */
  leaveGame: (ack: (reply: Acknowledgement) => void) => void;
  /**
   * Rolls the die for the Player on their Turn. If no Token can Move by the Roll, the Turn passes. Refused unless the
   * Player's Game is in play, it's their Turn, and they haven't Rolled yet.
   */
  roll: (ack: (reply: Acknowledgement) => void) => void;
  /**
   * Moves the Player's Token, by its place in their Seat's list of Tokens, by their Roll, Capturing any opponents'
   * Tokens it can. A Move that used a 6, made a Capture, or brought a Token Home lets the Player Roll again; any
   * other passes the Turn. A Move that brings the Seat's last Token Home wins, and ends the Game.
   * Refused unless the Player's Game is in play, it's their Turn, they've Rolled, and the Move is one of their legal
   * Moves.
   */
  move: (token: number, ack: (reply: Acknowledgement) => void) => void;
  /**
   * Keeps a change to some of the settings of the Account the browser is signed in to, the others as they were, and
   * sends the Account, with its settings, to every tab signed in to it, on every browser, this one included. Choosing a
   * theme takes off the Account's equipped Theme, if it has one. Refused if the browser isn't signed in, or the change
   * isn't an object or gives a setting a value it can't have. Anything else in it is left out.
   */
  changeSettings: (changed: Partial<Settings>, ack: (reply: Acknowledgement) => void) => void;
  /**
   * The Profile of a Player in the viewer's newest Game, the one the tab shows, even if it has ended, or of the Account
   * with a Profile ref, from the Leaderboard or the viewer's Rivals, with the viewer's record against them. A Player who
   * Left during play is still found by their Seat. Refused with `noProfile` if the Game has no such Player, or they're a
   * Guest or an AI Player, or no Account has the Profile ref.
   */
  playerProfile: (
    player: ProfileOf,
    ack: (reply: Acknowledgement<{ profile: ProfileSnapshot }>) => void,
  ) => void;
  /** The viewer's own Profile, with their Rivals. Refused if the browser isn't signed in. */
  ownProfile: (ack: (reply: Acknowledgement<{ profile: OwnProfileSnapshot }>) => void) => void;
  /** This week's Leaderboard, with the viewer's own place, which any Player can see, a Guest too. */
  leaderboard: (ack: (reply: Acknowledgement<{ leaderboard: LeaderboardSnapshot }>) => void) => void;
  /** The viewer's own Locker. Refused if the browser isn't signed in. */
  locker: (ack: (reply: Acknowledgement<{ locker: LockerSnapshot }>) => void) => void;
  /**
   * Buys the Cosmetic with this id with the Account's Coins, and puts it in its Locker, not yet equipped. The Account's
   * new balance is sent to every tab signed in to it. Refused if the browser isn't signed in, the Cosmetic isn't for
   * sale, or the Account already owns it or can't afford it.
   */
  buyCosmetic: (cosmeticId: string, ack: (reply: Acknowledgement) => void) => void;
  /**
   * Equips the Cosmetic with this id in its Slot, in place of any other, or with null goes back to the Slot's default.
   * Everyone in an active Game with the Account is sent it again, or for a Theme, every tab signed in to the Account is
   * sent the Account. Refused if the browser isn't signed in, there's no such Slot, or the Account owns no such Cosmetic
   * for it.
   */
  equipCosmetic: (slot: Slot, cosmeticId: string | null, ack: (reply: Acknowledgement) => void) => void;
  /**
   * Shows the Title with this id on the Account's Profile (ADR-0019), in place of any other, or with null shows none.
   * Refused if the browser isn't signed in, or the Account holds no such Title.
   */
  showTitle: (titleId: string | null, ack: (reply: Acknowledgement) => void) => void;
}

/** Events the server sends to the web app. */
export interface ServerToClientEvents {
  /**
   * The Player's Game, sent when they connect while in an active Game, or while the tab shows a Game that has ended and
   * it's still their newest (see `HandshakeAuth.showingEndedGame`), and after every change to it, including one of its
   * Players becoming Away or coming back.
   */
  game: (game: GameSnapshot) => void;
  /**
   * Sent when a Player connects without an active Game, so the web app shows the start screen, unless the tab shows a
   * Game that has ended and is sent it again instead.
   */
  noActiveGame: () => void;
  /**
   * The Account the browser is signed in to, or null for a Guest, sent as soon as the tab connects, before its Game, and
   * again whenever the Account's settings or its Theme change, on any browser.
   */
  account: (account: AccountSnapshot | null) => void;
  /**
   * The Coin balance of the Account the browser is signed in to, and all the XP it has, sent as soon as the tab
   * connects, after the Account and before its Game, and to every tab signed in to it, on every browser, whenever a Game
   * pays it or it earns an Achievement, before the Game that says what it earned, and whenever it buys a Cosmetic. Null
   * if they can't be read, such as while the database is down. Never sent to a Guest.
   */
  balance: (balance: Prize | null) => void;
}
