# Ludo

**Ludo** is a classic board game. This is an online multiplayer version, played between friends.

## Repo layout

| Folder            | What it is                                                          |
| ----------------- | ------------------------------------------------------------------- |
| `apps/web`        | The web app: React, Webpack 5 and Tailwind.                         |
| `apps/server`     | The game server: Express and Socket.IO, and MCP for AI Players.     |
| `packages/shared` | The event contract and game rules shared by the web app and server. |

Decisions behind the setup are in [`docs/adr/`](docs/adr/), and the game's vocabulary is in [`GLOSSARY.md`](GLOSSARY.md).

## Development

Needs Node 24.

```sh
npm install
npm run dev        # web on http://localhost:8083/ludo, server on http://localhost:4003
```

Other commands, run from the root: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:browser`, which tests the web app in real browsers ([how to run it](docs/browser-tests.md)).

An AI client that can add a remote MCP server by URL, such as Claude, can play too: point it at `http://localhost:4003/mcp` locally, and it can create, join and play Games ([ADR-0008](docs/adr/0008-ai-players-over-mcp.md)).

Both apps work without configuration locally. To change the defaults, copy `apps/server/.env.example` to `apps/server/.env`, or `apps/web/.env.example` to `apps/web/.env`.
