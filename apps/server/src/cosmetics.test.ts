import {
  economyConfig,
  type EconomyConfig,
  type EquippedCosmetics,
  type GameSnapshot,
  type LockerSnapshot,
  type Slot,
} from "@ludo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMemoryAccountStore, type AccountStore } from "./account-store.js";
import { startServer, type Connection, type TestServer } from "./testing.js";

// A catalogue of the tests' own, and 100 Coins for a new Account to spend on it.
const economy: EconomyConfig = {
  ...economyConfig,
  signUpBonus: { coins: 100, xp: 10 },
  cosmetics: {
    glitter: { name: "Glitter", slot: "tokenFinish", price: 60 },
    stripes: { name: "Stripes", slot: "tokenFinish", price: 40 },
    owl: { name: "Owl", slot: "avatar", price: 30 },
    vines: { name: "Vines", slot: "profileFrame", price: 10 },
    midnight: { name: "Midnight", slot: "theme", price: 20 },
    laurels: { name: "Laurels", slot: "profileFrame", price: null },
  },
  levelRewards: {},
};

const morning = "2026-12-04T03:00:00.000Z";

const emptyLocker: LockerSnapshot = {
  owned: { tokenFinish: [], avatar: [], profileFrame: [], theme: [] },
  equipped: {},
  titles: [],
  shownTitle: null,
};

/** A Cosmetic in the Locker, bought. */
const bought = (cosmeticId: string) => ({ cosmeticId, level: null });

let server: TestServer;

beforeEach(async () => {
  server = await startServer({ economy, now: () => new Date(morning) });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
});

/** A browser signed in to a new Account, the Account's ID, and a tab of it with everything sent so far already read. */
const signedIn = async (name = "Luna Lovegood") => {
  const player = server.createPlayer();
  const accountId = player.signIn({ name });
  const tab = await server.playerWithNoGame(player);
  await tab.nextAccount();
  await tab.nextBalance();
  return { player, accountId, tab };
};

/** What the tab's Account has equipped, as its Locker says. */
const equippedIn = async (tab: Connection) => {
  const reply = await tab.locker();
  return reply.ok && reply.locker.equipped;
};

describe("buying a Cosmetic", () => {
  it("takes its price off the balance, and gives it to the Account, in one ledger entry", async () => {
    const { player, accountId, tab } = await signedIn();
    const otherTab = await server.playerWithNoGame(player);
    await otherTab.nextBalance();

    expect(await tab.buyCosmetic("glitter")).toEqual({ ok: true });

    // Not yet equipped.
    expect(await tab.locker()).toEqual({
      ok: true,
      locker: { ...emptyLocker, owned: { ...emptyLocker.owned, tokenFinish: [bought("glitter")] } },
    });
    expect((await server.ledger(accountId)).slice(1)).toEqual([{
      coins: -60,
      xp: 0,
      source: "cosmetic",
      gameId: null,
      againstHumans: null,
      achievementId: null,
      cosmeticId: "glitter",
      at: morning,
    }]);
    // Every tab signed in to the Account is sent its new balance.
    expect(await tab.nextBalance()).toEqual({ coins: 40, xp: 10 });
    expect(await otherTab.nextBalance()).toEqual({ coins: 40, xp: 10 });
  });

  it("is refused if the Account can't afford it, which then keeps its Coins", async () => {
    const { accountId, tab } = await signedIn();
    await tab.buyCosmetic("glitter");

    expect(await tab.buyCosmetic("owl")).toMatchObject({ ok: true });
    expect(await tab.buyCosmetic("stripes")).toEqual({ ok: false, reason: "notEnoughCoins" });

    expect((await server.ledger(accountId)).map(({ coins }) => coins)).toEqual([100, -60, -30]);
    expect(await tab.locker()).toMatchObject({
      locker: { owned: { tokenFinish: [bought("glitter")], avatar: [bought("owl")] } },
    });
  });

  it("can spend the last Coin", async () => {
    const { tab } = await signedIn();
    await tab.buyCosmetic("glitter");

    expect(await tab.buyCosmetic("stripes")).toMatchObject({ ok: true });
    await tab.nextBalance();
    expect(await tab.nextBalance()).toEqual({ coins: 0, xp: 10 });
  });

  it("is refused for one the Account already owns", async () => {
    const { accountId, tab } = await signedIn();
    await tab.buyCosmetic("owl");

    expect(await tab.buyCosmetic("owl")).toEqual({ ok: false, reason: "cosmeticAlreadyOwned" });
    expect(await server.ledger(accountId)).toHaveLength(2);
  });

  it("is refused for one that can only be earned, or that isn't in the catalogue", async () => {
    const { accountId, tab } = await signedIn();

    for (const cosmeticId of ["laurels", "cloak", "constructor", "christmas", "heritage"]) {
      expect(await tab.buyCosmetic(cosmeticId)).toEqual({ ok: false, reason: "cosmeticNotForSale" });
    }
    tab.sendUnchecked("buyCosmetic", { id: "owl" }, (reply: unknown) => {
      expect(reply).toEqual({ ok: false, reason: "cosmeticNotForSale" });
    });
    await tab.ping();
    expect(await server.ledger(accountId)).toHaveLength(1);
  });

  it("is refused to a Guest, who has no Locker either", async () => {
    const tab = await server.playerWithNoGame();

    expect(await tab.buyCosmetic("owl")).toEqual({ ok: false, reason: "notSignedIn" });
    expect(await tab.locker()).toEqual({ ok: false, reason: "notSignedIn" });
    expect(await tab.equipCosmetic("avatar", "owl")).toEqual({ ok: false, reason: "notSignedIn" });
  });
});

describe("equipping a Cosmetic", () => {
  it("equips one for each Slot, or goes back to the Slot's default", async () => {
    const { tab } = await signedIn();
    for (const cosmeticId of ["glitter", "owl", "vines"]) await tab.buyCosmetic(cosmeticId);

    expect(await tab.equipCosmetic("tokenFinish", "glitter")).toEqual({ ok: true });
    await tab.equipCosmetic("avatar", "owl");
    expect(await equippedIn(tab)).toEqual({ tokenFinish: "glitter", avatar: "owl" });
    expect(await tab.equipCosmetic("tokenFinish", null)).toEqual({ ok: true });
    expect(await equippedIn(tab)).toEqual({ avatar: "owl" });
  });

  it("takes the place of the Cosmetic equipped in its Slot", async () => {
    const { tab } = await signedIn();
    await tab.buyCosmetic("glitter");
    await tab.buyCosmetic("stripes");
    await tab.equipCosmetic("tokenFinish", "glitter");

    await tab.equipCosmetic("tokenFinish", "stripes");
    expect(await equippedIn(tab)).toEqual({ tokenFinish: "stripes" });
  });

  it("is refused for one the Account doesn't own, or one for another Slot", async () => {
    const { tab } = await signedIn();
    await tab.buyCosmetic("owl");

    expect(await tab.equipCosmetic("tokenFinish", "glitter")).toEqual({ ok: false, reason: "cosmeticNotOwned" });
    expect(await tab.equipCosmetic("tokenFinish", "owl")).toEqual({ ok: false, reason: "cosmeticNotOwned" });
    expect(await tab.equipCosmetic("title" as "avatar", "owl")).toEqual({ ok: false, reason: "invalidSlot" });
    expect(await equippedIn(tab)).toEqual({});
  });
});

describe("the Titles in the Locker (ADR-0019)", () => {
  it("are those the Account holds, each with the Achievement it's from, none shown until it picks one", async () => {
    const accounts = createMemoryAccountStore();
    await server.close();
    server = await startServer({ economy, accounts, now: () => new Date(morning) });
    const { accountId, tab } = await signedIn();
    await server.giveTitle(accountId, "elPresidente", new Date(morning));
    const legend = { achievementId: "ludoLegend", coins: 0, xp: 0, titleId: "ludoLegend" } as const;
    await accounts.grantAchievements(accountId, [legend], economy, new Date(morning));

    expect(await tab.locker()).toMatchObject({
      ok: true,
      locker: {
        titles: [
          { titleId: "elPresidente", achievementId: null },
          { titleId: "ludoLegend", achievementId: "ludoLegend" },
        ],
        shownTitle: null,
      },
    });
    expect(await tab.showTitle("ludoLegend")).toEqual({ ok: true });
    expect(await tab.locker()).toMatchObject({ locker: { shownTitle: "ludoLegend" } });
    expect(await tab.showTitle(null)).toEqual({ ok: true });
    expect(await tab.locker()).toMatchObject({ locker: { shownTitle: null } });
  });

  it("can't show one the Account doesn't hold, or that isn't one of Ludo's, which leaves the one shown", async () => {
    const { accountId, tab } = await signedIn();
    await server.giveTitle(accountId, "elPresidente", new Date(morning));
    await tab.showTitle("elPresidente");

    for (const titleId of ["firstLady", "headGirl", "toString"]) {
      expect(await tab.showTitle(titleId)).toEqual({ ok: false, reason: "titleNotHeld" });
    }
    tab.sendUnchecked("showTitle", { id: "elPresidente" }, (reply: unknown) => {
      expect(reply).toEqual({ ok: false, reason: "titleNotHeld" });
    });
    await tab.ping();
    expect(await tab.locker()).toMatchObject({ locker: { shownTitle: "elPresidente" } });
  });

  it("can't show one for a Guest", async () => {
    const tab = await server.playerWithNoGame();

    expect(await tab.showTitle(null)).toEqual({ ok: false, reason: "notSignedIn" });
  });
});

describe("what the snapshot shows of Cosmetics", () => {
  /** What's equipped, in the next Game sent to this tab, by each Player in the Lobby. */
  const nextInLobby = async (tab: Connection) => {
    const message = await tab.nextMessage();
    return message.event === "game" ? message.game.players.map(({ cosmetics }) => cosmetics) : null;
  };

  /** What's equipped at each Seat of the Game's Board. */
  const atSeats = (game: GameSnapshot) => game.board?.seats.map(({ cosmetics }) => cosmetics);

  /** The Player equips these, buying each first. */
  const equip = async (tab: Connection, cosmetics: EquippedCosmetics) => {
    for (const [slot, cosmeticId] of Object.entries(cosmetics)) {
      await tab.buyCosmetic(cosmeticId);
      expect(await tab.equipCosmetic(slot as Slot, cosmeticId)).toMatchObject({ ok: true });
    }
  };

  it("is each Player's equipped Token finish, Avatar and Profile frame, but no Theme, and none for a Guest", async () => {
    const luna = await signedIn();
    await equip(luna.tab, { avatar: "owl", profileFrame: "vines", theme: "midnight", tokenFinish: "stripes" });
    const created = await luna.tab.createGame("Luna Lovegood");
    if (!created.ok || created.game.gameCode === null) throw new Error("The Game should be in the Lobby");
    const guest = await server.playerWithNoGame();

    const joined = await guest.joinGame(created.game.gameCode, "Ginny Weasley");

    const shown = { avatar: "owl", profileFrame: "vines", tokenFinish: "stripes" };
    expect(joined.ok && joined.game.players.map(({ cosmetics }) => cosmetics)).toEqual([shown, {}]);
    await luna.tab.startGame();
    await guest.nextMessage();
    const started = await guest.nextMessage();
    expect(started.event === "game" && atSeats(started.game)).toEqual([shown, {}, {}, {}]);
    expect(guest.received().join()).not.toContain("midnight");
    expect(guest.received().join()).not.toContain(luna.accountId);
  });

  it("is none for an AI Player", async () => {
    const { host, gameCode } = await server.hostInLobby();
    await (await server.connectAi()).joinGame(gameCode);

    expect(await nextInLobby(host)).toEqual([{}, {}]);
  });

  it("changes for everyone in the Game as soon as one is equipped, from any browser", async () => {
    const luna = await signedIn();
    const { gameCode } = await server.hostInLobby({ player: luna.player });
    const guest = await server.playerInLobby(gameCode);
    // Signed in to the same Account, but not in the Game.
    const phone = server.createPlayer();
    phone.signIn({ accountId: luna.accountId, name: "Luna Lovegood" });
    const phoneTab = await server.playerWithNoGame(phone);

    await equip(phoneTab, { avatar: "owl" });

    expect(await nextInLobby(guest)).toEqual([{ avatar: "owl" }, {}]);
  });

  it("is still there for an Account that connects again, after the server restarts", async () => {
    const accounts = createMemoryAccountStore();
    const restart = async () => {
      await server.close();
      server = await startServer({ economy, accounts });
    };
    await restart();
    const before = await signedIn();
    await equip(before.tab, { avatar: "owl" });
    await restart();
    const again = server.createPlayer();
    again.signIn({ accountId: before.accountId, name: "Luna Lovegood" });

    const created = await (await server.playerWithNoGame(again)).createGame("Luna Lovegood");

    expect(created).toMatchObject({ ok: true, game: { players: [{ cosmetics: { avatar: "owl" } }] } });
  });

  it("leaves out one since dropped from the catalogue, as the Locker does", async () => {
    const accounts = createMemoryAccountStore();
    await server.close();
    server = await startServer({ economy, accounts });
    const before = await signedIn();
    await equip(before.tab, { avatar: "owl" });
    await server.close();
    server = await startServer({ economy: { ...economy, cosmetics: {} }, accounts });
    const again = server.createPlayer();
    again.signIn({ accountId: before.accountId, name: "Luna Lovegood" });
    const tab = await server.playerWithNoGame(again);

    expect(await tab.locker()).toEqual({ ok: true, locker: emptyLocker });
    const created = await tab.createGame("Luna Lovegood");
    expect(created.ok && created.game.players.map(({ cosmetics }) => cosmetics)).toEqual([{}]);
  });

  it("is none, for an Account that still plays signed in, if what it has equipped can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = createMemoryAccountStore();
    let isDown = true;
    const accounts: AccountStore = {
      ...store,
      findEquippedCosmetics: async (accountId) => {
        if (isDown) throw new Error("The database is down");
        return store.findEquippedCosmetics(accountId);
      },
    };
    await server.close();
    server = await startServer({ economy, accounts });
    const { accountId, tab } = await signedIn();

    const created = await tab.createGame("Luna Lovegood");
    const players = created.ok ? created.game.players : [];
    expect(players.map(({ signedIn: isSignedIn, cosmetics }) => [isSignedIn, cosmetics])).toEqual([[true, {}]]);
    // The Locker, which is read as it's opened, has it again as soon as it can be read.
    isDown = false;
    await store.buyCosmetic(accountId, "owl", 10, new Date(morning));
    await store.equipCosmetic(accountId, "avatar", "owl");
    expect(await equippedIn(tab)).toEqual({ avatar: "owl" });
  });
});

describe("an Account's Avatar and Profile frame", () => {
  it("are sent to every tab signed in to it, and as each connects, as they're equipped", async () => {
    const { player, tab } = await signedIn();
    const otherTab = await player.connect();
    await otherTab.nextAccount();
    await tab.buyCosmetic("owl");
    await tab.buyCosmetic("vines");

    await tab.equipCosmetic("avatar", "owl");
    expect(await otherTab.nextAccount()).toMatchObject({ equippedAvatar: "owl", equippedProfileFrame: null });
    await tab.equipCosmetic("profileFrame", "vines");
    expect(await otherTab.nextAccount()).toMatchObject({ equippedAvatar: "owl", equippedProfileFrame: "vines" });
    await tab.equipCosmetic("avatar", null);
    expect(await otherTab.nextAccount()).toMatchObject({ equippedAvatar: null, equippedProfileFrame: "vines" });

    expect(await (await player.connect()).nextAccount())
      .toMatchObject({ equippedAvatar: null, equippedProfileFrame: "vines" });
  });
});

describe("an Account's Theme", () => {
  it("is sent to every tab signed in to it, and as each connects, with its settings", async () => {
    const { player, tab } = await signedIn();
    await tab.changeSettings({ autoplay: true });
    await tab.nextAccount();
    await tab.buyCosmetic("midnight");

    await tab.equipCosmetic("theme", "midnight");

    const account = {
      playerName: "Luna Lovegood",
      settings: { autoplay: true },
      equippedTheme: "midnight",
      equippedAvatar: null,
      equippedProfileFrame: null,
    };
    expect(await tab.nextAccount()).toEqual(account);
    expect(await (await player.connect()).nextAccount()).toEqual(account);
    await tab.changeSettings({ diceOnLeft: true });
    expect(await tab.nextAccount()).toMatchObject({ settings: { diceOnLeft: true }, equippedTheme: "midnight" });
    await tab.equipCosmetic("theme", null);
    expect(await tab.nextAccount()).toMatchObject({ equippedTheme: null });
  });

  it("gives way to Christmas or Heritage, when one is chosen after it", async () => {
    const { tab } = await signedIn();
    await tab.buyCosmetic("midnight");
    await tab.equipCosmetic("theme", "midnight");
    await tab.nextAccount();

    await tab.changeSettings({ theme: "heritage" });

    expect(await tab.nextAccount()).toMatchObject({ settings: { theme: "heritage" }, equippedTheme: null });
    expect(await equippedIn(tab)).toEqual({});
  });

  it("can be Christmas or Heritage with nothing bought", async () => {
    const { accountId, tab } = await signedIn();

    for (const theme of ["heritage", "christmas"] as const) {
      expect(await tab.changeSettings({ theme })).toEqual({ ok: true });
      expect(await tab.nextAccount()).toMatchObject({ settings: { theme } });
    }
    expect(await server.ledger(accountId)).toHaveLength(1);
  });
});
