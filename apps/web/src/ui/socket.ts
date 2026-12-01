import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, HandshakeAuth, ServerToClientEvents } from "@ludo/shared";
import { claimInAddress, removeClaimFromAddress } from "./claim";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const serverUrl = process.env.SERVER_URL ?? "http://localhost:4003";

// Read once, as the page loads, so a connection opened again, as React's StrictMode does in development, still claims.
const claimGame = claimInAddress();

// With credentials, so the browser sends the player ID cookie the server issued. The web app never reads it. A page a
// claiming sign-in came back to says so as it connects, and only on its first connection: the server pays a claim only
// to an Account it's seeing for the first time, so the address is cleared once it's said.
export const connectToServer = (): GameSocket => {
  const auth: HandshakeAuth = claimGame ? { claimGame } : {};
  const socket: GameSocket = io(serverUrl, { withCredentials: true, auth: { ...auth } });
  socket.once("connect", () => {
    socket.auth = {};
    removeClaimFromAddress();
  });
  return socket;
};
