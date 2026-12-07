// Xsolla, the payment gateway for now (ADR-0021), in its sandbox. The catalog is read from Xsolla by the browser, as
// Xsolla prices each item for the country of the address that asks, which has to be the Player's, not the server's.
// Buying asks Ludo's server for a payment token, as only it holds the API key, and opens Xsolla's payment UI with it.

const serverUrl = process.env.SERVER_URL ?? "http://localhost:4003";

/** Ludo's project on Xsolla, from the web app's settings: the Store sells nothing if it isn't set. */
export const xsollaProjectId = process.env.XSOLLA_PROJECT_ID;

/** An item in Xsolla's catalog, priced for the Player's country. */
export interface Product {
  sku: string;
  name: string;
  /** Its price, written out for the Player, such as "₹99.00". */
  price: string;
}

interface CatalogItem {
  sku: string;
  name: string;
  price: { amount: string; currency: string } | null;
  can_be_bought: boolean;
}

/** Every item in the catalog that can be bought with money. Throws if Xsolla can't be reached or refuses. */
export const fetchProducts = async (): Promise<Product[]> => {
  const response = await fetch(`https://store.xsolla.com/api/v2/project/${xsollaProjectId}/items?limit=50`);
  if (!response.ok) throw new Error(`Xsolla's catalog answered ${response.status}`);
  const { items } = (await response.json()) as { items: CatalogItem[] };
  return items.flatMap(({ sku, name, price, can_be_bought: canBeBought }) => {
    if (!price || !canBeBought) return [];
    const amount = new Intl.NumberFormat(undefined, { style: "currency", currency: price.currency })
      .format(Number(price.amount));
    return [{ sku, name, price: amount }];
  });
};

/** Why a purchase couldn't start: as the server says, or that it couldn't be reached. */
export type BuyFailure = "notSignedIn" | "paymentsOff" | "failed";

/**
 * Sends the Player to Xsolla's sandbox payment UI to buy this item, which sends them back to Ludo when they're done.
 * Returns why not, if it can't.
 */
export const buyProduct = async (sku: string): Promise<BuyFailure | undefined> => {
  try {
    const response = await fetch(`${serverUrl}/payments/token`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku }),
    });
    const reply = (await response.json()) as { token?: string; error?: string };
    if (reply.token) {
      location.assign(`https://sandbox-secure.xsolla.com/paystation4/?token=${encodeURIComponent(reply.token)}`);
      return undefined;
    }
    return reply.error === "notSignedIn" || reply.error === "paymentsOff" ? reply.error : "failed";
  } catch {
    return "failed";
  }
};
