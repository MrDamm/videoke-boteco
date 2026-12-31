(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VideokeAudio = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function midiToNoteName(midiRounded) {
    var idx = ((midiRounded % 12) + 12) % 12;
    var octave = Math.floor(midiRounded / 12) - 1;
    return NOTE_NAMES[idx] + octave;
  }

  /**
   * YIN pitch detector (difference function + CMNDF + parabolic interpolation).
   * Returns { freq, clarity } or null when unvoiced / out of range.
   */
  function detectPitchYIN(buffer, sampleRate, minFreq, maxFreq) {
    if (!buffer || !buffer.length || !sampleRate) return null;
    minFreq = minFreq || 75;
    maxFreq = maxFreq || 1050;

    var minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
    var maxLag = Math.min(Math.floor(buffer.length / 2) - 1, Math.floor(sampleRate / minFreq));
    if (maxLag <= minLag + 2) return null;

    var windowSize = Math.min(1024, buffer.length - maxLag - 1);
    if (windowSize < 128) return null;

    var diff = new Float32Array(maxLag + 1);
    var cmndf = new Float32Array(maxLag + 1);
    cmndf[0] = 1;

    var runningSum = 0;
    for (var tau = 1; tau <= maxLag; tau++) {
      var sum = 0;
      for (var i = 0; i < windowSize; i++) {
        var delta = buffer[i] - buffer[i + tau];
        sum += delta * delta;
      }
      diff[tau] = sum;
      runningSum += sum;
      cmndf[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
    }

    var threshold = 0.20;
    var tauEstimate = -1;
    for (var t = minLag; t <= maxLag; t++) {
      if (cmndf[t] < threshold) {
        while (t + 1 <= maxLag && cmndf[t + 1] < cmndf[t]) {
          t++;
        }
        tauEstimate = t;
        break;
      }
    }

    if (tauEstimate === -1) {
      // Fallback: accept the best periodic dip only if clearly periodic
      var bestTau = minLag;
      var bestVal = cmndf[minLag];
      for (var k = minLag + 1; k <= maxLag; k++) {
        if (cmndf[k] < bestVal) {
          bestVal = cmndf[k];
          bestTau = k;
        }
      }
      if (bestVal < 0.35) {
        tauEstimate = bestTau;
      } else {
        return null;
      }
    }

    var betterTau = tauEstimate;
    if (tauEstimate > 1 && tauEstimate < maxLag) {
      var s0 = cmndf[tauEstimate - 1];
      var s1 = cmndf[tauEstimate];
      var s2 = cmndf[tauEstimate + 1];
      var denom = 2 * (s0 - 2 * s1 + s2);
      if (Math.abs(denom) > 1e-12) {
        var shift = (s0 - s2) / denom;
        if (shift > -1 && shift < 1) {
          betterTau = tauEstimate + shift;
        }
      }
    }

    var freq = sampleRate / betterTau;
    if (!isFinite(freq) || freq < minFreq || freq > maxFreq) return null;

    var clarity = clamp(1 - cmndf[tauEstimate], 0, 1);
    return { freq: freq, clarity: clarity };
  }

  var TIER_PHRASES = {
    desastre: [
      'O microfone pediu aviso prévio.',
      'A JBL chorou lágrimas de áudio puro.',
      'Pelo menos teve coragem de subir no palco!',
      'Os vizinhos ligaram pedindo silêncio de volta.',
      'Bebe mais uma que na próxima talvez melhore.'
    ],
    coragem: [
      'Tem potencial… só tá bem escondido.',
      'A intenção foi linda, o tom foi passear.',
      'O importante é a alegria do churrasco!',
      'Garçom, desce uma rodada pra aliviar a plateia.',
      'Faltou pouco… tipo uns dois semitons e meio.'
    ],
    churrasco: [
      'Mandou bem demais! Já pode ficar no palco.',
      'Clássico de churrasco de domingo, aprovado!',
      'A mesa inteira cantou junto no refrão!',
      'Soltou a voz sem medo — respeito total!',
      'Nota honesta de boteco raiz, parabéns!'
    ],
    show: [
      'Aí sim! Fez o boteco inteiro aplaudir de pé!',
      'Afinação firme, presença de palco de artista!',
      'Paga uma pra essa estrela que acabou de nascer!',
      'Deu aula! O próximo cantor tá tremendo agora.',
      'Isso foi show de verdade, bis imediato!'
    ],
    lenda: [
      'LENDA DO CAMAKI! Chama o empresário agora!',
      'Impecável! Até o garçom parou de servir pra ouvir!',
      'Nota absurda! Dono do microfone da noite!',
      'Perfeição pura — merece troféu e rodada grátis!',
      'Espetáculo histórico! Ninguém bate essa hoje!'
    ]
  };

  function classifyScore(score, seed) {
    var s = Math.round(clamp(Number(score) || 0, 0, 100));
    var tier;
    var label;
    if (s <= 25) {
      tier = 'desastre';
      label = 'Silêncio Constrangedor';
    } else if (s <= 49) {
      tier = 'coragem';
      label = 'Valeu a Coragem';
    } else if (s <= 74) {
      tier = 'churrasco';
      label = 'Rei do Churrasco';
    } else if (s <= 89) {
      tier = 'show';
      label = 'Show de Boteco';
    } else {
      tier = 'lenda';
      label = 'Lenda do Camaki';
    }
    var list = TIER_PHRASES[tier];
    var idx = typeof seed === 'number'
      ? Math.abs(Math.floor(seed)) % list.length
      : Math.floor(Math.random() * list.length);
    return { tier: tier, label: label, phrase: list[idx] };
  }

  var ZOEIRA_PHRASES = {
    silencio: [
      'Eita, o microfone tirou folga nessa música?',
      'Silêncio estratégico — na próxima solta o gogó!',
      'Esqueceram de passar o microfone pro cantor!'
    ],
    animado: [
      'Soltou o gogó com estilo! A mesa inteira curtiu!',
      'Clássico de respeito — já merece bis!',
      'Vibe lá em cima, o Karaokê Camaki aprovou!',
      'Mandou super bem, energia 100%!'
    ],
    show: [
      'Arrasou! O pessoal inteiro aplaudiu de pé!',
      'Presença de palco de artista, mandou muito!',
      'Showzaço! A galera cantou junto do começo ao fim!',
      'Paga uma pra essa estrela que acabou de brilhar!'
    ],
    lenda: [
      'LENDA DO CAMAKI! Troféu da noite garantido!',
      'Espetáculo! Chama o empresário que nasceu uma estrela!',
      'Nota máxima de respeito — dono do palco hoje!',
      'Simplesmente inesquecível, bis obrigatório!'
    ]
  };

  function classifyZoeiraScore(score, seed) {
    var s = Math.round(clamp(Number(score) || 0, 0, 100));
    var tier;
    var label;
    var list;
    if (s <= 25) {
      tier = 'desastre';
      label = 'Mic de Folga';
      list = ZOEIRA_PHRASES.silencio;
    } else if (s <= 74) {
      tier = 'churrasco';
      label = 'Aprovado pela Mesa';
      list = ZOEIRA_PHRASES.animado;
    } else if (s <= 89) {
      tier = 'show';
      label = 'Show do Camaki';
      list = ZOEIRA_PHRASES.show;
    } else {
      tier = 'lenda';
      label = 'Lenda do Camaki';
      list = ZOEIRA_PHRASES.lenda;
    }
    var idx = typeof seed === 'number'
      ? Math.abs(Math.floor(seed)) % list.length
      : Math.floor(Math.random() * list.length);
    return { tier: tier, label: label, phrase: list[idx] };
  }

  function ScoringEngine(options) {
    options = options || {};
    this.noiseFloorRms = typeof options.noiseFloorRms === 'number' ? options.noiseFloorRms : 0.008;
    this.sensitivity = typeof options.sensitivity === 'number' ? clamp(options.sensitivity, 0.4, 2.5) : 1.0;
    this.reset();
  }

  ScoringEngine.prototype.setNoiseFloor = function (rms) {
    this.noiseFloorRms = clamp(Number(rms) || 0.004, 0.001, 0.15);
  };

  ScoringEngine.prototype.setSensitivity = function (sens) {
    this.sensitivity = clamp(Number(sens) || 1.0, 0.4, 2.5);
  };

  ScoringEngine.prototype.getVoiceThreshold = function () {
    return Math.max(0.010, this.noiseFloorRms * 2.4) / this.sensitivity;
  };

  ScoringEngine.prototype.reset = function () {
    this.totalFrames = 0;
    this.totalSec = 0;
    this.voicedFrames = 0;
    this.unvoicedLoudFrames = 0;
    this.clippingFrames = 0;
    this.centsSum = 0;
    this.claritySum = 0;
    this.stableFrames = 0;
    this.noteFrameCounts = {};
    this.prevMidi = null;
    this.prevWasVoiced = false;
    this.phraseCount = 0;
    this.currentVoicedStreakSec = 0;
    this.currentSilenceStreakSec = 0;
  };

  ScoringEngine.prototype.processFrame = function (float32Buffer, sampleRate, isSongPlaying, frameDurationSec) {
    frameDurationSec = typeof frameDurationSec === 'number' && frameDurationSec > 0 ? frameDurationSec : 0.05;
    var len = float32Buffer ? float32Buffer.length : 0;
    if (!len) {
      return {
        rms: 0,
        peak: 0,
        levelNorm: 0,
        isSinging: false,
        freq: null,
        noteName: null,
        centsSigned: 0,
        clarity: 0,
        isClipping: false
      };
    }

    var sumSq = 0;
    var peak = 0;
    for (var i = 0; i < len; i++) {
      var x = float32Buffer[i];
      var ax = x < 0 ? -x : x;
      if (ax > peak) peak = ax;
      sumSq += x * x;
    }
    var rms = Math.sqrt(sumSq / len);
    var isClipping = peak > 0.96;
    var threshold = this.getVoiceThreshold();
    var isLoud = rms >= threshold;
    var levelNorm = clamp((rms / Math.max(0.08, threshold * 6)), 0, 1);

    var pitch = null;
    var noteName = null;
    var centsSigned = 0;
    var isVoiced = false;

    if (isLoud) {
      pitch = detectPitchYIN(float32Buffer, sampleRate, 75, 1050);
      if (pitch && pitch.clarity >= 0.68) {
        isVoiced = true;
        var midi = 69 + 12 * Math.log2(pitch.freq / 440);
        var nearest = Math.round(midi);
        centsSigned = (midi - nearest) * 100;
        noteName = midiToNoteName(nearest);
      }
    }

    if (isSongPlaying) {
      this.totalFrames++;
      this.totalSec += frameDurationSec;

      if (isLoud) {
        if (isClipping) this.clippingFrames++;

        if (isVoiced) {
          this.voicedFrames++;
          var m = 69 + 12 * Math.log2(pitch.freq / 440);
          var n = Math.round(m);
          var centsOff = Math.abs(m - n) * 100;
          this.centsSum += centsOff;
          this.claritySum += pitch.clarity;
          this.noteFrameCounts[n] = (this.noteFrameCounts[n] || 0) + 1;

          if (this.prevWasVoiced && this.prevMidi !== null && Math.abs(m - this.prevMidi) <= 0.45) {
            this.stableFrames++;
          }
          this.prevMidi = m;
          this.prevWasVoiced = true;

          this.currentVoicedStreakSec += frameDurationSec;
          this.currentSilenceStreakSec = 0;
        } else {
          this.unvoicedLoudFrames++;
          this.prevWasVoiced = false;
          this.prevMidi = null;
          this.currentSilenceStreakSec += frameDurationSec;
          if (this.currentSilenceStreakSec >= 0.30) {
            if (this.currentVoicedStreakSec >= 0.35) {
              this.phraseCount++;
            }
            this.currentVoicedStreakSec = 0;
          }
        }
      } else {
        this.prevWasVoiced = false;
        this.prevMidi = null;
        this.currentSilenceStreakSec += frameDurationSec;
        if (this.currentSilenceStreakSec >= 0.30) {
          if (this.currentVoicedStreakSec >= 0.35) {
            this.phraseCount++;
          }
          this.currentVoicedStreakSec = 0;
        }
      }
    }

    return {
      rms: rms,
      peak: peak,
      levelNorm: levelNorm,
      isSinging: isVoiced,
      freq: isVoiced ? pitch.freq : null,
      noteName: noteName,
      centsSigned: centsSigned,
      clarity: isVoiced ? pitch.clarity : 0,
      isClipping: isClipping
    };
  };

  ScoringEngine.prototype.computeFinalScore = function (options) {
    options = options || {};
    var isZoeira = options.mode === 'zoeira';
    var hasDetRand = typeof options.randomValue === 'number';
    var rand = hasDetRand
      ? clamp(options.randomValue, 0, 1)
      : Math.random();
    var rand2 = typeof options.bonusRandomValue === 'number'
      ? clamp(options.bonusRandomValue, 0, 1)
      : (hasDetRand ? rand : Math.random());

    if (isZoeira) {
      var zEmptyStats = {
        totalSec: Number(this.totalSec.toFixed(1)),
        voicedFrames: this.voicedFrames,
        unvoicedLoudFrames: this.unvoicedLoudFrames,
        vocalRatio: this.totalFrames > 0 ? Number((this.voicedFrames / this.totalFrames).toFixed(3)) : 0,
        avgCents: 0,
        avgClarity: 0,
        distinctNotes: 0,
        phrases: 0,
        clipRatio: 0,
        monotonePenalty: false
      };
      var isSilenceWithMic = options.micActive !== false &&
        (this.totalFrames === 0 || (this.voicedFrames < 5 && this.unvoicedLoudFrames < 10));
      var zScore;
      if (isSilenceWithMic) {
        zScore = Math.round(rand * 12);
      } else if (options.zoeiraJackpot === true) {
        if (options.micActive !== false) {
          var jackpotStrict = this.computeFinalScore(Object.assign({}, options, { mode: 'competitivo' }));
          zEmptyStats = jackpotStrict.stats;
        }
        zScore = Math.round(94 + rand * 6);
      } else if (options.micActive === false) {
        zScore = Math.round(64 + rand * 35);
      } else {
        var strictRes = this.computeFinalScore(Object.assign({}, options, { mode: 'competitivo' }));
        zEmptyStats = strictRes.stats;
        if (options.zoeiraJackpot !== false && rand2 >= 0.85) {
          zScore = Math.round(93 + rand * 7);
        } else {
          zScore = Math.round(clamp(58 + strictRes.score * 0.18 + rand * 28, 60, 99));
        }
      }
      var zInfo = classifyZoeiraScore(zScore, options.seed);
      return {
        mode: 'zoeira',
        score: zScore,
        breakdown: null,
        stats: zEmptyStats,
        tier: zInfo.tier,
        label: zInfo.label,
        phrase: zInfo.phrase
      };
    }

    var empty = {
      mode: 'competitivo',
      score: 0,
      breakdown: { presence: 0, tuning: 0, melody: 0, phrasing: 0 },
      stats: {
        totalSec: Number(this.totalSec.toFixed(1)),
        voicedFrames: this.voicedFrames,
        unvoicedLoudFrames: this.unvoicedLoudFrames,
        vocalRatio: 0,
        avgCents: 0,
        avgClarity: 0,
        distinctNotes: 0,
        phrases: 0,
        clipRatio: 0,
        monotonePenalty: false
      }
    };
    if (this.totalFrames === 0 || this.voicedFrames < 5) {
      var zeroInfo = classifyScore(0, options.seed);
      return Object.assign(empty, zeroInfo);
    }

    var vocalRatio = this.voicedFrames / this.totalFrames;
    var presence = 30 * clamp(vocalRatio / 0.40, 0, 1);

    var avgCents = this.centsSum / this.voicedFrames;
    var avgClarity = this.claritySum / this.voicedFrames;
    var tuningAcc = clamp((28 - avgCents) / 22, 0, 1);
    var clarityFac = clamp((avgClarity - 0.65) / 0.27, 0, 1);
    var voicedQuality = clamp(
      (this.voicedFrames / Math.max(1, this.voicedFrames + this.unvoicedLoudFrames)) / 0.65,
      0.25,
      1
    );
    var tuning = 35 * (0.90 * tuningAcc + 0.10 * clarityFac) * voicedQuality;

    var stabilityRatio = this.stableFrames / Math.max(1, this.voicedFrames - 1);
    var stability = 13 * clamp((stabilityRatio - 0.20) / 0.60, 0, 1);

    var distinctNotes = 0;
    var keys = Object.keys(this.noteFrameCounts);
    for (var i = 0; i < keys.length; i++) {
      if (this.noteFrameCounts[keys[i]] >= 3) distinctNotes++;
    }
    var variety = 12 * clamp((distinctNotes - 1) / 7, 0, 1);

    // Anti-monotone cap: holding 1-2 notes steadily should never earn a high bar score
    var monotonePenalty = false;
    if (distinctNotes <= 2 && this.voicedFrames > 35) {
      monotonePenalty = true;
      tuning *= 0.5;
      presence *= 0.62;
      stability *= 0.35;
    }
    var melody = stability + variety;

    var effectivePhrases = this.phraseCount + (this.currentVoicedStreakSec >= 0.35 ? 1 : 0);
    var phrasesPerMin = effectivePhrases / Math.max(0.25, this.totalSec / 60);
    var phraseOvershoot = phrasesPerMin > 30 ? clamp(1 - (phrasesPerMin - 30) / 30, 0.3, 1) : 1;
    var phrasePts = 7 * clamp(phrasesPerMin / 6, 0, 1) * phraseOvershoot;

    var loudTotal = Math.max(1, this.voicedFrames + this.unvoicedLoudFrames);
    var clipRatio = this.clippingFrames / loudTotal;
    var dynPts = 3 * clamp(1 - Math.max(0, clipRatio - 0.05) / 0.35, 0, 1);
    var phrasing = phrasePts + dynPts;

    // Overall pitch realism multiplier so badly out-of-tune singing spans down into 20..50
    var pitchScale = 0.50 + 0.50 * clamp((38 - avgCents) / 22, 0, 1);
    presence *= pitchScale;
    tuning *= pitchScale;
    melody *= pitchScale;
    phrasing *= pitchScale;

    var rawTotal = presence + tuning + melody + phrasing;

    // Participation gate: singing only a tiny fraction keeps score honestly low (0..15)
    var gateScale = 1;
    if (vocalRatio < 0.08) {
      var lin = vocalRatio / 0.08;
      gateScale = lin * lin;
      rawTotal *= gateScale;
      presence *= gateScale;
      tuning *= gateScale;
      melody *= gateScale;
      phrasing *= gateScale;
    }

    var finalScore = Math.round(clamp(rawTotal, 0, 100));
    var info = classifyScore(finalScore, options.seed);

    return {
      score: finalScore,
      breakdown: {
        presence: Math.round(clamp(presence, 0, 30)),
        tuning: Math.round(clamp(tuning, 0, 35)),
        melody: Math.round(clamp(melody, 0, 25)),
        phrasing: Math.round(clamp(phrasing, 0, 10))
      },
      stats: {
        totalSec: Number(this.totalSec.toFixed(1)),
        voicedFrames: this.voicedFrames,
        unvoicedLoudFrames: this.unvoicedLoudFrames,
        vocalRatio: Number(vocalRatio.toFixed(3)),
        avgCents: Number(avgCents.toFixed(1)),
        avgClarity: Number(avgClarity.toFixed(3)),
        distinctNotes: distinctNotes,
        phrases: effectivePhrases,
        clipRatio: Number(clipRatio.toFixed(3)),
        monotonePenalty: monotonePenalty
      },
      tier: info.tier,
      label: info.label,
      phrase: info.phrase
    };
  };

  /**
   * Browser-only Microphone Manager.
   * Captures audio purely for analysis — never routed audibly to speakers.
   */
  function MicManager(engine) {
    this.engine = engine || new ScoringEngine();
    this.audioCtx = null;
    this.stream = null;
    this.source = null;
    this.analyser = null;
    this.buffer = null;
    this.active = false;
    this.deviceId = '';
    this.mode = 'direct'; // 'direct' (Y-cable to Line-In/Mic) | 'ambient' (speaker leak AEC)
    this.sampleRate = 44100;
  }

  MicManager.prototype.listDevices = async function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    var all = await navigator.mediaDevices.enumerateDevices();
    return all.filter(function (d) { return d.kind === 'audioinput'; });
  };

  MicManager.prototype.start = async function (opts) {
    opts = opts || {};
    if (opts.deviceId !== undefined) this.deviceId = opts.deviceId;
    if (opts.mode) this.mode = opts.mode;

    await this.stop();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Navegador sem suporte a captura de microfone.');
    }

    var isAmbient = this.mode === 'ambient';
    var audioConstraints = {
      echoCancellation: isAmbient,
      noiseSuppression: isAmbient,
      autoGainControl: isAmbient
    };
    if (this.deviceId) {
      audioConstraints.deviceId = { exact: this.deviceId };
    }

    var stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    var ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    var source = ctx.createMediaStreamSource(stream);
    var highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 75;
    highPass.Q.value = 0.707;

    var lowPass = ctx.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.frequency.value = 1200;
    lowPass.Q.value = 0.707;

    var analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.0;

    // Silent sink keeps processing active in all browsers without outputting ANY mic audio to speakers
    var silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    source.connect(highPass);
    highPass.connect(lowPass);
    lowPass.connect(analyser);
    analyser.connect(silentGain);
    silentGain.connect(ctx.destination);

    this.audioCtx = ctx;
    this.stream = stream;
    this.source = source;
    this.analyser = analyser;
    this.buffer = new Float32Array(analyser.fftSize);
    this.sampleRate = ctx.sampleRate || 44100;
    this.active = true;

    return { sampleRate: this.sampleRate, mode: this.mode };
  };

  MicManager.prototype.readFrame = function (isSongPlaying, frameDurationSec) {
    if (!this.active || !this.analyser || !this.buffer) {
      return null;
    }
    this.analyser.getFloatTimeDomainData(this.buffer);
    return this.engine.processFrame(this.buffer, this.sampleRate, isSongPlaying, frameDurationSec);
  };

  MicManager.prototype.calibrate = async function (durationMs, onProgress) {
    durationMs = durationMs || 2500;
    if (!this.active || !this.analyser || !this.buffer) {
      throw new Error('Conecte o microfone antes de calibrar.');
    }
    var samples = [];
    var start = Date.now();
    var selfRef = this;

    await new Promise(function (resolve) {
      function tick() {
        var elapsed = Date.now() - start;
        if (selfRef.active && selfRef.analyser) {
          selfRef.analyser.getFloatTimeDomainData(selfRef.buffer);
          var sumSq = 0;
          for (var i = 0; i < selfRef.buffer.length; i++) {
            var x = selfRef.buffer[i];
            sumSq += x * x;
          }
          samples.push(Math.sqrt(sumSq / selfRef.buffer.length));
        }
        if (typeof onProgress === 'function') {
          onProgress(clamp(elapsed / durationMs, 0, 1));
        }
        if (elapsed >= durationMs) {
          resolve();
        } else {
          setTimeout(tick, 50);
        }
      }
      tick();
    });

    if (!samples.length) return this.engine.noiseFloorRms;
    samples.sort(function (a, b) { return a - b; });
    // Use 75th percentile so brief bumps don't ruin ambient floor
    var floor = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.75))];
    this.engine.setNoiseFloor(Math.max(0.003, floor));
    return this.engine.noiseFloorRms;
  };

  MicManager.prototype.stop = async function () {
    this.active = false;
    if (this.stream) {
      try {
        this.stream.getTracks().forEach(function (t) { t.stop(); });
      } catch (_) {}
      this.stream = null;
    }
    if (this.audioCtx) {
      try {
        await this.audioCtx.close();
      } catch (_) {}
      this.audioCtx = null;
    }
    this.source = null;
    this.analyser = null;
    this.buffer = null;
  };

  return {
    detectPitchYIN: detectPitchYIN,
    ScoringEngine: ScoringEngine,
    classifyScore: classifyScore,
    classifyZoeiraScore: classifyZoeiraScore,
    MicManager: MicManager,
    midiToNoteName: midiToNoteName
  };
});
