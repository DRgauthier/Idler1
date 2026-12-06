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

    // Spiral arms composed of quantized pixels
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

    // Bright galactic core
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

    // Jagged polygon profile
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

        // Directional lighting from upper-right
        const nx = dx / (edgeR || 1);
        const ny = dy / (edgeR || 1);
        const shade = nx * 0.65 - ny * 0.65;

        let col = midCol;
        if (dist > edgeR - 1.4 && shade > 0.1) col = rimCol;
        else if (shade > 0.25) col = lightCol;
        else if (shade < -0.22) col = darkCol;

        // Carve subtle craters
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

      // Environment cycling state
      this.currentEnv = 'starfield';
      this.prevEnv = null;
      this.envTransition = 1; // 1 = settled
      this.autoCycle = true;
      this.envCycleTimer = 0;
      this.onEnvironmentAutoChange = null;

      // Ship & Fleet state snapshot synced from app.js
      this.shipState = {
        armorTier: 1,
        engineTier: 1,
        sensorTier: 1,
        hangarTier: 1,
        salvageDrones: 2,
        activeSpaceMissions: 0,
        activeGroundMissions: 0,
      };

      // Interactive visual FX
      this.particles = [];
      this.scanRings = [];
      this.launchedCraft = [];
      this.shootingStars = [];
      this.drones = [];

      this._initAssets();
      this._initParallaxEntities();
      this.resize();
    }

    _initAssets() {
      // Purple nebula gas clouds (2 depth palettes)
      this.nebulaFarStamps = [
        createNebulaStamp(190, 110, 101, ['#150826', '#2a104a', '#4c1d7a', '#6d28a8']),
        createNebulaStamp(170, 100, 202, ['#180929', '#311254', '#5b218a', '#8338b8']),
        createNebulaStamp(200, 120, 303, ['#130824', '#271047', '#441a70', '#6926a3']),
      ];
      this.nebulaNearStamps = [
        createNebulaStamp(160, 95, 404, ['#2e1052', '#581c87', '#9333ea', '#c084fc']),
        createNebulaStamp(150, 90, 505, ['#290f4a', '#6b21a8', '#a855f7', '#e9d5ff']),
      ];

      // Distant spiral galaxies
      this.galaxyStamps = [
        createGalaxyStamp(58, 601, 'cool'),
        createGalaxyStamp(42, 602, 'warm'),
        createGalaxyStamp(34, 603, 'barred'),
        createGalaxyStamp(48, 604, 'cool'),
      ];

      // Asteroid field stamps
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

      // Multi-layer starfield across normalized coordinates [0..1]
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

      // Nebula clouds positioned in normalized space
      this.nebulaClouds = [
        { nx: 0.15, ny: 0.25, speed: 5.5, stamp: this.nebulaFarStamps[0], alpha: 0.85 },
        { nx: 0.55, ny: 0.62, speed: 6.2, stamp: this.nebulaFarStamps[1], alpha: 0.85 },
        { nx: 0.88, ny: 0.32, speed: 5.0, stamp: this.nebulaFarStamps[2], alpha: 0.8 },
        { nx: 0.32, ny: 0.44, speed: 11.5, stamp: this.nebulaNearStamps[0], alpha: 0.68 },
        { nx: 0.78, ny: 0.68, speed: 12.8, stamp: this.nebulaNearStamps[1], alpha: 0.65 },
      ];

      // Distant galaxies
      this.galaxies = [
        { nx: 0.22, ny: 0.26, speed: 2.4, stamp: this.galaxyStamps[0] },
        { nx: 0.72, ny: 0.32, speed: 1.8, stamp: this.galaxyStamps[1] },
        { nx: 0.48, ny: 0.76, speed: 2.1, stamp: this.galaxyStamps[2] },
        { nx: 0.88, ny: 0.72, speed: 3.0, stamp: this.galaxyStamps[3] },
      ];

      // Drifting asteroids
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

      // Autonomous orbital repair drones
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

    setShipState(partial) {
      Object.assign(this.shipState, partial);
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

    /**
     * Adjust normalized center of mothership so drawers/sidebars never cover it.
     */
    setShipAnchor(normX, normY) {
      this.targetAnchorNormX = normX;
      this.targetAnchorNormY = normY;
    }

    /**
     * Trigger a tactical sensor scan pulse ring from the mothership bow.
     */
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

    /**
     * Visually launch autonomous fighters or boarding pods from the mothership hangar.
     */
    spawnSquadronLaunch(category = 'space', count = 2) {
      const { x, y } = this._getShipCenter();
      const clamped = Math.min(4, Math.max(1, count));
      for (let i = 0; i < clamped; i++) {
        this.launchedCraft.push({
          category,
          x: x - 4 + i * 4,
          y: y + 9 + (i % 2) * 3,
          vx: 38 + i * 7,
          vy: (i % 2 === 0 ? 1 : -1) * (16 + i * 4),
          age: 0,
          life: 4.5 + i * 0.4,
        });
      }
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

      // Scroll stars right-to-left (mothership travels right)
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        s.nx -= (s.speed * speedMult * dt) / this.bufW;
        if (s.nx < -0.02) {
          s.nx += 1.04;
        }
      }

      // Scroll nebula clouds
      for (let i = 0; i < this.nebulaClouds.length; i++) {
        const n = this.nebulaClouds[i];
        n.nx -= (n.speed * speedMult * dt) / this.bufW;
        if (n.nx < -0.5) n.nx += 1.9;
      }

      // Scroll galaxies
      for (let i = 0; i < this.galaxies.length; i++) {
        const g = this.galaxies[i];
        g.nx -= (g.speed * speedMult * dt) / this.bufW;
        if (g.nx < -0.25) g.nx += 1.45;
      }

      // Scroll asteroids
      for (let i = 0; i < this.asteroids.length; i++) {
        const a = this.asteroids[i];
        a.nx -= (a.speed * speedMult * dt) / this.bufW;
        a.ny += (a.vy * dt) / this.bufH;
        if (a.nx < -0.18) {
          a.nx += 1.32;
        }
        if (a.ny < -0.1) a.ny = 1.08;
        if (a.ny > 1.1) a.ny = -0.08;
      }

      // Emit thruster exhaust particles
      const ship = this._getShipCenter();
      const eTier = this.shipState.engineTier;
      const emitChance = 0.45 + eTier * 0.22;
      if (Math.random() < emitChance) {
        const plumeColor =
          eTier === 1
            ? Math.random() < 0.5 ? '#f59e0b' : '#fde047'
            : eTier === 2
              ? '#7dd3fc'
              : eTier === 3
                ? '#22d3ee'
                : Math.random() < 0.4 ? '#f0abfc' : '#38bdf8';
        const ySpread = eTier === 1 ? 3 : eTier === 2 ? 7 : eTier === 3 ? 11 : 14;
        this.particles.push({
          x: ship.x - 30 - eTier * 2,
          y: ship.y + (Math.random() - 0.5) * ySpread,
          vx: -(40 + eTier * 22 + Math.random() * 20),
          vy: (Math.random() - 0.5) * 6,
          life: 0.35 + Math.random() * 0.35,
          maxLife: 0.65,
          color: plumeColor,
        });
      }

      // Update exhaust & welding particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      // Update orbital drones
      const visibleDrones = Math.min(6, Math.max(0, this.shipState.salvageDrones));
      for (let i = 0; i < visibleDrones; i++) {
        const d = this.drones[i];
        d.angle += d.speed * dt;
        // Occasional tiny hull repair spark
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

      // Update launched mission squadrons
      for (let i = this.launchedCraft.length - 1; i >= 0; i--) {
        const c = this.launchedCraft[i];
        c.age += dt;
        // Smooth bank into forward flight after departing bay
        if (c.age > 0.65) {
          c.vy *= Math.pow(0.25, dt);
          c.vx += 52 * dt;
        }
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.age >= c.life || c.x > this.bufW + 30) {
          this.launchedCraft.splice(i, 1);
        }
      }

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

      // Subtle atmospheric band tinted by active environment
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
        // Tier 4 Singularity drive stretches foreground stars subtly
        const streakLen = eTier >= 4 && s.speed > 26 ? 3 : eTier >= 3 && s.speed > 45 ? 2 : 1;
        ctx.fillRect(sx, sy, streakLen, 1);
      }

      // Shooting stars in Void Corridor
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

      // 4. Amethyst Purple Nebula gas clouds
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

      // 5. Far Asteroid Belt silhouettes (behind mothership)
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

      // 6. Back orbital drones (behind ship when sin < 0)
      const ship = this._getShipCenter();
      this._renderDrones(ctx, ship, true);

      // 7. Exhaust particles & active patrol escort fighters
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
        ctx.restore();
      }

      this._renderPatrolEscorts(ctx, ship);

      // 8. Centered Modular Mothership Sprite
      this._renderMothership(ctx, ship.x, ship.y);

      // 9. Launched mission craft
      for (let i = 0; i < this.launchedCraft.length; i++) {
        const c = this.launchedCraft[i];
        this._renderMicroCraft(ctx, Math.round(c.x), Math.round(c.y), c.category);
      }

      // 10. Front orbital drones
      this._renderDrones(ctx, ship, false);

      // 11. Interactive radar scan rings
      for (let i = 0; i < this.scanRings.length; i++) {
        const ring = this.scanRings[i];
        ctx.save();
        ctx.globalAlpha = ring.alpha * 0.75;
        this._drawPixelCircle(ctx, Math.round(ring.x), Math.round(ring.y), Math.round(ring.r), '#38bdf8');
        ctx.restore();
      }

      // 12. Mid/near Asteroid Belt chunks (parallax foreground depth)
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

      // Blit low-res pixel buffer onto responsive display canvas with nearest-neighbor scaling
      this._blitToDisplay();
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
      const visibleDrones = Math.min(6, Math.max(0, this.shipState.salvageDrones));
      for (let i = 0; i < visibleDrones; i++) {
        const d = this.drones[i];
        const isBehind = Math.sin(d.angle) < 0;
        if (isBehind !== behindOnly) continue;

        const dx = Math.round(ship.x + Math.cos(d.angle) * d.rx);
        const dy = Math.round(ship.y + Math.sin(d.angle) * d.ry);

        // 3x2 pixel salvage drone
        ctx.fillStyle = behindOnly ? '#64748b' : '#cbd5e1';
        ctx.fillRect(dx - 1, dy, 3, 2);
        // Blinking amber beacon
        const blink = Math.sin(this.time * 6 + d.phase) > 0;
        ctx.fillStyle = blink ? '#f59e0b' : '#38bdf8';
        ctx.fillRect(dx, dy - 1, 1, 1);
      }
    }

    _renderPatrolEscorts(ctx, ship) {
      // Show patrolling Viper-X fighters when space missions or hangar tier >= 2 are active
      const escorts = Math.min(
        3,
        this.shipState.activeSpaceMissions + (this.shipState.hangarTier >= 3 ? 1 : 0)
      );
      for (let i = 0; i < escorts; i++) {
        const lane = i === 0 ? -36 : i === 1 ? 38 : -50;
        const driftX = Math.round(Math.sin(this.time * (0.9 + i * 0.2) + i * 2) * 18);
        const driftY = Math.round(Math.cos(this.time * (1.3 + i * 0.25) + i) * 3);
        this._renderMicroCraft(ctx, ship.x + 14 + driftX, ship.y + lane + driftY, 'space');
      }
    }

    _renderMicroCraft(ctx, x, y, category) {
      if (category === 'ground') {
        // Armored Aegis drop-pod shuttle
        ctx.fillStyle = '#d97706';
        ctx.fillRect(x - 3, y - 1, 5, 3);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x - 1, y - 2, 3, 1);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x + 2, y, 1, 1);
        // Thruster spark
        ctx.fillStyle = '#fde047';
        ctx.fillRect(x - 5, y, 2, 1);
      } else {
        // Viper-X delta-wing autonomous interceptor
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x - 3, y - 2, 3, 1);
        ctx.fillRect(x - 3, y + 2, 3, 1);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x - 2, y - 1, 6, 3);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x + 2, y, 2, 1);
        // Jet flicker
        const flicker = Math.floor(this.time * 18 + x) % 2 === 0;
        ctx.fillStyle = flicker ? '#7dd3fc' : '#ffffff';
        ctx.fillRect(x - 5 - (flicker ? 1 : 0), y, flicker ? 3 : 2, 1);
      }
    }

    /**
     * Modular pixel-art Mothership (`ARK-09 // NOMAD`).
     * Visibly evolves across Armor (1-4), Engines (1-4), Sensors (1-4), and Hangar (1-4).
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
      // 1. ENGINE PLUMES & PROPULSION MODULE (Rear: x < -22)
      // =========================================================
      if (engineTier === 1) {
        // Single sputtering amber ion thruster
        r(-32, -3, 6, 7, '#334155');
        r(-33, -2, 2, 5, '#475569');
        const len = 7 + fastFlicker * 3;
        r(-33 - len, -2, len, 5, '#ea580c');
        r(-33 - Math.floor(len * 0.7), -1, Math.floor(len * 0.7), 3, '#f59e0b');
        r(-33 - Math.floor(len * 0.35), 0, Math.floor(len * 0.35), 1, '#fef08a');
      } else if (engineTier === 2) {
        // Twin stacked fusion nacelles
        r(-34, -8, 10, 5, '#334155');
        r(-34, 4, 10, 5, '#334155');
        r(-35, -7, 2, 3, '#64748b');
        r(-35, 5, 2, 3, '#64748b');
        r(-32, -3, 6, 7, '#1e293b');
        const len = 11 + fastFlicker * 4;
        for (const ey of [-6, 6]) {
          r(-35 - len, ey - 1, len, 3, '#0284c7');
          r(-35 - Math.floor(len * 0.7), ey, Math.floor(len * 0.7), 1, '#7dd3fc');
          r(-35 - 4, ey, 4, 1, '#ffffff');
        }
      } else if (engineTier === 3) {
        // Quad-cluster vector drive banks + glowing radiator fins
        r(-36, -11, 12, 5, '#334155');
        r(-36, 7, 12, 5, '#334155');
        r(-34, -5, 10, 11, '#1e293b');
        r(-37, -10, 2, 3, '#94a3b8');
        r(-37, 8, 2, 3, '#94a3b8');
        r(-36, -3, 2, 7, '#64748b');
        // Heat radiator glow vents
        r(-31, -9, 4, 1, '#f59e0b');
        r(-31, 9, 4, 1, '#f59e0b');
        const len = 16 + fastFlicker * 5;
        for (const ey of [-9, -1, 1, 9]) {
          r(-37 - len, ey, len, 2, '#0ea5e9');
          r(-37 - Math.floor(len * 0.68), ey, Math.floor(len * 0.68), 1, '#67e8f9');
          r(-37 - 5, ey, 5, 1, '#ffffff');
        }
        // Shock diamond
        r(-37 - Math.floor(len * 0.5), -1, 2, 3, '#e0f2fe');
      } else {
        // Tier 4: Singularity overdrive ring + twin warp pods
        r(-39, -14, 14, 5, '#334155');
        r(-39, 10, 14, 5, '#334155');
        r(-36, -9, 12, 19, '#1e293b');
        // Glowing singularity ring around stern
        r(-42, -12, 3, 25, '#0f172a');
        r(-43, -11, 2, 23, '#38bdf8');
        r(-42, -9, 1, 19, '#e0f2fe');
        // Animated overdrive energy core
        const len = 24 + fastFlicker * 6;
        r(-43 - len, -5, len, 11, '#0369a1');
        r(-43 - Math.floor(len * 0.8), -3, Math.floor(len * 0.8), 7, '#0ea5e9');
        r(-43 - Math.floor(len * 0.55), -2, Math.floor(len * 0.55), 5, '#7dd3fc');
        r(-43 - Math.floor(len * 0.3), -1, Math.floor(len * 0.3), 3, '#ffffff');
        // Warp pod twin plumes
        for (const ey of [-12, 12]) {
          r(-40 - Math.floor(len * 0.7), ey, Math.floor(len * 0.7), 2, '#c084fc');
          r(-40 - 7, ey, 7, 1, '#ffffff');
        }
      }

      // =========================================================
      // 2. HANGAR BAYS & CARRIER MODULES (Ventral / Dorsal)
      // =========================================================
      if (hangarTier === 1) {
        // Compact ventral maintenance hatch
        r(-12, 7, 16, 4, '#273447');
        r(-10, 9, 10, 2, '#111827');
        r(-8, 9, 6, 1, '#f59e0b');
      } else if (hangarTier === 2) {
        // Side-mounted ventral launch bay pod
        r(-16, 7, 24, 7, '#334155');
        r(-15, 8, 22, 1, '#64748b');
        r(-12, 10, 16, 3, '#0f172a');
        // Illuminated landing strip lights
        r(-10 + pulse * 2, 11, 2, 1, '#38bdf8');
        r(-4 + pulse * 2, 11, 2, 1, '#38bdf8');
        r(2, 11, 2, 1, '#f59e0b');
      } else if (hangarTier === 3) {
        // Dual dorsal & ventral flight decks with visible docked micro-fighters
        r(-18, -14, 28, 6, '#334155');
        r(-17, -13, 26, 1, '#94a3b8');
        r(-14, -12, 20, 3, '#0b1120');

        r(-18, 8, 28, 7, '#334155');
        r(-17, 14, 26, 1, '#475569');
        r(-14, 10, 20, 4, '#0b1120');

        // Docked fighter silhouettes inside bays
        r(-11, -11, 4, 1, '#cbd5e1');
        r(-3, -11, 4, 1, '#cbd5e1');
        r(-10, 11, 4, 1, '#cbd5e1');
        r(-2, 11, 4, 1, '#cbd5e1');

        // Animated launch rail chase lights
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

        // Structural gantry ribs
        for (const gx of [-14, -4, 6]) {
          r(gx, -18, 2, 3, '#64748b');
          r(gx, 16, 2, 3, '#64748b');
        }
        // Docked squadron wings
        for (const gx of [-15, -7, 1]) {
          r(gx, -14, 5, 2, '#e2e8f0');
          r(gx, 13, 5, 2, '#e2e8f0');
        }
        // Launch rail chase lights
        const chase = Math.floor(this.time * 10) % 5;
        r(-16 + chase * 6, -11, 3, 1, '#22d3ee');
        r(-16 + chase * 6, 16, 3, 1, '#f59e0b');
      }

      // =========================================================
      // 3. CORE MOTHERSHIP HULL & ARMOR PLATING (Tier 1 -> 4)
      // =========================================================
      // Base structural spine
      r(-26, -6, 52, 13, '#1e293b');
      r(-24, -5, 48, 11, '#334155');

      if (armorTier === 1) {
        // Weathered skeletal frame with exposed truss gaps
        r(-22, -4, 42, 9, '#475569');
        r(-18, -2, 34, 5, '#1e293b'); // exposed internal rib trough
        for (const tx of [-15, -9, -3, 3, 9]) {
          r(tx, -3, 2, 7, '#64748b'); // exposed ribs
        }
        // Minimal nose cowling
        r(20, -4, 8, 9, '#64748b');
        r(28, -2, 4, 5, '#94a3b8');
      } else if (armorTier === 2) {
        // Riveted composite ceramic-steel side plates
        r(-24, -7, 46, 15, '#475569');
        r(-22, -6, 42, 2, '#94a3b8'); // top bevel highlight
        r(-22, 6, 42, 2, '#1e293b'); // bottom shadow
        r(-18, -4, 34, 9, '#64748b');
        // Industrial hazard stripes
        r(-14, -4, 2, 9, '#d97706');
        r(-10, -4, 2, 9, '#d97706');
        // Reinforced prow
        r(20, -6, 10, 13, '#7c8ea6');
        r(30, -3, 5, 7, '#cbd5e1');
      } else if (armorTier === 3) {
        // Heavy angled reactive ablative armor wings & dorsal spine fin
        r(-26, -8, 50, 17, '#475569');
        r(-24, -7, 46, 15, '#64748b');
        r(-20, -6, 38, 2, '#cbd5e1');
        // Swept ablative armor cheek plates
        r(-12, -11, 24, 4, '#64748b');
        r(-10, -11, 20, 1, '#e2e8f0');
        r(-12, 8, 24, 4, '#475569');
        // Amber tactical markings & seam bolts
        r(-6, -9, 10, 1, '#f59e0b');
        r(-6, 9, 10, 1, '#f59e0b');
        // Armored angular prow beak
        r(22, -7, 10, 15, '#94a3b8');
        r(32, -4, 6, 9, '#cbd5e1');
        r(38, -2, 3, 5, '#e2e8f0');
      } else {
        // Tier 4: Dreadnought Aegis Carapace + plasma shield pylons
        r(-28, -9, 54, 19, '#334155');
        r(-26, -8, 50, 17, '#64748b');
        r(-24, -7, 46, 3, '#cbd5e1');
        r(-24, 6, 46, 2, '#1e293b');
        // Twin armored sponsons with gold-brass trim
        r(-14, -12, 30, 5, '#7c8ea6');
        r(-12, -12, 26, 1, '#f8fafc');
        r(-10, -10, 20, 1, '#f59e0b');
        r(-14, 8, 30, 5, '#475569');
        r(-10, 10, 20, 1, '#d97706');
        // Heavy dreadnought prow
        r(24, -8, 12, 17, '#94a3b8');
        r(36, -5, 6, 11, '#e2e8f0');
        r(42, -2, 3, 5, '#f8fafc');
        // Glowing Aegis shield emitter pylons
        r(16, -13, 3, 2, '#38bdf8');
        r(16, 12, 3, 2, '#38bdf8');
        // Subtle shimmering shield arc along prow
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
      // Command spine turret
      r(4, -5, 12, 11, '#1e293b');
      r(5, -4, 10, 9, '#334155');
      // Sentient AI Core Optic (glowing cyan eye)
      r(8, -2, 6, 5, '#0c4a6e');
      r(9, -1, 4, 3, '#38bdf8');
      r(10 + pulse, 0, 2, 1, '#ffffff');

      // Hull micro-windows & running lights
      r(-2, -1, 3, 1, '#7dd3fc');
      r(-7, 1, 2, 1, '#fde047');
      r(-20, -5, 1, 1, slowPulse ? '#ef4444' : '#7f1d1d'); // port red strobe
      r(-20, 6, 1, 1, slowPulse ? '#22c55e' : '#14532d'); // starboard green strobe

      // =========================================================
      // 5. FORWARD SENSOR ARRAY (Bow: x > 30)
      // =========================================================
      const bowX = armorTier === 1 ? 32 : armorTier === 2 ? 35 : armorTier === 3 ? 41 : 45;

      if (sensorTier === 1) {
        // Stubby telemetry antenna
        r(bowX, 0, 6, 1, '#94a3b8');
        r(bowX + 6, 0, 1, 1, slowPulse ? '#f59e0b' : '#78350f');
      } else if (sensorTier === 2) {
        // Dual-prong radar dish & lidar emitter
        r(bowX, -3, 3, 7, '#64748b');
        r(bowX + 3, -2, 7, 1, '#cbd5e1');
        r(bowX + 3, 2, 7, 1, '#cbd5e1');
        r(bowX + 10, -2, 1, 1, pulse ? '#38bdf8' : '#0284c7');
        r(bowX + 10, 2, 1, 1, pulse ? '#38bdf8' : '#0284c7');
      } else if (sensorTier === 3) {
        // Extended forked deep-space interferometry array
        r(bowX, -4, 4, 9, '#64748b');
        r(bowX + 4, -4, 11, 2, '#94a3b8');
        r(bowX + 4, 3, 11, 2, '#94a3b8');
        r(bowX + 4, 0, 15, 1, '#cbd5e1');
        // Animated traveling telemetry pulse
        const nodePos = Math.floor(this.time * 10) % 10;
        r(bowX + 5 + nodePos, 0, 2, 1, '#22d3ee');
        r(bowX + 15, -4, 2, 1, '#38bdf8');
        r(bowX + 15, 4, 2, 1, '#38bdf8');
      } else {
        // Tier 4: Sovereign AI Quantum-Telemetry Spire + holographic scan arcs
        r(bowX, -5, 5, 11, '#94a3b8');
        r(bowX + 5, -5, 13, 2, '#cbd5e1');
        r(bowX + 5, 4, 13, 2, '#cbd5e1');
        r(bowX + 5, -1, 19, 3, '#64748b');
        r(bowX + 7, 0, 18, 1, '#e0f2fe');
        r(bowX + 24, 0, 3, 1, '#22d3ee');
        // Animated quantum emitter nodes
        const wave = Math.floor(this.time * 12) % 3;
        r(bowX + 18, -5, 2, 2, '#38bdf8');
        r(bowX + 18, 4, 2, 2, '#38bdf8');
        // Holographic forward scan arcs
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

      // Aspect-preserving cover scale so pixel squares remain uniform 1:1 with zero stretch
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
