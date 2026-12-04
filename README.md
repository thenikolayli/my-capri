# my-capri

Capri is a desktop AI companion that lives on top of your screen — a transparent,
always-on-top Electron overlay with an animated character, a speech panel, and a
little AI brain behind her that can chat, remember things, read files, and look at
your screen.

Built with Electron, TypeScript, Vite, and the OpenAI Agents SDK.

The Electron app, UI, and assets are all from CyberMoonie's capri-macos repository.
I just took their UI and attached my own brain/backend to it to create the Capri I would use.

## How it works

- **`src/main.ts`** — the Electron main process. Creates a frameless, transparent,
  click-through overlay covering the primary display's work area, and handles IPC
  for config, chat, cursor position, and screen info.
- **`src/preload.ts`** — bridges a small `window.host` API (config, chat, overlay
  mouse handling, screen look) into the renderer via `contextBridge`.
- **`src/renderer.ts` + `src/renderer/`** — the front end: sprite animation
  (`sprite.ts`, `capri.ts`), speech panel (`panel.ts`), biochip, effects (`fx.ts`),
  ambient voice (`voice.ts`), and assets in `renderer/assets/`.
- **`src/customAgent.ts`** — the AI agent. Wraps the OpenAI Agents SDK with a
  custom base URL/model, keeps a rolling history of 20 messages, and injects
  `sysprompt.md` plus saved memories as its instructions.
- **`src/config.ts`** — config (`baseURL`, `apiKey`, `model`, `scale`, `muted`,
  `volume`) stored as `config.json` in Electron's `userData` folder. A `.env` or
  `src/.env` (`BASE_URL`, `API_KEY`, `MODEL`) can provide defaults; the JSON wins.
- **`src/memory.ts`** — `memorize` tool appends lines to `memories.md` in
  `userData`; `remember()` feeds them back into the system prompt each turn.
- **`src/filesystem.ts`** — `open_dir` / `close_dir` / `switch_dir` tools that spin
  up `@modelcontextprotocol/server-filesystem` MCP servers for chosen directories,
  giving Capri read/write file access where you allow it.
- **`src/screenshot.ts`** — `look_at_screen` tool that captures the primary monitor
  (via `node-screenshots`) and returns it as an image, triggering her scan animation.

## Requirements

- Node.js and npm
- An OpenAI-compatible API key (OpenAI or any endpoint with a compatible base URL)

## Setup

```bash
npm install
```

Provide credentials either in `src/.env`:

```dotenv
BASE_URL=https://api.openai.com/v1
API_KEY=sk-...
MODEL=gpt-4o-mini
```

or in the `config.json` inside Electron's user-data directory (this always takes
precedence).

## Usage

```bash
npm start          # run in dev mode with the Vite dev server
npm run package    # package the app
npm run make       # build distributables (squirrel/zip/deb/rpm)
npm run release    # publish a release
npm run lint       # oxlint + oxfmt check
npm run lint:fix   # auto-fix lint and formatting
npm run typecheck  # tsc --noEmit
```

The overlay is click-through except over Capri herself or her panel, so you can
keep working and talk to her when you want to.

## Project layout

```
src/
  main.ts           Electron main process, IPC, overlay window
  preload.ts        window.host bridge
  renderer.ts       renderer entry
  renderer/         sprite, panel, chip, fx, voice, assets, icons
  customAgent.ts    agent setup, chat turns, history
  config.ts         config load/save
  memory.ts         memorize / remember
  filesystem.ts     directory MCP server tools
  screenshot.ts     look_at_screen tool
  sysprompt.md      Capri's personality prompt
forge.config.mts    Electron Forge config (Vite plugin, fuses, makers)
vite.*.config.mts   main / preload / renderer build configs
```

## Notes

- Packaging unpacks `node-screenshots` and `@modelcontextprotocol` native modules
  from the asar archive and enables Electron fuses for a hardened build.
- Created by Niko with help from Capri.
