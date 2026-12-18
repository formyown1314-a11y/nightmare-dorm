// Zero-asset Web Audio API retro dark-pixel SFX synthesizer.
(function (root) {
  class RetroAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastShootTime = 0;
      this.lastDoorHitTime = 0;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    _tone(type, freqStart, freqEnd, duration, gainVal, delay = 0) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
      }
      gain.gain.setValueAtTime(gainVal, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + duration + 0.01);
    }

    playShoot(level = 1) {
      if (this.muted || !this.ctx) return;
      const now = performance.now();
      if (now - this.lastShootTime < 85) return; // throttle rapid fire audio
      this.lastShootTime = now;
      const base = 420 + level * 45;
      this._tone('square', base, base * 0.45, 0.06, 0.035);
    }

    playDoorHit() {
      if (this.muted || !this.ctx) return;
      const now = performance.now();
      if (now - this.lastDoorHitTime < 140) return;
      this.lastDoorHitTime = now;
      this._tone('triangle', 120, 42, 0.13, 0.14);
      this._tone('sawtooth', 75, 35, 0.1, 0.06);
    }

    playDoorBreak() {
      this._tone('sawtooth', 160, 28, 0.42, 0.18);
      this._tone('square', 95, 22, 0.35, 0.12, 0.06);
    }

    playBuild() {
      this._tone('square', 330, 330, 0.06, 0.06, 0);
      this._tone('square', 495, 495, 0.08, 0.06, 0.06);
    }

    playClaimBed() {
      this._tone('triangle', 262, 262, 0.08, 0.09, 0);
      this._tone('triangle', 392, 392, 0.12, 0.09, 0.07);
    }

    playLightsOut() {
      this._tone('sawtooth', 180, 52, 0.65, 0.14, 0);
      this._tone('square', 88, 44, 0.5, 0.1, 0.25);
    }

    playLevelUp() {
      this._tone('sawtooth', 110, 110, 0.15, 0.12, 0);
      this._tone('sawtooth', 146, 146, 0.15, 0.12, 0.14);
      this._tone('sawtooth', 165, 130, 0.3, 0.14, 0.28);
    }

    playRage() {
      this._tone('sawtooth', 120, 320, 0.32, 0.12, 0);
      this._tone('square', 160, 420, 0.28, 0.08, 0.08);
    }

    playTerror() {
      this._tone('sawtooth', 620, 90, 0.35, 0.11, 0);
    }

    playStun() {
      this._tone('sine', 880, 660, 0.18, 0.1, 0);
      this._tone('sine', 1175, 880, 0.22, 0.09, 0.1);
    }

    playSos() {
      this._tone('square', 740, 740, 0.08, 0.08, 0);
      this._tone('square', 980, 980, 0.1, 0.08, 0.1);
    }

    playEliminate() {
      this._tone('sawtooth', 220, 55, 0.45, 0.15, 0);
    }

    playRepair() {
      this._tone('triangle', 440, 660, 0.15, 0.08, 0);
    }

    playVictory() {
      [523, 659, 784, 1046].forEach((f, idx) => {
        this._tone('square', f, f, 0.14, 0.08, idx * 0.11);
      });
    }

    playDefeat() {
      [293, 261, 220, 165].forEach((f, idx) => {
        this._tone('sawtooth', f, f * 0.9, 0.2, 0.09, idx * 0.16);
      });
    }
  }

  root.ND_AUDIO = new RetroAudio();
})(window);
