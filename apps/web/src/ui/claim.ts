// A claim (#73, ADR-0012): a Guest signing in from the Result screen's offer, to an Account created there, claims the
// Game just finished. The sign-in goes to Google and back, so the claim travels in the address it comes back to,
// `?claim`, and only when it worked: cancelling, failing, or signing in from anywhere else claims nothing, and so does
// closing the tab. The server is told as the page connects, and the claim is then taken out of the address, so a
// reload or a link copied from it doesn't claim again.

const claimParameter = "claim";

/** This page's address, to come back to from a sign-in that claims the Game just finished. */
export const claimingAddress = () => {
  const url = new URL(window.location.href);
  url.searchParams.set(claimParameter, "");
  return url.href;
};

/** Whether the address is one a sign-in that claims the Game came back to. */
export const claimInAddress = () => new URLSearchParams(window.location.search).has(claimParameter);

/** Takes the claim out of the address bar, without reloading the page or adding to its history. */
export const removeClaimFromAddress = () => {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(claimParameter)) return;
  url.searchParams.delete(claimParameter);
  window.history.replaceState(window.history.state, "", url);
};
