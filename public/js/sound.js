/* global window, document, navigator, localStorage, performance, Uint8Array, DataView, btoa */
(function attachSoundEngine(global) {
  'use strict';

  const STORAGE_KEY = 'idler1_audio_muted';
  const MASTER_VOLUME = 0.28;
  const IOS_MASTER_VOLUME = 0.38;
  const UNLOCK_EVENTS = ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'];

  function detectIOS() {
    try {
      const ua = (navigator && navigator.userAgent) || '';
      if (/iPad|iPhone|iPod/i.test(ua)) return true;
      // iPadOS 13+ reports Macintosh in UA with multi-touch support
      if (navigator && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
        return true;
      }
    } catch {
      // Ignore navigator access errors
    }
    return false;
  }

  /**
   * Build a minimal valid mono 8-bit unsigned PCM silent WAV data URI.
   * Playing a silent <audio> element on a user gesture promotes iOS WKWebView
   * (Chrome on iOS) & Safari from ambient to playback audio session so Web Audio
   * remains audible even when the hardware Ring/Silent switch is enabled.
   */
  function createSilentWavDataUri(durationSec = 0.5, sampleRate = 8000) {
    const numSamples = Math.max(1, Math.floor(sampleRate * durationSec));
    const totalSize = 44 + numSamples;
    const bytes = new Uint8Array(totalSize);
    const view = new DataView(bytes.buffer);

    const writeAscii = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        bytes[offset + i] = str.charCodeAt(i);
      }
    };

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + numSamples, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM subchunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate, true); // ByteRate = sampleRate * 1 * 8/8
    view.setUint16(32, 1, true); // BlockAlign
    view.setUint16(34, 8, true); // BitsPerSample
    writeAscii(36, 'data');
    view.setUint32(40, numSamples, true);
    bytes.fill(0x80, 44); // Unsigned 8-bit PCM silence midpoint

    let binary = '';
    const chunkSize = 0x2000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return `data:audio/wav;base64,${btoa(binary)}`;
  }

  class RetroSoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.muted = this._loadMuteState();
      this._isIOS = detectIOS();
      this._masterVolume = this._isIOS ? IOS_MASTER_VOLUME : MASTER_VOLUME;
      this._unlockAttached = false;
      this._primed = false;
      this._resumePromise = null;
      this._pendingSound = null;
      this._iosBridgeEl = null;
      this._iosBridgeRunning = false;
      this._silentWavUri = null;
      this._lastPlayed = {
        mothership: 0,
        escort: 0,
        explosion: 0,
        click: 0,
        scan: 0,
        scramble: 0,
      };

      this._handleUserGesture = this._handleUserGesture.bind(this);
      this._handleVisibilityChange = this._handleVisibilityChange.bind(this);
      this._handlePageHide = this._handlePageHide.bind(this);
      this._handlePageShow = this._handlePageShow.bind(this);
      this._handleContextStateChange = this._handleContextStateChange.bind(this);
    }

    _loadMuteState() {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        return stored === 'true' || stored === '1';
      } catch {
        return false;
      }
    }

    _saveMuteState() {
      try {
        localStorage.setItem(STORAGE_KEY, this.muted ? 'true' : 'false');
      } catch {
        // Ignore storage quota / private-mode restrictions
      }
    }

    isMuted() {
      return this.muted;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      this._saveMuteState();
      if (this.muted) {
        this._pendingSound = null;
        this._pauseIOSBridge();
      }
      this._syncAudioSession();
      this._syncMasterGain();
      return this.muted;
    }

    toggleMute() {
      const nextMuted = !this.muted;
      this.setMuted(nextMuted);
      if (!nextMuted) {
        this.unlock();
      }
      return this.muted;
    }

    _syncAudioSession() {
      try {
        const session = navigator && navigator.audioSession;
        if (!session || !('type' in session)) return;
        const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
        const desired = this.muted || hidden ? 'ambient' : 'playback';
        if (session.type !== desired) {
          session.type = desired;
        }
      } catch {
        // Ignore unsupported AudioSession API states
      }
    }

    _getSilentWavDataUri() {
      if (!this._silentWavUri) {
        this._silentWavUri = createSilentWavDataUri(0.5, 8000);
      }
      return this._silentWavUri;
    }

    _ensureIOSBridge() {
      if (!this._isIOS || this.muted) return;
      if (typeof document === 'undefined' || document.visibilityState === 'hidden') return;

      if (!this._iosBridgeEl) {
        try {
          const audio = document.createElement('audio');
          audio.setAttribute('playsinline', '');
          audio.setAttribute('webkit-playsinline', '');
          audio.setAttribute('x-webkit-airplay', 'deny');
          audio.playsInline = true;
          audio.disableRemotePlayback = true;
          audio.preload = 'auto';
          audio.loop = true;
          audio.muted = false;
          audio.volume = 1;
          audio.src = this._getSilentWavDataUri();
          audio.addEventListener('pause', () => {
            this._iosBridgeRunning = false;
          });
          audio.addEventListener('playing', () => {
            this._iosBridgeRunning = true;
          });
          this._iosBridgeEl = audio;
        } catch {
          return;
        }
      }

      if (!this._iosBridgeEl.paused && this._iosBridgeRunning) return;

      try {
        const playPromise = this._iosBridgeEl.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(
            () => {
              this._iosBridgeRunning = true;
            },
            () => {
              this._iosBridgeRunning = false;
            }
          );
        } else {
          this._iosBridgeRunning = !this._iosBridgeEl.paused;
        }
      } catch {
        this._iosBridgeRunning = false;
      }
    }

    _pauseIOSBridge() {
      this._iosBridgeRunning = false;
      if (!this._iosBridgeEl) return;
      try {
        if (!this._iosBridgeEl.paused) {
          this._iosBridgeEl.pause();
        }
      } catch {
        // Ignore pause errors
      }
    }

    _needsUnlock() {
      if (this.muted) return false;
      if (!this.ctx || this.ctx.state !== 'running') return true;
      if (this._isIOS && !this._iosBridgeRunning) return true;
      return false;
    }

    /**
     * Autoplay & iOS WebKit compliance: keep lightweight global gesture and
     * lifecycle listeners so AudioContext unlocks on first tap (including
     * touchend/click required by iOS Chrome WKWebView) and recovers cleanly
     * after iOS backgrounding or 'interrupted' audio sessions.
     */
    attachUnlockListeners() {
      if (this._unlockAttached) return;
      this._unlockAttached = true;
      const opts = { capture: true, passive: true };
      for (const evt of UNLOCK_EVENTS) {
        window.addEventListener(evt, this._handleUserGesture, opts);
      }
      document.addEventListener('visibilitychange', this._handleVisibilityChange);
      window.addEventListener('pagehide', this._handlePageHide);
      window.addEventListener('pageshow', this._handlePageShow);
    }

    _handleUserGesture() {
      if (!this._needsUnlock()) return;
      this.unlock();
    }

    _handleVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        this._pauseIOSBridge();
        this._syncAudioSession();
        return;
      }
      this._syncAudioSession();
      if (!this.muted && this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
        this.ctx.resume().catch(() => {});
      }
    }

    _handlePageHide() {
      this._pauseIOSBridge();
      this._syncAudioSession();
    }

    _handlePageShow() {
      this._syncAudioSession();
      if (!this.muted && this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
        this.ctx.resume().catch(() => {});
      }
    }

    _handleContextStateChange() {
      if (!this.ctx) return;
      if (this.ctx.state === 'running') {
        this._syncMasterGain();
        this._flushPendingSound();
      } else {
        this._primed = false;
      }
    }

    _primeWebAudio() {
      if (!this.ctx || this._primed || this.ctx.state === 'closed') return;
      try {
        const silentBuf = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(this.ctx.destination);
        src.start(0);
        this._primed = true;
      } catch {
        // Retry on next user gesture
      }
    }

    unlock() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      this._syncAudioSession();
      if (this._isIOS && !this.muted) {
        this._ensureIOSBridge();
      }

      if (!this.ctx || this.ctx.state === 'closed') {
        try {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.setValueAtTime(
            this.muted ? 0.0001 : this._masterVolume,
            this.ctx.currentTime
          );
          this.masterGain.connect(this.ctx.destination);
          this.noiseBuffer = this._createNoiseBuffer(this.ctx);
          this._primed = false;
          if (typeof this.ctx.addEventListener === 'function') {
            this.ctx.addEventListener('statechange', this._handleContextStateChange);
          } else {
            this.ctx.onstatechange = this._handleContextStateChange;
          }
        } catch {
          return false;
        }
      }

      this._primeWebAudio();

      // Handle both 'suspended' and iOS WebKit's non-standard 'interrupted' state
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
        try {
          const resumePromise = this.ctx.resume();
          if (resumePromise && typeof resumePromise.then === 'function') {
            this._resumePromise = resumePromise
              .then(
                () => {
                  this._syncMasterGain();
                  this._flushPendingSound();
                },
                () => {}
              )
              .finally(() => {
                this._resumePromise = null;
              });
          }
        } catch {
          // Ignore synchronous resume errors
        }
      }

      this._syncMasterGain();
      if (this.ctx.state === 'running') {
        this._flushPendingSound();
      }
      return this.ctx.state === 'running';
    }

    _syncMasterGain() {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const target = this.muted ? 0.0001 : this._masterVolume;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(target, now, 0.015);
    }

    _createNoiseBuffer(ctx) {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.floor(sampleRate * 1.0);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // Blend white and gently smoothed noise for warm retro sci-fi texture
        lastOut = (lastOut + 0.14 * white) / 1.14;
        data[i] = white * 0.68 + lastOut * 1.1;
      }
      return buffer;
    }

    _canPlay() {
      if (this.muted) return false;
      if (!this.ctx || this.ctx.state !== 'running' || !this.masterGain) return false;
      return true;
    }

    _flushPendingSound() {
      if (!this._pendingSound) return;
      const pending = this._pendingSound;
      this._pendingSound = null;
      if (!this._canPlay()) return;
      if (performance.now() <= pending.expiresAt) {
        pending.fn();
      }
    }

    _withRunningContext(fn, allowDefer = false) {
      if (this.muted) return;
      if (this._canPlay()) {
        fn();
        return;
      }
      if (!allowDefer) return;
      this._pendingSound = { fn, expiresAt: performance.now() + 400 };
      if (!this.ctx || (this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !this._resumePromise)) {
        this.unlock();
      }
    }

    _throttle(bucket, minIntervalMs) {
      const now = performance.now();
      if (now - (this._lastPlayed[bucket] || 0) < minIntervalMs) {
        return false;
      }
      this._lastPlayed[bucket] = now;
      return true;
    }

    /**
     * Laser SFX: short, punchy pitch-drop tone bursts for mothership and escort fire.
     * @param {'mothership' | 'mothership_heavy' | 'escort'} source
     */
    playLaser(source = 'mothership') {
      if (!this._canPlay()) return;

      const isEscort = source === 'escort';
      const isHeavy = source === 'mothership_heavy';
      const bucket = isEscort ? 'escort' : 'mothership';
      if (!this._throttle(bucket, isEscort ? 55 : 70)) return;

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const jitter = 0.93 + Math.random() * 0.14;

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      if (isEscort) {
        // Distinct crisp high-pitched cyan/green point-defense chirp
        const duration = 0.082;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1480 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(390 * jitter, now + duration);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1700, now);
        filter.Q.setValueAtTime(1.1, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.18, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + duration + 0.015);
        return;
      }

      // Mothership main turret pulse
      const duration = isHeavy ? 0.15 : 0.115;
      const startFreq = (isHeavy ? 680 : 900) * jitter;
      const endFreq = (isHeavy ? 135 : 195) * jitter;
      const peakGain = isHeavy ? 0.24 : 0.2;

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isHeavy ? 2200 : 2800, now);
      filter.frequency.exponentialRampToValueAtTime(480, now + duration);
      filter.Q.setValueAtTime(1.4, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    /**
     * Explosion / Dispersal SFX: low-pass filtered noise bursts for raider defeats.
     * @param {'normal' | 'heavy' | 'dispersal'} variant
     */
    playExplosion(variant = 'normal') {
      if (!this._canPlay()) return;
      if (!this._throttle('explosion', 75)) return;
      if (!this.noiseBuffer) return;

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const isHeavy = variant === 'heavy';
      const isDispersal = variant === 'dispersal';

      const duration = isHeavy ? 0.56 : isDispersal ? 0.34 : 0.38;

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(isDispersal ? 1.0 : 2.1, now);
      filter.frequency.setValueAtTime(isHeavy ? 960 : isDispersal ? 760 : 1240, now);
      filter.frequency.exponentialRampToValueAtTime(
        isHeavy ? 85 : isDispersal ? 170 : 130,
        now + duration
      );

      const noiseGain = ctx.createGain();
      const attack = isDispersal ? 0.04 : 0.008;
      const peak = isHeavy ? 0.42 : isDispersal ? 0.18 : 0.32;
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(peak, now + attack);
      noiseGain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.masterGain);

      const offset = Math.random() * 0.35;
      noise.start(now, offset, duration + 0.03);
      noise.stop(now + duration + 0.04);

      // Subtle low sub-thump for physical raider explosions
      if (!isDispersal) {
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        const subDur = isHeavy ? 0.34 : 0.22;

        sub.type = 'triangle';
        sub.frequency.setValueAtTime(isHeavy ? 120 : 155, now);
        sub.frequency.exponentialRampToValueAtTime(34, now + subDur);

        subGain.gain.setValueAtTime(0.0001, now);
        subGain.gain.linearRampToValueAtTime(isHeavy ? 0.28 : 0.2, now + 0.006);
        subGain.gain.exponentialRampToValueAtTime(0.0008, now + subDur);

        sub.connect(subGain);
        subGain.connect(this.masterGain);
        sub.start(now);
        sub.stop(now + subDur + 0.02);
      }
    }

    /**
     * Subtle futuristic UI click for buttons, tabs, and HUD controls.
     */
    playClick() {
      this._withRunningContext(() => {
        if (!this._throttle('click', 35)) return;

        const ctx = this.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(1180, now);
        osc.frequency.exponentialRampToValueAtTime(720, now + 0.032);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.036);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.045);
      }, true);
    }

    /**
     * Mission dispatch & fabrication launch telemetry chirp.
     */
    playDispatch() {
      this._withRunningContext(() => {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const notes = [
          { start: 0, dur: 0.055, f0: 540, f1: 780, peak: 0.16 },
          { start: 0.05, dur: 0.095, f0: 820, f1: 1220, peak: 0.18 },
        ];

        for (const n of notes) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const t0 = now + n.start;

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(n.f0, t0);
          osc.frequency.exponentialRampToValueAtTime(n.f1, t0 + n.dur);

          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.linearRampToValueAtTime(n.peak, t0 + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0008, t0 + n.dur);

          osc.connect(gain);
          gain.connect(this.masterGain);

          osc.start(t0);
          osc.stop(t0 + n.dur + 0.015);
        }
      }, true);
    }

    /**
     * Hangar scramble launch cue when ready fighters launch to intercept incoming raiders.
     */
    playScramble() {
      if (!this._canPlay()) return;
      if (!this._throttle('scramble', 400)) return;

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const notes = [
        { start: 0, dur: 0.06, f0: 420, f1: 660, peak: 0.13 },
        { start: 0.075, dur: 0.07, f0: 620, f1: 980, peak: 0.15 },
        { start: 0.16, dur: 0.11, f0: 880, f1: 1320, peak: 0.16 },
      ];

      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + n.start;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.f0, t0);
        osc.frequency.exponentialRampToValueAtTime(n.f1, t0 + n.dur);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(n.peak, t0 + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, t0 + n.dur);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(t0);
        osc.stop(t0 + n.dur + 0.02);
      }
    }

    /**
     * Loot collection / mission complete / refit confirmation chime.
     */
    playCollect() {
      this._withRunningContext(() => {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const freqs = [587.33, 880, 1174.66]; // D5 - A5 - D6 futuristic triad

        freqs.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const t0 = now + idx * 0.052;
          const dur = idx === freqs.length - 1 ? 0.16 : 0.085;

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t0);

          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.linearRampToValueAtTime(0.15, t0 + 0.007);
          gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);

          osc.connect(gain);
          gain.connect(this.masterGain);

          osc.start(t0);
          osc.stop(t0 + dur + 0.02);
        });
      }, true);
    }

    /**
     * Subtle deep-space radar ping on canvas tap.
     */
    playScanPing() {
      this._withRunningContext(() => {
        if (!this._throttle('scan', 120)) return;

        const ctx = this.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(1340, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.16);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.1, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.2);
      }, true);
    }

    /**
     * Soft negative telemetry tone for rejected actions.
     */
    playError() {
      this._withRunningContext(() => {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(145, now + 0.12);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(650, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.15);
      }, true);
    }

    /**
     * Retro deep-space carrier lock & harmonic arpeggio when a lore signal is decrypted.
     */
    playSignalDecrypted() {
      this._withRunningContext(() => {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const notes = [
          { offset: 0, freq: 523.25, dur: 0.085, peak: 0.15 }, // C5
          { offset: 0.07, freq: 659.25, dur: 0.09, peak: 0.16 }, // E5
          { offset: 0.14, freq: 783.99, dur: 0.1, peak: 0.17 }, // G5
          { offset: 0.215, freq: 1046.5, dur: 0.24, peak: 0.19 }, // C6
        ];

        for (const n of notes) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const t0 = now + n.offset;

          osc.type = 'sine';
          osc.frequency.setValueAtTime(n.freq, t0);

          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.linearRampToValueAtTime(n.peak, t0 + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0008, t0 + n.dur);

          osc.connect(gain);
          gain.connect(this.masterGain);

          osc.start(t0);
          osc.stop(t0 + n.dur + 0.02);
        }
      }, true);
    }

    /**
     * Ascending quantum warp sweep when initiating a Quantum Jump prestige reset.
     */
    playQuantumJump() {
      this._withRunningContext(() => {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const notes = [
          { offset: 0, f0: 220, f1: 440, dur: 0.16, peak: 0.16 },
          { offset: 0.11, f0: 330, f1: 660, dur: 0.18, peak: 0.17 },
          { offset: 0.22, f0: 440, f1: 880, dur: 0.22, peak: 0.19 },
          { offset: 0.34, f0: 660, f1: 1320, dur: 0.34, peak: 0.2 },
        ];

        for (const n of notes) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const t0 = now + n.offset;

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(n.f0, t0);
          osc.frequency.exponentialRampToValueAtTime(n.f1, t0 + n.dur);

          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.linearRampToValueAtTime(n.peak, t0 + 0.014);
          gain.gain.exponentialRampToValueAtTime(0.0008, t0 + n.dur);

          osc.connect(gain);
          gain.connect(this.masterGain);

          osc.start(t0);
          osc.stop(t0 + n.dur + 0.03);
        }
      }, true);
    }
  }

  global.RetroSoundEngine = RetroSoundEngine;
})(window);
