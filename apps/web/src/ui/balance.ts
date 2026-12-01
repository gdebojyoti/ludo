import { createContext } from "react";
import type { Prize } from "@ludo/shared";

/**
 * The signed-in Account's Coin balance and all its XP, for what shows them deep inside a Game's screens, such as the
 * viewer's own sheet. Undefined until the server has sent them, for a Guest, or if it couldn't read them.
 */
export const BalanceContext = createContext<Prize | undefined>(undefined);
