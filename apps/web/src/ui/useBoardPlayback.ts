import { useEffect, useState } from "react";
import { captureReturnFor, restFor, tumbleFor, type SnapshotBoard } from "@ludo/shared";
import { prefersReducedMotion } from "./motion";
import {
  backstopEnded,
  backstopFor,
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

const viewing = (): Viewing => ({ hidden: document.hidden, reducedMotion: prefersReducedMotion() });

// Plays out each Roll and Move as the snapshots come in, and gives the Board to show meanwhile. What plays out is
// decided in ./playback; this keeps its state and runs its timers.
export const useBoardPlayback = (latestBoard: SnapshotBoard) => {
  const [state, setState] = useState<PlaybackState>(() => startingState(latestBoard));
  const { playback } = state;

  // Worked out as each snapshot arrives, so the Board never shows it before its Roll or Move starts playing out.
  if (latestBoard !== state.seen) setState(snapshotArrived(state, latestBoard, viewing()));
  // Once the reply to the viewer's Move is rendered, the snapshot sent ahead of it, if it came, has been worked out.
  else if (state.ownMoveReplied) setState(ownMoveReplyRendered(state));

  const roll = playback?.roll;
  useEffect(() => {
    if (!roll || roll.landed) return;
    const timeout = setTimeout(() => setState((current) => dieLanded(current, roll)), tumbleFor);
    return () => clearTimeout(timeout);
  }, [roll]);

  const returning = playback?.returning;
  useEffect(() => {
    if (!returning) return;
    const timeout = setTimeout(() => setState((current) => capturesReturned(current, returning)), captureReturnFor);
    return () => clearTimeout(timeout);
  }, [returning]);

  const resting = isResting(playback);
  useEffect(() => {
    if (!resting) return;
    const timeout = setTimeout(() => setState((current) => restEnded(current, playback)), restFor);
    return () => clearTimeout(timeout);
  }, [resting, playback]);

  // Started afresh each time the playback changes, so it only ends one that's stuck.
  useEffect(() => {
    if (!playback) return;
    const timeout = setTimeout(() => setState((current) => backstopEnded(current, playback)), backstopFor);
    return () => clearTimeout(timeout);
  }, [playback]);

  return {
    board: shownBoard(state),
    /** The Roll playing out, if one is, and whose it is. */
    playedRoll: playback?.roll && { seat: playback.seat, ...playback.roll },
    /** The Token sliding, or waiting where it arrived, if one is. */
    moving: playback?.move,
    /** The Captured Tokens returning to their Yards, if any are. */
    returning: playback?.returning,
    // Whether the Board has nothing left to play out, and shows the latest snapshot.
    playedOut: !playback,
    /** Notes that the viewer tapped the die, so the snapshot of their Roll doesn't play it out again. */
    startOwnRoll: () => setState(ownRollStarted),
    /** The viewer's own die has landed, on the Board as it was before the Roll, and whether the Roll went through. */
    ownRollLanded: (before: SnapshotBoard, ok: boolean) =>
      setState((current) => ownRollLanded(current, before, ok, viewing())),
    /** Starts the viewer's Token Moving by their Roll, as they pick it. */
    startOwnMove: (token: number) => setState((current) => ownMoveStarted(current, token, viewing())),
    /** The server answered the viewer's Move, and whether it went through. */
    ownMoveAnswered: (ok: boolean) => setState((current) => ownMoveAnswered(current, ok)),
    tokenArrived: () => setState((current) => tokenArrived(current, viewing())),
  };
};
