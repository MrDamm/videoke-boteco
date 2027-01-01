(function () {
  'use strict';

  var appState = { current: null, queue: [], history: [], classics: [] };
  var scoreBannerTimer = null;
  var sseConnected = false;
  var pollTimer = null;

  function $(id) { return document.getElementById(id); }

  function setConnStatus(isOnline, label) {
    var dot = $('mob-conn-dot');
    var txt = $('mob-conn-text');
    if (dot) dot.className = isOnline ? 'status-dot on' : 'status-dot warn';
    if (txt) txt.textContent = label || (isOnline ? 'Conectado' : 'Reconectando...');
  }

  function stopFallbackPoll() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function syncStateViaHttp() {
    try {
      appState = await api('/api/state');
      renderState();
      setConnStatus(true, 'Conectado');
      return true;
    } catch (_) {
      setConnStatus(false, 'Reconectando...');
      return false;
    }
  }

  function startFallbackPoll() {
    if (pollTimer || sseConnected) return;
    pollTimer = setInterval(function () {
      if (sseConnected) {
        stopFallbackPoll();
        return;
      }
      if (document.hidden) return;
      syncStateViaHttp();
    }, 4000);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, kind) {
    var box = $('mob-toast-container');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 3000);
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

  function getSingerName() {
    var val = ($('mob-singer-name').value || '').trim();
    if (val) {
      try { localStorage.setItem('videoke_singer', val); } catch (_) {}
      return val;
    }
    return 'Galera do Sofá';
  }

  function renderState() {
    var cur = appState.current;
    $('mob-queue-count').textContent = String(appState.queue.length);
    var modeLbl = $('mob-mode-label');
    if (modeLbl) {
      modeLbl.textContent = appState.scoreMode === 'competitivo'
        ? 'Modo: Competitivo (0–100)'
        : 'Modo: Boteco Zoeira';
    }

    if (cur) {
      $('mob-np-singer').textContent = 'No palco agora: ' + cur.singer;
      $('mob-np-title').textContent = cur.title;
      $('mob-np-actions').classList.remove('hidden');
    } else {
      $('mob-np-singer').textContent = 'Palco livre';
      $('mob-np-title').textContent = 'Peça a próxima música da noite!';
      $('mob-np-actions').classList.add('hidden');
    }

    renderClassics();
    renderQueue();
    renderRanking();
  }

  function renderClassics() {
    var el = $('mob-classics-list');
    if (!appState.classics.length) {
      el.innerHTML = '<div class="empty-state">Nenhum código salvo ainda.</div>';
      return;
    }
    el.innerHTML = appState.classics.map(function (c) {
      return (
        '<div class="mobile-song-card">' +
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

  function renderQueue() {
    var el = $('mob-queue-list');
    if (!appState.queue.length) {
      el.innerHTML = '<div class="empty-state">Nenhuma música na fila agora.</div>';
      return;
    }
    el.innerHTML = appState.queue.map(function (item, i) {
      return (
        '<div class="mobile-song-card">' +
          '<div class="queue-index">' + (i + 1) + '</div>' +
          '<div class="song-info">' +
            '<div class="song-title">' + esc(item.title) + '</div>' +
            '<div class="song-meta">' + esc(item.singer) + (item.duration ? ' • ' + esc(item.duration) : '') + '</div>' +
          '</div>' +
          '<div class="queue-actions">' +
            (i > 0 ? '<button class="btn btn-ghost btn-icon" style="width:36px;height:36px;" type="button" data-qup="' + esc(item.id) + '" aria-label="Subir">↑</button>' : '') +
            '<button class="btn btn-ghost btn-icon" style="width:36px;height:36px;" type="button" data-qdel="' + esc(item.id) + '" aria-label="Remover">✕</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderRanking() {
    var el = $('mob-ranking-list');
    var sorted = appState.history.slice().sort(function (a, b) {
      return b.score - a.score || b.timestamp - a.timestamp;
    });
    if (!sorted.length) {
      el.innerHTML = '<div class="empty-state">Nenhuma nota saiu ainda. Quebra o gelo!</div>';
      return;
    }
    el.innerHTML = sorted.map(function (h, i) {
      var posCls = i === 0 ? ' top1' : i === 1 ? ' top2' : i === 2 ? ' top3' : '';
      return (
        '<div class="rank-row">' +
          '<div class="rank-pos' + posCls + '">' + (i + 1) + '</div>' +
          '<div class="song-info">' +
            '<div class="song-title">' + esc(h.singer) + '</div>' +
            '<div class="song-meta">' + esc(h.title) + '</div>' +
          '</div>' +
          '<div class="rank-score">' + esc(h.score) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  async function queueItem(item) {
    var singer = getSingerName();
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
        showToast('Tocando agora na TV!', 'success');
      } else {
        showToast('Na fila! Posição #' + res.position, 'success');
      }
      if (!sseConnected) syncStateViaHttp();
    } catch (err) {
      showToast('Erro: ' + err.message, 'error');
    }
  }

  async function doSearch() {
    var q = ($('mob-search-input').value || '').trim();
    if (!q) return;
    var el = $('mob-search-results');
    el.innerHTML = '<div class="empty-state">Buscando no YouTube...</div>';
    try {
      var karaoke = $('mob-karaoke-toggle').checked;
      var data = await api('/api/search?q=' + encodeURIComponent(q) + '&karaoke=' + (karaoke ? '1' : '0'));
      if (!data.results || !data.results.length) {
        el.innerHTML = '<div class="empty-state">Nada encontrado. Tente outro termo.</div>';
        return;
      }
      el.innerHTML = data.results.map(function (r, idx) {
        return (
          '<div class="mobile-song-card">' +
            '<img class="song-thumb" src="' + esc(r.thumbnail) + '" alt="" loading="lazy" />' +
            '<div class="song-info">' +
              '<div class="song-title">' + (r.code ? '<span class="song-code" style="margin-right:4px;">' + esc(r.code) + '</span>' : '') + esc(r.title) + '</div>' +
              '<div class="song-meta">' + esc(r.channel) + (r.duration ? ' • ' + esc(r.duration) : '') + '</div>' +
            '</div>' +
            '<button class="btn btn-gold btn-sm" type="button" data-res-idx="' + idx + '">+ Pedir</button>' +
          '</div>'
        );
      }).join('');

      el.querySelectorAll('[data-res-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          queueItem(data.results[Number(btn.getAttribute('data-res-idx'))]);
          btn.disabled = true;
          btn.textContent = 'Ok!';
          setTimeout(function () {
            btn.disabled = false;
            btn.textContent = '+ Pedir';
          }, 1200);
        });
      });
    } catch (err) {
      el.innerHTML = '<div class="empty-state" style="color:var(--red);">Erro na busca: ' + esc(err.message) + '</div>';
    }
  }

  function showLiveScoreBanner(entry) {
    clearTimeout(scoreBannerTimer);
    $('mob-score-banner-text').textContent = entry.singer + ' — ' + (entry.label || entry.title);
    $('mob-score-banner-val').textContent = String(entry.score);
    $('mob-score-banner').classList.remove('hidden');
    scoreBannerTimer = setTimeout(function () {
      $('mob-score-banner').classList.add('hidden');
    }, 9000);
  }

  function bindEvents() {
    try {
      var saved = localStorage.getItem('videoke_singer');
      if (saved) $('mob-singer-name').value = saved;
    } catch (_) {}

    $('mob-singer-name').addEventListener('change', getSingerName);

    // Bottom tabs
    document.querySelectorAll('.mobile-nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var name = btn.getAttribute('data-mtab');
        document.querySelectorAll('.mobile-nav-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
        document.querySelectorAll('.mobile-pane').forEach(function (p) { p.classList.toggle('active', p.id === 'mpane-' + name); });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    $('mob-search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      doSearch();
    });

    $('mob-btn-finish').addEventListener('click', async function () {
      if (!confirm('Encerrar a música atual e mostrar a nota na TV?')) return;
      try {
        await api('/api/player/finish', { method: 'POST' });
        showToast('Mostrando nota na TV!', 'success');
        if (!sseConnected) syncStateViaHttp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('mob-btn-skip').addEventListener('click', async function () {
      if (!confirm('Pular para a próxima música da fila?')) return;
      try {
        await api('/api/player/next', { method: 'POST' });
        showToast('Pulou para a próxima!', 'success');
        if (!sseConnected) syncStateViaHttp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('mob-classics-list').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cadd]');
      if (!btn) return;
      var code = btn.getAttribute('data-cadd');
      var c = appState.classics.find(function (x) { return x.code === code; });
      if (!c) return;
      queueItem({
        videoId: c.videoId,
        title: c.title + ' — ' + c.artist,
        channel: c.channel,
        duration: c.duration,
        thumbnail: c.thumbnail,
        code: c.code
      });
    });

    $('mob-queue-list').addEventListener('click', async function (e) {
      var btnUp = e.target.closest('[data-qup]');
      var btnDel = e.target.closest('[data-qdel]');
      if (btnUp) {
        await api('/api/queue/' + btnUp.getAttribute('data-qup') + '/up', { method: 'POST' });
        if (!sseConnected) syncStateViaHttp();
      } else if (btnDel) {
        await api('/api/queue/' + btnDel.getAttribute('data-qdel'), { method: 'DELETE' });
        if (!sseConnected) syncStateViaHttp();
      }
    });

    $('mob-add-classic-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      try {
        var res = await api('/api/classics', {
          method: 'POST',
          body: JSON.stringify({
            code: $('cc-code').value,
            title: $('cc-title').value,
            artist: $('cc-artist').value || 'Diversos',
            url: $('cc-url').value
          })
        });
        showToast('Código ' + res.classic.code + ' salvo!', 'success');
        $('mob-add-classic-form').reset();
        if (!sseConnected) syncStateViaHttp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function connectEvents() {
    var es = new EventSource('/api/events');
    es.onopen = function () {
      sseConnected = true;
      stopFallbackPoll();
      setConnStatus(true, 'Conectado');
    };
    es.onerror = function () {
      sseConnected = false;
      startFallbackPoll();
      syncStateViaHttp();
    };
    es.addEventListener('state', function (ev) {
      sseConnected = true;
      stopFallbackPoll();
      setConnStatus(true, 'Conectado');
      try {
        appState = JSON.parse(ev.data);
        renderState();
      } catch (_) {}
    });
    es.addEventListener('action', function (ev) {
      sseConnected = true;
      stopFallbackPoll();
      setConnStatus(true, 'Conectado');
      try {
        var data = JSON.parse(ev.data);
        if (data.type === 'score_revealed' && data.entry) {
          showLiveScoreBanner(data.entry);
        }
      } catch (_) {}
    });
  }

  async function init() {
    try {
      var savedTheme = localStorage.getItem('cmaki_theme');
      if (savedTheme && savedTheme !== 'noite') {
        document.documentElement.dataset.theme = savedTheme;
      } else {
        delete document.documentElement.dataset.theme;
      }
    } catch (_) {}
    bindEvents();
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) syncStateViaHttp();
    });
    await syncStateViaHttp();
    connectEvents();
  }

  init();
})();
