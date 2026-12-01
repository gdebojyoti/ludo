import { createContext, use, useEffect, useState } from "react";
import type { OwnProfileSnapshot, PlayerInGame, ProfileSnapshot } from "@ludo/shared";

/** How the web app asks the server for Profiles: each resolves to undefined if the server refused, or didn't answer. */
export interface ProfileRequests {
  playerProfile: (player: PlayerInGame) => Promise<ProfileSnapshot | undefined>;
  ownProfile: () => Promise<OwnProfileSnapshot | undefined>;
}

/** The requests, for the Profile and the sheets deep inside the screens. */
export const ProfilesContext = createContext<ProfileRequests | undefined>(undefined);

/** A Profile asked for: on its way, there, or not coming, as the server refused or didn't answer. */
export type Fetched<Profile> = { state: "loading" } | { state: "loaded"; profile: Profile } | { state: "failed" };

/** What came back for a request, and which opening of the Profile it was made for. */
interface Answer<Profile> {
  opened: number;
  profile: Profile | undefined;
}

/** What's shown of the answer for this opening: none yet while it's on its way, as an answer to an older one is stale. */
const fetchedFrom = <Profile>(answer: Answer<Profile> | undefined, opened: number): Fetched<Profile> => {
  if (answer?.opened !== opened) return { state: "loading" };
  return answer.profile ? { state: "loaded", profile: answer.profile } : { state: "failed" };
};

/**
 * The Profile of a Player in the viewer's Game, asked for again each time `opened` goes up, so it's never older than the
 * last opening. Nothing is asked while `opened` is 0, or for no Player.
 */
export const usePlayerProfile = (player: PlayerInGame | undefined, opened: number) => {
  const requests = use(ProfilesContext);
  const [answer, setAnswer] = useState<Answer<ProfileSnapshot>>();
  // The Player, as plain values, so a new object naming the same one doesn't ask again.
  const seat = player && "seat" in player ? player.seat : undefined;
  const index = player && "player" in player ? player.player : undefined;

  useEffect(() => {
    const asked = seat !== undefined ? { seat } : index !== undefined ? { player: index } : undefined;
    if (!requests || !asked || opened === 0) return;
    let current = true;
    requests.playerProfile(asked).then((profile) => current && setAnswer({ opened, profile }));
    return () => {
      current = false;
    };
  }, [requests, seat, index, opened]);

  return fetchedFrom(answer, opened);
};

/** The viewer's own Profile, asked for again each time `opened` goes up. Nothing is asked while it's 0. */
export const useOwnProfile = (opened: number) => {
  const requests = use(ProfilesContext);
  const [answer, setAnswer] = useState<Answer<OwnProfileSnapshot>>();

  useEffect(() => {
    if (!requests || opened === 0) return;
    let current = true;
    requests.ownProfile().then((profile) => current && setAnswer({ opened, profile }));
    return () => {
      current = false;
    };
  }, [requests, opened]);

  return fetchedFrom(answer, opened);
};
