import { describe, expect, it } from "vitest";
import { indexAfter, type Move, type Roll, type Seat, type SnapshotBoard } from "@ludo/shared";

import {
  backstopEnded,
  capturesReturned,
  dieLanded,
  isResting,
  ownMoveAnswered,
  ownMoveReplyRendered,
  ownMoveStarted,
  ownRollLanded,
  ownRollStarted,
  restEnded,
  shownBoard,
  snapshotArrived,
  startingState,
  tokenArrived,
  type PlaybackState,
  type Viewing,
} from "./playback";

// The viewer sits in Seat 0, and plays against Seat 1.
const viewer = 0;
const other = 1;

const inSight: Viewing = { hidden: false, reducedMotion: false };

// A snapshot of the Board. Each has its own list of Seats, so a test can tell which snapshot the Board is showing.
const snapshot = ({ lastRoll = null, lastMove = null, turn = viewer, rolled = false }: {
  lastRoll?: Roll | null;
  lastMove?: Move | null;
  turn?: Seat;
  rolled?: boolean;
}): SnapshotBoard => ({
  seat: viewer,
  seats: [],
  turn,
  rolled,
  lastRoll,
  lastMove,
  moves: [],
  extraRoll: false,
  winner: null,
});

const roll = (seat: Seat, number: number, index: number): Roll => ({ seat, number, index });

describe("another Player's Roll", () => {
  it("tumbles the die, then lands on the number, with the Board as it was meanwhile", () => {
    const before = snapshot({ lastRoll: roll(viewer, 3, 0), turn: other });
    const after = snapshot({ lastRoll: roll(other, 5, 1), turn: other, rolled: true });

    let state: PlaybackState = snapshotArrived(startingState(before), after, inSight);
    expect(state.playback?.roll).toEqual({ number: 5, landed: false });
    expect(state.playback?.seat).toBe(other);
    expect(shownBoard(state).rolled).toBe(false);

    state = dieLanded(state, state.playback?.roll);
    expect(state.playback?.roll).toEqual({ number: 5, landed: true });
  });
});

const move = (seat: Seat, token: number, index: number, captured: Move["captured"] = []): Move => ({
  seat,
  token,
  from: { area: "track", cell: 10 },
  to: { area: "track", cell: 15 },
  captured,
  index,
});

// A Roll or Move as a server older than #33 sent it, without its index.
const unindexed = <Event extends Roll | Move>({ index: _index, ...event }: Event) => event as Event;

// The viewer's Turn, Rolled and yet to Move, and the snapshot of their Move.
const beforeOwnMove = snapshot({
  lastRoll: roll(viewer, 6, 3),
  lastMove: move(other, 0, 1),
  turn: viewer,
  rolled: true,
});
const afterOwnMove = snapshot({ lastRoll: roll(viewer, 6, 3), lastMove: move(viewer, 1, 2), turn: viewer });

describe("another Player's Move", () => {
  const before = snapshot({ lastRoll: roll(other, 5, 1), turn: other, rolled: true });
  const captured = [{ seat: viewer, token: 2 }];
  const after = snapshot({ lastRoll: roll(other, 5, 1), lastMove: move(other, 3, 0, captured) });

  it("slides the Token by the Roll from where the Board had it, then returns what it Captured, then rests", () => {
    let state = snapshotArrived(startingState(before), after, inSight);
    expect(state.playback?.move).toEqual({ seat: other, token: 3, number: 5, arrived: false });
    expect(shownBoard(state).seats).toBe(before.seats);

    state = tokenArrived(state, inSight);
    expect(state.playback?.move).toBeUndefined();
    expect(state.playback?.returning).toEqual(captured);
    expect(shownBoard(state).seats).toBe(after.seats);
    expect(isResting(state.playback)).toBe(false);

    state = capturesReturned(state, state.playback?.returning);
    expect(isResting(state.playback)).toBe(true);

    state = restEnded(state, state.playback);
    expect(state.playback).toBeUndefined();
    expect(shownBoard(state)).toBe(after);
  });

  it("returns nothing it Captured in a tab that went out of sight while the Token slid", () => {
    let state = snapshotArrived(startingState(before), after, inSight);
    state = tokenArrived(state, { hidden: true, reducedMotion: false });
    expect(state.playback?.returning).toBeUndefined();
    expect(isResting(state.playback)).toBe(true);
  });
});

describe("the viewer's own Roll", () => {
  const before = snapshot({ lastRoll: roll(other, 2, 0), turn: viewer });

  it("isn't played out again when its snapshot arrives, as BoardScreen played it out as it started", () => {
    let state = ownRollStarted(startingState(before));
    state = snapshotArrived(state, snapshot({ lastRoll: roll(viewer, 4, 1), turn: viewer, rolled: true }), inSight);
    state = ownRollLanded(state, before, true, inSight);
    expect(state.playback).toBeUndefined();
    expect(state.ownRoll).toBeUndefined();
  });

  it("rests on the die, with the Board as it was, when no Token could Move by it and the Turn passed", () => {
    let state = ownRollStarted(startingState(before));
    state = snapshotArrived(state, snapshot({ lastRoll: roll(viewer, 4, 1), turn: other }), inSight);
    state = ownRollLanded(state, before, true, inSight);
    expect(state.playback).toEqual({ seat: viewer, board: before, roll: { number: 4, landed: true } });
    expect(isResting(state.playback)).toBe(true);
  });

  it("rests on nothing when it didn't go through", () => {
    let state = ownRollStarted(startingState(before));
    state = ownRollLanded(state, before, false, inSight);
    expect(state).toEqual(startingState(before));
  });
});

describe("the viewer's own Move", () => {
  const before = beforeOwnMove;
  const after = afterOwnMove;
  const started = () => ownMoveStarted(startingState(before), 1, inSight);

  it("starts sliding the Token as it's picked", () => {
    expect(started().playback?.move).toEqual({ seat: viewer, token: 1, number: 6, arrived: false });
    expect(shownBoard(started()).seats).toBe(before.seats);
  });

  it("waits where it arrived for its snapshot, when the Token arrives first", () => {
    let state = tokenArrived(started(), inSight);
    expect(state.playback?.move?.arrived).toBe(true);
    expect(shownBoard(state).seats).toBe(before.seats);

    state = snapshotArrived(state, after, inSight);
    state = ownMoveAnswered(state, true);
    expect(state.playback?.move).toBeUndefined();
    expect(isResting(state.playback)).toBe(true);
    expect(shownBoard(restEnded(state, state.playback))).toBe(after);
  });

  it("lands as it arrives, when its snapshot arrives first", () => {
    let state = snapshotArrived(started(), after, inSight);
    state = ownMoveAnswered(state, true);
    expect(state.playback?.move?.arrived).toBe(false);

    state = tokenArrived(state, inSight);
    expect(isResting(state.playback)).toBe(true);
  });

  it("goes back to where it was when the server refuses it", () => {
    const state = ownMoveAnswered(started(), false);
    expect(state.playback).toBeUndefined();
    expect(state.ownMove).toBeUndefined();
    expect(shownBoard(state)).toBe(before);
  });

  it("is shown at once with motion reduced, without playing out its snapshot", () => {
    let state = ownMoveStarted(startingState(before), 1, { hidden: false, reducedMotion: true });
    expect(state.playback).toBeUndefined();
    state = snapshotArrived(state, after, inSight);
    expect(state.playback).toBeUndefined();
  });
});

describe("a snapshot that can't be played out in order", () => {
  const before = snapshot({ lastRoll: roll(other, 6, 4), lastMove: move(viewer, 0, 2), turn: other, rolled: true });

  it("is shown at once when it brings one Player's Move and their next Roll", () => {
    const after = snapshot({ lastRoll: roll(other, 3, 5), lastMove: move(other, 1, 3), turn: other, rolled: true });
    const state = snapshotArrived(startingState(before), after, inSight);
    expect(state.playback).toBeUndefined();
    expect(shownBoard(state)).toBe(after);
  });

  it("is shown at once when it brings one Player's Move and another Player's Roll", () => {
    const after = snapshot({ lastRoll: roll(viewer, 2, 5), lastMove: move(other, 1, 3), turn: viewer, rolled: true });
    const state = snapshotArrived(startingState(before), after, inSight);
    expect(state.playback).toBeUndefined();
    expect(shownBoard(state)).toBe(after);
  });

  it("is shown at once when it brings a Roll whose index skips ahead", () => {
    const after = snapshot({ lastRoll: roll(viewer, 2, 6), lastMove: move(viewer, 0, 2), turn: viewer, rolled: true });
    expect(snapshotArrived(startingState(before), after, inSight).playback).toBeUndefined();
  });

  it("is shown at once when it brings a Move whose index skips ahead", () => {
    const after = snapshot({ lastRoll: roll(other, 6, 4), lastMove: move(other, 1, 4) });
    expect(snapshotArrived(startingState(before), after, inSight).playback).toBeUndefined();
  });

  it("is shown at once, even while something is playing, and drops the viewer's own Roll and Move", () => {
    const otherMoved = snapshot({ ...before, lastMove: move(other, 1, 3) });
    const playing = snapshotArrived(startingState(before), otherMoved, inSight);
    const tapped = ownMoveStarted(ownRollStarted(playing), 2, inSight);
    const after = snapshot({ lastRoll: roll(viewer, 2, 6), lastMove: move(viewer, 2, 5) });
    expect(snapshotArrived(tapped, after, inSight)).toEqual({ seen: after, playback: undefined });
  });
});

describe("Rolls and Moves arriving while one is playing", () => {
  const start = snapshot({ lastRoll: roll(viewer, 2, 0), lastMove: move(viewer, 0, 0), turn: other });
  const otherRolled = snapshot({ ...start, lastRoll: roll(other, 4, 1), rolled: true });
  const otherMoved = snapshot({ lastRoll: roll(other, 4, 1), lastMove: move(other, 3, 1), turn: viewer });

  it("plays a Player's Move alongside their Roll's die still tumbling, from the Board before the Roll", () => {
    let state = snapshotArrived(startingState(start), otherRolled, inSight);
    const tumbling = state.playback?.roll;
    state = snapshotArrived(state, otherMoved, inSight);
    expect(state.playback?.roll).toBe(tumbling);
    expect(state.playback?.move).toEqual({ seat: other, token: 3, number: 4, arrived: false });
    expect(shownBoard(state).seats).toBe(otherRolled.seats);

    state = dieLanded(state, tumbling);
    expect(state.playback?.roll?.landed).toBe(true);
    expect(state.playback?.move?.arrived).toBe(false);
  });

  it("jumps another Player's sliding Token to its end when the next Player Rolls", () => {
    let state = snapshotArrived(startingState(otherRolled), otherMoved, inSight);
    const viewerRolled = snapshot({ ...otherMoved, lastRoll: roll(viewer, 5, 2), turn: viewer, rolled: true });
    state = snapshotArrived(state, viewerRolled, inSight);
    expect(state.playback).toEqual({
      seat: viewer,
      board: otherMoved,
      roll: { number: 5, landed: false },
      move: undefined,
      returning: undefined,
    });
  });

  it("jumps another Player's tumbling die to its end when the next Player Moves", () => {
    const third = 2;
    const rolled = snapshot({ ...start, lastRoll: roll(third, 6, 1), turn: third, rolled: true });
    const thirdRolled = snapshotArrived(startingState(start), rolled, inSight);
    const state = snapshotArrived(thirdRolled, snapshot({ ...rolled, lastMove: move(other, 1, 1) }), inSight);
    expect(state.playback?.seat).toBe(other);
    expect(state.playback?.roll).toBeUndefined();
    expect(shownBoard(state).seats).toBe(rolled.seats);
  });

  it("plays out a Roll and a Move from the viewer's other tab as anyone's", () => {
    const fromStart = snapshot({ ...start, turn: viewer });
    const rolled = snapshot({ ...fromStart, lastRoll: roll(viewer, 3, 1) });
    let state = snapshotArrived(startingState(fromStart), rolled, inSight);
    expect(state.playback?.roll).toEqual({ number: 3, landed: false });

    state = snapshotArrived(state, snapshot({ ...state.seen, lastMove: move(viewer, 2, 1) }), inSight);
    expect(state.playback?.move).toEqual({ seat: viewer, token: 2, number: 3, arrived: false });

    state = tokenArrived(state, inSight);
    expect(state.playback?.move).toBeUndefined();
  });

  it("shows each change at once in a tab out of sight", () => {
    const hidden = { hidden: true, reducedMotion: false };
    const playing = snapshotArrived(startingState(start), otherRolled, inSight);
    expect(snapshotArrived(playing, otherMoved, hidden)).toEqual({ seen: otherMoved, playback: undefined });
  });

  it("shows each change at once with motion reduced", () => {
    const reduced = { hidden: false, reducedMotion: true };
    const state = snapshotArrived(startingState(start), otherRolled, reduced);
    expect(state).toEqual({ seen: otherRolled, playback: undefined });
  });
});

describe("snapshots from a server older than #33, without indexes", () => {
  const before = snapshot({ lastRoll: unindexed(roll(viewer, 6, 0)), turn: viewer, rolled: true });
  const after = snapshot({ lastRoll: unindexed(roll(viewer, 6, 0)), lastMove: unindexed(move(viewer, 1, 0)) });

  it("are shown at once", () => {
    const otherRolled = snapshot({ lastRoll: unindexed(roll(other, 2, 0)), turn: other, rolled: true });
    const state = snapshotArrived(startingState(before), otherRolled, inSight);
    expect(state).toEqual({ seen: otherRolled, playback: undefined });
  });

  it("don't leave the viewer's own Token waiting for a snapshot that can't be told from the last", () => {
    let state = tokenArrived(ownMoveStarted(startingState(before), 1, inSight), inSight);
    state = snapshotArrived(state, after, inSight);
    state = ownMoveAnswered(state, true);
    expect(state.playback).toBeUndefined();
    expect(shownBoard(state)).toBe(after);
  });
});

describe("the server's reply to the viewer's Move, before its snapshot", () => {
  const before = beforeOwnMove;
  const after = afterOwnMove;
  const arrived = () => tokenArrived(ownMoveStarted(startingState(before), 1, inSight), inSight);

  it("still knows the snapshot rendered with it as the viewer's own Move", () => {
    let state = ownMoveAnswered(arrived(), true);
    state = snapshotArrived(state, after, inSight);
    expect(ownMoveReplyRendered(state)).toBe(state);
    expect(isResting(state.playback)).toBe(true);
  });

  it("shows the latest snapshot at once, once rendered without it, and doesn't play out its snapshot later", () => {
    let state = ownMoveReplyRendered(ownMoveAnswered(arrived(), true));
    expect(state.playback).toBeUndefined();
    expect(shownBoard(state)).toBe(before);

    state = snapshotArrived(state, after, inSight);
    expect(state.playback).toBeUndefined();
    expect(shownBoard(state)).toBe(after);
  });
});

describe("the backstop", () => {
  const before = beforeOwnMove;

  it("shows the latest snapshot when the viewer's own Move is never answered and its snapshot never comes", () => {
    const state = tokenArrived(ownMoveStarted(startingState(before), 1, inSight), inSight);
    const ended = backstopEnded(state, state.playback);
    expect(ended.playback).toBeUndefined();
    expect(shownBoard(ended)).toBe(before);
  });

  it("leaves a playback that's changed since it started", () => {
    const sliding = ownMoveStarted(startingState(before), 1, inSight);
    const arrived = tokenArrived(sliding, inSight);
    expect(backstopEnded(arrived, sliding.playback)).toBe(arrived);
  });
});

describe("every playback", () => {
  // A seeded random number generator (mulberry32), so a failing sequence can be run again from its seed.
  const randomFrom = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /**
   * Plays a random sequence of snapshots, replies, timers and Tokens arriving, including what the server never sends,
   * such as snapshots that skip ahead or have no indexes, and replies before their snapshots. Then everything still to
   * come comes, unless `dropReplies`, and the timers run, and the Board must show the latest snapshot.
   */
  const playRandomly = (seed: number, { dropReplies }: { dropReplies: boolean }) => {
    const random = randomFrom(seed);
    const pick = <Item>(items: Item[]) => items[Math.floor(random() * items.length)] as Item;
    const chance = (odds: number) => random() < odds;
    const viewing = (): Viewing => ({ hidden: chance(0.1), reducedMotion: chance(0.05) });
    const seatOf = () => pick<Seat>([0, 1, 2, 3]);

    let latest = snapshot({});
    let state = startingState(latest);
    // What's still to come for the viewer's own Roll and Move: their snapshots, sent ahead of the replies.
    let ownRollToCome: { before: SnapshotBoard; ok: boolean } | undefined;
    let ownMoveToCome: { ok: boolean } | undefined;

    const send = (changes: { lastRoll?: Roll | null; lastMove?: Move | null }) => {
      latest = snapshot({
        lastRoll: latest.lastRoll,
        lastMove: latest.lastMove,
        turn: seatOf(),
        rolled: chance(0.5),
        ...changes,
      });
      state = snapshotArrived(state, latest, viewing());
    };
    const nextRoll = (seat: Seat, skip = 0) => roll(seat, pick([1, 2, 3, 4, 5, 6]), indexAfter(latest.lastRoll) + skip);
    const nextMove = (seat: Seat, skip = 0) => {
      const captured = chance(0.3) ? [{ seat: seatOf(), token: pick([0, 1, 2, 3]) }] : [];
      return move(seat, pick([0, 1, 2, 3]), indexAfter(latest.lastMove) + skip, captured);
    };

    const answerOwnRoll = () => {
      if (!ownRollToCome) return;
      const { before, ok } = ownRollToCome;
      if (ok) send({ lastRoll: nextRoll(viewer) });
      state = ownRollLanded(state, before, ok, viewing());
      ownRollToCome = undefined;
    };
    // The reply to the viewer's Move, after its snapshot if it went through, or, breaking that, before it or without
    // it.
    const answerOwnMove = (snapshot: "first" | "after" | "lost") => {
      if (!ownMoveToCome) return;
      const { ok } = ownMoveToCome;
      if (ok && snapshot === "first") send({ lastMove: nextMove(viewer) });
      state = ownMoveReplyRendered(ownMoveAnswered(state, ok));
      if (ok && snapshot === "after") send({ lastMove: nextMove(viewer) });
      ownMoveToCome = undefined;
    };

    const runTimer = () => {
      const { playback } = state;
      if (playback?.roll && !playback.roll.landed) state = dieLanded(state, playback.roll);
      else if (playback?.move && !playback.move.arrived) state = tokenArrived(state, viewing());
      else if (playback?.returning) state = capturesReturned(state, playback.returning);
      else if (isResting(playback)) state = restEnded(state, playback);
    };

    const steps = [
      () => send({ lastRoll: nextRoll(seatOf()) }),
      () => send({ lastMove: nextMove(latest.lastRoll?.seat ?? other) }),
      () => send({ lastRoll: nextRoll(seatOf()), lastMove: nextMove(seatOf()) }),
      () => send({ lastRoll: nextRoll(seatOf(), 1) }),
      () => send({ lastMove: nextMove(seatOf(), 1) }),
      () => send({}),
      () => send({ lastRoll: unindexed(nextRoll(seatOf())) }),
      () => send({ lastMove: unindexed(nextMove(seatOf())) }),
      () => {
        if (ownRollToCome) return;
        ownRollToCome = { before: latest, ok: chance(0.8) };
        state = ownRollStarted(state);
      },
      answerOwnRoll,
      () => {
        if (ownMoveToCome) return;
        ownMoveToCome = { ok: chance(0.8) };
        state = ownMoveStarted(state, pick([0, 1, 2, 3]), viewing());
      },
      () => answerOwnMove(pick(["first", "first", "after", "lost"])),
      runTimer,
      runTimer,
      runTimer,
      () => {
        state = tokenArrived(state, viewing());
      },
    ];
    for (let step = 0; step < 40; step++) pick(steps)();

    if (dropReplies) {
      ownRollToCome = undefined;
      ownMoveToCome = undefined;
    }
    answerOwnRoll();
    answerOwnMove(pick(["first", "lost"]));
    for (let timer = 0; timer < 10; timer++) runTimer();
    const beforeBackstop = state;
    if (dropReplies) state = backstopEnded(state, state.playback);
    return { state, latest, beforeBackstop };
  };

  it("ends with the latest snapshot on the Board, once the replies have come and the timers have run", () => {
    for (let seed = 0; seed < 2000; seed++) {
      const { state, latest } = playRandomly(seed, { dropReplies: false });
      expect({ seed, playback: state.playback }).toEqual({ seed, playback: undefined });
      expect(shownBoard(state)).toBe(latest);
    }
  });

  it("waits on nothing but the reply to the viewer's Move when replies never come, and ends by the backstop", () => {
    for (let seed = 0; seed < 2000; seed++) {
      const { state, latest, beforeBackstop: { playback, ownMove } } = playRandomly(seed, { dropReplies: true });
      const waitingForReply = playback?.move?.arrived === true && ownMove !== undefined && !playback.returning;
      expect({ seed, waiting: playback !== undefined && !waitingForReply }).toEqual({ seed, waiting: false });
      expect({ seed, playback: state.playback }).toEqual({ seed, playback: undefined });
      expect(shownBoard(state)).toBe(latest);
    }
  });
});
