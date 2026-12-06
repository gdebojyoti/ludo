import {
  economyConfig,
  levelOf,
  maxRivals,
  type EconomyConfig,
  type GameMode,
  type GameModePayout,
  type ModeStats,
  type Prize,
  type ProfileOf,
} from "@ludo/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMemoryAccountStore } from "./account-store.js";
import { createMemoryGameResultStore } from "./game-results.js";
import { startServer, type Connection, type Player, type TestServer } from "./testing.js";

// The real economy, but for what a Game pays, of the tests' own: nothing, and counting from its first Round, so a Game
// every other Player Leaves at once counts (ADR-0018), and each Account's XP stays its Sign-up bonus.
const nothing: [Prize, ...Prize[]] = [{ coins: 0, xp: 0 }];
const paysNothing: GameModePayout = {
  prizes: { 2: nothing, 3: nothing, 4: nothing },
  captureBonus: { coins: 0, xp: 0 },
  tokenHomeBonus: { coins: 0, xp: 0 },
  minRoundsBeforeForfeitPays: 0,
};
const economy: EconomyConfig = { ...economyConfig, payouts: { classic: paysNothing, oneKillWin: paysNothing } };

let server: TestServer;

beforeEach(async () => {
  // A clock a second on each time it's read, so each Game ends after the one before.
  let tick = 0;
  server = await startServer({ now: () => new Date(Date.UTC(2026, 11, 1) + tick++ * 1000), economy });
});

afterEach(async () => {
  await server.close();
});

/** A new browser, signed in to a new Account with this Google name. */
const signedIn = (name: string): Player => {
  const player = server.createPlayer();
  player.signIn({ name });
  return player;
};

/**
 * A Game following `mode` between these Players, the first its Host, each joining in turn, won by the one at `winner`
 * in that order once every other Player Leaves. Returns a tab of each, in the same order.
 */
const playedGame = async (players: Player[], winner: number, mode: GameMode = "classic") => {
  const tabs = await inLobby(players, mode);
  await tabs[0]?.startGame();
  for (const [index, tab] of tabs.entries()) if (index !== winner) await tab.leaveGame();
  return tabs;
};

/** A tab of each of these Players, in the Lobby of a new Game following `mode`, the first its Host. */
const inLobby = async (players: Player[], mode: GameMode = "classic"): Promise<Connection[]> => {
  const [hostPlayer, ...joiners] = players;
  const { host, gameCode } = await server.hostInLobby({ ...(hostPlayer && { player: hostPlayer }), mode });
  const tabs = [host];
  for (const player of joiners) tabs.push(await server.playerInLobby(gameCode, { player }));
  return tabs;
};

/** The Profile this tab is sent. */
const profileSeenBy = async (tab: Connection | undefined, player: ProfileOf) => {
  const reply = await tab?.playerProfile(player);
  if (!reply?.ok) throw new Error(`The Profile was refused: ${reply?.reason}`);
  return reply.profile;
};

/** The own Profile this tab is sent. */
const ownProfileSeenBy = async (tab: Connection | undefined) => {
  const reply = await tab?.ownProfile();
  if (!reply?.ok) throw new Error(`The Profile was refused: ${reply?.reason}`);
  return reply.profile;
};

/** The tests' economy, with a catalogue of their own, and the Coins for a new Account to buy all of it. */
const withCosmetics: EconomyConfig = {
  ...economy,
  signUpBonus: { coins: 100, xp: 0 },
  cosmetics: {
    owl: { name: "Owl", slot: "avatar", price: 10 },
    vines: { name: "Vines", slot: "profileFrame", price: 10 },
    midnight: { name: "Midnight", slot: "theme", price: 10 },
  },
  levelRewards: {},
};

/** The tab's Account buys and equips everything in that catalogue. */
const equipAll = async (tab: Connection) => {
  for (const [slot, cosmeticId] of [["avatar", "owl"], ["profileFrame", "vines"], ["theme", "midnight"]] as const) {
    await tab.buyCosmetic(cosmeticId);
    expect(await tab.equipCosmetic(slot, cosmeticId)).toEqual({ ok: true });
  }
};

/** The Level of an Account with only its Sign-up bonus's XP. */
const newLevel = levelOf(economyConfig.signUpBonus.xp, economyConfig).level;

const none: ModeStats = { played: 0, won: 0, captures: 0, tokensHome: 0 };

/** A Rival's look when their Account has equipped no Avatar and no Profile frame. */
const noLooks = { avatar: null, profileFrame: null };

describe("a Player's Profile, opened from their Player in the viewer's Game", () => {
  it("has the Account's Level, its stats in each Game mode, and the viewer's record against it", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    await playedGame([luna, ginny], 0);
    await playedGame([luna, ginny], 1, "oneKillWin");
    await playedGame([ginny, luna], 0, "oneKillWin");
    const [lunaTab] = await inLobby([luna, ginny]);

    // Ginny, second in the Lobby.
    expect(await lunaTab?.playerProfile({ player: 1 })).toEqual({
      ok: true,
      profile: {
        playerName: "Ginny Weasley",
        title: null,
        cosmetics: {},
        level: newLevel,
        stats: { classic: { ...none, played: 1 }, oneKillWin: { ...none, played: 2, won: 2 } },
        achievements: [],
        record: { wins: 1, losses: 2 },
      },
    });
  });

  it("finds a Player by their Seat once the Game has started, a Player who Left too, on its Result screen", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");

    const [lunaTab] = await playedGame([luna, ginny], 0);

    // Two Players sit opposite each other, in Seats 0 and 2.
    expect(await lunaTab?.playerProfile({ seat: 2 })).toMatchObject({
      ok: true,
      profile: { stats: { classic: { ...none, played: 1 } }, record: { wins: 1, losses: 0 } },
    });
  });

  it("has no record on the viewer's own, or for a viewer who's a Guest", async () => {
    const luna = signedIn("Luna Lovegood");
    await playedGame([luna, signedIn("Ginny Weasley")], 0);
    const [lunaTab, guestTab] = await inLobby([luna, server.createPlayer()]);

    expect(await lunaTab?.playerProfile({ player: 0 })).toMatchObject({ ok: true, profile: { record: null } });
    expect(await guestTab?.playerProfile({ player: 0 })).toMatchObject({
      ok: true,
      profile: { stats: { classic: { ...none, played: 1, won: 1 } }, record: null },
    });
  });

  it("counts a Game neither Account won as neither a win nor a loss", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    // Neville, a Guest, wins.
    await playedGame([luna, ginny, server.createPlayer()], 2);
    const [lunaTab] = await inLobby([luna, ginny]);

    expect(await lunaTab?.playerProfile({ player: 1 })).toMatchObject({
      ok: true,
      profile: { stats: { classic: { ...none, played: 1 } }, record: { wins: 0, losses: 0 } },
    });
  });

  it("is refused for a Guest, an AI Player, or a Player the Game doesn't have", async () => {
    const { host, gameCode } = await server.hostInLobby({ player: signedIn("Luna Lovegood") });
    await server.playerInLobby(gameCode);
    const ai = await server.connectAi();
    expect((await ai.joinGame(gameCode)).isError).toBe(false);
    const noProfile = { ok: false, reason: "noProfile" };

    // The Guest, the AI Player, and nobody.
    expect(await host.playerProfile({ player: 1 })).toEqual(noProfile);
    expect(await host.playerProfile({ player: 2 })).toEqual(noProfile);
    expect(await host.playerProfile({ player: 3 })).toEqual(noProfile);
    // No Seats in the Lobby.
    expect(await host.playerProfile({ seat: 0 })).toEqual(noProfile);
  });

  it("is refused for an empty Seat", async () => {
    const [lunaTab] = await inLobby([signedIn("Luna Lovegood"), signedIn("Ginny Weasley")]);
    await lunaTab?.startGame();

    // Two Players sit in Seats 0 and 2, so Seat 1 is empty.
    expect(await lunaTab?.playerProfile({ seat: 1 })).toEqual({ ok: false, reason: "noProfile" });
  });

  it("is refused to a Player with no Game", async () => {
    const tab = await server.playerWithNoGame(signedIn("Luna Lovegood"));

    expect(await tab.playerProfile({ player: 0 })).toEqual({ ok: false, reason: "noProfile" });
  });

  it("is refused for anything that isn't a Player in a Game", async () => {
    const [lunaTab] = await inLobby([signedIn("Luna Lovegood"), signedIn("Ginny Weasley")]);
    const replies = [null, 1, "0", { player: "1" }, { player: 1.5 }, { seat: null }, {}].map((player) => {
      return new Promise((resolve) => lunaTab?.sendUnchecked("playerProfile", player, resolve));
    });

    for (const reply of await Promise.all(replies)) expect(reply).toEqual({ ok: false, reason: "noProfile" });
  });
});

describe("an Account's own Profile", () => {
  it("has its stats, and its Rivals by Player name, the most Games together first, then the latest", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    const hermione = signedIn("Hermione Granger");
    const cho = signedIn("Cho Chang");
    await playedGame([luna, hermione], 0);
    await playedGame([luna, ginny], 1);
    await playedGame([ginny, luna], 1, "oneKillWin");
    await playedGame([luna, cho], 1);
    // A Guest and an AI Player are never Rivals.
    await playedGame([luna, server.createPlayer()], 0);
    const tab = await server.playerWithNoGame(luna);

    expect(await tab.ownProfile()).toEqual({
      ok: true,
      profile: {
        title: null,
        cosmetics: {},
        stats: { classic: { ...none, played: 4, won: 2 }, oneKillWin: { ...none, played: 1, won: 1 } },
        achievements: [],
        rivals: [
          { playerName: "Ginny Weasley", ...noLooks, profileRef: expect.any(String), wins: 1, losses: 1 },
          { playerName: "Cho Chang", ...noLooks, profileRef: expect.any(String), wins: 0, losses: 1 },
          { playerName: "Hermione Granger", ...noLooks, profileRef: expect.any(String), wins: 1, losses: 0 },
        ],
      },
    });
  });

  it("has each Rival's equipped Avatar and Profile frame, read at once, none dropped from the catalogue", async () => {
    const accounts = createMemoryAccountStore();
    const stores = { accounts, gameResults: createMemoryGameResultStore() };
    let looksRead = 0;
    const findLooks = accounts.findLooks;
    accounts.findLooks = (accountIds) => {
      looksRead++;
      return findLooks(accountIds);
    };
    const restart = async (cosmetics = withCosmetics.cosmetics) => {
      await server.close();
      server = await startServer({ economy: { ...withCosmetics, cosmetics }, ...stores });
    };
    await restart();
    const luna = server.createPlayer();
    const lunaId = luna.signIn({ name: "Luna Lovegood" });
    const ginny = signedIn("Ginny Weasley");
    const cho = signedIn("Cho Chang");
    const hermione = signedIn("Hermione Granger");
    await equipAll(await server.playerWithNoGame(ginny));
    const choTab = await server.playerWithNoGame(cho);
    await choTab.buyCosmetic("vines");
    expect(await choTab.equipCosmetic("profileFrame", "vines")).toEqual({ ok: true });
    // The most Games together first.
    for (let game = 0; game < 3; game++) await playedGame([luna, ginny], 0);
    for (let game = 0; game < 2; game++) await playedGame([luna, cho], 0);
    await playedGame([luna, hermione], 0);
    looksRead = 0;

    const { rivals } = await ownProfileSeenBy(await server.playerWithNoGame(luna));

    expect(rivals.map(({ avatar, profileFrame }) => [avatar, profileFrame]))
      .toEqual([["owl", "vines"], [null, "vines"], [null, null]]);
    expect(looksRead).toBe(1);

    // Once the owl and the vines are dropped from the catalogue.
    await restart({});
    const lunaAgain = server.createPlayer();
    lunaAgain.signIn({ accountId: lunaId, name: "Luna Lovegood" });
    const dropped = await ownProfileSeenBy(await server.playerWithNoGame(lunaAgain));
    expect(dropped.rivals.map(({ avatar, profileFrame }) => [avatar, profileFrame]))
      .toEqual([[null, null], [null, null], [null, null]]);
  });

  it(`lists at most ${maxRivals} Rivals`, async () => {
    const luna = signedIn("Luna Lovegood");
    for (let rival = 0; rival <= maxRivals; rival++) await playedGame([luna, signedIn(`Rival ${rival}`)], 0);
    const tab = await server.playerWithNoGame(luna);

    const reply = await tab.ownProfile();

    expect(reply.ok && reply.profile.rivals.map(({ playerName }) => playerName)).toEqual(
      Array.from({ length: maxRivals }, (_, index) => `Rival ${maxRivals - index}`),
    );
  });

  it("has a Rival whose name `accounts` doesn't have with no Player name", async () => {
    await server.close();
    server = await startServer({ findAccountNames: async () => new Map(), economy });
    const luna = signedIn("Luna Lovegood");
    await playedGame([luna, signedIn("Ginny Weasley")], 0);
    const tab = await server.playerWithNoGame(luna);

    expect(await tab.ownProfile()).toMatchObject({ ok: true, profile: { rivals: [{ playerName: null }] } });
  });

  it("is refused to a Guest", async () => {
    const tab = await server.playerWithNoGame();

    expect(await tab.ownProfile()).toEqual({ ok: false, reason: "notSignedIn" });
  });
});

describe("a Rival's Profile, opened from the viewer's own", () => {
  it("is the Rival's, by a Profile ref that's neither its Account ID nor a player ID", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = server.createPlayer();
    const ginnyId = ginny.signIn({ name: "Ginny Weasley" });
    await playedGame([luna, ginny], 0);
    const tab = await server.playerWithNoGame(luna);

    const own = await ownProfileSeenBy(tab);
    const rival = await profileSeenBy(tab, { profileRef: own.rivals[0]?.profileRef ?? "" });

    expect(rival).toMatchObject({ playerName: "Ginny Weasley", record: { wins: 1, losses: 0 } });
    expect(JSON.stringify([own, rival])).not.toContain(ginnyId);
    expect(JSON.stringify([own, rival])).not.toContain(ginny.playerId());
  });

  it("has what the Rival has equipped, even if it hasn't connected since the server restarted", async () => {
    const stores = { accounts: createMemoryAccountStore(), gameResults: createMemoryGameResultStore() };
    await server.close();
    server = await startServer({ economy: withCosmetics, ...stores });
    const luna = signedIn("Luna Lovegood");
    const ginny = server.createPlayer();
    const ginnyId = ginny.signIn({ name: "Ginny Weasley" });
    await equipAll(await server.playerWithNoGame(luna));
    await playedGame([luna, ginny], 0);
    await server.close();
    server = await startServer({ economy: withCosmetics, ...stores });
    const ginnyAgain = server.createPlayer();
    ginnyAgain.signIn({ accountId: ginnyId, name: "Ginny Weasley" });
    const tab = await server.playerWithNoGame(ginnyAgain);

    const { rivals } = await ownProfileSeenBy(tab);

    expect((await profileSeenBy(tab, { profileRef: rivals[0]?.profileRef ?? "" })).cosmetics)
      .toEqual({ avatar: "owl", profileFrame: "vines" });
  });
});

describe("the Cosmetics on an Account's Profile", () => {
  it("are those it has equipped, as anyone sees it and as its own, but no Theme", async () => {
    await server.close();
    server = await startServer({ economy: withCosmetics });
    const luna = signedIn("Luna Lovegood");
    await equipAll(await server.playerWithNoGame(luna));
    const [lunaTab, guestTab] = await inLobby([luna, server.createPlayer()]);

    const cosmetics = { avatar: "owl", profileFrame: "vines" };
    expect((await profileSeenBy(guestTab, { player: 0 })).cosmetics).toEqual(cosmetics);
    expect((await ownProfileSeenBy(lunaTab)).cosmetics).toEqual(cosmetics);
  });
});

describe("an Account's Title (ADR-0019)", () => {
  /** A Player signed in to a new Account with this Google name, which Ludo has seen, as it connected, and its ID. */
  const seenAccount = async (name: string) => {
    const player = server.createPlayer();
    const accountId = player.signIn({ name });
    await server.playerWithNoGame(player);
    return { player, accountId };
  };

  it("is on its Profile, as anyone sees it and as its own: the one its Player picked, or none", async () => {
    const luna = await seenAccount("Luna Lovegood");
    const ginny = await seenAccount("Ginny Weasley");
    await server.giveTitle(luna.accountId, "elPresidente", new Date("2026-12-01T10:00:00.000Z"));
    await server.giveTitle(luna.accountId, "firstLady", new Date("2026-12-01T11:00:00.000Z"));
    const lunaTab = await server.playerWithNoGame(luna.player);

    expect(await lunaTab.ownProfile()).toMatchObject({ ok: true, profile: { title: null } });
    expect(await lunaTab.showTitle("elPresidente")).toEqual({ ok: true });
    expect(await lunaTab.ownProfile()).toMatchObject({ ok: true, profile: { title: "El Presidente" } });
    const [, guestTab] = await inLobby([luna.player, server.createPlayer(), ginny.player]);
    expect(await guestTab?.playerProfile({ player: 0 })).toMatchObject({ ok: true, profile: { title: "El Presidente" } });
    expect(await guestTab?.playerProfile({ player: 2 })).toMatchObject({ ok: true, profile: { title: null } });
  });

  it("is on its Player in the Lobby and its Seat in play, from the connection after it's picked", async () => {
    const luna = await seenAccount("Luna Lovegood");
    await server.giveTitle(luna.accountId, "elPresidente", new Date("2026-12-01T10:00:00.000Z"));
    await (await server.playerWithNoGame(luna.player)).showTitle("elPresidente");
    const host = await server.playerWithNoGame(luna.player);
    const created = await host.createGame("Luna Lovegood");
    if (!created.ok || created.game.gameCode === null) throw new Error("The Game should be in the Lobby");
    const guest = await server.playerWithNoGame();
    const joined = await guest.joinGame(created.game.gameCode, "Ginny Weasley");

    expect(joined).toMatchObject({
      ok: true,
      game: { players: [{ playerName: "Luna Lovegood", title: "El Presidente" }, { title: null }] },
    });
    await host.startGame();
    let message = await guest.nextMessage();
    while (message.event !== "game" || !message.game.board) message = await guest.nextMessage();
    // Two Players sit opposite each other, in Seats 0 and 2.
    expect(message.game.board.seats.map(({ title }) => title)).toEqual(["El Presidente", null, null, null]);
  });
});
