/* global window, document, fetch, navigator, PixelSpaceRenderer, RetroSoundEngine */
(function bootstrapIdler1() {
  'use strict';

  const TAB_META = {
    missions: { title: 'Missions', subtitle: 'Space Operations & Ground/Station Infiltrations' },
    hangar: { title: 'Hangar & Fab', subtitle: 'Manufacture Drone Fabricators, Fighters & Walkers' },
    upgrades: { title: 'Ship Upgrades', subtitle: 'Refit Mothership Hull Modules & Fleet Firmware' },
    log: { title: 'AI Ship Log', subtitle: 'ARK-09 navigation & autonomous fleet telemetry' },
  };

  const ENV_LABELS = {
    starfield: 'Void Corridor',
    nebula: 'Amethyst Veil',
    galaxies: 'Spiral Expanse',
    asteroids: 'Shattered Belt',
  };

  const RISK_LABELS = {
    low: 'Low Risk',
    moderate: 'Mod Risk',
    elevated: 'Elevated',
    high: 'High Risk',
  };

  const FIGHTER_IDS = ['reconDrone', 'lightFighter', 'heavyBomber'];
  const WALKER_IDS = ['scoutUnit', 'heavyWalker', 'infiltrationDrone'];
  const PRESTIGE_MAT_DIVISOR = 1500;
  const PRESTIGE_LY_DIVISOR = 500;
  const PRESTIGE_EXPONENT = 0.85;

  const appState = {
    player: null,
    state: null,
    catalog: null,
    loreCatalog: null,
    serverOffsetMs: 0,
    activeTab: 'missions',
    missionFilter: 'all',
    hangarFilter: 'all',
    drawerOpen: true,
    devOpen: false,
    menuOpen: false,
    ascendOpen: false,
    activeMenuView: 'manual',
    loreCategoryFilter: 'all',
    loreModalQueue: [],
    activeLoreModal: null,
    loreModalBatchTotal: 0,
    loreModalBatchIndex: 0,
    syncInFlight: false,
    actionInFlight: false,
    lastSyncAt: 0,
  };

  const mobileMq = window.matchMedia('(max-width: 959px), (orientation: portrait)');

  const el = {
    canvas: document.getElementById('space-canvas'),
    shipName: document.getElementById('ship-name'),
    sectorPill: document.getElementById('sector-pill'),
    ascensionPill: document.getElementById('ascension-pill'),
    homelandBarFill: document.getElementById('homeland-bar-fill'),
    homelandDistance: document.getElementById('homeland-distance'),
    btnSignalStatus: document.getElementById('btn-signal-status'),
    signalProgressText: document.getElementById('signal-progress-text'),
    btnAscend: document.getElementById('btn-ascend'),
    ascendPendingBadge: document.getElementById('ascend-pending-badge'),
    resMaterials: document.getElementById('res-materials'),
    rateMaterials: document.getElementById('rate-materials'),
    resCredits: document.getElementById('res-credits'),
    rateCredits: document.getElementById('rate-credits'),
    resCores: document.getElementById('res-cores'),
    playerIdentity: document.getElementById('player-identity'),

    btnToggleAudio: document.getElementById('btn-toggle-audio'),
    btnToggleDev: document.getElementById('btn-toggle-dev'),
    btnCloseDev: document.getElementById('btn-close-dev'),
    devPanel: document.getElementById('dev-panel'),
    btnToggleDesktopHud: document.getElementById('btn-toggle-desktop-hud'),
    btnToggleMenu: document.getElementById('btn-toggle-menu'),
    btnCollapseDrawer: document.getElementById('btn-collapse-drawer'),

    welcomeBanner: document.getElementById('welcome-banner'),
    welcomeElapsed: document.getElementById('welcome-elapsed'),
    welcomeMetrics: document.getElementById('welcome-metrics'),
    btnDismissWelcome: document.getElementById('btn-dismiss-welcome'),

    hudDrawer: document.getElementById('hud-drawer'),
    drawerHeading: document.getElementById('drawer-heading'),
    drawerSubtitle: document.getElementById('drawer-subtitle'),
    panelMissions: document.getElementById('panel-missions'),
    panelHangar: document.getElementById('panel-hangar'),
    panelUpgrades: document.getElementById('panel-upgrades'),
    panelLog: document.getElementById('panel-log'),

    badgeMissionsDesk: document.getElementById('badge-missions-desk'),
    badgeHangarDesk: document.getElementById('badge-hangar-desk'),
    badgeMissionsMob: document.getElementById('badge-missions-mob'),
    badgeHangarMob: document.getElementById('badge-hangar-mob'),

    systemMenuModal: document.getElementById('system-menu-modal'),
    btnCloseMenu: document.getElementById('btn-close-menu'),
    badgeMenuLoreCount: document.getElementById('badge-menu-lore-count'),
    menuViewManual: document.getElementById('menu-view-manual'),
    menuViewLore: document.getElementById('menu-view-lore'),
    menuViewHub: document.getElementById('menu-view-hub'),

    loreModal: document.getElementById('lore-modal'),
    loreModalMilestone: document.getElementById('lore-modal-milestone'),
    loreModalQueuePill: document.getElementById('lore-modal-queue-pill'),
    loreModalCategory: document.getElementById('lore-modal-category'),
    loreModalId: document.getElementById('lore-modal-id'),
    loreModalTitle: document.getElementById('lore-modal-title'),
    loreModalFlavor: document.getElementById('lore-modal-flavor'),
    loreModalBonus: document.getElementById('lore-modal-bonus'),
    btnLoreOpenArchive: document.getElementById('btn-lore-open-archive'),
    btnLoreAck: document.getElementById('btn-lore-ack'),

    ascendModal: document.getElementById('ascend-modal'),
    btnCloseAscend: document.getElementById('btn-close-ascend'),
    ascendModalCycle: document.getElementById('ascend-modal-cycle'),
    ascendCycleTag: document.getElementById('ascend-cycle-tag'),
    ascendStatLy: document.getElementById('ascend-stat-ly'),
    ascendStatCrd: document.getElementById('ascend-stat-crd'),
    ascendStatOps: document.getElementById('ascend-stat-ops'),
    ascendStatMat: document.getElementById('ascend-stat-mat'),
    ascendMetaTransition: document.getElementById('ascend-meta-transition'),
    ascendMintAmount: document.getElementById('ascend-mint-amount'),
    ascendBonusPreview: document.getElementById('ascend-bonus-preview'),
    ascendNextLabel: document.getElementById('ascend-next-label'),
    ascendNextPct: document.getElementById('ascend-next-pct'),
    ascendNextBar: document.getElementById('ascend-next-bar'),
    btnAscendCancel: document.getElementById('btn-ascend-cancel'),
    btnAscendConfirm: document.getElementById('btn-ascend-confirm'),

    toastContainer: document.getElementById('toast-container'),

    devTierPresets: document.getElementById('dev-tier-presets'),
    devArmor: document.getElementById('dev-armor'),
    devHangar: document.getElementById('dev-hangar'),
    devEngine: document.getElementById('dev-engine'),
    devSensor: document.getElementById('dev-sensor'),
    devTriggerSkirmish: document.getElementById('dev-trigger-skirmish'),
    devTestLaunch: document.getElementById('dev-test-launch'),
    devTestDock: document.getElementById('dev-test-dock'),
    devPingScan: document.getElementById('dev-ping-scan'),
    devEnvButtons: document.getElementById('dev-env-buttons'),
    devToggleAutoCycle: document.getElementById('dev-toggle-autocycle'),
    devGrantRes: document.getElementById('dev-grant-res'),
    devSimOffline: document.getElementById('dev-sim-offline'),
    devSimDistance: document.getElementById('dev-sim-distance'),
    devResetSave: document.getElementById('dev-reset-save'),
  };

  const sound = typeof RetroSoundEngine === 'function' ? new RetroSoundEngine() : null;
  const renderer = new PixelSpaceRenderer(el.canvas);
  renderer.setSoundEngine(sound);

  // =========================================================
  // Utility & Economy Calculations (mirrors lib/gameEngine.js)
  // =========================================================
  function nowSynced() {
    return Date.now() + appState.serverOffsetMs;
  }

  function formatInt(n) {
    return Math.floor(Number(n) || 0).toLocaleString('en-US');
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  }

  function formatClock(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(text, isError = false) {
    const node = document.createElement('div');
    node.className = `toast${isError ? ' error' : ''}`;
    node.textContent = text;
    el.toastContainer.appendChild(node);
    window.setTimeout(() => {
      node.remove();
    }, 3000);
  }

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

  function getFabricationSpeedMultiplier(state) {
    const hangarBonus = 1 + (state.mothership.hangarTier - 1) * 0.15;
    const forgeBonus = 1 + ((state.tech?.coreFabricationTech || 1) - 1) * 0.1;
    return hangarBonus * forgeBonus;
  }

  function getPassiveRates(state) {
    const forgeYieldMult = 1 + ((state.tech?.coreFabricationTech || 1) - 1) * 0.2;
    const loreMatMult = 1 + (Number(state.lore?.activeBonuses?.passiveMatPct) || 0) / 100;
    const meta = getMetaCoreBonuses(state);
    const matPerSec =
      (0.2 +
        (state.fleet?.droneFabricator || 0) * 0.8 * forgeYieldMult +
        (state.mothership.armorTier - 1) * 0.3) *
      loreMatMult *
      meta.yieldMult;
    const crdPerSec = (0.15 + (state.mothership.sensorTier - 1) * 0.25) * meta.yieldMult;
    const lyPerHour = 20 * state.mothership.engineTier * meta.cruiseSpeedMult;
    return { matPerSec, crdPerSec, lyPerHour };
  }

  function getLiveEstimate(state) {
    const elapsedSec = Math.max(0, (nowSynced() - state.lastUpdatedAt) / 1000);
    const rates = getPassiveRates(state);
    const deltaMat = rates.matPerSec * elapsedSec;
    const deltaCrd = rates.crdPerSec * elapsedSec;
    const deltaLy = (rates.lyPerHour / 3600) * elapsedSec;

    const baseCycleMat = Number(state.cycleStats?.materialsEarned) || 0;
    const baseCycleCrd = Number(state.cycleStats?.creditsEarned) || 0;
    const baseCycleLy = Number(
      state.cycleStats?.distanceTraveledLy ?? state.mothership.distanceTraveledLy
    ) || 0;
    const baseSignalLy = Number(state.lore?.signalProgressLy) || 0;

    return {
      materials: state.resources.materials + deltaMat,
      credits: state.resources.credits + deltaCrd,
      aiCores: state.resources.aiCores || 0,
      distanceTraveledLy: state.mothership.distanceTraveledLy + deltaLy,
      signalProgressLy: baseSignalLy + deltaLy,
      cycleMaterialsEarned: baseCycleMat + deltaMat,
      cycleCreditsEarned: baseCycleCrd + deltaCrd,
      cycleDistanceTraveledLy: baseCycleLy + deltaLy,
      rates,
    };
  }

  function computePendingAscensionCores(state, live = null) {
    const est = live || getLiveEstimate(state);
    const cycleMat = Math.max(0, Number(est.cycleMaterialsEarned) || 0);
    const cycleLy = Math.max(0, Number(est.cycleDistanceTraveledLy) || 0);
    const score = cycleMat / PRESTIGE_MAT_DIVISOR + cycleLy / PRESTIGE_LY_DIVISOR;
    const pendingCores = score < 1 ? 0 : Math.floor(Math.pow(score, PRESTIGE_EXPONENT));
    const nextTarget = Math.pow(pendingCores + 1, 1 / PRESTIGE_EXPONENT);
    const prevTarget = pendingCores === 0 ? 0 : Math.pow(pendingCores, 1 / PRESTIGE_EXPONENT);
    const span = Math.max(0.0001, nextTarget - prevTarget);
    const nextCoreProgressPct = Math.max(0, Math.min(100, ((score - prevTarget) / span) * 100));
    return {
      pendingCores,
      nextCoreProgressPct,
      cycleMat,
      cycleLy,
    };
  }

  function getFleetCapacity(state) {
    return 12 + (state.mothership.hangarTier - 1) * 8;
  }

  function getTotalFleetCount(state) {
    const f = state.fleet || {};
    return Object.values(f).reduce((acc, v) => acc + (Number(v) || 0), 0);
  }

  function getMaxActiveMissions(state) {
    return 1 + state.mothership.armorTier;
  }

  function getAssignedCounts(state) {
    const assigned = {};
    for (const id of Object.keys(appState.catalog?.units || {})) {
      assigned[id] = 0;
    }
    for (const m of state.activeMissions || []) {
      for (const req of m.requirements || []) {
        if (assigned[req.unitType] !== undefined) {
          assigned[req.unitType] += Number(req.count) || 0;
        }
      }
    }
    return assigned;
  }

  function getGroupReadiness(state, assigned, ids) {
    let ready = 0;
    let total = 0;
    for (const id of ids) {
      const owned = state.fleet?.[id] || 0;
      total += owned;
      ready += Math.max(0, owned - (assigned[id] || 0));
    }
    return { ready, total };
  }

  function getTechUpgradeCost(techDef, currentTier) {
    if (!techDef || currentTier >= techDef.maxTier) return null;
    const mult = Math.pow(techDef.scale, currentTier - 1);
    return {
      materials: Math.round(techDef.baseCost.materials * mult),
      credits: Math.round(techDef.baseCost.credits * mult),
      aiCores: Math.max(1, Math.round(techDef.baseCost.aiCores * Math.pow(1.6, currentTier - 1))),
    };
  }

  function computeMissionPreview(state, mDef) {
    const engineReduction = Math.max(0.55, 1 - (state.mothership.engineTier - 1) * 0.1);
    const loreSpaceDurationMult =
      mDef.category === 'space'
        ? Math.max(0.5, 1 + (Number(state.lore?.activeBonuses?.spaceMissionDurationPct) || 0) / 100)
        : 1;
    const durationMs = Math.max(
      10000,
      Math.round(mDef.durationMs * engineReduction * loreSpaceDurationMult)
    );

    const sensorMult = 1 + (state.mothership.sensorTier - 1) * 0.18;
    const techTier =
      mDef.category === 'space' ? state.tech?.fighterTech || 1 : state.tech?.walkerTech || 1;
    const categoryMult = 1 + (techTier - 1) * 0.2;
    const loreCreditMult = 1 + (Number(state.lore?.activeBonuses?.creditRewardPct) || 0) / 100;
    const meta = getMetaCoreBonuses(state);

    const successBonus =
      (state.mothership.armorTier - 1) * 0.03 +
      (state.mothership.sensorTier - 1) * 0.02 +
      (techTier - 1) * 0.025;
    const successChance = Math.min(0.98, Math.max(0.5, mDef.baseSuccessRate + successBonus));

    const baseCores = Number(mDef.baseRewards.aiCores) || 0;
    const coreBonus = baseCores > 0 ? Math.floor((state.mothership.sensorTier - 1) * 0.5) : 0;

    return {
      durationMs,
      successPct: Math.round(successChance * 100),
      materials: Math.round(
        (mDef.baseRewards.materials || 0) * sensorMult * categoryMult * meta.yieldMult
      ),
      credits: Math.round(
        (mDef.baseRewards.credits || 0) *
          sensorMult *
          categoryMult *
          loreCreditMult *
          meta.yieldMult
      ),
      aiCores: baseCores + coreBonus,
      distanceLy: Math.round(
        (mDef.baseRewards.distanceLy || 0) *
          (1 + (state.mothership.sensorTier - 1) * 0.1) *
          meta.cruiseSpeedMult
      ),
    };
  }

  function expandUnitTypesFromRequirements(requirements, category) {
    if (category === 'ground') return ['ground', 'ground', 'ground'];
    const types = [];
    for (const req of requirements || []) {
      for (let i = 0; i < (req.count || 1); i++) {
        types.push(req.unitType);
      }
    }
    return types;
  }

  function handleLiveRecapEffects(recap) {
    if (!recap) return;
    const autoRelaunched = Array.isArray(recap.autoRelaunchedMissions)
      ? recap.autoRelaunchedMissions
      : [];

    if (Array.isArray(recap.completedMissions) && recap.completedMissions.length > 0) {
      for (const m of recap.completedMissions.slice(-3)) {
        const unitTypes = expandUnitTypesFromRequirements(m.requirements, m.category);
        renderer.spawnSquadronReturn(m.category, m.unitCount || unitTypes.length || 2, unitTypes);
      }
      sound?.playCollect();
      const first = recap.completedMissions[0];
      const totalDone = recap.completedMissionCount || recap.completedMissions.length;
      const tag =
        first.outcome === 'critical'
          ? 'Bonus Haul'
          : first.outcome === 'contested'
            ? 'Contested Recall'
            : 'Mission Complete';
      const extra = totalDone > 1 ? ` (+${totalDone - 1} more)` : '';
      const autoNote = autoRelaunched.length > 0 ? ' · ↻ Auto-Relaunched' : '';
      showToast(`${tag}: ${first.title}${extra}${autoNote}`);
    } else if (recap.totalFabricated > 0) {
      sound?.playCollect();
      showToast(`Fabricated ${recap.totalFabricated} autonomous unit(s).`);
    }

    if (autoRelaunched.length > 0) {
      window.setTimeout(() => {
        for (const launched of autoRelaunched.slice(0, 2)) {
          const unitTypes = expandUnitTypesFromRequirements(launched.requirements, launched.category);
          renderer.spawnSquadronLaunch(
            launched.category,
            launched.unitCount || unitTypes.length || 2,
            unitTypes
          );
        }
        sound?.playDispatch();
      }, 450);
    }

    if (Array.isArray(recap.unlockedLore) && recap.unlockedLore.length > 0) {
      enqueueUnlockedLore(recap.unlockedLore);
    }

    if (Array.isArray(recap.decryptedCaches) && recap.decryptedCaches.length > 0) {
      const latest = recap.decryptedCaches[recap.decryptedCaches.length - 1];
      const count = recap.decryptedCacheCount || recap.decryptedCaches.length;
      renderer.triggerScanPing();
      sound?.playSignalDecrypted();
      const countPrefix = count > 1 ? `${count}x Encrypted Caches` : latest.title;
      showToast(`SIGNAL CACHE: ${countPrefix} (${latest.salvageSummary}) · ${latest.bonusLabel}`);
    }
  }

  function updateAudioButton() {
    if (!el.btnToggleAudio || !sound) return;
    const muted = sound.isMuted();
    el.btnToggleAudio.textContent = muted ? '🔇' : '🔊';
    el.btnToggleAudio.classList.toggle('muted', muted);
    el.btnToggleAudio.setAttribute('aria-pressed', String(muted));
    el.btnToggleAudio.title = muted
      ? 'Sound Muted — Click to Unmute'
      : 'Sound On — Click to Mute';
  }

  // =========================================================
  // API Communication
  // =========================================================
  async function loadInitialState() {
    try {
      const res = await fetch('/api/state', { credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      appState.player = data.player;
      appState.state = data.state;
      appState.catalog = data.catalog;
      appState.loreCatalog = data.catalog?.lore || null;
      appState.serverOffsetMs = data.serverTime - Date.now();
      appState.lastSyncAt = Date.now();

      el.playerIdentity.textContent = data.player.email;
      el.playerIdentity.title = `${data.player.email} (${data.player.authSource})`;

      syncRendererFromState(true);
      renderAll();

      if (data.offlineRecap) {
        showWelcomeRecap(data.offlineRecap);
        if (data.offlineRecap.completedMissions?.length > 0) {
          const first = data.offlineRecap.completedMissions[0];
          renderer.spawnSquadronReturn(
            first.category,
            Math.min(3, first.unitCount || 2),
            expandUnitTypesFromRequirements(first.requirements, first.category)
          );
        }
      }

      const newlyDecrypted =
        Array.isArray(data.unlockedLore) && data.unlockedLore.length > 0
          ? data.unlockedLore
          : data.offlineRecap?.unlockedLore || [];
      if (newlyDecrypted.length > 0) {
        enqueueUnlockedLore(newlyDecrypted);
      }
    } catch (err) {
      el.playerIdentity.textContent = 'auth error';
      showToast(`Connection failed: ${err.message}`, true);
    }
  }

  async function sendAction(payload, opts = {}) {
    if (appState.actionInFlight) return null;
    appState.actionInFlight = true;
    try {
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.serverTime) {
        appState.serverOffsetMs = data.serverTime - Date.now();
      }
      if (data.loreCatalog) {
        appState.loreCatalog = data.loreCatalog;
      }
      if (data.state) {
        appState.state = data.state;
        appState.lastSyncAt = Date.now();
        syncRendererFromState(false);
        renderAll();
      }
      if (data.recap) {
        handleLiveRecapEffects(data.recap);
      }
      if (!res.ok || !data.ok) {
        sound?.playError();
        showToast(data.error || 'Command rejected.', true);
        return null;
      }

      if (opts.toast !== false && data.message) {
        showToast(data.message);
      }
      if (data.offlineRecap) {
        showWelcomeRecap(data.offlineRecap);
        sound?.playCollect();
        if (data.offlineRecap.completedMissions?.length > 0) {
          for (const m of data.offlineRecap.completedMissions.slice(0, 2)) {
            renderer.spawnSquadronReturn(
              m.category,
              m.unitCount || 2,
              expandUnitTypesFromRequirements(m.requirements, m.category)
            );
          }
        }
        if (Array.isArray(data.offlineRecap.unlockedLore) && data.offlineRecap.unlockedLore.length > 0) {
          enqueueUnlockedLore(data.offlineRecap.unlockedLore);
        }
      }
      return data;
    } catch (err) {
      sound?.playError();
      showToast(`Network error: ${err.message}`, true);
      return null;
    } finally {
      appState.actionInFlight = false;
    }
  }

  async function syncWithServer() {
    if (appState.syncInFlight || appState.actionInFlight || !appState.state) return;
    appState.syncInFlight = true;
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: '{}',
      });
      const data = await res.json();
      if (res.ok && data.ok && data.state) {
        appState.serverOffsetMs = data.serverTime - Date.now();
        if (data.loreCatalog) {
          appState.loreCatalog = data.loreCatalog;
        }
        appState.state = data.state;
        appState.lastSyncAt = Date.now();
        syncRendererFromState(false);
        renderAll();
        handleLiveRecapEffects(data.recap);
      }
    } catch {
      // Silent retry on next interval
    } finally {
      appState.syncInFlight = false;
    }
  }

  // =========================================================
  // Welcome Back Offline Recap Banner
  // =========================================================
  function showWelcomeRecap(recap) {
    if (!recap) return;
    el.welcomeElapsed.textContent = `Welcome back — Offline for ${formatDuration(recap.elapsedMs)}`;

    const pills = [];
    if (recap.materialsGained > 0) {
      pills.push(
        `<span class="recap-pill"><strong class="meta-highlight-mat">+${formatInt(recap.materialsGained)}</strong> MAT</span>`
      );
    }
    if (recap.creditsGained > 0) {
      pills.push(
        `<span class="recap-pill"><strong class="meta-highlight-crd">+${formatInt(recap.creditsGained)}</strong> CRD</span>`
      );
    }
    if (recap.aiCoresGained > 0) {
      pills.push(
        `<span class="recap-pill"><strong class="meta-highlight-core">+${formatInt(recap.aiCoresGained)}</strong> CORE</span>`
      );
    }
    if (recap.distanceGained >= 0.5) {
      pills.push(
        `<span class="recap-pill"><strong class="meta-highlight-ly">+${recap.distanceGained.toFixed(1)}</strong> LY</span>`
      );
    }
    const completedTotal = recap.completedMissionCount || recap.completedMissions?.length || 0;
    if (completedTotal > 0) {
      pills.push(
        `<span class="recap-pill"><strong>${completedTotal}</strong> Mission(s) Resolved</span>`
      );
    }
    if (recap.totalFabricated > 0) {
      pills.push(
        `<span class="recap-pill"><strong>${recap.totalFabricated}</strong> Unit(s) Built</span>`
      );
    }
    if (recap.unlockedLore?.length > 0) {
      pills.push(
        `<span class="recap-pill"><strong class="meta-highlight-core">${recap.unlockedLore.length}</strong> Signal(s) Decrypted</span>`
      );
    }
    const cacheTotal = recap.decryptedCacheCount || recap.decryptedCaches?.length || 0;
    if (cacheTotal > 0) {
      pills.push(
        `<span class="recap-pill"><strong class="meta-highlight-core">${cacheTotal}</strong> Encrypted Cache(s)</span>`
      );
    }
    if (pills.length === 0) {
      pills.push(`<span class="recap-pill">Autonomous bay systems held steady.</span>`);
    }

    el.welcomeMetrics.innerHTML = pills.join('');
    el.welcomeBanner.classList.remove('hidden');
  }

  // =========================================================
  // Renderer Synchronization & Responsive Drawer Layout
  // =========================================================
  function syncRendererFromState(instantEnv) {
    const s = appState.state;
    if (!s) return;

    const activeSpaceMissions = (s.activeMissions || []).filter((m) => m.category === 'space').length;
    const activeGroundMissions = (s.activeMissions || []).filter((m) => m.category === 'ground').length;
    const assigned = getAssignedCounts(s);
    const fighterSquadrons = getGroupReadiness(s, assigned, FIGHTER_IDS);

    const readyFighterTypes = [];
    for (const id of ['lightFighter', 'reconDrone', 'heavyBomber']) {
      const owned = s.fleet?.[id] || 0;
      const readyForType = Math.max(0, owned - (assigned[id] || 0));
      for (let i = 0; i < readyForType; i++) {
        readyFighterTypes.push(id);
      }
    }

    renderer.setShipState({
      armorTier: s.mothership.armorTier,
      engineTier: s.mothership.engineTier,
      sensorTier: s.mothership.sensorTier,
      hangarTier: s.mothership.hangarTier,
      droneFabricators: s.fleet?.droneFabricator || 0,
      fighterCount: fighterSquadrons.total,
      fighterReadyCount: fighterSquadrons.ready,
      fighterSquadrons,
      readyFighterTypes,
      activeSpaceMissions,
      activeGroundMissions,
    });

    renderer.setEnvironment(s.environment.current, instantEnv);
    renderer.setAutoCycle(s.environment.autoCycle);
    updateSectorPill(renderer.currentEnv);
  }

  function updateSectorPill(envId) {
    el.sectorPill.textContent = ENV_LABELS[envId] || envId;
  }

  function updateDrawerLayout() {
    const isMobile = mobileMq.matches;
    el.hudDrawer.classList.toggle('collapsed', !appState.drawerOpen);
    el.btnToggleDesktopHud.classList.toggle('active', appState.drawerOpen);
    el.btnToggleDesktopHud.setAttribute('aria-expanded', String(appState.drawerOpen));

    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      const isSelected = appState.drawerOpen && btn.dataset.tab === appState.activeTab;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });

    document.querySelectorAll('.desktop-tabs .tab-btn').forEach((btn) => {
      const isSelected = btn.dataset.tab === appState.activeTab;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });

    if (isMobile) {
      renderer.setShipAnchor(0.5, appState.drawerOpen ? 0.27 : 0.49);
    } else {
      const anchorX = appState.drawerOpen ? 0.35 : 0.5;
      const anchorY = appState.devOpen ? 0.34 : 0.5;
      renderer.setShipAnchor(anchorX, anchorY);
    }
  }

  function setActiveTab(tabId, fromMobileBar = false) {
    if (!TAB_META[tabId]) return;

    if (fromMobileBar && appState.drawerOpen && appState.activeTab === tabId) {
      appState.drawerOpen = false;
      updateDrawerLayout();
      return;
    }

    appState.activeTab = tabId;
    appState.drawerOpen = true;

    el.drawerHeading.textContent = TAB_META[tabId].title;
    el.drawerSubtitle.textContent = TAB_META[tabId].subtitle;

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabId}`);
    });

    updateDrawerLayout();
  }

  function toggleDevPanel(forceState) {
    appState.devOpen = typeof forceState === 'boolean' ? forceState : !appState.devOpen;
    el.devPanel.classList.toggle('hidden', !appState.devOpen);
    el.btnToggleDev.classList.toggle('active', appState.devOpen);
    el.btnToggleDev.setAttribute('aria-expanded', String(appState.devOpen));
    updateDrawerLayout();
  }

  // =========================================================
  // Milestone 4: Quantum Ascendancy Confirmation Terminal
  // =========================================================
  function toggleAscendModal(forceState) {
    const nextOpen = typeof forceState === 'boolean' ? forceState : !appState.ascendOpen;
    appState.ascendOpen = nextOpen;
    el.ascendModal?.classList.toggle('hidden', !appState.ascendOpen);
    if (appState.ascendOpen) {
      renderAscendModal();
    }
  }

  function renderAscendModal() {
    const s = appState.state;
    if (!s || !el.ascendModal) return;

    const live = getLiveEstimate(s);
    const pending = computePendingAscensionCores(s, live);
    const cycleNum = (Number(s.ascensionCount) || 0) + 1;
    const heldMeta = Math.max(0, Math.floor(Number(s.metaCores) || 0));
    const projectedMeta = heldMeta + pending.pendingCores;

    if (el.ascendModalCycle) {
      el.ascendModalCycle.textContent = `QUANTUM ASCENDANCY // CYCLE #${cycleNum}`;
    }
    if (el.ascendCycleTag) {
      el.ascendCycleTag.textContent = `CYCLE ${cycleNum}`;
    }
    if (el.ascendStatLy) {
      el.ascendStatLy.textContent = `${formatInt(live.cycleDistanceTraveledLy)} LY`;
    }
    if (el.ascendStatCrd) {
      el.ascendStatCrd.textContent = `${formatInt(live.cycleCreditsEarned)} CRD`;
    }
    if (el.ascendStatOps) {
      const ops = Math.floor(Number(s.cycleStats?.missionsCompleted) || 0);
      el.ascendStatOps.textContent = `${ops.toLocaleString('en-US')} Ops`;
    }
    if (el.ascendStatMat) {
      el.ascendStatMat.textContent = `${formatInt(live.cycleMaterialsEarned)} MAT`;
    }
    if (el.ascendMetaTransition) {
      el.ascendMetaTransition.textContent = `Held: ${heldMeta} → ${projectedMeta} Meta-Cores`;
    }
    if (el.ascendMintAmount) {
      const unitLabel = pending.pendingCores === 1 ? 'AI CORE MATRIX' : 'AI CORE MATRICES';
      el.ascendMintAmount.textContent = `+${pending.pendingCores} ${unitLabel}`;
    }
    if (el.ascendBonusPreview) {
      const newYieldPct = projectedMeta * 10;
      const newCruisePct = projectedMeta * 5;
      el.ascendBonusPreview.textContent =
        pending.pendingCores > 0
          ? `Post-Jump Permanent Boost: +${newYieldPct}% MAT/CRD Yields & +${newCruisePct}% Drift Speed`
          : `Current Permanent Boost: +${heldMeta * 10}% Yields & +${heldMeta * 5}% Drift Speed (Mint ≥ 1 Core to Jump)`;
    }
    if (el.ascendNextLabel) {
      el.ascendNextLabel.textContent =
        pending.pendingCores === 0
          ? 'Progress toward first AI Core Matrix (1,500 MAT or 500 LY)'
          : `Progress toward Core #${pending.pendingCores + 1}`;
    }
    if (el.ascendNextPct) {
      el.ascendNextPct.textContent = `${Math.floor(pending.nextCoreProgressPct)}%`;
    }
    if (el.ascendNextBar) {
      el.ascendNextBar.style.width = `${pending.nextCoreProgressPct.toFixed(1)}%`;
    }
    if (el.btnAscendConfirm) {
      el.btnAscendConfirm.disabled = pending.pendingCores < 1 || appState.actionInFlight;
    }
  }

  // =========================================================
  // Milestone 3/4: Infinite Signal Decryption & System Menu
  // =========================================================
  function getLoreCategoryClass(category) {
    const lower = String(category || '').toLowerCase();
    if (lower.includes('distress')) return 'cat-distress';
    if (lower.includes('ark') || lower.includes('flight')) return 'cat-ark';
    if (lower.includes('probe') || lower.includes('derelict')) return 'cat-probe';
    if (lower.includes('precursor')) return 'cat-precursor';
    return '';
  }

  function getSignalDecryptionProgress(state, liveSignalProgressLy) {
    const lore = state?.lore || {};
    const catalog = appState.loreCatalog || appState.catalog?.lore || {
      milestoneIntervalLy: 500,
      totalCount: 0,
      unlockedCount: 0,
      categories: [],
      entries: [],
    };
    const interval = Math.max(50, Number(lore.milestoneIntervalLy) || catalog.milestoneIntervalLy || 500);
    const unlockedCount = Number(catalog.unlockedCount) || (lore.unlockedIds || []).length;
    const totalCount = Number(catalog.totalCount) || unlockedCount;
    const allUnlocked = totalCount > 0 && unlockedCount >= totalCount;
    const rawProgress = Math.max(0, Number(liveSignalProgressLy) || 0);
    const readyToDecrypt = rawProgress >= interval;
    const progressInInterval = readyToDecrypt ? interval : rawProgress;
    const pct = Math.min(100, (progressInInterval / interval) * 100);
    const cachesDecrypted = Math.max(0, Math.floor(Number(lore.repeatableCachesDecrypted) || 0));

    return {
      interval,
      unlockedCount,
      totalCount,
      allUnlocked,
      cachesDecrypted,
      rawProgress,
      readyToDecrypt,
      progressInInterval,
      pct,
    };
  }

  function enqueueUnlockedLore(entries) {
    if (!Array.isArray(entries) || entries.length === 0) return;

    const existingIds = new Set(appState.loreModalQueue.map((item) => item.id));
    if (appState.activeLoreModal?.id) {
      existingIds.add(appState.activeLoreModal.id);
    }

    let added = 0;
    for (const entry of entries) {
      if (!entry || !entry.id || existingIds.has(entry.id)) continue;
      existingIds.add(entry.id);
      appState.loreModalQueue.push(entry);
      added += 1;
    }

    if (added === 0) return;

    if (!appState.activeLoreModal) {
      appState.loreModalBatchTotal = appState.loreModalQueue.length;
      appState.loreModalBatchIndex = 0;
      showNextLoreModal();
    } else {
      appState.loreModalBatchTotal += added;
      updateLoreModalQueueUi();
    }
  }

  function updateLoreModalQueueUi() {
    if (!el.loreModalQueuePill || !el.btnLoreAck) return;
    if (appState.loreModalBatchTotal > 1) {
      el.loreModalQueuePill.textContent = `${appState.loreModalBatchIndex} / ${appState.loreModalBatchTotal}`;
      el.loreModalQueuePill.classList.remove('hidden');
    } else {
      el.loreModalQueuePill.classList.add('hidden');
    }
    el.btnLoreAck.textContent =
      appState.loreModalQueue.length > 0 ? 'Next Signal ▸' : 'Archive Signal';
  }

  function showNextLoreModal() {
    if (appState.loreModalQueue.length === 0) {
      appState.activeLoreModal = null;
      appState.loreModalBatchTotal = 0;
      appState.loreModalBatchIndex = 0;
      el.loreModal?.classList.add('hidden');
      return;
    }

    const entry = appState.loreModalQueue.shift();
    appState.activeLoreModal = entry;
    appState.loreModalBatchIndex += 1;

    const milestoneLy = Number(entry.milestoneLy) || 500;
    el.loreModalMilestone.textContent = `${milestoneLy.toLocaleString('en-US')} LY THRESHOLD`;
    el.loreModalCategory.textContent = entry.category || 'Deep-Space Signal';
    el.loreModalCategory.className = `lore-cat-badge ${getLoreCategoryClass(entry.category)}`;
    el.loreModalId.textContent = `ID: ${entry.id}`;
    el.loreModalTitle.textContent = entry.title || 'Decrypted Transmission';
    el.loreModalFlavor.textContent = entry.flavorText || '';
    el.loreModalBonus.textContent = entry.bonusLabel || 'Telemetry Updated';

    updateLoreModalQueueUi();
    el.loreModal.classList.remove('hidden');
    renderer.triggerScanPing();
    sound?.playSignalDecrypted();
  }

  function closeLoreModal(openArchiveAfter = false) {
    if (openArchiveAfter) {
      appState.loreModalQueue = [];
      appState.activeLoreModal = null;
      appState.loreModalBatchTotal = 0;
      appState.loreModalBatchIndex = 0;
      el.loreModal.classList.add('hidden');
      toggleSystemMenu(true, 'lore');
      return;
    }

    if (appState.loreModalQueue.length > 0) {
      showNextLoreModal();
    } else {
      appState.activeLoreModal = null;
      appState.loreModalBatchTotal = 0;
      appState.loreModalBatchIndex = 0;
      el.loreModal.classList.add('hidden');
    }
  }

  function toggleSystemMenu(forceState, targetView = null) {
    const nextOpen = typeof forceState === 'boolean' ? forceState : !appState.menuOpen;
    appState.menuOpen = nextOpen;

    if (nextOpen && targetView) {
      appState.activeMenuView = targetView;
    }

    el.systemMenuModal.classList.toggle('hidden', !appState.menuOpen);
    el.btnToggleMenu.classList.toggle('active', appState.menuOpen);
    el.btnToggleMenu.setAttribute('aria-expanded', String(appState.menuOpen));

    if (appState.menuOpen) {
      setMenuView(appState.activeMenuView);
    }
  }

  function setMenuView(viewId) {
    if (!['manual', 'lore', 'hub'].includes(viewId)) return;
    appState.activeMenuView = viewId;

    document.querySelectorAll('.menu-tab-btn').forEach((btn) => {
      const active = btn.dataset.menuView === viewId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    document.querySelectorAll('.menu-view').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `menu-view-${viewId}`);
    });

    renderSystemMenuViews();
  }

  function renderSystemMenuViews() {
    const s = appState.state;
    const loreCatalog = appState.loreCatalog || appState.catalog?.lore;
    if (el.badgeMenuLoreCount && loreCatalog) {
      el.badgeMenuLoreCount.textContent = `${loreCatalog.unlockedCount}/${loreCatalog.totalCount}`;
    }

    renderFieldManual(s);
    renderLoreArchive(s, loreCatalog);
    renderHubView(s, loreCatalog);
  }

  function renderFieldManual(state) {
    if (!el.menuViewManual) return;
    const interval = state?.lore?.milestoneIntervalLy || 500;
    const maxSlots = state ? getMaxActiveMissions(state) : 2;
    const cap = state ? getFleetCapacity(state) : 12;
    const meta = getMetaCoreBonuses(state);

    el.menuViewManual.innerHTML = `
      <div class="manual-intro">
        <strong>ARK-09 // NOMAD Operations Field Manual</strong> — Quick-reference guide to autonomous fleet economy, infinite drift &amp; signal decryption, Auto-Relaunch routing, and Quantum Ascendancy.
      </div>

      <div class="manual-grid">
        <article class="manual-card">
          <div class="manual-card-head">
            <h3 class="manual-card-title">Economy &amp; Resources</h3>
            <span class="card-tag space">MAT · CRD · CORE</span>
          </div>
          <ul class="manual-list">
            <li><strong class="meta-highlight-mat">Materials (MAT):</strong> Primary fabrication alloy. Passively harvested by <strong>Drone Fabricators</strong> (+0.8 MAT/s base, scaled by AI Core Auto-Forge, Lore buffs &amp; Meta-Cores), Hull Armor tiers, and Space Operations.</li>
            <li><strong class="meta-highlight-crd">Credits (CRD):</strong> Galactic settlement currency earned via Sensor Array trickle (+0.15/s base) and all Mission payouts (boosted by Derelict Probe signals &amp; Meta-Cores). Spent on Hull Refits &amp; Firmware.</li>
            <li><strong class="meta-highlight-core">AI Core Fragments (CORE):</strong> Rare neural shards extracted from <strong>Ground &amp; Station Infiltrations</strong> and Precursor Signal decryptions. Required for Tier 3–4 Hull Refits and Fleet Firmware.</li>
          </ul>
        </article>

        <article class="manual-card">
          <div class="manual-card-head">
            <h3 class="manual-card-title">Squadrons &amp; Auto-Dispatch</h3>
            <span class="card-tag ground">Cap: ${cap} Units</span>
          </div>
          <ul class="manual-list">
            <li><strong>Fighter Squadrons</strong> (<em>Recon Drone, Light Fighter, Heavy Bomber</em>): Dispatched on <strong>Space Operations</strong> for MAT, CRD &amp; LY. Ready fighters remain docked inside ARK-09's hangar bays and scramble (2–4 craft) to intercept incoming raider wings.</li>
            <li><strong>Automated Fleet Routing:</strong> Enable <strong>Auto-Relaunch</strong> on repeatable Space Operations (<em>Sector Perimeter Patrol</em>, <em>Asteroid Belt Mining</em>) to automatically re-queue and launch expeditions whenever loot is claimed and squadrons are docked.</li>
            <li><strong>Ground Walkers &amp; Fabricators:</strong> Walkers run Ground Infiltrations for CORE &amp; CRD; Drone Fabricators stay aboard ARK-09 printing Materials.</li>
          </ul>
        </article>

        <article class="manual-card">
          <div class="manual-card-head">
            <h3 class="manual-card-title">Infinite Drift &amp; Signals</h3>
            <span class="card-tag maxed">Loop: ${interval} LY</span>
          </div>
          <ul class="manual-list">
            <li><strong>Infinite Continuous Drift:</strong> ARK-09 drifts endlessly along the ORIGIN-PRIME vector without halting or auto-resetting. Offline catch-up simulates up to <strong>7 days</strong> of passive income, drift, fabrication, and auto-relaunching patrols.</li>
            <li><strong>Repeating Signal Decryption:</strong> Every <strong>${interval} LY</strong>, the signal meter decrypts the next Lore file from <code>data/lore/</code> (or rolls a repeatable <strong>Encrypted Cache</strong> once all seeded files are unlocked), applies a permanent passive buff, and resets cleanly to <code>0/${interval} LY</code>.</li>
          </ul>
          <div class="manual-formula">
            Drift Rate = (Engine Tier × 20 LY/hr) × Meta-Core Speed + Mission LY<br />
            Signal Decryption Loop = Every ${interval} LY (Infinite)
          </div>
        </article>

        <article class="manual-card">
          <div class="manual-card-head">
            <h3 class="manual-card-title">Quantum Ascendancy</h3>
            <span class="card-tag">Meta: ${meta.metaCores}</span>
          </div>
          <ul class="manual-list">
            <li><strong>Header Trigger (⚡ ASCEND):</strong> Accrues permanent <strong>AI Core Matrices (Meta-Cores)</strong> from Materials gathered and Lightyears drifted during the current cycle. Pulses when ≥ 1 Core can be claimed.</li>
            <li><strong>Permanent Power:</strong> Each Meta-Core permanently grants <strong>+10% MAT/CRD Yields</strong> and <strong>+5% Drift Speed</strong> across all future cycles (Current: <strong>+${meta.yieldBonusPct}% Yields, +${meta.cruiseSpeedBonusPct}% Drift</strong>).</li>
            <li><strong>Persistence:</strong> Hull tiers, firmware, raw MAT/CRD, and active squads reset on Jump; Decrypted Lore Logs, permanent lore/cache buffs, and Meta-Cores persist forever.</li>
          </ul>
          <div class="manual-formula">
            Pending Cores = floor((Cycle MAT / 1500 + Cycle LY / 500)^0.85) · Slots: ${maxSlots}
          </div>
        </article>
      </div>
    `;
  }

  function renderLoreArchive(state, loreCatalog) {
    if (!el.menuViewLore) return;
    if (!state || !loreCatalog) {
      el.menuViewLore.innerHTML = `<div class="empty-state">Synchronizing deep-space signal archive...</div>`;
      return;
    }

    const live = getLiveEstimate(state);
    const sig = getSignalDecryptionProgress(state, live.signalProgressLy);
    const bonuses = state.lore?.activeBonuses || {};

    const passiveMatPct = Number(bonuses.passiveMatPct) || 0;
    const spaceDurPct = Number(bonuses.spaceMissionDurationPct) || 0;
    const creditPct = Number(bonuses.creditRewardPct) || 0;
    const coresGranted = Number(bonuses.aiCoreFragmentsGranted) || 0;

    const categories = loreCatalog.categories || [];
    const entries = loreCatalog.entries || [];

    const nextTargetLabel = sig.allUnlocked
      ? `Next Encrypted Cache: <strong>${Math.floor(sig.progressInInterval)} / ${sig.interval} LY</strong>`
      : `Next Signal: <strong>${Math.floor(sig.progressInInterval)} / ${sig.interval} LY</strong>`;

    let html = `
      <div class="lore-summary-panel">
        <div class="lore-summary-top">
          <span>Decrypted Signals: <strong>${sig.unlockedCount} / ${sig.totalCount}</strong>${
            sig.cachesDecrypted > 0 ? ` · Caches: <strong>${sig.cachesDecrypted}</strong>` : ''
          }</span>
          <span>${nextTargetLabel}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill emerald" style="width: ${sig.pct.toFixed(1)}%"></div>
        </div>
        <div class="lore-buff-strip">
          <span class="lore-buff-chip ${passiveMatPct > 0 ? 'active' : ''}">+${passiveMatPct}% Passive MAT</span>
          <span class="lore-buff-chip ${spaceDurPct < 0 ? 'active' : ''}">${spaceDurPct}% Space Op Time</span>
          <span class="lore-buff-chip ${creditPct > 0 ? 'active' : ''}">+${creditPct}% Credit Yields</span>
          <span class="lore-buff-chip ${coresGranted > 0 ? 'active' : ''}">+${coresGranted} AI Core Recovered</span>
        </div>
      </div>

      <div class="filter-bar" role="group" aria-label="Lore Category Filter">
        <button class="filter-pill ${appState.loreCategoryFilter === 'all' ? 'active' : ''}" type="button" data-lore-filter="all">
          All (${sig.unlockedCount}/${sig.totalCount})
        </button>
    `;

    for (const cat of categories) {
      const inCat = entries.filter((e) => e.category === cat);
      const unlockedInCat = inCat.filter((e) => !e.locked).length;
      html += `
        <button class="filter-pill ${appState.loreCategoryFilter === cat ? 'active' : ''}" type="button" data-lore-filter="${escapeHtml(cat)}">
          ${escapeHtml(cat)} (${unlockedInCat}/${inCat.length})
        </button>
      `;
    }
    html += `</div>`;

    const visibleCategories =
      appState.loreCategoryFilter === 'all'
        ? categories
        : categories.filter((c) => c === appState.loreCategoryFilter);

    if (visibleCategories.length === 0) {
      html += `<div class="empty-state">No signal transmissions found in this archive filter.</div>`;
    } else {
      for (const cat of visibleCategories) {
        const catEntries = entries.filter((e) => e.category === cat);
        const unlockedInCat = catEntries.filter((e) => !e.locked).length;
        const catClass = getLoreCategoryClass(cat);

        html += `
          <div class="lore-cat-section">
            <div class="lore-cat-heading">
              <span class="lore-cat-badge ${catClass}">${escapeHtml(cat)}</span>
              <span>${unlockedInCat} / ${catEntries.length} Decrypted</span>
            </div>
        `;

        for (const item of catEntries) {
          if (item.locked) {
            html += `
              <article class="lore-entry-card locked">
                <div class="lore-entry-header">
                  <h4 class="lore-entry-title">[ENCRYPTED CARRIER SIGNAL]</h4>
                  <span class="card-tag">LOCKED</span>
                </div>
                <p class="lore-locked-text">Drift additional light-years along ORIGIN-PRIME (every ${sig.interval} LY) to decrypt this deep-space transmission.</p>
              </article>
            `;
          } else {
            const milestoneLabel = item.milestoneLy
              ? `Decrypted at ${Number(item.milestoneLy).toLocaleString('en-US')} LY`
              : 'Decrypted';
            html += `
              <article class="lore-entry-card">
                <div class="lore-entry-header">
                  <h4 class="lore-entry-title">${escapeHtml(item.title)}</h4>
                  <span class="card-tag maxed">DECRYPTED</span>
                </div>
                <p class="lore-entry-text">${escapeHtml(item.flavorText)}</p>
                <div class="lore-entry-footer">
                  <span class="lore-entry-bonus">${escapeHtml(item.bonusLabel || '')}</span>
                  <span class="lore-entry-meta">${escapeHtml(milestoneLabel)} · ${escapeHtml(item.id)}</span>
                </div>
              </article>
            `;
          }
        }

        html += `</div>`;
      }
    }

    el.menuViewLore.innerHTML = html;
  }

  function renderHubView(state, loreCatalog) {
    if (!el.menuViewHub) return;
    const email = appState.player?.email || state?.playerEmail || 'authenticated pilot';
    const live = state ? getLiveEstimate(state) : null;
    const driftedLy = state && live ? Math.floor(live.distanceTraveledLy) : 0;
    const unlocked = loreCatalog?.unlockedCount ?? (state?.lore?.unlockedIds?.length || 0);
    const total = loreCatalog?.totalCount ?? 4;
    const cycleNum = (Number(state?.ascensionCount) || 0) + 1;
    const metaCores = Math.max(0, Math.floor(Number(state?.metaCores) || 0));

    el.menuViewHub.innerHTML = `
      <div class="hub-card">
        <div>
          <span class="retro-kicker">RG FAMILY HUB // NAVIGATION LINK</span>
          <h3 class="hub-title">Return to RG Family Hub</h3>
        </div>
        <p class="hub-desc">
          Your fleet progress is automatically committed to disk on the server. Passive Material harvesting, infinite drift along <strong>ORIGIN-PRIME</strong>, fabrication queues, and Auto-Relaunching squadrons will continue running autonomously while you are away.
        </p>

        <div class="hub-meta-grid">
          <div class="stat-tile">
            <span class="stat-tile-label">Authenticated Profile</span>
            <span class="stat-tile-value" style="font-size: 0.78rem; word-break: break-all;">${escapeHtml(email)}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-tile-label">Cycle #${cycleNum} &amp; Signals</span>
            <span class="stat-tile-value" style="font-size: 0.82rem;">${driftedLy.toLocaleString('en-US')} LY · ${unlocked}/${total} Lore · ⚡ ${metaCores} Meta</span>
          </div>
        </div>

        <a
          id="btn-return-hub"
          class="hub-return-btn"
          href="https://rgfamily.app"
          rel="noopener noreferrer"
        >
          <span>← Return to RG Family Hub</span>
        </a>
        <span class="hub-url-note">Destination: https://rgfamily.app</span>
      </div>
    `;
  }

  // =========================================================
  // HUD Rendering
  // =========================================================
  function renderAll() {
    if (!appState.state || !appState.catalog) return;
    renderTopHud();
    renderBadges();
    renderMissionsPanel();
    renderHangarPanel();
    renderUpgradesPanel();
    renderLogPanel();
    renderDevPanelState();
    if (appState.ascendOpen) {
      renderAscendModal();
    }
    if (appState.menuOpen) {
      renderSystemMenuViews();
    } else if (el.badgeMenuLoreCount) {
      const loreCatalog = appState.loreCatalog || appState.catalog?.lore;
      if (loreCatalog) {
        el.badgeMenuLoreCount.textContent = `${loreCatalog.unlockedCount}/${loreCatalog.totalCount}`;
      }
    }
  }

  function renderTopHud() {
    const s = appState.state;
    if (!s) return;
    const live = getLiveEstimate(s);
    const sig = getSignalDecryptionProgress(s, live.signalProgressLy);
    const pending = computePendingAscensionCores(s, live);

    el.shipName.textContent = s.mothership.name;
    el.resMaterials.textContent = formatInt(live.materials);
    el.rateMaterials.textContent = `+${live.rates.matPerSec.toFixed(1)}/s`;
    el.resCredits.textContent = formatInt(live.credits);
    el.rateCredits.textContent = `+${live.rates.crdPerSec.toFixed(1)}/s`;
    el.resCores.textContent = formatInt(live.aiCores);

    if (el.ascensionPill) {
      const ascCount = Math.max(0, Math.floor(Number(s.ascensionCount) || 0));
      const metaCores = Math.max(0, Math.floor(Number(s.metaCores) || 0));
      const showPill = ascCount > 0 || metaCores > 0;
      el.ascensionPill.classList.toggle('hidden', !showPill);
      if (showPill) {
        el.ascensionPill.textContent = `CYCLE ${ascCount + 1} · ⚡ ${metaCores} META`;
      }
    }

    // Infinite loop distance meter (ORIGIN-PRIME: X LY) & looping 500 LY signal bar
    el.homelandBarFill.style.width = `${sig.pct.toFixed(2)}%`;
    el.homelandDistance.textContent = `${Math.floor(live.distanceTraveledLy).toLocaleString('en-US')} LY`;

    if (el.signalProgressText) {
      el.signalProgressText.textContent = `SIG ${Math.floor(sig.progressInInterval)}/${sig.interval} LY`;
    }

    if (el.btnAscend && el.ascendPendingBadge) {
      const canClaim = pending.pendingCores >= 1;
      el.btnAscend.classList.toggle('ready', canClaim);
      el.ascendPendingBadge.textContent = `(+${pending.pendingCores} CORE)`;
      el.btnAscend.title = canClaim
        ? `Quantum Jump Ready — Click to mint +${pending.pendingCores} permanent AI Core Matri${pending.pendingCores === 1 ? 'x' : 'ces'}`
        : `Quantum Ascendancy — ${Math.floor(pending.nextCoreProgressPct)}% toward next AI Core Matrix`;
    }
  }

  function renderBadges() {
    const s = appState.state;
    const mCount = (s.activeMissions || []).length;
    const fCount = (s.fabricationQueue || []).length;

    for (const badge of [el.badgeMissionsDesk, el.badgeMissionsMob]) {
      badge.textContent = String(mCount);
      badge.classList.toggle('hidden', mCount === 0);
    }
    for (const badge of [el.badgeHangarDesk, el.badgeHangarMob]) {
      badge.textContent = String(fCount);
      badge.classList.toggle('hidden', fCount === 0);
    }
  }

  function renderRewardsRow(rewards) {
    const parts = [];
    if (rewards.materials > 0) {
      parts.push(`<span class="meta-highlight-mat">+${rewards.materials} MAT</span>`);
    }
    if (rewards.credits > 0) {
      parts.push(`<span class="meta-highlight-crd">+${rewards.credits} CRD</span>`);
    }
    if (rewards.aiCores > 0) {
      parts.push(`<span class="meta-highlight-core">+${rewards.aiCores} CORE</span>`);
    }
    if (rewards.distanceLy > 0) {
      parts.push(`<span class="meta-highlight-ly">+${rewards.distanceLy} LY</span>`);
    }
    return parts.join('');
  }

  function renderMissionsPanel() {
    const s = appState.state;
    const now = nowSynced();
    const maxSlots = getMaxActiveMissions(s);
    const assigned = getAssignedCounts(s);
    const fighters = getGroupReadiness(s, assigned, FIGHTER_IDS);
    const walkers = getGroupReadiness(s, assigned, WALKER_IDS);

    let html = `
      <div class="fleet-summary-grid">
        <div class="stat-tile">
          <span class="stat-tile-label">Fighter Squadrons</span>
          <span class="stat-tile-value">${fighters.ready} / ${fighters.total} Ready</span>
        </div>
        <div class="stat-tile">
          <span class="stat-tile-label">Ground Walkers</span>
          <span class="stat-tile-value">${walkers.ready} / ${walkers.total} Ready</span>
        </div>
      </div>
      <div class="section-kicker">
        <span>Active Operations</span>
        <span>${s.activeMissions.length} / ${maxSlots} Slots</span>
      </div>
    `;

    if (s.activeMissions.length === 0) {
      html += `<div class="empty-state">No squadrons deployed. Dispatch Space Ops or Ground Infiltrations below.</div>`;
    } else {
      for (const m of s.activeMissions) {
        const remaining = Math.max(0, m.endsAt - now);
        const pct = Math.min(100, Math.max(0, ((m.durationMs - remaining) / m.durationMs) * 100));
        const riskKey = m.riskLevel || 'low';
        const isAutoOn = Boolean(s.autoRelaunch?.[m.missionId]);
        html += `
          <article class="card active-task" data-live-mission="${escapeHtml(m.id)}">
            <div class="card-top">
              <h3 class="card-title">${escapeHtml(m.title)}</h3>
              <div class="card-badges">
                ${isAutoOn ? '<span class="auto-active-badge" title="Auto-Relaunch enabled">↻ AUTO</span>' : ''}
                <span class="risk-badge risk-${escapeHtml(riskKey)}">${Math.round((m.successChance || 0.9) * 100)}%</span>
                <span class="card-tag ${escapeHtml(m.category)}">${m.category === 'space' ? 'Space Op' : 'Infiltration'}</span>
              </div>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${m.category === 'ground' ? 'emerald' : ''}" data-mission-bar="${escapeHtml(m.id)}" style="width: ${pct.toFixed(1)}%"></div>
            </div>
            <div class="meta-row">
              <span data-mission-timer="${escapeHtml(m.id)}">${formatDuration(remaining)} remaining</span>
              ${renderRewardsRow(m.rewards || {})}
            </div>
          </article>
        `;
      }
    }

    html += `
      <div class="section-kicker">
        <span>Operation Categories</span>
        <span>Select &amp; Dispatch</span>
      </div>
      <div class="filter-bar" role="group" aria-label="Mission Category Filter">
        <button class="filter-pill ${appState.missionFilter === 'all' ? 'active' : ''}" type="button" data-mission-filter="all">All Ops</button>
        <button class="filter-pill ${appState.missionFilter === 'space' ? 'active' : ''}" type="button" data-mission-filter="space">Space Ops</button>
        <button class="filter-pill ${appState.missionFilter === 'ground' ? 'active' : ''}" type="button" data-mission-filter="ground">Infiltrations</button>
      </div>
    `;

    const visibleMissions = appState.catalog.missions.filter(
      (m) => appState.missionFilter === 'all' || m.category === appState.missionFilter
    );

    for (const mDef of visibleMissions) {
      const preview = computeMissionPreview(s, mDef);
      const reqChips = [];
      let unitsSatisfied = true;
      let missingUnitMsg = '';

      for (const req of mDef.requirements) {
        const owned = s.fleet?.[req.unitType] || 0;
        const ready = Math.max(0, owned - (assigned[req.unitType] || 0));
        const ok = ready >= req.count;
        const uName = appState.catalog.units[req.unitType]?.name || req.unitType;
        if (!ok && unitsSatisfied) {
          unitsSatisfied = false;
          missingUnitMsg = `Need ${req.count} ${uName}`;
        }
        reqChips.push(
          `<span class="req-chip ${ok ? 'req-ok' : 'req-short'}">${ready}/${req.count} ${escapeHtml(uName)}</span>`
        );
      }

      let lockReason = '';
      if (mDef.req.sensorTier && s.mothership.sensorTier < mDef.req.sensorTier) {
        lockReason = `Sensors T${mDef.req.sensorTier}`;
      } else if (mDef.req.hangarTier && s.mothership.hangarTier < mDef.req.hangarTier) {
        lockReason = `Hangar T${mDef.req.hangarTier}`;
      } else if (mDef.req.armorTier && s.mothership.armorTier < mDef.req.armorTier) {
        lockReason = `Armor T${mDef.req.armorTier}`;
      } else if (s.activeMissions.length >= maxSlots) {
        lockReason = 'Slots Full';
      } else if (!unitsSatisfied) {
        lockReason = missingUnitMsg;
      }

      const riskLabel = RISK_LABELS[mDef.riskLevel] || 'Low Risk';
      const autoEligible = Boolean(mDef.autoRelaunchEligible);
      const autoEnabled = Boolean(s.autoRelaunch?.[mDef.id]);
      const footerLeft = autoEligible
        ? `
          <label class="auto-relaunch-toggle ${autoEnabled ? 'enabled' : ''}" title="Automatically re-queue and launch on completion when squadrons are docked">
            <input
              type="checkbox"
              class="auto-relaunch-checkbox"
              data-action="toggle-auto-relaunch"
              data-mission-id="${escapeHtml(mDef.id)}"
              ${autoEnabled ? 'checked' : ''}
            />
            <span>Auto-Relaunch</span>
          </label>
        `
        : `<span class="meta-row">${mDef.category === 'space' ? 'Fighter Squadron Op' : 'Ground Walker Infiltration'}</span>`;

      html += `
        <article class="card">
          <div class="card-top">
            <h3 class="card-title">${escapeHtml(mDef.title)}</h3>
            <div class="card-badges">
              <span class="risk-badge risk-${escapeHtml(mDef.riskLevel)}">${escapeHtml(riskLabel)} · ${preview.successPct}%</span>
              <span class="card-tag ${escapeHtml(mDef.category)}">${escapeHtml(mDef.opType || mDef.category)}</span>
            </div>
          </div>
          <p class="card-desc">${escapeHtml(mDef.description)}</p>
          <div class="req-list">${reqChips.join('')}</div>
          <div class="meta-row">
            <span>Duration: ${formatDuration(preview.durationMs)}</span>
            ${renderRewardsRow(preview)}
          </div>
          <div class="card-footer">
            ${footerLeft}
            <button
              class="btn-primary"
              type="button"
              data-action="dispatch"
              data-mission-id="${escapeHtml(mDef.id)}"
              ${lockReason ? 'disabled' : ''}
            >
              ${lockReason ? escapeHtml(lockReason) : 'Dispatch'}
            </button>
          </div>
        </article>
      `;
    }

    el.panelMissions.innerHTML = html;
  }

  function renderHangarPanel() {
    const s = appState.state;
    const live = getLiveEstimate(s);
    const now = nowSynced();
    const assigned = getAssignedCounts(s);
    const usedCap = getTotalFleetCount(s) + s.fabricationQueue.length;
    const maxCap = getFleetCapacity(s);
    const capPct = Math.min(100, (usedCap / Math.max(1, maxCap)) * 100);
    const speedMult = getFabricationSpeedMultiplier(s);
    const maxQueue = appState.catalog.maxFabQueue || 8;

    let html = `
      <div class="capacity-box">
        <div class="capacity-header">
          <span>Hangar Bay Capacity (T${s.mothership.hangarTier})</span>
          <strong>${usedCap} / ${maxCap} Units</strong>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${capPct >= 95 ? 'amber' : ''}" style="width: ${capPct.toFixed(1)}%"></div>
        </div>
      </div>
      <div class="fleet-summary-grid">
        <div class="stat-tile">
          <span class="stat-tile-label">Passive Alloy Yield</span>
          <span class="stat-tile-value">+${live.rates.matPerSec.toFixed(1)} MAT/s</span>
        </div>
        <div class="stat-tile">
          <span class="stat-tile-label">Fab Speed / Cruise</span>
          <span class="stat-tile-value">${speedMult.toFixed(2)}x · ${live.rates.lyPerHour} LY/h</span>
        </div>
      </div>
      <div class="section-kicker">
        <span>Fabrication Queue</span>
        <span>${s.fabricationQueue.length} / ${maxQueue} Queued</span>
      </div>
    `;

    if (s.fabricationQueue.length === 0) {
      html += `<div class="empty-state">Fabrication bays idle. Manufacture Drone Fabricators, Fighters, or Ground Walkers using Materials.</div>`;
    } else {
      s.fabricationQueue.forEach((item, index) => {
        const isCurrent = index === 0;
        const remaining = Math.max(0, item.endsAt - now);
        const pct = isCurrent
          ? Math.min(100, Math.max(0, ((item.durationMs - remaining) / item.durationMs) * 100))
          : 0;
        html += `
          <article class="card ${isCurrent ? 'active-task' : ''}">
            <div class="card-top">
              <h3 class="card-title">${escapeHtml(item.label)}</h3>
              <span class="card-tag">${isCurrent ? 'Fabricating' : `Queued #${index + 1}`}</span>
            </div>
            ${
              isCurrent
                ? `<div class="progress-track"><div class="progress-fill amber" data-fab-bar="${escapeHtml(item.id)}" style="width: ${pct.toFixed(1)}%"></div></div>`
                : ''
            }
            <div class="card-footer">
              <span class="meta-row" data-fab-timer="${escapeHtml(item.id)}">${
                isCurrent ? `${formatDuration(remaining)} remaining` : `Est. ${formatDuration(item.durationMs)}`
              }</span>
              <button
                class="btn-cancel-mini"
                type="button"
                data-action="cancel-fab"
                data-item-id="${escapeHtml(item.id)}"
              >
                Cancel
              </button>
            </div>
          </article>
        `;
      });
    }

    html += `
      <div class="section-kicker">
        <span>Autonomous Blueprints</span>
        <span>Craft with Materials</span>
      </div>
      <div class="filter-bar" role="group" aria-label="Unit Blueprint Filter">
        <button class="filter-pill ${appState.hangarFilter === 'all' ? 'active' : ''}" type="button" data-hangar-filter="all">All</button>
        <button class="filter-pill ${appState.hangarFilter === 'fabricator' ? 'active' : ''}" type="button" data-hangar-filter="fabricator">Fabricators</button>
        <button class="filter-pill ${appState.hangarFilter === 'fighter' ? 'active' : ''}" type="button" data-hangar-filter="fighter">Fighters</button>
        <button class="filter-pill ${appState.hangarFilter === 'walker' ? 'active' : ''}" type="button" data-hangar-filter="walker">Walkers</button>
      </div>
    `;

    const allUnits = Object.values(appState.catalog.units).filter(
      (u) => appState.hangarFilter === 'all' || u.group === appState.hangarFilter
    );

    for (const unitDef of allUnits) {
      const owned = s.fleet?.[unitDef.id] || 0;
      const busy = assigned[unitDef.id] || 0;
      const ready = Math.max(0, owned - busy);
      const buildMs = Math.max(4000, Math.round(unitDef.buildMs / speedMult));
      const matCost = unitDef.cost.materials || 0;

      const hangarLocked = unitDef.req?.hangarTier && s.mothership.hangarTier < unitDef.req.hangarTier;
      const capFull = usedCap >= maxCap;
      const queueFull = s.fabricationQueue.length >= maxQueue;
      const canAfford = live.materials >= matCost;

      const disabledReason = hangarLocked
        ? `Hangar T${unitDef.req.hangarTier}`
        : capFull
          ? 'Bay Full'
          : queueFull
            ? 'Queue Full'
            : !canAfford
              ? 'Need MAT'
              : '';

      const groupTagClass =
        unitDef.group === 'fighter' ? 'space' : unitDef.group === 'walker' ? 'ground' : '';

      html += `
        <article class="card">
          <div class="card-top">
            <h3 class="card-title">${escapeHtml(unitDef.name)}</h3>
            <div class="card-badges">
              <span class="card-tag ${groupTagClass}">${escapeHtml(unitDef.role)}</span>
              <span class="card-tag">${
                unitDef.group === 'fabricator' ? `Active: ${owned}` : `Ready: ${ready}/${owned}`
              }</span>
            </div>
          </div>
          <p class="card-desc">${escapeHtml(unitDef.description)}</p>
          <div class="card-footer">
            <div class="meta-row">
              <span class="meta-highlight-mat">${matCost} MAT</span>
              <span>Build: ${formatDuration(buildMs)}</span>
            </div>
            <button
              class="btn-primary"
              type="button"
              data-action="fabricate"
              data-unit-type="${escapeHtml(unitDef.id)}"
              data-cost-mat="${matCost}"
              data-hard-lock="${hangarLocked || capFull || queueFull ? '1' : '0'}"
              ${disabledReason ? 'disabled' : ''}
            >
              ${disabledReason ? escapeHtml(disabledReason) : 'Fabricate'}
            </button>
          </div>
        </article>
      `;
    }

    el.panelHangar.innerHTML = html;
  }

  function renderCostRow(cost) {
    const parts = [];
    if (cost.materials > 0) parts.push(`<span class="meta-highlight-mat">${cost.materials} MAT</span>`);
    if (cost.credits > 0) parts.push(`<span class="meta-highlight-crd">${cost.credits} CRD</span>`);
    if (cost.aiCores > 0) parts.push(`<span class="meta-highlight-core">${cost.aiCores} CORE</span>`);
    return parts.join('');
  }

  function renderUpgradesPanel() {
    const s = appState.state;
    const live = getLiveEstimate(s);
    const meta = getMetaCoreBonuses(s);

    let html = '';
    if (meta.metaCores > 0 || (Number(s.ascensionCount) || 0) > 0) {
      html += `
        <div class="meta-core-banner">
          <div class="meta-core-banner-head">
            <span>⚡ AI CORE MATRICES (PERMANENT)</span>
            <span>${meta.metaCores} META-CORE${meta.metaCores === 1 ? '' : 'S'}</span>
          </div>
          <span class="meta-core-banner-sub">
            Cycle #${(Number(s.ascensionCount) || 0) + 1} · +${meta.yieldBonusPct}% All MAT/CRD Yields · +${meta.cruiseSpeedBonusPct}% Drift Speed
          </span>
        </div>
      `;
    }

    html += `<div class="section-kicker"><span>Mothership Hull Modules</span><span>Live Visual Refits</span></div>`;

    for (const modDef of Object.values(appState.catalog.shipUpgrades)) {
      const currentTier = s.mothership[modDef.id];
      const isMax = currentTier >= modDef.maxTier;
      const cost = isMax ? null : modDef.costs[currentTier];
      const canAfford =
        cost &&
        live.materials >= (cost.materials || 0) &&
        live.credits >= (cost.credits || 0) &&
        live.aiCores >= (cost.aiCores || 0);
      const currentTierName = modDef.tierNames[currentTier - 1] || `Tier ${currentTier}`;

      let pips = '<div class="tier-pips">';
      for (let t = 1; t <= modDef.maxTier; t++) {
        pips += `<span class="tier-pip${t <= currentTier ? ' filled' : ''}"></span>`;
      }
      pips += '</div>';

      html += `
        <article class="card">
          <div class="card-top">
            <h3 class="card-title">${escapeHtml(modDef.name)}</h3>
            <span class="card-tag ${isMax ? 'maxed' : ''}">T${currentTier} / T${modDef.maxTier}</span>
          </div>
          <div class="meta-row">
            <span>Installed: <strong>${escapeHtml(currentTierName)}</strong></span>
            ${pips}
          </div>
          <p class="card-desc">${escapeHtml(modDef.effect)}</p>
          <div class="card-footer">
            <div class="meta-row">
              ${isMax ? '<span class="meta-highlight-ly">MAX TIER INSTALLED</span>' : renderCostRow(cost)}
            </div>
            <button
              class="btn-primary"
              type="button"
              data-action="upgrade-ship"
              data-module="${escapeHtml(modDef.id)}"
              data-cost-mat="${cost ? cost.materials || 0 : 0}"
              data-cost-crd="${cost ? cost.credits || 0 : 0}"
              data-cost-core="${cost ? cost.aiCores || 0 : 0}"
              data-label-ready="${isMax ? 'Maxed' : `Refit T${currentTier + 1}`}"
              data-hard-lock="${isMax ? '1' : '0'}"
              ${isMax || !canAfford ? 'disabled' : ''}
            >
              ${isMax ? 'Maxed' : canAfford ? `Refit T${currentTier + 1}` : 'Need Res'}
            </button>
          </div>
        </article>
      `;
    }

    html += `<div class="section-kicker"><span>Squadron &amp; AI Core Firmware</span><span>Combat &amp; Forge Tech</span></div>`;

    for (const techDef of Object.values(appState.catalog.techUpgrades)) {
      const currentTier = s.tech?.[techDef.id] || 1;
      const isMax = currentTier >= techDef.maxTier;
      const cost = getTechUpgradeCost(techDef, currentTier);
      const canAfford =
        cost &&
        live.materials >= (cost.materials || 0) &&
        live.credits >= (cost.credits || 0) &&
        live.aiCores >= (cost.aiCores || 0);

      let pips = '<div class="tier-pips">';
      for (let t = 1; t <= techDef.maxTier; t++) {
        pips += `<span class="tier-pip amber${t <= currentTier ? ' filled' : ''}"></span>`;
      }
      pips += '</div>';

      html += `
        <article class="card">
          <div class="card-top">
            <h3 class="card-title">${escapeHtml(techDef.name)}</h3>
            <span class="card-tag ${isMax ? 'maxed' : ''}">MK-${currentTier}</span>
          </div>
          <div class="meta-row">${pips}</div>
          <p class="card-desc">${escapeHtml(techDef.effect)}</p>
          <div class="card-footer">
            <div class="meta-row">
              ${isMax ? '<span class="meta-highlight-ly">MAX FIRMWARE</span>' : renderCostRow(cost)}
            </div>
            <button
              class="btn-primary"
              type="button"
              data-action="upgrade-tech"
              data-tech-id="${escapeHtml(techDef.id)}"
              data-cost-mat="${cost ? cost.materials || 0 : 0}"
              data-cost-crd="${cost ? cost.credits || 0 : 0}"
              data-cost-core="${cost ? cost.aiCores || 0 : 0}"
              data-label-ready="${isMax ? 'Maxed' : `Upgrade MK-${currentTier + 1}`}"
              data-hard-lock="${isMax ? '1' : '0'}"
              ${isMax || !canAfford ? 'disabled' : ''}
            >
              ${isMax ? 'Maxed' : canAfford ? `Upgrade MK-${currentTier + 1}` : 'Need Res'}
            </button>
          </div>
        </article>
      `;
    }

    el.panelUpgrades.innerHTML = html;
  }

  function renderLogPanel() {
    const s = appState.state;
    const logs = s.logs || [];
    if (logs.length === 0) {
      el.panelLog.innerHTML = `<div class="empty-state">No ship telemetry recorded yet.</div>`;
      return;
    }

    let html = `<div class="section-kicker"><span>Telemetry Feed</span><span>${logs.length} Entries</span></div><div class="log-list">`;
    for (const entry of logs) {
      html += `
        <div class="log-entry ${escapeHtml(entry.type || 'system')}">
          <span class="log-ts">${formatClock(entry.ts)} // ${escapeHtml((entry.type || 'sys').toUpperCase())}</span>
          <span>${escapeHtml(entry.text)}</span>
        </div>
      `;
    }
    html += `</div>`;
    el.panelLog.innerHTML = html;
  }

  function renderDevPanelState() {
    const s = appState.state;
    if (!s) return;

    const { armorTier, hangarTier, engineTier, sensorTier } = s.mothership;
    el.devArmor.innerHTML = `Armor: <strong>T${armorTier}</strong>`;
    el.devHangar.innerHTML = `Hangar: <strong>T${hangarTier}</strong>`;
    el.devEngine.innerHTML = `Engine: <strong>T${engineTier}</strong>`;
    el.devSensor.innerHTML = `Sensor: <strong>T${sensorTier}</strong>`;

    const allSame =
      armorTier === hangarTier && hangarTier === engineTier && engineTier === sensorTier;
    el.devTierPresets.querySelectorAll('button[data-preset-tier]').forEach((btn) => {
      const t = Number(btn.dataset.presetTier);
      btn.classList.toggle('active', allSame && armorTier === t);
    });

    el.devEnvButtons.querySelectorAll('button[data-env]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.env === renderer.currentEnv);
    });

    el.devToggleAutoCycle.textContent = `Auto-Cycle: ${s.environment.autoCycle ? 'ON' : 'OFF'}`;
    el.devToggleAutoCycle.classList.toggle('active', s.environment.autoCycle);
  }

  // =========================================================
  // Live 250ms Tick Loop (Smooth Counters, Timers & Affordability)
  // =========================================================
  function updateLiveAffordability(live) {
    // Enable buttons dynamically as passive MAT/CRD tick past cost thresholds without rebuilding DOM
    el.panelHangar.querySelectorAll('button[data-action="fabricate"]').forEach((btn) => {
      if (btn.dataset.hardLock === '1') return;
      const matCost = Number(btn.dataset.costMat) || 0;
      const affordable = live.materials >= matCost;
      if (btn.disabled === affordable) {
        btn.disabled = !affordable;
        btn.textContent = affordable ? 'Fabricate' : 'Need MAT';
      }
    });

    el.panelUpgrades.querySelectorAll('button[data-cost-mat]').forEach((btn) => {
      if (btn.dataset.hardLock === '1') return;
      const matCost = Number(btn.dataset.costMat) || 0;
      const crdCost = Number(btn.dataset.costCrd) || 0;
      const coreCost = Number(btn.dataset.costCore) || 0;
      const affordable =
        live.materials >= matCost && live.credits >= crdCost && live.aiCores >= coreCost;
      if (btn.disabled === affordable) {
        btn.disabled = !affordable;
        btn.textContent = affordable ? btn.dataset.labelReady : 'Need Res';
      }
    });
  }

  function liveTick() {
    const s = appState.state;
    if (!s) return;

    const live = getLiveEstimate(s);
    renderTopHud();
    updateLiveAffordability(live);
    if (appState.ascendOpen) {
      renderAscendModal();
    }

    const now = nowSynced();
    let needsServerSync = false;

    for (const m of s.activeMissions || []) {
      const remaining = Math.max(0, m.endsAt - now);
      if (remaining === 0) needsServerSync = true;
      const pct = Math.min(100, Math.max(0, ((m.durationMs - remaining) / m.durationMs) * 100));
      const bar = el.panelMissions.querySelector(`[data-mission-bar="${m.id}"]`);
      const timer = el.panelMissions.querySelector(`[data-mission-timer="${m.id}"]`);
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      if (timer) timer.textContent = remaining === 0 ? 'Returning...' : `${formatDuration(remaining)} remaining`;
    }

    if (s.fabricationQueue && s.fabricationQueue.length > 0) {
      const head = s.fabricationQueue[0];
      const remaining = Math.max(0, head.endsAt - now);
      if (remaining === 0) needsServerSync = true;
      const pct = Math.min(100, Math.max(0, ((head.durationMs - remaining) / head.durationMs) * 100));
      const bar = el.panelHangar.querySelector(`[data-fab-bar="${head.id}"]`);
      const timer = el.panelHangar.querySelector(`[data-fab-timer="${head.id}"]`);
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      if (timer) timer.textContent = remaining === 0 ? 'Deploying...' : `${formatDuration(remaining)} remaining`;
    }

    // Trigger immediate server decryption sync whenever infinite 500 LY signal loop reaches threshold
    const sig = getSignalDecryptionProgress(s, live.signalProgressLy);
    if (sig.readyToDecrypt) {
      needsServerSync = true;
    }

    if (needsServerSync || Date.now() - appState.lastSyncAt > 15000) {
      syncWithServer();
    }
  }

  // =========================================================
  // Event Wiring (Unified Pointer/Touch & Safe Gestures)
  // =========================================================
  function bindEvents() {
    window.addEventListener('resize', () => {
      renderer.resize();
      updateDrawerLayout();
    });

    mobileMq.addEventListener('change', () => {
      appState.drawerOpen = !mobileMq.matches;
      renderer.resize();
      updateDrawerLayout();
    });

    document.addEventListener(
      'gesturestart',
      (e) => {
        e.preventDefault();
      },
      { passive: false }
    );

    let lastTouchEndTs = 0;
    document.addEventListener(
      'touchend',
      (e) => {
        const now = Date.now();
        if (now - lastTouchEndTs <= 300) {
          e.preventDefault();
        }
        lastTouchEndTs = now;
      },
      { passive: false }
    );

    // Canvas tap/click: sensor ping + collapse open mobile drawer
    el.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound?.unlock();
      renderer.triggerScanPing();
      sound?.playScanPing();
      if (mobileMq.matches && appState.drawerOpen) {
        appState.drawerOpen = false;
        updateDrawerLayout();
      }
      if (appState.devOpen) {
        toggleDevPanel(false);
      }
    });

    if (el.btnToggleAudio && sound) {
      el.btnToggleAudio.addEventListener('click', () => {
        const muted = sound.toggleMute();
        updateAudioButton();
        if (!muted) {
          sound.playClick();
        }
      });
    }

    if (el.btnToggleMenu) {
      el.btnToggleMenu.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        toggleSystemMenu();
      });
    }

    if (el.btnCloseMenu) {
      el.btnCloseMenu.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        toggleSystemMenu(false);
      });
    }

    if (el.btnSignalStatus) {
      el.btnSignalStatus.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        toggleSystemMenu(true, 'lore');
      });
    }

    if (el.btnAscend) {
      el.btnAscend.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        toggleAscendModal(true);
      });
    }

    if (el.btnCloseAscend) {
      el.btnCloseAscend.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        toggleAscendModal(false);
      });
    }

    if (el.btnAscendCancel) {
      el.btnAscendCancel.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        toggleAscendModal(false);
      });
    }

    if (el.ascendModal) {
      el.ascendModal.addEventListener('click', (e) => {
        if (e.target === el.ascendModal) {
          sound?.unlock();
          sound?.playClick();
          toggleAscendModal(false);
        }
      });
    }

    if (el.btnAscendConfirm) {
      el.btnAscendConfirm.addEventListener('click', async () => {
        if (el.btnAscendConfirm.disabled) return;
        sound?.unlock();
        const res = await sendAction({ type: 'QUANTUM_ASCEND' });
        if (res && res.ok) {
          sound?.playQuantumJump();
          renderer.triggerScanPing();
          toggleAscendModal(false);
          el.welcomeBanner?.classList.add('hidden');
        }
      });
    }

    if (el.systemMenuModal) {
      el.systemMenuModal.addEventListener('click', (e) => {
        if (e.target === el.systemMenuModal) {
          sound?.unlock();
          sound?.playClick();
          toggleSystemMenu(false);
          return;
        }

        const tabBtn = e.target.closest('button[data-menu-view]');
        if (tabBtn) {
          sound?.unlock();
          sound?.playClick();
          setMenuView(tabBtn.dataset.menuView);
          return;
        }

        const loreFilterBtn = e.target.closest('button[data-lore-filter]');
        if (loreFilterBtn) {
          sound?.unlock();
          sound?.playClick();
          appState.loreCategoryFilter = loreFilterBtn.dataset.loreFilter;
          renderLoreArchive(appState.state, appState.loreCatalog || appState.catalog?.lore);
          return;
        }

        const hubBtn = e.target.closest('#btn-return-hub');
        if (hubBtn && navigator.sendBeacon) {
          navigator.sendBeacon('/api/sync', new Blob(['{}'], { type: 'application/json' }));
        }
      });
    }

    if (el.loreModal) {
      el.loreModal.addEventListener('click', (e) => {
        if (e.target === el.loreModal) {
          sound?.unlock();
          sound?.playClick();
          closeLoreModal(false);
        }
      });
    }

    if (el.btnLoreAck) {
      el.btnLoreAck.addEventListener('click', () => {
        sound?.unlock();
        sound?.playCollect();
        closeLoreModal(false);
      });
    }

    if (el.btnLoreOpenArchive) {
      el.btnLoreOpenArchive.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        closeLoreModal(true);
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (appState.ascendOpen) {
        toggleAscendModal(false);
      } else if (appState.activeLoreModal) {
        closeLoreModal(false);
      } else if (appState.menuOpen) {
        toggleSystemMenu(false);
      } else if (appState.devOpen) {
        toggleDevPanel(false);
      }
    });

    document.querySelectorAll('.desktop-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        setActiveTab(btn.dataset.tab, false);
      });
    });
    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound?.unlock();
        sound?.playClick();
        setActiveTab(btn.dataset.tab, true);
      });
    });

    el.btnToggleDesktopHud.addEventListener('click', () => {
      sound?.unlock();
      sound?.playClick();
      appState.drawerOpen = !appState.drawerOpen;
      updateDrawerLayout();
    });

    el.btnCollapseDrawer.addEventListener('click', () => {
      sound?.unlock();
      sound?.playClick();
      appState.drawerOpen = false;
      updateDrawerLayout();
    });

    el.btnDismissWelcome.addEventListener('click', () => {
      sound?.unlock();
      sound?.playCollect();
      el.welcomeBanner.classList.add('hidden');
    });

    el.btnToggleDev.addEventListener('click', () => {
      sound?.unlock();
      sound?.playClick();
      toggleDevPanel();
    });
    el.btnCloseDev.addEventListener('click', () => {
      sound?.unlock();
      sound?.playClick();
      toggleDevPanel(false);
    });

    // Delegated change handler inside the HUD drawer (Auto-Relaunch toggles)
    el.hudDrawer.addEventListener('change', async (e) => {
      const toggle = e.target.closest('input[data-action="toggle-auto-relaunch"]');
      if (!toggle) return;
      sound?.unlock();
      sound?.playClick();
      const missionId = toggle.dataset.missionId;
      const enabled = Boolean(toggle.checked);
      const res = await sendAction({
        type: 'TOGGLE_AUTO_RELAUNCH',
        missionId,
        enabled,
      });
      if (!res) {
        toggle.checked = !enabled;
      }
    });

    // Delegated click handler inside the HUD drawer
    el.hudDrawer.addEventListener('click', async (e) => {
      const mFilterBtn = e.target.closest('button[data-mission-filter]');
      if (mFilterBtn) {
        sound?.unlock();
        sound?.playClick();
        appState.missionFilter = mFilterBtn.dataset.missionFilter;
        renderMissionsPanel();
        return;
      }

      const hFilterBtn = e.target.closest('button[data-hangar-filter]');
      if (hFilterBtn) {
        sound?.unlock();
        sound?.playClick();
        appState.hangarFilter = hFilterBtn.dataset.hangarFilter;
        renderHangarPanel();
        return;
      }

      const btn = e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      sound?.unlock();

      const action = btn.dataset.action;
      if (action === 'dispatch') {
        const missionId = btn.dataset.missionId;
        const mDef = appState.catalog?.missions?.find((m) => m.id === missionId);
        const result = await sendAction({ type: 'DISPATCH_MISSION', missionId });
        if (result && mDef) {
          sound?.playDispatch();
          const unitTypes = expandUnitTypesFromRequirements(mDef.requirements, mDef.category);
          const count = mDef.requirements.reduce((acc, r) => acc + r.count, 0) || 2;
          renderer.spawnSquadronLaunch(mDef.category, count, unitTypes);
        }
      } else if (action === 'fabricate') {
        const result = await sendAction({ type: 'QUEUE_FABRICATION', unitType: btn.dataset.unitType });
        if (result) sound?.playDispatch();
      } else if (action === 'cancel-fab') {
        const result = await sendAction({ type: 'CANCEL_FABRICATION', itemId: btn.dataset.itemId });
        if (result) sound?.playClick();
      } else if (action === 'upgrade-ship') {
        const result = await sendAction({ type: 'UPGRADE_SHIP', module: btn.dataset.module });
        if (result) {
          sound?.playCollect();
          renderer.triggerScanPing();
        }
      } else if (action === 'upgrade-tech') {
        const result = await sendAction({ type: 'UPGRADE_TECH', techId: btn.dataset.techId });
        if (result) sound?.playCollect();
      }
    });

    // Dev Sandbox: Tier 1-4 Presets
    el.devTierPresets.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-preset-tier]');
      if (!btn) return;
      sound?.unlock();
      sound?.playClick();
      const tier = Number(btn.dataset.presetTier) || 1;
      const res = await sendAction({
        type: 'DEV_SET_SHIP_TIERS',
        armorTier: tier,
        hangarTier: tier,
        engineTier: tier,
        sensorTier: tier,
      });
      if (res) renderer.triggerScanPing();
    });

    // Dev Sandbox: Individual ship tier cyclers
    [el.devArmor, el.devHangar, el.devEngine, el.devSensor].forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!appState.state) return;
        sound?.unlock();
        sound?.playClick();
        const mod = btn.dataset.module;
        const nextTier = (appState.state.mothership[mod] % 4) + 1;
        const res = await sendAction(
          { type: 'DEV_SET_SHIP_TIERS', [mod]: nextTier },
          { toast: false }
        );
        if (res) renderer.triggerScanPing();
      });
    });

    // Dev Sandbox: Cosmetic Skirmish & Squadron Launch/Dock previews
    el.devTriggerSkirmish.addEventListener('click', () => {
      sound?.unlock();
      sound?.playClick();
      const tier = renderer.triggerSkirmish();
      const escortsOut = renderer.getActiveEscortCount();
      const label =
        tier >= 3
          ? `Tier ${tier} Wing + Enemy Frigate`
          : tier === 2
            ? 'Tier 2 Raider Wing'
            : 'Tier 1 Raider Scouts';
      const defenseNote =
        escortsOut > 0
          ? `${escortsOut} Escort${escortsOut > 1 ? 's' : ''} Scrambled`
          : 'Turrets Only (0 Ready)';
      showToast(`Skirmish: ${label} · ${defenseNote}`);
    });

    el.devTestLaunch.addEventListener('click', () => {
      sound?.unlock();
      sound?.playDispatch();
      renderer.spawnSquadronLaunch('space', 3, ['reconDrone', 'lightFighter', 'heavyBomber']);
      showToast('Launched fighter squadron from hangar bays.');
    });

    el.devTestDock.addEventListener('click', () => {
      sound?.unlock();
      sound?.playCollect();
      renderer.spawnSquadronReturn('space', 3, ['reconDrone', 'lightFighter', 'heavyBomber']);
      showToast('Returning fighter drones docking into hangar bays.');
    });

    el.devPingScan.addEventListener('click', () => {
      sound?.unlock();
      sound?.playScanPing();
      renderer.triggerScanPing();
    });

    el.devEnvButtons.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-env]');
      if (!btn) return;
      sound?.unlock();
      sound?.playClick();
      const envId = btn.dataset.env;
      renderer.setEnvironment(envId, false);
      updateSectorPill(envId);
      await sendAction({ type: 'SET_ENVIRONMENT', envId }, { toast: false });
    });

    el.devToggleAutoCycle.addEventListener('click', async () => {
      if (!appState.state) return;
      sound?.unlock();
      sound?.playClick();
      const nextVal = !appState.state.environment.autoCycle;
      await sendAction({ type: 'SET_ENVIRONMENT', autoCycle: nextVal }, { toast: false });
    });

    el.devGrantRes.addEventListener('click', async () => {
      sound?.unlock();
      const res = await sendAction({
        type: 'DEV_GRANT_RESOURCES',
        materials: 1000,
        credits: 1000,
        aiCores: 6,
      });
      if (res) sound?.playCollect();
    });

    el.devSimOffline.addEventListener('click', async () => {
      sound?.unlock();
      sound?.playClick();
      await sendAction({ type: 'DEV_SIMULATE_OFFLINE', minutes: 15 }, { toast: false });
    });

    if (el.devSimDistance) {
      el.devSimDistance.addEventListener('click', async () => {
        sound?.unlock();
        sound?.playClick();
        await sendAction({ type: 'DEV_ADVANCE_DISTANCE', distanceLy: 500 });
      });
    }

    el.devResetSave.addEventListener('click', async () => {
      sound?.unlock();
      sound?.playClick();
      appState.loreModalQueue = [];
      appState.activeLoreModal = null;
      appState.loreCategoryFilter = 'all';
      el.loreModal?.classList.add('hidden');
      toggleAscendModal(false);
      await sendAction({ type: 'DEV_RESET_SAVE' });
      el.welcomeBanner.classList.add('hidden');
    });

    renderer.onEnvironmentAutoChange = (nextEnv) => {
      updateSectorPill(nextEnv);
      if (appState.state) {
        appState.state.environment.current = nextEnv;
        renderDevPanelState();
      }
      fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ type: 'SET_ENVIRONMENT', envId: nextEnv }),
      }).catch(() => {});
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        loadInitialState();
      } else if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/sync', new Blob(['{}'], { type: 'application/json' }));
      }
    });

    window.addEventListener('pagehide', () => {
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/sync', new Blob(['{}'], { type: 'application/json' }));
      }
    });
  }

  // =========================================================
  // Boot
  // =========================================================
  function init() {
    appState.drawerOpen = !mobileMq.matches;
    sound?.attachUnlockListeners();
    updateAudioButton();
    bindEvents();
    updateDrawerLayout();
    renderer.start();
    loadInitialState();
    window.setInterval(liveTick, 250);
  }

  init();
})();
