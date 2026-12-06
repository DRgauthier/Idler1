# Idler1 — ARK-09 // NOMAD

Self-hosted autonomous machine fleet deep-space idle game built for the RG Family Hub (`rgfamily_web/Idler1`, port `3002`).

## Quick Start

```bash
npm install
npm start
```

Runs on `http://localhost:3002` by default (override via `PORT`). Compatible with Windows `website_launch.bat` / `website_stop.bat` scripts using `npm start` or `node server.js`.

## Architecture & Milestones

### Milestone 1 — Core Foundation
- **Server (`server.js`)**: Node.js + Express serving static assets and REST endpoints (`/api/health`, `/api/state`, `/api/action`, `/api/sync`).
- **Auth (`lib/auth.js`)**: Decodes the base64url payload of `Cf-Access-Jwt-Assertion` for Cloudflare Zero Trust email identity. Automatically falls back to `dev-tester@rgfamily.app` when accessed directly via `localhost` / `127.0.0.1`.
- **Persistence & Offline Catch-Up (`lib/storage.js`, `lib/gameEngine.js`)**: Stores per-player atomic JSON saves in `data/saves/<sanitized_email>.json` with `lastUpdatedAt` timestamps and seamless schema migration (`v1 → v2`).

### Milestone 2 — Economy, Missions, Hull Progression & Cosmetic Skirmishes
- **Economy & Unit Fabrication**:
  - Primary resources `Materials` (`MAT`) and `Credits` (`CRD`), plus rare `AI Core Fragments` (`CORE`).
  - **Hangar & Fabrication** panel manufactures units with Materials tied to Mothership Hangar Bay capacity (`12 + (hangarTier - 1) * 8`):
    - *Drone Fabricators*: Passively generate Materials per second (`+0.8 MAT/s`, boosted by AI Core Auto-Forge).
    - *Fighter Squadrons*: `Recon Drones`, `Light Fighters`, and `Heavy Bombers` for Space Operations.
    - *Boarding / Ground Walkers*: `Scout Units`, `Heavy Walkers`, and `Infiltration Drones` for Ground & Station Infiltrations.
  - Sequential fabrication queue with live progress bars, offline completion, and cancel-with-refund support.
- **Mission Dispatch & Resolution**:
  - **Space Operations** (`Sector Perimeter Patrol`, `Asteroid Belt Mining`, `Deep Void Recon`, `Corsair Supply Strike`): Require Fighter Squadrons; reward Materials & Credits.
  - **Ground & Station Infiltrations** (`Derelict Station Sweep`, `Planetary Outpost Breach`, `Orbital Vault Infiltration`, `Planetary Citadel Extraction`): Require Ground Walkers; reward Credits & AI Core Fragments.
  - Timers scale from 30s up to 5m (reduced by Engine Matrix), with Risk Profiles (`Low` → `High`) and deterministic server-side resolution synced to `lastUpdatedAt` across sessions and offline catch-up.
- **Visual Hull Progression & Cosmetic Skirmish Eye Candy (`public/js/pixelRenderer.js`)**:
  - Mothership pixel-art canvas visibly upgrades across **Hull Armor**, **Hangar Bays**, **Engine Matrix**, and **Forward Sensor Array** (Tier 1 adrift chassis + single ion flare → Tier 2 side hangar pod wings, dual thruster trails & reinforced hull → Tier 3 heavy armor plating, core lighting accents & extended forward sensor array → Tier 4 Aegis dreadnought carapace).
  - Fighter squadrons and drop-pods animate **launching** from and **docking** back into hangar bays on mission dispatch and completion.
  - Periodic **cosmetic, zero-damage background skirmishes** scale with ship progression (1–2 enemy fighters early on, up to larger fighter wings + a small enemy frigate) exchanging pixel laser fire and shield deflection glints with zero hull damage or unit cost. Previewable on demand via the **DEV** sandbox panel.
- **Responsive Touch & Desktop HUD**: Safe-area padding (`viewport-fit=cover`), `touch-action: manipulation`, 44px+ hit targets, and collapsible HUD drawers (`Missions`, `Hangar`, `Upgrades`, `Log`) across iPhone, iPad, and desktop.

### Milestone 2.5 — Active Escort Defense & Retro Sci-Fi Audio
- **Active Escort Fighter Defense Animations (`public/js/pixelRenderer.js`, `public/js/app.js`)**:
  - Connects the ambient skirmish system directly to idle fighter inventory (`fighterSquadrons.ready`).
  - When red raiders appear, 1–3 idle escort fighters break station-keeping orbit beside the hull to intercept and strafe raiders, firing distinct cyan/green point-defense laser bolts alongside the mothership's main turrets.
  - Raiders can explode in pixel-art blasts or be chased away, after which escorts smoothly return to hull formation. When all fighters are deployed on active missions (`0 Ready`), only the mothership's automated point-defense turrets return fire.
- **Retro Sci-Fi Audio Engine (`public/js/sound.js`)**:
  - Lightweight Web Audio API synthesizer (`AudioContext`, zero external audio files) generating punchy pitch-drop laser bursts (mothership & escort fire), low-pass filtered noise bursts for raider explosions/dispersal, futuristic UI clicks, and harmonic signal decryption cues.
  - Autoplay-compliant lazy initialization/resume on first user interaction and a top-right HUD audio toggle (`🔊` / `🔇`) persisted in `localStorage`.

### Milestone 3 — Modular Lore Repository, Signal Decryption & System Menu
- **File-Based Lore Repository (`data/lore/`, `lib/loreRepository.js`)**:
  - Modular `.txt` / `.json` repository automatically scanned by the server (`id`, `category`, `title`, `flavorText`, `bonusType`, `bonusValue`).
  - Seeded with 4 categories:
    - `distress_beacon_01.txt` (*Distress Beacons*): `+2%` passive Material fabrication.
    - `ark_flight_log_01.txt` (*Ark Flight Logs*): `-2%` Space Mission duration.
    - `derelict_probe_01.txt` (*Derelict Probes*): `+2%` Credit reward yields.
    - `precursor_signal_01.txt` (*Precursor Signals*): `+1` AI Core Fragment.
- **Distance Milestones & Signal Decryption (`lib/gameEngine.js`, `server.js`)**:
  - Distance traveled via missions and passive cruise counts toward recurring **500 LY** signal decryption thresholds.
  - Crossing a threshold decrypts the next undiscovered signal, opens a retro **SIGNAL DECRYPTED** popup modal with category, title, flavor text, and applied bonus, and persists unlocked IDs and stacked active bonuses in `data/saves/<sanitized_email>.json` (schema `v3`).
- **System Menu Drawer (`⚙️ MENU`)**:
  - Persistent top-HUD button opening a responsive retro modal with three views: **Field Manual / Wiki** (economy, squadrons, risk %, offline catch-up), **Lore Archive** (grouped decrypted signals & active buff readout), and **Return to Hub** (`https://rgfamily.app`).
  - Safe-area aware layout (`viewport-fit=cover`, 44px+ touch targets) across iPhone, iPad, and desktop viewports.

### Milestone 3.5 — Hangar Docking & Encounter Pacing
- **Docked Hangar State (`public/js/pixelRenderer.js`)**:
  - Idle/ready fighters remain docked inside the mothership's hangar bays during peaceful drift (clean space canvas with no hovering escort sprites around the hull).
  - Dispatched expeditions trigger a quick bay-release launch animation where craft emerge from the hangar bays and ignite high-thrust warp streaks off-screen.
- **Encounter Pacing & Dynamic Scramble Sequence (`public/js/pixelRenderer.js`, `public/js/sound.js`)**:
  - Ambient raider spawns are paced every **90–150 seconds** instead of rapid succession, and raider wings feature increased durability and sweeping strafing patterns so skirmishes last **~12–18 seconds**.
  - When raiders enter the sector and docked fighters are available (`fighterSquadrons.ready > 0`), **2–4 available fighters** scramble directly out of the mothership's hangar bays, accelerate into dogfight strafing runs, and turn back to dock cleanly into the hangar bays once raiders are destroyed or warp out.
  - When `0` fighters are ready (all deployed on missions), only the mothership's hull point-defense cannons track and fire.

### Milestone 4 — Infinite Drift, Header Prestige Trigger & Auto-Dispatch
- **Header Prestige Trigger & Quantum Ascendancy (`public/index.html`, `public/js/app.js`, `lib/gameEngine.js`)**:
  - Adds a stylized `⚡ ASCEND (+X CORE)` button directly in the top-left HUD row immediately to the right of the `SIG X/500 LY` pill (subtly muted while 0 Cores are pending, pulsing gently when ≥ 1 AI Core Matrix can be claimed).
  - Accrues permanent `AI Core Matrices` (`metaCores`) from current-cycle Materials gathered and Lightyears drifted (`floor((cycleMat / 1500 + cycleLy / 500)^0.85)`), granting `+10%` permanent MAT/CRD yields and `+5%` drift speed per Meta-Core.
  - Opens a retro **Quantum Jump Terminal** confirmation modal summarizing cycle expedition stats (LY drifted, credits earned, operations run, materials gathered), Cores to be minted, explicit reset vs persistence terms, and `INITIATE QUANTUM JUMP` / `CANCEL` controls.
- **Infinite Continuous Signal Decryption (`lib/gameEngine.js`, `public/js/app.js`)**:
  - Removes distance caps so `ORIGIN-PRIME: X LY` drifts indefinitely without halting or auto-resetting.
  - Every `500 LY`, `SIG` decrypts the next undiscovered file from `data/lore/` (or rolls a deterministic repeatable **Encrypted Cache** drop with permanent stacking passive buffs + salvage once all seeded lore files are unlocked) and immediately resets to `0/500 LY`.
- **Automated Fleet Routing (`Auto-Relaunch`)**:
  - Adds persistent `Auto-Relaunch` toggle checkboxes to repeatable low-risk Space Operations (*Sector Perimeter Patrol*, *Asteroid Belt Mining*).
  - Automatically re-queues and launches expeditions upon completion and loot collection whenever squadrons are docked, including efficient batched catch-up across long offline/kiosk periods.
- **Persistence & Responsive Header Polish**:
  - Saves `ascensionCount`, `metaCores`, and `autoRelaunch` states in `data/saves/<sanitized_email>.json` (schema `v4`, migrating `v1–v3` saves seamlessly).
  - Top-left telemetry row (`ORIGIN-PRIME`, `SIG`, and `ASCEND`) flexes and wraps cleanly across mobile, tablet, desktop, and widescreen displays without overlapping resource chips.

