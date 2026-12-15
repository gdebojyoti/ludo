// What the Board plays out as each snapshot, reply and timer comes in, as pure functions of the playback's state.
// useBoardPlayback keeps the state and runs the timers.
import { indexAfter, type Move, type Roll, type Seat, type SeatToken, type SnapshotBoard } from "@ludo/shared";

/** A Token Moving by a Roll, as the Board draws it sliding. */
export interface TokenMoving {
  seat: Seat;
  /** Which of the Seat's Tokens, by its place in the Seat's list of Tokens. */
  token: number;
  /** The number it Moves by. */
  number: number;
}

/**
 * A Roll or Move playing out on the Board, before the Board shows what came after it. Every tab plays out each Roll
 * and Move, except a Roll the viewer tapped in it, which BoardScreen plays out as it starts before the server Rolls.
 */
export interface Playback {
  /** The Seat whose Roll or Move it is. */
  seat: Seat;
  /** The Board as it was before, shown while it plays out. */
  board: SnapshotBoard;
  /** A Roll: the die tumbles, then lands on the number. */
  roll?: { number: number; landed: boolean };
  /**
   * A Token sliding, a Cell at a time. The viewer's own Token, once it's arrived, waits there for the server's
   * snapshot of its Move.
   */
  move?: TokenMoving & { arrived: boolean };
  /** The Tokens returning to their Yards, once the Token that Captured them has arrived. */
  returning?: SeatToken[];
}

export interface PlaybackState {
  /** The latest snapshot, once what it brings has started playing out. */
  seen: SnapshotBoard;
  playback: Playback | undefined;
  /** The indexes the viewer's own Roll and Move, tapped in this tab, will get, until their snapshots arrive. */
  ownRoll?: number;
  ownMove?: number;
  /** Whether the server's reply to the viewer's Move has come, ahead of the snapshot it's meant to follow. */
  ownMoveReplied?: true;
}

/** How the viewer's tab is seeing the Board: out of sight, or with motion reduced, each change is shown at once. */
export interface Viewing {
  hidden: boolean;
  reducedMotion: boolean;
}

export const startingState = (board: SnapshotBoard): PlaybackState => ({ seen: board, playback: undefined });

/**
 * The playback once its Token has arrived for good, with the latest Move known: any Tokens it Captured start returning
 * to their Yards, or are simply there in a tab out of sight.
 */
const tokenLanded = (playback: Playback, seen: SnapshotBoard, { hidden }: Viewing): Playback => {
  const returning = hidden ? [] : seen.lastMove?.captured ?? [];
  return { ...playback, move: undefined, returning: returning.length ? returning : undefined };
};

const indexMissing = (latest: Roll | Move | null) => latest !== null && typeof latest.index !== "number";

/**
 * What plays out once the next snapshot arrives. The same Player's Roll and Move play out together, so a Move never
 * waits for its Roll's die to land. Another Player's Roll or Move makes whatever is still playing jump to its end, so
 * the Board is never behind by more than one Player.
 */
export const snapshotArrived = (state: PlaybackState, after: SnapshotBoard, viewing: Viewing): PlaybackState => {
  const { seen: before, playback } = state;
  // A server older than #33 sends no indexes, so a new Roll or Move can't be told from the last, and each snapshot is
  // shown at once.
  if (indexMissing(after.lastRoll) || indexMissing(after.lastMove)) return { seen: after, playback: undefined };
  const rollIsNew = after.lastRoll?.index !== before.lastRoll?.index;
  const moveIsNew = after.lastMove?.index !== before.lastMove?.index;
  if (!rollIsNew && !moveIsNew) return { ...state, seen: after };
  // The server sends a snapshot after each Roll and each Move, so one that brings more, as when the connection comes
  // back, can't be played out in order, and is shown at once.
  const roll = rollIsNew && !moveIsNew && after.lastRoll?.index === indexAfter(before.lastRoll)
    ? after.lastRoll
    : null;
  const move = moveIsNew && !rollIsNew && after.lastMove?.index === indexAfter(before.lastMove)
    ? after.lastMove
    : null;
  if (roll && roll.index === state.ownRoll) return { ...state, seen: after, ownRoll: undefined };
  if (move && move.index === state.ownMove) {
    // The viewer's own Token, if it's arrived, has waited for this.
    const arrived = playback?.move?.arrived ? tokenLanded(playback, after, viewing) : playback;
    return { ...state, seen: after, playback: arrived, ownMove: undefined, ownMoveReplied: undefined };
  }
  // A tab out of sight, or a Player who'd rather not see motion, sees each change at once.
  if (viewing.hidden || viewing.reducedMotion || !(roll ?? move) || !after.lastRoll) {
    return { seen: after, playback: undefined };
  }
  const seat = (move ?? roll)?.seat as Seat;
  const samePlayers = playback?.seat === seat ? playback : undefined;
  return {
    seen: after,
    playback: {
      seat,
      // A Token slides from where the Board last had it, so one of the same Player's still sliding jumps to its end.
      board: move ? before : samePlayers?.board ?? before,
      roll: roll ? { number: roll.number, landed: false } : samePlayers?.roll,
      // A Move is by the latest Roll, which a snapshot bringing only the Move hasn't changed.
      move: move ? { seat, token: move.token, number: after.lastRoll.number, arrived: false } : samePlayers?.move,
      returning: move ? undefined : samePlayers?.returning,
    },
  };
};

/** The die, tumbling for this Roll, lands, if the Roll is still playing out. */
export const dieLanded = (state: PlaybackState, roll: Playback["roll"]): PlaybackState => {
  const { playback } = state;
  if (!roll || playback?.roll !== roll) return state;
  return { ...state, playback: { ...playback, roll: { ...roll, landed: true } } };
};

/** The Tokens returning to their Yards get there, if they're still returning. */
export const capturesReturned = (state: PlaybackState, returning: Playback["returning"]): PlaybackState => {
  const { playback } = state;
  if (!returning || playback?.returning !== returning) return state;
  return { ...state, playback: { ...playback, returning: undefined } };
};

/**
 * The Token sliding has arrived. The viewer's own can arrive before the server's snapshot of its Move, and waits there
 * for it.
 */
export const tokenArrived = (state: PlaybackState, viewing: Viewing): PlaybackState => {
  const { playback } = state;
  if (!playback?.move) return state;
  if (state.ownMove !== undefined && playback.seat === state.seen.seat) {
    return { ...state, playback: { ...playback, move: { ...playback.move, arrived: true } } };
  }
  return { ...state, playback: tokenLanded(playback, state.seen, viewing) };
};

/** Notes that the viewer tapped the die, so the snapshot of their Roll doesn't play it out again. */
export const ownRollStarted = (state: PlaybackState): PlaybackState =>
  ({ ...state, ownRoll: indexAfter(state.seen.lastRoll) });

/**
 * Once the viewer's own die has landed, rests on it if no Token could Move by it, before the Board shows the Turn
 * passed. The Board as it was before the Roll is shown meanwhile, as BoardScreen held it.
 */
export const ownRollLanded = (
  state: PlaybackState,
  before: SnapshotBoard,
  ok: boolean,
  { reducedMotion }: Viewing,
): PlaybackState => {
  const { seen } = state;
  // Without the snapshot of the Roll, there's nothing to rest on.
  if (!ok || state.ownRoll !== undefined) return { ...state, ownRoll: undefined };
  if (!seen.lastRoll || seen.lastRoll.seat !== seen.seat) return state;
  if ((seen.rolled && seen.turn === seen.seat) || reducedMotion) return state;
  const roll = { number: seen.lastRoll.number, landed: true };
  return { ...state, playback: { seat: seen.seat, board: before, roll } };
};

/** Starts the viewer's Token Moving by their Roll, as they pick it, unless motion is reduced. */
export const ownMoveStarted = (state: PlaybackState, token: number, { reducedMotion }: Viewing): PlaybackState => {
  const { seen } = state;
  const ownMove = indexAfter(seen.lastMove);
  if (reducedMotion || !seen.lastRoll) return { ...state, ownMove };
  const move = { seat: seen.seat, token, number: seen.lastRoll.number, arrived: false };
  return { ...state, ownMove, playback: { seat: seen.seat, board: seen, move } };
};

/**
 * The server answered the viewer's Move, after sending its snapshot if it went through: their Token stops waiting for
 * it. One the server refused goes back to where it was.
 */
export const ownMoveAnswered = (state: PlaybackState, ok: boolean): PlaybackState => {
  const { playback } = state;
  // The reply can get here before the snapshot sent ahead of it has been rendered, and that needs `ownMove` to know the
  // Move as the viewer's, rather than play it out again.
  if (ok && state.ownMove !== undefined) return { ...state, ownMoveReplied: true };
  if (playback?.seat !== state.seen.seat) return { ...state, ownMove: undefined };
  if (!ok) return { ...state, ownMove: undefined, playback: undefined };
  const move = playback.move?.arrived ? undefined : playback.move;
  return { ...state, ownMove: undefined, playback: { ...playback, move } };
};

/**
 * Once the reply to the viewer's Move has been rendered, its snapshot should have been too, as the server sends the
 * snapshot first. If it hasn't, the Board stops waiting for it and shows the latest snapshot at once, still knowing the
 * Move as the viewer's in case its snapshot comes after all.
 */
export const ownMoveReplyRendered = (state: PlaybackState): PlaybackState =>
  state.ownMoveReplied ? { ...state, playback: undefined, ownMoveReplied: undefined } : state;

/**
 * Whether the playback is resting, once the die has landed, the Token has arrived and any it Captured are back in their
 * Yards, before the Board shows the latest snapshot.
 */
export const isResting = (playback: Playback | undefined) =>
  playback !== undefined && !playback.move && !playback.returning && (!playback.roll || playback.roll.landed);

/** The rest after this playback ends, if it's still the one playing, and the Board shows the latest snapshot. */
export const restEnded = (state: PlaybackState, playback: Playback | undefined): PlaybackState =>
  playback && state.playback === playback ? { ...state, playback: undefined } : state;

/**
 * How long a playback can go without changing before the Board shows the latest snapshot anyway. Every playback ends
 * well before this on what always comes, but should anything never come, such as a Token's slide ending, the Board
 * doesn't wait for it forever.
 */
export const backstopFor = 5000;

/** The backstop, started when the playback last changed, ends it if it's still the one playing. */
export const backstopEnded = restEnded;

/**
 * While a Token is sliding, the Board shows it where it started. Once it's arrived, it shows where every Token is now.
 * Nothing can be picked until the Board shows the latest snapshot.
 */
export const shownBoard = ({ seen, playback }: PlaybackState): SnapshotBoard => playback
  ? {
      ...playback.board,
      seats: playback.move ? playback.board.seats : seen.seats,
      lastMove: playback.move ? playback.board.lastMove : seen.lastMove,
      moves: [],
    }
  : seen;
