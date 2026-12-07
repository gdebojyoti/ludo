// Coming back from Xsolla's payment UI (ADR-0021), which sends the Player to the web app's address with
// `?user_id=…&status=…&invoice_id=…` added. The address only says how the payment went, for telling the Player: anyone
// can type it, so nothing is credited for it. It's read once, as the page loads, as React's StrictMode runs a component's
// first render twice, and then taken out of the address, so a reload or a copied link doesn't say it again.

/** The values Xsolla adds to the address it sends the Player back to. */
const xsollaParameters = ["user_id", "status", "invoice_id", "foreignInvoice"];

/** How a payment the Player just came back from went: paid, or not finished, such as cancelled. */
export type PurchaseReturn = "paid" | "notPaid";

const readPurchaseReturn = (): PurchaseReturn | null => {
  const status = new URLSearchParams(window.location.search).get("status");
  if (status === null) return null;
  return status === "done" ? "paid" : "notPaid";
};

/** How the payment the Player came back from went, if this page is where Xsolla sent them back to; otherwise null. */
export const purchaseReturnOnLoad = readPurchaseReturn();

/** Takes Xsolla's values out of the address bar, without reloading the page or adding to its history. */
export const removePurchaseReturnFromAddress = () => {
  const url = new URL(window.location.href);
  if (!xsollaParameters.some((name) => url.searchParams.has(name))) return;
  xsollaParameters.forEach((name) => url.searchParams.delete(name));
  window.history.replaceState(window.history.state, "", url);
};
