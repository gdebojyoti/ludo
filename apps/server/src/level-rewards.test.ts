import { economyConfig, type EconomyConfig, type GameModePayout, type Prize } from "@ludo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMemoryAccountStore, type MemoryAccountStore } from "./account-store.js";
import { startServer, type Player, type TestServer } from "./testing.js";

// Values of the tests' own: a Level for every 100 XP, and 200 XP for a Game's winner, with nothing for anyone else.
const nothing: Prize = { coins: 0, xp: 0 };
const winnerOnly: [Prize, ...Prize[]] = [{ coins: 20, xp: 200 }, nothing];
const payout: GameModePayout = {
  prizes: { 2: winnerOnly, 3: winnerOnly, 4: winnerOnly },
  captureBonus: nothing,
  tokenHomeBonus: nothing,
  minRoundsBeforeForfeitPays: 1,
};
const economy: EconomyConfig = {
  ...economyConfig,
  payouts: { classic: payout, oneKillWin: payout },
  signUpBonus: { coins: 0, xp: 50 },
  levelCurve: { base: 100, growth: 0 },
  cosmetics: {
    marble: { name: "Marble", slot: "tokenFinish", price: null },
    laurels: { name: "Laurels", slot: "profileFrame", price: null },
    raven: { name: "Raven", slot: "avatar", price: null },
  },
  levelRewards: { 2: ["marble"], 3: ["laurels"], 4: ["raven"] },
};

const morning = "2026-12-04T03:00:00.000Z";
const noon = "2026-12-04T06:30:00.000Z";

// The rewards of Levels 2 and 3, as the Locker lists them.
const marble = { cosmeticId: "marble", level: 2 };
const laurels = { cosmeticId: "laurels", level: 3 };

let accounts: MemoryAccountStore;
let server: TestServer;
let time: string;

/** Starts the server again, on the same Accounts, with this economy. */
const restart = async (changes: Partial<EconomyConfig> = {}) => {
  await server?.close();
  // Every random choice is the first there is, so a Game's Host goes first.
  const options = { economy: { ...economy, ...changes }, accounts, now: () => new Date(time), randomInt: () => 0 };
  server = await startServer(options);
};

beforeEach(async () => {
  time = morning;
  accounts = createMemoryAccountStore();
  await restart();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
});

/** A new browser, signed in to this Account, or a new one, and the Account's ID. */
const signedIn = (accountId?: string): { player: Player; accountId: string } => {
  const player = server.createPlayer();
  return { player, accountId: player.signIn({ accountId, name: "Luna Lovegood" }) };
};

/** The Player wins a Game against a Guest, who Leaves it, and is paid for it. */
const winGame = async (player: Player) => {
  const { host, gameCode } = await server.hostInLobby({ player });
  const guest = await server.playerInLobby(gameCode);
  await host.startGame();
  await guest.leaveGame();
  for (;;) {
    const message = await host.nextMessage();
    if (message.event === "game" && message.game.earnings?.state === "paid") return host;
  }
};

describe("a Game that raises an Account's Level", () => {
  it("grants every reward of the Levels it reached, as from its Level, but none of the next one's", async () => {
    const { player, accountId } = signedIn();

    // From 50 XP, Level 1, to 250 XP, Level 3.
    const tab = await winGame(player);

    expect(await accounts.findOwnedCosmetics(accountId)).toEqual([
      { cosmeticId: "laurels", source: "level", level: 3, at: morning },
      { cosmeticId: "marble", source: "level", level: 2, at: morning },
    ]);
    expect(await tab.locker()).toMatchObject({
      locker: { owned: { tokenFinish: [marble], profileFrame: [laurels], avatar: [] } },
    });
  });

  it("doesn't grant again what an earlier Game did", async () => {
    const { player, accountId } = signedIn();
    await winGame(player);

    time = noon;
    await winGame(player);

    // Only Level 4's is from the second Game.
    expect(await accounts.findOwnedCosmetics(accountId)).toEqual([
      { cosmeticId: "laurels", source: "level", level: 3, at: morning },
      { cosmeticId: "marble", source: "level", level: 2, at: morning },
      { cosmeticId: "raven", source: "level", level: 4, at: noon },
    ]);
  });
});

describe("an Account that connects", () => {
  it("is granted a reward added to a Level it has already reached, and no other", async () => {
    await restart({ levelRewards: { 4: ["raven"] } });
    const { player, accountId } = signedIn();
    await winGame(player);
    expect(await accounts.findOwnedCosmetics(accountId)).toEqual([]);

    time = noon;
    await restart({ levelRewards: { 2: ["marble"], 4: ["raven"] } });
    const tab = await server.playerWithNoGame(signedIn(accountId).player);

    expect(await tab.locker()).toMatchObject({ locker: { owned: { tokenFinish: [marble], avatar: [] } } });
    expect(await accounts.findOwnedCosmetics(accountId)).toEqual([
      { cosmeticId: "marble", source: "level", level: 2, at: noon },
    ]);
  });

  it("is granted what its Sign-up bonus reaches", async () => {
    await restart({ signUpBonus: { coins: 0, xp: 100 } });
    const tab = await server.playerWithNoGame(signedIn().player);

    expect(await tab.locker()).toMatchObject({ locker: { owned: { tokenFinish: [marble], profileFrame: [] } } });
  });

  it("keeps what it was granted when the config lowers its Level, or takes the reward away", async () => {
    const { player, accountId } = signedIn();
    await winGame(player);
    const granted = await accounts.findOwnedCosmetics(accountId);
    expect(granted).toHaveLength(2);

    await restart({ levelCurve: { base: 1000, growth: 0 }, levelRewards: { 3: ["laurels"] } });
    const tab = await server.playerWithNoGame(signedIn(accountId).player);

    expect(await tab.locker()).toMatchObject({
      locker: { owned: { tokenFinish: [marble], profileFrame: [laurels] } },
    });
    expect(await accounts.findOwnedCosmetics(accountId)).toEqual(granted);
  });

  it("still plays signed in when its rewards can't be granted, which is logged", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    accounts = { ...accounts, grantLevelRewards: async () => { throw new Error("The database is down"); } };
    await restart();
    const { player, accountId } = signedIn();

    const tab = await player.connect();

    expect(await tab.nextAccount()).toMatchObject({ playerName: "Luna Lovegood" });
    expect(logged).toHaveBeenCalledWith(
      `The Level rewards of Account ${accountId} couldn't be granted:`,
      "The database is down",
    );
  });
});
