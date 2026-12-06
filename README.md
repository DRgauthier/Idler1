# Idler1 — ARK-09 // NOMAD

Self-hosted autonomous machine fleet deep-space idle game built for the RG Family Hub (`rgfamily_web/Idler1`, port `3002`).

## Quick Start

```bash
npm install
npm start
```

Runs on `http://localhost:3002` by default (override via `PORT`). Compatible with Windows `website_launch.bat` / `website_stop.bat` scripts using `npm start` or `node server.js`.

## Architecture (Milestone 1)

- **Server (`server.js`)**: Node.js + Express serving static assets and REST endpoints (`/api/health`, `/api/state`, `/api/action`, `/api/sync`).
- **Auth (`lib/auth.js`)**: Decodes the base64url payload of `Cf-Access-Jwt-Assertion` for Cloudflare Zero Trust email identity. Automatically falls back to `dev-tester@rgfamily.app` when accessed directly via `localhost` / `127.0.0.1` without Cloudflare edge headers.
- **Persistence & Offline Catch-Up (`lib/storage.js`, `lib/gameEngine.js`)**: Stores per-player JSON saves in `data/saves/<sanitized_email>.json` with `lastUpdatedAt` timestamps. Calculates elapsed offline time on reconnect to advance passive yields, active missions, and fabrication queues, displaying a "Welcome Back" recap banner.
- **Pixel-Art Renderer (`public/js/pixelRenderer.js`)**: Low-resolution offscreen pixel buffer (`480x270` landscape / `270x480` portrait) blitted with `imageSmoothingEnabled = false` and CSS `image-rendering: pixelated`. Features a centered modular mothership sprite (Tiers 1–4 across Armor, Engines, Sensors, Hangar) and 4 cycling parallax environments (Starfield, Amethyst Purple Nebula, Distant Galaxies, Asteroid Belt).
- **Responsive Touch & Pointer HUD (`public/index.html`, `public/css/styles.css`, `public/js/app.js`)**: Safe-area padding (`viewport-fit=cover`), `touch-action: manipulation`, 44px+ hit targets, collapsible desktop/mobile HUD tabs (`Missions`, `Hangar`, `Upgrades`, `Log`), and an in-browser **DEV** sandbox panel for toggling ship upgrade tiers, space environments, and offline catch-up simulation.
