'use strict';

const path = require('path');
const express = require('express');
const { resolvePlayerMiddleware } = require('./lib/auth');
const { ensureSavesDir, loadSave, writeSave } = require('./lib/storage');
const { ensureLoreDir } = require('./lib/loreRepository');
const {
  LORE_MILESTONE_INTERVAL_LY,
  createInitialState,
  normalizeState,
  advanceSimulation,
  applyAction,
  getCatalog,
  buildLoreCatalogForState,
} = require('./lib/gameEngine');

const PORT = Number(process.env.PORT) || 3002;
const HOST = process.env.HOST || '0.0.0.0';

ensureSavesDir();
ensureLoreDir();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

// Public health check for launch scripts & reverse proxies
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Idler1',
    port: PORT,
    timestamp: Date.now(),
  });
});

// Load or initialize player save and compute offline catch-up
app.get('/api/state', resolvePlayerMiddleware, (req, res) => {
  try {
    const now = Date.now();
    const { email } = req.player;
    const rawSave = loadSave(email);
    const isNewPlayer = !rawSave;

    const state = isNewPlayer
      ? createInitialState(email, now)
      : normalizeState(rawSave, email, now);

    const recap = isNewPlayer ? null : advanceSimulation(state, now);
    writeSave(email, state);

    const hasNotableOfflineProgress =
      recap &&
      (recap.elapsedMs >= 5000 ||
        recap.completedMissions.length > 0 ||
        recap.completedMissionCount > 0 ||
        recap.totalFabricated > 0 ||
        recap.aiCoresGained > 0 ||
        (recap.unlockedLore && recap.unlockedLore.length > 0) ||
        (recap.decryptedCaches && recap.decryptedCaches.length > 0));

    res.json({
      ok: true,
      isNewPlayer,
      player: req.player,
      state,
      catalog: getCatalog(state),
      serverTime: now,
      offlineRecap: hasNotableOfflineProgress ? recap : null,
      unlockedLore: recap?.unlockedLore || [],
    });
  } catch (err) {
    console.error('[GET /api/state] Error:', err);
    res.status(500).json({ ok: false, error: 'Failed to load player state.' });
  }
});

// Read modular lore repository status & unlocked signals for authenticated player
app.get('/api/lore', resolvePlayerMiddleware, (req, res) => {
  try {
    const now = Date.now();
    const { email } = req.player;
    const rawSave = loadSave(email);
    const state = rawSave
      ? normalizeState(rawSave, email, now)
      : createInitialState(email, now);

    res.json({
      ok: true,
      lore: buildLoreCatalogForState(state, LORE_MILESTONE_INTERVAL_LY),
      activeBonuses: state.lore?.activeBonuses || {},
    });
  } catch (err) {
    console.error('[GET /api/lore] Error:', err);
    res.status(500).json({ ok: false, error: 'Failed to load lore archive.' });
  }
});

// Execute an authoritative game or dev action and persist save
app.post('/api/action', resolvePlayerMiddleware, (req, res) => {
  try {
    const now = Date.now();
    const { email } = req.player;
    const rawSave = loadSave(email);
    const state = rawSave
      ? normalizeState(rawSave, email, now)
      : createInitialState(email, now);

    const result = applyAction(state, req.body, now);
    writeSave(email, state);

    const loreCatalog = buildLoreCatalogForState(state, LORE_MILESTONE_INTERVAL_LY);

    if (!result.ok) {
      return res.status(400).json({
        ok: false,
        error: result.error,
        state,
        loreCatalog,
        serverTime: now,
        recap: result.liveRecap || null,
      });
    }

    res.json({
      ok: true,
      message: result.message || 'Action applied.',
      state,
      loreCatalog,
      serverTime: now,
      recap: result.liveRecap || null,
      offlineRecap: result.simulatedRecap || null,
      ascensionResult: result.ascensionResult || null,
    });
  } catch (err) {
    console.error('[POST /api/action] Error:', err);
    res.status(500).json({ ok: false, error: 'Failed to process action.' });
  }
});

// Periodic heartbeat sync to commit live timers & resources to disk
app.post('/api/sync', resolvePlayerMiddleware, (req, res) => {
  try {
    const now = Date.now();
    const { email } = req.player;
    const rawSave = loadSave(email);
    const state = rawSave
      ? normalizeState(rawSave, email, now)
      : createInitialState(email, now);

    const recap = advanceSimulation(state, now);
    writeSave(email, state);

    res.json({
      ok: true,
      state,
      loreCatalog: buildLoreCatalogForState(state, LORE_MILESTONE_INTERVAL_LY),
      serverTime: now,
      recap,
    });
  } catch (err) {
    console.error('[POST /api/sync] Error:', err);
    res.status(500).json({ ok: false, error: 'Failed to sync state.' });
  }
});

// Serve frontend static assets
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir, { extensions: ['html'] }));

// SPA fallback for root and unknown non-API routes
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[Idler1] Server listening on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`[Idler1] Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
