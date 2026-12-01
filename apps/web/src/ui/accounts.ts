import { claimingAddress } from "./claim";

// Where `accounts` is, which signs Players in, with Google, to every TableHop game (ADR-0014).
const accountsUrl = process.env.ACCOUNTS_URL ?? "http://localhost:8080";

// Whether this page has asked `accounts` for the Session yet.
let askedForSession = false;

/**
 * Asks `accounts` for the Session, with the browser's cookies, once while the page is open, however often it's called.
 * That keeps it going: `accounts` pushes a Session more than a day old out to 7 days from then (docs/contract.md in
 * thg.accounts), so a Player who only plays Ludo isn't signed out after a week. Ludo's server reads the Account from
 * the cookie itself, so nothing waits for the answer, and if `accounts` is down, play goes on and the next load tries
 * again.
 */
export const keepSessionAlive = () => {
  if (askedForSession) return;
  askedForSession = true;
  fetch(`${accountsUrl}/api/auth/get-session`, { credentials: "include" }).catch(() => {});
};

/**
 * Hands the Player over to `accounts`, which sends them to Google and then back to this page, signed in, or not if
 * they cancelled. A sign-in that `claimGame`s, from the Result screen's offer, comes back to an address that says so,
 * but only if it worked. Throws if `accounts` can't be reached or refuses.
 */
export const signIn = async (claimGame = false) => {
  const callbackURL = claimGame ? claimingAddress() : location.href;
  const response = await fetch(`${accountsUrl}/api/auth/sign-in/social`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "google", callbackURL, errorCallbackURL: location.href }),
  });
  if (!response.ok) throw new Error(`accounts refused the sign-in: HTTP ${response.status}`);
  const { url } = (await response.json()) as { url: string };
  location.assign(url);
};

/**
 * Ends the Session in `accounts`, which signs the Player out of every TableHop game, and reloads the page, so Ludo's
 * server sees them as a Guest. Throws if `accounts` can't be reached or refuses.
 */
export const signOut = async () => {
  const response = await fetch(`${accountsUrl}/api/auth/sign-out`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(`accounts refused the sign-out: HTTP ${response.status}`);
  location.reload();
};
