// The authority on every Game: it validates each command from a Player, changes Games through the store, and
// publishes each change.
import { randomInt as cryptoRandomInt, randomUUID } from "node:crypto";

import {
  applyMove,
  classicRules,
  dayStartedAt,
  dieFaces,
  movePlaysOutFor,
  earnsExtraRoll,
  economyConfig,
  gameCodeLength,
  giveOutSeats,
  indexAfter,
  isGameMode,
  isValidPlayerName,
  legalMoves,
  nextTakenSeat,
  payout,
  payoutReason,
  rollPlaysOutFor,
  startingTokens,
  tokensHome,
  wonByMove,
  type EconomyConfig,
  type GameMode,
  type RejectionReason,
  type Seat,
  type TokenPosition,
} from "@ludo/shared";

import type { AccountStore } from "./account-store.js";
import type { AchievementService } from "./achievements.js";
import type { GameNotifier } from "./game-notifier.js";
import {
  isBetweenHumans,
  payoutFor,
  toGameResult,
  type EndedGameResult,
  type GameResult,
  type GameResultStore,
  type PlayerResult,
} from "./game-results.js";
import type {
  Game,
  GameBoard,
  GamePlayer,
  GameSeat,
  GameStore,
  JoinedVia,
  WorkedOutEarnings,
} from "./game-store.js";
import type { PlayerAccount } from "./identity.js";

export type CommandResult = { ok: true; game: Game } | { ok: false; reason: RejectionReason };

/** Returns a random whole number from 0 up to, but not including, `max`. */
export type RandomInt = (max: number) => number;

/** Says what time it is now. */
export type Clock = () => Date;

// Every random choice in a Game goes through `randomInt`, so tests can script them. A Game's ID isn't one: it plays no
// part in the rules, and is never sent to a Player. Every time a Game is created or saved is read from `now`, so
// tests can script those too. Each won Game pays the Accounts in it, into `accounts`, by `economy`, and grants them the
// `achievements` they meet.
export const createGameService = (
  store: GameStore,
  results: GameResultStore,
  accounts: AccountStore,
  achievements: AchievementService,
  notifier: GameNotifier,
  randomInt: RandomInt = cryptoRandomInt,
  now: Clock = () => new Date(),
  economy: EconomyConfig = economyConfig,
) => {
  const oneAtATime = createQueue();

  const timestamp = () => now().toISOString();

  /** When a Roll or Move made now, which takes this long to play out, will have played out on every screen. */
  const playsOutAfter = (playsOutFor: number) => new Date(now().getTime() + playsOutFor).toISOString();

  /**
   * Saves the Game as of `savedAt`, now unless it's given, and publishes it, with the Player who just Left it if
   * they're no longer in it. Published before the command returns, so each Player is sent the change before the reply
   * to their command. A Game saved as won has just ended, as nothing changes it after that, so it's saved with what each
   * Player's Standing pays, its result is kept, its Accounts paid, and then granted the Achievements they meet. None of
   * that is waited for: the commands run one at a time, so a slow database, such as Neon starting up again, would
   * otherwise hold up every Game.
   */
  const save = async (game: Game, { leaverId, savedAt = timestamp() }: SaveOptions = {}): Promise<Game> => {
    const result = toGameResult(game, savedAt, economy);
    const saved = { ...(result ? withPayouts(game, result) : game), updatedAt: savedAt };
    await store.save(saved);
    notifier.publish(saved, leaverId);
    if (result) settle(saved, result);
    return saved;
  };

  /**
   * The won Game, with what each of its Players' Standing pays, and why it's less than against humans, if it is, so a
   * Guest can be shown what they'd have earned, and an Account why it earned less. None for an AI Player.
   */
  const withPayouts = (game: Game, result: EndedGameResult): Game => {
    const players = game.players.map((player) => {
      const seat = game.board?.seats.findIndex((other) => other.playerId === player.playerId);
      const playerResult = result.players.find((other) => other.seat === seat);
      if (!playerResult || player.joinedVia !== "webApp") return player;
      const pays = payoutFor(result, playerResult);
      return { ...player, payout: { ...payout(pays, economy), reason: payoutReason(pays, economy) } };
    });
    return { ...game, players };
  };

  /**
   * Keeps the won Game's result and pays its Accounts, at the same time, then grants each Account on the result, those
   * that Left included, the Achievements it meets (ADR-0019). Their conditions are worked out from the results kept, so
   * a Game whose result wasn't grants none.
   */
  const settle = async (game: Game, result: EndedGameResult) => {
    const [kept, paidGame] = await Promise.all([keepResult(result), payAccounts(game, result)]);
    if (!kept) return;
    const accountIds = result.players.flatMap(({ accountId }) => accountId ?? []);
    const earned = await Promise.all(accountIds.map(async (accountId): Promise<[string, string[]]> => {
      return [accountId, await achievements.grantAfterGame(accountId, new Date(result.endedAt))];
    }));
    await showAchievements(paidGame, new Map(earned)).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`The Achievements earned in Game ${game.id} couldn't be sent:`, reason);
    });
  };

  /**
   * Keeps the result of a Game that has ended, and says whether it could. A result that can't be kept is logged, and the
   * Game is still won.
   */
  const keepResult = async (result: GameResult): Promise<boolean> => {
    try {
      await results.save(result);
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`The result of Game ${result.gameId} couldn't be kept:`, reason);
      return false;
    }
  };

  /**
   * Pays each Account in the won Game what it earned (ADR-0012), then sends each of its Players still on the Game what
   * their Account earned, and returns the Game with that. Guests and AI Players earn nothing, and nor does a Player who
   * Left. An Account has one Seat in a Game (see `joinGame` and `signIn`), so it's paid once. An Account that can't be
   * paid is logged and told so, and the others are still paid.
   */
  const payAccounts = async (game: Game, result: EndedGameResult): Promise<Game> => {
    const payable = result.players.filter((player): player is PlayerResult & { accountId: string } => {
      return player.accountId !== null && !player.left;
    });
    const endedAt = new Date(result.endedAt);
    const cap = { coins: economy.dailyCoinCap, since: dayStartedAt(endedAt, economy.dailyReset) };
    const pay = async (player: PlayerResult & { accountId: string }): Promise<[string, WorkedOutEarnings]> => {
      const { accountId } = player;
      const pays = payoutFor(result, player);
      const { gameId } = result;
      const gamePay = { accountId, gameId, againstHumans: pays.againstHumans, ...payout(pays, economy), at: endedAt };
      // A failure is most often one database connection that has dropped, which the pool replaces, so a try a moment
      // later works. Paying for a Game already paid returns what was recorded, so a try that did record the pay, but
      // whose answer was lost, doesn't pay twice.
      for (const [index, delay] of [0, ...payRetryDelays].entries()) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        try {
          return [accountId, { state: "paid", ...await accounts.payForGame(gamePay, cap, economy) }];
        } catch (error) {
          if (index < payRetryDelays.length) continue;
          const reason = error instanceof Error ? error.message : String(error);
          console.error(`Account ${accountId} couldn't be paid for Game ${gameId}:`, reason);
        }
      }
      return [accountId, { state: "failed" }];
    };
    try {
      return await showEarnings(game, new Map(await Promise.all(payable.map(pay))));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`What the Accounts in Game ${game.id} earned couldn't be sent:`, reason);
      return game;
    }
  };

  /**
   * Saves the won Game with what each Account in it earned, or that it couldn't be worked out, and sends it to every
   * Player still on it, as each Account's is shown on its Seat. Each Account paid is sent its new balance first, even one
   * whose Player has gone on, so every screen showing it has the Game's Coins and XP by the time the Game says what it
   * earned. Returns the Game as it was saved.
   */
  const showEarnings = oneAtATime(async (game: Game, paid: Map<string, WorkedOutEarnings>): Promise<Game> => {
    if (paid.size === 0) return game;
    const players = game.players.map((player) => {
      const earnings = player.accountId === null ? undefined : paid.get(player.accountId);
      return earnings ? { ...player, earnings } : player;
    });
    const recipients = await stillOn(game, players);
    const withEarnings = { ...game, players };
    await store.save(withEarnings);
    paid.forEach((earnings, accountId) => {
      if (earnings.state === "paid") notifier.publishBalance(accountId, earnings.balance);
    });
    if (recipients.length > 0) notifier.publish(withEarnings, undefined, recipients);
    return withEarnings;
  });

  /**
   * Saves the won Game with the names of the Achievements each Account has earned since it ended, by Account ID, and sends
   * it to the Player of each Account with any, if they're still on it. Nobody else sees them in it.
   */
  const showAchievements = oneAtATime(async (game: Game, earned: Map<string, string[]>) => {
    const players = game.players.map((player) => {
      return { ...player, achievements: earned.get(player.accountId ?? "") ?? [] };
    });
    const earners = players.filter((player) => player.achievements.length > 0);
    if (earners.length === 0) return;
    const recipients = await stillOn(game, earners);
    const withAchievements = { ...game, players };
    await store.save(withAchievements);
    if (recipients.length > 0) notifier.publish(withAchievements, undefined, recipients);
  });

  /**
   * The player IDs of those of these Players whose newest Game the won Game still is. One who has since gone on to another
   * Game isn't sent it, as it would take the place of that one.
   */
  const stillOn = async (game: Game, players: GamePlayer[]): Promise<string[]> => {
    const playerIds: string[] = [];
    for (const { playerId } of players) {
      if ((await store.findLastGameByPlayer(playerId))?.id === game.id) playerIds.push(playerId);
    }
    return playerIds;
  };

  const newGameCode = async (): Promise<string> => {
    for (;;) {
      const gameCode = String(randomInt(10 ** gameCodeLength)).padStart(gameCodeLength, "0");
      if (!(await store.findLobbyGameByCode(gameCode))) return gameCode;
    }
  };

  /**
   * The Game, started: the Seats given out to the Players in the order they joined, their Tokens where its Game mode
   * starts them, and the first Player picked at random. Its Game code stops working, as only Games in the Lobby are
   * found by it.
   */
  const started = (game: Game): Game => {
    const seatsInJoinOrder = giveOutSeats(game.players.length);
    const seats = Array.from({ length: classicRules.seats }, (_, seat): GameSeat => {
      const player = game.players[seatsInJoinOrder.indexOf(seat)];
      const atStart = { leaverName: null, leaverTokensHome: null, captures: 0, turns: 0 };
      if (!player) return { ...atStart, playerId: null, joinedVia: null, accountId: null, titleId: null, tokens: [] };
      const { playerId, joinedVia, accountId, titleId } = player;
      return { ...atStart, playerId, joinedVia, accountId, titleId, tokens: startingTokens(game.mode, seat) };
    });
    // `randomInt` is always below the number of Players, so this is one of their Seats.
    const turn = seatsInJoinOrder[randomInt(seatsInJoinOrder.length)] as Seat;
    const board = {
      // The first Turn begins now.
      seats: seats.map((other, index) => (index === turn ? { ...other, turns: 1 } : other)),
      turn,
      rolled: false,
      lastRoll: null,
      lastMove: null,
      playsOutAt: null,
      winner: null,
      turnsPlayed: 1,
    };
    return { ...game, state: "playing", board };
  };

  /**
   * The Board with the Turn passed to the next taken Seat clockwise, beginning a Turn not yet Rolled for, counted for the
   * Game and for that Seat.
   */
  const turnPassed = (board: GameBoard): GameBoard => {
    const turn = nextTakenSeat(board.turn, takenSeats(board));
    const seats = board.seats.map((seat, index) => (index === turn ? { ...seat, turns: seat.turns + 1 } : seat));
    return { ...board, seats, turn, rolled: false, turnsPlayed: board.turnsPlayed + 1 };
  };

  /** The Player's Game in play, with its Board and their Seat at it, if it's their Turn; otherwise why not. */
  const findTurn = async (playerId: string) => {
    const game = await store.findActiveGameByPlayer(playerId);
    if (!game) return { ok: false as const, reason: "noActiveGame" as const };
    const { board } = game;
    if (game.state !== "playing" || !board) return { ok: false as const, reason: "gameNotInPlay" as const };
    if (board.seats[board.turn]?.playerId !== playerId) return { ok: false as const, reason: "notYourTurn" as const };
    return { ok: true as const, game, board, seat: board.turn };
  };

  /**
   * Creates a Game in the Lobby, following this Game mode, with the Player as its Host, who created it `joinedVia`, known
   * by this Account, or none for a Guest or an AI Player.
   */
  const createGame = oneAtATime(async (
    playerId: string,
    playerName: string,
    mode: GameMode,
    joinedVia: JoinedVia,
    account: EnteringAccount | null = null,
  ): Promise<CommandResult> => {
    if (!isValidPlayerName(playerName)) return { ok: false, reason: "invalidPlayerName" };
    if (!isGameMode(mode)) return { ok: false, reason: "invalidGameMode" };
    if (await store.findActiveGameByPlayer(playerId)) return { ok: false, reason: "alreadyInActiveGame" };
    const createdAt = timestamp();
    const game: Game = {
      id: randomUUID(),
      mode,
      state: "lobby",
      gameCode: await newGameCode(),
      hostId: playerId,
      players: [newPlayer(playerId, playerName, joinedVia, account)],
      board: null,
      createdAt,
      updatedAt: createdAt,
    };
    return { ok: true, game: await save(game, { savedAt: createdAt }) };
  });

  /**
   * Adds the Player, who joined `joinedVia`, known by this Account, or none, to the Game in the Lobby with this Game
   * code, after the Players already in it. The join that fills the Lobby starts the Game, after which its Game
   * code no longer finds it. Joins run one at a time, so two Players can't both take the last place. An Account has one
   * place in a Game, so it can't join one it's already in from another browser.
   */
  const joinGame = oneAtATime(async (
    playerId: string,
    gameCode: string,
    playerName: string,
    joinedVia: JoinedVia,
    account: EnteringAccount | null = null,
  ): Promise<CommandResult> => {
    if (!isValidPlayerName(playerName)) return { ok: false, reason: "invalidPlayerName" };
    const accountId = account?.accountId ?? null;
    // This also stops a Player joining a Game they're already in.
    if (await store.findActiveGameByPlayer(playerId)) return { ok: false, reason: "alreadyInActiveGame" };
    const game = await store.findLobbyGameByCode(gameCode);
    if (!game) return { ok: false, reason: "gameCodeNotFound" };
    if (accountId !== null && game.players.some((other) => other.accountId === accountId)) {
      return { ok: false, reason: "accountAlreadyInGame" };
    }
    const players = [...game.players, newPlayer(playerId, playerName, joinedVia, account)];
    const joined = { ...game, players };
    return { ok: true, game: await save(players.length === classicRules.maxPlayers ? started(joined) : joined) };
  });

  /** The Host starts their Game in the Lobby, once it has enough Players. */
  const startGame = oneAtATime(async (playerId: string): Promise<CommandResult> => {
    const game = await store.findActiveGameByPlayer(playerId);
    if (!game) return { ok: false, reason: "noActiveGame" };
    if (game.state !== "lobby") return { ok: false, reason: "gameNotInLobby" };
    if (game.hostId !== playerId) return { ok: false, reason: "notHost" };
    if (game.players.length < classicRules.minPlayers) return { ok: false, reason: "notEnoughPlayers" };
    return { ok: true, game: await save(started(game)) };
  });

  /**
   * Leave: the Player steps out of their active Game for good. A Player who isn't the Host is taken out of the Lobby,
   * opening up their place. The Host Leaving the Lobby cancels the Game, which frees every Player in it and retires
   * its Game code. Any Player Leaving during play forfeits: see `forfeited`.
   */
  const leaveGame = oneAtATime(async (playerId: string): Promise<CommandResult> => {
    const game = await store.findActiveGameByPlayer(playerId);
    if (!game) return { ok: false, reason: "noActiveGame" };
    if (game.board) {
      const left = await save(forfeited(game, game.board, playerId), { leaverId: playerId });
      keepLeave(left, game.board, playerId);
      return { ok: true, game: left };
    }
    return { ok: true, game: await leftLobby(game, playerId) };
  });

  /**
   * Keeps that the Player's Account Left the Game, which ends its Streak then (ADR-0018), without waiting, as for a
   * Game's result. `board` is the Game's as they Left it. Leaving a Game against only AI Players ends no Streak. A Leave
   * that can't be kept is logged, and ends the Streak when the Game does instead, if it counts.
   */
  const keepLeave = (game: Game, board: GameBoard, playerId: string) => {
    const accountId = board.seats.find((seat) => seat.playerId === playerId)?.accountId;
    if (!accountId || !isBetweenHumans(board.seats)) return;
    const leave = { gameId: game.id, accountId, mode: game.mode, leftAt: game.updatedAt };
    results.saveLeave(leave).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`Account ${accountId} Leaving Game ${game.id} couldn't be kept:`, reason);
    });
  };

  /** Leave, only if the Player's active Game is in the Lobby. A Game in play is left as it is. */
  const leaveLobby = oneAtATime(async (playerId: string): Promise<CommandResult> => {
    const game = await store.findActiveGameByPlayer(playerId);
    if (!game) return { ok: false, reason: "noActiveGame" };
    if (game.state !== "lobby") return { ok: false, reason: "gameNotInLobby" };
    return { ok: true, game: await leftLobby(game, playerId) };
  });

  /** Saves the Game in the Lobby with the Player gone from it: cancelled if they're its Host, else without them. */
  const leftLobby = async (game: Game, playerId: string): Promise<Game> => {
    if (game.hostId === playerId) return save({ ...game, state: "cancelled" });
    const players = game.players.filter((player) => player.playerId !== playerId);
    return save({ ...game, players }, { leaverId: playerId });
  };

  /**
   * The Game in play, with the Player gone from it: their Tokens off the Board, and their Seat empty for the rest of
   * the Game, which Turns skip. If it was their Turn, it passes. If only one Player remains, they win, ending the Game.
   * `board` is the Game's own, passed apart only because it's known not to be null.
   */
  const forfeited = (game: Game, board: GameBoard, playerId: string): Game => {
    const leaver = board.seats.findIndex((seat) => seat.playerId === playerId);
    const leaverName = game.players.find((player) => player.playerId === playerId)?.playerName ?? null;
    const players = game.players.filter((player) => player.playerId !== playerId);
    // The Seat keeps how its Player joined, their Captures and their Tokens Home, as it keeps their Player name.
    const emptySeat = (seat: GameSeat) => {
      return { ...seat, playerId: null, leaverName, leaverTokensHome: tokensHome(seat.tokens), tokens: [] };
    };
    const seats = board.seats.map((seat, index) => (index === leaver ? emptySeat(seat) : seat));
    const withoutLeaver = { ...board, seats };
    const [winner, ...others] = takenSeats(withoutLeaver);
    if (winner !== undefined && others.length === 0) {
      return { ...game, players, state: "won", board: { ...withoutLeaver, turn: winner, rolled: false, winner } };
    }
    return { ...game, players, board: board.turn === leaver ? turnPassed(withoutLeaver) : withoutLeaver };
  };

  /** The Player Rolls on their Turn. If no Token can Move by the Roll, the Turn passes, with the Roll still shown. */
  const roll = oneAtATime(async (playerId: string): Promise<CommandResult> => {
    const turn = await findTurn(playerId);
    if (!turn.ok) return turn;
    const { game, board, seat } = turn;
    if (board.rolled) return { ok: false, reason: "alreadyRolled" };
    const number = randomInt(dieFaces) + 1;
    const rolled = {
      ...board,
      rolled: true,
      lastRoll: { seat, number, index: indexAfter(board.lastRoll) },
      playsOutAt: playsOutAfter(rollPlaysOutFor),
    };
    const tokens = board.seats[seat]?.tokens ?? [];
    const canMove = legalMoves(game.mode, seat, tokens, number).length > 0;
    return { ok: true, game: await save({ ...game, board: canMove ? rolled : turnPassed(rolled) }) };
  });

  /**
   * The Player Moves one of their Tokens, by its place in their Seat's list of Tokens, by their Roll, Capturing any
   * opponents' Tokens it can. A Move that used a 6, made a Capture, or brought a Token Home earns them another Roll in
   * the same Turn; any other passes the Turn. A Move that wins by the Game mode's rules, bringing the Seat's last Token
   * Home in Classic or making a Capture in One Kill Win, ends the Game, which frees every Player in it.
   */
  const move = oneAtATime(async (playerId: string, token: number): Promise<CommandResult> => {
    const turn = await findTurn(playerId);
    if (!turn.ok) return turn;
    const { game, board, seat } = turn;
    if (!board.rolled || !board.lastRoll) return { ok: false, reason: "notRolled" };
    const { number } = board.lastRoll;
    const tokens = board.seats[seat]?.tokens ?? [];
    if (!legalMoves(game.mode, seat, tokens, number).includes(token)) return { ok: false, reason: "illegalMove" };
    const after = applyMove(game.mode, board.seats.map((other) => other.tokens), seat, token, number);
    const moved = after.seats[seat] ?? [];
    // A legal Move is always one of the Seat's Tokens.
    const from = tokens[token] as TokenPosition;
    const lastMove = {
      seat,
      token,
      from,
      to: moved[token] as TokenPosition,
      captured: after.captured,
      index: indexAfter(board.lastMove),
    };
    const seats = board.seats.map((other, index) => ({
      ...other,
      tokens: after.seats[index] ?? other.tokens,
      captures: index === seat ? other.captures + after.captured.length : other.captures,
    }));
    const playsOutAt = playsOutAfter(movePlaysOutFor(from, number, after.captured.length > 0));
    if (wonByMove(game.mode, { tokens: moved, captured: after.captured })) {
      const won = { ...board, seats, lastMove, playsOutAt, rolled: false, winner: seat };
      return { ok: true, game: await save({ ...game, state: "won", board: won }) };
    }
    const movedOn = { ...board, seats, lastMove, playsOutAt };
    // A Move that earns another Roll leaves the Turn with the Player, yet to Roll again.
    const next = earnsExtraRoll(number, lastMove) ? { ...movedOn, rolled: false } : turnPassed(movedOn);
    return { ok: true, game: await save({ ...game, board: next }) };
  });

  /**
   * The Player, whose browser is signed in to the Account, is known by it in their active Game from now on, and shown by
   * its Player name, if it has one: a Guest who signs in during a Game stays in it. One whose Account already has another
   * Seat or place in the Game, or Left one, stays a Guest in it, as an Account has one place in a Game. Says whether that
   * changed the Game, which is then sent to every Player in it. A browser that connects without a Session changes nothing
   * here: what a Sign out during a Game does is for #66 to decide.
   */
  const signIn = oneAtATime(async (playerId: string, account: PlayerAccount): Promise<boolean> => {
    const game = await store.findActiveGameByPlayer(playerId);
    const player = game?.players.find((other) => other.playerId === playerId);
    if (!game || !player) return false;
    const elsewhere = [...game.players, ...game.board?.seats ?? []]
      .some((other) => other.playerId !== playerId && other.accountId === account.accountId);
    if (elsewhere) return false;
    const playerName = account.playerName ?? player.playerName;
    const { accountId, titleId } = account;
    const unchanged = player.accountId === accountId && player.playerName === playerName && player.titleId === titleId;
    if (unchanged) return false;
    const signedIn = <Entry extends GamePlayer | GameSeat>(entry: Entry, changes: Partial<Entry>): Entry => {
      return entry.playerId === playerId ? { ...entry, ...changes } : entry;
    };
    const players = game.players.map((other) => signedIn(other, { accountId, playerName, titleId }));
    const board = game.board && {
      ...game.board,
      seats: game.board.seats.map((seat) => signedIn(seat, { accountId, titleId })),
    };
    await save({ ...game, players, board });
    return true;
  });

  /**
   * Hands `use` the Player's active Game, or undefined if they have none. It runs in turn with the commands, before
   * the next can change the Game, so whatever it sends from the Game can't arrive after a newer one.
   */
  const withActiveGame = oneAtATime(async (playerId: string, use: (game: Game | undefined) => void) => {
    use(await store.findActiveGameByPlayer(playerId));
  });

  /** Hands `use` each active Game the Account is in, as `withActiveGame` does a Player's. */
  const withActiveGamesOfAccount = oneAtATime(async (accountId: string, use: (game: Game) => void) => {
    (await store.findActiveGamesByAccount(accountId)).forEach((game) => use(game));
  });

  /**
   * The newest Game the Player is still in, even if it has ended, or undefined if there is none. A Player who Leaves
   * is taken out of the Game, so this may then be an older one. It runs in turn with the commands, so it's never read
   * halfway through one.
   */
  const findLastGame = oneAtATime(async (playerId: string) => store.findLastGameByPlayer(playerId));

  /**
   * Hands `use` the newest Game the Player is still in, as `findLastGame` finds it, which is their active Game if they
   * have one. Like `withActiveGame`, it runs in turn with the commands, so whatever it sends can't arrive after a newer
   * Game, such as the one that says what its Accounts earned.
   */
  const withLastGame = oneAtATime(async (playerId: string, use: (game: Game | undefined) => void) => {
    use(await store.findLastGameByPlayer(playerId));
  });

  /**
   * Up to `limit` Games, whatever their state, the newest created first, with how many Games there are in all. It runs
   * in turn with the commands, so the count and the Games are read with no command between them.
   */
  const findNewestGames = oneAtATime(async (limit: number) => {
    return { total: await store.countGames(), games: await store.findNewestGames(limit) };
  });

  return {
    createGame,
    joinGame,
    startGame,
    leaveGame,
    leaveLobby,
    roll,
    move,
    signIn,
    withActiveGame,
    withActiveGamesOfAccount,
    findLastGame,
    withLastGame,
    findNewestGames,
  };
};

export type GameService = ReturnType<typeof createGameService>;

interface SaveOptions {
  /** The Player who just Left the Game, if they're no longer in it, so they can be told too. */
  leaverId?: string;
  /** When the Game is saved, as an ISO 8601 time; now unless it's given. */
  savedAt?: string;
}

/** The Account a Player enters a Game by, with the Title it shows then. */
export type EnteringAccount = Pick<PlayerAccount, "accountId" | "titleId">;

/** A Player entering a Game, by this Player name, trimmed, who joined `joinedVia`, known by this Account, or none. */
const newPlayer = (
  playerId: string,
  playerName: string,
  joinedVia: JoinedVia,
  account: EnteringAccount | null,
): GamePlayer => {
  const accountId = account?.accountId ?? null;
  const titleId = account?.titleId ?? null;
  const notEnded = { earnings: null, payout: null, achievements: [] };
  return { playerId, playerName: playerName.trim(), joinedVia, accountId, titleId, ...notEnded };
};

/** How long, in milliseconds, to wait before each try again of an Account's pay that failed. */
const payRetryDelays = [250, 1000];

/** The Seats with a Player in them, by number. */
const takenSeats = (board: GameBoard): Seat[] => {
  return board.seats.flatMap(({ playerId }, index) => (playerId === null ? [] : [index]));
};

// Runs commands one at a time, each finishing before the next starts. Commands that run side by side could both pass
// a check before either saves: a double click on Create would create two Games.
export const createQueue = () => {
  let last: Promise<unknown> = Promise.resolve();

  return <Args extends unknown[], Result>(command: (...args: Args) => Promise<Result>) => {
    return (...args: Args): Promise<Result> => {
      const result = last.then(() => command(...args));
      // A command that fails mustn't stop the ones queued after it.
      last = result.catch(() => {});
      return result;
    };
  };
};
