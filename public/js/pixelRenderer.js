/* global window, document */
(function attachPixelRenderer(global) {
  'use strict';

  const LANDSCAPE_W = 480;
  const LANDSCAPE_H = 270;
  const PORTRAIT_W = 270;
  const PORTRAIT_H = 480;

  const ENV_ORDER = ['starfield', 'nebula', 'galaxies', 'asteroids'];
  const AUTO_CYCLE_INTERVAL_SEC = 42;
  const TRANSITION_DURATION_SEC = 3.2;

  // Milestone 3.5: Ambient raider encounter pacing & hangar scramble limits
  const MIN_SKIRMISH_INTERVAL_SEC = 90;
  const MAX_SKIRMISH_INTERVAL_SEC = 150;
  const SKIRMISH_APPROACH_SEC = 2.0;
  const MIN_SCRAMBLE_FIGHTERS = 2;
  const MAX_SCRAMBLE_FIGHTERS = 4;

  // Deterministic PRNG so pixel art stamps and starfields look intentionally composed
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 4x4 Bayer matrix for authentic pixel-art dithering
  const BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];

  function makeOffscreen(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { canvas: c, ctx };
  }

  /**
   * Pre-render a dithered pixel-art purple nebula cloud stamp onto an offscreen canvas.
   */
  function createNebulaStamp(w, h, seed, palette) {
    const { canvas, ctx } = makeOffscreen(w, h);
    const rand = mulberry32(seed);
    const blobs = [];
    const blobCount = 9;
    for (let i = 0; i < blobCount; i++) {
      blobs.push({
        x: w * (0.2 + rand() * 0.6),
        y: h * (0.22 + rand() * 0.56),
        rx: w * (0.14 + rand() * 0.2),
        ry: h * (0.14 + rand() * 0.2),
        weight: 0.65 + rand() * 0.55,
      });
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let density = 0;
        for (let i = 0; i < blobs.length; i++) {
          const b = blobs[i];
          const dx = (x - b.x) / b.rx;
          const dy = (y - b.y) / b.ry;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1.35) {
            density += (1 - d2 / 1.35) * b.weight;
          }
        }
        if (density <= 0.08) continue;

        const threshold = (BAYER4[y & 3][x & 3] + 0.5) / 16;
        const scaled = Math.min(1, density * 0.58);
        const level = scaled * palette.length;
        const idx = Math.floor(level);
        const frac = level - idx;
        const finalIdx = frac > threshold ? idx : idx - 1;

        if (finalIdx >= 0 && finalIdx < palette.length) {
          ctx.fillStyle = palette[finalIdx];
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    // Add tiny embedded cluster stars inside the nebula core
    for (let i = 0; i < 12; i++) {
      const sx = Math.floor(w * (0.24 + rand() * 0.52));
      const sy = Math.floor(h * (0.28 + rand() * 0.44));
      ctx.fillStyle = i % 3 === 0 ? '#f5d0fe' : '#e9d5ff';
      ctx.fillRect(sx, sy, 1, 1);
    }

    return canvas;
  }

  /**
   * Pre-render a tilted pixel-art spiral galaxy stamp.
   */
  function createGalaxyStamp(size, seed, style) {
    const { canvas, ctx } = makeOffscreen(size, size);
    const rand = mulberry32(seed);
    const cx = size / 2;
    const cy = size / 2;
    const tilt = 0.42 + rand() * 0.28;
    const angleOffset = rand() * Math.PI;
    const arms = style === 'barred' ? 2 : 3;

    const coreCol = style === 'warm' ? '#fde68a' : '#fef3c7';
    const midCol = style === 'warm' ? '#f59e0b' : '#7dd3fc';
    const outerCol = style === 'warm' ? '#7c3aed' : '#2563eb';
    const dimCol = style === 'warm' ? '#3b1c5c' : '#172554';

    for (let a = 0; a < arms; a++) {
      const baseArmAngle = (a / arms) * Math.PI * 2;
      for (let i = 0; i < size * 2.6; i++) {
        const t = i / (size * 2.6);
        const radius = t * (size * 0.44);
        const theta = baseArmAngle + t * 4.4;
        const jitter = (rand() - 0.5) * (1.5 + t * 4.2);

        const lx = Math.cos(theta) * radius + jitter;
        const ly = (Math.sin(theta) * radius + jitter * 0.7) * tilt;

        const rx = lx * Math.cos(angleOffset) - ly * Math.sin(angleOffset);
        const ry = lx * Math.sin(angleOffset) + ly * Math.cos(angleOffset);

        const px = Math.round(cx + rx);
        const py = Math.round(cy + ry);
        if (px < 0 || px >= size || py < 0 || py >= size) continue;

        if (t < 0.16) ctx.fillStyle = coreCol;
        else if (t < 0.46) ctx.fillStyle = midCol;
        else if (t < 0.78) ctx.fillStyle = outerCol;
        else ctx.fillStyle = dimCol;
        ctx.fillRect(px, py, 1, 1);
      }
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(cx) - 1, Math.round(cy), 3, 1);
    ctx.fillRect(Math.round(cx), Math.round(cy) - 1, 1, 3);
    ctx.fillStyle = coreCol;
    ctx.fillRect(Math.round(cx) - 2, Math.round(cy), 1, 1);
    ctx.fillRect(Math.round(cx) + 2, Math.round(cy), 1, 1);

    return canvas;
  }

  /**
   * Pre-render a rocky pixel-art asteroid with crater shading and rim lighting.
   */
  function createAsteroidStamp(radius, seed, depthLayer) {
    const size = radius * 2 + 6;
    const { canvas, ctx } = makeOffscreen(size, size);
    const rand = mulberry32(seed);
    const cx = size / 2;
    const cy = size / 2;

    const lobes = 9;
    const lobeRadii = [];
    for (let i = 0; i < lobes; i++) {
      lobeRadii.push(radius * (0.72 + rand() * 0.34));
    }

    const darkCol = depthLayer === 0 ? '#111827' : '#1e293b';
    const midCol = depthLayer === 0 ? '#1e293b' : '#334155';
    const lightCol = depthLayer === 0 ? '#334155' : '#64748b';
    const rimCol = depthLayer === 0 ? '#475569' : '#94a3b8';

    const craters = [];
    const craterCount = Math.max(1, Math.floor(radius / 4));
    for (let i = 0; i < craterCount; i++) {
      craters.push({
        x: cx + (rand() - 0.5) * radius * 0.9,
        y: cy + (rand() - 0.5) * radius * 0.9,
        r: Math.max(1.4, radius * (0.16 + rand() * 0.14)),
      });
    }

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);
        let angle = Math.atan2(dy, dx);
        if (angle < 0) angle += Math.PI * 2;
        const fIdx = (angle / (Math.PI * 2)) * lobes;
        const i0 = Math.floor(fIdx) % lobes;
        const i1 = (i0 + 1) % lobes;
        const frac = fIdx - Math.floor(fIdx);
        const edgeR = lobeRadii[i0] * (1 - frac) + lobeRadii[i1] * frac;

        if (dist > edgeR) continue;

        const nx = dx / (edgeR || 1);
        const ny = dy / (edgeR || 1);
        const shade = nx * 0.65 - ny * 0.65;

        let col = midCol;
        if (dist > edgeR - 1.4 && shade > 0.1) col = rimCol;
        else if (shade > 0.25) col = lightCol;
        else if (shade < -0.22) col = darkCol;

        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const cd = Math.hypot(x - cr.x, y - cr.y);
          if (cd < cr.r) {
            col = x < cr.x ? darkCol : midCol;
          }
        }

        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }

    return canvas;
  }

  class PixelSpaceRenderer {
    constructor(displayCanvas) {
      this.displayCanvas = displayCanvas;
      this.displayCtx = displayCanvas.getContext('2d', { alpha: false });
      this.displayCtx.imageSmoothingEnabled = false;

      this.bufW = LANDSCAPE_W;
      this.bufH = LANDSCAPE_H;
      const buf = makeOffscreen(this.bufW, this.bufH);
      this.bufCanvas = buf.canvas;
      this.ctx = buf.ctx;

      this.isPortrait = false;
      this.shipAnchorNormX = 0.5;
      this.shipAnchorNormY = 0.5;
      this.targetAnchorNormX = 0.5;
      this.targetAnchorNormY = 0.5;

      this.time = 0;
      this.lastFrameTs = 0;
      this.rafId = null;

      // Optional Web Audio retro sound engine
      this.sound = null;

      // Environment cycling state
      this.currentEnv = 'starfield';
      this.prevEnv = null;
      this.envTransition = 1;
      this.autoCycle = true;
      this.envCycleTimer = 0;
      this.onEnvironmentAutoChange = null;

      // Ship & Fleet state snapshot synced from app.js
      this.shipState = {
        armorTier: 1,
        engineTier: 1,
        sensorTier: 1,
        hangarTier: 1,
        droneFabricators: 2,
        fighterCount: 3,
        fighterReadyCount: 3,
        fighterSquadrons: { ready: 3, total: 3 },
        readyFighterTypes: ['lightFighter', 'reconDrone', 'reconDrone'],
        activeSpaceMissions: 0,
        activeGroundMissions: 0,
      };

      // Interactive & mission visual FX
      this.particles = [];
      this.scanRings = [];
      this.launchedCraft = [];
      this.returningCraft = [];
      this.hangarFlashes = [];
      this.shootingStars = [];
      this.drones = [];
      // Only holds fighters actively scrambled for combat or returning to dock (empty during peaceful drift)
      this.escorts = [];

      // Cosmetic, zero-damage background skirmish state
      this.skirmish = null;
      this.nextSkirmishTimer = this._rollNextSkirmishDelay();
      this.pdTarget = null;
      this.lasers = [];
      this.shieldGlints = [];
      this.muzzleFlashes = [];
      this.explosions = [];

      this._initAssets();
      this._initParallaxEntities();
      this.resize();
    }

    _initAssets() {
      this.nebulaFarStamps = [
        createNebulaStamp(190, 110, 101, ['#150826', '#2a104a', '#4c1d7a', '#6d28a8']),
        createNebulaStamp(170, 100, 202, ['#180929', '#311254', '#5b218a', '#8338b8']),
        createNebulaStamp(200, 120, 303, ['#130824', '#271047', '#441a70', '#6926a3']),
      ];
      this.nebulaNearStamps = [
        createNebulaStamp(160, 95, 404, ['#2e1052', '#581c87', '#9333ea', '#c084fc']),
        createNebulaStamp(150, 90, 505, ['#290f4a', '#6b21a8', '#a855f7', '#e9d5ff']),
      ];

      this.galaxyStamps = [
        createGalaxyStamp(58, 601, 'cool'),
        createGalaxyStamp(42, 602, 'warm'),
        createGalaxyStamp(34, 603, 'barred'),
        createGalaxyStamp(48, 604, 'cool'),
      ];

      this.asteroidFarStamps = [
        createAsteroidStamp(6, 701, 0),
        createAsteroidStamp(9, 702, 0),
        createAsteroidStamp(12, 703, 0),
      ];
      this.asteroidMidStamps = [
        createAsteroidStamp(8, 801, 1),
        createAsteroidStamp(13, 802, 1),
        createAsteroidStamp(16, 803, 1),
        createAsteroidStamp(10, 804, 1),
      ];
    }

    _initParallaxEntities() {
      const rand = mulberry32(9001);

      this.stars = [];
      const layers = [
        { count: 65, speed: 6, colors: ['#28344f', '#36466b'], size: 1 },
        { count: 45, speed: 15, colors: ['#5871a3', '#708dc4'], size: 1 },
        { count: 28, speed: 30, colors: ['#9ec5fe', '#cbd5e1', '#fde68a'], size: 1 },
        { count: 10, speed: 54, colors: ['#ffffff', '#bae6fd', '#fef08a'], size: 1, twinkle: true },
      ];

      for (const layer of layers) {
        for (let i = 0; i < layer.count; i++) {
          this.stars.push({
            nx: rand(),
            ny: rand(),
            speed: layer.speed * (0.85 + rand() * 0.3),
            color: layer.colors[Math.floor(rand() * layer.colors.length)],
            twinkle: Boolean(layer.twinkle),
            phase: rand() * Math.PI * 2,
          });
        }
      }

      this.nebulaClouds = [
        { nx: 0.15, ny: 0.25, speed: 5.5, stamp: this.nebulaFarStamps[0], alpha: 0.85 },
        { nx: 0.55, ny: 0.62, speed: 6.2, stamp: this.nebulaFarStamps[1], alpha: 0.85 },
        { nx: 0.88, ny: 0.32, speed: 5.0, stamp: this.nebulaFarStamps[2], alpha: 0.8 },
        { nx: 0.32, ny: 0.44, speed: 11.5, stamp: this.nebulaNearStamps[0], alpha: 0.68 },
        { nx: 0.78, ny: 0.68, speed: 12.8, stamp: this.nebulaNearStamps[1], alpha: 0.65 },
      ];

      this.galaxies = [
        { nx: 0.22, ny: 0.26, speed: 2.4, stamp: this.galaxyStamps[0] },
        { nx: 0.72, ny: 0.32, speed: 1.8, stamp: this.galaxyStamps[1] },
        { nx: 0.48, ny: 0.76, speed: 2.1, stamp: this.galaxyStamps[2] },
        { nx: 0.88, ny: 0.72, speed: 3.0, stamp: this.galaxyStamps[3] },
      ];

      this.asteroids = [];
      for (let i = 0; i < 11; i++) {
        this.asteroids.push({
          nx: rand(),
          ny: 0.08 + rand() * 0.84,
          speed: 14 + rand() * 10,
          vy: (rand() - 0.5) * 2.2,
          stamp: this.asteroidFarStamps[i % this.asteroidFarStamps.length],
          depth: 0,
        });
      }
      for (let i = 0; i < 9; i++) {
        this.asteroids.push({
          nx: rand(),
          ny: 0.06 + rand() * 0.88,
          speed: 30 + rand() * 22,
          vy: (rand() - 0.5) * 4.0,
          stamp: this.asteroidMidStamps[i % this.asteroidMidStamps.length],
          depth: 1,
        });
      }

      // Autonomous orbital Drone Fabricators
      for (let i = 0; i < 6; i++) {
        this.drones.push({
          angle: (i / 6) * Math.PI * 2,
          speed: 0.55 + (i % 3) * 0.18,
          rx: 46 + (i % 2) * 14,
          ry: 21 + (i % 3) * 6,
          phase: i * 1.3,
        });
      }
    }

    setSoundEngine(soundEngine) {
      this.sound = soundEngine || null;
    }

    _rollNextSkirmishDelay() {
      return (
        MIN_SKIRMISH_INTERVAL_SEC +
        Math.random() * (MAX_SKIRMISH_INTERVAL_SEC - MIN_SKIRMISH_INTERVAL_SEC)
      );
    }

    _getReadyFighterCount() {
      return Math.max(
        0,
        Number(this.shipState.fighterSquadrons?.ready ?? this.shipState.fighterReadyCount) || 0
      );
    }

    getActiveEscortCount() {
      return this.escorts.filter(
        (es) => es.state === 'launching' || es.state === 'intercept' || es.state === 'strafe'
      ).length;
    }

    setShipState(partial) {
      Object.assign(this.shipState, partial);
      if (partial && partial.fighterSquadrons && typeof partial.fighterSquadrons.ready === 'number') {
        this.shipState.fighterReadyCount = partial.fighterSquadrons.ready;
      } else if (partial && typeof partial.fighterReadyCount === 'number') {
        this.shipState.fighterSquadrons = {
          ready: partial.fighterReadyCount,
          total: partial.fighterCount ?? this.shipState.fighterCount,
        };
      }
      this._reconcileAirborneEscorts();
    }

    setEnvironment(envId, instant = false) {
      if (!ENV_ORDER.includes(envId)) return;
      if (envId === this.currentEnv) return;
      if (instant) {
        this.currentEnv = envId;
        this.prevEnv = null;
        this.envTransition = 1;
      } else {
        this.prevEnv = this.currentEnv;
        this.currentEnv = envId;
        this.envTransition = 0;
      }
      this.envCycleTimer = 0;
    }

    setAutoCycle(enabled) {
      this.autoCycle = Boolean(enabled);
      this.envCycleTimer = 0;
    }

    setShipAnchor(normX, normY) {
      this.targetAnchorNormX = normX;
      this.targetAnchorNormY = normY;
    }

    triggerScanPing() {
      const { x, y } = this._getShipCenter();
      this.scanRings.push({
        x: x + 28,
        y,
        r: 4,
        maxR: 92,
        speed: 68,
        alpha: 0.9,
      });
    }

    _getHangarBayOffsets() {
      const hTier = this.shipState.hangarTier;
      if (hTier <= 1) {
        return [{ ox: -4, oy: 10, dirY: 1 }];
      }
      if (hTier === 2) {
        return [
          { ox: -2, oy: -12, dirY: -1 },
          { ox: -2, oy: 12, dirY: 1 },
        ];
      }
      if (hTier === 3) {
        return [
          { ox: -2, oy: -13, dirY: -1 },
          { ox: -2, oy: 13, dirY: 1 },
        ];
      }
      return [
        { ox: -2, oy: -16, dirY: -1 },
        { ox: -2, oy: 16, dirY: 1 },
      ];
    }

    /**
     * Visually launch dispatched expedition craft from the mothership's hangar bays
     * and rapidly thrust/warp them off-screen.
     */
    spawnSquadronLaunch(category = 'space', count = 2, unitTypes = []) {
      const ship = this._getShipCenter();
      const bays = this._getHangarBayOffsets();
      const clamped = Math.min(5, Math.max(1, count));

      for (let i = 0; i < clamped; i++) {
        const bay = bays[i % bays.length];
        const variant =
          unitTypes[i] ||
          (category === 'ground'
            ? 'ground'
            : i % 3 === 2
              ? 'heavyBomber'
              : i % 2 === 1
                ? 'lightFighter'
                : 'reconDrone');

        this.launchedCraft.push({
          category,
          variant,
          x: ship.x + bay.ox - 1 + (i % 2) * 2,
          y: ship.y + bay.oy,
          vx: 26 + i * 4,
          vy: bay.dirY * (28 + (i % 3) * 9),
          age: -i * 0.14, // Crisp staggered bay launch
          life: 2.8 + i * 0.2,
          bayOx: bay.ox,
          bayOy: bay.oy,
          bayFlashed: false,
          warpBurstDone: false,
        });
      }

      // Immediate hangar bay release glow
      for (const bay of bays) {
        this.hangarFlashes.push({
          ox: bay.ox,
          oy: bay.oy,
          life: 0.45,
          maxLife: 0.45,
          color: category === 'ground' ? '#fbbf24' : '#38bdf8',
        });
      }
    }

    /**
     * Visually animate returning fighter drones / drop-pods flying back and docking into hangar bays.
     */
    spawnSquadronReturn(category = 'space', count = 2, unitTypes = []) {
      const ship = this._getShipCenter();
      const bays = this._getHangarBayOffsets();
      const clamped = Math.min(5, Math.max(1, count));

      for (let i = 0; i < clamped; i++) {
        const bay = bays[i % bays.length];
        const variant =
          unitTypes[i] ||
          (category === 'ground'
            ? 'ground'
            : i % 3 === 2
              ? 'heavyBomber'
              : i % 2 === 1
                ? 'lightFighter'
                : 'reconDrone');

        const startX = Math.min(this.bufW + 14 + i * 16, ship.x + 175 + i * 20);
        const laneY = bay.dirY * (34 + (i % 3) * 14);
        const startY = Math.max(18, Math.min(this.bufH - 18, ship.y + laneY));

        this.returningCraft.push({
          category,
          variant,
          startX,
          startY,
          x: startX,
          y: startY,
          bayOx: bay.ox,
          bayOy: bay.oy,
          dirY: bay.dirY,
          delay: i * 0.28,
          t: 0,
          duration: 2.35 + (i % 2) * 0.3,
        });
      }
    }

    /**
     * Compute effective cosmetic skirmish scaling tier from ship progression (1..4).
     */
    _getSkirmishTier() {
      const { armorTier, engineTier, sensorTier, hangarTier } = this.shipState;
      const avg = (armorTier + engineTier + sensorTier + hangarTier) / 4;
      return Math.max(1, Math.min(4, Math.round(avg)));
    }

    /**
     * Trigger a purely cosmetic, zero-damage background skirmish event on the canvas.
     * Scales from 2 enemy fighters (Tier 1) up to larger wings + an enemy frigate (Tier 3-4),
     * paced to last ~12-18 seconds with dynamic hangar fighter scramble when fighters are ready.
     */
    triggerSkirmish(forceTier = null) {
      const tier = forceTier ? Math.max(1, Math.min(4, forceTier)) : this._getSkirmishTier();
      const ship = this._getShipCenter();
      const enemies = [];

      // Keep combat engagement nicely framed in visible space even with the right HUD drawer open
      const drawerOpenLandscape = !this.isPortrait && this.targetAnchorNormX < 0.45;
      const engageBaseX = this.isPortrait
        ? Math.min(this.bufW - 38, ship.x + 76)
        : drawerOpenLandscape
          ? Math.min(Math.round(this.bufW * 0.55), ship.x + 92)
          : Math.min(this.bufW - 72, ship.x + 118);

      const fighterCount = tier === 1 ? 2 : tier === 2 ? 3 : tier === 3 ? 4 : 5;
      const includeFrigate = tier >= 3;
      const totalEnemyCount = fighterCount + (includeFrigate ? 1 : 0);

      // Estimate how many docked fighters will scramble so enemy durability keeps encounters ~12-18s
      const readyCount = this._getReadyFighterCount();
      const plannedScramble =
        readyCount <= 0
          ? 0
          : readyCount === 1
            ? 1
            : Math.min(
                readyCount,
                Math.max(MIN_SCRAMBLE_FIGHTERS, Math.min(MAX_SCRAMBLE_FIGHTERS, totalEnemyCount))
              );

      const fighterHp = 11 + tier * 2 + Math.round(plannedScramble * 1.5);
      const frigateHp = 28 + tier * 4 + plannedScramble * 3;

      for (let i = 0; i < fighterCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const spreadY = side * (24 + Math.floor(i / 2) * 18);
        const targetX = engageBaseX + (i % 3) * 14 - (includeFrigate ? 14 : 0);
        const targetY = Math.max(26, Math.min(this.bufH - 26, ship.y + spreadY));

        enemies.push({
          kind: 'fighter',
          x: this.bufW + 20 + i * 16,
          y: targetY + side * 26,
          targetX,
          targetY,
          phase: i * 1.45,
          ampX: 16 + (i % 3) * 5,
          ampY: 16 + (i % 3) * 6,
          freqX: 1.15 + (i % 3) * 0.25,
          freqY: 1.55 + (i % 2) * 0.35,
          fireCooldown: 0.8 + i * 0.45,
          hitFlash: 0,
          hp: fighterHp,
          maxHp: fighterHp,
          destroyed: false,
          retreatVx: 145 + (i % 3) * 25,
          retreatVy: side * (24 + i * 6),
        });
      }

      if (includeFrigate) {
        const frigY = Math.max(36, Math.min(this.bufH - 36, ship.y + (tier >= 4 ? -6 : 8)));
        enemies.push({
          kind: 'frigate',
          x: this.bufW + 48,
          y: frigY,
          targetX: engageBaseX + (this.isPortrait ? 10 : drawerOpenLandscape ? 18 : 26),
          targetY: frigY,
          phase: 0.6,
          ampX: 9,
          ampY: 10,
          freqX: 0.72,
          freqY: 0.92,
          fireCooldown: 1.2,
          hitFlash: 0,
          hp: frigateHp,
          maxHp: frigateHp,
          destroyed: false,
          retreatVx: 96,
          retreatVy: -14,
          smokeTimer: 0,
        });
      }

      const baseEngageSec = tier === 1 ? 10.5 : tier === 2 ? 11.2 : tier === 3 ? 12.0 : 12.5;
      this.skirmish = {
        tier,
        phase: 'approach', // 'approach' -> 'engage' -> 'retreat'
        timer: 0,
        engageDuration: baseEngageSec + Math.random() * 2.0,
        mothershipFireCd: 0.55,
        enemies,
      };

      // Dynamically scramble 2-4 docked fighters from hangar bays if ready; 0 Ready => turrets only
      this._scrambleEscortsForSkirmish();

      // Schedule next ambient encounter 90-150 seconds after this skirmish resolves
      this.nextSkirmishTimer = this._rollNextSkirmishDelay();
      return tier;
    }

    resize() {
      const rect = this.displayCanvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, Math.floor(rect.width));
      const cssH = Math.max(1, Math.floor(rect.height));

      this.displayCanvas.width = Math.max(1, Math.floor(cssW * dpr));
      this.displayCanvas.height = Math.max(1, Math.floor(cssH * dpr));
      this.displayCtx.imageSmoothingEnabled = false;

      const portrait = cssH > cssW * 1.05;
      if (portrait !== this.isPortrait) {
        this.isPortrait = portrait;
        this.bufW = portrait ? PORTRAIT_W : LANDSCAPE_W;
        this.bufH = portrait ? PORTRAIT_H : LANDSCAPE_H;
        this.bufCanvas.width = this.bufW;
        this.bufCanvas.height = this.bufH;
        this.ctx.imageSmoothingEnabled = false;
      }
    }

    start() {
      if (this.rafId) return;
      this.lastFrameTs = performance.now();
      const loop = (now) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
        this.lastFrameTs = now;
        this.update(dt);
        this.render();
        this.rafId = window.requestAnimationFrame(loop);
      };
      this.rafId = window.requestAnimationFrame(loop);
    }

    stop() {
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _getShipCenter() {
      const bob = Math.round(Math.sin(this.time * 1.45) * 1.6);
      return {
        x: Math.round(this.bufW * this.shipAnchorNormX),
        y: Math.round(this.bufH * this.shipAnchorNormY) + bob,
      };
    }

    update(dt) {
      this.time += dt;

      // Smoothly ease ship anchor offset when drawers open/close
      this.shipAnchorNormX += (this.targetAnchorNormX - this.shipAnchorNormX) * Math.min(1, dt * 6);
      this.shipAnchorNormY += (this.targetAnchorNormY - this.shipAnchorNormY) * Math.min(1, dt * 6);

      // Environment auto-cycling
      if (this.autoCycle) {
        this.envCycleTimer += dt;
        if (this.envCycleTimer >= AUTO_CYCLE_INTERVAL_SEC) {
          this.envCycleTimer = 0;
          const idx = ENV_ORDER.indexOf(this.currentEnv);
          const nextEnv = ENV_ORDER[(idx + 1) % ENV_ORDER.length];
          this.prevEnv = this.currentEnv;
          this.currentEnv = nextEnv;
          this.envTransition = 0;
          if (typeof this.onEnvironmentAutoChange === 'function') {
            this.onEnvironmentAutoChange(nextEnv);
          }
        }
      }

      if (this.envTransition < 1) {
        this.envTransition = Math.min(1, this.envTransition + dt / TRANSITION_DURATION_SEC);
        if (this.envTransition >= 1) {
          this.prevEnv = null;
        }
      }

      const speedMult = 0.72 + this.shipState.engineTier * 0.36;

      // Scroll stars right-to-left
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        s.nx -= (s.speed * speedMult * dt) / this.bufW;
        if (s.nx < -0.02) s.nx += 1.04;
      }

      for (let i = 0; i < this.nebulaClouds.length; i++) {
        const n = this.nebulaClouds[i];
        n.nx -= (n.speed * speedMult * dt) / this.bufW;
        if (n.nx < -0.5) n.nx += 1.9;
      }

      for (let i = 0; i < this.galaxies.length; i++) {
        const g = this.galaxies[i];
        g.nx -= (g.speed * speedMult * dt) / this.bufW;
        if (g.nx < -0.25) g.nx += 1.45;
      }

      for (let i = 0; i < this.asteroids.length; i++) {
        const a = this.asteroids[i];
        a.nx -= (a.speed * speedMult * dt) / this.bufW;
        a.ny += (a.vy * dt) / this.bufH;
        if (a.nx < -0.18) a.nx += 1.32;
        if (a.ny < -0.1) a.ny = 1.08;
        if (a.ny > 1.1) a.ny = -0.08;
      }

      // Emit thruster exhaust particles (single flare T1, dual trails T2, quad T3, singularity T4)
      const ship = this._getShipCenter();
      const eTier = this.shipState.engineTier;
      const emitChance = 0.5 + eTier * 0.24;
      if (Math.random() < emitChance) {
        if (eTier === 1) {
          this.particles.push({
            x: ship.x - 33,
            y: ship.y + (Math.random() - 0.5) * 3,
            vx: -(54 + Math.random() * 20),
            vy: (Math.random() - 0.5) * 5,
            life: 0.32 + Math.random() * 0.28,
            maxLife: 0.6,
            color: Math.random() < 0.5 ? '#f59e0b' : '#fde047',
          });
        } else if (eTier === 2) {
          // Crisp dual thruster trails
          for (const ey of [-6, 6]) {
            this.particles.push({
              x: ship.x - 36,
              y: ship.y + ey + (Math.random() - 0.5) * 1.6,
              vx: -(82 + Math.random() * 22),
              vy: (Math.random() - 0.5) * 3,
              life: 0.36 + Math.random() * 0.26,
              maxLife: 0.62,
              color: Math.random() < 0.35 ? '#e0f2fe' : '#38bdf8',
            });
          }
        } else {
          const plumeColor =
            eTier === 3
              ? '#22d3ee'
              : Math.random() < 0.38
                ? '#f0abfc'
                : '#38bdf8';
          const yOffsets = eTier === 3 ? [-9, -1, 1, 9] : [-12, -3, 3, 12];
          const chosenY = yOffsets[Math.floor(Math.random() * yOffsets.length)];
          this.particles.push({
            x: ship.x - 36 - eTier * 2,
            y: ship.y + chosenY + (Math.random() - 0.5) * 2,
            vx: -(72 + eTier * 22 + Math.random() * 22),
            vy: (Math.random() - 0.5) * 5,
            life: 0.38 + Math.random() * 0.32,
            maxLife: 0.7,
            color: plumeColor,
          });
        }
      }

      // Update particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      // Update orbital Drone Fabricators
      const visibleDrones = Math.min(6, Math.max(0, this.shipState.droneFabricators));
      for (let i = 0; i < visibleDrones; i++) {
        const d = this.drones[i];
        d.angle += d.speed * dt;
        if (Math.random() < dt * 0.9) {
          const dx = ship.x + Math.cos(d.angle) * d.rx;
          const dy = ship.y + Math.sin(d.angle) * d.ry;
          this.particles.push({
            x: dx,
            y: dy,
            vx: -10 + (Math.random() - 0.5) * 14,
            vy: (Math.random() - 0.5) * 14,
            life: 0.22,
            maxLife: 0.22,
            color: '#fef08a',
          });
        }
      }

      // Update scan rings
      for (let i = this.scanRings.length - 1; i >= 0; i--) {
        const ring = this.scanRings[i];
        ring.r += ring.speed * dt;
        ring.alpha = Math.max(0, 1 - ring.r / ring.maxR);
        if (ring.r >= ring.maxR) this.scanRings.splice(i, 1);
      }

      // Update hangar bay launch/docking flashes
      for (let i = this.hangarFlashes.length - 1; i >= 0; i--) {
        const f = this.hangarFlashes[i];
        f.life -= dt;
        if (f.life <= 0) this.hangarFlashes.splice(i, 1);
      }

      // Update departing launched mission squadrons (quick bay exit -> warp/thrust off-screen)
      for (let i = this.launchedCraft.length - 1; i >= 0; i--) {
        const c = this.launchedCraft[i];
        c.age += dt;
        if (c.age < 0) {
          // Stay tucked inside hangar bay until staggered release
          c.x = ship.x + c.bayOx;
          c.y = ship.y + c.bayOy;
          continue;
        }
        if (!c.bayFlashed) {
          c.bayFlashed = true;
          this.hangarFlashes.push({
            ox: c.bayOx,
            oy: c.bayOy,
            life: 0.34,
            maxLife: 0.34,
            color: c.category === 'ground' ? '#fbbf24' : '#38bdf8',
          });
        }
        if (c.age > 0.34) {
          // Align onto outbound heading and ignite high-thrust warp burn off-screen
          c.vy *= Math.pow(0.06, dt);
          c.vx = Math.min(360, c.vx + 275 * dt);
        } else {
          c.vx += 45 * dt;
        }
        c.x += c.vx * dt;
        c.y += c.vy * dt;

        // Crisp warp-ignition burst once craft clears the hull and kicks into high thrust
        if (c.vx > 135 && !c.warpBurstDone) {
          c.warpBurstDone = true;
          for (let s = 0; s < 5; s++) {
            this.particles.push({
              x: c.x - 4,
              y: c.y + (Math.random() - 0.5) * 3,
              vx: -(60 + Math.random() * 55),
              vy: (Math.random() - 0.5) * 20,
              life: 0.22 + Math.random() * 0.1,
              maxLife: 0.32,
              color: s === 0 ? '#ffffff' : c.category === 'ground' ? '#fde047' : '#38bdf8',
            });
          }
        }

        // Bright thruster trail for departing craft
        if (Math.random() < dt * (c.vx > 135 ? 36 : 20)) {
          this.particles.push({
            x: c.x - 4,
            y: c.y + (Math.random() - 0.5) * 1.5,
            vx: -(34 + c.vx * 0.16),
            vy: (Math.random() - 0.5) * 5,
            life: c.vx > 135 ? 0.24 : 0.18,
            maxLife: 0.24,
            color:
              c.vx > 160 && Math.random() < 0.35
                ? '#ffffff'
                : c.category === 'ground'
                  ? '#fde047'
                  : '#7dd3fc',
          });
        }

        if (c.age >= c.life || c.x > this.bufW + 34) {
          this.launchedCraft.splice(i, 1);
        }
      }

      // Update returning / docking mission squadrons
      for (let i = this.returningCraft.length - 1; i >= 0; i--) {
        const c = this.returningCraft[i];
        if (c.delay > 0) {
          c.delay -= dt;
          continue;
        }
        c.t += dt / c.duration;
        const p = Math.min(1, c.t);
        // Smooth ease-out landing curve into the mothership's current hangar bay
        const ease = 1 - Math.pow(1 - p, 2.4);
        const destX = ship.x + c.bayOx;
        const destY = ship.y + c.bayOy;
        // Approach slightly behind/outside bay before tucking smoothly into bay slot
        const arcY = Math.sin(p * Math.PI) * c.dirY * 14;
        c.x = c.startX + (destX - c.startX) * ease;
        c.y = c.startY + (destY - c.startY) * ease + arcY;

        if (p > 0.55 && p < 0.94 && Math.random() < dt * 12) {
          // Tiny retro-thruster braking spark
          this.particles.push({
            x: c.x - 3,
            y: c.y,
            vx: -14,
            vy: (Math.random() - 0.5) * 5,
            life: 0.16,
            maxLife: 0.16,
            color: '#34d399',
          });
        }

        if (p >= 1) {
          this.hangarFlashes.push({
            ox: c.bayOx,
            oy: c.bayOy,
            life: 0.5,
            maxLife: 0.5,
            color: '#34d399',
          });
          this.returningCraft.splice(i, 1);
        }
      }

      // Update cosmetic zero-damage background skirmish events & scrambled defense fighters
      this._updateSkirmish(dt, ship);
      this._updateEscorts(dt, ship);

      // Occasional distant shooting streak in starfield
      if (this.currentEnv === 'starfield' && Math.random() < dt * 0.22) {
        this.shootingStars.push({
          x: this.bufW * (0.55 + Math.random() * 0.45),
          y: this.bufH * (0.06 + Math.random() * 0.55),
          vx: -(160 + Math.random() * 90),
          vy: 28 + Math.random() * 25,
          life: 0.45,
        });
      }
      for (let i = this.shootingStars.length - 1; i >= 0; i--) {
        const st = this.shootingStars[i];
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.life -= dt;
        if (st.life <= 0) this.shootingStars.splice(i, 1);
      }
    }

    /**
     * Keep airborne scrambled fighters consistent if ready fighter count drops mid-skirmish
     * (e.g., player dispatches fighters on a Space Operation during an active raid).
     * Never spawns idle hovering escorts during peaceful drift.
     */
    _reconcileAirborneEscorts() {
      if (this.escorts.length === 0) return;
      const readyCount = this._getReadyFighterCount();
      let activeCount = this.getActiveEscortCount();
      if (activeCount <= readyCount) return;

      for (let i = this.escorts.length - 1; i >= 0 && activeCount > readyCount; i--) {
        const es = this.escorts[i];
        if (es.state === 'launching' && es.launchDelay > 0) {
          // Still inside hangar bay; cancel launch cleanly
          this.escorts.splice(i, 1);
          activeCount--;
        } else if (es.state === 'launching' || es.state === 'intercept' || es.state === 'strafe') {
          es.state = 'docking';
          es.stateTimer = 0;
          es.targetEnemy = null;
          activeCount--;
        }
      }
    }

    /**
     * Dynamic Scramble Sequence: launch 2-4 ready docked fighters from the mothership's
     * hangar bays when raiders enter the sector (or 0 if all fighters are out on missions).
     */
    _scrambleEscortsForSkirmish() {
      if (!this.skirmish) return 0;
      const aliveEnemies = this.skirmish.enemies.filter((e) => !e.destroyed);
      if (aliveEnemies.length === 0) return 0;

      const readyCount = this._getReadyFighterCount();
      if (readyCount <= 0) {
        // 0 Ready => turrets only; let any fighters still docking finish returning to bay
        for (const es of this.escorts) {
          es.state = 'docking';
          es.targetEnemy = null;
        }
        return 0;
      }

      const desired =
        readyCount === 1
          ? 1
          : Math.min(
              readyCount,
              Math.max(
                MIN_SCRAMBLE_FIGHTERS,
                Math.min(MAX_SCRAMBLE_FIGHTERS, aliveEnemies.length)
              )
            );

      const ship = this._getShipCenter();
      const bays = this._getHangarBayOffsets();
      const readyTypes = Array.isArray(this.shipState.readyFighterTypes)
        ? this.shipState.readyFighterTypes
        : [];
      const fallbackVariants = ['lightFighter', 'reconDrone', 'heavyBomber', 'lightFighter'];

      let scrambled = 0;

      // Re-engage any already airborne fighters (e.g. if a new skirmish starts while fighters are docking)
      for (let i = 0; i < this.escorts.length; i++) {
        const es = this.escorts[i];
        if (scrambled < desired) {
          es.state = es.state === 'launching' ? 'launching' : 'intercept';
          es.stateTimer = 0;
          es.targetEnemy = aliveEnemies[scrambled % aliveEnemies.length];
          es.strafeDir = scrambled % 2 === 0 ? -1 : 1;
          es.strafeAngle = es.strafeDir > 0 ? -Math.PI * 0.65 : Math.PI * 0.65;
          es.fireCooldown = 0.45 + scrambled * 0.18;
          scrambled++;
        } else {
          es.state = 'docking';
          es.stateTimer = 0;
          es.targetEnemy = null;
        }
      }

      // Launch remaining fighters directly out of the mothership's hangar bays
      let launchedFromBay = 0;
      while (scrambled < desired) {
        const idx = scrambled;
        const bay = bays[idx % bays.length];
        const variant = readyTypes[idx] || fallbackVariants[idx % fallbackVariants.length];

        this.escorts.push({
          slotIndex: idx,
          variant,
          state: 'launching',
          launchDelay: launchedFromBay * 0.16,
          launchFlashed: false,
          launchDuration: 0.36,
          bayIndex: idx % bays.length,
          x: ship.x + bay.ox,
          y: ship.y + bay.oy,
          vx: 0,
          vy: 0,
          facing: 1,
          targetEnemy: aliveEnemies[idx % aliveEnemies.length],
          stateTimer: 0,
          strafeAngle: (idx % 2 === 0 ? 1 : -1) * Math.PI * 0.65 + idx * 0.5,
          strafeDir: idx % 2 === 0 ? -1 : 1,
          strafeRadiusX: 18 + (idx % 3) * 4,
          strafeRadiusY: 16 + ((idx + 1) % 3) * 4,
          fireCooldown: 0.48 + idx * 0.16,
        });

        scrambled++;
        launchedFromBay++;
      }

      if (launchedFromBay > 0 && this.sound && typeof this.sound.playScramble === 'function') {
        this.sound.playScramble();
      }

      return scrambled;
    }

    _spawnExplosion(x, y, heavy = false) {
      this.explosions.push({
        x,
        y,
        radius: 2,
        maxRadius: heavy ? 18 : 11,
        life: heavy ? 0.54 : 0.38,
        maxLife: heavy ? 0.54 : 0.38,
        heavy,
      });

      const count = heavy ? 24 : 14;
      const colors = ['#ffffff', '#fef08a', '#fb923c', '#ef4444', '#94a3b8'];
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const speed = (heavy ? 24 : 18) + Math.random() * (heavy ? 54 : 38);
        const life = (heavy ? 0.35 : 0.26) + Math.random() * 0.28;
        this.particles.push({
          x: x + (Math.random() - 0.5) * 3,
          y: y + (Math.random() - 0.5) * 3,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life,
          maxLife: life,
          color: colors[i % colors.length],
        });
      }
    }

    _updateEscorts(dt, ship) {
      if (this.escorts.length === 0) return;

      const sk = this.skirmish;
      const combatActive = Boolean(sk && (sk.phase === 'approach' || sk.phase === 'engage'));
      const aliveEnemies = combatActive ? sk.enemies.filter((e) => !e.destroyed) : [];
      const bays = this._getHangarBayOffsets();

      for (let i = this.escorts.length - 1; i >= 0; i--) {
        const es = this.escorts[i];
        const bay = bays[(es.bayIndex ?? es.slotIndex) % bays.length];

        // 1. Emerging from mothership hangar bay
        if (es.state === 'launching') {
          if (!combatActive || aliveEnemies.length === 0) {
            if (es.launchDelay > 0) {
              this.escorts.splice(i, 1);
            } else {
              es.state = 'docking';
              es.stateTimer = 0;
              es.targetEnemy = null;
            }
            continue;
          }

          if (es.launchDelay > 0) {
            es.launchDelay -= dt;
            es.x = ship.x + bay.ox;
            es.y = ship.y + bay.oy;
            continue;
          }

          if (!es.launchFlashed) {
            es.launchFlashed = true;
            es.x = ship.x + bay.ox;
            es.y = ship.y + bay.oy;
            es.vx = 44;
            es.vy = bay.dirY * (44 + (es.slotIndex % 2) * 14);
            es.facing = 1;
            this.hangarFlashes.push({
              ox: bay.ox,
              oy: bay.oy,
              life: 0.42,
              maxLife: 0.42,
              color: '#38bdf8',
            });
          }

          es.stateTimer += dt;
          es.vx += 105 * dt;
          es.vy *= Math.pow(0.45, dt);
          es.x += es.vx * dt;
          es.y += es.vy * dt;
          es.facing = 1;

          if (Math.random() < dt * 24) {
            this.particles.push({
              x: es.x - 4,
              y: es.y,
              vx: -es.vx * 0.3 - 18,
              vy: (Math.random() - 0.5) * 8,
              life: 0.2,
              maxLife: 0.2,
              color: Math.random() < 0.5 ? '#38bdf8' : '#2dd4bf',
            });
          }

          if (es.stateTimer >= es.launchDuration) {
            es.state = 'intercept';
            es.stateTimer = 0;
          }
          continue;
        }

        // 2. Intercepting & executing dogfight strafing runs against raiders
        if (es.state === 'intercept' || es.state === 'strafe') {
          es.stateTimer += dt;
          if (!combatActive || aliveEnemies.length === 0) {
            es.state = 'docking';
            es.stateTimer = 0;
            es.targetEnemy = null;
          } else {
            // Re-acquire nearest living raider if assigned target exploded or skirmish reset
            if (!es.targetEnemy || es.targetEnemy.destroyed || !aliveEnemies.includes(es.targetEnemy)) {
              let best = aliveEnemies[0];
              let bestDist = Infinity;
              for (const candidate of aliveEnemies) {
                const d = Math.hypot(candidate.x - es.x, candidate.y - es.y);
                if (d < bestDist) {
                  bestDist = d;
                  best = candidate;
                }
              }
              es.targetEnemy = best;
            }

            const target = es.targetEnemy;
            if (es.state === 'intercept') {
              const tx = Math.max(ship.x + 30, Math.min(this.bufW - 18, target.x - 20));
              const ty = Math.max(16, Math.min(this.bufH - 16, target.y + es.strafeDir * 14));
              const dx = tx - es.x;
              const dy = ty - es.y;
              const dist = Math.hypot(dx, dy) || 1;
              const desiredSpeed = 140;
              const steer = Math.min(1, dt * 6.2);
              es.vx += ((dx / dist) * desiredSpeed - es.vx) * steer;
              es.vy += ((dy / dist) * desiredSpeed - es.vy) * steer;
              es.x += es.vx * dt;
              es.y += es.vy * dt;
              es.facing = es.vx < -10 ? -1 : 1;

              if (Math.random() < dt * 22) {
                this.particles.push({
                  x: es.x - es.facing * 4,
                  y: es.y,
                  vx: -es.vx * 0.28 - 16,
                  vy: (Math.random() - 0.5) * 8,
                  life: 0.22,
                  maxLife: 0.22,
                  color: Math.random() < 0.5 ? '#2dd4bf' : '#67e8f9',
                });
              }

              if (dist < 28 || (sk.phase === 'engage' && es.stateTimer > 1.15)) {
                es.state = 'strafe';
                es.stateTimer = 0;
              }
            } else {
              // Active dogfight strafing sweeps around the raider squadron
              es.strafeAngle += es.strafeDir * (2.5 + (es.slotIndex % 3) * 0.35) * dt;
              const tx = Math.max(
                ship.x + 28,
                Math.min(
                  this.bufW - 14,
                  target.x - 12 + Math.cos(es.strafeAngle) * es.strafeRadiusX
                )
              );
              const ty = Math.max(
                16,
                Math.min(
                  this.bufH - 16,
                  target.y + Math.sin(es.strafeAngle * 1.45) * es.strafeRadiusY
                )
              );
              const dx = tx - es.x;
              const dy = ty - es.y;
              const dist = Math.hypot(dx, dy) || 1;
              const desiredSpeed = Math.min(138, Math.max(54, dist * 3.6));
              const steer = Math.min(1, dt * 6.8);
              es.vx += ((dx / dist) * desiredSpeed - es.vx) * steer;
              es.vy += ((dy / dist) * desiredSpeed - es.vy) * steer;
              es.x += es.vx * dt;
              es.y += es.vy * dt;
              es.facing = target.x >= es.x - 4 ? 1 : es.vx < -12 ? -1 : 1;

              if (Math.random() < dt * 15) {
                this.particles.push({
                  x: es.x - es.facing * 4,
                  y: es.y,
                  vx: -es.vx * 0.24 - 12,
                  vy: (Math.random() - 0.5) * 6,
                  life: 0.18,
                  maxLife: 0.18,
                  color: Math.random() < 0.5 ? '#34d399' : '#67e8f9',
                });
              }
            }

            // Fire distinct cyan/green point-defense laser bolts while intercepting & strafing
            const distToEnemy = Math.hypot(target.x - es.x, target.y - es.y);
            if (target.x < this.bufW - 4 && distToEnemy < 145) {
              es.fireCooldown -= dt;
              if (es.fireCooldown <= 0) {
                es.fireCooldown = 0.58 + Math.random() * 0.42;
                const aimX = target.x + (Math.random() - 0.5) * 7;
                const aimY = target.y + (Math.random() - 0.5) * 7;
                const ldx = aimX - es.x;
                const ldy = aimY - es.y;
                const ldist = Math.hypot(ldx, ldy) || 1;
                const boltSpeed = 235;
                const originX = es.x + (ldx >= 0 ? 3 : -3);
                const originY = es.y;

                this.lasers.push({
                  x: originX,
                  y: originY,
                  vx: (ldx / ldist) * boltSpeed,
                  vy: (ldy / ldist) * boltSpeed,
                  hostile: false,
                  source: 'escort',
                  heavy: es.variant === 'heavyBomber',
                  color: Math.random() < 0.5 ? '#2dd4bf' : '#34d399',
                  coreColor: '#ecfdf5',
                  life: 1.05,
                });
                this.muzzleFlashes.push({ x: originX, y: originY, life: 0.085, color: '#6ee7b7' });
                if (this.sound) {
                  this.sound.playLaser('escort');
                }
              }
            }
            continue;
          }
        }

        // 3. Turning back and docking cleanly into the mothership's hangar bay
        if (es.state === 'docking') {
          es.stateTimer += dt;
          const bayX = ship.x + bay.ox;
          const bayY = ship.y + bay.oy;
          const distToBay = Math.hypot(bayX - es.x, bayY - es.y);

          if (distToBay < 4.5 || es.stateTimer > 6.5) {
            this.hangarFlashes.push({
              ox: bay.ox,
              oy: bay.oy,
              life: 0.48,
              maxLife: 0.48,
              color: '#34d399',
            });
            this.escorts.splice(i, 1);
            continue;
          }

          // Curve smoothly outside the hull onto bay approach corridor before tucking into the bay
          const useApproachCorridor = distToBay > 24 && es.stateTimer < 2.2;
          const destX = useApproachCorridor ? bayX + 12 : bayX;
          const destY = useApproachCorridor ? bayY + bay.dirY * 14 : bayY;
          const dx = destX - es.x;
          const dy = destY - es.y;
          const dist = Math.hypot(dx, dy) || 1;
          const speed = Math.min(116, Math.max(36, distToBay * 2.8));
          const steer = Math.min(1, dt * 6.2);
          es.vx += ((dx / dist) * speed - es.vx) * steer;
          es.vy += ((dy / dist) * speed - es.vy) * steer;
          es.x += es.vx * dt;
          es.y += es.vy * dt;
          es.facing = es.vx < -6 ? -1 : 1;

          if (Math.random() < dt * (distToBay < 28 ? 14 : 9)) {
            this.particles.push({
              x: es.x - es.facing * 4,
              y: es.y,
              vx: -es.vx * 0.22,
              vy: (Math.random() - 0.5) * 5,
              life: 0.16,
              maxLife: 0.16,
              color: distToBay < 28 ? '#34d399' : '#67e8f9',
            });
          }
        }
      }
    }

    _updateSkirmish(dt, ship) {
      // Update laser bolts
      for (let i = this.lasers.length - 1; i >= 0; i--) {
        const b = this.lasers[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;

        // Check cosmetic non-lethal hit against mothership perimeter shield
        if (b.hostile) {
          const dx = b.x - (ship.x + 12);
          const dy = b.y - ship.y;
          if (Math.abs(dx) < 28 && Math.abs(dy) < 16) {
            // Purely cosmetic deflection ripple — zero damage!
            this.shieldGlints.push({
              x: b.x,
              y: b.y,
              life: 0.28,
              maxLife: 0.28,
              color: this.shipState.armorTier >= 3 ? '#38bdf8' : '#7dd3fc',
            });
            for (let s = 0; s < 3; s++) {
              this.particles.push({
                x: b.x,
                y: b.y,
                vx: 18 + Math.random() * 26,
                vy: (Math.random() - 0.5) * 32,
                life: 0.22,
                maxLife: 0.22,
                color: s === 0 ? '#ffffff' : '#38bdf8',
              });
            }
            this.lasers.splice(i, 1);
            continue;
          }
        } else if (this.skirmish) {
          // Check friendly PD bolt (mothership or scrambled fighter) hitting enemy craft
          let hitEnemy = false;
          for (const e of this.skirmish.enemies) {
            if (e.destroyed) continue;
            const hitR = e.kind === 'frigate' ? 14 : 7;
            if (Math.hypot(b.x - e.x, b.y - e.y) < hitR) {
              e.hitFlash = 0.14;
              for (let s = 0; s < 4; s++) {
                this.particles.push({
                  x: b.x,
                  y: b.y,
                  vx: -14 + (Math.random() - 0.5) * 34,
                  vy: (Math.random() - 0.5) * 34,
                  life: 0.25,
                  maxLife: 0.25,
                  color:
                    b.source === 'escort'
                      ? s % 2 === 0
                        ? '#a7f3d0'
                        : '#2dd4bf'
                      : s % 2 === 0
                        ? '#fef08a'
                        : '#f97316',
                });
              }

              // Cosmetic raider defeat check during active engagement
              if (this.skirmish.phase === 'engage') {
                e.hp = (e.hp || 1) - (b.heavy ? 2 : 1);
                if (e.hp <= 0) {
                  e.destroyed = true;
                  this._spawnExplosion(e.x, e.y, e.kind === 'frigate');
                  if (this.sound) {
                    this.sound.playExplosion(e.kind === 'frigate' ? 'heavy' : 'normal');
                  }
                }
              }

              hitEnemy = true;
              break;
            }
          }
          if (hitEnemy) {
            this.lasers.splice(i, 1);
            continue;
          }
        }

        if (b.life <= 0 || b.x < -20 || b.x > this.bufW + 20 || b.y < -20 || b.y > this.bufH + 20) {
          this.lasers.splice(i, 1);
        }
      }

      // Update shield glints, muzzle flashes & raider explosion rings
      for (let i = this.shieldGlints.length - 1; i >= 0; i--) {
        this.shieldGlints[i].life -= dt;
        if (this.shieldGlints[i].life <= 0) this.shieldGlints.splice(i, 1);
      }
      for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
        this.muzzleFlashes[i].life -= dt;
        if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
      }
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const ex = this.explosions[i];
        ex.life -= dt;
        const progress = 1 - Math.max(0, ex.life / ex.maxLife);
        ex.radius = 2 + progress * ex.maxRadius;
        if (ex.life <= 0) this.explosions.splice(i, 1);
      }

      // Spawn periodic ambient skirmish when idle (every 90-150 seconds)
      if (!this.skirmish) {
        this.pdTarget = null;
        this.nextSkirmishTimer -= dt;
        if (this.nextSkirmishTimer <= 0) {
          this.triggerSkirmish();
        }
        return;
      }

      const sk = this.skirmish;
      sk.timer += dt;

      const aliveEnemies = sk.enemies.filter((e) => !e.destroyed);
      if (aliveEnemies.length === 0) {
        this.pdTarget = null;
        this.skirmish = null;
        return;
      }

      if (sk.phase === 'approach' && sk.timer >= SKIRMISH_APPROACH_SEC) {
        sk.phase = 'engage';
        sk.timer = 0;
      } else if (sk.phase === 'engage' && sk.timer >= sk.engageDuration) {
        sk.phase = 'retreat';
        sk.timer = 0;
        this.pdTarget = null;
        if (this.sound) {
          this.sound.playExplosion('dispersal');
        }
        // Brief crimson warp-out burst on surviving raiders breaking off engagement
        for (const e of aliveEnemies) {
          for (let s = 0; s < 5; s++) {
            this.particles.push({
              x: e.x + 4,
              y: e.y + (Math.random() - 0.5) * 4,
              vx: -(30 + Math.random() * 40),
              vy: (Math.random() - 0.5) * 18,
              life: 0.24,
              maxLife: 0.24,
              color: s === 0 ? '#fef08a' : '#fb7185',
            });
          }
        }
      }

      // Track nearest living raider with mothership hull point-defense cannons
      if (sk.phase === 'approach' || sk.phase === 'engage') {
        let closest = aliveEnemies[0];
        let closestDist = Infinity;
        for (const e of aliveEnemies) {
          const d = Math.hypot(e.x - ship.x, e.y - ship.y);
          if (d < closestDist) {
            closestDist = d;
            closest = e;
          }
        }
        this.pdTarget = { x: closest.x, y: closest.y };
      } else {
        this.pdTarget = null;
      }

      // Move enemies along sweeping strafing runs and fire cosmetic laser exchanges
      let anyOnScreen = false;
      const minX = ship.x + 44;
      const maxX = this.bufW - 16;
      for (const e of aliveEnemies) {
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

        if (sk.phase === 'approach') {
          const lerpRate = e.kind === 'frigate' ? 1.65 : 2.5;
          e.x += (e.targetX - e.x) * Math.min(1, dt * lerpRate);
          e.y += (e.targetY - e.y) * Math.min(1, dt * lerpRate);
          anyOnScreen = true;
        } else if (sk.phase === 'engage') {
          const fx = e.freqX || (e.kind === 'frigate' ? 0.72 : 1.35);
          const fy = e.freqY || (e.kind === 'frigate' ? 0.92 : 1.75);
          const sweepX =
            Math.sin(this.time * fx + e.phase) * e.ampX +
            Math.cos(this.time * fx * 0.5 + e.phase) * (e.ampX * 0.35);
          const sweepY =
            Math.cos(this.time * fy + e.phase) * e.ampY +
            Math.sin(this.time * fy * 0.6 + e.phase) * (e.ampY * 0.28);
          const desiredX = Math.max(minX, Math.min(maxX, e.targetX + sweepX));
          const desiredY = Math.max(18, Math.min(this.bufH - 18, e.targetY + sweepY));
          e.x += (desiredX - e.x) * Math.min(1, dt * 3.4);
          e.y += (desiredY - e.y) * Math.min(1, dt * 3.4);
          anyOnScreen = true;

          // Enemy cosmetic fire
          e.fireCooldown -= dt;
          if (e.fireCooldown <= 0) {
            e.fireCooldown =
              e.kind === 'frigate' ? 1.1 + Math.random() * 0.5 : 1.15 + Math.random() * 0.95;
            const aimX = ship.x + 10 + (Math.random() - 0.5) * 20;
            const aimY = ship.y + (Math.random() - 0.5) * 18;
            const dx = aimX - e.x;
            const dy = aimY - e.y;
            const dist = Math.hypot(dx, dy) || 1;
            const speed = e.kind === 'frigate' ? 155 : 175;
            const originX = e.kind === 'frigate' ? e.x - 13 : e.x - 5;

            this.lasers.push({
              x: originX,
              y: e.y + (e.kind === 'frigate' ? (Math.random() < 0.5 ? -3 : 3) : 0),
              vx: (dx / dist) * speed,
              vy: (dy / dist) * speed,
              hostile: true,
              heavy: e.kind === 'frigate',
              color: e.kind === 'frigate' ? '#fb7185' : '#ef4444',
              coreColor: '#fef08a',
              life: 1.5,
            });
            this.muzzleFlashes.push({ x: originX, y: e.y, life: 0.1, color: '#fca5a5' });
          }

          // Light cosmetic smoke on damaged frigate
          const damagedFrigate =
            e.kind === 'frigate' &&
            (sk.timer > sk.engageDuration * 0.55 || (e.maxHp && e.hp < e.maxHp * 0.55));
          if (damagedFrigate) {
            e.smokeTimer += dt;
            if (e.smokeTimer > 0.16) {
              e.smokeTimer = 0;
              this.particles.push({
                x: e.x + (Math.random() - 0.5) * 8,
                y: e.y - 3,
                vx: -12,
                vy: -8 - Math.random() * 8,
                life: 0.45,
                maxLife: 0.45,
                color: Math.random() < 0.4 ? '#f97316' : '#64748b',
              });
            }
          }
        } else {
          // Surviving raiders warp/thrust off-screen right
          const retreatSpeed = e.retreatVx || (e.kind === 'frigate' ? 96 : 155);
          e.x += retreatSpeed * dt;
          e.y += e.retreatVy * dt;
          if (Math.random() < dt * 18) {
            this.particles.push({
              x: e.x - 4,
              y: e.y,
              vx: -42,
              vy: (Math.random() - 0.5) * 8,
              life: 0.18,
              maxLife: 0.18,
              color: Math.random() < 0.45 ? '#fef08a' : '#f97316',
            });
          }
          if (e.x < this.bufW + 48 && e.y > -32 && e.y < this.bufH + 32) {
            anyOnScreen = true;
          }
        }
      }

      // Mothership automated hull point-defense cannon fire during engagement
      if (sk.phase === 'engage' && aliveEnemies.length > 0) {
        sk.mothershipFireCd -= dt;
        if (sk.mothershipFireCd <= 0) {
          const fireRate = Math.max(0.38, 0.62 - this.shipState.armorTier * 0.05);
          sk.mothershipFireCd = fireRate + Math.random() * 0.24;
          const target = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
          this.pdTarget = { x: target.x, y: target.y };
          const mountY = target.y < ship.y ? -7 : target.y > ship.y ? 7 : Math.random() < 0.5 ? -7 : 7;
          const originX = ship.x + 18;
          const originY = ship.y + mountY;
          const dx = target.x - originX + (Math.random() - 0.5) * 10;
          const dy = target.y - originY + (Math.random() - 0.5) * 10;
          const dist = Math.hypot(dx, dy) || 1;
          const speed = 215;
          const heavy = this.shipState.armorTier >= 3 && Math.random() < 0.35;

          this.lasers.push({
            x: originX,
            y: originY,
            vx: (dx / dist) * speed,
            vy: (dy / dist) * speed,
            hostile: false,
            source: 'mothership',
            heavy,
            color: '#38bdf8',
            coreColor: '#ffffff',
            life: 1.4,
          });
          this.muzzleFlashes.push({ x: originX, y: originY, life: 0.1, color: '#bae6fd' });
          if (this.sound) {
            this.sound.playLaser(heavy ? 'mothership_heavy' : 'mothership');
          }
        }
      }

      if (sk.phase === 'retreat' && !anyOnScreen) {
        this.pdTarget = null;
        this.skirmish = null;
      }
    }

    _envWeight(envId) {
      if (this.currentEnv === envId && !this.prevEnv) return 1;
      if (this.currentEnv === envId) return this.envTransition;
      if (this.prevEnv === envId) return 1 - this.envTransition;
      return 0;
    }

    render() {
      const ctx = this.ctx;
      const W = this.bufW;
      const H = this.bufH;

      // 1. Deep-space backdrop
      ctx.fillStyle = '#050811';
      ctx.fillRect(0, 0, W, H);

      const nebW = this._envWeight('nebula');
      const galW = this._envWeight('galaxies');
      const astW = this._envWeight('asteroids');

      if (nebW > 0.01) {
        ctx.save();
        ctx.globalAlpha = nebW * 0.28;
        ctx.fillStyle = '#18092e';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      if (galW > 0.01) {
        ctx.save();
        ctx.globalAlpha = galW * 0.22;
        ctx.fillStyle = '#09142b';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      if (astW > 0.01) {
        ctx.save();
        ctx.globalAlpha = astW * 0.18;
        ctx.fillStyle = '#111722';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      // 2. Far parallax starfield
      const eTier = this.shipState.engineTier;
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        const sx = Math.round(s.nx * W);
        const sy = Math.round(s.ny * H);
        if (s.twinkle) {
          const pulse = Math.sin(this.time * 4.5 + s.phase);
          if (pulse < -0.55) continue;
        }
        ctx.fillStyle = s.color;
        const streakLen = eTier >= 4 && s.speed > 26 ? 3 : eTier >= 3 && s.speed > 45 ? 2 : 1;
        ctx.fillRect(sx, sy, streakLen, 1);
      }

      // Shooting stars
      for (let i = 0; i < this.shootingStars.length; i++) {
        const st = this.shootingStars[i];
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(Math.round(st.x), Math.round(st.y), 2, 1);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(Math.round(st.x + 2), Math.round(st.y - 1), 3, 1);
      }

      // 3. Distant Galaxies layer
      if (galW > 0.02) {
        ctx.save();
        ctx.globalAlpha = galW;
        for (let i = 0; i < this.galaxies.length; i++) {
          const g = this.galaxies[i];
          const gx = Math.round(g.nx * W - g.stamp.width / 2);
          const gy = Math.round(g.ny * H - g.stamp.height / 2);
          ctx.drawImage(g.stamp, gx, gy);
        }
        ctx.restore();
      }

      // 4. Amethyst Purple Nebula clouds
      if (nebW > 0.02) {
        for (let i = 0; i < this.nebulaClouds.length; i++) {
          const n = this.nebulaClouds[i];
          ctx.save();
          ctx.globalAlpha = nebW * n.alpha;
          const nx = Math.round(n.nx * W - n.stamp.width / 2);
          const ny = Math.round(n.ny * H - n.stamp.height / 2);
          ctx.drawImage(n.stamp, nx, ny);
          ctx.restore();
        }
      }

      // 5. Far Asteroid Belt silhouettes
      if (astW > 0.02) {
        ctx.save();
        ctx.globalAlpha = astW;
        for (let i = 0; i < this.asteroids.length; i++) {
          const a = this.asteroids[i];
          if (a.depth !== 0) continue;
          ctx.drawImage(a.stamp, Math.round(a.nx * W), Math.round(a.ny * H));
        }
        ctx.restore();
      }

      // 6. Back orbital Drone Fabricators
      const ship = this._getShipCenter();
      this._renderDrones(ctx, ship, true);

      // 7. Exhaust & spark particles
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
        ctx.restore();
      }

      // 8. Centered Modular Mothership Sprite
      this._renderMothership(ctx, ship.x, ship.y);

      // 8b. Hangar Bay launch / docking flashes
      for (let i = 0; i < this.hangarFlashes.length; i++) {
        const f = this.hangarFlashes[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, (f.life / f.maxLife) * 0.85);
        ctx.fillStyle = f.color;
        ctx.fillRect(ship.x + f.ox - 5, ship.y + f.oy - 1, 12, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ship.x + f.ox - 2, ship.y + f.oy, 6, 1);
        ctx.restore();
      }

      // 9. Launched & Returning mission squadrons
      for (let i = 0; i < this.launchedCraft.length; i++) {
        const c = this.launchedCraft[i];
        if (c.age < 0) continue;
        const cx = Math.round(c.x);
        const cy = Math.round(c.y);
        if (c.vx > 125) {
          const streakLen = Math.min(18, Math.round((c.vx - 110) / 14));
          ctx.fillStyle = c.category === 'ground' ? '#f59e0b' : '#0ea5e9';
          ctx.fillRect(cx - 4 - streakLen, cy, streakLen, 1);
          ctx.fillStyle = c.category === 'ground' ? '#fef08a' : '#e0f2fe';
          ctx.fillRect(cx - 4 - Math.ceil(streakLen * 0.5), cy, Math.ceil(streakLen * 0.5), 1);
        }
        this._renderMicroCraft(ctx, cx, cy, c.variant, 1);
      }
      for (let i = 0; i < this.returningCraft.length; i++) {
        const c = this.returningCraft[i];
        if (c.delay > 0) continue;
        this._renderMicroCraft(ctx, Math.round(c.x), Math.round(c.y), c.variant, -1);
      }

      // 9b. Scrambled & Docking Defense Fighters (docked & hidden during peaceful drift)
      this._renderEscorts(ctx);

      // 9c. Cosmetic Skirmish Enemy Craft, Lasers, Explosions & Deflection Glints
      this._renderSkirmish(ctx);

      // 10. Front orbital Drone Fabricators
      this._renderDrones(ctx, ship, false);

      // 11. Interactive radar scan rings
      for (let i = 0; i < this.scanRings.length; i++) {
        const ring = this.scanRings[i];
        ctx.save();
        ctx.globalAlpha = ring.alpha * 0.75;
        this._drawPixelCircle(ctx, Math.round(ring.x), Math.round(ring.y), Math.round(ring.r), '#38bdf8');
        ctx.restore();
      }

      // 12. Foreground Asteroid Belt chunks
      if (astW > 0.02) {
        ctx.save();
        ctx.globalAlpha = astW;
        for (let i = 0; i < this.asteroids.length; i++) {
          const a = this.asteroids[i];
          if (a.depth !== 1) continue;
          ctx.drawImage(a.stamp, Math.round(a.nx * W), Math.round(a.ny * H));
        }
        ctx.restore();
      }

      this._blitToDisplay();
    }

    _renderSkirmish(ctx) {
      // Laser bolts (rendered along velocity vector so angled escort strafing shots stay crisp)
      for (let i = 0; i < this.lasers.length; i++) {
        const b = this.lasers[i];
        const speed = Math.hypot(b.vx, b.vy) || 1;
        const ux = b.vx / speed;
        const uy = b.vy / speed;
        const len = b.heavy ? 7 : b.source === 'escort' ? 5 : 4;
        const thick = b.heavy ? 2 : 1;

        ctx.fillStyle = b.color;
        for (let step = 0; step < len; step++) {
          const px = Math.round(b.x - ux * step);
          const py = Math.round(b.y - uy * step);
          ctx.fillRect(px, py, thick, thick);
        }
        ctx.fillStyle = b.coreColor;
        const coreLen = Math.ceil(len * 0.5);
        for (let step = 0; step < coreLen; step++) {
          const px = Math.round(b.x - ux * step);
          const py = Math.round(b.y - uy * step);
          ctx.fillRect(px, py, 1, 1);
        }
      }

      // Muzzle flashes
      for (let i = 0; i < this.muzzleFlashes.length; i++) {
        const m = this.muzzleFlashes[i];
        ctx.fillStyle = m.color;
        ctx.fillRect(Math.round(m.x) - 1, Math.round(m.y) - 1, 3, 3);
      }

      // Non-lethal shield deflection glints on mothership perimeter
      for (let i = 0; i < this.shieldGlints.length; i++) {
        const g = this.shieldGlints[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, g.life / g.maxLife);
        const gx = Math.round(g.x);
        const gy = Math.round(g.y);
        ctx.fillStyle = g.color;
        ctx.fillRect(gx, gy - 4, 1, 9);
        ctx.fillRect(gx - 1, gy - 5, 1, 2);
        ctx.fillRect(gx - 1, gy + 4, 1, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(gx, gy - 1, 1, 3);
        ctx.restore();
      }

      // Pixel-art raider defeat explosions
      for (let i = 0; i < this.explosions.length; i++) {
        const ex = this.explosions[i];
        const ratio = Math.max(0, ex.life / ex.maxLife);
        const exX = Math.round(ex.x);
        const exY = Math.round(ex.y);
        ctx.save();
        ctx.globalAlpha = Math.min(1, ratio * 1.15);
        this._drawPixelCircle(
          ctx,
          exX,
          exY,
          Math.max(1, Math.round(ex.radius)),
          ratio > 0.55 ? '#fef08a' : '#f97316'
        );
        if (ratio > 0.6) {
          const coreSize = ex.heavy ? 7 : 5;
          const half = Math.floor(coreSize / 2);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(exX - half, exY - half, coreSize, coreSize);
        }
        ctx.restore();
      }

      // Living enemy craft
      if (!this.skirmish) return;
      const isRetreating = this.skirmish.phase === 'retreat';
      for (const e of this.skirmish.enemies) {
        if (e.destroyed) continue;
        const ex = Math.round(e.x);
        const ey = Math.round(e.y);
        if (isRetreating) {
          const streakLen = e.kind === 'frigate' ? 14 : 11;
          ctx.fillStyle = '#fb7185';
          ctx.fillRect(ex - streakLen - 4, ey, streakLen, 1);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(ex - Math.ceil(streakLen * 0.45) - 4, ey, Math.ceil(streakLen * 0.45), 1);
        }
        if (e.kind === 'frigate') {
          this._renderEnemyFrigate(ctx, ex, ey, e.hitFlash > 0);
        } else {
          this._renderEnemyFighter(ctx, ex, ey, e.hitFlash > 0);
        }
      }
    }

    _renderEnemyFighter(ctx, x, y, flashed) {
      // Facing left toward mothership
      const body = flashed ? '#ffffff' : '#991b1b';
      const wing = flashed ? '#fef08a' : '#dc2626';
      const trim = flashed ? '#ffffff' : '#fca5a5';

      // Swept forward crimson wings
      ctx.fillStyle = wing;
      ctx.fillRect(x - 1, y - 3, 4, 1);
      ctx.fillRect(x - 1, y + 3, 4, 1);
      ctx.fillRect(x - 2, y - 2, 3, 1);
      ctx.fillRect(x - 2, y + 2, 3, 1);
      // Fuselage
      ctx.fillStyle = body;
      ctx.fillRect(x - 3, y - 1, 6, 3);
      // Sensor slit
      ctx.fillStyle = trim;
      ctx.fillRect(x - 4, y, 2, 1);
      // Rear crimson-orange engine glow
      const flick = Math.floor(this.time * 20 + x) % 2 === 0;
      ctx.fillStyle = flick ? '#f97316' : '#fde047';
      ctx.fillRect(x + 3, y, flick ? 3 : 2, 1);
    }

    _renderEnemyFrigate(ctx, x, y, flashed) {
      const dark = flashed ? '#e2e8f0' : '#3f1d2e';
      const hull = flashed ? '#ffffff' : '#7f1d1d';
      const plate = flashed ? '#fef08a' : '#b91c1c';
      const accent = flashed ? '#ffffff' : '#fb7185';

      // Main armored warship chassis facing left
      ctx.fillStyle = dark;
      ctx.fillRect(x - 13, y - 5, 25, 11);
      ctx.fillStyle = hull;
      ctx.fillRect(x - 11, y - 4, 22, 9);
      ctx.fillStyle = plate;
      ctx.fillRect(x - 8, y - 3, 16, 2);
      ctx.fillRect(x - 8, y + 2, 16, 2);
      // Forward twin pincer prow
      ctx.fillStyle = plate;
      ctx.fillRect(x - 16, y - 3, 4, 2);
      ctx.fillRect(x - 16, y + 2, 4, 2);
      // Bridge & crimson reactor core slits
      ctx.fillStyle = accent;
      ctx.fillRect(x - 5, y, 6, 1);
      ctx.fillRect(x - 12, y - 2, 2, 1);
      ctx.fillRect(x - 12, y + 2, 2, 1);
      // Twin stern thrusters
      ctx.fillStyle = '#475569';
      ctx.fillRect(x + 11, y - 4, 3, 3);
      ctx.fillRect(x + 11, y + 2, 3, 3);
      const len = 4 + (Math.floor(this.time * 18) % 3);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(x + 14, y - 3, len, 2);
      ctx.fillRect(x + 14, y + 2, len, 2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(x + 14, y - 3, 2, 1);
      ctx.fillRect(x + 14, y + 3, 2, 1);
    }

    _drawPixelCircle(ctx, cx, cy, r, color) {
      ctx.fillStyle = color;
      let x = r;
      let y = 0;
      let err = 1 - x;
      while (x >= y) {
        ctx.fillRect(cx + x, cy + y, 1, 1);
        ctx.fillRect(cx + y, cy + x, 1, 1);
        ctx.fillRect(cx - y, cy + x, 1, 1);
        ctx.fillRect(cx - x, cy + y, 1, 1);
        ctx.fillRect(cx - x, cy - y, 1, 1);
        ctx.fillRect(cx - y, cy - x, 1, 1);
        ctx.fillRect(cx + y, cy - x, 1, 1);
        ctx.fillRect(cx + x, cy - y, 1, 1);
        y++;
        if (err < 0) {
          err += 2 * y + 1;
        } else {
          x--;
          err += 2 * (y - x + 1);
        }
      }
    }

    _renderDrones(ctx, ship, behindOnly) {
      const visibleDrones = Math.min(6, Math.max(0, this.shipState.droneFabricators));
      for (let i = 0; i < visibleDrones; i++) {
        const d = this.drones[i];
        const isBehind = Math.sin(d.angle) < 0;
        if (isBehind !== behindOnly) continue;

        const dx = Math.round(ship.x + Math.cos(d.angle) * d.rx);
        const dy = Math.round(ship.y + Math.sin(d.angle) * d.ry);

        ctx.fillStyle = behindOnly ? '#64748b' : '#cbd5e1';
        ctx.fillRect(dx - 1, dy, 3, 2);
        const blink = Math.sin(this.time * 6 + d.phase) > 0;
        ctx.fillStyle = blink ? '#f59e0b' : '#38bdf8';
        ctx.fillRect(dx, dy - 1, 1, 1);
      }
    }

    _renderEscorts(ctx) {
      for (let i = 0; i < this.escorts.length; i++) {
        const es = this.escorts[i];
        // Remain hidden inside hangar bay until staggered launch release
        if (es.state === 'launching' && es.launchDelay > 0) continue;

        const ex = Math.round(es.x);
        const ey = Math.round(es.y);
        this._renderMicroCraft(ctx, ex, ey, es.variant, es.facing);

        // Crisp emerald/cyan combat transponder pixel when actively scrambled
        if (es.state === 'launching' || es.state === 'intercept' || es.state === 'strafe') {
          ctx.fillStyle = Math.floor(this.time * 16 + i) % 2 === 0 ? '#34d399' : '#2dd4bf';
          ctx.fillRect(ex, ey - 2, 1, 1);
        }
      }
    }

    _renderMicroCraft(ctx, x, y, variant, dir = 1) {
      const flicker = Math.floor(this.time * 18 + x) % 2 === 0;
      const flip = dir < 0 ? -1 : 1;

      if (variant === 'ground') {
        // Armored Aegis Walker Drop-Pod
        ctx.fillStyle = '#d97706';
        ctx.fillRect(x - 3, y - 1, 6, 3);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x - 1, y - 2, 3, 1);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(x + flip * 2, y, 1, 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(x - flip * 4 - (flip < 0 ? 1 : 0), y, 2, 1);
        return;
      }

      if (variant === 'heavyBomber') {
        // Twin-engine Heavy Bomber wing
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x - 3, y - 3, 5, 1);
        ctx.fillRect(x - 3, y + 3, 5, 1);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x - 3, y - 2, 7, 5);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x - 1, y - 1, 3, 3);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x + flip * 3, y, 2, 1);
        // Twin jet plumes
        ctx.fillStyle = flicker ? '#7dd3fc' : '#ffffff';
        const jetX = flip > 0 ? x - 6 : x + 4;
        ctx.fillRect(jetX, y - 1, 2, 1);
        ctx.fillRect(jetX, y + 1, 2, 1);
        return;
      }

      if (variant === 'reconDrone') {
        // Nimble Recon Drone dart
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x - 2, y - 1, 4, 3);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x + flip * 2, y, 1, 1);
        ctx.fillStyle = flicker ? '#67e8f9' : '#ffffff';
        ctx.fillRect(flip > 0 ? x - 4 : x + 2, y, 2, 1);
        return;
      }

      // Default: Light Fighter delta-wing interceptor
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x - 2, y - 2, 3, 1);
      ctx.fillRect(x - 2, y + 2, 3, 1);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x - 2, y - 1, 6, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + (flip > 0 ? 2 : -3), y, 2, 1);
      ctx.fillStyle = flicker ? '#7dd3fc' : '#ffffff';
      ctx.fillRect(flip > 0 ? x - 5 - (flicker ? 1 : 0) : x + 4, y, flicker ? 3 : 2, 1);
    }

    /**
     * Modular pixel-art Mothership (`ARK-09 // NOMAD`).
     * Visibly evolves across Hull Armor (1-4), Hangar Bays (1-4), Engine Matrix (1-4), and Sensors (1-4).
     */
    _renderMothership(ctx, cx, cy) {
      const { armorTier, engineTier, sensorTier, hangarTier } = this.shipState;
      const r = (ox, oy, w, h, col) => {
        ctx.fillStyle = col;
        ctx.fillRect(cx + ox, cy + oy, w, h);
      };

      const pulse = Math.floor(this.time * 12) % 2;
      const slowPulse = Math.floor(this.time * 2.5) % 2;
      const fastFlicker = Math.floor(this.time * 24) % 3;

      // =========================================================
      // 1. ENGINE MATRIX & THRUSTER TRAILS (Rear: x < -22)
      // =========================================================
      if (engineTier === 1) {
        // Tier 1: Single engine flare
        r(-32, -3, 6, 7, '#334155');
        r(-33, -2, 2, 5, '#475569');
        const len = 7 + fastFlicker * 3;
        r(-33 - len, -2, len, 5, '#ea580c');
        r(-33 - Math.floor(len * 0.7), -1, Math.floor(len * 0.7), 3, '#f59e0b');
        r(-33 - Math.floor(len * 0.35), 0, Math.floor(len * 0.35), 1, '#fef08a');
      } else if (engineTier === 2) {
        // Tier 2: Dual thruster nacelles & twin plasma trails
        r(-34, -9, 10, 5, '#334155');
        r(-34, 5, 10, 5, '#334155');
        r(-33, -8, 7, 1, '#94a3b8');
        r(-33, 8, 7, 1, '#475569');
        r(-35, -8, 2, 3, '#64748b');
        r(-35, 6, 2, 3, '#64748b');
        r(-32, -3, 6, 7, '#1e293b');
        const len = 13 + fastFlicker * 4;
        for (const ey of [-7, 7]) {
          r(-35 - len, ey - 1, len, 3, '#0284c7');
          r(-35 - Math.floor(len * 0.72), ey, Math.floor(len * 0.72), 1, '#7dd3fc');
          r(-35 - 5, ey, 5, 1, '#ffffff');
        }
      } else if (engineTier === 3) {
        // Tier 3: Quad-cluster vector drive banks + glowing radiator fins
        r(-36, -11, 12, 5, '#334155');
        r(-36, 7, 12, 5, '#334155');
        r(-34, -5, 10, 11, '#1e293b');
        r(-37, -10, 2, 3, '#94a3b8');
        r(-37, 8, 2, 3, '#94a3b8');
        r(-36, -3, 2, 7, '#64748b');
        r(-31, -9, 4, 1, '#f59e0b');
        r(-31, 9, 4, 1, '#f59e0b');
        const len = 17 + fastFlicker * 5;
        for (const ey of [-9, -1, 1, 9]) {
          r(-37 - len, ey, len, 2, '#0ea5e9');
          r(-37 - Math.floor(len * 0.68), ey, Math.floor(len * 0.68), 1, '#67e8f9');
          r(-37 - 5, ey, 5, 1, '#ffffff');
        }
        r(-37 - Math.floor(len * 0.5), -1, 2, 3, '#e0f2fe');
      } else {
        // Tier 4: Singularity overdrive ring + twin warp pods
        r(-39, -14, 14, 5, '#334155');
        r(-39, 10, 14, 5, '#334155');
        r(-36, -9, 12, 19, '#1e293b');
        r(-42, -12, 3, 25, '#0f172a');
        r(-43, -11, 2, 23, '#38bdf8');
        r(-42, -9, 1, 19, '#e0f2fe');
        const len = 24 + fastFlicker * 6;
        r(-43 - len, -5, len, 11, '#0369a1');
        r(-43 - Math.floor(len * 0.8), -3, Math.floor(len * 0.8), 7, '#0ea5e9');
        r(-43 - Math.floor(len * 0.55), -2, Math.floor(len * 0.55), 5, '#7dd3fc');
        r(-43 - Math.floor(len * 0.3), -1, Math.floor(len * 0.3), 3, '#ffffff');
        for (const ey of [-12, 12]) {
          r(-40 - Math.floor(len * 0.7), ey, Math.floor(len * 0.7), 2, '#c084fc');
          r(-40 - 7, ey, 7, 1, '#ffffff');
        }
      }

      // =========================================================
      // 2. HANGAR BAYS & SIDE POD WINGS (Dorsal / Ventral)
      // =========================================================
      if (hangarTier === 1) {
        // Tier 1: Compact ventral maintenance hatch
        r(-12, 7, 16, 4, '#273447');
        r(-10, 9, 10, 2, '#111827');
        r(-8, 9, 6, 1, '#f59e0b');
      } else if (hangarTier === 2) {
        // Tier 2: Symmetrical Side Hangar Pod Wings (dorsal + ventral wing pods)
        // Connecting pylons
        r(-10, -10, 14, 4, '#1e293b');
        r(-10, 7, 14, 4, '#1e293b');
        // Dorsal hangar pod wing
        r(-16, -15, 24, 6, '#334155');
        r(-15, -15, 22, 1, '#94a3b8');
        r(-12, -13, 16, 3, '#0b1120');
        r(-10 + pulse * 2, -12, 2, 1, '#38bdf8');
        r(-2 + pulse * 2, -12, 2, 1, '#38bdf8');
        // Ventral hangar pod wing
        r(-16, 10, 24, 6, '#334155');
        r(-15, 15, 22, 1, '#475569');
        r(-12, 11, 16, 3, '#0b1120');
        r(-10 + pulse * 2, 12, 2, 1, '#f59e0b');
        r(-2 + pulse * 2, 12, 2, 1, '#38bdf8');
      } else if (hangarTier === 3) {
        // Tier 3: Dual Armored Flight Decks with visible docked micro-fighters
        r(-18, -15, 28, 7, '#334155');
        r(-17, -15, 26, 1, '#cbd5e1');
        r(-14, -13, 20, 4, '#0b1120');

        r(-18, 9, 28, 7, '#334155');
        r(-17, 15, 26, 1, '#475569');
        r(-14, 10, 20, 4, '#0b1120');

        // Docked fighter silhouettes inside bays
        r(-11, -12, 4, 1, '#cbd5e1');
        r(-3, -12, 4, 1, '#cbd5e1');
        r(-10, 11, 4, 1, '#cbd5e1');
        r(-2, 11, 4, 1, '#cbd5e1');

        const chase = Math.floor(this.time * 8) % 4;
        r(-12 + chase * 5, -10, 2, 1, '#38bdf8');
        r(-12 + chase * 5, 13, 2, 1, '#f59e0b');
      } else {
        // Tier 4: Full orbital carrier superstructure & gantry cranes
        r(-22, -18, 36, 9, '#2b3a4f');
        r(-20, -17, 32, 1, '#cbd5e1');
        r(-18, -15, 28, 5, '#090e1a');

        r(-22, 9, 36, 10, '#2b3a4f');
        r(-20, 18, 32, 1, '#64748b');
        r(-18, 11, 28, 6, '#090e1a');

        for (const gx of [-14, -4, 6]) {
          r(gx, -18, 2, 3, '#64748b');
          r(gx, 16, 2, 3, '#64748b');
        }
        for (const gx of [-15, -7, 1]) {
          r(gx, -14, 5, 2, '#e2e8f0');
          r(gx, 13, 5, 2, '#e2e8f0');
        }
        const chase = Math.floor(this.time * 10) % 5;
        r(-16 + chase * 6, -11, 3, 1, '#22d3ee');
        r(-16 + chase * 6, 16, 3, 1, '#f59e0b');
      }

      // =========================================================
      // 3. CORE MOTHERSHIP HULL & ARMOR PLATING (Tier 1 -> 4)
      // =========================================================
      r(-26, -6, 52, 13, '#1e293b');
      r(-24, -5, 48, 11, '#334155');

      if (armorTier === 1) {
        // Tier 1: Baseline adrift skeletal chassis with exposed truss ribs
        r(-22, -4, 42, 9, '#475569');
        r(-18, -2, 34, 5, '#1e293b');
        for (const tx of [-15, -9, -3, 3, 9]) {
          r(tx, -3, 2, 7, '#64748b');
        }
        r(20, -4, 8, 9, '#64748b');
        r(28, -2, 4, 5, '#94a3b8');
      } else if (armorTier === 2) {
        // Tier 2: Reinforced hull silhouette (composite ceramic-steel plates)
        r(-24, -7, 46, 15, '#475569');
        r(-22, -6, 42, 2, '#94a3b8');
        r(-22, 6, 42, 2, '#1e293b');
        r(-18, -4, 34, 9, '#64748b');
        // Industrial hazard stripes
        r(-14, -4, 2, 9, '#d97706');
        r(-10, -4, 2, 9, '#d97706');
        // Reinforced prow
        r(20, -6, 10, 13, '#7c8ea6');
        r(30, -3, 5, 7, '#cbd5e1');
      } else if (armorTier === 3) {
        // Tier 3: Heavy armor plating + glowing core lighting accents
        r(-26, -8, 50, 17, '#475569');
        r(-24, -7, 46, 15, '#64748b');
        r(-20, -6, 38, 2, '#cbd5e1');
        // Swept heavy ablative armor cheek plates
        r(-13, -11, 26, 4, '#64748b');
        r(-11, -11, 22, 1, '#e2e8f0');
        r(-13, 8, 26, 4, '#475569');
        // Glowing core lighting accents along spine & reactor conduits
        const coreGlow = pulse ? '#38bdf8' : '#0ea5e9';
        r(-18, -3, 18, 1, coreGlow);
        r(-18, 3, 18, 1, coreGlow);
        r(-14, -9, 12, 1, '#22d3ee');
        r(-14, 9, 12, 1, '#22d3ee');
        // Amber tactical markings
        r(-6, -10, 10, 1, '#f59e0b');
        r(-6, 10, 10, 1, '#f59e0b');
        // Armored angular prow beak
        r(22, -7, 10, 15, '#94a3b8');
        r(32, -4, 6, 9, '#cbd5e1');
        r(38, -2, 3, 5, '#e2e8f0');
      } else {
        // Tier 4: Dreadnought Aegis Carapace + core conduits + shield pylons
        r(-28, -9, 54, 19, '#334155');
        r(-26, -8, 50, 17, '#64748b');
        r(-24, -7, 46, 3, '#cbd5e1');
        r(-24, 6, 46, 2, '#1e293b');
        // Twin armored sponsons with brass & cyan core lighting
        r(-14, -12, 30, 5, '#7c8ea6');
        r(-12, -12, 26, 1, '#f8fafc');
        r(-10, -10, 20, 1, '#f59e0b');
        r(-14, 8, 30, 5, '#475569');
        r(-10, 10, 20, 1, '#d97706');
        // Glowing core lighting strips
        const coreGlow = pulse ? '#67e8f9' : '#38bdf8';
        r(-20, -3, 22, 1, coreGlow);
        r(-20, 3, 22, 1, coreGlow);
        // Heavy dreadnought prow
        r(24, -8, 12, 17, '#94a3b8');
        r(36, -5, 6, 11, '#e2e8f0');
        r(42, -2, 3, 5, '#f8fafc');
        // Glowing Aegis shield emitter pylons
        r(16, -13, 3, 2, '#38bdf8');
        r(16, 12, 3, 2, '#38bdf8');
        if (Math.sin(this.time * 4) > -0.2) {
          ctx.save();
          ctx.globalAlpha = 0.35 + Math.sin(this.time * 5) * 0.2;
          r(46, -6, 1, 13, '#38bdf8');
          r(44, -9, 2, 2, '#7dd3fc');
          r(44, 8, 2, 2, '#7dd3fc');
          ctx.restore();
        }
      }

      // =========================================================
      // 4. CENTRAL AI CORE BRIDGE & RUNNING LIGHTS
      // =========================================================
      r(4, -5, 12, 11, '#1e293b');
      r(5, -4, 10, 9, '#334155');
      // Sentient AI Core Optic (brightens with higher armor/core tiers)
      r(8, -2, 6, 5, '#0c4a6e');
      r(9, -1, 4, 3, armorTier >= 3 ? '#22d3ee' : '#38bdf8');
      r(10 + pulse, 0, 2, 1, '#ffffff');

      // Point-defense micro-turrets on forward flanks (visibly track active raider targets)
      r(16, -7, 4, 2, '#94a3b8');
      r(16, 6, 4, 2, '#94a3b8');
      if (this.pdTarget) {
        const pdMounts = [
          { ox: 18, oy: -7 },
          { ox: 18, oy: 7 },
        ];
        for (const m of pdMounts) {
          const tdx = this.pdTarget.x - (cx + m.ox);
          const tdy = this.pdTarget.y - (cy + m.oy);
          const tdist = Math.hypot(tdx, tdy) || 1;
          const ux = tdx / tdist;
          const uy = tdy / tdist;
          // Active target-lock pip on turret housing
          r(m.ox - 1, m.oy, 1, 1, pulse ? '#38bdf8' : '#e0f2fe');
          // 3px swiveling cannon barrel tracking toward the raider
          for (let step = 1; step <= 3; step++) {
            ctx.fillStyle = step === 3 ? '#e0f2fe' : '#cbd5e1';
            ctx.fillRect(
              Math.round(cx + m.ox + ux * step),
              Math.round(cy + m.oy + uy * step),
              1,
              1
            );
          }
        }
      }

      // Hull micro-windows & nav strobes
      r(-2, -1, 3, 1, '#7dd3fc');
      r(-7, 1, 2, 1, '#fde047');
      r(-20, -5, 1, 1, slowPulse ? '#ef4444' : '#7f1d1d');
      r(-20, 6, 1, 1, slowPulse ? '#22c55e' : '#14532d');

      // =========================================================
      // 5. FORWARD SENSOR ARRAY (Bow: x > 30)
      // =========================================================
      const bowX = armorTier === 1 ? 32 : armorTier === 2 ? 35 : armorTier === 3 ? 41 : 45;
      // Also visually extend sensor mast if armorTier >= 3 even if sensors are still T1/T2
      const effectiveSensorTier = Math.max(sensorTier, armorTier >= 3 ? 3 : 1);

      if (effectiveSensorTier === 1) {
        r(bowX, 0, 6, 1, '#94a3b8');
        r(bowX + 6, 0, 1, 1, slowPulse ? '#f59e0b' : '#78350f');
      } else if (effectiveSensorTier === 2) {
        r(bowX, -3, 3, 7, '#64748b');
        r(bowX + 3, -2, 7, 1, '#cbd5e1');
        r(bowX + 3, 2, 7, 1, '#cbd5e1');
        r(bowX + 10, -2, 1, 1, pulse ? '#38bdf8' : '#0284c7');
        r(bowX + 10, 2, 1, 1, pulse ? '#38bdf8' : '#0284c7');
      } else if (effectiveSensorTier === 3) {
        // Tier 3: Extended forward sensor array with animated telemetry pulse
        r(bowX, -4, 4, 9, '#64748b');
        r(bowX + 4, -4, 11, 2, '#94a3b8');
        r(bowX + 4, 3, 11, 2, '#94a3b8');
        r(bowX + 4, 0, 15, 1, '#cbd5e1');
        const nodePos = Math.floor(this.time * 10) % 10;
        r(bowX + 5 + nodePos, 0, 2, 1, '#22d3ee');
        r(bowX + 15, -4, 2, 1, '#38bdf8');
        r(bowX + 15, 4, 2, 1, '#38bdf8');
      } else {
        // Tier 4: Quantum-Telemetry Spire + holographic scan arcs
        r(bowX, -5, 5, 11, '#94a3b8');
        r(bowX + 5, -5, 13, 2, '#cbd5e1');
        r(bowX + 5, 4, 13, 2, '#cbd5e1');
        r(bowX + 5, -1, 19, 3, '#64748b');
        r(bowX + 7, 0, 18, 1, '#e0f2fe');
        r(bowX + 24, 0, 3, 1, '#22d3ee');
        const wave = Math.floor(this.time * 12) % 3;
        r(bowX + 18, -5, 2, 2, '#38bdf8');
        r(bowX + 18, 4, 2, 2, '#38bdf8');
        ctx.save();
        ctx.globalAlpha = 0.55;
        const arcOff = 29 + wave * 3;
        r(bowX + arcOff, -4, 1, 9, '#38bdf8');
        r(bowX + arcOff + 4, -7, 1, 15, '#0ea5e9');
        ctx.restore();
      }
    }

    _blitToDisplay() {
      const dCtx = this.displayCtx;
      const dW = this.displayCanvas.width;
      const dH = this.displayCanvas.height;
      const sW = this.bufW;
      const sH = this.bufH;

      dCtx.imageSmoothingEnabled = false;

      const scale = Math.max(dW / sW, dH / sH);
      const drawW = Math.ceil(sW * scale);
      const drawH = Math.ceil(sH * scale);
      const drawX = Math.floor((dW - drawW) / 2);
      const drawY = Math.floor((dH - drawH) / 2);

      dCtx.fillStyle = '#050811';
      dCtx.fillRect(0, 0, dW, dH);
      dCtx.drawImage(this.bufCanvas, 0, 0, sW, sH, drawX, drawY, drawW, drawH);
    }
  }

  global.PixelSpaceRenderer = PixelSpaceRenderer;
})(window);
