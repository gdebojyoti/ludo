import { randomUUID } from "node:crypto";

import { achievementConfig, economyConfig, type EconomyConfig, type GameModePayout, type Prize } from "@ludo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameServerOptions } from "./server.js";
import { createMemoryAccountStore } from "./account-store.js";
import { createMemoryGameResultStore, type GameResult, type PlayerResult } from "./game-results.js";
import { startServer, type Connection, type Player, type TestServer } from "./testing.js";

// The real Achievements, with what Games pay, and what a new Account gets, of the tests' own: 20 Coins and 100 XP for the
// winner, and nothing for anyone else. A Game won by forfeit counts from its 2nd Round (ADR-0018).
const nothing: Prize = { coins: 0, xp: 0 };
const winnerOnly: [Prize, ...Prize[]] = [{ coins: 20, xp: 100 }, nothing];
const payout: GameModePayout = {
  prizes: { 2: winnerOnly, 3: winnerOnly, 4: winnerOnly },
  captureBonus: nothing,
  tokenHomeBonus: nothing,
  minRoundsBeforeForfeitPays: 2,
};
const economy: EconomyConfig = {
  ...economyConfig,
  payouts: { classic: payout, oneKillWin: payout },
  dailyCoinCap: 50,
  signUpBonus: { coins: 0, xp: 0 },
};

// Friday 4 December 2026, in the afternoon, in the week from Wednesday 2 December 00:00 IST to the next.
const friday = "2026-12-04T10:00:00.000Z";
const nextWeekStart = "2026-12-08T18:30:00.000Z";
const weeksLater = "2026-12-30T10:00:00.000Z";

let server: TestServer;
let time: number;

/**
 * Starts the server again with the real Achievements, and these options. Every random choice is the first there is, so
 * a Game's Host goes first, and every Roll is a 1, which no Token in its Yard can Move by.
 */
const restart = async (options: GameServerOptions = {}) => {
  await server?.close();
  server = await startServer({
    economy,
    achievements: achievementConfig,
    now: () => new Date(time),
    randomInt: () => 0,
    ...options,
  });
};

beforeEach(async () => {
  time = Date.parse(friday);
  await restart();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
});

/** A new browser, signed in to a new Account with this Google name, and that Account's ID. */
const signedIn = (name: string): { player: Player; accountId: string } => {
  const player = server.createPlayer();
  return { player, accountId: player.signIn({ name }) };
};

/**
 * A Classic Game the `winner` hosts and wins as the `loser` Leaves, in its 2nd Round unless it's said, once the winner has
 * been paid for it. It starts a second after whatever came before it. Returns a tab of each.
 */
const wonByForfeit = async (winner: Player, loser: Player, rounds = 2): Promise<[Connection, Connection]> => {
  const { host, gameCode } = await server.hostInLobby({ player: winner });
  const joiner = await server.playerInLobby(gameCode, { player: loser });
  time += 1000;
  await host.startGame();
  for (let round = 1; round < rounds; round++) {
    await host.roll();
    await joiner.roll();
  }
  await joiner.leaveGame();
  for (;;) {
    const message = await host.nextMessage();
    if (message.event === "game" && message.game.earnings?.state === "paid") return [host, joiner];
  }
};

/** Reads the Games sent to the tab until one says which Achievements it earned, and returns them. */
const achievementsSentTo = async (tab: Connection): Promise<string[]> => {
  for (;;) {
    const message = await tab.nextMessage();
    if (message.event === "game" && message.game.achievements.length > 0) return message.game.achievements;
  }
};

/** The Achievements on the Profile of the Player's Account, read by connecting, as by opening the Profile. */
const achievementsOf = async (player: Player): Promise<string[]> => {
  const reply = await (await server.playerWithNoGame(player)).ownProfile();
  if (!reply.ok) throw new Error(`The Profile was refused: ${reply.reason}`);
  return reply.profile.achievements;
};

/** What the ledger of the Account with this ID has from Achievements. */
const fromAchievements = async (accountId: string) => {
  return (await server.ledger(accountId)).filter(({ source }) => source === "achievement");
};

/** A finished Game an Account was in, as it's kept: what it did, its opponents, and the Game's Rounds and mode. */
type PlayedGame = Partial<PlayerResult> & {
  mode?: GameResult["mode"];
  opponents?: Array<Partial<PlayerResult>>;
  rounds?: number | null;
  counts?: boolean;
};

let gamesKept = 0;

/** The result of the Game, each ending after the one before it. The Account won it, against a Guest, unless it's said. */
const resultOf = (accountId: string, game: PlayedGame): GameResult => {
  const { mode = "classic", opponents = [{}], rounds = 30, counts = true, ...own } = game;
  const player = (result: Partial<PlayerResult>, seat: number): PlayerResult => {
    const played = { joinedVia: "webApp" as const, accountId: null, captures: 1, tokensHome: 1, left: false };
    return { seat, ...played, standing: 2, ...result };
  };
  return {
    gameId: randomUUID(),
    mode,
    turnsPlayed: 60,
    rounds,
    counts,
    endedAt: new Date(Date.parse("2026-11-01T00:00:00.000Z") + gamesKept++ * 60_000).toISOString(),
    players: [{ standing: 1, accountId, ...own }, ...opponents].map(player),
  };
};

const times = (count: number, game: PlayedGame): PlayedGame[] => Array.from({ length: count }, () => game);

const lost = { standing: 2 };
const leftGame = { standing: 2, left: true };
const leaver = { left: true };
const okw = { mode: "oneKillWin" } as const;
const rivals = Array.from({ length: 5 }, () => ({ accountId: randomUUID() }));
const [rival, otherRival] = rivals;

// Each Achievement in #65's list but Weekly Champion, with Games that don't earn it, however near, and then the one that
// does.
const earnedBy: Array<[name: string, notQuite: PlayedGame[], last: PlayedGame]> = [
  ["First Win", [lost, leftGame, { counts: false }], {}],
  ["Both Ways", [{}, { ...okw, ...lost }], okw],
  [
    "So Close",
    [{ ...lost, tokensHome: 2 }, { ...leftGame, tokensHome: 3 }, { tokensHome: 4 }],
    { ...lost, tokensHome: 3 },
  ],
  ["Winning Habit", [...times(9, {}), lost], okw],
  ["Ludo Legend", [...times(49, {}), lost], {}],
  ["Old Hand", [...times(50, lost), ...times(49, okw), leftGame], lost],
  ["Gotcha", [{ captures: 9 }], { ...lost, captures: 1 }],
  ["On the Prowl", [{ captures: 60 }, { ...lost, captures: 39 }], { ...okw, captures: 1 }],
  ["The Hunter", [{ captures: 499 }], { captures: 1 }],
  ["Homecoming", [...times(24, { tokensHome: 4 }), { ...lost, tokensHome: 3 }], { ...lost, tokensHome: 1 }],
  ["Hat-trick", [{}, {}, lost, {}, {}, leftGame, {}, { ...okw, ...lost }, { ...lost, counts: false }, {}], {}],
  ["Unstoppable", [...times(4, {}), lost, ...times(4, {}), okw], {}],
  ["Triple Strike", [okw, okw, { ...okw, ...lost }, okw, okw, {}], okw],
  [
    "Full Table",
    [{ opponents: [{}, {}] }, { opponents: [{}, {}, leaver] }, { ...lost, opponents: [{}, {}, {}] }],
    { opponents: [{}, {}, {}] },
  ],
  ["Rampage", [{ captures: 9 }, { ...okw, captures: 10 }], { ...lost, captures: 10 }],
  [
    "Peacekeeper",
    [{ captures: 1 }, { captures: 0, opponents: [leaver] }, { ...lost, captures: 0 }],
    { captures: 0, opponents: [{}, leaver] },
  ],
  [
    "Clean Sweep",
    [
      { opponents: [{ tokensHome: 0 }, { tokensHome: 1 }] },
      { opponents: [{ tokensHome: 0 }, { tokensHome: 0, ...leaver }] },
      { ...okw, opponents: [{ tokensHome: 0 }] },
    ],
    { opponents: [{ tokensHome: 0 }, { tokensHome: 0 }] },
  ],
  [
    "Quick Strike",
    [{ ...okw, rounds: 6 }, { ...okw, rounds: 5, opponents: [leaver] }, { ...okw, rounds: null }, { rounds: 5 }],
    { ...okw, rounds: 5 },
  ],
  ["Social Circle", [...times(2, { opponents: rivals.slice(0, 3) }), { opponents: [rivals[3] ?? {}, {}] }], {
    ...lost,
    opponents: [rivals[4] ?? {}],
  }],
  [
    "Nemesis",
    [
      ...times(9, { opponents: [rival ?? {}] }),
      { opponents: [otherRival ?? {}] },
      { ...lost, opponents: [rival ?? {}] },
      {},
    ],
    { ...okw, opponents: [rival ?? {}, otherRival ?? {}] },
  ],
];

describe("each Achievement in the list", () => {
  it.each(earnedBy)("is earned when its condition is met, and not before: %s", async (name, notQuite, last) => {
    const gameResults = createMemoryGameResultStore();
    await restart({ gameResults });
    const luna = signedIn("Luna Lovegood");

    for (const game of notQuite) await gameResults.save(resultOf(luna.accountId, game));
    expect(await achievementsOf(luna.player)).not.toContain(name);

    await gameResults.save(resultOf(luna.accountId, last));
    expect(await achievementsOf(luna.player)).toContain(name);
  });
});

describe("a Streak", () => {
  /** The Player Leaves a new 3-Player Classic Game at once, and the two Guests left in it play on. Returns their tabs. */
  const leavesGamePlayedOn = async (player: Player): Promise<[Connection, Connection]> => {
    const { host, gameCode } = await server.hostInLobby({ player });
    const guests: [Connection, Connection] = [await server.playerInLobby(gameCode), await server.playerInLobby(gameCode)];
    await host.startGame();
    time += 1000;
    await host.leaveGame();
    return guests;
  };

  const wins = async (player: Player, count: number) => {
    for (let game = 0; game < count; game++) await wonByForfeit(player, server.createPlayer());
  };

  it("ends the moment its Account Leaves, while the others play on", async () => {
    const luna = signedIn("Luna Lovegood").player;
    await wins(luna, 2);
    await leavesGamePlayedOn(luna);
    await wins(luna, 1);

    expect(await achievementsOf(luna)).not.toContain("Hat-trick");
  });

  it("started after its Account Left isn't ended when the Game it Left is over", async () => {
    const luna = signedIn("Luna Lovegood").player;
    const [guest, otherGuest] = await leavesGamePlayedOn(luna);
    await wins(luna, 2);
    // Past the minimum Rounds, so the Game counts.
    for (let round = 0; round < 2; round++) for (const tab of [guest, otherGuest]) await tab.roll();
    time += 1000;
    await otherGuest.leaveGame();
    expect((await server.gameResults()).at(-1)).toMatchObject({ counts: true, players: [{}, {}, {}] });
    await wins(luna, 1);

    expect(await achievementsOf(luna)).toContain("Hat-trick");
  });

  it("ends for everyone who Leaves a Game that ends too early to count, but not for the Player left in it", async () => {
    const [luna, ginny, cho] = [signedIn("Luna").player, signedIn("Ginny").player, signedIn("Cho").player];
    for (const player of [luna, ginny, cho]) await wins(player, 2);
    const { host, gameCode } = await server.hostInLobby({ player: luna });
    const ginnyTab = await server.playerInLobby(gameCode, { player: ginny });
    await server.playerInLobby(gameCode, { player: cho });
    await host.startGame();
    time += 1000;
    await host.leaveGame();
    await ginnyTab.leaveGame();
    expect((await server.gameResults()).at(-1)).toMatchObject({ counts: false });
    for (const player of [luna, ginny, cho]) await wins(player, 1);

    expect(await achievementsOf(luna)).not.toContain("Hat-trick");
    expect(await achievementsOf(ginny)).not.toContain("Hat-trick");
    expect(await achievementsOf(cho)).toContain("Hat-trick");
  });

  it("isn't ended by Leaving a Game against only AI Players", async () => {
    const luna = signedIn("Luna Lovegood").player;
    await wins(luna, 2);
    const { host, gameCode } = await server.hostInLobby({ player: luna });
    await (await server.connectAi()).joinGame(gameCode);
    await host.startGame();
    time += 1000;
    await host.leaveGame();
    await wins(luna, 1);

    expect(await achievementsOf(luna)).toContain("Hat-trick");
  });

  it("goes on when a Leave can't be kept, which is logged, and the Player still Leaves", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const gameResults = createMemoryGameResultStore();
    const saveLeave = () => Promise.reject(new Error("Connection terminated unexpectedly"));
    await restart({ gameResults: { ...gameResults, saveLeave } });
    const luna = signedIn("Luna Lovegood");
    await leavesGamePlayedOn(luna.player);

    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining(`Account ${luna.accountId} Leaving Game`),
      "Connection terminated unexpectedly",
    );
    await wins(luna.player, 1);
  });
});

describe("Weekly Champion", () => {
  const champion = "Weekly Champion";

  it("is earned by finishing a week first on the Leaderboard, once the week has ended, with its Title", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    for (let game = 0; game < 2; game++) await wonByForfeit(luna.player, ginny.player);
    await wonByForfeit(ginny.player, luna.player);

    time = Date.parse(nextWeekStart) - 1;
    expect(await achievementsOf(luna.player)).not.toContain(champion);

    time = Date.parse(nextWeekStart);
    expect(await achievementsOf(luna.player)).toContain(champion);
    expect(await achievementsOf(ginny.player)).not.toContain(champion);
    const tab = await server.playerWithNoGame(luna.player);
    // Held, but shown only once Luna picks it.
    expect(await tab.ownProfile()).toMatchObject({ ok: true, profile: { title: null } });
    expect(await tab.showTitle("weeklyChampion")).toEqual({ ok: true });
    expect(await tab.ownProfile()).toMatchObject({ ok: true, profile: { title: champion } });
  });

  it("is earned by every Account tied first", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    await wonByForfeit(luna.player, ginny.player);
    await wonByForfeit(ginny.player, luna.player);

    time = Date.parse(nextWeekStart);

    expect(await achievementsOf(luna.player)).toContain(champion);
    expect(await achievementsOf(ginny.player)).toContain(champion);
  });

  it("is earned for any past week, even if the server slept through it, and only once", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    await wonByForfeit(luna.player, ginny.player);
    time = Date.parse(nextWeekStart);
    await wonByForfeit(ginny.player, luna.player);
    await wonByForfeit(ginny.player, server.createPlayer());

    time = Date.parse(weeksLater);

    expect(await achievementsOf(luna.player)).toContain(champion);
    expect(await achievementsOf(ginny.player)).toContain(champion);
    expect((await achievementsOf(luna.player)).filter((name) => name === champion)).toHaveLength(1);
  });
});

describe("an Achievement (ADR-0019)", () => {
  it("is earned as its Game ends, told to its Account in that Game, and gives its reward", async () => {
    const luna = signedIn("Luna Lovegood");

    const [host] = await wonByForfeit(luna.player, server.createPlayer());

    expect(await achievementsSentTo(host)).toEqual(["First Win"]);
    expect(await fromAchievements(luna.accountId)).toEqual([{
      coins: 0,
      xp: 100,
      source: "achievement",
      gameId: null,
      againstHumans: null,
      achievementId: "firstWin",
      cosmeticId: null,
      gateway: null,
      paymentId: null,
      packId: null,
      at: new Date(time).toISOString(),
    }]);
    expect(await achievementsOf(luna.player)).toEqual(["First Win"]);
  });

  it("is told to nobody else in the Game", async () => {
    const [host, joiner] = [signedIn("Luna Lovegood").player, signedIn("Ginny Weasley").player];
    const { host: hostTab, gameCode } = await server.hostInLobby({ player: host });
    const joinerTab = await server.playerInLobby(gameCode, { player: joiner });
    const guestTab = await server.playerInLobby(gameCode);
    await hostTab.startGame();
    for (const tab of [hostTab, joinerTab, guestTab]) await tab.roll();
    // The Host, Luna, is in the 2nd Round, and wins once both others have Left.
    await joinerTab.leaveGame();
    await guestTab.leaveGame();

    expect(await achievementsSentTo(hostTab)).toEqual(["First Win"]);
    for (const tab of [joinerTab, guestTab]) {
      await tab.ping();
      expect(tab.received().some((json) => json.includes("First Win"))).toBe(false);
    }
  });

  it("sends its Account's new balance to every tab, before the Game that tells it", async () => {
    const luna = signedIn("Luna Lovegood").player;
    const otherTab = await server.playerWithNoGame(luna);

    const [host] = await wonByForfeit(luna, server.createPlayer());
    await achievementsSentTo(host);

    // As it connected, then once the Game paid it, then with First Win's XP.
    const balances = [{ coins: 0, xp: 0 }, { coins: 20, xp: 100 }, { coins: 20, xp: 200 }];
    for (const balance of balances) expect(await otherTab.nextBalance()).toEqual(balance);
    const sent = host.received().map((json) => JSON.parse(json) as [string, unknown]);
    expect(sent.at(-2)).toEqual(["balance", balances.at(-1)]);
  });

  it("is told again to a tab that reconnects while showing the Game", async () => {
    const luna = signedIn("Luna Lovegood").player;
    const [host] = await wonByForfeit(luna, server.createPlayer());
    await achievementsSentTo(host);
    await host.close();

    const tab = await luna.connect({ showingEndedGame: true });

    expect(await tab.nextMessage()).toMatchObject({
      event: "game",
      game: { achievements: ["First Win"], earnings: { state: "paid" } },
    });
  });

  it("is told in its Game even when a tab that connects as the Game ends is what grants it", async () => {
    const accounts = createMemoryAccountStore();
    let recordPay = () => {};
    const payRecorded = new Promise<void>((resolve) => {
      recordPay = resolve;
    });
    await restart({
      accounts: {
        ...accounts,
        payForGame: async (...args) => {
          await payRecorded;
          return accounts.payForGame(...args);
        },
      },
    });
    const luna = signedIn("Luna Lovegood").player;
    const { host, gameCode } = await server.hostInLobby({ player: luna });
    const joiner = await server.playerInLobby(gameCode);
    await host.startGame();
    await host.roll();
    await joiner.roll();
    await joiner.leaveGame();

    // The result is kept, but the Game isn't paid yet.
    expect(await achievementsOf(luna)).toEqual(["First Win"]);
    recordPay();

    expect(await achievementsSentTo(host)).toEqual(["First Win"]);
    // The Game's pay and First Win's XP.
    const balances = host.received().map((json) => JSON.parse(json) as [string, unknown])
      .filter(([event]) => event === "balance");
    expect(balances.at(-1)).toEqual(["balance", { coins: 20, xp: 200 }]);
  });

  it("is told in its Game even when its Account's new balance can't be read, which is logged", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const accounts = createMemoryAccountStore();
    await restart({
      accounts: { ...accounts, findBalance: () => Promise.reject(new Error("Connection terminated unexpectedly")) },
    });
    const luna = signedIn("Luna Lovegood");

    const [host] = await wonByForfeit(luna.player, server.createPlayer());

    expect(await achievementsSentTo(host)).toEqual(["First Win"]);
    expect(logged).toHaveBeenLastCalledWith(
      `The balance of Account ${luna.accountId} couldn't be sent:`,
      "Connection terminated unexpectedly",
    );
  });

  it("isn't earned in a Game that doesn't count (ADR-0018)", async () => {
    // The AI Player Rolls, and is told soon after that it's still waiting for its next Turn.
    await restart({ waitForTurnTimeout: 20 });
    const luna = signedIn("Luna Lovegood");
    // Won by forfeit too soon.
    await wonByForfeit(luna.player, server.createPlayer(), 1);
    // Only against an AI Player, in the 2nd Round.
    const { host, gameCode } = await server.hostInLobby({ player: luna.player });
    const ai = await server.connectAi();
    await ai.joinGame(gameCode);
    await host.startGame();
    await host.roll();
    await ai.waitForTurn();
    await ai.leaveGame();

    expect((await server.gameResults()).map(({ counts }) => counts)).toEqual([false, false]);
    expect(await achievementsOf(luna.player)).toEqual([]);
    expect(await fromAchievements(luna.accountId)).toEqual([]);
  });

  it("is granted as an Account connects if it already meets it, dated then, and only once", async () => {
    const gameResults = createMemoryGameResultStore();
    await restart({ gameResults });
    const luna = signedIn("Luna Lovegood");
    for (const game of times(5, {})) await gameResults.save(resultOf(luna.accountId, game));

    await server.playerWithNoGame(luna.player);
    time += 60_000;
    const tab = await server.playerWithNoGame(luna.player);

    expect(await tab.ownProfile()).toMatchObject({
      ok: true,
      profile: { achievements: ["Unstoppable", "Hat-trick", "First Win"] },
    });
    expect(await tab.locker()).toMatchObject({
      locker: { titles: [{ titleId: "unstoppable", achievementId: "unstoppable" }] },
    });
    expect((await fromAchievements(luna.accountId)).map(({ achievementId, at }) => [achievementId, at])).toEqual([
      ["firstWin", friday],
      ["hatTrick", friday],
      ["unstoppable", friday],
    ]);
    // 100, 150 and 400 XP, and Unstoppable's Coins.
    expect(await tab.nextBalance()).toEqual({ coins: 50, xp: 650 });
  });

  it("gives Coins outside the Coin cap (ADR-0012)", async () => {
    const gameResults = createMemoryGameResultStore();
    await restart({ gameResults });
    const luna = signedIn("Luna Lovegood");
    for (const game of times(5, {})) await gameResults.save(resultOf(luna.accountId, game));

    // Unstoppable's 50 Coins, all a day's cap, come as Luna connects, before the Game.
    const [host] = await wonByForfeit(luna.player, server.createPlayer());

    const sent = host.received().map((json) => JSON.parse(json) as [string, unknown]);
    expect(sent.at(-1)).toMatchObject(["game", { earnings: { coins: 20, coinCapLeft: 30, balance: { coins: 70 } } }]);
  });

  it("is on the Account's Profile as another Player sees it", async () => {
    const luna = signedIn("Luna Lovegood").player;
    await achievementsSentTo((await wonByForfeit(luna, server.createPlayer()))[0]);
    const { gameCode } = await server.hostInLobby({ player: luna });
    const guest = await server.playerInLobby(gameCode);

    expect(await guest.playerProfile({ player: 0 })).toMatchObject({
      ok: true,
      profile: { achievements: ["First Win"] },
    });
  });

  it("that couldn't be granted is logged, and granted the next time the Account connects", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const accounts = createMemoryAccountStore();
    let failing = true;
    await restart({
      accounts: {
        ...accounts,
        grantAchievements: async (...args) => {
          if (failing) throw new Error("Connection terminated unexpectedly");
          return accounts.grantAchievements(...args);
        },
      },
    });
    const luna = signedIn("Luna Lovegood");
    await wonByForfeit(luna.player, server.createPlayer());
    // Signed in all the same.
    expect(await achievementsOf(luna.player)).toEqual([]);
    expect(logged).toHaveBeenCalledWith(
      `The Achievements of Account ${luna.accountId} couldn't be granted:`,
      "Connection terminated unexpectedly",
    );

    failing = false;

    expect(await achievementsOf(luna.player)).toEqual(["First Win"]);
  });
});
