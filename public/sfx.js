(function (root) {
  'use strict';

  var ctx = null;
  var muted = false;

  function ensureContext() {
    if (muted) return null;
    var AudioCtx = root.AudioContext || root.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function tone(c, freqStart, freqEnd, startTime, duration, type, volume) {
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume || 0.14, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playNoiseBurst(c, startTime, duration, filterFreq, Q, volume) {
    var len = Math.floor(c.sampleRate * duration);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    var src = c.createBufferSource();
    src.buffer = buf;

    var filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = Q;

    var gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  function playTick(pitchFactor) {
    var c = ensureContext();
    if (!c) return;
    var now = c.currentTime;
    var freq = 520 + (pitchFactor || 0) * 260;
    tone(c, freq, freq * 0.85, now, 0.045, 'square', 0.045);
  }

  function playQueueJoin() {
    var c = ensureContext();
    if (!c) return;
    var now = c.currentTime;
    tone(c, 523.25, 523.25, now, 0.09, 'sine', 0.08);
    tone(c, 659.25, 659.25, now + 0.08, 0.14, 'sine', 0.08);
  }

  function playRevealSfx(score) {
    var c = ensureContext();
    if (!c) return;
    var now = c.currentTime;
    var s = Math.round(Number(score) || 0);

    if (s <= 25) {
      // Sad trombone + cricket chirps
      var notes = [
        { f1: 293.66, f2: 293.66, t: 0.00, d: 0.30 },
        { f1: 277.18, f2: 277.18, t: 0.32, d: 0.30 },
        { f1: 261.63, f2: 261.63, t: 0.64, d: 0.30 },
        { f1: 246.94, f2: 215.00, t: 0.96, d: 0.72 }
      ];
      notes.forEach(function (n) {
        tone(c, n.f1, n.f2, now + n.t, n.d, 'sawtooth', 0.075);
      });
      // Two cricket chirps
      for (var cr = 0; cr < 2; cr++) {
        var base = now + 1.85 + cr * 0.42;
        for (var p = 0; p < 3; p++) {
          tone(c, 4150, 4220, base + p * 0.055, 0.04, 'sine', 0.035);
        }
      }
    } else if (s <= 49) {
      // Playful bar rimshot (ba-dum-tss)
      tone(c, 165, 82, now, 0.12, 'triangle', 0.18);
      tone(c, 130, 65, now + 0.18, 0.15, 'triangle', 0.18);
      playNoiseBurst(c, now + 0.36, 0.42, 4800, 1.2, 0.10);
      tone(c, 330, 290, now + 0.85, 0.25, 'triangle', 0.07);
    } else if (s <= 74) {
      // Warm chord + filtered applause
      tone(c, 261.63, 261.63, now, 0.45, 'triangle', 0.10);
      tone(c, 329.63, 329.63, now + 0.05, 0.45, 'triangle', 0.10);
      tone(c, 392.00, 392.00, now + 0.10, 0.55, 'triangle', 0.11);
      for (var a = 0; a < 9; a++) {
        playNoiseBurst(c, now + 0.22 + a * 0.11, 0.24, 1500 + (a % 3) * 450, 0.9, 0.06);
      }
    } else if (s <= 89) {
      // Energetic brass triad + big applause
      var brass = [392.00, 493.88, 587.33, 783.99];
      brass.forEach(function (f, i) {
        tone(c, f, f, now + i * 0.09, 0.50, 'sawtooth', 0.06);
        tone(c, f, f, now + i * 0.09, 0.50, 'triangle', 0.08);
      });
      for (var b = 0; b < 12; b++) {
        playNoiseBurst(c, now + 0.28 + b * 0.10, 0.30, 1600 + (b % 4) * 500, 0.8, 0.075);
      }
    } else {
      // Triumphant videokê fanfare arpeggio + celebration chord + applause
      var fanfare = [
        { f: 523.25, t: 0.00, d: 0.14 },
        { f: 659.25, t: 0.12, d: 0.14 },
        { f: 783.99, t: 0.24, d: 0.14 },
        { f: 1046.50, t: 0.38, d: 0.85 },
        { f: 523.25, t: 0.38, d: 0.85 },
        { f: 659.25, t: 0.38, d: 0.85 },
        { f: 783.99, t: 0.38, d: 0.85 }
      ];
      fanfare.forEach(function (n) {
        tone(c, n.f, n.f, now + n.t, n.d, 'sawtooth', 0.055);
        tone(c, n.f, n.f, now + n.t, n.d, 'triangle', 0.09);
      });
      for (var k = 0; k < 16; k++) {
        playNoiseBurst(c, now + 0.45 + k * 0.095, 0.32, 1800 + (k % 5) * 480, 0.75, 0.08);
      }
    }
  }

  root.VideokeSFX = {
    unlock: ensureContext,
    playTick: playTick,
    playQueueJoin: playQueueJoin,
    playRevealSfx: playRevealSfx,
    setMuted: function (m) { muted = Boolean(m); },
    isMuted: function () { return muted; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
