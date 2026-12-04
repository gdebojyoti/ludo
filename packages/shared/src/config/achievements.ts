// The Achievements Ludo has (ADR-0019), by the id the database keeps for each Account that has earned one, in the order
// they're granted and shown. An id is never renamed or used again, as the database would still have it: an Achievement
// that's dropped is retired instead. What each condition means is in `AchievementCondition`, in `../achievements.ts`. An
// Achievement is never taken away, so one made harder stays with the Accounts that have it.
import type { AchievementConfig } from "../achievements.js";

export const achievementConfig = {
  firstWin: {
    name: "First Win",
    condition: { type: "wins", count: 1 },
    reward: { coins: 0, xp: 100 },
  },
  bothWays: {
    name: "Both Ways",
    condition: { type: "winInEach", modes: ["classic", "oneKillWin"] },
    reward: { coins: 0, xp: 100 },
  },
  soClose: {
    name: "So Close",
    condition: { type: "oneGame", mode: "classic", outcome: "lost", minTokensHome: 3 },
    reward: { coins: 0, xp: 50 },
  },
  winningHabit: {
    name: "Winning Habit",
    condition: { type: "wins", count: 10 },
    reward: { coins: 0, xp: 200 },
  },
  ludoLegend: {
    name: "Ludo Legend",
    condition: { type: "wins", count: 50 },
    reward: { coins: 50, xp: 500 },
    title: "ludoLegend",
  },
  oldHand: {
    name: "Old Hand",
    condition: { type: "finished", count: 100 },
    reward: { coins: 0, xp: 400 },
    title: "oldHand",
  },
  gotcha: {
    name: "Gotcha",
    condition: { type: "captures", count: 10 },
    reward: { coins: 0, xp: 50 },
  },
  onTheProwl: {
    name: "On the Prowl",
    condition: { type: "captures", count: 100 },
    reward: { coins: 0, xp: 200 },
  },
  theHunter: {
    name: "The Hunter",
    condition: { type: "captures", count: 500 },
    reward: { coins: 50, xp: 500 },
    title: "theHunter",
  },
  homecoming: {
    name: "Homecoming",
    condition: { type: "tokensHome", count: 100 },
    reward: { coins: 0, xp: 200 },
  },
  hatTrick: {
    name: "Hat-trick",
    condition: { type: "streak", mode: "classic", count: 3 },
    reward: { coins: 0, xp: 150 },
  },
  unstoppable: {
    name: "Unstoppable",
    condition: { type: "streak", mode: "classic", count: 5 },
    reward: { coins: 50, xp: 400 },
    title: "unstoppable",
  },
  tripleStrike: {
    name: "Triple Strike",
    condition: { type: "streak", mode: "oneKillWin", count: 3 },
    reward: { coins: 0, xp: 150 },
  },
  fullTable: {
    name: "Full Table",
    condition: { type: "oneGame", mode: "classic", outcome: "won", players: 4, nobodyLeft: true },
    reward: { coins: 0, xp: 150 },
  },
  rampage: {
    name: "Rampage",
    condition: { type: "oneGame", mode: "classic", minCaptures: 10 },
    reward: { coins: 0, xp: 250 },
  },
  peacekeeper: {
    name: "Peacekeeper",
    condition: { type: "oneGame", mode: "classic", outcome: "won", byPlay: true, maxCaptures: 0 },
    reward: { coins: 0, xp: 150 },
  },
  cleanSweep: {
    name: "Clean Sweep",
    condition: { type: "oneGame", mode: "classic", outcome: "won", nobodyLeft: true, maxOpponentTokensHome: 0 },
    reward: { coins: 0, xp: 200 },
  },
  quickStrike: {
    name: "Quick Strike",
    condition: { type: "oneGame", mode: "oneKillWin", outcome: "won", byPlay: true, maxRounds: 5 },
    reward: { coins: 0, xp: 150 },
  },
  socialCircle: {
    name: "Social Circle",
    condition: { type: "rivals", count: 5 },
    reward: { coins: 0, xp: 100 },
  },
  nemesis: {
    name: "Nemesis",
    condition: { type: "winsAgainstOneRival", count: 10 },
    reward: { coins: 0, xp: 250 },
    title: "nemesis",
  },
  weeklyChampion: {
    name: "Weekly Champion",
    condition: { type: "toppedWeek" },
    reward: { coins: 100, xp: 500 },
    title: "weeklyChampion",
  },
} as const satisfies Record<string, AchievementConfig>;
