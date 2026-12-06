/* global window, document, fetch, navigator, PixelSpaceRenderer */
(function bootstrapIdler1() {
  'use strict';

  const TAB_META = {
    missions: { title: 'Missions', subtitle: 'Dispatch autonomous fighter & boarding squadrons' },
    hangar: { title: 'Hangar & Fab', subtitle: 'Fabricate autonomous drones, fighters & mechs' },
    upgrades: { title: 'Ship Upgrades', subtitle: 'Refit mothership hull modules & fleet firmware' },
    log: { title: 'AI Ship Log', subtitle: 'ARK-09 navigation & autonomous fleet telemetry' },
  };

  const ENV_LABELS = {
    starfield: 'Void Corridor',
    nebula: 'Amethyst Veil',
    galaxies: 'Spiral Expanse',
    asteroids: 'Shattered Belt',
  };

  const appState = {
    player: null,
    state: null,
    catalog: null,
    serverOffsetMs: 0,
    activeTab: 'missions',
    drawerOpen: true,
    devOpen: false,
    syncInFlight: false,
    actionInFlight: false,
    lastSyncAt: 0,
  };

  const mobileMq = window.matchMedia('(max-width: 959px), (orientation: portrait)');

  // DOM References
  const el = {
    canvas: document.getElementById('space-canvas'),
    shipName: document.getElementById('ship-name'),
    sectorPill: document.getElementById('sector-pill'),
    homelandBarFill: document.getElementById('homeland-bar-fill'),
    homelandDistance: document.getElementById('homeland-distance'),
    resMaterials: document.getElementById('res-materials'),
    rateMaterials: document.getElementById('rate-materials'),
    resCredits: document.getElementById('res-credits'),
    rateCredits: document.getElementById('rate-credits'),
    playerIdentity: document.getElementById('player-identity'),

    btnToggleDev: document.getElementById('btn-toggle-dev'),
    btnCloseDev: document.getElementById('btn-close-dev'),
    devPanel: document.getElementById('dev-panel'),
    btnToggleDesktopHud: document.getElementById('btn-toggle-desktop-hud'),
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

    toastContainer: document.getElementById('toast-container'),

    devArmor: document.getElementById('dev-armor'),
    devEngine: document.getElementById('dev-engine'),
    devSensor: document.getElementById('dev-sensor'),
    devHangar: document.getElementById('dev-hangar'),
    devMaxShip: document.getElementById('dev-max-ship'),
    devMinShip: document.getElementById('dev-min-ship'),
    devPingScan: document.getElementById('dev-ping-scan'),
    devEnvButtons: document.getElementById('dev-env-buttons'),
    devToggleAutoCycle: document.getElementById('dev-toggle-autocycle'),
    devGrantRes: document.getElementById('dev-grant-res'),
    devSimOffline: document.getElementById('dev-sim-offline'),
    devResetSave: document.getElementById('dev-reset-save'),
  };

  const renderer = new PixelSpaceRenderer(el.canvas);

  // =========================================================
  // Utility Helpers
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
    }, 2600);
  }

  function getPassiveRates(state) {
    const matPerSec =
      (state.fleet.salvageDrones || 0) * 0.6 + (state.mothership.armorTier - 1) * 0.25;
    const crdPerSec =
      (state.fleet.crewModules || 0) * 0.4 + (state.mothership.sensorTier - 1) * 0.2;
    const lyPerHour = 18 * state.mothership.engineTier;
    return { matPerSec, crdPerSec, lyPerHour };
  }

  function getLiveEstimate(state) {
    const elapsedSec = Math.max(0, (nowSynced() - state.lastUpdatedAt) / 1000);
    const rates = getPassiveRates(state);
    return {
      materials: state.resources.materials + rates.matPerSec * elapsedSec,
      credits: state.resources.credits + rates.crdPerSec * elapsedSec,
      distanceTraveledLy: Math.min(
        state.mothership.distanceTotalLy,
        state.mothership.distanceTraveledLy + (rates.lyPerHour / 3600) * elapsedSec
      ),
      rates,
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
    return 1 + state.mothership.armorTier;
  }

  function getAssignedCounts(state) {
    const assigned = { interceptors: 0, automatons: 0 };
    for (const m of state.activeMissions || []) {
      if (assigned[m.unitType] !== undefined) assigned[m.unitType] += m.unitCount || 0;
    }
    return assigned;
  }

  function getTechUpgradeCost(techDef, currentTier) {
    if (!techDef || currentTier >= techDef.maxTier) return null;
    const mult = Math.pow(techDef.scale, currentTier - 1);
    return {
      materials: Math.round(techDef.baseCost.materials * mult),
      credits: Math.round(techDef.baseCost.credits * mult),
    };
  }

  function computeMissionPreview(state, mDef) {
    const engineReduction = Math.max(0.55, 1 - (state.mothership.engineTier - 1) * 0.1);
    const durationMs = Math.max(8000, Math.round(mDef.durationMs * engineReduction));
    const sensorMult = 1 + (state.mothership.sensorTier - 1) * 0.18;
    const categoryMult =
      mDef.category === 'space'
        ? 1 + ((state.tech.interceptorTech || 1) - 1) * 0.2
        : 1 + ((state.tech.automatonTech || 1) - 1) * 0.2 + (state.mothership.armorTier - 1) * 0.12;
    return {
      durationMs,
      materials: Math.round(mDef.baseRewards.materials * sensorMult * categoryMult),
      credits: Math.round(mDef.baseRewards.credits * sensorMult * categoryMult),
      distanceLy: Math.round(mDef.baseRewards.distanceLy * (1 + (state.mothership.sensorTier - 1) * 0.1)),
    };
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
      appState.serverOffsetMs = data.serverTime - Date.now();
      appState.lastSyncAt = Date.now();

      el.playerIdentity.textContent = data.player.email;
      el.playerIdentity.title = `${data.player.email} (${data.player.authSource})`;

      syncRendererFromState(true);
      renderAll();

      if (data.offlineRecap) {
        showWelcomeRecap(data.offlineRecap);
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
      if (data.state) {
        appState.state = data.state;
        appState.lastSyncAt = Date.now();
        syncRendererFromState(false);
        renderAll();
      }
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Command rejected.', true);
        return null;
      }

      if (opts.toast !== false && data.message) {
        showToast(data.message);
      }
      if (data.offlineRecap) {
        showWelcomeRecap(data.offlineRecap);
      }
      return data;
    } catch (err) {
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
        appState.state = data.state;
        appState.lastSyncAt = Date.now();
        syncRendererFromState(false);
        renderAll();

        if (data.recap?.completedMissions?.length > 0) {
          const first = data.recap.completedMissions[0];
          showToast(`Mission complete: ${first.title}`);
        } else if (data.recap?.totalFabricated > 0) {
          showToast(`Fabricated ${data.recap.totalFabricated} autonomous unit(s).`);
        }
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
      pills.push(`<span class="recap-pill"><strong class="meta-highlight-mat">+${formatInt(recap.materialsGained)}</strong> MAT</span>`);
    }
    if (recap.creditsGained > 0) {
      pills.push(`<span class="recap-pill"><strong class="meta-highlight-crd">+${formatInt(recap.creditsGained)}</strong> CRD</span>`);
    }
    if (recap.distanceGained >= 0.5) {
      pills.push(`<span class="recap-pill"><strong class="meta-highlight-ly">-${recap.distanceGained.toFixed(1)}</strong> LY</span>`);
    }
    if (recap.completedMissions?.length > 0) {
      pills.push(`<span class="recap-pill"><strong>${recap.completedMissions.length}</strong> Mission(s) Done</span>`);
    }
    if (recap.totalFabricated > 0) {
      pills.push(`<span class="recap-pill"><strong>${recap.totalFabricated}</strong> Unit(s) Fabricated</span>`);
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

    renderer.setShipState({
      armorTier: s.mothership.armorTier,
      engineTier: s.mothership.engineTier,
      sensorTier: s.mothership.sensorTier,
      hangarTier: s.mothership.hangarTier,
      salvageDrones: s.fleet.salvageDrones,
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

    // Update mobile tab active state (no active highlight when drawer is collapsed on mobile)
    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      const isSelected = appState.drawerOpen && btn.dataset.tab === appState.activeTab;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });

    // Update desktop tab active state
    document.querySelectorAll('.desktop-tabs .tab-btn').forEach((btn) => {
      const isSelected = btn.dataset.tab === appState.activeTab;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });

    // Shift mothership center so it stays cleanly framed in the unobstructed canvas area
    if (isMobile) {
      renderer.setShipAnchor(0.5, appState.drawerOpen ? 0.27 : 0.49);
    } else {
      const anchorX = appState.drawerOpen ? 0.36 : 0.5;
      const anchorY = appState.devOpen ? 0.34 : 0.5;
      renderer.setShipAnchor(anchorX, anchorY);
    }
  }

  function setActiveTab(tabId, fromMobileBar = false) {
    if (!TAB_META[tabId]) return;

    if (fromMobileBar && appState.drawerOpen && appState.activeTab === tabId) {
      // Tapping the already-open mobile tab smoothly collapses the sheet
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
  }

  function renderTopHud() {
    const s = appState.state;
    if (!s) return;
    const live = getLiveEstimate(s);

    el.shipName.textContent = s.mothership.name;
    el.resMaterials.textContent = formatInt(live.materials);
    el.rateMaterials.textContent = `+${live.rates.matPerSec.toFixed(1)}/s`;
    el.resCredits.textContent = formatInt(live.credits);
    el.rateCredits.textContent = `+${live.rates.crdPerSec.toFixed(1)}/s`;

    const remainingLy = Math.max(0, s.mothership.distanceTotalLy - live.distanceTraveledLy);
    const pct = Math.min(100, (live.distanceTraveledLy / s.mothership.distanceTotalLy) * 100);
    el.homelandBarFill.style.width = `${pct.toFixed(2)}%`;
    el.homelandDistance.textContent = `${Math.ceil(remainingLy).toLocaleString('en-US')} LY`;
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

  function renderMissionsPanel() {
    const s = appState.state;
    const now = nowSynced();
    const maxSlots = getMaxActiveMissions(s);
    const assigned = getAssignedCounts(s);

    const readyInterceptors = (s.fleet.interceptors || 0) - assigned.interceptors;
    const readyAutomatons = (s.fleet.automatons || 0) - assigned.automatons;

    let html = `
      <div class="fleet-summary-grid">
        <div class="stat-tile">
          <span class="stat-tile-label">Viper-X Ready</span>
          <span class="stat-tile-value">${readyInterceptors} / ${s.fleet.interceptors}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-tile-label">Aegis-7 Ready</span>
          <span class="stat-tile-value">${readyAutomatons} / ${s.fleet.automatons}</span>
        </div>
      </div>
      <div class="section-kicker">
        <span>Active Operations</span>
        <span>${s.activeMissions.length} / ${maxSlots} Slots</span>
      </div>
    `;

    if (s.activeMissions.length === 0) {
      html += `<div class="empty-state">No squadrons deployed. Dispatch space fighters or boarding mechs below.</div>`;
    } else {
      for (const m of s.activeMissions) {
        const remaining = Math.max(0, m.endsAt - now);
        const pct = Math.min(100, Math.max(0, ((m.durationMs - remaining) / m.durationMs) * 100));
        html += `
          <article class="card active-task" data-live-mission="${escapeHtml(m.id)}">
            <div class="card-top">
              <h3 class="card-title">${escapeHtml(m.title)}</h3>
              <span class="card-tag ${m.category}">${m.category === 'space' ? 'Space' : 'Boarding'}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${m.category === 'ground' ? 'amber' : ''}" data-mission-bar="${escapeHtml(m.id)}" style="width: ${pct.toFixed(1)}%"></div>
            </div>
            <div class="meta-row">
              <span data-mission-timer="${escapeHtml(m.id)}">${formatDuration(remaining)} remaining</span>
              <span class="meta-highlight-mat">+${m.rewards.materials} MAT</span>
              <span class="meta-highlight-crd">+${m.rewards.credits} CRD</span>
              <span class="meta-highlight-ly">-${m.rewards.distanceLy} LY</span>
            </div>
          </article>
        `;
      }
    }

    html += `<div class="section-kicker"><span>Available Contracts</span><span>Auto-Machine Fleet</span></div>`;

    for (const mDef of appState.catalog.missions) {
      const preview = computeMissionPreview(s, mDef);
      const unitReady = mDef.unitType === 'interceptors' ? readyInterceptors : readyAutomatons;
      const unitName = appState.catalog.units[mDef.unitType]?.name || mDef.unitType;

      let lockReason = '';
      if (mDef.req.sensorTier && s.mothership.sensorTier < mDef.req.sensorTier) {
        lockReason = `Requires Sensors T${mDef.req.sensorTier}`;
      } else if (mDef.req.hangarTier && s.mothership.hangarTier < mDef.req.hangarTier) {
        lockReason = `Requires Hangar T${mDef.req.hangarTier}`;
      } else if (mDef.req.armorTier && s.mothership.armorTier < mDef.req.armorTier) {
        lockReason = `Requires Armor T${mDef.req.armorTier}`;
      } else if (s.activeMissions.length >= maxSlots) {
        lockReason = 'Slots Full';
      } else if (unitReady < mDef.unitCount) {
        lockReason = `Need ${mDef.unitCount} Ready`;
      }

      html += `
        <article class="card">
          <div class="card-top">
            <h3 class="card-title">${escapeHtml(mDef.title)}</h3>
            <span class="card-tag ${mDef.category}">${mDef.category === 'space' ? 'Space Escort' : 'Boarding'}</span>
          </div>
          <p class="card-desc">${escapeHtml(mDef.description)}</p>
          <div class="meta-row">
            <span>Req: ${mDef.unitCount}x ${escapeHtml(unitName)}</span>
            <span>Time: ${formatDuration(preview.durationMs)}</span>
          </div>
          <div class="card-footer">
            <div class="meta-row">
              <span class="meta-highlight-mat">+${preview.materials} MAT</span>
              <span class="meta-highlight-crd">+${preview.credits} CRD</span>
              <span class="meta-highlight-ly">-${preview.distanceLy} LY</span>
            </div>
            <button
              class="btn-primary"
              type="button"
              data-action="dispatch"
              data-mission-id="${escapeHtml(mDef.id)}"
              data-category="${escapeHtml(mDef.category)}"
              data-unit-count="${mDef.unitCount}"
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
    const usedCap = getTotalFleetCount(s) + s.fabricationQueue.length;
    const maxCap = getFleetCapacity(s);

    let html = `
      <div class="fleet-summary-grid">
        <div class="stat-tile">
          <span class="stat-tile-label">Hangar Capacity</span>
          <span class="stat-tile-value">${usedCap} / ${maxCap} Units</span>
        </div>
        <div class="stat-tile">
          <span class="stat-tile-label">Cruise Velocity</span>
          <span class="stat-tile-value">${live.rates.lyPerHour} LY/hr</span>
        </div>
      </div>
      <div class="section-kicker">
        <span>Fabrication Queue</span>
        <span>${s.fabricationQueue.length} / 6 Queued</span>
      </div>
    `;

    if (s.fabricationQueue.length === 0) {
      html += `<div class="empty-state">Fabrication bays idle. Queue worker drones or combat machines below.</div>`;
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
            <div class="meta-row">
              <span data-fab-timer="${escapeHtml(item.id)}">${isCurrent ? `${formatDuration(remaining)} remaining` : `Est. ${formatDuration(item.durationMs)}`}</span>
            </div>
          </article>
        `;
      });
    }

    html += `<div class="section-kicker"><span>Autonomous Blueprints</span><span>Machine Fleet</span></div>`;

    for (const unitDef of Object.values(appState.catalog.units)) {
      const owned = s.fleet[unitDef.id] || 0;
      const canAfford =
        live.materials >= unitDef.cost.materials && live.credits >= unitDef.cost.credits;
      const capFull = usedCap >= maxCap;
      const queueFull = s.fabricationQueue.length >= 6;
      const disabledReason = capFull
        ? 'Bay Full'
        : queueFull
          ? 'Queue Full'
          : !canAfford
            ? 'Need Res'
            : '';

      html += `
        <article class="card">
          <div class="card-top">
            <h3 class="card-title">${escapeHtml(unitDef.name)}</h3>
            <span class="card-tag">Owned: ${owned}</span>
          </div>
          <p class="card-desc">${escapeHtml(unitDef.description)}</p>
          <div class="card-footer">
            <div class="meta-row">
              <span class="meta-highlight-mat">${unitDef.cost.materials} MAT</span>
              <span class="meta-highlight-crd">${unitDef.cost.credits} CRD</span>
            </div>
            <button
              class="btn-primary"
              type="button"
              data-action="fabricate"
              data-unit-type="${escapeHtml(unitDef.id)}"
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

  function renderUpgradesPanel() {
    const s = appState.state;
    const live = getLiveEstimate(s);

    let html = `<div class="section-kicker"><span>Mothership Hull Modules</span><span>Live Visual Refits</span></div>`;

    for (const modDef of Object.values(appState.catalog.shipUpgrades)) {
      const currentTier = s.mothership[modDef.id];
      const isMax = currentTier >= modDef.maxTier;
      const cost = isMax ? null : modDef.costs[currentTier];
      const canAfford = cost && live.materials >= cost.materials && live.credits >= cost.credits;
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
              ${
                isMax
                  ? '<span class="meta-highlight-ly">MAX TIER INSTALLED</span>'
                  : `<span class="meta-highlight-mat">${cost.materials} MAT</span><span class="meta-highlight-crd">${cost.credits} CRD</span>`
              }
            </div>
            <button
              class="btn-primary"
              type="button"
              data-action="upgrade-ship"
              data-module="${escapeHtml(modDef.id)}"
              ${isMax || !canAfford ? 'disabled' : ''}
            >
              ${isMax ? 'Maxed' : canAfford ? `Refit T${currentTier + 1}` : 'Need Res'}
            </button>
          </div>
        </article>
      `;
    }

    html += `<div class="section-kicker"><span>Squadron &amp; Troop Firmware</span><span>Combat Tech</span></div>`;

    for (const techDef of Object.values(appState.catalog.techUpgrades)) {
      const currentTier = s.tech[techDef.id] || 1;
      const isMax = currentTier >= techDef.maxTier;
      const cost = getTechUpgradeCost(techDef, currentTier);
      const canAfford = cost && live.materials >= cost.materials && live.credits >= cost.credits;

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
              ${
                isMax
                  ? '<span class="meta-highlight-ly">MAX FIRMWARE</span>'
                  : `<span class="meta-highlight-mat">${cost.materials} MAT</span><span class="meta-highlight-crd">${cost.credits} CRD</span>`
              }
            </div>
            <button
              class="btn-primary"
              type="button"
              data-action="upgrade-tech"
              data-tech-id="${escapeHtml(techDef.id)}"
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

    el.devArmor.innerHTML = `Armor: <strong>T${s.mothership.armorTier}</strong>`;
    el.devEngine.innerHTML = `Engines: <strong>T${s.mothership.engineTier}</strong>`;
    el.devSensor.innerHTML = `Sensors: <strong>T${s.mothership.sensorTier}</strong>`;
    el.devHangar.innerHTML = `Hangar: <strong>T${s.mothership.hangarTier}</strong>`;

    el.devEnvButtons.querySelectorAll('button[data-env]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.env === renderer.currentEnv);
    });

    el.devToggleAutoCycle.textContent = `Auto-Cycle: ${s.environment.autoCycle ? 'ON' : 'OFF'}`;
    el.devToggleAutoCycle.classList.toggle('active', s.environment.autoCycle);
  }

  // =========================================================
  // Live 250ms Tick Loop (Smooth Counters & Timers)
  // =========================================================
  function liveTick() {
    const s = appState.state;
    if (!s) return;

    renderTopHud();

    const now = nowSynced();
    let needsServerSync = false;

    // Update active mission progress bars & timers without rebuilding DOM
    for (const m of s.activeMissions || []) {
      const remaining = Math.max(0, m.endsAt - now);
      if (remaining === 0) needsServerSync = true;
      const pct = Math.min(100, Math.max(0, ((m.durationMs - remaining) / m.durationMs) * 100));
      const bar = el.panelMissions.querySelector(`[data-mission-bar="${m.id}"]`);
      const timer = el.panelMissions.querySelector(`[data-mission-timer="${m.id}"]`);
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      if (timer) timer.textContent = remaining === 0 ? 'Completing...' : `${formatDuration(remaining)} remaining`;
    }

    // Update active fabrication head bar & timer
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

    // Periodic heartbeat commit every 15s or immediately when any timer completes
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
      // Collapse cleanly when rotating into mobile portrait so space canvas is showcased
      if (mobileMq.matches) {
        appState.drawerOpen = false;
      } else {
        appState.drawerOpen = true;
      }
      renderer.resize();
      updateDrawerLayout();
    });

    // Guard against unwanted iOS pinch-zoom & double-tap zoom gestures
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

    // Canvas interaction: sensor ping + collapse open mobile drawer
    el.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      renderer.triggerScanPing();
      if (mobileMq.matches && appState.drawerOpen) {
        appState.drawerOpen = false;
        updateDrawerLayout();
      }
      if (appState.devOpen) {
        toggleDevPanel(false);
      }
    });

    // Desktop & Mobile Tabs
    document.querySelectorAll('.desktop-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => setActiveTab(btn.dataset.tab, false));
    });
    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => setActiveTab(btn.dataset.tab, true));
    });

    el.btnToggleDesktopHud.addEventListener('click', () => {
      appState.drawerOpen = !appState.drawerOpen;
      updateDrawerLayout();
    });

    el.btnCollapseDrawer.addEventListener('click', () => {
      appState.drawerOpen = false;
      updateDrawerLayout();
    });

    // Welcome Back banner dismiss
    el.btnDismissWelcome.addEventListener('click', () => {
      el.welcomeBanner.classList.add('hidden');
    });

    // Dev Sandbox toggles
    el.btnToggleDev.addEventListener('click', () => toggleDevPanel());
    el.btnCloseDev.addEventListener('click', () => toggleDevPanel(false));

    // Delegated click handler inside the HUD drawer
    el.hudDrawer.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;

      const action = btn.dataset.action;
      if (action === 'dispatch') {
        const missionId = btn.dataset.missionId;
        const category = btn.dataset.category;
        const count = Number(btn.dataset.unitCount) || 1;
        const result = await sendAction({ type: 'DISPATCH_MISSION', missionId });
        if (result) {
          renderer.spawnSquadronLaunch(category, count);
        }
      } else if (action === 'fabricate') {
        await sendAction({ type: 'QUEUE_FABRICATION', unitType: btn.dataset.unitType });
      } else if (action === 'upgrade-ship') {
        const result = await sendAction({ type: 'UPGRADE_SHIP', module: btn.dataset.module });
        if (result) renderer.triggerScanPing();
      } else if (action === 'upgrade-tech') {
        await sendAction({ type: 'UPGRADE_TECH', techId: btn.dataset.techId });
      }
    });

    // Dev panel buttons: toggle individual ship upgrade tiers T1->T4
    [el.devArmor, el.devEngine, el.devSensor, el.devHangar].forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!appState.state) return;
        const mod = btn.dataset.module;
        const nextTier = (appState.state.mothership[mod] % 4) + 1;
        const res = await sendAction(
          { type: 'DEV_SET_SHIP_TIERS', [mod]: nextTier },
          { toast: false }
        );
        if (res) renderer.triggerScanPing();
      });
    });

    el.devMaxShip.addEventListener('click', async () => {
      const res = await sendAction({
        type: 'DEV_SET_SHIP_TIERS',
        armorTier: 4,
        engineTier: 4,
        sensorTier: 4,
        hangarTier: 4,
      });
      if (res) renderer.triggerScanPing();
    });

    el.devMinShip.addEventListener('click', async () => {
      await sendAction({
        type: 'DEV_SET_SHIP_TIERS',
        armorTier: 1,
        engineTier: 1,
        sensorTier: 1,
        hangarTier: 1,
      });
    });

    el.devPingScan.addEventListener('click', () => {
      renderer.triggerScanPing();
      renderer.spawnSquadronLaunch('space', 3);
    });

    el.devEnvButtons.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-env]');
      if (!btn) return;
      const envId = btn.dataset.env;
      renderer.setEnvironment(envId, false);
      updateSectorPill(envId);
      await sendAction({ type: 'SET_ENVIRONMENT', envId }, { toast: false });
    });

    el.devToggleAutoCycle.addEventListener('click', async () => {
      if (!appState.state) return;
      const nextVal = !appState.state.environment.autoCycle;
      await sendAction({ type: 'SET_ENVIRONMENT', autoCycle: nextVal }, { toast: false });
    });

    el.devGrantRes.addEventListener('click', async () => {
      await sendAction({ type: 'DEV_GRANT_RESOURCES', materials: 500, credits: 500 });
    });

    el.devSimOffline.addEventListener('click', async () => {
      await sendAction({ type: 'DEV_SIMULATE_OFFLINE', minutes: 15 }, { toast: false });
    });

    el.devResetSave.addEventListener('click', async () => {
      await sendAction({ type: 'DEV_RESET_SAVE' });
      el.welcomeBanner.classList.add('hidden');
    });

    // Update UI when renderer auto-cycles environment
    renderer.onEnvironmentAutoChange = (nextEnv) => {
      updateSectorPill(nextEnv);
      if (appState.state) {
        appState.state.environment.current = nextEnv;
        renderDevPanelState();
      }
      // Quietly persist sector change in background
      fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ type: 'SET_ENVIRONMENT', envId: nextEnv }),
      }).catch(() => {});
    };

    // Re-sync when returning to tab or closing tab (for accurate offline timestamps)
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
    // On mobile/portrait start collapsed so the space viewport is immediately prominent
    appState.drawerOpen = !mobileMq.matches;
    bindEvents();
    updateDrawerLayout();
    renderer.start();
    loadInitialState();
    window.setInterval(liveTick, 250);
  }

  init();
})();
