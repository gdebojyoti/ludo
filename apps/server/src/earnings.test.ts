import type { EarningsSnapshot, EconomyConfig, GameMode, GameSnapshot, HandshakeAuth } from "@ludo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMemoryAccountStore, type AccountStore } from "./account-store.js";
import { devSettingsOff, type DevSettings } from "./dev-settings.js";
import { startServer, wearingNothing, type Connection, type Player, type TestServer } from "./testing.js";

// Values of the tests' own, so tuning the real economy never breaks a test.
// Bonuses are none, unless a test is about them, so the rest are paid by Standing alone.
const noBonuses = { captureBonus: { coins: 0, xp: 0 }, tokenHomeBonus: { coins: 0, xp: 0 } };
// A Game won by forfeit pays once its winner has begun their 2nd Turn.
const minRoundsBeforeForfeitPays = 2;

const economy: EconomyConfig = {
  payouts: {
    classic: {
      prizes: {
        2: [{ coins: 20, xp: 100 }, { coins: 5, xp: 40 }],
        3: [{ coins: 30, xp: 120 }, { coins: 10, xp: 60 }, { coins: 0, xp: 30 }],
        4: [{ coins: 40, xp: 150 }, { coins: 20, xp: 90 }, { coins: 5, xp: 50 }, { coins: 0, xp: 30 }],
      },
      ...noBonuses,
      minRoundsBeforeForfeitPays,
    },
    oneKillWin: {
      prizes: {
        2: [{ coins: 15, xp: 60 }, { coins: 0, xp: 20 }],
        3: [{ coins: 20, xp: 70 }, { coins: 0, xp: 20 }],
        4: [{ coins: 25, xp: 80 }, { coins: 0, xp: 20 }],
      },
      ...noBonuses,
      minRoundsBeforeForfeitPays,
    },
  },
  aiXpFraction: 0.5,
  dailyCoinCap: 50,
  dailyReset: { utcOffsetMinutes: 330 },
  weeklyReset: { weekday: 3, utcOffsetMinutes: 330 },
  leaderboardSize: 50,
  signUpBonus: { coins: 100, xp: 10 },
  claimExtra: { coins: 40, xp: 500 },
  cosmetics: {},
  levelRewards: {},
  packs: {},
  levelCurve: { base: 200, growth: 0 },
};

// 08:30 IST on 30 November, in the day the Coin cap counts from 00:00 IST that morning.
const morning = "2026-11-30T03:00:00.000Z";

let server: TestServer;
let time: string;

beforeEach(async () => {
  time = morning;
  server = await startServer({ economy, now: () => new Date(time) });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
});

// A Token's whole 56-Cell journey Home, out on a 6, then nine 6s and a 2, every one of which earns another Roll.
const tokenJourney = [6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 2];

/** A new browser, signed in to a new Account, and the Account's ID. */
const signedIn = (name: string): { player: Player; accountId: string } => {
  const player = server.createPlayer();
  return { player, accountId: player.signIn({ name }) };
};

/**
 * Restarts the server with the next Game's first Turn the Host's, and its Rolls scripted to be these in turn, then 1s.
 * Players, and their Sessions, belong to one server, so they're made after this.
 */
const scriptRolls = async (...rolls: number[]) => {
  // The Game code, then the first Player, then each Roll.
  server = await server.restartWithRandomNumbers(42, 0, ...rolls.map((roll) => roll - 1));
};

/**
 * A Game in play, following `mode`, with these Players, the first its Host, in Seat 0, and a tab of each, in the same
 * order.
 */
const gameInPlay = async <Players extends [Player, ...Player[]]>(mode: GameMode, players: Players) => {
  const [hostPlayer, ...joiners] = players;
  const { host, gameCode } = await server.hostInLobby({ player: hostPlayer, mode });
  const tabs = [host];
  for (const player of joiners) tabs.push(await server.playerInLobby(gameCode, { player }));
  if (players.length < 4) await host.startGame();
  return tabs as { [Index in keyof Players]: Connection };
};

/** The Host wins a Classic Game in its first Turn, bringing every Token Home, Rolling only 6s and 2s. */
const hostBringsEveryTokenHome = async (host: Connection) => {
  for (const token of [0, 1, 2, 3]) {
    for (let roll = 0; roll < tokenJourney.length; roll++) {
      await host.roll();
      await host.move(token);
    }
  }
};

const everyTokenHome = [0, 1, 2, 3].flatMap(() => tokenJourney);

/**
 * Reads the Games sent to the tab until one tells it what it earned, or that it couldn't be worked out, and returns that.
 */
const earningsSentTo = async (tab: Connection): Promise<EarningsSnapshot> => {
  for (;;) {
    const message = await tab.nextMessage();
    const earnings = message.event === "game" ? message.game.earnings : null;
    if (earnings && earnings.state !== "calculating") return earnings;
  }
};

/** What the tab was told it earned, or that it couldn't be worked out, in every Game sent to it, read or not. */
const allEarningsSentTo = (tab: Connection) => {
  return tab.received().flatMap((json) => {
    const [event, game] = JSON.parse(json) as [string, { earnings?: EarningsSnapshot | null }];
    return event === "game" && game.earnings && game.earnings.state !== "calculating" ? [game.earnings] : [];
  });
};

/** Reads the Games sent to the tab until a won one with no Seat's earnings still being worked out, and returns it. */
const seatsWorkedOut = async (tab: Connection): Promise<GameSnapshot> => {
  for (;;) {
    const message = await tab.nextMessage();
    if (message.event !== "game" || message.game.state !== "won") continue;
    if (message.game.board?.seats.every((seat) => seat.earnings?.state !== "calculating")) return message.game;
  }
};

/** Reads the Games sent to the tab until a won one, and returns it. */
const wonGameSentTo = async (tab: Connection): Promise<GameSnapshot> => {
  for (;;) {
    const message = await tab.nextMessage();
    if (message.event === "game" && message.game.state === "won") return message.game;
  }
};

/** Every Game sent to the tab, read or not, in the order they arrived. */
const gamesSentTo = (tab: Connection) => {
  return tab.received().flatMap((json) => {
    const [event, game] = JSON.parse(json) as [string, GameSnapshot];
    return event === "game" ? [game] : [];
  });
};

/** What a ledger entry says of where it came from, for every way but its own. */
const noSourceIds = {
  gameId: null,
  againstHumans: null,
  achievementId: null,
  cosmeticId: null,
  gateway: null,
  paymentId: null,
  packId: null,
};

/** The Sign-up bonus, from the tests' economy, as the ledger records it, in the morning. */
const signUpBonusOnly = { coins: 100, xp: 10, source: "signUpBonus", ...noSourceIds, at: morning };

/** Every state of the earnings in every Game sent to the tab, read or not, null for none. */
const earningsStatesSentTo = (tab: Connection) => {
  return tab.received().flatMap((json) => {
    const [event, game] = JSON.parse(json) as [string, { earnings?: EarningsSnapshot | null }];
    return event === "game" ? [game.earnings?.state ?? null] : [];
  });
};

describe("a Classic Game won between Accounts and a Guest", () => {
  it("tells each Account what it earned by its Standing, after the cap, and nobody else's", async () => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    const neville = server.createPlayer();
    const [host, guest, joiner] = await gameInPlay("classic", [luna.player, neville, ginny.player]);

    await hostBringsEveryTokenHome(host);

    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 30, xp: 120, coinsHeldBack: 0, coinCapLeft: 20, balance: { coins: 130, xp: 130 },
    });
    // Neville and Ginny tie for 2nd of 3, with no Token Home, and each is paid for 2nd.
    expect(await earningsSentTo(joiner)).toEqual({
      state: "paid", coins: 10, xp: 60, coinsHeldBack: 0, coinCapLeft: 40, balance: { coins: 110, xp: 70 },
    });
    expect(earningsStatesSentTo(guest).every((state) => state === null)).toBe(true);
    expect(allEarningsSentTo(host)).toHaveLength(1);
  });

  it("shows everyone, the Guest too, each Account's Coins and XP on its Seat, but not what the cap did", async () => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood").player;
    const tabs = await gameInPlay("classic", [luna, server.createPlayer(), signedIn("Ginny Weasley").player]);

    await hostBringsEveryTokenHome(tabs[0]);

    // Luna's Seat 0, Ginny's Seat 1, the Guest's Seat 2, and the empty Seat 3.
    const earnings = [
      { state: "paid", coins: 30, xp: 120 },
      { state: "paid", coins: 10, xp: 60 },
      null,
      null,
    ];
    for (const tab of tabs) {
      const game = await seatsWorkedOut(tab);
      expect(game.board?.seats.map((seat) => seat.earnings)).toEqual(earnings);
    }
  });

  it("tells an Account and a Guest alike, as it's won, what their Standing pays, and no reason it's less", async () => {
    await scriptRolls(...everyTokenHome);
    const tabs = await gameInPlay("classic", [signedIn("Luna").player, server.createPlayer(), signedIn("Ginny").player]);

    await hostBringsEveryTokenHome(tabs[0]);

    // Luna wins, and the Guest and Ginny tie for 2nd of 3.
    const payouts = await Promise.all(tabs.map(async (tab) => (await wonGameSentTo(tab)).payout));
    expect(payouts).toEqual([
      { coins: 30, xp: 120, reason: null },
      { coins: 10, xp: 60, reason: null },
      { coins: 10, xp: 60, reason: null },
    ]);
  });

  it("tells each Account, as the Game is won, that its earnings are being worked out", async () => {
    await scriptRolls(...everyTokenHome);
    const [host, guest] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, server.createPlayer()]);

    await hostBringsEveryTokenHome(host);
    await earningsSentTo(host);

    const won = (tab: Connection) => tab.received().map((json) => JSON.parse(json) as [string, GameSnapshot])
      .filter(([event, game]) => event === "game" && game.state === "won");
    expect(won(host).map(([, game]) => game.earnings?.state)).toEqual(["calculating", "paid"]);
    let sentToGuest = await guest.nextMessage();
    while (sentToGuest.event !== "game" || sentToGuest.game.state !== "won") sentToGuest = await guest.nextMessage();
    expect(sentToGuest.game.earnings).toBeNull();
  });
});

describe("a won Game's claim", () => {
  it("is offered to a Guest who finished it, and not to an Account", async () => {
    await scriptRolls(...everyTokenHome);
    const [host, guest] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, server.createPlayer()]);

    await hostBringsEveryTokenHome(host);

    expect(await wonGameSentTo(guest)).toMatchObject({ claimable: true, payout: { coins: 5, xp: 40 } });
    expect((await wonGameSentTo(host)).claimable).toBe(false);
  });

  it("is offered to a Guest whatever the Game paid, even nothing, as a claim doesn't pay the Game", async () => {
    const [host, guest] = await gameInPlay("classic", [server.createPlayer(), signedIn("Ginny Weasley").player]);

    await guest.leaveGame();

    expect(await wonGameSentTo(host)).toMatchObject({
      claimable: true,
      payout: { coins: 0, xp: 0, reason: "endedEarly" },
    });
  });

  it("isn't offered to a Guest who Left it, who has nothing to claim", async () => {
    const [host, guest] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, server.createPlayer()]);

    await guest.leaveGame();

    expect((await wonGameSentTo(host)).claimable).toBe(false);
    // Leaving, they're told they have no active Game, and never sent the won one.
    await guest.ping();
    expect(guest.received().at(-1)).toEqual(JSON.stringify(["noActiveGame"]));
    expect(gamesSentTo(guest).some((game) => game.claimable || game.state === "won")).toBe(false);
  });

  it("isn't offered before the Game is won", async () => {
    const tabs = await gameInPlay("classic", [server.createPlayer(), server.createPlayer()]);

    for (const tab of tabs) {
      await tab.ping();
      const games = gamesSentTo(tab);
      expect(games.map((game) => [game.state, game.claimable])).toContainEqual(["playing", false]);
      expect(games.every((game) => game.claimable === false)).toBe(true);
    }
  });
});

describe("the Token Home bonus, in Classic", () => {
  it("adds the config's bonus for each of the Player's Tokens Home at the end", async () => {
    await server.close();
    server = await startServer({
      economy: {
        ...economy,
        payouts: { ...economy.payouts, classic: { ...economy.payouts.classic, tokenHomeBonus: { coins: 1, xp: 2 } } },
      },
      now: () => new Date(time),
      // The Game code, then the first Player, then each Roll.
      randomInt: scripted(42, 0, ...everyTokenHome.map((roll) => roll - 1)),
    });
    const [host] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, server.createPlayer()]);

    await hostBringsEveryTokenHome(host);

    // The winner's prize, 20 Coins and 100 XP, and 4 Coins and 8 XP for their 4 Tokens Home.
    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 24, xp: 108, coinsHeldBack: 0, coinCapLeft: 26, balance: { coins: 124, xp: 118 },
    });
  });
});

describe("the ledger", () => {
  it("records the Sign-up bonus, then each Game's pay, with the Game and whether it was against humans", async () => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood");
    const [host] = await gameInPlay("classic", [luna.player, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    await earningsSentTo(host);

    const [result] = await server.gameResults();
    expect(await server.ledger(luna.accountId)).toEqual([
      signUpBonusOnly,
      { coins: 20, xp: 100, source: "game", ...noSourceIds, gameId: result?.gameId, againstHumans: true, at: morning },
    ]);
  });
});

describe("the Sign-up bonus", () => {
  it("is given the first time Ludo sees an Account, once, from the config", async () => {
    const luna = signedIn("Luna Lovegood");
    await server.playerWithNoGame(luna.player);
    await server.playerWithNoGame(luna.player);
    const otherBrowser = server.createPlayer();
    otherBrowser.signIn({ accountId: luna.accountId, name: "Luna Lovegood" });
    await server.playerWithNoGame(otherBrowser);

    expect(await server.ledger(luna.accountId)).toEqual([signUpBonusOnly]);
  });

  it("is outside the Coin cap", async () => {
    await scriptRolls(...everyTokenHome);
    const [host] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, server.createPlayer()]);

    await hostBringsEveryTokenHome(host);

    expect(await earningsSentTo(host)).toMatchObject({ coins: 20, coinCapLeft: 30 });
  });
});

describe("a claim, by a Guest creating an Account on a won Game's Result screen", () => {
  /**
   * A Guest, Neville, who has just finished a Classic Game that the Host, Luna, signed in, won in its first Turn, and
   * then signs in to a new Account, before their tab reconnects. Returns Neville's browser, its Account's ID, and the
   * Game's result.
   */
  const guestSignsInAfterAWonGame = async () => {
    await scriptRolls(...everyTokenHome);
    const neville = server.createPlayer();
    const [host, guest] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, neville]);
    await hostBringsEveryTokenHome(host);
    await wonGameSentTo(guest);
    // Signing in leaves the page for Google's, closing the tab's connection.
    await guest.close();
    const accountId = neville.signIn({ name: "Neville Longbottom" });
    const [result] = await server.gameResults();
    return { neville, accountId, result };
  };

  const signUpBonusAndExtra = { coins: 140, xp: 510, source: "signUpBonus", ...noSourceIds, at: morning };

  it("gives an Account new to Ludo the Sign-up bonus and the extra, once, recorded as the Sign-up bonus", async () => {
    const { neville, accountId } = await guestSignsInAfterAWonGame();

    const tab = await neville.connect({ claimGame: true });
    await tab.nextAccount();

    expect(await tab.nextBalance()).toEqual({ coins: 140, xp: 510 });
    await neville.connect({ claimGame: true });
    expect(await server.ledger(accountId)).toEqual([signUpBonusAndExtra]);
  });

  it("counts an Account created on another TableHop game as new, the first time it comes to Ludo", async () => {
    // A browser that has never been to Ludo, signed in on another game, says it's claiming, which the server believes.
    const player = server.createPlayer();
    const accountId = player.signIn({ name: "Luna Lovegood" });

    await player.connect({ claimGame: true });

    expect(await server.ledger(accountId)).toEqual([signUpBonusAndExtra]);
  });

  it("gives an Account new to Ludo only the Sign-up bonus when it isn't claiming", async () => {
    const { neville, accountId } = await guestSignsInAfterAWonGame();

    await neville.connect({ claimGame: false });

    expect(await server.ledger(accountId)).toEqual([signUpBonusOnly]);
  });

  it("is only made by `claimGame` set to true", async () => {
    const { neville, accountId } = await guestSignsInAfterAWonGame();

    // As no well-behaved web app would send it.
    await neville.connect({ claimGame: "true" } as unknown as HandshakeAuth);

    expect(await server.ledger(accountId)).toMatchObject([{ coins: 100, xp: 10, source: "signUpBonus" }]);
  });

  it("gives an Account Ludo has seen before nothing, whatever the web app says", async () => {
    const { neville, accountId } = await guestSignsInAfterAWonGame();
    await neville.connect();

    const tab = await neville.connect({ claimGame: true });
    await tab.nextAccount();

    expect(await tab.nextBalance()).toEqual({ coins: 100, xp: 10 });
    expect(await server.ledger(accountId)).toEqual([signUpBonusOnly]);
  });

  it("is outside the Coin cap", async () => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood").player;
    await luna.connect({ claimGame: true });
    const [host] = await gameInPlay("classic", [luna, server.createPlayer()]);

    await hostBringsEveryTokenHome(host);

    expect(await earningsSentTo(host)).toMatchObject({ coins: 20, coinCapLeft: 30 });
  });

  it("doesn't add the claimed Game to the Account's results, so its stats, Rivals and Leaderboard", async () => {
    const { neville, accountId, result } = await guestSignsInAfterAWonGame();

    await neville.connect({ claimGame: true });

    // Neville's Seat 2, opposite Luna's, as a Guest.
    expect(result?.players.find(({ seat }) => seat === 2)).toMatchObject({ accountId: null });
    expect((await server.ledger(accountId)).filter(({ source }) => source === "game")).toEqual([]);
  });
});

describe("a Game against AI Players", () => {
  /** A Classic Game the signed-in Host wins in its first Turn, against an AI Player and, if `withGuest`, a Guest. */
  const wonAgainstAnAi = async ({ withGuest = false } = {}) => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood");
    const { host, gameCode } = await server.hostInLobby({ player: luna.player });
    const ai = await server.connectAi();
    await ai.joinGame(gameCode);
    if (withGuest) await server.playerInLobby(gameCode);
    await host.startGame();
    await hostBringsEveryTokenHome(host);
    return { host, lunaId: luna.accountId };
  };

  it("pays no Coins, and the config's fraction of the XP, when every opponent is one", async () => {
    const { host, lunaId } = await wonAgainstAnAi();

    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 0, xp: 50, coinsHeldBack: 0, coinCapLeft: 50, balance: { coins: 100, xp: 60 },
    });
    expect(await server.ledger(lunaId)).toMatchObject([{}, { coins: 0, xp: 50, againstHumans: false }]);
  });

  it("says why on what the Standing pays, and marks the AI Player's Seat for everyone", async () => {
    const { host } = await wonAgainstAnAi();

    const won = await wonGameSentTo(host);
    expect(won.payout).toEqual({ coins: 0, xp: 50, reason: "onlyAiOpponents" });
    // Luna's Seat 0, and the AI Player's Seat 2, opposite.
    expect(won.board?.seats.map((seat) => seat.aiPlayer)).toEqual([false, false, true, false]);
  });

  it("pays in full with a Guest who joined through the web app among the opponents", async () => {
    const { host, lunaId } = await wonAgainstAnAi({ withGuest: true });

    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 30, xp: 120, coinsHeldBack: 0, coinCapLeft: 20, balance: { coins: 130, xp: 130 },
    });
    expect(await server.ledger(lunaId)).toMatchObject([{}, { coins: 30, xp: 120, againstHumans: true }]);
  });
});

describe("a One Kill Win Game", () => {
  it("pays only the winner Coins, and the other Player who finished the base XP", async () => {
    // The Host takes a Token from Cell 0 to 24 on four 6s, then to 25 on a 1, passing the Turn. Ginny's 1 takes a
    // Token from Cell 26 to 27, passing it back. The Host's 2 then Captures it, winning.
    await scriptRolls(6, 6, 6, 6, 1, 1, 2);
    const [host, joiner] = await gameInPlay("oneKillWin", [signedIn("Luna").player, signedIn("Ginny").player]);
    for (let moves = 0; moves < 5; moves++) {
      await host.roll();
      await host.move(0);
    }
    await joiner.roll();
    await joiner.move(0);
    await host.roll();
    await host.move(0);

    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 15, xp: 60, coinsHeldBack: 0, coinCapLeft: 35, balance: { coins: 115, xp: 70 },
    });
    expect(await earningsSentTo(joiner)).toEqual({
      state: "paid", coins: 0, xp: 20, coinsHeldBack: 0, coinCapLeft: 50, balance: { coins: 100, xp: 30 },
    });
  });
});

describe("a Game won by forfeit", () => {
  it("pays no one when it ends before the config's minimum number of Rounds", async () => {
    const luna = signedIn("Luna Lovegood");
    const [host, joiner] = await gameInPlay("classic", [luna.player, signedIn("Ginny Weasley").player]);

    await joiner.leaveGame();

    expect((await wonGameSentTo(host)).payout).toEqual({ coins: 0, xp: 0, reason: "endedEarly" });
    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 0, xp: 0, coinsHeldBack: 0, coinCapLeft: 50, balance: { coins: 100, xp: 10 },
    });
    expect(await server.ledger(luna.accountId)).toMatchObject([{ source: "signUpBonus" }]);
  });

  it("counts the winner's own Turns as its Rounds, not every Player's Turns", async () => {
    // The Host Rolls a 1, which no Token can Move by, passing the Turn to Ginny, who Leaves in it: 2 Turns in all, but
    // only the 1st Round.
    await scriptRolls(1);
    const luna = signedIn("Luna Lovegood");
    const [host, joiner] = await gameInPlay("classic", [luna.player, signedIn("Ginny Weasley").player]);
    await host.roll();

    await joiner.leaveGame();

    expect((await wonGameSentTo(host)).payout).toEqual({ coins: 0, xp: 0, reason: "endedEarly" });
    expect(await server.ledger(luna.accountId)).toMatchObject([{ source: "signUpBonus" }]);
  });

  it("pays the winner from the minimum number of Rounds on, and the Player who Left nothing", async () => {
    // The Host and Ginny each Roll a 1, which no Token can Move by, so the Host begins their 2nd Turn, the 2nd Round,
    // in which Ginny Leaves.
    await scriptRolls(1, 1);
    const ginny = signedIn("Ginny Weasley");
    const [host, joiner] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, ginny.player]);
    await host.roll();
    await joiner.roll();

    await joiner.leaveGame();

    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 20, xp: 100, coinsHeldBack: 0, coinCapLeft: 30, balance: { coins: 120, xp: 110 },
    });
    expect(await server.ledger(ginny.accountId)).toMatchObject([{ source: "signUpBonus" }]);
    expect(earningsStatesSentTo(joiner).every((state) => state === null)).toBe(true);
  });
});

describe("the Coin cap", () => {
  /** The signed-in Host wins a Classic Game against a Guest in its first Turn, and returns what they earned. */
  const hostWins = async (luna: Player) => {
    const [host] = await gameInPlay("classic", [luna, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    return earningsSentTo(host);
  };

  it("stops the Coins earned from Games in a day, but not the XP, until it resets at 00:00 IST", async () => {
    // Four Games, each with its Game code, its first Player, then its Rolls.
    const oneGame = [42, 0, ...everyTokenHome.map((roll) => roll - 1)];
    server = await server.restartWithRandomNumbers(...oneGame, ...oneGame, ...oneGame, ...oneGame);
    const luna = signedIn("Luna Lovegood").player;

    expect(await hostWins(luna)).toEqual({
      state: "paid", coins: 20, xp: 100, coinsHeldBack: 0, coinCapLeft: 30, balance: { coins: 120, xp: 110 },
    });
    expect(await hostWins(luna)).toEqual({
      state: "paid", coins: 20, xp: 100, coinsHeldBack: 0, coinCapLeft: 10, balance: { coins: 140, xp: 210 },
    });
    // 23:59 IST.
    time = "2026-11-30T18:29:59.999Z";
    expect(await hostWins(luna)).toEqual({
      state: "paid", coins: 10, xp: 100, coinsHeldBack: 10, coinCapLeft: 0, balance: { coins: 150, xp: 310 },
    });
    // 00:00 IST the next day.
    time = "2026-11-30T18:30:00.000Z";
    expect(await hostWins(luna)).toEqual({
      state: "paid", coins: 20, xp: 100, coinsHeldBack: 0, coinCapLeft: 30, balance: { coins: 170, xp: 410 },
    });
  });
});

describe("an Account's balance", () => {
  /** The events the server sent the tab, in the order they arrived, read or not. */
  const eventsSentTo = (tab: Connection) => tab.received().map((json) => (JSON.parse(json) as [string])[0]);

  it("is sent as a tab connects, after the Account and before its Game, with the Sign-up bonus", async () => {
    const tab = await server.playerWithNoGame(signedIn("Luna Lovegood").player);

    expect(await tab.nextBalance()).toEqual({ coins: 100, xp: 10 });
    expect(eventsSentTo(tab)).toEqual(["account", "balance", "noActiveGame"]);
  });

  it("is never sent to a Guest", async () => {
    await scriptRolls(...everyTokenHome);
    const [host, guest] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, server.createPlayer()]);

    await hostBringsEveryTokenHome(host);
    await earningsSentTo(host);
    await guest.ping();

    expect(eventsSentTo(guest)).not.toContain("balance");
  });

  it("is sent to every tab signed in to the Account, on every browser, before the Game says what it earned", async () => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    const otherBrowser = server.createPlayer();
    otherBrowser.signIn({ accountId: luna.accountId, name: "Luna Lovegood" });
    const otherTab = await server.playerWithNoGame(otherBrowser);
    const [host, joiner] = await gameInPlay("classic", [luna.player, ginny.player]);

    await hostBringsEveryTokenHome(host);
    await earningsSentTo(host);
    await earningsSentTo(joiner);
    // A round trip, so what was sent to this tab before has arrived.
    await otherTab.ping();

    const balancesSentTo = (tab: Connection) => tab.received().flatMap((json) => {
      const [event, balance] = JSON.parse(json) as [string, unknown];
      return event === "balance" ? [balance] : [];
    });
    expect(balancesSentTo(host)).toEqual([{ coins: 100, xp: 10 }, { coins: 120, xp: 110 }]);
    expect(balancesSentTo(otherTab)).toEqual([{ coins: 100, xp: 10 }, { coins: 120, xp: 110 }]);
    expect(balancesSentTo(joiner)).toEqual([{ coins: 100, xp: 10 }, { coins: 105, xp: 50 }]);
    // The new balance comes just before the Game that says what was earned.
    const sent = host.received().map((json) => JSON.parse(json) as [string, GameSnapshot]);
    const paidAt = sent.findIndex(([event, game]) => event === "game" && game.earnings?.state === "paid");
    expect(sent[paidAt - 1]).toEqual(["balance", { coins: 120, xp: 110 }]);
  });

  it("is null when it can't be read, which is logged, and the Account and its settings still arrive", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const accounts = createMemoryAccountStore();
    const failingAccounts: AccountStore = {
      ...accounts,
      findBalance: () => Promise.reject(new Error("Connection terminated unexpectedly")),
    };
    await server.close();
    server = await startServer({ economy, now: () => new Date(time), accounts: failingAccounts });
    const luna = signedIn("Luna Lovegood");

    const tab = await luna.player.connect();

    expect(await tab.nextAccount()).toEqual({ playerName: "Luna Lovegood", settings: {}, ...wearingNothing });
    expect(await tab.nextBalance()).toBeNull();
    expect(await tab.nextMessage()).toEqual({ event: "noActiveGame" });
    expect(logged).toHaveBeenCalledWith(
      `The balance of Account ${luna.accountId} couldn't be read:`,
      "Connection terminated unexpectedly",
    );
  });
});

describe("pay that takes a while", () => {
  it("isn't sent to a Player who has gone on to another Game by the time it's recorded", async () => {
    const accounts = createMemoryAccountStore();
    let recordPay = () => {};
    const payRecorded = new Promise<void>((resolve) => {
      recordPay = resolve;
    });
    const slowAccounts: AccountStore = {
      ...accounts,
      payForGame: async (...args) => {
        await payRecorded;
        return accounts.payForGame(...args);
      },
    };
    await server.close();
    server = await startServer({ economy, now: () => new Date(time), accounts: slowAccounts });
    const luna = signedIn("Luna Lovegood").player;
    const [host, joiner] = await gameInPlay("classic", [luna, signedIn("Ginny Weasley").player]);
    await joiner.leaveGame();
    const { host: newHost } = await server.hostInLobby({ player: luna });

    recordPay();
    // Long enough for the pay to be recorded, and any Game to be sent.
    await new Promise((resolve) => setTimeout(resolve, 50));

    const sent = [...allEarningsSentTo(host), ...allEarningsSentTo(newHost)];
    expect(sent).toEqual([]);
  });
});

describe("a tab that reconnects while showing a won Game", () => {
  it("is sent the Game again, with what its Account earned", async () => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood").player;
    const [host] = await gameInPlay("classic", [luna, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    const paid = await earningsSentTo(host);
    await host.close();

    const tab = await luna.connect({ showingEndedGame: true });

    const message = await tab.nextMessage();
    expect(message).toMatchObject({ event: "game", game: { state: "won", earnings: paid } });
  });

  it("is told its Account's earnings are still being worked out, then what they were", async () => {
    const accounts = createMemoryAccountStore();
    let recordPay = () => {};
    const payRecorded = new Promise<void>((resolve) => {
      recordPay = resolve;
    });
    const slowAccounts: AccountStore = {
      ...accounts,
      payForGame: async (...args) => {
        await payRecorded;
        return accounts.payForGame(...args);
      },
    };
    await server.close();
    server = await startServer({
      economy,
      now: () => new Date(time),
      accounts: slowAccounts,
      randomInt: scripted(42, 0, ...everyTokenHome.map((roll) => roll - 1)),
    });
    const luna = signedIn("Luna Lovegood").player;
    const [host] = await gameInPlay("classic", [luna, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    await host.close();

    const tab = await luna.connect({ showingEndedGame: true });
    const message = await tab.nextMessage();
    recordPay();

    expect(message).toMatchObject({ event: "game", game: { state: "won", earnings: { state: "calculating" } } });
    expect(await earningsSentTo(tab)).toEqual({
      state: "paid", coins: 20, xp: 100, coinsHeldBack: 0, coinCapLeft: 30, balance: { coins: 120, xp: 110 },
    });
  });

  it("is told its Account's earnings couldn't be worked out, if they couldn't", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failingAccountId = "3f1c9a52-7d4e-4b8a-9e21-5c6d7e8f9a0b";
    await server.close();
    server = await startServer(
      { economy, now: () => new Date(time), randomInt: scripted(42, 0, ...everyTokenHome.map((roll) => roll - 1)) },
      { devSettings: { ...devSettingsOff, failingAccountId } },
    );
    const luna = server.createPlayer();
    luna.signIn({ accountId: failingAccountId, name: "Luna Lovegood" });
    const [host] = await gameInPlay("classic", [luna, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    await earningsSentTo(host);
    await host.close();

    const tab = await luna.connect({ showingEndedGame: true });

    expect(await tab.nextMessage()).toMatchObject({ event: "game", game: { earnings: { state: "failed" } } });
  });

  it("is told it has no active Game when it isn't showing one that has ended", async () => {
    await scriptRolls(...everyTokenHome);
    const luna = signedIn("Luna Lovegood").player;
    const [host] = await gameInPlay("classic", [luna, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    await earningsSentTo(host);
    await host.close();

    const tab = await luna.connect();

    expect(await tab.nextMessage()).toEqual({ event: "noActiveGame" });
  });

  it("is never sent a Game its Player Left", async () => {
    const luna = signedIn("Luna Lovegood").player;
    const [host, joiner] = await gameInPlay("classic", [server.createPlayer(), luna]);
    await joiner.leaveGame();
    await wonGameSentTo(host);
    await joiner.close();

    const tab = await luna.connect({ showingEndedGame: true });

    expect(await tab.nextMessage()).toEqual({ event: "noActiveGame" });
  });
});

describe("an Account's pay that fails", () => {
  /**
   * Restarts the server with an Account store whose pay fails, as when a database connection drops, for the Account
   * with the ID in `failing`, as many times in a row as it says, then works. Its tries are counted in `tries`.
   */
  const withFailingPay = async () => {
    const accounts = createMemoryAccountStore();
    const failing = { accountId: "", times: 0 };
    const tries = { count: 0 };
    const failingAccounts: AccountStore = {
      ...accounts,
      payForGame: async (...args) => {
        if (args[0].accountId === failing.accountId) {
          tries.count++;
          if (tries.count <= failing.times) throw new Error("Connection terminated unexpectedly");
        }
        return accounts.payForGame(...args);
      },
    };
    await server.close();
    server = await startServer({
      economy,
      now: () => new Date(time),
      accounts: failingAccounts,
      // The Game code, then the first Player, then each Roll.
      randomInt: scripted(42, 0, ...everyTokenHome.map((roll) => roll - 1)),
    });
    return { failing, tries };
  };

  it("is tried again, and paid when a try works", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { failing, tries } = await withFailingPay();
    const luna = signedIn("Luna Lovegood");
    Object.assign(failing, { accountId: luna.accountId, times: 2 });
    const [host] = await gameInPlay("classic", [luna.player, server.createPlayer()]);

    await hostBringsEveryTokenHome(host);

    expect(await earningsSentTo(host)).toEqual({
      state: "paid", coins: 20, xp: 100, coinsHeldBack: 0, coinCapLeft: 30, balance: { coins: 120, xp: 110 },
    });
    expect(tries.count).toBe(3);
    expect(logged).not.toHaveBeenCalled();
  });

  it("is told it couldn't be worked out once every try fails, which is logged, and the others are still paid", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { failing, tries } = await withFailingPay();
    const luna = signedIn("Luna Lovegood");
    Object.assign(failing, { accountId: luna.accountId, times: Infinity });
    const [host, joiner] = await gameInPlay("classic", [luna.player, signedIn("Ginny Weasley").player]);

    await hostBringsEveryTokenHome(host);

    expect(await earningsSentTo(joiner)).toEqual({
      state: "paid", coins: 5, xp: 40, coinsHeldBack: 0, coinCapLeft: 45, balance: { coins: 105, xp: 50 },
    });
    expect(await earningsSentTo(host)).toEqual({ state: "failed" });
    // Ginny sees her own Coins and XP on her Seat, and that Luna's couldn't be worked out.
    const [, seen] = JSON.parse(joiner.received().at(-1) ?? "[]") as [string, GameSnapshot];
    expect(seen.board?.seats.map((seat) => seat.earnings?.state ?? null)).toEqual(["failed", null, "paid", null]);
    expect(tries.count).toBe(3);
    expect(logged).toHaveBeenCalledOnce();
    expect(logged).toHaveBeenCalledWith(
      `Account ${luna.accountId} couldn't be paid for Game ${(await server.gameResults())[0]?.gameId}:`,
      "Connection terminated unexpectedly",
    );
  });
});

describe("the development settings", () => {
  /** Restarts the server with these development settings, and the Host's Rolls bringing every Token Home. */
  const withDevSettings = async (devSettings: Partial<DevSettings>) => {
    await server.close();
    server = await startServer(
      { economy, now: () => new Date(time), randomInt: scripted(42, 0, ...everyTokenHome.map((roll) => roll - 1)) },
      { devSettings: { ...devSettingsOff, ...devSettings } },
    );
  };

  it("can make each try to pay an Account wait first, so its earnings show as being worked out", async () => {
    await withDevSettings({ payDelay: 300 });
    const [host] = await gameInPlay("classic", [signedIn("Luna Lovegood").player, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    const wonAt = Date.now();

    expect(await earningsSentTo(host)).toMatchObject({ state: "paid", coins: 20, xp: 100 });
    expect(Date.now() - wonAt).toBeGreaterThanOrEqual(250);
  });

  it("can make one Account's pay fail, while the others are paid", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failingAccountId = "3f1c9a52-7d4e-4b8a-9e21-5c6d7e8f9a0b";
    await withDevSettings({ failingAccountId });
    const luna = server.createPlayer();
    luna.signIn({ accountId: failingAccountId, name: "Luna Lovegood" });
    const [host, joiner] = await gameInPlay("classic", [luna, signedIn("Ginny Weasley").player]);

    await hostBringsEveryTokenHome(host);

    expect(await earningsSentTo(host)).toEqual({ state: "failed" });
    expect(await earningsSentTo(joiner)).toMatchObject({ state: "paid", coins: 5, xp: 40 });
  });

  it("can start the server's clock at a time of their own, from which it runs on", async () => {
    // 23:59 IST, a minute before the Coin cap resets.
    await withDevSettings({ clockStart: new Date("2026-11-30T18:29:00.000Z") });
    const luna = signedIn("Luna Lovegood");
    await server.playerWithNoGame(luna.player);
    // The real clock moves on two minutes, so the server's reads 00:01 IST, after the reset.
    time = "2026-11-30T03:02:00.000Z";
    const [host] = await gameInPlay("classic", [luna.player, server.createPlayer()]);
    await hostBringsEveryTokenHome(host);
    await earningsSentTo(host);

    expect((await server.ledger(luna.accountId)).map((entry) => [entry.source, entry.at])).toEqual([
      ["signUpBonus", "2026-11-30T18:29:00.000Z"],
      ["game", "2026-11-30T18:31:00.000Z"],
    ]);
  });
});

/** Random numbers scripted to be these in turn, then 0. */
const scripted = (...numbers: number[]) => () => numbers.shift() ?? 0;
