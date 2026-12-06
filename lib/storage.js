'use strict';

const fs = require('fs');
const path = require('path');
const { sanitizeEmail } = require('./auth');

const SAVES_DIR = path.join(__dirname, '..', 'data', 'saves');

/**
 * Ensure the saves directory exists on disk.
 */
function ensureSavesDir() {
  fs.mkdirSync(SAVES_DIR, { recursive: true });
}

/**
 * Compute the absolute save file path for a player's email, guarded against path traversal.
 * @param {string} email
 * @returns {string}
 */
function getSaveFilePath(email) {
  ensureSavesDir();
  const safeName = sanitizeEmail(email);
  const resolved = path.resolve(SAVES_DIR, `${safeName}.json`);
  const baseDir = path.resolve(SAVES_DIR);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Resolved save path escaped saves directory');
  }
  return resolved;
}

/**
 * Read a player's JSON save from disk, or return null if none exists or corrupted.
 * @param {string} email
 * @returns {object | null}
 */
function loadSave(email) {
  const filePath = getSaveFilePath(email);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (err) {
    console.error(`[storage] Failed to parse save for ${email}:`, err.message);
    return null;
  }
}

/**
 * Persist a player's save atomically (write temp file, then rename).
 * @param {string} email
 * @param {object} state
 */
function writeSave(email, state) {
  const filePath = getSaveFilePath(email);
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const serialized = JSON.stringify(state, null, 2);

  fs.writeFileSync(tempPath, serialized, 'utf8');
  fs.renameSync(tempPath, filePath);
}

module.exports = {
  SAVES_DIR,
  ensureSavesDir,
  getSaveFilePath,
  loadSave,
  writeSave,
};
