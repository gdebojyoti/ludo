# Browser tests

The browser tests open Ludo in a real browser and use it as a Player would, so a broken screen, a button that does nothing, or a web app and server that can't talk to each other fails a test. They run on [Playwright](https://playwright.dev/docs/intro), and cover only the most important paths. What the code decides, such as the game rules and the Board's playback, is tested with Vitest (`npm test`), which is faster and more exact.

## Run them

Once, and again whenever Playwright is updated, download the browsers it drives, a few hundred MB, kept outside the repo:

```sh
cd apps/web
npx playwright install chromium webkit
```

Then, from the root:

```sh
npm run test:browser
```

They start a web app and a server of their own, and stop them after, so nothing needs to be running first, and `npm run dev` can stay running.

Anything after the command goes to Playwright:

```sh
npm run test:browser -- lobby                      # only the files with "lobby" in their name
npm run test:browser -- --project=webkit-phone     # only one browser and size
npm run test:browser -- --headed                   # with the browsers' windows showing
npm run test:browser -- --ui                       # in Playwright's own window, step by step
```

For each test that fails, the output gives a `show-trace` command. Run it from `apps/web` to see each step of the test, with the page as it was.

## How they're set up

It's all in `apps/web/playwright.config.ts`.

- **Browsers and sizes.** Every test runs four times: in Chromium (Chrome's engine) and WebKit (Safari's), each at a phone's size and at 1280px, where the desktop layout starts. WebKit is close to Safari on an iPhone, but not the same. Firefox is left out to keep runs short.
- **Web app and server.** They run on ports 8093 and 4013, and ignore the settings in your `.env` files.
- **No database.** The server keeps everything in memory, so the tests never touch your local databases, and every Player is a Guest. Nothing that needs an Account can be tested this way.
- **Less motion.** The browsers ask for less motion, as WebKit draws the Christmas theme's snow slowly enough to time tests out. That turns off most other animations too, and the Board shows each Move at once instead of playing it out.
- **No sound.** Ludo's sounds are refused, as WebKit plays them out loud even with no window.
- **By hand only.** They aren't part of `npm test` or the pre-commit hook, to keep both fast, and the repo has no CI.

## Write one

Tests are in `apps/web/browser-tests/`, one file for each part of the app.

- **Find things as a Player does**, by role and visible text, such as `getByRole("button", { name: "Create a game" })`, not by class names or test IDs. Themes change only how things look, so the text is the same in each.
- **Write the text out in the test**, rather than taking it from `messages.ts`, so text changed by mistake fails a test. When you reword something on purpose, change it in the tests too.
- **Cover both layouts in one test.** Where they differ, find what they share: the Settings test presses the button named Settings, which is a tab on phones and opens a dialog on desktop.
- **Import `test` from `players.ts`**, not from Playwright. It keeps the sounds off, and gives a test that asks for `joiner` a page for a second Player, in a browser with its own cookies and storage. The steps most tests start with, such as creating a Game and joining it, are there too.
- **Don't depend on Rolls.** They're random, and there's no way yet to start the server with set ones, so the tests can't play Turns.
