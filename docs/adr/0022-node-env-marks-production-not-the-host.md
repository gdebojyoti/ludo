# NODE_ENV marks production, not the host

The server moved from Render to Railway, at `ludo-api.tablehop.games`. It used to tell production from a local server by the `RENDER` variable, which Render sets on every service it runs. In production it reads the session cookie under its production name, `__Secure-tablehop.session_token`, refuses to start without `WEB_APP_URL` or `DATABASE_URL`, and ignores the development settings. Railway sets no such variable, so there the server acted as a local one, and every Player was a Guest. Now production is wherever `NODE_ENV` is exactly `production`, which is set by hand on the server's Railway service, so no part of the server depends on which host runs it.

## Considered Options

- **Set `RENDER=true` on Railway:** works at once, but a variable named after the old host is misleading, and is easily dropped as a leftover.
- **Check a variable Railway sets, such as `RAILWAY_ENVIRONMENT_NAME`:** ties the server to Railway as it was tied to Render, and the next move breaks sign-in again.
- **A variable of Ludo's own, such as `LUDO_PRODUCTION`:** as good, but `NODE_ENV=production` is how Node apps usually say it.

## Consequences

- `NODE_ENV=production` must be set on the server's service on Railway, and on any host it moves to. Without it the server starts anyway, with every Player a Guest.
- `NODE_ENV` is also read by npm and other tools: set to `production` while the server is built, it can make `npm ci` leave out the dev dependencies the build needs, such as TypeScript.
- Railway sends each of a service's domains to a port set on the domain, so `PORT` is set on Railway to that port, rather than left to the one Railway picks.
