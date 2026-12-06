'use strict';

const crypto = require('crypto');

const MAX_OFFLINE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days cap
const MAX_LOGS = 45;
const HOMELAND_DISTANCE_LY = 12400;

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
  salvageDrones: {
    id: 'salvageDrones',
    name: 'MK-I Salvage Drone',
    role: 'Worker Machine',
    category: 'worker',
    description: 'Autonomous hull-scavenger harvesting alloys & maintaining plating (+0.6 MAT/s).',
    cost: { materials: 35, credits: 10 },
    buildMs: 18000,
    passiveMatPerSec: 0.6,
    passiveCrdPerSec: 0,
  },
  crewModules: {
    id: 'crewModules',
    name: 'Fab-Core Module',
    role: 'Crew Sub-AI',
    category: 'worker',
    description: 'Distributed AI logic rack boosting fabrication speed (+15%) and relay yield (+0.4 CRD/s).',
    cost: { materials: 55, credits: 40 },
    buildMs: 28000,
    passiveMatPerSec: 0,
    passiveCrdPerSec: 0.4,
  },
  interceptors: {
    id: 'interceptors',
    name: 'Viper-X Interceptor',
    role: 'Space Fighter',
    category: 'combat',
    description: 'Unmanned delta-wing fighter deployed in squadrons for escort and void recon.',
    cost: { materials: 45, credits: 25 },
    buildMs: 22000,
    passiveMatPerSec: 0,
    passiveCrdPerSec: 0,
  },
  automatons: {
    id: 'automatons',
    name: 'Aegis-7 Automaton',
    role: 'Boarding Mech',
    category: 'combat',
    description: 'Armored bipedal breaching machine for derelict hulks and planetary ruins.',
    cost: { materials: 50, credits: 30 },
    buildMs: 25000,
    passiveMatPerSec: 0,
    passiveCrdPerSec: 0,
  },
};

const MISSIONS = [
  {
    id: 'relay_escort',
    title: 'Relay Convoy Escort',
    category: 'space',
    description: 'Escort an automated fuel barge across an unmapped beacon corridor.',
    unitType: 'interceptors',
    unitCount: 1,
    durationMs: 25000,
    req: {},
    baseRewards: { materials: 35, credits: 48, distanceLy: 14 },
  },
  {
    id: 'pirate_intercept',
    title: 'Rogue Drone Intercept',
    category: 'space',
    description: 'Neutralize scavenger drone swarms ambushing signal buoys.',
    unitType: 'interceptors',
    unitCount: 2,
    durationMs: 55000,
    req: { sensorTier: 1 },
    baseRewards: { materials: 98, credits: 76, distanceLy: 32 },
  },
  {
    id: 'beacon_recon',
    title: 'Homeland Nav-Beacon Recon',
    category: 'space',
    description: 'Sweep a deep-void anomaly for ancient star charts pointing toward ORIGIN-PRIME.',
    unitType: 'interceptors',
    unitCount: 3,
    durationMs: 110000,
    req: { sensorTier: 2 },
    baseRewards: { materials: 145, credits: 205, distanceLy: 92 },
  },
  {
    id: 'derelict_salvage',
    title: 'Derelict Freighter Boarding',
    category: 'ground',
    description: 'Cut into a drifting ore hauler and strip intact hull plating.',
    unitType: 'automatons',
    unitCount: 1,
    durationMs: 30000,
    req: {},
    baseRewards: { materials: 68, credits: 28, distanceLy: 10 },
  },
  {
    id: 'ruin_vault',
    title: 'Orbital Ruin Vault Breach',
    category: 'ground',
    description: 'Deploy boarding mechs inside a fractured relay station to extract encrypted ledgers.',
    unitType: 'automatons',
    unitCount: 2,
    durationMs: 65000,
    req: { hangarTier: 1 },
    baseRewards: { materials: 120, credits: 115, distanceLy: 36 },
  },
  {
    id: 'citadel_extract',
    title: 'Planetary Citadel Core Raid',
    category: 'ground',
    description: 'Drop armored squadrons onto a dead moon citadel to recover core telemetry.',
    unitType: 'automatons',
    unitCount: 3,
    durationMs: 125000,
    req: { armorTier: 2 },
    baseRewards: { materials: 240, credits: 195, distanceLy: 105 },
  },
];

const SHIP_UPGRADES = {
  armorTier: {
    id: 'armorTier',
    name: 'Hull Armor Plating',
    maxTier: 4,
    tierNames: ['Skeletal Frame', 'Riveted Composite', 'Reactive Ablative', 'Aegis Carapace'],
    effect: '+1 Active Mission Slot & +12% Boarding Salvage per tier. Visibly reinforces hull.',
    costs: [
      null,
      { materials: 110, credits: 65 },
      { materials: 260, credits: 175 },
      { materials: 540, credits: 380 },
    ],
  },
  engineTier: {
    id: 'engineTier',
    name: 'Drive Core & Thrusters',
    maxTier: 4,
    tierNames: ['Amber Ion Thruster', 'Twin Fusion Nacelles', 'Quad Vector Drive', 'Singularity Overdrive'],
    effect: '+18 LY/hr Cruise Speed & -10% Mission Duration per tier. Upgrades plumes.',
    costs: [
      null,
      { materials: 100, credits: 75 },
      { materials: 245, credits: 190 },
      { materials: 510, credits: 410 },
    ],
  },
  sensorTier: {
    id: 'sensorTier',
    name: 'Forward Sensor Array',
    maxTier: 4,
    tierNames: ['Stub Telemetry Mast', 'Dual Lidar Dish', 'Deep Interferometer', 'Quantum Spire'],
    effect: '+18% Mission Rewards & unlocks Deep Recon missions. Extends bow array.',
    costs: [
      null,
      { materials: 95, credits: 85 },
      { materials: 230, credits: 205 },
      { materials: 470, credits: 425 },
    ],
  },
  hangarTier: {
    id: 'hangarTier',
    name: 'Carrier Hangar Bays',
    maxTier: 4,
    tierNames: ['Ventral Hatch', 'Side Launch Pod', 'Dual Flight Decks', 'Orbital Carrier Gantry'],
    effect: '+6 Max Machine Fleet Capacity & +15% Fabrication Speed. Expands flight decks.',
    costs: [
      null,
      { materials: 120, credits: 80 },
      { materials: 280, credits: 190 },
      { materials: 580, credits: 400 },
    ],
  },
};

const TECH_UPGRADES = {
  interceptorTech: {
    id: 'interceptorTech',
    name: 'Viper-X Targeting Matrix',
    maxTier: 5,
    effect: '+20% Space & Escort Mission rewards per tier.',
    baseCost: { materials: 70, credits: 60 },
    scale: 1.75,
  },
  automatonTech: {
    id: 'automatonTech',
    name: 'Aegis-7 Breacher Servos',
    maxTier: 5,
    effect: '+20% Ground & Boarding Mission rewards per tier.',
    baseCost: { materials: 75, credits: 55 },
    scale: 1.75,
  },
};

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function getTechUpgradeCost(techId, currentTier) {
  const def = TECH_UPGRADES[techId];
  if (!def || currentTier >= def.maxTier) return null;
  const mult = Math.pow(def.scale, currentTier - 1);
  return {
    materials: Math.round(def.baseCost.materials * mult),
    credits: Math.round(def.baseCost.credits * mult),
  };
}

function getFleetCapacity(state) {
  return 10 + (state.mothership.hangarTier - 1) * 6;
}

function getTotalFleetCount(state) {
  const f = state.fleet;
  return (f.salvageDrones || 0) + (f.crewModules || 0) + (f.interceptors || 0) + (f.automatons || 0);
}

function getMaxActiveMissions(state) {
  return 1 + state.mothership.armorTier; // T1: 2 slots, T4: 5 slots
}

function getFabricationSpeedMultiplier(state) {
  const crewBonus = 1 + Math.max(0, (state.fleet.crewModules || 0) - 1) * 0.15;
  const hangarBonus = 1 + (state.mothership.hangarTier - 1) * 0.15;
  return crewBonus * hangarBonus;
}

function getPassiveRates(state) {
  const matPerSec =
    (state.fleet.salvageDrones || 0) * UNITS.salvageDrones.passiveMatPerSec +
    (state.mothership.armorTier - 1) * 0.25;
  const crdPerSec =
    (state.fleet.crewModules || 0) * UNITS.crewModules.passiveCrdPerSec +
    (state.mothership.sensorTier - 1) * 0.2;
  const lyPerHour = 18 * state.mothership.engineTier;
  return { matPerSec, crdPerSec, lyPerHour };
}

function getAssignedUnitCounts(state) {
  const assigned = { interceptors: 0, automatons: 0 };
  for (const m of state.activeMissions || []) {
    if (m.unitType && assigned[m.unitType] !== undefined) {
      assigned[m.unitType] += m.unitCount || 0;
    }
  }
  return assigned;
}

function computeMissionDetails(state, missionDef) {
  const engineReduction = Math.max(0.55, 1 - (state.mothership.engineTier - 1) * 0.1);
  const durationMs = Math.max(8000, Math.round(missionDef.durationMs * engineReduction));

  const sensorMult = 1 + (state.mothership.sensorTier - 1) * 0.18;
  const categoryMult =
    missionDef.category === 'space'
      ? 1 + ((state.tech.interceptorTech || 1) - 1) * 0.2
      : 1 + ((state.tech.automatonTech || 1) - 1) * 0.2 + (state.mothership.armorTier - 1) * 0.12;

  return {
    durationMs,
    rewards: {
      materials: Math.round(missionDef.baseRewards.materials * sensorMult * categoryMult),
      credits: Math.round(missionDef.baseRewards.credits * sensorMult * categoryMult),
      distanceLy: Math.round(missionDef.baseRewards.distanceLy * (1 + (state.mothership.sensorTier - 1) * 0.1)),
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

function createInitialState(email, now = Date.now()) {
  const state = {
    schemaVersion: 1,
    playerEmail: email,
    createdAt: now,
    lastUpdatedAt: now,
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
      materials: 120,
      credits: 90,
    },
    fleet: {
      salvageDrones: 2,
      crewModules: 1,
      interceptors: 3,
      automatons: 2,
    },
    tech: {
      interceptorTech: 1,
      automatonTech: 1,
    },
    activeMissions: [],
    fabricationQueue: [],
    environment: {
      current: 'starfield',
      autoCycle: true,
    },
    stats: {
      missionsCompleted: 0,
      unitsFabricated: 0,
      totalMaterialsEarned: 120,
      totalCreditsEarned: 90,
    },
    logs: [],
  };

  appendLog(
    state,
    'system',
    'AI Core online. Navigation lock set for ORIGIN-PRIME (12,400 LY). Autonomous bays active.',
    now
  );

  return state;
}

/**
 * Normalize loaded save data to guard against missing fields from older schemas.
 */
function normalizeState(raw, email, now = Date.now()) {
  if (!raw || typeof raw !== 'object') {
    return createInitialState(email, now);
  }
  const base = createInitialState(email, now);
  const clampTier = (v, max) => Math.max(1, Math.min(max, Math.floor(Number(v) || 1)));

  const state = {
    schemaVersion: 1,
    playerEmail: email,
    createdAt: Number(raw.createdAt) || now,
    lastUpdatedAt: Number(raw.lastUpdatedAt) || now,
    mothership: {
      name: raw.mothership?.name || base.mothership.name,
      armorTier: clampTier(raw.mothership?.armorTier, 4),
      engineTier: clampTier(raw.mothership?.engineTier, 4),
      sensorTier: clampTier(raw.mothership?.sensorTier, 4),
      hangarTier: clampTier(raw.mothership?.hangarTier, 4),
      distanceTotalLy: Number(raw.mothership?.distanceTotalLy) || HOMELAND_DISTANCE_LY,
      distanceTraveledLy: Math.max(0, Number(raw.mothership?.distanceTraveledLy) || 0),
    },
    resources: {
      materials: Math.max(0, Number(raw.resources?.materials ?? base.resources.materials)),
      credits: Math.max(0, Number(raw.resources?.credits ?? base.resources.credits)),
    },
    fleet: {
      salvageDrones: Math.max(0, Math.floor(Number(raw.fleet?.salvageDrones ?? base.fleet.salvageDrones))),
      crewModules: Math.max(0, Math.floor(Number(raw.fleet?.crewModules ?? base.fleet.crewModules))),
      interceptors: Math.max(0, Math.floor(Number(raw.fleet?.interceptors ?? base.fleet.interceptors))),
      automatons: Math.max(0, Math.floor(Number(raw.fleet?.automatons ?? base.fleet.automatons))),
    },
    tech: {
      interceptorTech: clampTier(raw.tech?.interceptorTech, 5),
      automatonTech: clampTier(raw.tech?.automatonTech, 5),
    },
    activeMissions: Array.isArray(raw.activeMissions) ? raw.activeMissions : [],
    fabricationQueue: Array.isArray(raw.fabricationQueue) ? raw.fabricationQueue : [],
    environment: {
      current: ENVIRONMENTS.some((e) => e.id === raw.environment?.current)
        ? raw.environment.current
        : 'starfield',
      autoCycle: raw.environment?.autoCycle !== false,
    },
    stats: {
      missionsCompleted: Math.max(0, Number(raw.stats?.missionsCompleted) || 0),
      unitsFabricated: Math.max(0, Number(raw.stats?.unitsFabricated) || 0),
      totalMaterialsEarned: Math.max(0, Number(raw.stats?.totalMaterialsEarned) || 0),
      totalCreditsEarned: Math.max(0, Number(raw.stats?.totalCreditsEarned) || 0),
    },
    logs: Array.isArray(raw.logs) ? raw.logs.slice(0, MAX_LOGS) : base.logs,
  };

  return state;
}

/**
 * Advance game state forward to `nowMs`, processing offline / elapsed time,
 * passive income, active mission completions, and fabrication queue completions.
 * @param {object} state
 * @param {number} nowMs
 * @returns {object} recap summary
 */
function advanceSimulation(state, nowMs = Date.now()) {
  const prevTs = Number(state.lastUpdatedAt) || nowMs;
  const rawElapsedMs = Math.max(0, nowMs - prevTs);
  const elapsedMs = Math.min(rawElapsedMs, MAX_OFFLINE_MS);
  const elapsedSec = elapsedMs / 1000;

  const recap = {
    elapsedMs,
    materialsGained: 0,
    creditsGained: 0,
    distanceGained: 0,
    completedMissions: [],
    fabricatedUnits: {},
    totalFabricated: 0,
  };

  if (elapsedMs > 0) {
    // 1. Passive salvage drones, crew modules, and mothership drift
    const rates = getPassiveRates(state);
    const passiveMat = rates.matPerSec * elapsedSec;
    const passiveCrd = rates.crdPerSec * elapsedSec;
    const passiveLy = (rates.lyPerHour / 3600) * elapsedSec;

    state.resources.materials += passiveMat;
    state.resources.credits += passiveCrd;
    state.stats.totalMaterialsEarned += passiveMat;
    state.stats.totalCreditsEarned += passiveCrd;
    state.mothership.distanceTraveledLy = Math.min(
      state.mothership.distanceTotalLy,
      state.mothership.distanceTraveledLy + passiveLy
    );

    recap.materialsGained += passiveMat;
    recap.creditsGained += passiveCrd;
    recap.distanceGained += passiveLy;
  }

  // 2. Resolve completed missions
  const remainingMissions = [];
  for (const mission of state.activeMissions) {
    if (mission.endsAt <= nowMs) {
      const mat = Number(mission.rewards?.materials) || 0;
      const crd = Number(mission.rewards?.credits) || 0;
      const ly = Number(mission.rewards?.distanceLy) || 0;

      state.resources.materials += mat;
      state.resources.credits += crd;
      state.stats.totalMaterialsEarned += mat;
      state.stats.totalCreditsEarned += crd;
      state.stats.missionsCompleted += 1;
      state.mothership.distanceTraveledLy = Math.min(
        state.mothership.distanceTotalLy,
        state.mothership.distanceTraveledLy + ly
      );

      recap.materialsGained += mat;
      recap.creditsGained += crd;
      recap.distanceGained += ly;
      recap.completedMissions.push({
        title: mission.title,
        category: mission.category,
        rewards: { materials: mat, credits: crd, distanceLy: ly },
      });

      appendLog(
        state,
        'mission',
        `Completed "${mission.title}": +${mat} MAT, +${crd} CRD, -${ly} LY.`,
        mission.endsAt
      );
    } else {
      remainingMissions.push(mission);
    }
  }
  state.activeMissions = remainingMissions;

  // 3. Resolve sequential fabrication queue
  while (state.fabricationQueue.length > 0) {
    const head = state.fabricationQueue[0];
    if (head.endsAt <= nowMs) {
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
          `Fabricated ${unitDef.name}. Unit online in hangar.`,
          head.endsAt
        );
      }

      // Align next queued item if needed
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

  state.lastUpdatedAt = nowMs;

  recap.materialsGained = Math.round(recap.materialsGained * 10) / 10;
  recap.creditsGained = Math.round(recap.creditsGained * 10) / 10;
  recap.distanceGained = Math.round(recap.distanceGained * 10) / 10;

  return recap;
}

/**
 * Execute a player or dev action against the current state.
 * Mutates `state` in place and returns `{ ok, error?, message?, simulatedRecap? }`.
 */
function applyAction(state, action, nowMs = Date.now()) {
  if (!action || typeof action.type !== 'string') {
    return { ok: false, error: 'Missing action type.' };
  }

  // Always bring timers up to date before processing any command
  advanceSimulation(state, nowMs);

  switch (action.type) {
    case 'DISPATCH_MISSION': {
      const missionDef = MISSIONS.find((m) => m.id === action.missionId);
      if (!missionDef) return { ok: false, error: 'Unknown mission.' };

      if (state.activeMissions.length >= getMaxActiveMissions(state)) {
        return { ok: false, error: 'All mission command slots are currently occupied.' };
      }

      if (missionDef.req.sensorTier && state.mothership.sensorTier < missionDef.req.sensorTier) {
        return { ok: false, error: `Requires Forward Sensor Array Tier ${missionDef.req.sensorTier}.` };
      }
      if (missionDef.req.hangarTier && state.mothership.hangarTier < missionDef.req.hangarTier) {
        return { ok: false, error: `Requires Carrier Hangar Tier ${missionDef.req.hangarTier}.` };
      }
      if (missionDef.req.armorTier && state.mothership.armorTier < missionDef.req.armorTier) {
        return { ok: false, error: `Requires Hull Armor Tier ${missionDef.req.armorTier}.` };
      }

      const assigned = getAssignedUnitCounts(state);
      const totalOwned = state.fleet[missionDef.unitType] || 0;
      const available = totalOwned - (assigned[missionDef.unitType] || 0);
      if (available < missionDef.unitCount) {
        const unitLabel = UNITS[missionDef.unitType]?.name || missionDef.unitType;
        return {
          ok: false,
          error: `Need ${missionDef.unitCount} idle ${unitLabel}s (${available} ready).`,
        };
      }

      const details = computeMissionDetails(state, missionDef);
      const active = {
        id: makeId('msn'),
        missionId: missionDef.id,
        title: missionDef.title,
        category: missionDef.category,
        unitType: missionDef.unitType,
        unitCount: missionDef.unitCount,
        startedAt: nowMs,
        endsAt: nowMs + details.durationMs,
        durationMs: details.durationMs,
        rewards: details.rewards,
      };

      state.activeMissions.push(active);
      appendLog(
        state,
        'mission',
        `Dispatched ${missionDef.unitCount}x ${UNITS[missionDef.unitType].name} on "${missionDef.title}".`,
        nowMs
      );
      return { ok: true, message: `Dispatched ${missionDef.title}.` };
    }

    case 'QUEUE_FABRICATION': {
      const unitDef = UNITS[action.unitType];
      if (!unitDef) return { ok: false, error: 'Unknown machine unit.' };

      const projectedTotal = getTotalFleetCount(state) + state.fabricationQueue.length;
      if (projectedTotal >= getFleetCapacity(state)) {
        return {
          ok: false,
          error: 'Hangar bay capacity full. Upgrade Carrier Hangar Bays for more slots.',
        };
      }

      if (state.fabricationQueue.length >= 6) {
        return { ok: false, error: 'Fabrication queue limit reached (max 6).' };
      }

      if (
        state.resources.materials < unitDef.cost.materials ||
        state.resources.credits < unitDef.cost.credits
      ) {
        return { ok: false, error: 'Insufficient Materials or Credits for fabrication.' };
      }

      state.resources.materials -= unitDef.cost.materials;
      state.resources.credits -= unitDef.cost.credits;

      const speedMult = getFabricationSpeedMultiplier(state);
      const durationMs = Math.max(4000, Math.round(unitDef.buildMs / speedMult));
      const lastItem = state.fabricationQueue[state.fabricationQueue.length - 1];
      const startedAt = lastItem ? lastItem.endsAt : nowMs;

      state.fabricationQueue.push({
        id: makeId('fab'),
        unitType: unitDef.id,
        label: unitDef.name,
        startedAt,
        endsAt: startedAt + durationMs,
        durationMs,
      });

      appendLog(state, 'fabrication', `Queued fabrication: ${unitDef.name}.`, nowMs);
      return { ok: true, message: `Queued ${unitDef.name}.` };
    }

    case 'UPGRADE_SHIP': {
      const moduleKey = action.module;
      const def = SHIP_UPGRADES[moduleKey];
      if (!def) return { ok: false, error: 'Unknown mothership module.' };

      const currentTier = state.mothership[moduleKey];
      if (currentTier >= def.maxTier) {
        return { ok: false, error: `${def.name} is already at maximum tier.` };
      }

      const cost = def.costs[currentTier];
      if (
        state.resources.materials < cost.materials ||
        state.resources.credits < cost.credits
      ) {
        return { ok: false, error: 'Insufficient resources for module upgrade.' };
      }

      state.resources.materials -= cost.materials;
      state.resources.credits -= cost.credits;
      state.mothership[moduleKey] = currentTier + 1;

      const tierName = def.tierNames[currentTier];
      appendLog(
        state,
        'upgrade',
        `Mothership refit complete: ${def.name} → Tier ${currentTier + 1} (${tierName}).`,
        nowMs
      );
      return { ok: true, message: `${def.name} upgraded to Tier ${currentTier + 1}.` };
    }

    case 'UPGRADE_TECH': {
      const techId = action.techId;
      const def = TECH_UPGRADES[techId];
      if (!def) return { ok: false, error: 'Unknown fleet tech.' };

      const currentTier = state.tech[techId] || 1;
      const cost = getTechUpgradeCost(techId, currentTier);
      if (!cost) return { ok: false, error: `${def.name} is already maxed.` };

      if (
        state.resources.materials < cost.materials ||
        state.resources.credits < cost.credits
      ) {
        return { ok: false, error: 'Insufficient resources for tech upgrade.' };
      }

      state.resources.materials -= cost.materials;
      state.resources.credits -= cost.credits;
      state.tech[techId] = currentTier + 1;

      appendLog(
        state,
        'upgrade',
        `Fleet firmware pushed: ${def.name} → MK-${currentTier + 1}.`,
        nowMs
      );
      return { ok: true, message: `${def.name} upgraded to MK-${currentTier + 1}.` };
    }

    case 'SET_ENVIRONMENT': {
      if (typeof action.envId === 'string') {
        if (!ENVIRONMENTS.some((e) => e.id === action.envId)) {
          return { ok: false, error: 'Unknown environment.' };
        }
        state.environment.current = action.envId;
      }
      if (typeof action.autoCycle === 'boolean') {
        state.environment.autoCycle = action.autoCycle;
      }
      return { ok: true, message: 'Environment updated.' };
    }

    // --- Milestone 1 Dev Sandbox Test Controls ---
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
        `[DEV] Hull refit set: A${state.mothership.armorTier} / E${state.mothership.engineTier} / S${state.mothership.sensorTier} / H${state.mothership.hangarTier}.`,
        nowMs
      );
      return { ok: true, message: 'Ship upgrade tiers updated.' };
    }

    case 'DEV_GRANT_RESOURCES': {
      const mat = Math.max(0, Math.min(100000, Number(action.materials) || 500));
      const crd = Math.max(0, Math.min(100000, Number(action.credits) || 500));
      state.resources.materials += mat;
      state.resources.credits += crd;
      state.stats.totalMaterialsEarned += mat;
      state.stats.totalCreditsEarned += crd;
      appendLog(state, 'dev', `[DEV] Injected +${mat} MAT, +${crd} CRD into cargo hold.`, nowMs);
      return { ok: true, message: `Granted +${mat} MAT and +${crd} CRD.` };
    }

    case 'DEV_SIMULATE_OFFLINE': {
      const minutes = Math.max(1, Math.min(1440, Number(action.minutes) || 15));
      const deltaMs = minutes * 60 * 1000;
      // Backdate timestamps so advanceSimulation genuinely computes offline catch-up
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
        `[DEV] Simulated ${minutes}m offline jump (+${Math.round(simulatedRecap.materialsGained)} MAT, +${Math.round(simulatedRecap.creditsGained)} CRD).`,
        nowMs
      );
      return {
        ok: true,
        message: `Simulated ${minutes} minutes offline.`,
        simulatedRecap,
      };
    }

    case 'DEV_RESET_SAVE': {
      const fresh = createInitialState(state.playerEmail, nowMs);
      Object.keys(state).forEach((k) => delete state[k]);
      Object.assign(state, fresh);
      return { ok: true, message: 'Save reset to initial state.' };
    }

    default:
      return { ok: false, error: `Unsupported action: ${action.type}` };
  }
}

function getCatalog() {
  return {
    environments: ENVIRONMENTS,
    units: UNITS,
    missions: MISSIONS,
    shipUpgrades: SHIP_UPGRADES,
    techUpgrades: TECH_UPGRADES,
  };
}

module.exports = {
  ENVIRONMENTS,
  UNITS,
  MISSIONS,
  SHIP_UPGRADES,
  TECH_UPGRADES,
  createInitialState,
  normalizeState,
  advanceSimulation,
  applyAction,
  getCatalog,
  getFleetCapacity,
  getTotalFleetCount,
  getMaxActiveMissions,
  getPassiveRates,
  getAssignedUnitCounts,
  getTechUpgradeCost,
  computeMissionDetails,
};
