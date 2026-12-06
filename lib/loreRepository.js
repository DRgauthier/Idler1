'use strict';

const fs = require('fs');
const path = require('path');

const LORE_DIR = path.join(__dirname, '..', 'data', 'lore');

const DEFAULT_CATEGORY_ORDER = [
  'Distress Beacons',
  'Ark Flight Logs',
  'Derelict Probes',
  'Precursor Signals',
];

const BONUS_TYPE_ALIASES = {
  passive_mat_pct: 'passive_mat_pct',
  passivematpct: 'passive_mat_pct',
  passive_materials_pct: 'passive_mat_pct',
  passive_material_fabrication_pct: 'passive_mat_pct',
  mat_fabrication_pct: 'passive_mat_pct',

  space_mission_duration_pct: 'space_mission_duration_pct',
  spacemissiondurationpct: 'space_mission_duration_pct',
  space_duration_pct: 'space_mission_duration_pct',

  credit_reward_pct: 'credit_reward_pct',
  creditrewardpct: 'credit_reward_pct',
  credits_reward_pct: 'credit_reward_pct',
  credit_yield_pct: 'credit_reward_pct',

  ai_core_fragment: 'ai_core_fragment',
  aicorefragment: 'ai_core_fragment',
  ai_core_fragments: 'ai_core_fragment',
  ai_core_grant: 'ai_core_fragment',
  aicoregrant: 'ai_core_fragment',
  ai_cores: 'ai_core_fragment',
};

let cacheSignature = '';
let cachedEntries = [];

function ensureLoreDir() {
  fs.mkdirSync(LORE_DIR, { recursive: true });
}

function normalizeBonusType(rawType) {
  const cleaned = String(rawType || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return BONUS_TYPE_ALIASES[cleaned] || cleaned || 'passive_mat_pct';
}

function formatBonusLabel(bonusType, bonusValue) {
  const num = Number(bonusValue) || 0;
  const absNum = Math.abs(num);

  switch (bonusType) {
    case 'passive_mat_pct':
      return `+${absNum}% Passive Material Fabrication`;
    case 'space_mission_duration_pct':
      return `-${absNum}% Space Mission Duration`;
    case 'credit_reward_pct':
      return `+${absNum}% Credit Reward Yields`;
    case 'ai_core_fragment':
      return `+${absNum} AI Core Fragment${absNum === 1 ? '' : 's'}`;
    default:
      return `${num >= 0 ? '+' : ''}${num} ${bonusType}`;
  }
}

/**
 * Parse a modular .txt or .json lore file into a normalized entry.
 * Supports:
 * - Pure JSON files (.json or JSON-formatted .txt)
 * - Key: Value metadata headers followed by `---` (or blank line) and flavorText body
 */
function parseLoreFile(filename, rawContent) {
  const trimmed = String(rawContent || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed) return null;

  const fallbackId = path.basename(filename, path.extname(filename));
  let parsed = null;

  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      if (json && typeof json === 'object') {
        parsed = {
          id: json.id,
          category: json.category,
          title: json.title,
          flavorText: json.flavorText ?? json.flavor_text ?? json.text ?? '',
          bonusType: json.bonusType ?? json.bonus_type,
          bonusValue: json.bonusValue ?? json.bonus_value,
          bonusLabel: json.bonusLabel ?? json.bonus_label,
        };
      }
    } catch (err) {
      console.error(`[loreRepository] Failed to parse JSON lore file ${filename}:`, err.message);
      return null;
    }
  }

  if (!parsed) {
    const lines = trimmed.split(/\r?\n/);
    const meta = {};
    let bodyStartIndex = -1;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === '---') {
        bodyStartIndex = i + 1;
        break;
      }
      if (line.trim() === '') {
        bodyStartIndex = i + 1;
        break;
      }
      const sepIdx = line.indexOf(':');
      if (sepIdx === -1) {
        bodyStartIndex = i;
        break;
      }
      const key = line.slice(0, sepIdx).trim().toLowerCase().replace(/[\s_-]+/g, '');
      const val = line.slice(sepIdx + 1).trim();
      meta[key] = val;
    }

    const bodyText =
      bodyStartIndex >= 0 ? lines.slice(bodyStartIndex).join('\n').trim() : '';

    parsed = {
      id: meta.id,
      category: meta.category,
      title: meta.title,
      flavorText: meta.flavortext || bodyText,
      bonusType: meta.bonustype,
      bonusValue: meta.bonusvalue,
      bonusLabel: meta.bonuslabel,
    };
  }

  const id = String(parsed.id || fallbackId).trim();
  const category = String(parsed.category || 'Uncategorized Signals').trim();
  const title = String(parsed.title || id).trim();
  const flavorText = String(parsed.flavorText || '').trim();
  const bonusType = normalizeBonusType(parsed.bonusType);
  let bonusValue = Number(parsed.bonusValue);
  if (!Number.isFinite(bonusValue)) bonusValue = 0;

  // Keep space mission duration reduction signed negative for consistency
  if (bonusType === 'space_mission_duration_pct' && bonusValue > 0) {
    bonusValue = -bonusValue;
  }

  const bonusLabel = parsed.bonusLabel
    ? String(parsed.bonusLabel).trim()
    : formatBonusLabel(bonusType, bonusValue);

  return {
    id,
    filename,
    category,
    title,
    flavorText,
    bonusType,
    bonusValue,
    bonusLabel,
  };
}

function getCategoryRank(category) {
  const idx = DEFAULT_CATEGORY_ORDER.indexOf(category);
  return idx === -1 ? DEFAULT_CATEGORY_ORDER.length : idx;
}

/**
 * Load all lore entries from `data/lore/`, caching by file mtimes/sizes so
 * dropping new .txt or .json files into `data/lore/` is picked up automatically.
 */
function loadLoreRepository() {
  ensureLoreDir();

  let filenames;
  try {
    filenames = fs
      .readdirSync(LORE_DIR)
      .filter((name) => {
        if (name.startsWith('.')) return false;
        const lower = name.toLowerCase();
        if (lower === 'readme.txt' || lower === 'readme.md') return false;
        return lower.endsWith('.txt') || lower.endsWith('.json');
      })
      .sort((a, b) => a.localeCompare(b));
  } catch (err) {
    console.error('[loreRepository] Failed to scan lore directory:', err.message);
    return cachedEntries;
  }

  const sigParts = [];
  for (const name of filenames) {
    try {
      const stat = fs.statSync(path.join(LORE_DIR, name));
      sigParts.push(`${name}:${stat.mtimeMs}:${stat.size}`);
    } catch {
      // Skip vanished files
    }
  }
  const signature = sigParts.join('|');
  if (signature === cacheSignature && cachedEntries.length > 0) {
    return cachedEntries;
  }

  const entries = [];
  const seenIds = new Set();
  for (const name of filenames) {
    try {
      const raw = fs.readFileSync(path.join(LORE_DIR, name), 'utf8');
      const entry = parseLoreFile(name, raw);
      if (!entry || seenIds.has(entry.id)) continue;
      seenIds.add(entry.id);
      entries.push(entry);
    } catch (err) {
      console.error(`[loreRepository] Failed to read ${name}:`, err.message);
    }
  }

  entries.sort((a, b) => {
    const rankDiff = getCategoryRank(a.category) - getCategoryRank(b.category);
    if (rankDiff !== 0) return rankDiff;
    const catDiff = a.category.localeCompare(b.category);
    if (catDiff !== 0) return catDiff;
    return a.id.localeCompare(b.id);
  });

  cacheSignature = signature;
  cachedEntries = entries;
  return cachedEntries;
}

function getLoreById(id) {
  const entries = loadLoreRepository();
  return entries.find((e) => e.id === id) || null;
}

/**
 * Aggregate active bonuses from unlocked lore IDs.
 */
function computeLoreBonuses(unlockedIds = [], entries = loadLoreRepository()) {
  const unlockedSet = new Set(Array.isArray(unlockedIds) ? unlockedIds : []);
  const bonuses = {
    passiveMatPct: 0,
    spaceMissionDurationPct: 0,
    creditRewardPct: 0,
    aiCoreFragmentsGranted: 0,
  };

  for (const entry of entries) {
    if (!unlockedSet.has(entry.id)) continue;
    switch (entry.bonusType) {
      case 'passive_mat_pct':
        bonuses.passiveMatPct += Number(entry.bonusValue) || 0;
        break;
      case 'space_mission_duration_pct': {
        const val = Number(entry.bonusValue) || 0;
        bonuses.spaceMissionDurationPct += val > 0 ? -val : val;
        break;
      }
      case 'credit_reward_pct':
        bonuses.creditRewardPct += Number(entry.bonusValue) || 0;
        break;
      case 'ai_core_fragment':
        bonuses.aiCoreFragmentsGranted += Math.max(0, Math.round(Number(entry.bonusValue) || 0));
        break;
      default:
        break;
    }
  }

  bonuses.passiveMatPct = Math.round(bonuses.passiveMatPct * 100) / 100;
  bonuses.spaceMissionDurationPct = Math.round(bonuses.spaceMissionDurationPct * 100) / 100;
  bonuses.creditRewardPct = Math.round(bonuses.creditRewardPct * 100) / 100;

  return bonuses;
}

/**
 * Build a state-aware lore catalog: unlocked signals expose full flavor text & bonus details,
 * while locked signals expose only category/id stubs so players can track archive completion.
 */
function buildLoreCatalogForState(state, milestoneIntervalLy = 500) {
  const allEntries = loadLoreRepository();
  const unlockedIds = new Set(state?.lore?.unlockedIds || []);
  const metaById = new Map();
  for (const item of state?.lore?.unlockedEntries || []) {
    if (item && item.id) {
      metaById.set(item.id, item);
    }
  }

  const categoriesSet = new Set();
  const entries = allEntries.map((entry) => {
    categoriesSet.add(entry.category);
    if (unlockedIds.has(entry.id)) {
      const unlockMeta = metaById.get(entry.id) || {};
      return {
        id: entry.id,
        category: entry.category,
        title: entry.title,
        flavorText: entry.flavorText,
        bonusType: entry.bonusType,
        bonusValue: entry.bonusValue,
        bonusLabel: entry.bonusLabel,
        locked: false,
        unlockedAt: unlockMeta.unlockedAt || null,
        milestoneLy: unlockMeta.milestoneLy || null,
      };
    }
    return {
      id: entry.id,
      category: entry.category,
      locked: true,
    };
  });

  const categories = Array.from(categoriesSet).sort((a, b) => {
    const rankDiff = getCategoryRank(a) - getCategoryRank(b);
    return rankDiff !== 0 ? rankDiff : a.localeCompare(b);
  });

  return {
    milestoneIntervalLy,
    totalCount: allEntries.length,
    unlockedCount: entries.filter((e) => !e.locked).length,
    categories,
    entries,
  };
}

module.exports = {
  LORE_DIR,
  DEFAULT_CATEGORY_ORDER,
  ensureLoreDir,
  formatBonusLabel,
  parseLoreFile,
  loadLoreRepository,
  getLoreById,
  computeLoreBonuses,
  buildLoreCatalogForState,
};
