'use strict';

const assert = require('assert');
const { ScoringEngine } = require('../public/audio-scorer.js');

const SR = 44100;
const FRAME_LEN = 2048;
const FRAME_SEC = 0.05;

function makeToneFrame(freq, amp, phaseState, opts = {}) {
  const buf = new Float32Array(FRAME_LEN);
  const detuneCents = opts.detuneCents || 0;
  const wobbleCents = opts.wobbleCents || 0;
  const noiseAmp = opts.noiseAmp || 0;
  const harmonics = opts.harmonics || [1.0, 0.32, 0.14];
  const fBase = freq * Math.pow(2, detuneCents / 1200);

  let phase = phaseState.phase || 0;
  for (let i = 0; i < FRAME_LEN; i++) {
    const t = (phaseState.sample + i) / SR;
    const fInst = wobbleCents
      ? fBase * Math.pow(2, (Math.sin(t * 2 * Math.PI * 5.2) * wobbleCents) / 1200)
      : fBase;
    phase += (2 * Math.PI * fInst) / SR;
    let s = 0;
    for (let h = 0; h < harmonics.length; h++) {
      s += Math.sin(phase * (h + 1)) * harmonics[h];
    }
    let sample = s * amp;
    if (noiseAmp) sample += (Math.random() * 2 - 1) * noiseAmp;
    if (sample > 1) sample = 1;
    if (sample < -1) sample = -1;
    buf[i] = sample;
  }
  phaseState.phase = phase % (2 * Math.PI);
  phaseState.sample += Math.round(SR * FRAME_SEC);
  return buf;
}

function makeNoiseFrame(amp) {
  const buf = new Float32Array(FRAME_LEN);
  for (let i = 0; i < FRAME_LEN; i++) {
    let s = (Math.random() * 2 - 1) * amp;
    if (s > 1) s = 1;
    if (s < -1) s = -1;
    buf[i] = s;
  }
  return buf;
}

function makeSilenceFrame() {
  return new Float32Array(FRAME_LEN);
}

function runScenario(name, builder) {
  const engine = new ScoringEngine({ noiseFloorRms: 0.008, sensitivity: 1.0 });
  builder(engine);
  const res = engine.computeFinalScore({ seed: 0 });
  console.log(
    `  ${name.padEnd(32)} => score=${String(res.score).padStart(3)} [${res.tier}] ` +
    `P=${res.breakdown.presence} T=${res.breakdown.tuning} M=${res.breakdown.melody} F=${res.breakdown.phrasing} ` +
    `(vocal=${(res.stats.vocalRatio * 100).toFixed(1)}%, cents=${res.stats.avgCents}, notes=${res.stats.distinctNotes}, phr=${res.stats.phrases})`
  );
  return res;
}

function midiFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

console.log('Running Karaokê Camaki ScoringEngine tests...');

// 1. Complete silence
const silence = runScenario('1. Complete silence', (engine) => {
  for (let i = 0; i < 400; i++) engine.processFrame(makeSilenceFrame(), SR, true, FRAME_SEC);
});
assert.strictEqual(silence.score, 0, 'Silence must score 0');

// 2. White noise / clipping scream
const noise = runScenario('2. White noise / clipping', (engine) => {
  for (let i = 0; i < 400; i++) engine.processFrame(makeNoiseFrame(1.4), SR, true, FRAME_SEC);
});
assert.ok(noise.score <= 25, `Noise/scream expected <= 25, got ${noise.score}`);

// 3. Monotone 440 Hz cheat
const monotone = runScenario('3. Monotone 440Hz cheat', (engine) => {
  const ps = { phase: 0, sample: 0 };
  for (let i = 0; i < 400; i++) {
    engine.processFrame(makeToneFrame(440, 0.28, ps), SR, true, FRAME_SEC);
  }
});
assert.ok(monotone.score <= 52, `Monotone cheat expected <= 52, got ${monotone.score}`);
assert.strictEqual(monotone.stats.monotonePenalty, true, 'Monotone penalty must trigger');

// 4. 2s singing in 45s track
const brief = runScenario('4. 2s singing in 45s track', (engine) => {
  const ps = { phase: 0, sample: 0 };
  const total = 900; // 45s
  for (let i = 0; i < total; i++) {
    if (i >= 100 && i < 140) {
      engine.processFrame(makeToneFrame(midiFreq(60 + (i % 4)), 0.25, ps), SR, true, FRAME_SEC);
    } else {
      engine.processFrame(makeSilenceFrame(), SR, true, FRAME_SEC);
    }
  }
});
assert.ok(brief.score <= 15, `Brief singing expected <= 15, got ${brief.score}`);

// 5. Badly detuned melody (+38 cents off, shaky)
const detuned = runScenario('5. Badly detuned melody', (engine) => {
  const ps = { phase: 0, sample: 0 };
  const notes = [60, 62, 64, 65, 67, 64, 62, 60];
  let idx = 0;
  for (let p = 0; p < 5; p++) {
    for (let f = 0; f < 56; f++) {
      const m = notes[Math.floor(f / 14) % notes.length];
      engine.processFrame(
        makeToneFrame(midiFreq(m), 0.24, ps, { detuneCents: 38, wobbleCents: 26, noiseAmp: 0.04 }),
        SR,
        true,
        FRAME_SEC
      );
      idx++;
    }
    for (let s = 0; s < 16; s++) engine.processFrame(makeSilenceFrame(), SR, true, FRAME_SEC);
  }
  assert.ok(idx > 0);
});
assert.ok(detuned.score >= 15 && detuned.score <= 55, `Detuned expected 15..55, got ${detuned.score}`);

// 6. Decent amateur melody (~16 cents off, 6 notes, phrasing)
const amateur = runScenario('6. Decent amateur melody', (engine) => {
  const ps = { phase: 0, sample: 0 };
  const notes = [60, 62, 64, 65, 67, 69];
  for (let p = 0; p < 5; p++) {
    for (let f = 0; f < 60; f++) {
      const m = notes[(Math.floor(f / 10) + p) % notes.length];
      engine.processFrame(
        makeToneFrame(midiFreq(m), 0.26, ps, { detuneCents: 16, wobbleCents: 6 }),
        SR,
        true,
        FRAME_SEC
      );
    }
    for (let s = 0; s < 16; s++) engine.processFrame(makeSilenceFrame(), SR, true, FRAME_SEC);
  }
});
assert.ok(amateur.score >= 58 && amateur.score <= 84, `Amateur expected 58..84, got ${amateur.score}`);

// 7. Crisp in-tune melody (~4 cents off, 9 distinct notes, clean phrasing)
const pro = runScenario('7. Crisp in-tune melody', (engine) => {
  const ps = { phase: 0, sample: 0 };
  const notes = [57, 60, 62, 64, 65, 67, 69, 71, 72];
  for (let p = 0; p < 6; p++) {
    for (let f = 0; f < 60; f++) {
      const m = notes[(Math.floor(f / 10) + p * 2) % notes.length];
      engine.processFrame(
        makeToneFrame(midiFreq(m), 0.28, ps, { detuneCents: 4, wobbleCents: 2 }),
        SR,
        true,
        FRAME_SEC
      );
    }
    for (let s = 0; s < 14; s++) engine.processFrame(makeSilenceFrame(), SR, true, FRAME_SEC);
  }
});
assert.ok(pro.score >= 88, `Pro singing expected >= 88, got ${pro.score}`);

// 8. Zoeira mode: mic disconnected -> upbeat score 64..99
const zoeiraNoMic = new ScoringEngine({ noiseFloorRms: 0.008, sensitivity: 1.0 })
  .computeFinalScore({ mode: 'zoeira', micActive: false, randomValue: 0.5, seed: 0 });
console.log(`  8. Zoeira (mic off)              => score=${String(zoeiraNoMic.score).padStart(3)} [${zoeiraNoMic.tier}] "${zoeiraNoMic.label}"`);
assert.ok(zoeiraNoMic.score >= 64 && zoeiraNoMic.score <= 99, `Zoeira mic off expected 64..99, got ${zoeiraNoMic.score}`);

// 9. Zoeira mode: mic connected + complete silence -> playful 0..12
const zoeiraSilEngine = new ScoringEngine({ noiseFloorRms: 0.008, sensitivity: 1.0 });
for (let i = 0; i < 400; i++) zoeiraSilEngine.processFrame(makeSilenceFrame(), SR, true, FRAME_SEC);
const zoeiraSil = zoeiraSilEngine.computeFinalScore({ mode: 'zoeira', micActive: true, randomValue: 0.5, seed: 0 });
console.log(`  9. Zoeira (mic silence)          => score=${String(zoeiraSil.score).padStart(3)} [${zoeiraSil.tier}] "${zoeiraSil.label}"`);
assert.ok(zoeiraSil.score >= 0 && zoeiraSil.score <= 12, `Zoeira silence expected 0..12, got ${zoeiraSil.score}`);

// 10. Zoeira mode: badly detuned singing -> friendly 62..100
const zoeiraDetEngine = new ScoringEngine({ noiseFloorRms: 0.008, sensitivity: 1.0 });
{
  const ps = { phase: 0, sample: 0 };
  const notes = [60, 62, 64, 65, 67, 64, 62, 60];
  for (let p = 0; p < 5; p++) {
    for (let f = 0; f < 56; f++) {
      const m = notes[Math.floor(f / 14) % notes.length];
      zoeiraDetEngine.processFrame(
        makeToneFrame(midiFreq(m), 0.24, ps, { detuneCents: 38, wobbleCents: 26, noiseAmp: 0.04 }),
        SR,
        true,
        FRAME_SEC
      );
    }
    for (let s = 0; s < 16; s++) zoeiraDetEngine.processFrame(makeSilenceFrame(), SR, true, FRAME_SEC);
  }
}
const zoeiraDet = zoeiraDetEngine.computeFinalScore({ mode: 'zoeira', micActive: true, randomValue: 0.5, seed: 0 });
console.log(` 10. Zoeira (detuned singing)      => score=${String(zoeiraDet.score).padStart(3)} [${zoeiraDet.tier}] "${zoeiraDet.label}"`);
assert.ok(zoeiraDet.score >= 62 && zoeiraDet.score <= 100, `Zoeira detuned expected 62..100, got ${zoeiraDet.score}`);

// 11. Zoeira mode: periodic jackpot on detuned singing -> 94..100 (lenda)
const zoeiraJackpot = zoeiraDetEngine.computeFinalScore({
  mode: 'zoeira',
  micActive: true,
  zoeiraJackpot: true,
  randomValue: 0.5,
  seed: 0
});
console.log(` 11. Zoeira (periodic jackpot)     => score=${String(zoeiraJackpot.score).padStart(3)} [${zoeiraJackpot.tier}] "${zoeiraJackpot.label}"`);
assert.ok(zoeiraJackpot.score >= 94 && zoeiraJackpot.score <= 100, `Zoeira jackpot expected 94..100, got ${zoeiraJackpot.score}`);
assert.strictEqual(zoeiraJackpot.tier, 'lenda', `Zoeira jackpot tier expected lenda, got ${zoeiraJackpot.tier}`);

// 12. Zoeira mode: silence resists periodic jackpot -> 0..12
const zoeiraSilJackpot = zoeiraSilEngine.computeFinalScore({
  mode: 'zoeira',
  micActive: true,
  zoeiraJackpot: true,
  randomValue: 0.5,
  seed: 0
});
console.log(` 12. Zoeira (silence vs jackpot)   => score=${String(zoeiraSilJackpot.score).padStart(3)} [${zoeiraSilJackpot.tier}] "${zoeiraSilJackpot.label}"`);
assert.ok(zoeiraSilJackpot.score >= 0 && zoeiraSilJackpot.score <= 12, `Zoeira silence jackpot expected 0..12, got ${zoeiraSilJackpot.score}`);

// 13. Zoeira mode: randomness spread across identical detuned singing
const zoeiraRandLow = zoeiraDetEngine.computeFinalScore({
  mode: 'zoeira',
  micActive: true,
  zoeiraJackpot: false,
  randomValue: 0.05,
  seed: 0
});
const zoeiraRandHigh = zoeiraDetEngine.computeFinalScore({
  mode: 'zoeira',
  micActive: true,
  zoeiraJackpot: false,
  randomValue: 0.90,
  seed: 0
});
console.log(` 13. Zoeira (random spread)        => low=${zoeiraRandLow.score}, high=${zoeiraRandHigh.score} (diff=${zoeiraRandHigh.score - zoeiraRandLow.score})`);
assert.ok(zoeiraRandLow.score >= 60 && zoeiraRandLow.score <= 99, `Zoeira rand low expected 60..99, got ${zoeiraRandLow.score}`);
assert.ok(zoeiraRandHigh.score >= 60 && zoeiraRandHigh.score <= 99, `Zoeira rand high expected 60..99, got ${zoeiraRandHigh.score}`);
assert.ok(zoeiraRandHigh.score - zoeiraRandLow.score >= 20, `Zoeira spread expected >= 20, got ${zoeiraRandHigh.score - zoeiraRandLow.score}`);

console.log('ALL SCORER TESTS PASSED!');
