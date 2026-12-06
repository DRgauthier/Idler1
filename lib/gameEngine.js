'use strict';

const crypto = require('crypto');
const {
  loadLoreRepository,
  computeLoreBonuses,
  buildLoreCatalogForState,
} = require('./loreRepository');

const MAX_OFFLINE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days cap
const MAX_LOGS = 50;
const MAX_FAB_QUEUE = 8;
const HOMELAND_DISTANCE_LY = 12400;
const LORE_MILESTONE_INTERVAL_LY = 500;

const ENVIRONMENTS = [
  {
    id: 'starfield',
    name: 'Void Corridor',
    subtitle: 'Deep Multi-Layer Starfield',
  },
  {
    id: 'nebula',
    name: 'Amethyst Veil',
    subtitle: 'Ionized Purple Nebula Clouds',
  },
  {
    id: 'galaxies',
    name: 'Spiral Expanse',
    subtitle: 'Distant Galaxies & Clusters',
  },
  {
    id: 'asteroids',
    name: 'Shattered Belt',
    subtitle: 'Drifting Asteroid Field',
  },
];

const UNITS = {
  // Production Units
  droneFabricator: {
    id: 'droneFabricator',
    name: 'Drone Fabricator',
    role: 'Passive Harvester',
    group: 'fabricator',
    description: 'Autonomous hull-scavenger and alloy printer passively generating Materials (+0.8 MAT/s).',
    cost: { materials: 45, credits: 0 },
    buildMs: 16000,
    passiveMatPerSec: 0.8,
    req: {},
  },

  // Fighter Squadrons (Space Operations)
  reconDrone: {
    id: 'reconDrone',
    name: 'Recon Drone',
    role: 'Fighter Squadron',
    group: 'fighter',
    description: 'Fast unmanned scout craft deployed for perimeter patrols, lane sweeps, and void recon.',
    cost: { materials: 35, credits: 0 },
    buildMs: 14000,
    passiveMatPerSec: 0,
    req: {},
  },
  lightFighter: {
    id: 'lightFighter',
    name: 'Light Fighter',
    role: 'Fighter Squadron',
    group: 'fighter',
    description: 'Agile delta-wing interceptor engineered for asteroid escorts and raider sweeps.',
    cost: { materials: 65, credits: 0 },
    buildMs: 22000,
    passiveMatPerSec: 0,
    req: {},
  },
  heavyBomber: {
    id: 'heavyBomber',
    name: 'Heavy Bomber',
    role: 'Fighter Squadron',
    group: 'fighter',
    description: 'Armored twin-engine ordnance craft built for high-yield deep-space strike runs.',
    cost: { materials: 120, credits: 0 },
    buildMs: 36000,
    passiveMatPerSec: 0,
    req: { hangarTier: 2 },
  },

  // Boarding / Ground Walkers (Planetary & Station Infiltrations)
  scoutUnit: {
    id: 'scoutUnit',
    name: 'Scout Unit',
    role: 'Ground Walker',
    group: 'walker',
    description: 'Nimble bipedal breach walker for derelict station sweeps and reconnaissance drops.',
    cost: { materials: 40, credits: 0 },
    buildMs: 16000,
    passiveMatPerSec: 0,
    req: {},
  },
  heavyWalker: {
    id: 'heavyWalker',
    name: 'Heavy Walker',
    role: 'Ground Walker',
    group: 'walker',
    description: 'Plated assault mech designed to crack fortified planetary outposts and bulkheads.',
    cost: { materials: 80, credits: 0 },
    buildMs: 26000,
    passiveMatPerSec: 0,
    req: {},
  },
  infiltrationDrone: {
    id: 'infiltrationDrone',
    name: 'Infiltration Drone',
    role: 'Ground Walker',
    group: 'walker',
    description: 'Stealth cyber-breach chassis specialized in extracting intact AI Core Fragments.',
    cost: { materials: 115, credits: 0 },
    buildMs: 34000,
    passiveMatPerSec: 0,
    req: { hangarTier: 2 },
  },
};

const UNIT_IDS = Object.keys(UNITS);

const MISSIONS = [
  // =========================================================
  // Category 1: Space Operations (Require Fighter Squadrons)
  // Rewards: Materials & Credits (+ Homeland LY progress)
  // =========================================================
  {
    id: 'space_patrol',
    title: 'Sector Perimeter Patrol',
    opType: 'Patrol',
    category: 'space',
    autoRelaunchEligible: true,
    description: 'Sweep nearby transit lanes with fast Recon Drones to reclaim drifting alloy pods.',
    requirements: [{ unitType: 'reconDrone', count: 2 }],
    durationMs: 30000,
    riskLevel: 'low',
    baseSuccessRate: 0.94,
    req: {},
    baseRewards: { materials: 58, credits: 36, aiCores: 0, distanceLy: 14 },
  },
  {
    id: 'asteroid_mining',
    title: 'Asteroid Belt Mining',
    opType: 'Mining Escort',
    category: 'space',
    autoRelaunchEligible: true,
    description: 'Escort autonomous ore harvesters through a dense silicate belt rich in hull alloys.',
    requirements: [
      { unitType: 'reconDrone', count: 1 },
      { unitType: 'lightFighter', count: 1 },
    ],
    durationMs: 75000,
    riskLevel: 'moderate',
    baseSuccessRate: 0.87,
    req: {},
    baseRewards: { materials: 140, credits: 78, aiCores: 0, distanceLy: 28 },
  },
  {
    id: 'void_recon',
    title: 'Deep Void Recon',
    opType: 'Void Recon',
    category: 'space',
    description: 'Chart uncharted signal corridors and relay high-value telemetry back to ARK-09.',
    requirements: [
      { unitType: 'reconDrone', count: 1 },
      { unitType: 'lightFighter', count: 2 },
    ],
    durationMs: 150000,
    riskLevel: 'elevated',
    baseSuccessRate: 0.81,
    req: { sensorTier: 2 },
    baseRewards: { materials: 225, credits: 195, aiCores: 0, distanceLy: 78 },
  },
  {
    id: 'flotilla_strike',
    title: 'Corsair Supply Strike',
    opType: 'Heavy Strike',
    category: 'space',
    description: 'Launch Heavy Bombers with fighter escort to crack an automated raider cache.',
    requirements: [
      { unitType: 'heavyBomber', count: 1 },
      { unitType: 'lightFighter', count: 2 },
    ],
    durationMs: 240000,
    riskLevel: 'high',
    baseSuccessRate: 0.74,
    req: { hangarTier: 2 },
    baseRewards: { materials: 410, credits: 325, aiCores: 0, distanceLy: 125 },
  },

  // =========================================================
  // Category 2: Ground & Station Infiltrations (Require Ground Walkers)
  // Rewards: Credits & AI Core Fragments (+ Homeland LY progress)
  // =========================================================
  {
    id: 'derelict_station',
    title: 'Derelict Station Sweep',
    opType: 'Derelict Station',
    category: 'ground',
    description: 'Drop Scout Units into a dead orbital relay to strip ledger drives and dormant core shards.',
    requirements: [{ unitType: 'scoutUnit', count: 2 }],
    durationMs: 45000,
    riskLevel: 'low',
    baseSuccessRate: 0.92,
    req: {},
    baseRewards: { materials: 0, credits: 72, aiCores: 1, distanceLy: 16 },
  },
  {
    id: 'planetary_outpost',
    title: 'Planetary Outpost Breach',
    opType: 'Planetary Outpost',
    category: 'ground',
    description: 'Deploy Scout and Heavy Walkers onto a frozen moon outpost to breach encrypted core vaults.',
    requirements: [
      { unitType: 'scoutUnit', count: 1 },
      { unitType: 'heavyWalker', count: 1 },
    ],
    durationMs: 105000,
    riskLevel: 'moderate',
    baseSuccessRate: 0.85,
    req: {},
    baseRewards: { materials: 0, credits: 160, aiCores: 2, distanceLy: 40 },
  },
  {
    id: 'station_vault',
    title: 'Orbital Vault Infiltration',
    opType: 'Derelict Station',
    category: 'ground',
    description: 'Pair stealth Infiltration Drones with a Heavy Walker to bypass automated bulkhead grids.',
    requirements: [
      { unitType: 'infiltrationDrone', count: 1 },
      { unitType: 'heavyWalker', count: 1 },
    ],
    durationMs: 180000,
    riskLevel: 'elevated',
    baseSuccessRate: 0.79,
    req: { hangarTier: 2 },
    baseRewards: { materials: 0, credits: 285, aiCores: 4, distanceLy: 86 },
  },
  {
    id: 'citadel_infiltration',
    title: 'Planetary Citadel Extraction',
    opType: 'Planetary Outpost',
    category: 'ground',
    description: 'Infiltrate a heavily defended planetary archive to extract pristine high-density AI Core Fragments.',
    requirements: [
      { unitType: 'infiltrationDrone', count: 2 },
      { unitType: 'heavyWalker', count: 2 },
    ],
    durationMs: 300000,
    riskLevel: 'high',
    baseSuccessRate: 0.72,
    req: { armorTier: 2 },
    baseRewards: { materials: 0, credits: 470, aiCores: 7, distanceLy: 148 },
  },
];

const AUTO_RELAUNCH_MISSION_IDS = MISSIONS.filter((m) => m.autoRelaunchEligible).map((m) => m.id);

const REPEATABLE_CACHE_POOL = [
  {
    id: 'cache_alloy_beacon',
    category: 'Encrypted Cache',
    title: 'Encrypted Alloy Relay Cache',
    bonusType: 'passive_mat_pct',
    bonusValue: 0.5,
    bonusLabel: '+0.5% Passive Material Fabrication (Permanent)',
    instantReward: { materials: 180, credits: 0, aiCores: 0 },
  },
  {
    id: 'cache_slipstream_telemetry',
    category: 'Encrypted Cache',
    title: 'Slipstream Vector Telemetry Packet',
    bonusType: 'space_mission_duration_pct',
    bonusValue: -0.5,
    bonusLabel: '-0.5% Space Mission Duration (Permanent)',
    instantReward: { materials: 100, credits: 100, aiCores: 0 },
  },
  {
    id: 'cache_trade_ledger',
    category: 'Encrypted Cache',
    title: 'Encrypted Sector Trade Ledger',
    bonusType: 'credit_reward_pct',
    bonusValue: 0.5,
    bonusLabel: '+0.5% Credit Reward Yields (Permanent)',
    instantReward: { materials: 0, credits: 180, aiCores: 0 },
  },
  {
    id: 'cache_core_shard',
    category: 'Encrypted Cache',
    title: 'Dormant Neural Lattice Shard',
    bonusType: 'ai_core_fragment',
    bonusValue: 1,
    bonusLabel: '+1 AI Core Fragment & +0.5% Passive MAT (Permanent)',
    instantReward: { materials: 80, credits: 80, aiCores: 1 },
    extraPassiveMatPct: 0.5,
  },
];

const SHIP_UPGRADES = {
  armorTier: {
    id: 'armorTier',
    name: 'Hull Armor',
    maxTier: 4,
    tierNames: [
      'Adrift Chassis',
      'Reinforced Hull Plating',
      'Heavy Armor & Core Accents',
      'Aegis Sovereign Carapace',
    ],
    effect: '+1 Active Mission Slot & +3% Mission Success per tier. Upgrades hull plating & core lighting.',
    costs: [
      null,
      { materials: 140, credits: 80, aiCores: 0 },
      { materials: 320, credits: 210, aiCores: 4 },
      { materials: 640, credits: 440, aiCores: 12 },
    ],
  },
  hangarTier: {
    id: 'hangarTier',
    name: 'Hangar Bays',
    maxTier: 4,
    tierNames: [
      'Baseline Ventral Hatch',
      'Side Hangar Pod Wings',
      'Dual Armored Flight Decks',
      'Orbital Carrier Gantry',
    ],
    effect: '+8 Max Unit Capacity, +15% Fabrication Speed & unlocks Heavy Bombers / Infiltration Drones at T2.',
    costs: [
      null,
      { materials: 150, credits: 90, aiCores: 0 },
      { materials: 340, credits: 220, aiCores: 4 },
      { materials: 680, credits: 460, aiCores: 12 },
    ],
  },
  engineTier: {
    id: 'engineTier',
    name: 'Engine Matrix',
    maxTier: 4,
    tierNames: [
      'Single Ion Flare',
      'Dual Thruster Matrix',
      'Quad Vector Drive',
      'Singularity Overdrive',
    ],
    effect: '+20 LY/hr Cruise Speed & -10% Mission Duration per tier. Upgrades thruster plumes & trails.',
    costs: [
      null,
      { materials: 130, credits: 85, aiCores: 0 },
      { materials: 300, credits: 200, aiCores: 3 },
      { materials: 600, credits: 430, aiCores: 10 },
    ],
  },
  sensorTier: {
    id: 'sensorTier',
    name: 'Forward Sensor Array',
    maxTier: 4,
    tierNames: [
      'Stub Telemetry Mast',
      'Dual Lidar Dish',
      'Extended Deep Array',
      'Quantum Telemetry Spire',
    ],
    effect: '+18% Mission Rewards, +2% Success Rate & unlocks Deep Void Recon at T2. Extends bow array.',
    costs: [
      null,
      { materials: 125, credits: 95, aiCores: 0 },
      { materials: 280, credits: 220, aiCores: 3 },
      { materials: 560, credits: 450, aiCores: 10 },
    ],
  },
};

const TECH_UPGRADES = {
  fighterTech: {
    id: 'fighterTech',
    name: 'Fighter Targeting Matrix',
    maxTier: 5,
    effect: '+20% Space Operations rewards & +2.5% Space Mission success rate per tier.',
    baseCost: { materials: 70, credits: 65, aiCores: 1 },
    scale: 1.75,
  },
  walkerTech: {
    id: 'walkerTech',
    name: 'Walker Breach Servos',
    maxTier: 5,
    effect: '+20% Ground Infiltration Credits & +2.5% Infiltration success rate per tier.',
    baseCost: { materials: 75, credits: 60, aiCores: 1 },
    scale: 1.75,
  },
  coreFabricationTech: {
    id: 'coreFabricationTech',
    name: 'AI Core Auto-Forge',
    maxTier: 5,
    effect: '+20% Drone Fabricator MAT/s yield & +10% unit fabrication speed per tier.',
    baseCost: { materials: 60, credits: 90, aiCores: 2 },
    scale: 1.8,
  },
};

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function deterministicRoll(seedText) {
  const digest = crypto.createHash('sha256').update(String(seedText)).digest();
  return digest.readUInt32BE(0) / 0xffffffff;
}

function getTechUpgradeCost(techId, currentTier) {
  const def = TECH_UPGRADES[techId];
  if (!def || currentTier >= def.maxTier) return null;
  const mult = Math.pow(def.scale, currentTier - 1);
  return {
    materials: Math.round(def.baseCost.materials * mult),
    credits: Math.round(def.baseCost.credits * mult),
    aiCores: Math.max(1, Math.round(def.baseCost.aiCores * Math.pow(1.6, currentTier - 1))),
  };
}

function getFleetCapacity(state) {
  return 12 + (state.mothership.hangarTier - 1) * 8;
}

function getTotalFleetCount(state) {
  const f = state.fleet || {};
  let total = 0;
  for (const id of UNIT_IDS) {
    total += Number(f[id]) || 0;
  }
  return total;
}

function getMaxActiveMissions(state) {
  return 1 + state.mothership.armorTier; // T1: 2 slots, T4: 5 slots
}

function getFabricationSpeedMultiplier(state) {
  const hangarBonus = 1 + (state.mothership.hangarTier - 1) * 0.15;
  const forgeBonus = 1 + ((state.tech?.coreFabricationTech || 1) - 1) * 0.1;
  return hangarBonus * forgeBonus;
}

const PRESTIGE_MAT_DIVISOR = 1500;
const PRESTIGE_LY_DIVISOR = 500;
const PRESTIGE_EXPONENT = 0.85;

function getMetaCoreBonuses(state) {
  const metaCores = Math.max(0, Math.floor(Number(state?.metaCores) || 0));
  return {
    metaCores,
    yieldBonusPct: metaCores * 10,
    cruiseSpeedBonusPct: metaCores * 5,
    yieldMult: 1 + metaCores * 0.1,
    cruiseSpeedMult: 1 + metaCores * 0.05,
  };
}

function computePendingAscensionCores(state) {
  const cycleMat = Math.max(0, Number(state?.cycleStats?.materialsEarned) || 0);
  const cycleLy = Math.max(
    0,
    Number(state?.cycleStats?.distanceTraveledLy ?? state?.mothership?.distanceTraveledLy) || 0
  );
  const score = cycleMat / PRESTIGE_MAT_DIVISOR + cycleLy / PRESTIGE_LY_DIVISOR;
  const pendingCores = score < 1 ? 0 : Math.floor(Math.pow(score, PRESTIGE_EXPONENT));
  const nextCoreTargetScore = Math.pow(pendingCores + 1, 1 / PRESTIGE_EXPONENT);
  const prevCoreTargetScore =
    pendingCores === 0 ? 0 : Math.pow(pendingCores, 1 / PRESTIGE_EXPONENT);
  const span = Math.max(0.0001, nextCoreTargetScore - prevCoreTargetScore);
  const nextCoreProgressPct = Math.max(
    0,
    Math.min(100, ((score - prevCoreTargetScore) / span) * 100)
  );
  return {
    pendingCores,
    score: Math.round(score * 100) / 100,
    nextCoreProgressPct: Math.round(nextCoreProgressPct * 10) / 10,
    cycleMat: Math.round(cycleMat),
    cycleLy: Math.round(cycleLy * 10) / 10,
  };
}

function combineLoreBonuses(seededBonuses, cacheBonuses) {
  const base = seededBonuses || {};
  const cache = cacheBonuses || {};
  return {
    passiveMatPct:
      Math.round(((Number(base.passiveMatPct) || 0) + (Number(cache.passiveMatPct) || 0)) * 100) /
      100,
    spaceMissionDurationPct:
      Math.round(
        ((Number(base.spaceMissionDurationPct) || 0) +
          (Number(cache.spaceMissionDurationPct) || 0)) *
          100
      ) / 100,
    creditRewardPct:
      Math.round(
        ((Number(base.creditRewardPct) || 0) + (Number(cache.creditRewardPct) || 0)) * 100
      ) / 100,
    aiCoreFragmentsGranted:
      Math.max(0, Math.round(Number(base.aiCoreFragmentsGranted) || 0)) +
      Math.max(0, Math.round(Number(cache.aiCoreFragmentsGranted) || 0)),
  };
}

function getPassiveRates(state) {
  const forgeYieldMult = 1 + ((state.tech?.coreFabricationTech || 1) - 1) * 0.2;
  const loreMatMult = 1 + (Number(state.lore?.activeBonuses?.passiveMatPct) || 0) / 100;
  const meta = getMetaCoreBonuses(state);
  const matPerSec =
    (0.2 +
      (state.fleet?.droneFabricator || 0) * UNITS.droneFabricator.passiveMatPerSec * forgeYieldMult +
      (state.mothership.armorTier - 1) * 0.3) *
    loreMatMult *
    meta.yieldMult;
  const crdPerSec = (0.15 + (state.mothership.sensorTier - 1) * 0.25) * meta.yieldMult;
  const lyPerHour = 20 * state.mothership.engineTier * meta.cruiseSpeedMult;
  return { matPerSec, crdPerSec, lyPerHour };
}

function getAssignedUnitCounts(state) {
  const assigned = {};
  for (const id of UNIT_IDS) {
    assigned[id] = 0;
  }
  for (const m of state.activeMissions || []) {
    if (Array.isArray(m.requirements)) {
      for (const req of m.requirements) {
        if (assigned[req.unitType] !== undefined) {
          assigned[req.unitType] += Number(req.count) || 0;
        }
      }
    } else if (m.unitType && assigned[m.unitType] !== undefined) {
      assigned[m.unitType] += Number(m.unitCount) || 0;
    }
  }
  return assigned;
}

function computeMissionDetails(state, missionDef) {
  const engineReduction = Math.max(0.55, 1 - (state.mothership.engineTier - 1) * 0.1);
  const loreSpaceDurationMult =
    missionDef.category === 'space'
      ? Math.max(0.5, 1 + (Number(state.lore?.activeBonuses?.spaceMissionDurationPct) || 0) / 100)
      : 1;
  const durationMs = Math.max(
    10000,
    Math.round(missionDef.durationMs * engineReduction * loreSpaceDurationMult)
  );

  const sensorMult = 1 + (state.mothership.sensorTier - 1) * 0.18;
  const techTier =
    missionDef.category === 'space'
      ? state.tech?.fighterTech || 1
      : state.tech?.walkerTech || 1;
  const categoryMult = 1 + (techTier - 1) * 0.2;
  const loreCreditMult = 1 + (Number(state.lore?.activeBonuses?.creditRewardPct) || 0) / 100;
  const meta = getMetaCoreBonuses(state);

  const successBonus =
    (state.mothership.armorTier - 1) * 0.03 +
    (state.mothership.sensorTier - 1) * 0.02 +
    (techTier - 1) * 0.025;
  const successChance = Math.min(0.98, Math.max(0.5, missionDef.baseSuccessRate + successBonus));

  // AI Core Fragments scale gently with sensor tier & infiltration tech
  const baseCores = Number(missionDef.baseRewards.aiCores) || 0;
  const coreBonus = baseCores > 0 ? Math.floor((state.mothership.sensorTier - 1) * 0.5) : 0;

  return {
    durationMs,
    riskLevel: missionDef.riskLevel,
    successChance: Math.round(successChance * 100) / 100,
    rewards: {
      materials: Math.round(
        (missionDef.baseRewards.materials || 0) * sensorMult * categoryMult * meta.yieldMult
      ),
      credits: Math.round(
        (missionDef.baseRewards.credits || 0) *
          sensorMult *
          categoryMult *
          loreCreditMult *
          meta.yieldMult
      ),
      aiCores: baseCores + coreBonus,
      distanceLy: Math.round(
        (missionDef.baseRewards.distanceLy || 0) *
          (1 + (state.mothership.sensorTier - 1) * 0.1) *
          meta.cruiseSpeedMult
      ),
    },
  };
}

function appendLog(state, type, text, ts = Date.now()) {
  if (!Array.isArray(state.logs)) state.logs = [];
  state.logs.unshift({ id: makeId('log'), ts, type, text });
  if (state.logs.length > MAX_LOGS) {
    state.logs.length = MAX_LOGS;
  }
}

function createDefaultCacheBonuses() {
  return {
    passiveMatPct: 0,
    spaceMissionDurationPct: 0,
    creditRewardPct: 0,
    aiCoreFragmentsGranted: 0,
  };
}

function createDefaultLoreState() {
  return {
    milestoneIntervalLy: LORE_MILESTONE_INTERVAL_LY,
    milestonesClaimed: 0,
    signalProgressLy: 0,
    repeatableCachesDecrypted: 0,
    cacheBonuses: createDefaultCacheBonuses(),
    unlockedIds: [],
    unlockedEntries: [],
    activeBonuses: createDefaultCacheBonuses(),
  };
}

function createDefaultAutoRelaunchState() {
  const map = {};
  for (const id of AUTO_RELAUNCH_MISSION_IDS) {
    map[id] = false;
  }
  return map;
}

function createDefaultCycleStats() {
  return {
    distanceTraveledLy: 0,
    materialsEarned: 0,
    creditsEarned: 0,
    missionsCompleted: 0,
  };
}

function createInitialState(email, now = Date.now()) {
  const state = {
    schemaVersion: 4,
    playerEmail: email,
    createdAt: now,
    lastUpdatedAt: now,
    ascensionCount: 0,
    metaCores: 0,
    autoRelaunch: createDefaultAutoRelaunchState(),
    mothership: {
      name: 'ARK-09 // NOMAD',
      armorTier: 1,
      engineTier: 1,
      sensorTier: 1,
      hangarTier: 1,
      distanceTotalLy: HOMELAND_DISTANCE_LY,
      distanceTraveledLy: 0,
    },
    resources: {
      materials: 160,
      credits: 80,
      aiCores: 0,
    },
    fleet: {
      droneFabricator: 2,
      reconDrone: 2,
      lightFighter: 1,
      heavyBomber: 0,
      scoutUnit: 2,
      heavyWalker: 1,
      infiltrationDrone: 0,
    },
    tech: {
      fighterTech: 1,
      walkerTech: 1,
      coreFabricationTech: 1,
    },
    activeMissions: [],
    fabricationQueue: [],
    lore: createDefaultLoreState(),
    environment: {
      current: 'starfield',
      autoCycle: true,
    },
    cycleStats: createDefaultCycleStats(),
    stats: {
      missionsCompleted: 0,
      optimalMissions: 0,
      contestedMissions: 0,
      unitsFabricated: 0,
      totalMaterialsEarned: 160,
      totalCreditsEarned: 80,
      totalAiCoresEarned: 0,
      totalDistanceTraveledLy: 0,
    },
    logs: [],
  };

  appendLog(
    state,
    'system',
    'AI Core online. Infinite deep-space drift engaged along ORIGIN-PRIME vector. Fabrication bays & squadrons standing by.',
    now
  );

  return state;
}

/**
 * Normalize loaded save data and cleanly migrate Milestone 1 / 2 / 3 saves to Milestone 4.
 */
function normalizeState(raw, email, now = Date.now()) {
  if (!raw || typeof raw !== 'object') {
    return createInitialState(email, now);
  }
  const base = createInitialState(email, now);
  const clampTier = (v, max) => Math.max(1, Math.min(max, Math.floor(Number(v) || 1)));
  const isLegacyV1 = (Number(raw.schemaVersion) || 1) < 2;

  // Migrate fleet counts smoothly if loading an existing v1 save
  let fleet;
  if (isLegacyV1) {
    const oldF = raw.fleet || {};
    const migratedFab = Math.max(2, (Number(oldF.salvageDrones) || 0) + (Number(oldF.crewModules) || 0));
    const oldInterceptors = Math.max(0, Number(oldF.interceptors) || 0);
    const oldAutomatons = Math.max(0, Number(oldF.automatons) || 0);
    fleet = {
      droneFabricator: migratedFab,
      reconDrone: Math.max(2, Math.ceil(oldInterceptors * 0.5)),
      lightFighter: Math.max(1, Math.floor(oldInterceptors * 0.5)),
      heavyBomber: 0,
      scoutUnit: Math.max(2, Math.ceil(oldAutomatons * 0.5)),
      heavyWalker: Math.max(1, Math.floor(oldAutomatons * 0.5)),
      infiltrationDrone: 0,
    };
  } else {
    fleet = {};
    for (const id of UNIT_IDS) {
      fleet[id] = Math.max(0, Math.floor(Number(raw.fleet?.[id] ?? base.fleet[id])));
    }
  }

  // Normalize active missions (convert any legacy single-unit mission entries)
  const rawMissions = Array.isArray(raw.activeMissions) ? raw.activeMissions : [];
  const activeMissions = rawMissions.map((m) => {
    let requirements = Array.isArray(m.requirements) ? m.requirements : [];
    if (requirements.length === 0 && m.unitType) {
      const mappedType =
        m.unitType === 'interceptors'
          ? 'lightFighter'
          : m.unitType === 'automatons'
            ? 'scoutUnit'
            : UNITS[m.unitType]
              ? m.unitType
              : 'reconDrone';
      requirements = [{ unitType: mappedType, count: Math.max(1, Number(m.unitCount) || 1) }];
    }
    return {
      id: m.id || makeId('msn'),
      missionId: m.missionId || 'space_patrol',
      title: m.title || 'Autonomous Operation',
      opType: m.opType || (m.category === 'ground' ? 'Infiltration' : 'Space Op'),
      category: m.category === 'ground' ? 'ground' : 'space',
      requirements,
      startedAt: Number(m.startedAt) || now,
      endsAt: Number(m.endsAt) || now + 30000,
      durationMs: Math.max(1000, Number(m.durationMs) || 30000),
      riskLevel: m.riskLevel || 'low',
      successChance: Number(m.successChance) || 0.9,
      rewards: {
        materials: Math.max(0, Number(m.rewards?.materials) || 0),
        credits: Math.max(0, Number(m.rewards?.credits) || 0),
        aiCores: Math.max(0, Number(m.rewards?.aiCores) || 0),
        distanceLy: Math.max(0, Number(m.rewards?.distanceLy) || 0),
      },
    };
  });

  // Normalize fabrication queue (remap legacy v1 unit types if present)
  const legacyUnitMap = {
    salvageDrones: 'droneFabricator',
    crewModules: 'droneFabricator',
    interceptors: 'lightFighter',
    automatons: 'scoutUnit',
  };
  const rawQueue = Array.isArray(raw.fabricationQueue) ? raw.fabricationQueue : [];
  const fabricationQueue = rawQueue
    .map((item) => {
      const mappedType = UNITS[item.unitType] ? item.unitType : legacyUnitMap[item.unitType];
      if (!mappedType || !UNITS[mappedType]) return null;
      return {
        id: item.id || makeId('fab'),
        unitType: mappedType,
        label: UNITS[mappedType].name,
        cost: item.cost || { ...UNITS[mappedType].cost },
        startedAt: Number(item.startedAt) || now,
        endsAt: Number(item.endsAt) || now + UNITS[mappedType].buildMs,
        durationMs: Math.max(1000, Number(item.durationMs) || UNITS[mappedType].buildMs),
      };
    })
    .filter(Boolean);

  const distanceTraveledLy = Math.max(0, Number(raw.mothership?.distanceTraveledLy) || 0);

  // Normalize Milestone 3/4 Lore state, repeatable cache bonuses & signalProgressLy
  const rawLore = raw.lore && typeof raw.lore === 'object' ? raw.lore : {};
  const unlockedIdSet = new Set(
    Array.isArray(rawLore.unlockedIds)
      ? rawLore.unlockedIds.map((id) => String(id).trim()).filter(Boolean)
      : []
  );
  const unlockedIds = Array.from(unlockedIdSet);
  const rawUnlockedEntries = Array.isArray(rawLore.unlockedEntries) ? rawLore.unlockedEntries : [];
  const entryMetaById = new Map();
  for (const item of rawUnlockedEntries) {
    if (item && typeof item === 'object' && item.id) {
      entryMetaById.set(String(item.id).trim(), {
        id: String(item.id).trim(),
        unlockedAt: Number(item.unlockedAt) || now,
        milestoneLy: Math.max(0, Number(item.milestoneLy) || 0),
      });
    }
  }
  const unlockedEntries = unlockedIds.map((id, idx) => {
    const existing = entryMetaById.get(id);
    if (existing) return existing;
    return {
      id,
      unlockedAt: now,
      milestoneLy: (idx + 1) * LORE_MILESTONE_INTERVAL_LY,
    };
  });

  const rawCacheBonuses =
    rawLore.cacheBonuses && typeof rawLore.cacheBonuses === 'object' ? rawLore.cacheBonuses : {};
  const cacheBonuses = {
    passiveMatPct: Math.max(0, Math.round((Number(rawCacheBonuses.passiveMatPct) || 0) * 100) / 100),
    spaceMissionDurationPct: Math.min(
      0,
      Math.round((Number(rawCacheBonuses.spaceMissionDurationPct) || 0) * 100) / 100
    ),
    creditRewardPct: Math.max(
      0,
      Math.round((Number(rawCacheBonuses.creditRewardPct) || 0) * 100) / 100
    ),
    aiCoreFragmentsGranted: Math.max(0, Math.floor(Number(rawCacheBonuses.aiCoreFragmentsGranted) || 0)),
  };

  const seededBonuses = computeLoreBonuses(unlockedIds);
  const combinedBonuses = combineLoreBonuses(seededBonuses, cacheBonuses);
  const milestonesClaimed = Math.max(
    unlockedIds.length,
    Math.floor(Number(rawLore.milestonesClaimed) || 0)
  );

  // Migrate signalProgressLy smoothly from v3 saves
  let signalProgressLy;
  if (Number.isFinite(Number(rawLore.signalProgressLy))) {
    signalProgressLy = Math.max(0, Number(rawLore.signalProgressLy));
  } else {
    const remainder = distanceTraveledLy - milestonesClaimed * LORE_MILESTONE_INTERVAL_LY;
    signalProgressLy =
      remainder >= 0
        ? remainder % LORE_MILESTONE_INTERVAL_LY
        : distanceTraveledLy % LORE_MILESTONE_INTERVAL_LY;
  }

  const lore = {
    milestoneIntervalLy: LORE_MILESTONE_INTERVAL_LY,
    milestonesClaimed,
    signalProgressLy,
    repeatableCachesDecrypted: Math.max(0, Math.floor(Number(rawLore.repeatableCachesDecrypted) || 0)),
    cacheBonuses,
    unlockedIds,
    unlockedEntries,
    activeBonuses: combinedBonuses,
  };

  // Normalize Milestone 4 auto-relaunch toggles
  const autoRelaunch = createDefaultAutoRelaunchState();
  if (raw.autoRelaunch && typeof raw.autoRelaunch === 'object') {
    for (const id of AUTO_RELAUNCH_MISSION_IDS) {
      autoRelaunch[id] = Boolean(raw.autoRelaunch[id]);
    }
  }

  const totalMaterialsEarned = Math.max(0, Number(raw.stats?.totalMaterialsEarned) || 0);
  const totalCreditsEarned = Math.max(0, Number(raw.stats?.totalCreditsEarned) || 0);
  const missionsCompleted = Math.max(0, Number(raw.stats?.missionsCompleted) || 0);

  // Normalize cycle stats (migrating existing v3 saves smoothly into Cycle 1)
  const rawCycle = raw.cycleStats && typeof raw.cycleStats === 'object' ? raw.cycleStats : null;
  const cycleStats = rawCycle
    ? {
        distanceTraveledLy: Math.max(
          0,
          Number(rawCycle.distanceTraveledLy ?? distanceTraveledLy) || 0
        ),
        materialsEarned: Math.max(0, Number(rawCycle.materialsEarned) || 0),
        creditsEarned: Math.max(0, Number(rawCycle.creditsEarned) || 0),
        missionsCompleted: Math.max(0, Math.floor(Number(rawCycle.missionsCompleted) || 0)),
      }
    : {
        distanceTraveledLy,
        materialsEarned: Math.max(0, totalMaterialsEarned - 160),
        creditsEarned: Math.max(0, totalCreditsEarned - 80),
        missionsCompleted,
      };

  const state = {
    schemaVersion: 4,
    playerEmail: email,
    createdAt: Number(raw.createdAt) || now,
    lastUpdatedAt: Number(raw.lastUpdatedAt) || now,
    ascensionCount: Math.max(0, Math.floor(Number(raw.ascensionCount) || 0)),
    metaCores: Math.max(0, Math.floor(Number(raw.metaCores) || 0)),
    autoRelaunch,
    mothership: {
      name: raw.mothership?.name || base.mothership.name,
      armorTier: clampTier(raw.mothership?.armorTier, 4),
      engineTier: clampTier(raw.mothership?.engineTier, 4),
      sensorTier: clampTier(raw.mothership?.sensorTier, 4),
      hangarTier: clampTier(raw.mothership?.hangarTier, 4),
      distanceTotalLy: Number(raw.mothership?.distanceTotalLy) || HOMELAND_DISTANCE_LY,
      distanceTraveledLy,
    },
    resources: {
      materials: Math.max(0, Number(raw.resources?.materials ?? base.resources.materials)),
      credits: Math.max(0, Number(raw.resources?.credits ?? base.resources.credits)),
      aiCores: Math.max(0, Number(raw.resources?.aiCores ?? 0)),
    },
    fleet,
    tech: {
      fighterTech: clampTier(raw.tech?.fighterTech ?? raw.tech?.interceptorTech, 5),
      walkerTech: clampTier(raw.tech?.walkerTech ?? raw.tech?.automatonTech, 5),
      coreFabricationTech: clampTier(raw.tech?.coreFabricationTech, 5),
    },
    activeMissions,
    fabricationQueue,
    lore,
    environment: {
      current: ENVIRONMENTS.some((e) => e.id === raw.environment?.current)
        ? raw.environment.current
        : 'starfield',
      autoCycle: raw.environment?.autoCycle !== false,
    },
    cycleStats,
    stats: {
      missionsCompleted,
      optimalMissions: Math.max(0, Number(raw.stats?.optimalMissions) || 0),
      contestedMissions: Math.max(0, Number(raw.stats?.contestedMissions) || 0),
      unitsFabricated: Math.max(0, Number(raw.stats?.unitsFabricated) || 0),
      totalMaterialsEarned,
      totalCreditsEarned,
      totalAiCoresEarned: Math.max(0, Number(raw.stats?.totalAiCoresEarned) || 0),
      totalDistanceTraveledLy: Math.max(
        distanceTraveledLy,
        Number(raw.stats?.totalDistanceTraveledLy) || distanceTraveledLy
      ),
    },
    logs: Array.isArray(raw.logs) ? raw.logs.slice(0, MAX_LOGS) : base.logs,
  };

  if (isLegacyV1) {
    appendLog(
      state,
      'system',
      'Fleet manifest upgraded to Milestone 2 architecture. Legacy chassis reassigned to modern Hangar squadrons.',
      now
    );
  }

  return state;
}

/**
 * Pick the next undiscovered lore entry from the modular data/lore/ repository.
 * Balances discoveries across categories so players encounter varied signal types.
 */
function pickNextLoreEntry(state, milestoneIndex) {
  const allEntries = loadLoreRepository();
  if (!allEntries.length) return null;

  const unlockedSet = new Set(state.lore?.unlockedIds || []);
  const locked = allEntries.filter((e) => !unlockedSet.has(e.id));
  if (locked.length === 0) return null;

  // Count how many entries have already been unlocked per category
  const unlockedPerCategory = new Map();
  for (const entry of allEntries) {
    if (unlockedSet.has(entry.id)) {
      unlockedPerCategory.set(
        entry.category,
        (unlockedPerCategory.get(entry.category) || 0) + 1
      );
    }
  }

  let minUnlockedInCat = Infinity;
  for (const entry of locked) {
    const count = unlockedPerCategory.get(entry.category) || 0;
    if (count < minUnlockedInCat) minUnlockedInCat = count;
  }

  const candidates = locked.filter(
    (entry) => (unlockedPerCategory.get(entry.category) || 0) === minUnlockedInCat
  );

  // Pick in repository category order for clean, predictable progression
  if (candidates.length === 1) return candidates[0];
  const roll = deterministicRoll(`${state.playerEmail}:lore:${milestoneIndex}`);
  const idx = Math.min(candidates.length - 1, Math.floor(roll * candidates.length));
  return candidates[idx];
}

function addDistanceTraveled(state, deltaLy) {
  const safeDelta = Math.max(0, Number(deltaLy) || 0);
  if (safeDelta <= 0) return;
  state.mothership.distanceTraveledLy =
    Math.max(0, Number(state.mothership.distanceTraveledLy) || 0) + safeDelta;
  if (!state.cycleStats) state.cycleStats = createDefaultCycleStats();
  state.cycleStats.distanceTraveledLy =
    Math.max(0, Number(state.cycleStats.distanceTraveledLy) || 0) + safeDelta;
  state.stats.totalDistanceTraveledLy =
    Math.max(0, Number(state.stats.totalDistanceTraveledLy) || 0) + safeDelta;
  if (!state.lore || typeof state.lore !== 'object') {
    state.lore = createDefaultLoreState();
  }
  state.lore.signalProgressLy = Math.max(0, Number(state.lore.signalProgressLy) || 0) + safeDelta;
}

/**
 * Roll a deterministic repeatable encrypted cache drop when all seeded data/lore/ files are unlocked.
 * Applies a permanent stacking telemetry buff plus an immediate resource salvage drop.
 */
function rollRepeatableCache(state, milestoneIndex, nowMs, recap) {
  const roll = deterministicRoll(`${state.playerEmail}:cache:${milestoneIndex}`);
  const idx = Math.min(REPEATABLE_CACHE_POOL.length - 1, Math.floor(roll * REPEATABLE_CACHE_POOL.length));
  const cache = REPEATABLE_CACHE_POOL[idx];

  if (!state.lore.cacheBonuses || typeof state.lore.cacheBonuses !== 'object') {
    state.lore.cacheBonuses = createDefaultCacheBonuses();
  }

  switch (cache.bonusType) {
    case 'passive_mat_pct':
      state.lore.cacheBonuses.passiveMatPct =
        Math.round((state.lore.cacheBonuses.passiveMatPct + cache.bonusValue) * 100) / 100;
      break;
    case 'space_mission_duration_pct':
      state.lore.cacheBonuses.spaceMissionDurationPct =
        Math.round((state.lore.cacheBonuses.spaceMissionDurationPct + cache.bonusValue) * 100) / 100;
      break;
    case 'credit_reward_pct':
      state.lore.cacheBonuses.creditRewardPct =
        Math.round((state.lore.cacheBonuses.creditRewardPct + cache.bonusValue) * 100) / 100;
      break;
    case 'ai_core_fragment':
      state.lore.cacheBonuses.aiCoreFragmentsGranted += Math.max(1, Math.round(cache.bonusValue));
      if (cache.extraPassiveMatPct) {
        state.lore.cacheBonuses.passiveMatPct =
          Math.round((state.lore.cacheBonuses.passiveMatPct + cache.extraPassiveMatPct) * 100) / 100;
      }
      break;
    default:
      break;
  }

  state.lore.repeatableCachesDecrypted = (Number(state.lore.repeatableCachesDecrypted) || 0) + 1;
  state.lore.activeBonuses = combineLoreBonuses(
    computeLoreBonuses(state.lore.unlockedIds),
    state.lore.cacheBonuses
  );

  const sensorScale = 1 + (state.mothership.sensorTier - 1) * 0.2;
  const meta = getMetaCoreBonuses(state);
  const matGrant = Math.round((cache.instantReward.materials || 0) * sensorScale * meta.yieldMult);
  const crdGrant = Math.round((cache.instantReward.credits || 0) * sensorScale * meta.yieldMult);
  const coreGrant = Math.max(0, Math.round(cache.instantReward.aiCores || 0));

  state.resources.materials += matGrant;
  state.resources.credits += crdGrant;
  state.resources.aiCores += coreGrant;
  state.stats.totalMaterialsEarned += matGrant;
  state.stats.totalCreditsEarned += crdGrant;
  state.stats.totalAiCoresEarned += coreGrant;
  if (!state.cycleStats) state.cycleStats = createDefaultCycleStats();
  state.cycleStats.materialsEarned += matGrant;
  state.cycleStats.creditsEarned += crdGrant;

  if (recap) {
    recap.materialsGained = (recap.materialsGained || 0) + matGrant;
    recap.creditsGained = (recap.creditsGained || 0) + crdGrant;
    recap.aiCoresGained = (recap.aiCoresGained || 0) + coreGrant;
  }

  const salvageParts = [];
  if (matGrant > 0) salvageParts.push(`+${matGrant} MAT`);
  if (crdGrant > 0) salvageParts.push(`+${crdGrant} CRD`);
  if (coreGrant > 0) salvageParts.push(`+${coreGrant} CORE`);

  const record = {
    id: `${cache.id}_${milestoneIndex}`,
    category: cache.category,
    title: cache.title,
    bonusType: cache.bonusType,
    bonusValue: cache.bonusValue,
    bonusLabel: cache.bonusLabel,
    salvageSummary: salvageParts.join(', '),
    rewards: { materials: matGrant, credits: crdGrant, aiCores: coreGrant },
    milestoneIndex,
    decryptedAt: nowMs,
    isRepeatableCache: true,
  };

  if (recap && Array.isArray(recap.decryptedCaches)) {
    recap.decryptedCaches.push(record);
    if (recap.decryptedCaches.length > 20) {
      recap.decryptedCaches.shift();
    }
    recap.decryptedCacheCount = (recap.decryptedCacheCount || 0) + 1;
  }

  appendLog(
    state,
    'lore',
    `ENCRYPTED CACHE DECRYPTED "${cache.title}" (${salvageParts.join(', ')}) — ${cache.bonusLabel}.`,
    nowMs
  );
}

/**
 * Evaluate infinite continuous signal decryption milestones (every 500 LY).
 * When signalProgressLy reaches 500 LY, unlocks the next undiscovered file from data/lore/
 * (or rolls a repeatable encrypted cache drop if all seeded files are unlocked), applies its
 * permanent passive buff, and resets progress cleanly to 0/500 LY (+ fractional overflow).
 */
function processLoreMilestones(state, nowMs, recap) {
  if (!state.lore || typeof state.lore !== 'object') {
    state.lore = createDefaultLoreState();
  }
  const interval = Math.max(
    50,
    Number(state.lore.milestoneIntervalLy) || LORE_MILESTONE_INTERVAL_LY
  );
  state.lore.milestoneIntervalLy = interval;

  let progress = Math.max(0, Number(state.lore.signalProgressLy) || 0);
  let safetyCounter = 0;

  while (progress >= interval && safetyCounter < 500) {
    progress -= interval;
    if (progress < 1e-6) progress = 0;
    safetyCounter += 1;

    const nextMilestoneIndex = (Number(state.lore.milestonesClaimed) || 0) + 1;
    state.lore.milestonesClaimed = nextMilestoneIndex;

    const entry = pickNextLoreEntry(state, nextMilestoneIndex);
    if (!entry) {
      rollRepeatableCache(state, nextMilestoneIndex, nowMs, recap);
      continue;
    }

    const milestoneLy = Math.max(interval, Math.round(state.mothership.distanceTraveledLy));

    if (!state.lore.unlockedIds.includes(entry.id)) {
      state.lore.unlockedIds.push(entry.id);
    }
    state.lore.unlockedEntries.push({
      id: entry.id,
      unlockedAt: nowMs,
      milestoneLy,
    });
    state.lore.activeBonuses = combineLoreBonuses(
      computeLoreBonuses(state.lore.unlockedIds),
      state.lore.cacheBonuses
    );

    // Instant one-time grant for AI Core Fragment precursor signals
    if (entry.bonusType === 'ai_core_fragment' && entry.bonusValue > 0) {
      const grant = Math.max(1, Math.round(entry.bonusValue));
      state.resources.aiCores += grant;
      state.stats.totalAiCoresEarned += grant;
      if (recap) {
        recap.aiCoresGained = (recap.aiCoresGained || 0) + grant;
      }
    }

    const decryptedRecord = {
      id: entry.id,
      category: entry.category,
      title: entry.title,
      flavorText: entry.flavorText,
      bonusType: entry.bonusType,
      bonusValue: entry.bonusValue,
      bonusLabel: entry.bonusLabel,
      unlockedAt: nowMs,
      milestoneLy,
    };

    if (recap && Array.isArray(recap.unlockedLore)) {
      recap.unlockedLore.push(decryptedRecord);
    }

    appendLog(
      state,
      'lore',
      `SIGNAL DECRYPTED [${entry.category}] "${entry.title}" (${milestoneLy.toLocaleString('en-US')} LY) — ${entry.bonusLabel}.`,
      nowMs
    );
  }

  state.lore.signalProgressLy = Math.round(progress * 1000) / 1000;
}

/**
 * Resolve an individual completed mission using its risk profile deterministically.
 */
function resolveMissionOutcome(mission) {
  const successChance = Math.min(0.98, Math.max(0.5, Number(mission.successChance) || 0.9));
  const roll = deterministicRoll(`${mission.id}:${mission.endsAt}`);

  const baseMat = Number(mission.rewards?.materials) || 0;
  const baseCrd = Number(mission.rewards?.credits) || 0;
  const baseCores = Number(mission.rewards?.aiCores) || 0;
  const baseLy = Number(mission.rewards?.distanceLy) || 0;

  let outcome = 'optimal';
  let mat = baseMat;
  let crd = baseCrd;
  let aiCores = baseCores;
  let ly = baseLy;

  if (roll <= successChance) {
    // Small critical salvage bonus for clean high-precision runs
    if (roll <= successChance * 0.14) {
      outcome = 'critical';
      mat = Math.round(baseMat * 1.25);
      crd = Math.round(baseCrd * 1.25);
      aiCores = baseCores > 0 ? baseCores + 1 : 0;
      ly = Math.round(baseLy * 1.15);
    }
  } else {
    // Contested extraction: heavy resistance forces partial salvage recall, zero permanent unit loss
    outcome = 'contested';
    mat = Math.round(baseMat * 0.6);
    crd = Math.round(baseCrd * 0.6);
    aiCores = baseCores > 0 ? Math.max(baseCores >= 2 ? 1 : 0, Math.floor(baseCores * 0.5)) : 0;
    ly = Math.round(baseLy * 0.6);
  }

  return {
    outcome,
    rewards: { materials: mat, credits: crd, aiCores, distanceLy: ly },
  };
}

function validateMissionLaunch(state, missionDef) {
  if (!missionDef) return { ok: false, error: 'Unknown mission.' };
  if (state.activeMissions.length >= getMaxActiveMissions(state)) {
    return { ok: false, error: 'All mission command slots are currently occupied.' };
  }
  if (missionDef.req.sensorTier && state.mothership.sensorTier < missionDef.req.sensorTier) {
    return { ok: false, error: `Requires Forward Sensor Array Tier ${missionDef.req.sensorTier}.` };
  }
  if (missionDef.req.hangarTier && state.mothership.hangarTier < missionDef.req.hangarTier) {
    return { ok: false, error: `Requires Hangar Bays Tier ${missionDef.req.hangarTier}.` };
  }
  if (missionDef.req.armorTier && state.mothership.armorTier < missionDef.req.armorTier) {
    return { ok: false, error: `Requires Hull Armor Tier ${missionDef.req.armorTier}.` };
  }
  const assigned = getAssignedUnitCounts(state);
  for (const req of missionDef.requirements) {
    const owned = state.fleet[req.unitType] || 0;
    const available = owned - (assigned[req.unitType] || 0);
    if (available < req.count) {
      const unitLabel = UNITS[req.unitType]?.name || req.unitType;
      return { ok: false, error: `Need ${req.count} idle ${unitLabel}(s) (${available} ready).` };
    }
  }
  return { ok: true };
}

function createActiveMissionInstance(state, missionDef, startedAt) {
  const details = computeMissionDetails(state, missionDef);
  return {
    id: makeId('msn'),
    missionId: missionDef.id,
    title: missionDef.title,
    opType: missionDef.opType,
    category: missionDef.category,
    requirements: missionDef.requirements.map((r) => ({ ...r })),
    startedAt,
    endsAt: startedAt + details.durationMs,
    durationMs: details.durationMs,
    riskLevel: details.riskLevel,
    successChance: details.successChance,
    rewards: details.rewards,
  };
}

function processFabricationUpTo(state, cutoffMs, recap) {
  while (state.fabricationQueue.length > 0) {
    const head = state.fabricationQueue[0];
    if (head.endsAt <= cutoffMs) {
      state.fabricationQueue.shift();
      const unitDef = UNITS[head.unitType];
      if (unitDef && state.fleet[head.unitType] !== undefined) {
        state.fleet[head.unitType] += 1;
        state.stats.unitsFabricated += 1;
        recap.fabricatedUnits[head.unitType] = (recap.fabricatedUnits[head.unitType] || 0) + 1;
        recap.totalFabricated += 1;

        appendLog(
          state,
          'fabrication',
          `Fabricated ${unitDef.name}. Unit online in Hangar Bay.`,
          head.endsAt
        );
      }

      if (state.fabricationQueue.length > 0) {
        const nextItem = state.fabricationQueue[0];
        if (!nextItem.startedAt || nextItem.startedAt > head.endsAt) {
          nextItem.startedAt = head.endsAt;
          nextItem.endsAt = head.endsAt + nextItem.durationMs;
        }
      }
    } else {
      break;
    }
  }
}

/**
 * Advance game state forward to `nowMs`, processing offline / elapsed time,
 * passive income, infinite drift, chronological mission completions with
 * Auto-Relaunch fleet routing, fabrication queue completions, and repeating
 * 500 LY signal decryption milestones.
 */
function advanceSimulation(state, nowMs = Date.now()) {
  const prevTs = Number(state.lastUpdatedAt) || nowMs;
  const rawElapsedMs = Math.max(0, nowMs - prevTs);
  const elapsedMs = Math.min(rawElapsedMs, MAX_OFFLINE_MS);
  const elapsedSec = elapsedMs / 1000;

  if (!state.cycleStats) state.cycleStats = createDefaultCycleStats();
  if (!state.autoRelaunch) state.autoRelaunch = createDefaultAutoRelaunchState();

  const recap = {
    elapsedMs,
    materialsGained: 0,
    creditsGained: 0,
    aiCoresGained: 0,
    distanceGained: 0,
    completedMissions: [],
    completedMissionCount: 0,
    autoRelaunchedMissions: [],
    fabricatedUnits: {},
    totalFabricated: 0,
    unlockedLore: [],
    decryptedCaches: [],
    decryptedCacheCount: 0,
  };

  if (elapsedMs > 0) {
    // 1. Passive Drone Fabricators, sensor relay trickle, and uncapped mothership drift
    const rates = getPassiveRates(state);
    const passiveMat = rates.matPerSec * elapsedSec;
    const passiveCrd = rates.crdPerSec * elapsedSec;
    const passiveLy = (rates.lyPerHour / 3600) * elapsedSec;

    state.resources.materials += passiveMat;
    state.resources.credits += passiveCrd;
    state.stats.totalMaterialsEarned += passiveMat;
    state.stats.totalCreditsEarned += passiveCrd;
    state.cycleStats.materialsEarned += passiveMat;
    state.cycleStats.creditsEarned += passiveCrd;
    addDistanceTraveled(state, passiveLy);

    recap.materialsGained += passiveMat;
    recap.creditsGained += passiveCrd;
    recap.distanceGained += passiveLy;
  }

  // 2. Resolve completed missions chronologically with Auto-Relaunch support
  let loopGuard = 0;
  while (loopGuard < 2000) {
    loopGuard += 1;
    let earliestIdx = -1;
    let earliestEndsAt = Infinity;
    for (let i = 0; i < state.activeMissions.length; i++) {
      const m = state.activeMissions[i];
      if (m.endsAt <= nowMs && m.endsAt < earliestEndsAt) {
        earliestEndsAt = m.endsAt;
        earliestIdx = i;
      }
    }
    if (earliestIdx === -1) break;

    const [mission] = state.activeMissions.splice(earliestIdx, 1);

    // Bring fabrication completions up to this event timestamp before evaluating docked squads
    processFabricationUpTo(state, mission.endsAt, recap);

    const resolved = resolveMissionOutcome(mission);
    const { materials: mat, credits: crd, aiCores, distanceLy: ly } = resolved.rewards;

    state.resources.materials += mat;
    state.resources.credits += crd;
    state.resources.aiCores += aiCores;
    state.stats.totalMaterialsEarned += mat;
    state.stats.totalCreditsEarned += crd;
    state.stats.totalAiCoresEarned += aiCores;
    state.stats.missionsCompleted += 1;
    state.cycleStats.materialsEarned += mat;
    state.cycleStats.creditsEarned += crd;
    state.cycleStats.missionsCompleted += 1;
    if (resolved.outcome === 'contested') {
      state.stats.contestedMissions += 1;
    } else {
      state.stats.optimalMissions += 1;
    }

    addDistanceTraveled(state, ly);

    recap.materialsGained += mat;
    recap.creditsGained += crd;
    recap.aiCoresGained += aiCores;
    recap.distanceGained += ly;
    recap.completedMissionCount += 1;

    const totalUnits = (mission.requirements || []).reduce((acc, r) => acc + (r.count || 0), 0) || 1;
    recap.completedMissions.push({
      id: mission.id,
      missionId: mission.missionId,
      title: mission.title,
      category: mission.category,
      outcome: resolved.outcome,
      unitCount: totalUnits,
      requirements: mission.requirements || [],
      rewards: resolved.rewards,
    });
    if (recap.completedMissions.length > 20) {
      recap.completedMissions.shift();
    }

    const rewardParts = [];
    if (mat > 0) rewardParts.push(`+${mat} MAT`);
    if (crd > 0) rewardParts.push(`+${crd} CRD`);
    if (aiCores > 0) rewardParts.push(`+${aiCores} CORE`);
    if (ly > 0) rewardParts.push(`+${ly} LY`);

    const outcomeLabel =
      resolved.outcome === 'critical'
        ? 'CRITICAL HAUL'
        : resolved.outcome === 'contested'
          ? 'CONTESTED RECALL'
          : 'COMPLETED';

    appendLog(
      state,
      mission.category === 'ground' ? 'infiltration' : 'mission',
      `${outcomeLabel} "${mission.title}": ${rewardParts.join(', ')}.`,
      mission.endsAt
    );

    // Automated Fleet Routing (Auto-Relaunch)
    if (state.autoRelaunch[mission.missionId]) {
      const missionDef = MISSIONS.find((m) => m.id === mission.missionId);
      if (missionDef?.autoRelaunchEligible && validateMissionLaunch(state, missionDef).ok) {
        const nextDetails = computeMissionDetails(state, missionDef);
        const remainingOfflineMs = Math.max(0, nowMs - mission.endsAt);
        const fullOfflineCycles = Math.floor(remainingOfflineMs / nextDetails.durationMs);

        // Batch large offline auto-relaunch streaks (e.g. hours/days away) cleanly in O(1)
        if (fullOfflineCycles > 40) {
          const successRate = nextDetails.successChance;
          const critCount = Math.floor(fullOfflineCycles * successRate * 0.14);
          const optimalCount = Math.max(0, Math.floor(fullOfflineCycles * successRate) - critCount);
          const contestedCount = Math.max(0, fullOfflineCycles - critCount - optimalCount);

          const baseMat = nextDetails.rewards.materials || 0;
          const baseCrd = nextDetails.rewards.credits || 0;
          const baseCores = nextDetails.rewards.aiCores || 0;
          const baseLy = nextDetails.rewards.distanceLy || 0;

          const batchMat =
            critCount * Math.round(baseMat * 1.25) +
            optimalCount * baseMat +
            contestedCount * Math.round(baseMat * 0.6);
          const batchCrd =
            critCount * Math.round(baseCrd * 1.25) +
            optimalCount * baseCrd +
            contestedCount * Math.round(baseCrd * 0.6);
          const batchCores =
            baseCores > 0
              ? critCount * (baseCores + 1) +
                optimalCount * baseCores +
                contestedCount * Math.max(baseCores >= 2 ? 1 : 0, Math.floor(baseCores * 0.5))
              : 0;
          const batchLy =
            critCount * Math.round(baseLy * 1.15) +
            optimalCount * baseLy +
            contestedCount * Math.round(baseLy * 0.6);

          state.resources.materials += batchMat;
          state.resources.credits += batchCrd;
          state.resources.aiCores += batchCores;
          state.stats.totalMaterialsEarned += batchMat;
          state.stats.totalCreditsEarned += batchCrd;
          state.stats.totalAiCoresEarned += batchCores;
          state.stats.missionsCompleted += fullOfflineCycles;
          state.stats.optimalMissions += critCount + optimalCount;
          state.stats.contestedMissions += contestedCount;
          state.cycleStats.materialsEarned += batchMat;
          state.cycleStats.creditsEarned += batchCrd;
          state.cycleStats.missionsCompleted += fullOfflineCycles;
          addDistanceTraveled(state, batchLy);

          recap.materialsGained += batchMat;
          recap.creditsGained += batchCrd;
          recap.aiCoresGained += batchCores;
          recap.distanceGained += batchLy;
          recap.completedMissionCount += fullOfflineCycles;

          const batchEndAt = mission.endsAt + fullOfflineCycles * nextDetails.durationMs;
          appendLog(
            state,
            'mission',
            `AUTO-DISPATCH SUMMARY: Completed ${fullOfflineCycles}x "${missionDef.title}" (+${batchMat} MAT, +${batchCrd} CRD, +${batchLy} LY).`,
            batchEndAt
          );

          const relaunched = createActiveMissionInstance(state, missionDef, batchEndAt);
          state.activeMissions.push(relaunched);
          recap.autoRelaunchedMissions.push({
            id: relaunched.id,
            missionId: missionDef.id,
            title: missionDef.title,
            category: missionDef.category,
            requirements: relaunched.requirements,
            unitCount: totalUnits,
          });
        } else {
          const relaunched = createActiveMissionInstance(state, missionDef, mission.endsAt);
          state.activeMissions.push(relaunched);
          if (relaunched.endsAt > nowMs) {
            recap.autoRelaunchedMissions.push({
              id: relaunched.id,
              missionId: missionDef.id,
              title: missionDef.title,
              category: missionDef.category,
              requirements: relaunched.requirements,
              unitCount: totalUnits,
            });
            appendLog(
              state,
              'mission',
              `AUTO-RELAUNCH: "${missionDef.title}" dispatched automatically from docked hangar bay.`,
              mission.endsAt
            );
          }
        }
      }
    }
  }

  // 3. Resolve remaining sequential fabrication queue items up to nowMs
  processFabricationUpTo(state, nowMs, recap);

  // 4. Evaluate distance traveled against infinite 500 LY signal decryption milestones
  processLoreMilestones(state, nowMs, recap);

  state.lastUpdatedAt = nowMs;

  recap.materialsGained = Math.round(recap.materialsGained * 10) / 10;
  recap.creditsGained = Math.round(recap.creditsGained * 10) / 10;
  recap.aiCoresGained = Math.round(recap.aiCoresGained);
  recap.distanceGained = Math.round(recap.distanceGained * 10) / 10;

  return recap;
}

/**
 * Execute a player or dev action against the current state.
 * Mutates `state` in place and returns `{ ok, error?, message?, simulatedRecap?, liveRecap?, ascensionResult? }`.
 */
function applyAction(state, action, nowMs = Date.now()) {
  if (!action || typeof action.type !== 'string') {
    return { ok: false, error: 'Missing action type.' };
  }

  // Always bring timers up to date before processing any command
  const liveRecap = advanceSimulation(state, nowMs);

  switch (action.type) {
    case 'DISPATCH_MISSION': {
      const missionDef = MISSIONS.find((m) => m.id === action.missionId);
      const check = validateMissionLaunch(state, missionDef);
      if (!check.ok) {
        return { ok: false, error: check.error, liveRecap };
      }

      const active = createActiveMissionInstance(state, missionDef, nowMs);
      state.activeMissions.push(active);
      const squadSummary = missionDef.requirements
        .map((r) => `${r.count}x ${UNITS[r.unitType].name}`)
        .join(' + ');
      appendLog(
        state,
        missionDef.category === 'ground' ? 'infiltration' : 'mission',
        `Dispatched ${squadSummary} on "${missionDef.title}".`,
        nowMs
      );
      return { ok: true, message: `Dispatched ${missionDef.title}.`, liveRecap };
    }

    case 'TOGGLE_AUTO_RELAUNCH': {
      const missionDef = MISSIONS.find((m) => m.id === action.missionId);
      if (!missionDef || !missionDef.autoRelaunchEligible) {
        return {
          ok: false,
          error: 'Auto-Relaunch is only available on repeatable low-risk Space Operations.',
          liveRecap,
        };
      }
      if (!state.autoRelaunch || typeof state.autoRelaunch !== 'object') {
        state.autoRelaunch = createDefaultAutoRelaunchState();
      }
      const nextEnabled =
        typeof action.enabled === 'boolean'
          ? action.enabled
          : !Boolean(state.autoRelaunch[missionDef.id]);
      state.autoRelaunch[missionDef.id] = nextEnabled;

      appendLog(
        state,
        'system',
        `Automated Fleet Routing ${nextEnabled ? 'ENABLED' : 'DISABLED'} for "${missionDef.title}".`,
        nowMs
      );
      return {
        ok: true,
        message: `Auto-Relaunch ${nextEnabled ? 'enabled' : 'disabled'}: ${missionDef.title}.`,
        liveRecap,
      };
    }

    case 'QUANTUM_ASCEND': {
      const pending = computePendingAscensionCores(state);
      if (pending.pendingCores < 1) {
        return {
          ok: false,
          error:
            'Insufficient expedition telemetry. Gather more Materials or drift further to mint at least +1 AI Core Matrix.',
          liveRecap,
        };
      }

      const minted = pending.pendingCores;
      const previousCycleSummary = {
        cycleNumber: (Number(state.ascensionCount) || 0) + 1,
        distanceLy: Math.round(state.cycleStats?.distanceTraveledLy || state.mothership.distanceTraveledLy || 0),
        creditsEarned: Math.round(state.cycleStats?.creditsEarned || 0),
        materialsEarned: Math.round(state.cycleStats?.materialsEarned || 0),
        operationsRun: Math.floor(state.cycleStats?.missionsCompleted || 0),
        mintedCores: minted,
      };

      const preservedEmail = state.playerEmail;
      const preservedCreatedAt = state.createdAt;
      const preservedAscensionCount = (Number(state.ascensionCount) || 0) + 1;
      const preservedMetaCores = (Number(state.metaCores) || 0) + minted;
      const preservedAutoRelaunch = {
        ...createDefaultAutoRelaunchState(),
        ...(state.autoRelaunch || {}),
      };
      const preservedLore = {
        ...createDefaultLoreState(),
        ...(state.lore || {}),
        signalProgressLy: 0,
        activeBonuses: combineLoreBonuses(
          computeLoreBonuses(state.lore?.unlockedIds || []),
          state.lore?.cacheBonuses || createDefaultCacheBonuses()
        ),
      };
      const preservedEnvironment = { ...(state.environment || { current: 'starfield', autoCycle: true }) };
      const preservedStats = { ...(state.stats || {}) };
      const preservedLogs = Array.isArray(state.logs) ? state.logs.slice(0, MAX_LOGS - 1) : [];

      const fresh = createInitialState(preservedEmail, nowMs);
      Object.keys(state).forEach((k) => delete state[k]);
      Object.assign(state, fresh, {
        createdAt: preservedCreatedAt,
        lastUpdatedAt: nowMs,
        ascensionCount: preservedAscensionCount,
        metaCores: preservedMetaCores,
        autoRelaunch: preservedAutoRelaunch,
        lore: preservedLore,
        environment: preservedEnvironment,
        stats: {
          ...fresh.stats,
          ...preservedStats,
        },
        logs: preservedLogs,
      });

      const meta = getMetaCoreBonuses(state);
      appendLog(
        state,
        'ascension',
        `QUANTUM JUMP #${preservedAscensionCount} COMPLETE — Minted +${minted} AI Core Matri${minted === 1 ? 'x' : 'ces'} (Total: ${preservedMetaCores} Meta-Cores · +${meta.yieldBonusPct}% Yields, +${meta.cruiseSpeedBonusPct}% Cruise). Lore archive & buffs preserved.`,
        nowMs
      );

      return {
        ok: true,
        message: `Quantum Jump complete! Minted +${minted} AI Core Matri${minted === 1 ? 'x' : 'ces'}.`,
        ascensionResult: {
          ...previousCycleSummary,
          ascensionCount: preservedAscensionCount,
          totalMetaCores: preservedMetaCores,
        },
        liveRecap,
      };
    }

    case 'QUEUE_FABRICATION': {
      const unitDef = UNITS[action.unitType];
      if (!unitDef) return { ok: false, error: 'Unknown machine unit.', liveRecap };

      if (unitDef.req?.hangarTier && state.mothership.hangarTier < unitDef.req.hangarTier) {
        return {
          ok: false,
          error: `Requires Hangar Bays Tier ${unitDef.req.hangarTier}.`,
          liveRecap,
        };
      }

      const projectedTotal = getTotalFleetCount(state) + state.fabricationQueue.length;
      if (projectedTotal >= getFleetCapacity(state)) {
        return {
          ok: false,
          error: 'Hangar bay capacity full. Upgrade Hangar Bays for more slots.',
          liveRecap,
        };
      }

      if (state.fabricationQueue.length >= MAX_FAB_QUEUE) {
        return { ok: false, error: `Fabrication queue limit reached (max ${MAX_FAB_QUEUE}).`, liveRecap };
      }

      const matCost = unitDef.cost.materials || 0;
      const crdCost = unitDef.cost.credits || 0;
      if (state.resources.materials < matCost || state.resources.credits < crdCost) {
        return { ok: false, error: 'Insufficient Materials for fabrication.', liveRecap };
      }

      state.resources.materials -= matCost;
      state.resources.credits -= crdCost;

      const speedMult = getFabricationSpeedMultiplier(state);
      const durationMs = Math.max(4000, Math.round(unitDef.buildMs / speedMult));
      const lastItem = state.fabricationQueue[state.fabricationQueue.length - 1];
      const startedAt = lastItem ? lastItem.endsAt : nowMs;

      state.fabricationQueue.push({
        id: makeId('fab'),
        unitType: unitDef.id,
        label: unitDef.name,
        cost: { materials: matCost, credits: crdCost },
        startedAt,
        endsAt: startedAt + durationMs,
        durationMs,
      });

      appendLog(state, 'fabrication', `Queued fabrication: ${unitDef.name} (${matCost} MAT).`, nowMs);
      return { ok: true, message: `Queued ${unitDef.name}.`, liveRecap };
    }

    case 'CANCEL_FABRICATION': {
      const idx = state.fabricationQueue.findIndex((item) => item.id === action.itemId);
      if (idx === -1) {
        return { ok: false, error: 'Fabrication order already completed or not found.', liveRecap };
      }
      const [removed] = state.fabricationQueue.splice(idx, 1);
      const refundMat = Number(removed.cost?.materials) || UNITS[removed.unitType]?.cost?.materials || 0;
      const refundCrd = Number(removed.cost?.credits) || 0;
      state.resources.materials += refundMat;
      state.resources.credits += refundCrd;

      // Re-chain remaining queue timings cleanly from nowMs (if head was removed) or prior item
      let cursor = nowMs;
      for (let i = 0; i < state.fabricationQueue.length; i++) {
        const item = state.fabricationQueue[i];
        if (i < idx) {
          cursor = item.endsAt;
        } else {
          const remaining = i === 0 && idx > 0 ? Math.max(1000, item.endsAt - nowMs) : item.durationMs;
          item.startedAt = cursor;
          item.endsAt = cursor + remaining;
          cursor = item.endsAt;
        }
      }

      appendLog(
        state,
        'fabrication',
        `Canceled ${removed.label} fabrication. Refunded ${refundMat} MAT.`,
        nowMs
      );
      return { ok: true, message: `Canceled ${removed.label} (+${refundMat} MAT).`, liveRecap };
    }

    case 'UPGRADE_SHIP': {
      const moduleKey = action.module;
      const def = SHIP_UPGRADES[moduleKey];
      if (!def) return { ok: false, error: 'Unknown mothership module.', liveRecap };

      const currentTier = state.mothership[moduleKey];
      if (currentTier >= def.maxTier) {
        return { ok: false, error: `${def.name} is already at maximum tier.`, liveRecap };
      }

      const cost = def.costs[currentTier];
      if (
        state.resources.materials < (cost.materials || 0) ||
        state.resources.credits < (cost.credits || 0) ||
        state.resources.aiCores < (cost.aiCores || 0)
      ) {
        return { ok: false, error: 'Insufficient resources for hull module refit.', liveRecap };
      }

      state.resources.materials -= cost.materials || 0;
      state.resources.credits -= cost.credits || 0;
      state.resources.aiCores -= cost.aiCores || 0;
      state.mothership[moduleKey] = currentTier + 1;

      const tierName = def.tierNames[currentTier];
      appendLog(
        state,
        'upgrade',
        `Mothership refit complete: ${def.name} → Tier ${currentTier + 1} (${tierName}).`,
        nowMs
      );
      return { ok: true, message: `${def.name} upgraded to Tier ${currentTier + 1}.`, liveRecap };
    }

    case 'UPGRADE_TECH': {
      const techId = action.techId;
      const def = TECH_UPGRADES[techId];
      if (!def) return { ok: false, error: 'Unknown fleet tech.', liveRecap };

      const currentTier = state.tech[techId] || 1;
      const cost = getTechUpgradeCost(techId, currentTier);
      if (!cost) return { ok: false, error: `${def.name} is already maxed.`, liveRecap };

      if (
        state.resources.materials < (cost.materials || 0) ||
        state.resources.credits < (cost.credits || 0) ||
        state.resources.aiCores < (cost.aiCores || 0)
      ) {
        return { ok: false, error: 'Insufficient resources for firmware upgrade.', liveRecap };
      }

      state.resources.materials -= cost.materials || 0;
      state.resources.credits -= cost.credits || 0;
      state.resources.aiCores -= cost.aiCores || 0;
      state.tech[techId] = currentTier + 1;

      appendLog(
        state,
        'upgrade',
        `Fleet firmware pushed: ${def.name} → MK-${currentTier + 1}.`,
        nowMs
      );
      return { ok: true, message: `${def.name} upgraded to MK-${currentTier + 1}.`, liveRecap };
    }

    case 'SET_ENVIRONMENT': {
      if (typeof action.envId === 'string') {
        if (!ENVIRONMENTS.some((e) => e.id === action.envId)) {
          return { ok: false, error: 'Unknown environment.', liveRecap };
        }
        state.environment.current = action.envId;
      }
      if (typeof action.autoCycle === 'boolean') {
        state.environment.autoCycle = action.autoCycle;
      }
      return { ok: true, message: 'Environment updated.', liveRecap };
    }

    // --- Dev Sandbox Test Controls ---
    case 'DEV_SET_SHIP_TIERS': {
      const modules = ['armorTier', 'engineTier', 'sensorTier', 'hangarTier'];
      for (const mod of modules) {
        if (action[mod] !== undefined) {
          const val = Math.max(1, Math.min(4, Math.floor(Number(action[mod]) || 1)));
          state.mothership[mod] = val;
        }
      }
      appendLog(
        state,
        'dev',
        `[DEV] Hull refit set: A${state.mothership.armorTier} / H${state.mothership.hangarTier} / E${state.mothership.engineTier} / S${state.mothership.sensorTier}.`,
        nowMs
      );
      return { ok: true, message: 'Ship upgrade tiers updated.', liveRecap };
    }

    case 'DEV_GRANT_RESOURCES': {
      const mat = Math.max(0, Math.min(100000, Number(action.materials) || 1000));
      const crd = Math.max(0, Math.min(100000, Number(action.credits) || 1000));
      const cores = Math.max(0, Math.min(1000, Number(action.aiCores ?? 6)));
      state.resources.materials += mat;
      state.resources.credits += crd;
      state.resources.aiCores += cores;
      state.stats.totalMaterialsEarned += mat;
      state.stats.totalCreditsEarned += crd;
      state.stats.totalAiCoresEarned += cores;
      if (!state.cycleStats) state.cycleStats = createDefaultCycleStats();
      state.cycleStats.materialsEarned += mat;
      state.cycleStats.creditsEarned += crd;
      appendLog(
        state,
        'dev',
        `[DEV] Injected +${mat} MAT, +${crd} CRD, +${cores} CORE into cargo hold.`,
        nowMs
      );
      return { ok: true, message: `Granted +${mat} MAT, +${crd} CRD, +${cores} CORE.`, liveRecap };
    }

    case 'DEV_SIMULATE_OFFLINE': {
      const minutes = Math.max(1, Math.min(1440, Number(action.minutes) || 15));
      const deltaMs = minutes * 60 * 1000;
      state.lastUpdatedAt = nowMs - deltaMs;
      for (const m of state.activeMissions) {
        m.startedAt -= deltaMs;
        m.endsAt -= deltaMs;
      }
      for (const f of state.fabricationQueue) {
        f.startedAt -= deltaMs;
        f.endsAt -= deltaMs;
      }
      const simulatedRecap = advanceSimulation(state, nowMs);
      appendLog(
        state,
        'dev',
        `[DEV] Simulated ${minutes}m offline jump (+${Math.round(simulatedRecap.materialsGained)} MAT, +${Math.round(simulatedRecap.creditsGained)} CRD, +${simulatedRecap.aiCoresGained} CORE).`,
        nowMs
      );
      return {
        ok: true,
        message: `Simulated ${minutes} minutes offline.`,
        simulatedRecap,
        liveRecap,
      };
    }

    case 'DEV_ADVANCE_DISTANCE': {
      const addLy = Math.max(
        10,
        Math.min(5000, Number(action.distanceLy) || LORE_MILESTONE_INTERVAL_LY)
      );
      addDistanceTraveled(state, addLy);
      liveRecap.distanceGained = Math.round((liveRecap.distanceGained + addLy) * 10) / 10;
      processLoreMilestones(state, nowMs, liveRecap);
      appendLog(
        state,
        'dev',
        `[DEV] Slipstream test jump: +${addLy} LY drifted (${Math.floor(state.mothership.distanceTraveledLy).toLocaleString('en-US')} LY total this cycle).`,
        nowMs
      );
      return {
        ok: true,
        message: `Drifted +${addLy} LY along ORIGIN-PRIME vector.`,
        liveRecap,
      };
    }

    case 'DEV_RESET_SAVE': {
      const fresh = createInitialState(state.playerEmail, nowMs);
      Object.keys(state).forEach((k) => delete state[k]);
      Object.assign(state, fresh);
      return { ok: true, message: 'Save reset to initial state.' };
    }

    default:
      return { ok: false, error: `Unsupported action: ${action.type}`, liveRecap };
  }
}

function getCatalog(state = null) {
  return {
    environments: ENVIRONMENTS,
    units: UNITS,
    missions: MISSIONS,
    autoRelaunchMissionIds: AUTO_RELAUNCH_MISSION_IDS,
    shipUpgrades: SHIP_UPGRADES,
    techUpgrades: TECH_UPGRADES,
    maxFabQueue: MAX_FAB_QUEUE,
    lore: buildLoreCatalogForState(state, LORE_MILESTONE_INTERVAL_LY),
  };
}

module.exports = {
  ENVIRONMENTS,
  UNITS,
  UNIT_IDS,
  MISSIONS,
  AUTO_RELAUNCH_MISSION_IDS,
  SHIP_UPGRADES,
  TECH_UPGRADES,
  MAX_FAB_QUEUE,
  LORE_MILESTONE_INTERVAL_LY,
  PRESTIGE_MAT_DIVISOR,
  PRESTIGE_LY_DIVISOR,
  PRESTIGE_EXPONENT,
  createInitialState,
  normalizeState,
  advanceSimulation,
  applyAction,
  getCatalog,
  buildLoreCatalogForState,
  getMetaCoreBonuses,
  computePendingAscensionCores,
  getFleetCapacity,
  getTotalFleetCount,
  getMaxActiveMissions,
  getFabricationSpeedMultiplier,
  getPassiveRates,
  getAssignedUnitCounts,
  getTechUpgradeCost,
  computeMissionDetails,
};
