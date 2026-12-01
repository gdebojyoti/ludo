import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, HandshakeAuth, ServerToClientEvents } from "@ludo/shared";
import { claimInAddress, removeClaimFromAddress } from "./claim";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const serverUrl = process.env.SERVER_URL ?? "http://localhost:4003";

// Read once, as the page loads, so a connection opened again, as React's StrictMode does in development, still claims.
const claimGame = claimInAddress();

// With credentials, so the browser sends the player ID cookie the server issued. The web app never reads it. The auth
// is worked out again for each connection, a Rejoin's too. A page a claiming sign-in came back to says so on its first
// connection only: the server pays a claim only to an Account it's seeing for the first time, so the address is cleared
// once it's said. A tab says whenever it's showing a Game that has ended, read from `showingEndedGame`, so a Rejoin
// sends that Game again, with what its Accounts earned while the tab was away.
export const connectToServer = (showingEndedGame: () => boolean): GameSocket => {
  let claiming = claimGame;
  const auth = (send: (auth: HandshakeAuth) => void) => {
    send({ ...(claiming && { claimGame: true }), ...(showingEndedGame() && { showingEndedGame: true }) });
  };
  const socket: GameSocket = io(serverUrl, { withCredentials: true, auth });
  socket.once("connect", () => {
    claiming = false;
    removeClaimFromAddress();
  });
  return socket;
};
