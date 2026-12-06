// How a Game looks to one of its Players.
import {
  legalMoves,
  standings,
  titleConfig,
  type EarningsSnapshot,
  type SeatEarnings,
  type GameSnapshot,
  type EquippedCosmetics,
  type SnapshotBoard,
  type SnapshotPlayer,
  type SnapshotSeat,
  type TitleId,
} from "@ludo/shared";

import type { Game, GameBoard, GamePlayer, GameSeat } from "./game-store.js";

/** What a snapshot reads of a Game's Players as it's made, rather than from the Game, so it's never stale. */
export interface PlayersNow {
  /** Whether the Player with this player ID is Away, with no tab connected. */
  isAway: (playerId: string) => boolean;
  /** The Cosmetics the Account with this ID has equipped, as every Player sees them; none without an Account. */
  cosmeticsOf: (accountId: string | null) => EquippedCosmetics;
}

/**
 * The Game as this Player sees it, with who's Away, and what each Player has equipped, right now. Never includes a player
 * ID: the ID is the only proof of who a Player is.
 */
export const toSnapshot = (game: Game, playerId: string, playersNow: PlayersNow): GameSnapshot => {
  const viewer = game.players.find((player) => player.playerId === playerId);
  return {
    mode: game.mode,
    state: game.state,
    gameCode: game.state === "lobby" ? game.gameCode : null,
    isHost: game.hostId === playerId,
    players: game.players.map((player) => toSnapshotPlayer(game, player, playersNow)),
    board: game.board && toSnapshotBoard(game, game.board, playerId, playersNow),
    earnings: toSnapshotEarnings(game, viewer),
    payout: game.state === "won" ? viewer?.payout ?? null : null,
    claimable: isClaimable(game, viewer),
    achievements: viewer?.achievements ?? [],
  };
};

/**
 * Whether the Player, if they're still in the Game, can claim it by creating an Account: a Guest who joined through
 * the web app, once it's won. A Player who Left is no longer in it.
 */
const isClaimable = (game: Game, player: GamePlayer | undefined): boolean => {
  return game.state === "won" && player?.joinedVia === "webApp" && player.accountId === null;
};

/**
 * What the Player's Account earned from the Game, being worked out from the moment it's won until the server has paid
 * it. None for a Guest or an AI Player, or before the Game is won.
 */
const toSnapshotEarnings = (game: Game, player: GamePlayer | undefined): EarningsSnapshot | null => {
  if (game.state !== "won" || !player || player.accountId === null) return null;
  return player.earnings ?? { state: "calculating" };
};

/** One of the Game's Players, as every Player sees them. */
export const toSnapshotPlayer = (game: Game, player: GamePlayer, playersNow: PlayersNow): SnapshotPlayer => {
  return {
    playerName: player.playerName,
    isHost: player.playerId === game.hostId,
    away: playersNow.isAway(player.playerId),
    signedIn: player.accountId !== null,
    aiPlayer: player.joinedVia === "mcp",
    title: titleName(player.titleId),
    cosmetics: playersNow.cosmeticsOf(player.accountId),
  };
};

/**
 * What the Account of the Seat's Player earned from the Game, as every Player sees it: its Coins and XP, but not what
 * the Coin cap did. None for a Guest, an AI Player, a Player who Left, or an empty Seat.
 */
const toSeatEarnings = (game: Game, player: GamePlayer | undefined): SeatEarnings | null => {
  const earnings = toSnapshotEarnings(game, player);
  if (earnings?.state !== "paid") return earnings;
  return { state: "paid", coins: earnings.coins, xp: earnings.xp };
};

/** One of the Seats at the Game's Board, with its Standing, as every Player sees it. */
const toSnapshotSeat = (game: Game, seat: GameSeat, standing: number | null, playersNow: PlayersNow): SnapshotSeat => {
  const player = game.players.find((other) => seat.playerId !== null && other.playerId === seat.playerId);
  return {
    playerName: player?.playerName ?? seat.leaverName,
    left: seat.leaverName !== null,
    away: seat.playerId !== null && playersNow.isAway(seat.playerId),
    signedIn: seat.accountId !== null,
    aiPlayer: seat.joinedVia === "mcp",
    title: titleName(seat.titleId),
    cosmetics: playersNow.cosmeticsOf(seat.accountId),
    tokens: seat.tokens,
    standing,
    earnings: toSeatEarnings(game, player),
  };
};

/** Every Seat at the Game's Board, by number, as every Player sees it. */
export const toSnapshotSeats = (game: Game, board: GameBoard, playersNow: PlayersNow): SnapshotSeat[] => {
  const seatStandings = standingsAt(board);
  return board.seats.map((seat, index) => toSnapshotSeat(game, seat, seatStandings[index] ?? null, playersNow));
};

/** Each Seat's Standing at the Game's Board, by Seat, once the Game is won; until then, all null. */
export const standingsAt = (board: GameBoard): (number | null)[] => {
  if (board.winner === null) return board.seats.map(() => null);
  const finalSeats = board.seats.map((seat) => {
    const taken = seat.playerId !== null || seat.leaverName !== null;
    return taken ? { left: seat.leaverName !== null, tokens: seat.tokens } : null;
  });
  return standings(finalSeats, board.winner);
};

const toSnapshotBoard = (game: Game, board: GameBoard, playerId: string, playersNow: PlayersNow): SnapshotBoard => {
  const seat = board.seats.findIndex((seat) => seat.playerId === playerId);
  const ownTokens = board.seats[seat]?.tokens ?? [];
  // Only the Player whose Turn it is has a Roll to Move by, once they've Rolled.
  const rollToMove = board.rolled && board.turn === seat ? board.lastRoll : null;
  return {
    seat,
    seats: toSnapshotSeats(game, board, playersNow),
    turn: board.turn,
    rolled: board.rolled,
    lastRoll: board.lastRoll,
    lastMove: board.lastMove,
    moves: rollToMove ? legalMoves(game.mode, seat, ownTokens, rollToMove.number) : [],
    // A Roll that leaves no Move passes the Turn, and a Move that earns no Roll does too, so the only way the latest
    // Roll is still the Seat's whose Turn it is, with no Move left to make, is a Move that earned another Roll.
    extraRoll: game.state === "playing" && !board.rolled && board.lastRoll?.seat === board.turn,
    winner: board.winner,
  };
};

/**
 * What every Player is shown of a Title: its name, from the config, sent as it's written so a web app older than the
 * server still shows a Title added since. None for no Title.
 */
export const titleName = (titleId: TitleId | null): string | null => {
  return titleId === null ? null : titleConfig[titleId].name;
};
