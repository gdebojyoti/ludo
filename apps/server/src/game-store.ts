// Where Games are kept. The game service only knows this interface, so the in-memory store (ADR-0004) can be swapped
// for a Postgres one without touching game logic.
import type {
  EarningsSnapshot,
  GameMode,
  GameState,
  Move,
  PayoutSnapshot,
  Roll,
  Seat,
  TitleId,
  TokenPosition,
} from "@ludo/shared";

/** What an Account earned from a won Game, once it has been worked out, or that it couldn't be. */
export type WorkedOutEarnings = Exclude<EarningsSnapshot, { state: "calculating" }>;

export interface Game {
  id: string;
  /** The Game mode whose rules the Game follows, chosen by its Host when they created it. */
  mode: GameMode;
  state: GameState;
  /** Shared by the Host so others can join. Unique among Games in the Lobby, and only used there. */
  gameCode: string;
  hostId: string;
  /** The Players in the Game, in the order they joined. */
  players: GamePlayer[];
  /** The Board, once the Game has started; null in the Lobby. */
  board: GameBoard | null;
  /** When the Game was created, as an ISO 8601 time. */
  createdAt: string;
  /** When the Game was last saved, as an ISO 8601 time. */
  updatedAt: string;
}

export interface GameBoard {
  /** Every Seat at the Board, by number. */
  seats: GameSeat[];
  /** The Seat whose Turn it is. */
  turn: Seat;
  /** Whether the Player whose Turn it is has Rolled, and is yet to Move by `lastRoll`. */
  rolled: boolean;
  /** The latest Roll in the Game; null before the first. */
  lastRoll: Roll | null;
  /** The latest Move in the Game; null before the first. */
  lastMove: Move | null;
  /**
   * When every screen will have played out the latest Roll or Move, as an ISO 8601 time; null before the first. AI
   * Players don't Roll or Move before then (ADR-0008).
   */
  playsOutAt: string | null;
  /** The Seat whose Player won the Game: set exactly when the Game's state is won, and otherwise null. */
  winner: Seat | null;
  /** How many Turns have begun, counting the one in play, or the one the Game ended in. */
  turnsPlayed: number;
}

/** How a Player joined a Game: through the web app, or over MCP as an AI Player (ADR-0008). */
export type JoinedVia = "webApp" | "mcp";

export interface GamePlayer {
  playerId: string;
  /** The Player name they gave when they entered the Game, kept for the whole Game. */
  playerName: string;
  /** How they created or joined the Game, kept for the whole Game. */
  joinedVia: JoinedVia;
  /**
   * The ID of the Account the server knows them by, from when they entered the Game or signed in during it; null for a
   * Guest or an AI Player. Never sent to any Player.
   */
  accountId: string | null;
  /**
   * The Title their Account shows (ADR-0019), as it was when their browser connected before they entered the Game or
   * signed in during it; null for a Guest, an AI Player, or an Account with none.
   */
  titleId: TitleId | null;
  /**
   * What their Account earned from the Game once it was won, or that it couldn't be worked out; null until then, and
   * always for a Guest or an AI Player.
   */
  earnings: WorkedOutEarnings | null;
  /**
   * What their Standing pays, before the Coin cap, and why it's less than against humans, if it is, worked out as the
   * Game is won, for an Account and a Guest alike; null until then, and always for an AI Player.
   */
  payout: PayoutSnapshot | null;
  /** The names of the Achievements their Account earned as the Game ended (ADR-0019); none until then. */
  achievements: string[];
}

export interface GameSeat {
  /** The player ID of the Player in this Seat, or null if it's empty. */
  playerId: string | null;
  /** The Player name of the Player who Left this Seat during play, emptying it for the rest of the Game; else null. */
  leaverName: string | null;
  /** How many Tokens the Player who Left this Seat had brought Home when they Left; else null. */
  leaverTokensHome: number | null;
  /** How many opponents' Tokens the Seat's Player Captured, kept if they Leave it. */
  captures: number;
  /** How the Player given this Seat joined the Game, kept if they Leave it; null if no Player was given it. */
  joinedVia: JoinedVia | null;
  /**
   * The ID of the Account the server knows the Seat's Player by, kept if they Leave it; null for a Guest, an AI Player,
   * or a Seat no Player was given. Never sent to any Player.
   */
  accountId: string | null;
  /** The Title the Seat's Player's Account shows, as their `GamePlayer` has it, kept if they Leave it. */
  titleId: TitleId | null;
  /**
   * How many Turns the Seat's Player has begun, counting the one in play, kept if they Leave it. The winner's are the
   * Game's Rounds (ADR-0018).
   */
  turns: number;
  /** Where each of the Seat's Tokens is. An empty Seat has none. */
  tokens: TokenPosition[];
}

export interface GameStore {
  /** Adds the Game, or replaces the one with the same ID. */
  save: (game: Game) => Promise<void>;
  /** The Game the Player is in, if it's active: a Player is in at most one active Game. */
  findActiveGameByPlayer: (playerId: string) => Promise<Game | undefined>;
  /** The newest Game the Player is still in, whatever its state, so one that has ended is still found. */
  findLastGameByPlayer: (playerId: string) => Promise<Game | undefined>;
  /** Every active Game with a Player known by this Account. It can be in more than one, from different browsers. */
  findActiveGamesByAccount: (accountId: string) => Promise<Game[]>;
  findLobbyGameByCode: (gameCode: string) => Promise<Game | undefined>;
  /** Up to `limit` Games, whatever their state, the newest created first. */
  findNewestGames: (limit: number) => Promise<Game[]>;
  /** How many Games there are, whatever their state. */
  countGames: () => Promise<number>;
}

export const createMemoryGameStore = (): GameStore => {
  const games = new Map<string, Game>();

  return {
    save: async (game) => {
      games.set(game.id, copy(game));
    },
    findActiveGameByPlayer: async (playerId) => {
      const game = [...games.values()].find((game) => isActive(game) && isPlayerIn(game, playerId));
      return game && copy(game);
    },
    findLastGameByPlayer: async (playerId) => {
      const game = [...games.values()].reverse().find((game) => isPlayerIn(game, playerId));
      return game && copy(game);
    },
    findActiveGamesByAccount: async (accountId) => {
      return [...games.values()]
        .filter((game) => isActive(game) && game.players.some((player) => player.accountId === accountId))
        .map(copy);
    },
    findLobbyGameByCode: async (gameCode) => {
      const game = [...games.values()].find((game) => game.state === "lobby" && game.gameCode === gameCode);
      return game && copy(game);
    },
    findNewestGames: async (limit) => {
      // A Map keeps its keys in the order they were first set, which saving a Game again doesn't change, so this is
      // the order the Games were created in.
      return [...games.values()].reverse().slice(0, limit).map(copy);
    },
    countGames: async () => games.size,
  };
};

/** Whether the Game is still going, rather than ended. The Lobby counts. */
export const isActive = (game: Game) => game.state === "lobby" || game.state === "playing";

/** The Game's Player with this player ID, if one of its Players has it. */
export const findPlayer = (game: Game, playerId: string | null): GamePlayer | undefined => {
  return game.players.find((player) => playerId !== null && player.playerId === playerId);
};

const isPlayerIn = (game: Game, playerId: string) => game.players.some((player) => player.playerId === playerId);

// Hands out copies, so changing a Game only takes effect once it's saved, as with a database.
const copy = (game: Game): Game => structuredClone(game);
