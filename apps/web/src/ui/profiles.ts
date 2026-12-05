import { createContext, use, useEffect, useState } from "react";
import type {
  LeaderboardSnapshot,
  LockerSnapshot,
  OwnProfileSnapshot,
  ProfileOf,
  ProfileSnapshot,
  Slot,
  TitleId,
} from "@ludo/shared";

/**
 * How the web app asks the server for Profiles, the Leaderboard and the viewer's Locker, each resolving to undefined if
 * the server refused, or didn't answer, and how it changes what the viewer wears, each resolving to whether the server
 * kept the change.
 */
export interface ProfileRequests {
  playerProfile: (player: ProfileOf) => Promise<ProfileSnapshot | undefined>;
  ownProfile: () => Promise<OwnProfileSnapshot | undefined>;
  leaderboard: () => Promise<LeaderboardSnapshot | undefined>;
  locker: () => Promise<LockerSnapshot | undefined>;
  equipCosmetic: (slot: Slot, cosmeticId: string | null) => Promise<boolean>;
  showTitle: (titleId: TitleId | null) => Promise<boolean>;
}

/** The requests, for the Profile, the Leaderboard and the sheets deep inside the screens. */
export const ProfilesContext = createContext<ProfileRequests | undefined>(undefined);

/** Something asked for, such as a Profile: on its way, there, or not coming, as the server refused or didn't answer. */
export type Fetched<Value> = { state: "loading" } | { state: "loaded"; value: Value } | { state: "failed" };

/** What came back for a request, and which opening it was made for. */
interface Answer<Value> {
  opened: number;
  value: Value | undefined;
}

/** What's shown of the answer for this opening: none yet while it's on its way, as an answer to an older one is stale. */
const fetchedFrom = <Value>(answer: Answer<Value> | undefined, opened: number): Fetched<Value> => {
  if (answer?.opened !== opened) return { state: "loading" };
  return answer.value ? { state: "loaded", value: answer.value } : { state: "failed" };
};

/**
 * The Profile of a Player in the viewer's Game, or of an Account on the Leaderboard by its Profile ref, asked for again
 * each time `opened` goes up, so it's never older than the last opening. Nothing is asked while `opened` is 0, or for
 * no Player.
 */
export const usePlayerProfile = (player: ProfileOf | undefined, opened: number) => {
  const requests = use(ProfilesContext);
  const [answer, setAnswer] = useState<Answer<ProfileSnapshot>>();
  // The Player, as plain values, so a new object naming the same one doesn't ask again.
  const seat = player && "seat" in player ? player.seat : undefined;
  const index = player && "player" in player ? player.player : undefined;
  const profileRef = player && "profileRef" in player ? player.profileRef : undefined;

  useEffect(() => {
    const asked = seat !== undefined
      ? { seat }
      : index !== undefined ? { player: index } : profileRef !== undefined ? { profileRef } : undefined;
    if (!requests || !asked || opened === 0) return;
    let current = true;
    requests.playerProfile(asked).then((value) => current && setAnswer({ opened, value }));
    return () => {
      current = false;
    };
  }, [requests, seat, index, profileRef, opened]);

  return fetchedFrom(answer, opened);
};

/** The viewer's own Profile, asked for again each time `opened` goes up. Nothing is asked while it's 0. */
export const useOwnProfile = (opened: number) => {
  const requests = use(ProfilesContext);
  const [answer, setAnswer] = useState<Answer<OwnProfileSnapshot>>();

  useEffect(() => {
    if (!requests || opened === 0) return;
    let current = true;
    requests.ownProfile().then((value) => current && setAnswer({ opened, value }));
    return () => {
      current = false;
    };
  }, [requests, opened]);

  return fetchedFrom(answer, opened);
};

/** This week's Leaderboard, with the viewer's own place, asked for again each time `opened` goes up. */
export const useLeaderboard = (opened: number) => {
  const requests = use(ProfilesContext);
  const [answer, setAnswer] = useState<Answer<LeaderboardSnapshot>>();

  useEffect(() => {
    if (!requests || opened === 0) return;
    let current = true;
    requests.leaderboard().then((value) => current && setAnswer({ opened, value }));
    return () => {
      current = false;
    };
  }, [requests, opened]);

  return fetchedFrom(answer, opened);
};

/**
 * The viewer's own Locker, asked for again each time `opened` goes up, and a way to keep a change the server has
 * accepted, as if it had sent the Locker again. Nothing is asked while `opened` is 0.
 */
export const useLocker = (opened: number) => {
  const requests = use(ProfilesContext);
  const [answer, setAnswer] = useState<Answer<LockerSnapshot>>();

  useEffect(() => {
    if (!requests || opened === 0) return;
    let current = true;
    requests.locker().then((value) => current && setAnswer({ opened, value }));
    return () => {
      current = false;
    };
  }, [requests, opened]);

  const keep = (locker: LockerSnapshot) => setAnswer({ opened, value: locker });
  return [fetchedFrom(answer, opened), keep] as const;
};
