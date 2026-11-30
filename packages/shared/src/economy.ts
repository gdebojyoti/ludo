// The economy (ADR-0012): what its config holds, and the rules worked out from it, the payout for a finished Game and
// the day the Coin cap counts. The values Ludo runs with are in `config/economy.ts`.
import type { GameMode } from "./rules.js";

/** Some Coins and XP. */
export interface Prize {
  coins: number;
  xp: number;
}

/** How many Players a Game can have. */
export type PlayerCount = 2 | 3 | 4;

/**
 * Every amount, threshold, cap and reset time Coins and XP are paid by, in one config, so the server, which awards
 * them, and the web app, which shows them, never disagree.
 */
export interface EconomyConfig {
  classic: {
    /** What a Classic Game pays, for each number of Players, by Standing: the winner's first. */
    prizes: Record<PlayerCount, Prize[]>;
    /** What each opponent's Token a Player Captured adds to their pay. */
    captureBonus: Prize;
    /** What each of a Player's Tokens Home at the end adds to their pay. */
    tokenHomeBonus: Prize;
  };
  /** One Kill Win has no bonuses for Captures or Tokens Home. */
  oneKillWin: {
    /** What a One Kill Win Game pays its winner, for each number of Players. */
    winner: Record<PlayerCount, Prize>;
    /** The XP every other Player who finishes earns. They earn no Coins. */
    baseXp: number;
  };
  /** The fraction of its XP a Game pays when every opponent is an AI Player, rounded down. Such a Game pays no Coins. */
  aiXpFraction: number;
  /** The fewest Turns a Game ended by forfeit must have begun for it to pay anyone. */
  minTurnsBeforeForfeitPays: number;
  /** The most Coins an Account can earn from Games in a day. Coins bought and the Sign-up bonus don't count. */
  dailyCoinCap: number;
  /** When each day the Coin cap counts starts: 00:00 at this many minutes ahead of UTC. */
  dailyReset: { utcOffsetMinutes: number };
  /** What an Account gets, once, the first time Ludo sees it. Its Coins are outside the Coin cap. */
  signUpBonus: Prize;
}

/** What a Player's payout is worked out from, once the Game is won. */
export interface PayoutFor {
  mode: GameMode;
  /** How many Players were given a Seat, those who Left included. */
  players: number;
  /** Their Standing, counting from 1: Players who tie share the higher place. */
  standing: number;
  /** Whether they Left the Game during play. */
  left: boolean;
  /** Whether at least one other Player joined through the web app, as a Guest or an Account. */
  againstHumans: boolean;
  /** How many Turns were played, counting the one the Game ended in. */
  turnsPlayed: number;
  /** Whether the Game was won by every other Player Leaving. */
  endedByForfeit: boolean;
  /** How many opponents' Tokens they Captured. */
  captures: number;
  /** How many of their Tokens were Home at the end. */
  tokensHome: number;
}

const nothing: Prize = { coins: 0, xp: 0 };

/**
 * The Coins and XP a Player earns from a won Game, before the Coin cap: by their Standing, the winner the most, and in
 * One Kill Win, Coins only for the winner. In Classic, each Capture and each Token Home adds a bonus. A Player who Left
 * earns nothing, and so does everyone in a Game ended by forfeit too soon. A Game where every opponent is an AI Player
 * pays no Coins, and a fraction of the XP.
 */
export const payout = (player: PayoutFor, economy: EconomyConfig): Prize => {
  if (player.left) return nothing;
  if (player.endedByForfeit && player.turnsPlayed < economy.minTurnsBeforeForfeitPays) return nothing;
  const prize = prizeFor(player, economy);
  if (player.againstHumans) return prize;
  return { coins: 0, xp: Math.floor(prize.xp * economy.aiXpFraction) };
};

/** What the Player's Standing pays in their Game mode, with its bonuses, against humans. */
const prizeFor = ({ mode, players, standing, captures, tokensHome }: PayoutFor, economy: EconomyConfig): Prize => {
  if (mode === "oneKillWin") {
    if (standing !== 1) return { coins: 0, xp: economy.oneKillWin.baseXp };
    return economy.oneKillWin.winner[players as PlayerCount] ?? nothing;
  }
  const { prizes, captureBonus, tokenHomeBonus } = economy.classic;
  const prize = prizes[players as PlayerCount]?.[standing - 1] ?? nothing;
  return {
    coins: prize.coins + captures * captureBonus.coins + tokensHome * tokenHomeBonus.coins,
    xp: prize.xp + captures * captureBonus.xp + tokensHome * tokenHomeBonus.xp,
  };
};

/** When the day the Coin cap counts started, as of `now`: the latest reset at or before it. */
export const dayStartedAt = (now: Date, { utcOffsetMinutes }: EconomyConfig["dailyReset"]): Date => {
  const offset = utcOffsetMinutes * 60_000;
  const dayLength = 24 * 60 * 60_000;
  // Shifted to the reset's own time, a day starts at a whole number of days since 1970.
  const local = now.getTime() + offset;
  return new Date(local - (((local % dayLength) + dayLength) % dayLength) - offset);
};
