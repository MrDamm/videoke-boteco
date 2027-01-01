(function () {
  'use strict';

  var AudioMod = window.VideokeAudio;
  var SFX = window.VideokeSFX;

  var appState = { current: null, queue: [], history: [], classics: [] };
  var serverInfo = { mobileUrl: window.location.origin + '/controle' };
  var engine = new AudioMod.ScoringEngine({ noiseFloorRms: 0.008, sensitivity: 1.0 });
  var mic = new AudioMod.MicManager(engine);

  var ytPlayer = null;
  var ytReady = false;
  var pendingVideoId = null;
  var ytPlaying = false;
  var currentSongId = null;
  var triedVideoIds = new Set();
  var scoreOverlayOpen = false;
  var rouletteTimer = null;
  var countdownTimer = null;
  var countdownRemaining = 0;
  var countdownPaused = false;
  var confettiAnimId = null;
  var lastRevealIsDemo = false;
  var scoreMode = 'zoeira';
  var zoeiraSongsSinceHigh = 0;
  var zoeiraNextHighTarget = 3 + Math.floor(Math.random() * 3);
  var ytPaused = false;
  var overrideDurationSec = 0;

  // Helpers
  function $(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, kind) {
    var box = $('toast-container');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3400);
  }

  async function api(url, opts) {
    opts = opts || {};
    var headers = Object.assign({}, opts.headers || {});
    if (opts.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    var res = await fetch(url, Object.assign({}, opts, { headers: headers }));
    var data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  function renderQrInto(elId, text, cellSize) {
    var el = $(elId);
    if (!el || typeof window.qrcode !== 'function') return;
    try {
      var qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      el.innerHTML = qr.createSvgTag({ cellSize: cellSize || 4, margin: 0, scalable: true });
    } catch (err) {
      el.textContent = 'QR indisponível';
      console.error('QR error:', err);
    }
  }

  function updateQrDisplays(url) {
    $('idle-qr-url').textContent = url;
    $('rail-qr-url').textContent = url.replace(/^https?:\/\//, '');
    $('modal-qr-url').textContent = url;
    renderQrInto('idle-qr-box', url, 4);
    renderQrInto('rail-qr-box', url, 3);
    renderQrInto('modal-qr-box', url, 6);
  }

  function applyServerInfo(info, notifyOn4gReady) {
    if (!info || !info.mobileUrl) return;
    var prevStatus = serverInfo && serverInfo.tunnel ? serverInfo.tunnel.status : 'off';
    serverInfo = info;
    updateQrDisplays(info.mobileUrl);

    var tunnel = info.tunnel || { status: info.isPublic ? 'online' : 'off', publicUrl: info.publicUrl || null, error: null };
    var isOnline = Boolean(info.isPublic);
    var isStarting = tunnel.status === 'starting';

    ['idle', 'modal'].forEach(function (prefix) {
      var badge = $(prefix + '-qr-badge');
      var sub = $(prefix + '-qr-sub');
      var msg = $(prefix + '-qr-msg');
      if (badge) badge.classList.toggle('hidden', !isOnline);
      if (sub) {
        sub.textContent = isOnline
          ? 'Aponte a câmera no 4G/5G ou qualquer Wi-Fi!'
          : (prefix === 'idle'
            ? 'Aponte a câmera no mesmo Wi-Fi da casa.'
            : 'Conecte o celular no mesmo Wi-Fi e aponte a câmera.');
      }
      if (msg) {
        if (tunnel.error && !isOnline && !isStarting) {
          msg.textContent = tunnel.error;
          msg.classList.remove('hidden');
        } else {
          msg.textContent = '';
          msg.classList.add('hidden');
        }
      }
    });

    var railSub = $('rail-qr-sub');
    if (railSub) {
      railSub.textContent = isOnline ? 'Escaneie no 4G / Wi-Fi' : 'Escaneie no Wi-Fi';
      railSub.classList.toggle('online-4g', isOnline);
    }

    ['btn-tunnel-toggle', 'btn-modal-tunnel-toggle'].forEach(function (btnId) {
      var btn = $(btnId);
      if (!btn) return;
      btn.disabled = isStarting;
      if (isStarting) {
        btn.textContent = 'Abrindo link 4G...';
        btn.className = 'btn btn-ghost btn-sm';
      } else if (isOnline) {
        btn.textContent = 'Desativar 4G (voltar Wi-Fi)';
        btn.className = 'btn btn-ghost btn-sm';
      } else {
        btn.textContent = 'Ativar QR Code 4G';
        btn.className = 'btn btn-emerald btn-sm';
      }
    });

    if (notifyOn4gReady && prevStatus !== 'online' && isOnline) {
      showToast('Link 4G pronto! QR Code da TV atualizado.', 'success');
    }
  }

  async function toggleTunnel() {
    var tunnel = (serverInfo && serverInfo.tunnel) || {};
    var isOnline = Boolean(serverInfo && serverInfo.isPublic);
    var endpoint = isOnline ? '/api/tunnel/stop' : '/api/tunnel/start';
    ['btn-tunnel-toggle', 'btn-modal-tunnel-toggle'].forEach(function (id) {
      var b = $(id);
      if (b) b.disabled = true;
    });
    try {
      var res = await api(endpoint, { method: 'POST' });
      if (res && res.info) {
        applyServerInfo(res.info, false);
        if (endpoint === '/api/tunnel/stop') {
          showToast('Modo 4G desativado — QR Code voltou pro Wi-Fi local.');
        } else if (res.info.tunnel && res.info.tunnel.status === 'starting') {
          showToast('Abrindo link 4G da Cloudflare...');
        }
      }
    } catch (err) {
      showToast(err.message || 'Não foi possível alterar o modo 4G.', 'error');
      applyServerInfo(serverInfo, false);
    }
  }

  async function copyMobileUrl() {
    var url = (serverInfo && serverInfo.mobileUrl) || (window.location.origin + '/controle');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('Link copiado! Só colar no WhatsApp.', 'success');
    } catch (_) {
      showToast('Copie o link manualmente: ' + url);
    }
  }

  // YouTube IFrame API
  function ensureYouTubeApi() {
    if (window.YT && window.YT.Player) {
      createPlayerIfNeeded();
      return;
    }
    if (document.getElementById('yt-iframe-api-script')) return;
    var s = document.createElement('script');
    s.id = 'yt-iframe-api-script';
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  }

  window.onYouTubeIframeAPIReady = function () {
    createPlayerIfNeeded();
  };

  function createPlayerIfNeeded() {
    if (ytPlayer || !window.YT || !window.YT.Player) return;
    var startId = pendingVideoId || (appState.current ? appState.current.videoId : '');
    if (!startId) return;

    ytPlayer = new window.YT.Player('yt-player', {
      videoId: startId,
      playerVars: {
        autoplay: 1,
        rel: 0,
        modestbranding: 1,
        iv_load_policy: 3,
        playsinline: 1,
        origin: window.location.origin
      },
      events: {
        onReady: function () {
          ytReady = true;
          if (pendingVideoId && pendingVideoId !== startId) {
            ytPlayer.loadVideoById(pendingVideoId);
          } else {
            try { ytPlayer.playVideo(); } catch (_) {}
          }
          pendingVideoId = null;
        },
        onStateChange: function (e) {
          if (e.data === window.YT.PlayerState.PLAYING) {
            ytPlaying = true;
            ytPaused = false;
            $('player-error').classList.add('hidden');
          } else if (e.data === window.YT.PlayerState.PAUSED) {
            ytPlaying = false;
            ytPaused = true;
          } else if (e.data === window.YT.PlayerState.BUFFERING) {
            ytPlaying = false;
          } else if (e.data === window.YT.PlayerState.ENDED) {
            ytPlaying = false;
            ytPaused = false;
            if (appState.current && !scoreOverlayOpen) {
              finishAndRevealScore(false);
            }
          }
          updateVideoTimer();
        },
        onError: function (e) {
          ytPlaying = false;
          ytPaused = false;
          var code = e && e.data;
          var msg = 'O vídeo retornou erro ' + code + '. Alguns canais bloqueiam reprodução fora do YouTube.';
          if (code === 101 || code === 150 || code === 153) {
            msg = 'Esse vídeo bloqueou reprodução incorporada (código ' + code + '). Clique abaixo para carregar outra versão karaokê.';
          } else if (code === 100) {
            msg = 'Vídeo removido ou privado no YouTube.';
          }
          $('player-error-msg').textContent = msg;
          $('player-error').classList.remove('hidden');
          updateVideoTimer();
        }
      }
    });
  }

  function parseDurationToSec(str) {
    if (!str || typeof str !== 'string') return 0;
    var parts = str.trim().split(':').map(Number);
    if (!parts.length || parts.some(function (n) { return !isFinite(n) || n < 0; })) return 0;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  }

  function formatClock(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var r = s % 60;
    if (h > 0) {
      return h + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function updateVideoTimer() {
    var box = $('stage-timer');
    if (!box) return;
    var errEl = $('player-error');
    var hasError = errEl && !errEl.classList.contains('hidden');
    if (!appState.current || scoreOverlayOpen || hasError) {
      box.classList.add('hidden');
      return;
    }

    box.classList.remove('hidden');
    var curSec = 0;
    var durSec = 0;
    if (ytPlayer && ytReady) {
      try {
        var ct = Number(ytPlayer.getCurrentTime());
        var dt = Number(ytPlayer.getDuration());
        if (isFinite(ct) && ct > 0) curSec = ct;
        if (isFinite(dt) && dt > 0) durSec = dt;
      } catch (_) {}
    }
    if (durSec <= 0) {
      durSec = overrideDurationSec || parseDurationToSec(appState.current.duration);
    }

    var lblEl = $('stage-timer-label');
    var remEl = $('stage-timer-rem');
    var subEl = $('stage-timer-sub');
    var fillEl = $('stage-timer-fill');

    box.classList.toggle('paused', ytPaused);

    if (durSec > 0) {
      curSec = Math.max(0, Math.min(durSec, curSec));
      var remSec = Math.max(0, Math.round(durSec - curSec));
      var pct = Math.min(100, Math.max(0, (curSec / durSec) * 100));
      var isEnding = remSec <= 30 && curSec > 5;
      box.classList.toggle('ending', isEnding);
      if (lblEl) lblEl.textContent = ytPaused ? 'PAUSADO' : (isEnding ? 'FINAL' : 'FALTA');
      if (remEl) remEl.textContent = formatClock(remSec);
      if (subEl) subEl.textContent = formatClock(curSec) + ' / ' + formatClock(durSec);
      if (fillEl) fillEl.style.width = pct.toFixed(1) + '%';
    } else {
      box.classList.remove('ending');
      if (lblEl) lblEl.textContent = ytPaused ? 'PAUSADO' : 'FALTA';
      if (remEl) remEl.textContent = '--:--';
      if (subEl) subEl.textContent = 'Carregando...';
      if (fillEl) fillEl.style.width = '0%';
    }
  }

  setInterval(updateVideoTimer, 250);

  function loadVideo(videoId) {
    ytPaused = false;
    $('player-error').classList.add('hidden');
    $('stage-idle').classList.add('hidden');
    $('yt-player-wrap').classList.remove('hidden');
    triedVideoIds.add(videoId);
    updateVideoTimer();

    if (ytPlayer && ytReady) {
      try {
        ytPlayer.loadVideoById(videoId);
      } catch (_) {}
    } else {
      pendingVideoId = videoId;
      ensureYouTubeApi();
    }
  }

  function stopVideo() {
    ytPlaying = false;
    ytPaused = false;
    overrideDurationSec = 0;
    $('player-error').classList.add('hidden');
    $('yt-player-wrap').classList.add('hidden');
    $('stage-idle').classList.remove('hidden');
    updateVideoTimer();
    if (ytPlayer && ytReady) {
      try { ytPlayer.stopVideo(); } catch (_) {}
    }
  }

  // Rendering State
  function renderState() {
    var cur = appState.current;
    var hasCur = Boolean(cur);

    $('tab-queue-count').textContent = String(appState.queue.length);
    $('btn-finish-score').disabled = !hasCur;
    $('btn-replay').disabled = !hasCur;
    $('btn-skip').disabled = !hasCur && appState.queue.length === 0;

    if (cur) {
      $('hud-singer').textContent = 'Cantando: ' + cur.singer + (cur.code ? ' • Código ' + cur.code : '');
      $('hud-title').textContent = cur.title;

      if (cur.id !== currentSongId) {
        currentSongId = cur.id;
        overrideDurationSec = 0;
        triedVideoIds = new Set();
        engine.reset();
        if (scoreOverlayOpen) closeScoreOverlay();
        loadVideo(cur.videoId);
      }
    } else {
      currentSongId = null;
      $('hud-singer').textContent = 'Palco livre';
      $('hud-title').textContent = 'Escolha uma música ou peça pelo QR Code';
      stopVideo();
    }

    renderQueue();
    renderClassics();
    renderRanking();
  }

  function renderQueue() {
    var el = $('queue-list');
    if (!appState.queue.length) {
      el.innerHTML = '<div class="empty-state">Fila vazia.<br/>Busque uma música ou escaneie o QR Code no celular!</div>';
      return;
    }
    el.innerHTML = appState.queue.map(function (item, i) {
      return (
        '<div class="song-row">' +
          '<div class="queue-index">' + (i + 1) + '</div>' +
          '<div class="song-info">' +
            '<div class="song-title" title="' + esc(item.title) + '">' + esc(item.title) + '</div>' +
            '<div class="song-meta">' + esc(item.singer) + (item.duration ? ' • ' + esc(item.duration) : '') + '</div>' +
          '</div>' +
          '<div class="queue-actions">' +
            '<button class="btn btn-ghost btn-icon" style="width:28px;height:28px;" type="button" data-qplay="' + esc(item.id) + '" title="Tocar agora">▶</button>' +
            (i > 0 ? '<button class="btn btn-ghost btn-icon" style="width:28px;height:28px;" type="button" data-qup="' + esc(item.id) + '" title="Subir na fila">↑</button>' : '') +
            '<button class="btn btn-ghost btn-icon" style="width:28px;height:28px;" type="button" data-qdel="' + esc(item.id) + '" title="Remover">✕</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderClassics() {
    var el = $('rail-classics-list');
    if (!appState.classics.length) {
      el.innerHTML = '<div class="empty-state">Nenhum código salvo.</div>';
      return;
    }
    el.innerHTML = appState.classics.map(function (c) {
      return (
        '<div class="song-row">' +
          '<span class="song-code">' + esc(c.code) + '</span>' +
          '<div class="song-info">' +
            '<div class="song-title">' + esc(c.title) + '</div>' +
            '<div class="song-meta">' + esc(c.artist) + '</div>' +
          '</div>' +
          '<button class="btn btn-gold btn-sm" type="button" data-cadd="' + esc(c.code) + '">+ Pedir</button>' +
        '</div>'
      );
    }).join('');
  }

  function getSortedHall() {
    return appState.history.slice().sort(function (a, b) {
      return b.score - a.score || b.timestamp - a.timestamp;
    });
  }

  function renderRanking() {
    var el = $('ranking-list');
    var sorted = getSortedHall();
    if (!sorted.length) {
      el.innerHTML = '<div class="empty-state">Nenhuma nota ainda hoje.<br/>Cante a primeira pra inaugurar o Hall da Fama!</div>';
      return;
    }
    el.innerHTML = sorted.map(function (h, i) {
      var posCls = i === 0 ? ' top1' : i === 1 ? ' top2' : i === 2 ? ' top3' : '';
      return (
        '<div class="rank-row">' +
          '<div class="rank-pos' + posCls + '">' + (i + 1) + '</div>' +
          '<div class="song-info">' +
            '<div class="song-title">' + esc(h.singer) + '</div>' +
            '<div class="song-meta" title="' + esc(h.title) + '">' + esc(h.title) + '</div>' +
          '</div>' +
          '<div class="rank-score">' + esc(h.score) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  // Search
  async function performSearch(query, karaoke, targetEl, singerName) {
    if (!query.trim()) return;
    targetEl.classList.remove('hidden');
    targetEl.innerHTML = '<div class="empty-state" style="padding:14px;">Buscando no YouTube...</div>';
    try {
      var data = await api('/api/search?q=' + encodeURIComponent(query.trim()) + '&karaoke=' + (karaoke ? '1' : '0'));
      if (!data.results || !data.results.length) {
        targetEl.innerHTML = '<div class="empty-state" style="padding:14px;">Nenhum resultado encontrado.</div>';
        return;
      }
      targetEl.innerHTML = data.results.map(function (r, idx) {
        return (
          '<div class="song-row">' +
            '<img class="song-thumb" src="' + esc(r.thumbnail) + '" alt="" loading="lazy" />' +
            '<div class="song-info">' +
              '<div class="song-title" title="' + esc(r.title) + '">' + (r.code ? '<span class="song-code" style="margin-right:4px;">' + esc(r.code) + '</span>' : '') + esc(r.title) + '</div>' +
              '<div class="song-meta">' + esc(r.channel) + (r.duration ? ' • ' + esc(r.duration) : '') + '</div>' +
            '</div>' +
            '<button class="btn btn-gold btn-sm" type="button" data-res-idx="' + idx + '">+ Pedir</button>' +
          '</div>'
        );
      }).join('');

      targetEl.querySelectorAll('[data-res-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var item = data.results[Number(btn.getAttribute('data-res-idx'))];
          queueSong(item, singerName);
        });
      });
    } catch (err) {
      targetEl.innerHTML = '<div class="empty-state" style="padding:14px;color:var(--red);">Erro na busca: ' + esc(err.message) + '</div>';
    }
  }

  async function queueSong(item, customSinger) {
    SFX.unlock();
    var singer = (customSinger || $('rail-singer-input').value || 'Palco Principal').trim();
    try {
      var res = await api('/api/queue', {
        method: 'POST',
        body: JSON.stringify({
          videoId: item.videoId,
          title: item.title,
          channel: item.channel,
          duration: item.duration,
          thumbnail: item.thumbnail,
          code: item.code || null,
          singer: singer
        })
      });
      if (res.startedNow) {
        showToast('Tocando agora: ' + item.title, 'success');
      } else {
        showToast('Adicionada na posição #' + res.position + ' da fila!', 'success');
      }
      SFX.playQueueJoin();
    } catch (err) {
      showToast('Erro ao pedir música: ' + err.message, 'error');
    }
  }

  async function queueClassicByCode(code) {
    var c = appState.classics.find(function (x) { return x.code === code; });
    if (!c) return;
    await queueSong({
      videoId: c.videoId,
      title: c.title + ' — ' + c.artist,
      channel: c.channel,
      duration: c.duration,
      thumbnail: c.thumbnail,
      code: c.code
    });
  }

  // Fallback alternative version on YouTube embed error
  async function tryAlternativeKaraoke() {
    var cur = appState.current;
    if (!cur) return;
    var btn = $('btn-try-alt');
    btn.disabled = true;
    btn.textContent = 'Buscando alternativa...';
    try {
      var cleanTitle = cur.title.replace(/\(.*?\)|\[.*?\]/g, '').trim();
      var data = await api('/api/search?q=' + encodeURIComponent(cleanTitle) + '&karaoke=1');
      var alt = (data.results || []).find(function (r) { return !triedVideoIds.has(r.videoId); });
      if (alt) {
        overrideDurationSec = parseDurationToSec(alt.duration);
        showToast('Carregando outra versão: ' + alt.channel, 'success');
        loadVideo(alt.videoId);
      } else {
        showToast('Não encontrei outra versão disponível.', 'error');
      }
    } catch (err) {
      showToast('Falha ao buscar alternativa: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tentar outra versão karaokê';
    }
  }

  // Confetti
  function launchConfetti(isLegend) {
    var canvas = $('confetti-canvas');
    if (!canvas) return;
    canvas.classList.remove('hidden');
    var c = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    var colors = isLegend
      ? ['#FFD447', '#FF3B6B', '#00D4FF', '#00DC82', '#FFFFFF']
      : ['#FFD447', '#00D4FF', '#00DC82', '#FF5C85'];

    var count = isLegend ? 130 : 75;
    var pieces = [];
    for (var i = 0; i < count; i++) {
      pieces.push({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * canvas.height * 0.4,
        w: 6 + Math.random() * 8,
        h: 5 + Math.random() * 7,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 2.5 + Math.random() * 4.5,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.16,
        color: colors[i % colors.length]
      });
    }

    var start = Date.now();
    if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

    function frame() {
      var elapsed = Date.now() - start;
      c.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(function (p) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.fillStyle = p.color;
        c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        c.restore();
      });
      if (elapsed < 4500) {
        confettiAnimId = requestAnimationFrame(frame);
      } else {
        c.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add('hidden');
      }
    }
    confettiAnimId = requestAnimationFrame(frame);
  }

  function stopConfetti() {
    if (confettiAnimId) {
      cancelAnimationFrame(confettiAnimId);
      confettiAnimId = null;
    }
    var canvas = $('confetti-canvas');
    if (canvas) {
      canvas.classList.add('hidden');
    }
  }

  // Score Reveal Flow
  function buildDemoResult() {
    if (scoreMode === 'zoeira') {
      var zSamples = [66, 74, 82, 88, 95, 99];
      var zScore = zSamples[Math.floor(Math.random() * zSamples.length)];
      var zInfo = AudioMod.classifyZoeiraScore(zScore);
      return {
        mode: 'zoeira',
        score: zScore,
        breakdown: null,
        tier: zInfo.tier,
        label: zInfo.label + ' (Teste)',
        phrase: zInfo.phrase
      };
    }
    var samples = [18, 42, 68, 84, 96];
    var score = samples[Math.floor(Math.random() * samples.length)];
    var info = AudioMod.classifyScore(score);
    var scale = score / 100;
    return {
      mode: 'competitivo',
      score: score,
      breakdown: {
        presence: Math.round(30 * Math.min(1, scale * 1.05)),
        tuning: Math.round(35 * scale),
        melody: Math.round(25 * scale),
        phrasing: Math.round(10 * Math.min(1, scale * 1.1))
      },
      tier: info.tier,
      label: info.label + ' (Teste)',
      phrase: info.phrase
    };
  }

  function renderScoreHall() {
    var el = $('sc-hall-list');
    var top5 = getSortedHall().slice(0, 5);
    if (!top5.length) {
      el.innerHTML = '<div style="font-size:12px;color:var(--text-dim);">Cante pra entrar no placar da noite!</div>';
      return;
    }
    el.innerHTML = top5.map(function (h, i) {
      return (
        '<div class="hall-item">' +
          '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (i + 1) + '. ' + esc(h.singer) + '</span>' +
          '<strong>' + esc(h.score) + '</strong>' +
        '</div>'
      );
    }).join('');
  }

  function finishAndRevealScore(isDemo) {
    if (scoreOverlayOpen) return;
    SFX.unlock();
    lastRevealIsDemo = Boolean(isDemo);
    scoreOverlayOpen = true;
    ytPlaying = false;
    updateVideoTimer();
    if (ytPlayer && ytReady && !isDemo) {
      try { ytPlayer.pauseVideo(); } catch (_) {}
    }

    var isJackpotDue = !isDemo && scoreMode === 'zoeira' && (zoeiraSongsSinceHigh + 1) >= zoeiraNextHighTarget;
    var result = isDemo
      ? buildDemoResult()
      : engine.computeFinalScore({
          mode: scoreMode,
          micActive: mic.active,
          zoeiraJackpot: isJackpotDue
        });
    if (!isDemo && scoreMode === 'zoeira' && result.score > 25) {
      if (result.score >= 93) {
        zoeiraSongsSinceHigh = 0;
        zoeiraNextHighTarget = 3 + Math.floor(Math.random() * 3);
      } else {
        zoeiraSongsSinceHigh++;
      }
    }
    var isZoeira = (result.mode || scoreMode) === 'zoeira';
    var singer = isDemo ? 'Modo Demonstração' : (appState.current ? appState.current.singer : 'Cantor');
    var songTitle = isDemo ? 'Prévia da roleta de notas (não entra no ranking)' : (appState.current ? appState.current.title : 'Música');

    var cardEl = $('sc-card');
    if (cardEl) cardEl.classList.toggle('mode-zoeira', isZoeira);

    $('sc-singer').textContent = singer;
    $('sc-song').textContent = songTitle;
    $('sc-number').className = 'score-number';
    $('sc-number').textContent = '00';
    $('sc-label').textContent = 'Calculando a nota...';
    $('sc-phrase').textContent = 'Rufem os tambores!';

    // Reset bars
    ['presence', 'tuning', 'melody', 'phrasing'].forEach(function (k) {
      $('bd-' + k + '-bar').style.width = '0%';
    });
    $('bd-presence-val').textContent = '0 / 30';
    $('bd-tuning-val').textContent = '0 / 35';
    $('bd-melody-val').textContent = '0 / 25';
    $('bd-phrasing-val').textContent = '0 / 10';

    $('btn-sc-next').textContent = isDemo ? 'Fechar Prévia' : 'Próximo Cantor';
    $('btn-sc-replay').textContent = isDemo ? 'Testar Outro Valor' : 'Cantar de Novo';
    $('btn-sc-pause').classList.toggle('hidden', isDemo);
    renderScoreHall();
    $('score-overlay').classList.remove('hidden');

    // Roulette animation (~2.4s, decelerating ticks)
    clearTimeout(rouletteTimer);
    clearInterval(countdownTimer);
    var totalDuration = 2350;
    var startedAt = Date.now();
    var step = 0;

    function rouletteTick() {
      var elapsed = Date.now() - startedAt;
      var progress = Math.min(1, elapsed / totalDuration);
      if (progress < 1) {
        var fakeNum = isZoeira ? Math.floor(60 + Math.random() * 41) : Math.floor(Math.random() * 101);
        $('sc-number').textContent = String(fakeNum).padStart(2, '0');
        if (step % 2 === 0 || progress > 0.65) {
          SFX.playTick(progress);
        }
        step++;
        var nextDelay = 52 + progress * progress * 175;
        rouletteTimer = setTimeout(rouletteTick, nextDelay);
      } else {
        revealFinalNumber(result, singer, songTitle, isDemo);
      }
    }
    rouletteTick();
  }

  function revealFinalNumber(result, singer, songTitle, isDemo) {
    var numEl = $('sc-number');
    numEl.textContent = String(result.score);
    numEl.className = 'score-number tier-' + result.tier + ' pop';
    setTimeout(function () { numEl.classList.remove('pop'); }, 260);

    $('sc-label').textContent = result.label;
    $('sc-phrase').textContent = result.phrase;

    // Animate breakdown bars only when present (Competitivo mode)
    if (result.breakdown) {
      requestAnimationFrame(function () {
        $('bd-presence-val').textContent = result.breakdown.presence + ' / 30';
        $('bd-presence-bar').style.width = ((result.breakdown.presence / 30) * 100) + '%';
        $('bd-tuning-val').textContent = result.breakdown.tuning + ' / 35';
        $('bd-tuning-bar').style.width = ((result.breakdown.tuning / 35) * 100) + '%';
        $('bd-melody-val').textContent = result.breakdown.melody + ' / 25';
        $('bd-melody-bar').style.width = ((result.breakdown.melody / 25) * 100) + '%';
        $('bd-phrasing-val').textContent = result.breakdown.phrasing + ' / 10';
        $('bd-phrasing-bar').style.width = ((result.breakdown.phrasing / 10) * 100) + '%';
      });
    }

    SFX.playRevealSfx(result.score);
    if (result.score >= 75) {
      launchConfetti(result.score >= 90);
    }

    if (!isDemo) {
      api('/api/score', {
        method: 'POST',
        body: JSON.stringify({
          singer: singer,
          title: songTitle,
          videoId: appState.current ? appState.current.videoId : '',
          score: result.score,
          breakdown: result.breakdown,
          tier: result.tier,
          label: result.label,
          phrase: result.phrase
        })
      }).then(function () {
        renderScoreHall();
      }).catch(function (err) {
        console.error('Erro ao salvar nota:', err);
      });

      startAutoNextCountdown(9);
    }
  }

  function startAutoNextCountdown(seconds) {
    clearInterval(countdownTimer);
    countdownPaused = false;
    countdownRemaining = seconds;
    $('btn-sc-pause').textContent = 'Pausar contagem';
    $('btn-sc-next').textContent = 'Próximo Cantor (' + countdownRemaining + 's)';
    countdownTimer = setInterval(function () {
      if (countdownPaused) return;
      countdownRemaining--;
      if (countdownRemaining <= 0) {
        clearInterval(countdownTimer);
        proceedNextFromScore();
      } else {
        $('btn-sc-next').textContent = 'Próximo Cantor (' + countdownRemaining + 's)';
      }
    }, 1000);
  }

  function closeScoreOverlay() {
    clearTimeout(rouletteTimer);
    clearInterval(countdownTimer);
    stopConfetti();
    scoreOverlayOpen = false;
    $('score-overlay').classList.add('hidden');
    updateVideoTimer();
  }

  async function proceedNextFromScore() {
    var wasDemo = lastRevealIsDemo;
    closeScoreOverlay();
    if (!wasDemo) {
      await api('/api/player/next', { method: 'POST' });
    }
  }

  function replayCurrent() {
    closeScoreOverlay();
    engine.reset();
    ytPaused = false;
    updateVideoTimer();
    if (appState.current && ytPlayer && ytReady) {
      try {
        ytPlayer.seekTo(0, true);
        ytPlayer.playVideo();
      } catch (_) {}
    }
  }

  // Microphone UI & loop
  async function populateMicDevices() {
    var sel = $('mic-device-select');
    var prev = sel.value;
    var devices = await mic.listDevices();
    sel.innerHTML = '<option value="">Padrão do sistema</option>';
    devices.forEach(function (d, i) {
      var opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = d.label || ('Microfone ' + (i + 1));
      sel.appendChild(opt);
    });
    if (prev) sel.value = prev;
  }

  async function connectMic() {
    SFX.unlock();
    var btn = $('btn-connect-mic');
    btn.disabled = true;
    btn.textContent = 'Conectando...';
    try {
      await mic.start({
        deviceId: $('mic-device-select').value,
        mode: mic.mode
      });
      await populateMicDevices();
      $('mic-status-dot').className = 'status-dot on';
      $('mic-status-text').textContent = mic.mode === 'direct' ? 'Mic Direto OK' : 'Mic Ambiente OK';
      $('btn-calibrate-mic').disabled = false;
      $('btn-idle-mic').textContent = 'Microfone Conectado';
      btn.textContent = 'Reconectar Mic';
      showToast('Microfone pronto! Sem retorno nas caixas (zero atraso).', 'success');
    } catch (err) {
      $('mic-status-dot').className = 'status-dot warn';
      $('mic-status-text').textContent = 'Erro no Mic';
      btn.textContent = 'Conectar Microfone';
      showToast('Não foi possível acessar o microfone: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function calibrateMic() {
    var btn = $('btn-calibrate-mic');
    var wrap = $('cal-wrap');
    var bar = $('cal-progress-bar');
    btn.disabled = true;
    wrap.classList.remove('hidden');
    bar.style.width = '0%';
    try {
      var floor = await mic.calibrate(2500, function (p) {
        bar.style.width = Math.round(p * 100) + '%';
      });
      $('modal-noise-floor').textContent = 'Piso: ' + floor.toFixed(3);
      showToast('Silêncio calibrado! Piso: ' + floor.toFixed(3), 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      wrap.classList.add('hidden');
      btn.disabled = false;
    }
  }

  function updateMeterUI(frame, pct) {
    var pctText = Math.round((frame ? frame.levelNorm : 0) * 100) + '%';
    var stateText = 'MIC OFF';
    var fillCls = 'vu-fill';
    if (mic.active && frame) {
      if (frame.isClipping) {
        stateText = 'ESTOURANDO!';
        fillCls = 'vu-fill clip';
      } else if (frame.isSinging) {
        stateText = 'CANTANDO';
        fillCls = 'vu-fill';
      } else {
        stateText = 'AGUARDANDO VOZ';
        fillCls = 'vu-fill quiet';
      }
    }

    var noteTxt = frame && frame.noteName ? frame.noteName : '--';
    var centsTxt = 'cents';
    var centsCls = 'note-cents';
    if (frame && frame.noteName) {
      var c = Math.round(frame.centsSigned);
      centsTxt = (c >= 0 ? '+' : '') + c + 'c';
      centsCls = Math.abs(c) <= 18 ? 'note-cents in-tune' : 'note-cents off';
    }

    ['', 'modal-'].forEach(function (prefix) {
      var fill = $(prefix + 'vu-fill');
      var st = $(prefix + 'vu-state');
      var nn = $(prefix + 'note-name');
      var nc = $(prefix + 'note-cents');
      if (fill) {
        fill.style.width = pctText;
        fill.className = fillCls;
      }
      if (st) st.textContent = stateText;
      if (nn) nn.textContent = noteTxt;
      if (nc) {
        nc.textContent = centsTxt;
        nc.className = centsCls;
      }
    });

    if ($('vu-frames')) {
      $('vu-frames').textContent = scoreMode === 'zoeira'
        ? (mic.active ? 'ATIVO' : '')
        : Math.round(pct * 100) + '% voz';
    }
  }

  setInterval(function () {
    var isScoring = Boolean(appState.current && ytPlaying && !scoreOverlayOpen);
    var frame = mic.readFrame(isScoring, 0.05);
    var vocalPct = engine.totalFrames > 0 ? engine.voicedFrames / engine.totalFrames : 0;
    updateMeterUI(frame, vocalPct);
  }, 50);

  // Cinema Mode
  function toggleCinema(forceState) {
    var app = $('tv-app');
    var next = typeof forceState === 'boolean' ? forceState : !app.classList.contains('cinema-mode');
    app.classList.toggle('cinema-mode', next);
    $('btn-exit-cinema').classList.toggle('hidden', !next);
  }

  // Event Binding
  function bindEvents() {
    // Tabs
    document.querySelectorAll('.rail-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        var name = tab.getAttribute('data-tab');
        document.querySelectorAll('.rail-tab').forEach(function (t) { t.classList.toggle('active', t === tab); });
        document.querySelectorAll('.rail-pane').forEach(function (p) { p.classList.toggle('active', p.id === 'pane-' + name); });
      });
    });

    // Queue delegates
    $('queue-list').addEventListener('click', async function (e) {
      var btnPlay = e.target.closest('[data-qplay]');
      var btnUp = e.target.closest('[data-qup]');
      var btnDel = e.target.closest('[data-qdel]');
      if (btnPlay) {
        await api('/api/queue/' + btnPlay.getAttribute('data-qplay') + '/play-now', { method: 'POST' });
      } else if (btnUp) {
        await api('/api/queue/' + btnUp.getAttribute('data-qup') + '/up', { method: 'POST' });
      } else if (btnDel) {
        await api('/api/queue/' + btnDel.getAttribute('data-qdel'), { method: 'DELETE' });
      }
    });

    // Classics delegates
    $('rail-classics-list').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cadd]');
      if (btn) queueClassicByCode(btn.getAttribute('data-cadd'));
    });

    document.querySelectorAll('[data-code]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        queueClassicByCode(chip.getAttribute('data-code'));
      });
    });

    // Searches
    $('idle-search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      performSearch($('idle-search-input').value, true, $('idle-search-results'));
    });

    $('rail-search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      performSearch($('rail-search-input').value, $('rail-karaoke-toggle').checked, $('rail-search-results'));
    });

    // Clear history
    $('btn-clear-history').addEventListener('click', async function () {
      if (!appState.history.length) return;
      await api('/api/history/clear', { method: 'POST' });
      showToast('Ranking zerado para uma nova noite!', 'success');
    });

    // HUD buttons
    $('btn-finish-score').addEventListener('click', function () {
      if (appState.current) finishAndRevealScore(false);
    });
    $('btn-replay').addEventListener('click', replayCurrent);
    $('btn-skip').addEventListener('click', async function () {
      await api('/api/player/next', { method: 'POST' });
    });
    $('btn-try-alt').addEventListener('click', tryAlternativeKaraoke);
    $('btn-err-skip').addEventListener('click', async function () {
      await api('/api/player/next', { method: 'POST' });
    });

    // Cinema & SFX
    $('btn-cinema').addEventListener('click', function () { toggleCinema(); });
    $('btn-exit-cinema').addEventListener('click', function () { toggleCinema(false); });
    $('btn-sfx-toggle').addEventListener('click', function () {
      var next = !SFX.isMuted();
      SFX.setMuted(next);
      $('icon-sfx-on').classList.toggle('hidden', next);
      $('icon-sfx-off').classList.toggle('hidden', !next);
      showToast(next ? 'Efeitos sonoros silenciados' : 'Efeitos sonoros ativados');
    });

    // Modals
    $('btn-mic-modal').addEventListener('click', function () {
      $('mic-modal').classList.remove('hidden');
      populateMicDevices();
    });
    $('btn-idle-mic').addEventListener('click', function () {
      $('mic-modal').classList.remove('hidden');
      populateMicDevices();
    });
    $('btn-close-mic-modal').addEventListener('click', function () {
      $('mic-modal').classList.add('hidden');
    });
    $('mic-modal').addEventListener('click', function (e) {
      if (e.target === $('mic-modal')) $('mic-modal').classList.add('hidden');
    });

    $('mode-direct').addEventListener('click', function () {
      mic.mode = 'direct';
      $('mode-direct').classList.add('active');
      $('mode-ambient').classList.remove('active');
    });
    $('mode-ambient').addEventListener('click', function () {
      mic.mode = 'ambient';
      $('mode-ambient').classList.add('active');
      $('mode-direct').classList.remove('active');
    });

    $('mic-sensitivity').addEventListener('input', function () {
      var val = Number($('mic-sensitivity').value);
      engine.setSensitivity(val);
      $('mic-sens-value').textContent = val.toFixed(1) + 'x';
    });

    $('btn-connect-mic').addEventListener('click', connectMic);
    $('btn-calibrate-mic').addEventListener('click', calibrateMic);

    $('btn-idle-demo-score').addEventListener('click', function () {
      finishAndRevealScore(true);
    });
    $('btn-test-score-modal').addEventListener('click', function () {
      $('mic-modal').classList.add('hidden');
      finishAndRevealScore(true);
    });

    // QR Modal
    ['idle-qr-box', 'rail-qr-box'].forEach(function (id) {
      $(id).addEventListener('click', function () {
        $('qr-modal').classList.remove('hidden');
      });
    });
    $('btn-close-qr-modal').addEventListener('click', function () {
      $('qr-modal').classList.add('hidden');
    });
    $('qr-modal').addEventListener('click', function (e) {
      if (e.target === $('qr-modal')) $('qr-modal').classList.add('hidden');
    });

    // Score overlay actions
    $('btn-sc-next').addEventListener('click', proceedNextFromScore);
    $('btn-sc-replay').addEventListener('click', function () {
      if (lastRevealIsDemo) {
        closeScoreOverlay();
        finishAndRevealScore(true);
      } else {
        replayCurrent();
      }
    });
    $('btn-sc-pause').addEventListener('click', function () {
      countdownPaused = !countdownPaused;
      $('btn-sc-pause').textContent = countdownPaused ? 'Retomar contagem' : 'Pausar contagem';
    });

    // Keyboard shortcuts (ignored while typing)
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        $('mic-modal').classList.add('hidden');
        $('qr-modal').classList.add('hidden');
        $('startup-mode-modal').classList.add('hidden');
        if (scoreOverlayOpen) closeScoreOverlay();
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleCinema();
      } else if (e.key === 'n' || e.key === 'N') {
        api('/api/player/next', { method: 'POST' }).catch(function () {});
      } else if (e.key === 'e' || e.key === 'E') {
        if (appState.current && !scoreOverlayOpen) finishAndRevealScore(false);
      } else if (e.key === ' ' && ytPlayer && ytReady && !scoreOverlayOpen) {
        e.preventDefault();
        var st = ytPlayer.getPlayerState();
        if (st === window.YT.PlayerState.PLAYING) ytPlayer.pauseVideo();
        else ytPlayer.playVideo();
      }
    });
  }

  // SSE Connection
  function connectEvents() {
    var es = new EventSource('/api/events');
    es.addEventListener('state', function (ev) {
      try {
        appState = JSON.parse(ev.data);
        if (appState.scoreMode && appState.scoreMode !== scoreMode) {
          applyScoreMode(appState.scoreMode, false);
        }
        renderState();
      } catch (_) {}
    });
    es.addEventListener('info', function (ev) {
      try {
        applyServerInfo(JSON.parse(ev.data), true);
      } catch (_) {}
    });
    es.addEventListener('action', function (ev) {
      try {
        var data = JSON.parse(ev.data);
        if (data.type === 'replay') {
          replayCurrent();
        } else if (data.type === 'finish') {
          if (appState.current && !scoreOverlayOpen) finishAndRevealScore(false);
        } else if (data.type === 'queue_added' && data.item && !data.startedNow) {
          showToast(data.item.singer + ' pediu: ' + data.item.title, 'success');
          SFX.playQueueJoin();
        }
      } catch (_) {}
    });
    es.onerror = function () {
      // Browser auto-reconnects SSE
    };
  }

  // Score Mode Switcher (Boteco Zoeira vs Competitivo)
  function applyScoreMode(mode, persistServer) {
    scoreMode = mode === 'competitivo' ? 'competitivo' : 'zoeira';
    var isZoeira = scoreMode === 'zoeira';
    document.body.classList.toggle('mode-zoeira', isZoeira);
    document.body.classList.toggle('mode-competitivo', !isZoeira);

    var lbl = $('score-mode-label');
    if (lbl) lbl.textContent = isZoeira ? 'Modo: Zoeira' : 'Modo: Competitivo';
    var sub = $('brand-sub');
    if (sub) sub.textContent = isZoeira
      ? 'Camargo & Maki • Boteco Zoeira'
      : 'Camargo & Maki • Competitivo 0–100';

    var pickZ = $('pick-mode-zoeira');
    var pickC = $('pick-mode-competitivo');
    if (pickZ) pickZ.classList.toggle('selected', isZoeira);
    if (pickC) pickC.classList.toggle('selected', !isZoeira);

    try { localStorage.setItem('cmaki_score_mode', scoreMode); } catch (_) {}

    if (persistServer) {
      api('/api/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: scoreMode })
      }).catch(function () {});
    }
  }

  // Theme Switcher
  var THEMES = [
    { id: 'noite', label: 'Noite' },
    { id: 'tropical', label: 'Tropical' },
    { id: 'show', label: 'Show' }
  ];
  var currentThemeIdx = 0;

  function applyTheme(themeId, persist) {
    var idx = THEMES.findIndex(function (t) { return t.id === themeId; });
    if (idx === -1) idx = 0;
    currentThemeIdx = idx;
    var t = THEMES[idx];
    if (t.id === 'noite') {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = t.id;
    }
    var lbl = $('theme-label');
    if (lbl) lbl.textContent = 'Tema: ' + t.label;
    if (persist) {
      try { localStorage.setItem('cmaki_theme', t.id); } catch (_) {}
    }
  }

  async function init() {
    try {
      applyTheme(localStorage.getItem('cmaki_theme') || 'noite', false);
    } catch (_) {
      applyTheme('noite', false);
    }
    try {
      applyScoreMode(localStorage.getItem('cmaki_score_mode') || 'zoeira', false);
    } catch (_) {
      applyScoreMode('zoeira', false);
    }

    var themeBtn = $('btn-theme');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var next = THEMES[(currentThemeIdx + 1) % THEMES.length];
        applyTheme(next.id, true);
        showToast('Tema: ' + next.label);
      });
    }

    var modeBtn = $('btn-score-mode');
    var modeModal = $('startup-mode-modal');
    if (modeBtn && modeModal) {
      modeBtn.addEventListener('click', function () {
        modeModal.classList.remove('hidden');
      });
    }
    if (modeModal) {
      modeModal.querySelectorAll('[data-pick-mode]').forEach(function (card) {
        card.addEventListener('click', function () {
          SFX.unlock();
          var picked = card.getAttribute('data-pick-mode');
          applyScoreMode(picked, true);
          try { sessionStorage.setItem('cmaki_mode_chosen', '1'); } catch (_) {}
          modeModal.classList.add('hidden');
          showToast(
            picked === 'zoeira'
              ? 'Modo Boteco Zoeira ativado! Só diversão!'
              : 'Modo Competitivo ativado! Afinação na veia!',
            'success'
          );
        });
      });
      modeModal.addEventListener('click', function (e) {
        if (e.target === modeModal && sessionStorage.getItem('cmaki_mode_chosen')) {
          modeModal.classList.add('hidden');
        }
      });
      try {
        if (!sessionStorage.getItem('cmaki_mode_chosen')) {
          modeModal.classList.remove('hidden');
        }
      } catch (_) {
        modeModal.classList.remove('hidden');
      }
    }

    ['btn-tunnel-toggle', 'btn-modal-tunnel-toggle'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', toggleTunnel);
    });
    ['btn-copy-qr-url', 'btn-modal-copy-url'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', copyMobileUrl);
    });

    bindEvents();
    try {
      var info = await api('/api/info');
      applyServerInfo(info, false);
    } catch (_) {
      updateQrDisplays(window.location.origin + '/controle');
    }
    try {
      appState = await api('/api/state');
      if (appState.scoreMode) applyScoreMode(appState.scoreMode, false);
      renderState();
    } catch (_) {}
    connectEvents();
  }

  init();
})();
