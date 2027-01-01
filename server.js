'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = Number(process.env.PORT) || 3456;
const AUTO_START_TUNNEL = process.argv.includes('--tunnel') || process.env.ENABLE_TUNNEL === '1';
const STATIC_PUBLIC_URL = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

const DEFAULT_CLASSICS = [
  {
    code: '0101',
    title: 'Evidências',
    artist: 'Chitãozinho & Xororó',
    videoId: 'tfhwXKd1W_o',
    channel: 'Singer! Karaokê',
    duration: '4:58',
    thumbnail: 'https://i.ytimg.com/vi/tfhwXKd1W_o/hqdefault.jpg',
    searchQuery: 'Evidências Chitãozinho e Xororó karaoke'
  },
  {
    code: '0102',
    title: 'Boate Azul',
    artist: 'Bruno & Marrone',
    videoId: 'UoSCSykFsLQ',
    channel: 'Karaokê Viny Teclas',
    duration: '3:26',
    thumbnail: 'https://i.ytimg.com/vi/UoSCSykFsLQ/hqdefault.jpg',
    searchQuery: 'Boate Azul Bruno e Marrone karaoke'
  },
  {
    code: '0103',
    title: 'Garçom',
    artist: 'Reginaldo Rossi',
    videoId: 'paEuuY8hyXs',
    channel: 'Singer! Karaokê',
    duration: '3:40',
    thumbnail: 'https://i.ytimg.com/vi/paEuuY8hyXs/hqdefault.jpg',
    searchQuery: 'Garçom Reginaldo Rossi karaoke'
  },
  {
    code: '0104',
    title: 'Cheia de Manias',
    artist: 'Raça Negra',
    videoId: 'qbCUViw6-5I',
    channel: 'Singer! Karaokê',
    duration: '3:57',
    thumbnail: 'https://i.ytimg.com/vi/qbCUViw6-5I/hqdefault.jpg',
    searchQuery: 'Cheia de Manias Raça Negra karaoke'
  },
  {
    code: '0105',
    title: 'Dormi na Praça',
    artist: 'Bruno & Marrone',
    videoId: 'wxdoFa3H71s',
    channel: 'Clubinho do Karaokê',
    duration: '2:40',
    thumbnail: 'https://i.ytimg.com/vi/wxdoFa3H71s/hqdefault.jpg',
    searchQuery: 'Dormi na Praça Bruno e Marrone karaoke'
  },
  {
    code: '0106',
    title: 'Anna Júlia',
    artist: 'Los Hermanos',
    videoId: 'd_sQIBh01GQ',
    channel: 'Sfalsin Produções Karaokê',
    duration: '3:44',
    thumbnail: 'https://i.ytimg.com/vi/d_sQIBh01GQ/hqdefault.jpg',
    searchQuery: 'Anna Júlia Los Hermanos karaoke'
  },
  {
    code: '0107',
    title: 'Tempo Perdido',
    artist: 'Legião Urbana',
    videoId: 'oPEsF8Rj0w8',
    channel: 'Singer! Karaokê',
    duration: '3:54',
    thumbnail: 'https://i.ytimg.com/vi/oPEsF8Rj0w8/hqdefault.jpg',
    searchQuery: 'Tempo Perdido Legião Urbana karaoke'
  },
  {
    code: '0108',
    title: 'Sinônimos',
    artist: 'Chitãozinho & Xororó',
    videoId: 'xnEJfVEqb3k',
    channel: 'Ponto do Karaokê 2',
    duration: '4:39',
    thumbnail: 'https://i.ytimg.com/vi/xnEJfVEqb3k/hqdefault.jpg',
    searchQuery: 'Sinônimos Chitãozinho e Xororó karaoke'
  },
  {
    code: '0109',
    title: 'Fio de Cabelo',
    artist: 'Chitãozinho & Xororó',
    videoId: 'AbrHOFCLGwM',
    channel: 'Clubinho do Karaokê',
    duration: '3:00',
    thumbnail: 'https://i.ytimg.com/vi/AbrHOFCLGwM/hqdefault.jpg',
    searchQuery: 'Fio de Cabelo Chitãozinho e Xororó karaoke'
  },
  {
    code: '0110',
    title: 'Mulher de Fases',
    artist: 'Raimundos',
    videoId: 'bYHODtXnuqo',
    channel: 'Muramatsu Karaoke',
    duration: '3:31',
    thumbnail: 'https://i.ytimg.com/vi/bYHODtXnuqo/hqdefault.jpg',
    searchQuery: 'Mulher de Fases Raimundos karaoke'
  },
  {
    code: '0111',
    title: 'Medo Bobo',
    artist: 'Maiara & Maraisa',
    videoId: 'icv9GOfLWpk',
    channel: 'Karaokê Viny Teclas',
    duration: '2:52',
    thumbnail: 'https://i.ytimg.com/vi/icv9GOfLWpk/hqdefault.jpg',
    searchQuery: 'Medo Bobo Maiara e Maraisa karaoke'
  },
  {
    code: '0112',
    title: 'Deixa Acontecer',
    artist: 'Grupo Revelação',
    videoId: 'Q0Lr4BZLixg',
    channel: 'Karaokê Show Oficial',
    duration: '4:34',
    thumbnail: 'https://i.ytimg.com/vi/Q0Lr4BZLixg/hqdefault.jpg',
    searchQuery: 'Deixa Acontecer Grupo Revelação karaoke'
  }
];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadState() {
  ensureDataDir();
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        current: parsed.current || null,
        queue: Array.isArray(parsed.queue) ? parsed.queue : [],
        history: Array.isArray(parsed.history) ? parsed.history : [],
        classics: Array.isArray(parsed.classics) && parsed.classics.length
          ? parsed.classics
          : DEFAULT_CLASSICS.map((c) => ({ ...c })),
        scoreMode: parsed.scoreMode === 'competitivo' ? 'competitivo' : 'zoeira'
      };
    }
  } catch (err) {
    console.warn('[state] Falha ao ler state.json, iniciando limpo:', err.message);
  }
  return {
    current: null,
    queue: [],
    history: [],
    classics: DEFAULT_CLASSICS.map((c) => ({ ...c })),
    scoreMode: 'zoeira'
  };
}

const state = loadState();

function saveState() {
  try {
    ensureDataDir();
    fs.writeFileSync(STATE_FILE, JSON.stringify({
      current: state.current,
      queue: state.queue,
      history: state.history,
      classics: state.classics,
      scoreMode: state.scoreMode
    }, null, 2), 'utf8');
  } catch (err) {
    console.error('[state] Erro ao salvar state.json:', err.message);
  }
}

const tunnelState = {
  status: STATIC_PUBLIC_URL ? 'online' : 'off',
  publicUrl: STATIC_PUBLIC_URL || null,
  error: null
};
let tunnelProc = null;
let tunnelTimeout = null;
let tunnelStopRequested = false;

function resolveCloudflaredBin() {
  if (process.env.CLOUDFLARED_BIN) return process.env.CLOUDFLARED_BIN;
  const candidates = [];
  if (process.platform === 'win32') {
    candidates.push(
      path.join(__dirname, 'cloudflared.exe'),
      path.join(__dirname, 'cloudflared-windows-amd64.exe')
    );
    if (process.env.LOCALAPPDATA) {
      candidates.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'));
    }
    if (process.env.ProgramFiles) {
      candidates.push(path.join(process.env.ProgramFiles, 'cloudflared', 'cloudflared.exe'));
    }
    if (process.env['ProgramFiles(x86)']) {
      candidates.push(path.join(process.env['ProgramFiles(x86)'], 'cloudflared', 'cloudflared.exe'));
    }
  } else {
    candidates.push(path.join(__dirname, 'cloudflared'));
  }
  for (const bin of candidates) {
    try {
      if (fs.existsSync(bin)) return bin;
    } catch (_) {}
  }
  return 'cloudflared';
}

function isLocalHostRequest(req) {
  const h = req.headers || {};
  if (h['cf-connecting-ip'] || h['cf-ray'] || h['x-forwarded-for']) return false;
  const addr = (req.socket && req.socket.remoteAddress) || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function getLanInfo() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!Array.isArray(list)) continue;
    const isVirtual = /docker|veth|br-|virbr|vbox|vmware|vethernet|wsl|tun|tap|loopback/i.test(name);
    for (const addr of list) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const ip = addr.address;
      let priority = 0;
      if (/^192\.168\./.test(ip)) priority = 100;
      else if (/^10\./.test(ip)) priority = 80;
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) priority = 60;
      else priority = 20;
      if (isVirtual) priority -= 50;
      candidates.push({ ip, name, priority });
    }
  }
  candidates.sort((a, b) => b.priority - a.priority);
  const lanIp = candidates.length ? candidates[0].ip : 'localhost';
  const lanMobileUrl = `http://${lanIp}:${PORT}/controle`;
  const activePublicUrl = tunnelState.publicUrl || STATIC_PUBLIC_URL || null;
  const hostUrls = candidates.map((c) => `http://${c.ip}:${PORT}/controle`);
  return {
    port: PORT,
    lanIp,
    tvUrl: `http://localhost:${PORT}`,
    lanMobileUrl,
    publicUrl: activePublicUrl,
    isPublic: Boolean(activePublicUrl),
    mobileUrl: activePublicUrl ? `${activePublicUrl}/controle` : lanMobileUrl,
    hostUrls: hostUrls.length ? hostUrls : [`http://localhost:${PORT}/controle`],
    tunnel: {
      status: tunnelState.status,
      publicUrl: activePublicUrl,
      error: tunnelState.error || null
    }
  };
}

// SSE clients
const sseClients = new Set();

function broadcast(eventName, payload) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch (_) {
      sseClients.delete(res);
    }
  }
}

function broadcastInfo() {
  broadcast('info', getLanInfo());
}

function broadcastState() {
  broadcast('state', {
    current: state.current,
    queue: state.queue,
    history: state.history,
    classics: state.classics,
    scoreMode: state.scoreMode
  });
}

function clearTunnelTimer() {
  if (tunnelTimeout) {
    clearTimeout(tunnelTimeout);
    tunnelTimeout = null;
  }
}

function startTunnel() {
  if (STATIC_PUBLIC_URL) {
    tunnelState.status = 'online';
    tunnelState.publicUrl = STATIC_PUBLIC_URL;
    tunnelState.error = null;
    broadcastInfo();
    return;
  }
  if (tunnelProc && (tunnelState.status === 'starting' || tunnelState.status === 'online')) {
    return;
  }

  tunnelStopRequested = false;
  clearTunnelTimer();
  tunnelState.status = 'starting';
  tunnelState.publicUrl = null;
  tunnelState.error = null;
  broadcastInfo();

  const bin = resolveCloudflaredBin();
  let proc;
  try {
    proc = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      tunnelState.status = 'missing';
      tunnelState.error = 'cloudflared não encontrado. Instale com: winget install --id Cloudflare.cloudflared';
      console.log('[4G] cloudflared não encontrado. Instale uma vez com: winget install --id Cloudflare.cloudflared');
    } else {
      tunnelState.status = 'error';
      tunnelState.error = (err && err.message) || 'Falha ao iniciar o túnel 4G.';
      console.warn('[4G] Erro ao iniciar túnel:', tunnelState.error);
    }
    broadcastInfo();
    return;
  }

  tunnelProc = proc;
  let outputTail = '';

  function onChunk(chunk) {
    outputTail = (outputTail + chunk.toString('utf8')).slice(-4096);
    const match = outputTail.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i);
    if (match && tunnelState.publicUrl !== match[0]) {
      clearTunnelTimer();
      tunnelState.status = 'online';
      tunnelState.publicUrl = match[0];
      tunnelState.error = null;
      console.log('');
      console.log('[4G] Túnel Cloudflare ONLINE!');
      console.log(`[4G] Link público 4G/5G: ${match[0]}/controle`);
      console.log('[4G] O QR Code da TV foi atualizado automaticamente.');
      console.log('');
      broadcastInfo();
    }
  }

  if (proc.stdout) proc.stdout.on('data', onChunk);
  if (proc.stderr) proc.stderr.on('data', onChunk);

  tunnelTimeout = setTimeout(() => {
    if (tunnelProc === proc && tunnelState.status === 'starting') {
      console.warn('[4G] Tempo esgotado aguardando link da Cloudflare (verifique a internet).');
      tunnelState.status = 'error';
      tunnelState.publicUrl = null;
      tunnelState.error = 'Tempo esgotado ao abrir link 4G (verifique a internet).';
      tunnelStopRequested = true;
      try { proc.kill(); } catch (_) {}
      tunnelProc = null;
      broadcastInfo();
    }
  }, 25000);

  proc.on('error', (err) => {
    clearTunnelTimer();
    if (tunnelProc === proc) tunnelProc = null;
    if (tunnelStopRequested) return;
    if (err && err.code === 'ENOENT') {
      tunnelState.status = 'missing';
      tunnelState.publicUrl = null;
      tunnelState.error = 'cloudflared não encontrado. Instale com: winget install --id Cloudflare.cloudflared';
      console.log('[4G] cloudflared não encontrado. Instale uma vez com: winget install --id Cloudflare.cloudflared');
    } else {
      tunnelState.status = 'error';
      tunnelState.publicUrl = null;
      tunnelState.error = (err && err.message) || 'Falha ao iniciar o túnel 4G.';
      console.warn('[4G] Erro ao iniciar túnel:', tunnelState.error);
    }
    broadcastInfo();
  });

  proc.on('close', (code) => {
    clearTunnelTimer();
    if (tunnelProc === proc) tunnelProc = null;
    if (tunnelStopRequested) {
      tunnelStopRequested = false;
      return;
    }
    if (tunnelState.status === 'starting' || tunnelState.status === 'online') {
      tunnelState.publicUrl = null;
      tunnelState.status = 'error';
      tunnelState.error = `Túnel encerrado inesperadamente (código ${code ?? 'desconhecido'}).`;
      console.warn('[4G]', tunnelState.error);
      broadcastInfo();
    }
  });
}

function stopTunnel() {
  clearTunnelTimer();
  const proc = tunnelProc;
  tunnelProc = null;
  if (proc) {
    tunnelStopRequested = true;
    try { proc.kill(); } catch (_) {}
  }
  tunnelState.status = STATIC_PUBLIC_URL ? 'online' : 'off';
  tunnelState.publicUrl = STATIC_PUBLIC_URL || null;
  tunnelState.error = null;
  broadcastInfo();
}

function cleanupTunnelProc() {
  clearTunnelTimer();
  if (tunnelProc) {
    tunnelStopRequested = true;
    try { tunnelProc.kill(); } catch (_) {}
    tunnelProc = null;
  }
}

process.on('exit', cleanupTunnelProc);
process.on('SIGINT', () => { cleanupTunnelProc(); process.exit(0); });
process.on('SIGTERM', () => { cleanupTunnelProc(); process.exit(0); });

setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': ping\n\n');
    } catch (_) {
      sseClients.delete(res);
    }
  }
}, 15000).unref();

// YouTube search & URL helpers
const searchCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

function extractYouTubeId(input) {
  const s = String(input || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (/(^|\.)youtu\.be$/i.test(u.hostname)) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }
    if (/(^|\.)youtube\.com$/i.test(u.hostname)) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch (_) {}
  return null;
}

async function fetchOEmbed(videoId) {
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(7000)
    });
    if (resp.ok) {
      const data = await resp.json();
      return {
        videoId,
        title: data.title || `Vídeo YouTube (${videoId})`,
        channel: data.author_name || 'YouTube',
        duration: '',
        thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      };
    }
  } catch (_) {}
  return {
    videoId,
    title: `Vídeo YouTube (${videoId})`,
    channel: 'YouTube',
    duration: '',
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  };
}

function parseYtInitialData(html) {
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (m) return JSON.parse(m[1]);
  const m2 = html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
  if (m2) return JSON.parse(m2[1]);
  return null;
}

async function searchYouTube(rawQuery, karaokeMode) {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return [];

  const results = [];
  const seenIds = new Set();

  // Classic 4-digit code lookup
  const classicMatch = state.classics.find((c) => c.code === trimmed);
  if (classicMatch) {
    results.push({
      videoId: classicMatch.videoId,
      title: `${classicMatch.title} — ${classicMatch.artist}`,
      channel: classicMatch.channel || 'Clássico do C.Maki',
      duration: classicMatch.duration || '',
      thumbnail: classicMatch.thumbnail || `https://i.ytimg.com/vi/${classicMatch.videoId}/hqdefault.jpg`,
      code: classicMatch.code
    });
    seenIds.add(classicMatch.videoId);
  }

  // Direct YouTube URL / ID
  const directId = extractYouTubeId(trimmed);
  if (directId && !classicMatch) {
    const meta = await fetchOEmbed(directId);
    return [meta];
  }

  const baseQuery = classicMatch ? (classicMatch.searchQuery || `${classicMatch.title} ${classicMatch.artist}`) : trimmed;
  const hasKaraokeWord = /karaok[eê]|playback|instrumental/i.test(baseQuery);
  const effectiveQuery = karaokeMode && !hasKaraokeWord ? `${baseQuery} karaoke` : baseQuery;

  const cacheKey = effectiveQuery.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    for (const item of cached.items) {
      if (!seenIds.has(item.videoId)) {
        seenIds.add(item.videoId);
        results.push(item);
      }
    }
    return results.slice(0, 12);
  }

  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(effectiveQuery)}`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8'
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!resp.ok) {
    throw new Error(`YouTube retornou HTTP ${resp.status}`);
  }
  const html = await resp.text();
  const data = parseYtInitialData(html);
  const parsed = [];

  const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  for (const sec of sections) {
    const items = sec?.itemSectionRenderer?.contents || [];
    for (const it of items) {
      const v = it?.videoRenderer;
      if (!v || !v.videoId) continue;
      const duration = v.lengthText?.simpleText || '';
      if (!duration) continue; // skip live/channels
      const title = (v.title?.runs || []).map((r) => r.text).join('') || 'Sem título';
      const channel = v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube';
      const thumbs = v.thumbnail?.thumbnails || [];
      const thumbnail = thumbs.length ? thumbs[thumbs.length - 1].url : `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
      parsed.push({ videoId: v.videoId, title, channel, duration, thumbnail });
      if (parsed.length >= 16) break;
    }
    if (parsed.length >= 16) break;
  }

  searchCache.set(cacheKey, { at: Date.now(), items: parsed });
  if (searchCache.size > 100) {
    const oldestKey = searchCache.keys().next().value;
    searchCache.delete(oldestKey);
  }

  for (const item of parsed) {
    if (!seenIds.has(item.videoId)) {
      seenIds.add(item.videoId);
      results.push(item);
    }
  }
  return results.slice(0, 12);
}

// HTTP helpers
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        reject(new Error('Corpo da requisição muito grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  const resolved = path.resolve(filePath);
  const rootResolved = path.resolve(PUBLIC_DIR);
  if (!resolved.startsWith(rootResolved + path.sep) && resolved !== rootResolved) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Acesso negado');
    return;
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    res.end(content);
  });
}

function newId() {
  return crypto.randomBytes(6).toString('hex');
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;
  const method = (req.method || 'GET').toUpperCase();

  if (pathname.startsWith('/api/') && pathname !== '/api/events') {
    res.on('finish', () => {
      console.log(`[api] ${method} ${pathname} -> ${res.statusCode}`);
    });
  }

  try {
    // Pages & Favicon
    if (method === 'GET' && pathname === '/favicon.ico') {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#FF3B6B"/><path d="M16 7a3.5 3.5 0 0 0-3.5 3.5v6a3.5 3.5 0 0 0 7 0v-6A3.5 3.5 0 0 0 16 7Z" fill="#FFFFFF"/><path d="M10.5 16.5a5.5 5.5 0 0 0 11 0M16 22v3" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>';
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
      res.end(svg);
      return;
    }
    if (method === 'GET' && (pathname === '/' || pathname === '/tv')) {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'tv.html'));
    }
    if (method === 'GET' && (pathname === '/controle' || pathname === '/controle/')) {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'controle.html'));
    }
    if (method === 'GET' && pathname.startsWith('/public/')) {
      const rel = decodeURIComponent(pathname.slice('/public/'.length));
      return serveStaticFile(res, path.join(PUBLIC_DIR, rel));
    }

    // SSE Events
    if (method === 'GET' && pathname === '/api/events') {
      try {
        if (req.socket) {
          req.socket.setTimeout(0);
          req.socket.setNoDelay(true);
        }
      } catch (_) {}
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, no-transform',
        'X-Accel-Buffering': 'no'
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      res.write('retry: 3000\n:' + ' '.repeat(2048) + '\n\n');
      res.write(`event: state\ndata: ${JSON.stringify({
        current: state.current,
        queue: state.queue,
        history: state.history,
        classics: state.classics,
        scoreMode: state.scoreMode
      })}\n\n`);
      res.write(`event: info\ndata: ${JSON.stringify(getLanInfo())}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // Info & State
    if (method === 'GET' && pathname === '/api/info') {
      return sendJson(res, 200, getLanInfo());
    }
    if (method === 'POST' && pathname === '/api/tunnel/start') {
      if (!isLocalHostRequest(req)) {
        return sendJson(res, 403, { error: 'Apenas o PC da TV pode ativar o modo 4G.' });
      }
      startTunnel();
      return sendJson(res, 200, { info: getLanInfo() });
    }
    if (method === 'POST' && pathname === '/api/tunnel/stop') {
      if (!isLocalHostRequest(req)) {
        return sendJson(res, 403, { error: 'Apenas o PC da TV pode desativar o modo 4G.' });
      }
      stopTunnel();
      return sendJson(res, 200, { info: getLanInfo() });
    }
    if (method === 'GET' && pathname === '/api/state') {
      return sendJson(res, 200, {
        current: state.current,
        queue: state.queue,
        history: state.history,
        classics: state.classics,
        scoreMode: state.scoreMode
      });
    }

    // Scoring Mode
    if (method === 'POST' && pathname === '/api/mode') {
      const body = await readJsonBody(req);
      const mode = body.mode === 'competitivo' ? 'competitivo' : (body.mode === 'zoeira' ? 'zoeira' : null);
      if (!mode) {
        return sendJson(res, 400, { error: 'Modo inválido. Use "zoeira" ou "competitivo".' });
      }
      state.scoreMode = mode;
      saveState();
      broadcastState();
      return sendJson(res, 200, { scoreMode: state.scoreMode });
    }

    // Search
    if (method === 'GET' && pathname === '/api/search') {
      const q = (urlObj.searchParams.get('q') || '').trim();
      const karaoke = urlObj.searchParams.get('karaoke') !== '0';
      if (!q) return sendJson(res, 200, { query: q, results: [] });
      const results = await searchYouTube(q, karaoke);
      return sendJson(res, 200, { query: q, karaoke, results });
    }

    // Queue: Add
    if (method === 'POST' && pathname === '/api/queue') {
      const body = await readJsonBody(req);
      const videoId = extractYouTubeId(body.videoId || body.url || '');
      if (!videoId) {
        return sendJson(res, 400, { error: 'videoId inválido ou ausente.' });
      }
      const item = {
        id: newId(),
        videoId,
        title: String(body.title || 'Música sem título').trim().slice(0, 160),
        channel: String(body.channel || 'YouTube').trim().slice(0, 80),
        duration: String(body.duration || '').trim().slice(0, 20),
        thumbnail: String(body.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`).trim(),
        singer: String(body.singer || 'Anônimo do C.Maki').trim().slice(0, 40) || 'Anônimo do C.Maki',
        code: body.code ? String(body.code).trim().slice(0, 8) : null,
        addedAt: Date.now()
      };

      let startedNow = false;
      if (!state.current) {
        state.current = item;
        startedNow = true;
      } else {
        state.queue.push(item);
      }
      saveState();
      broadcast('action', { type: 'queue_added', item, startedNow });
      broadcastState();
      return sendJson(res, 201, { item, startedNow, position: startedNow ? 0 : state.queue.length });
    }

    // Queue: Actions by ID
    const queueDeleteMatch = pathname.match(/^\/api\/queue\/([a-zA-Z0-9_-]+)$/);
    if (method === 'DELETE' && queueDeleteMatch) {
      const id = queueDeleteMatch[1];
      const idx = state.queue.findIndex((q) => q.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Item não encontrado na fila.' });
      const [removed] = state.queue.splice(idx, 1);
      saveState();
      broadcastState();
      return sendJson(res, 200, { removed });
    }

    const queueUpMatch = pathname.match(/^\/api\/queue\/([a-zA-Z0-9_-]+)\/up$/);
    if (method === 'POST' && queueUpMatch) {
      const id = queueUpMatch[1];
      const idx = state.queue.findIndex((q) => q.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Item não encontrado na fila.' });
      if (idx > 0) {
        const tmp = state.queue[idx - 1];
        state.queue[idx - 1] = state.queue[idx];
        state.queue[idx] = tmp;
        saveState();
        broadcastState();
      }
      return sendJson(res, 200, { queue: state.queue });
    }

    const queuePlayNowMatch = pathname.match(/^\/api\/queue\/([a-zA-Z0-9_-]+)\/play-now$/);
    if (method === 'POST' && queuePlayNowMatch) {
      const id = queuePlayNowMatch[1];
      const idx = state.queue.findIndex((q) => q.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Item não encontrado na fila.' });
      const [item] = state.queue.splice(idx, 1);
      state.current = item;
      saveState();
      broadcastState();
      return sendJson(res, 200, { current: state.current });
    }

    // Player controls
    if (method === 'POST' && pathname === '/api/player/next') {
      const next = state.queue.shift() || null;
      state.current = next;
      saveState();
      broadcastState();
      return sendJson(res, 200, { current: state.current, queueCount: state.queue.length });
    }

    if (method === 'POST' && pathname === '/api/player/replay') {
      broadcast('action', { type: 'replay', at: Date.now() });
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/player/finish') {
      broadcast('action', { type: 'finish', at: Date.now() });
      return sendJson(res, 200, { ok: true });
    }

    // Scores & History
    if (method === 'POST' && pathname === '/api/score') {
      const body = await readJsonBody(req);
      const scoreVal = Math.max(0, Math.min(100, Math.round(Number(body.score) || 0)));
      const entry = {
        id: newId(),
        singer: String(body.singer || state.current?.singer || 'Anônimo do C.Maki').trim().slice(0, 40),
        title: String(body.title || state.current?.title || 'Música').trim().slice(0, 160),
        videoId: String(body.videoId || state.current?.videoId || '').trim().slice(0, 20),
        score: scoreVal,
        breakdown: body.breakdown || { presence: 0, tuning: 0, melody: 0, phrasing: 0 },
        tier: String(body.tier || 'churrasco'),
        label: String(body.label || ''),
        phrase: String(body.phrase || ''),
        timestamp: Date.now()
      };
      state.history.unshift(entry);
      if (state.history.length > 200) state.history.length = 200;
      saveState();
      broadcast('action', { type: 'score_revealed', entry });
      broadcastState();
      return sendJson(res, 201, { entry });
    }

    if (method === 'POST' && pathname === '/api/history/clear') {
      state.history = [];
      saveState();
      broadcastState();
      return sendJson(res, 200, { ok: true });
    }

    // Custom Classics codes
    if (method === 'POST' && pathname === '/api/classics') {
      const body = await readJsonBody(req);
      const rawCode = String(body.code || '').replace(/\D/g, '').slice(0, 4);
      const code = rawCode.padStart(4, '0');
      const videoId = extractYouTubeId(body.videoId || body.url || '');
      const title = String(body.title || '').trim().slice(0, 100);
      const artist = String(body.artist || 'Diversos').trim().slice(0, 80);
      if (!rawCode || !videoId || !title) {
        return sendJson(res, 400, { error: 'Informe código (4 dígitos), título e link/ID do YouTube.' });
      }
      const classic = {
        code,
        title,
        artist,
        videoId,
        channel: String(body.channel || 'Código Customizado').trim().slice(0, 80),
        duration: String(body.duration || '').trim().slice(0, 20),
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        searchQuery: `${title} ${artist} karaoke`
      };
      const existingIdx = state.classics.findIndex((c) => c.code === code);
      if (existingIdx >= 0) {
        state.classics[existingIdx] = classic;
      } else {
        state.classics.push(classic);
        state.classics.sort((a, b) => a.code.localeCompare(b.code));
      }
      saveState();
      broadcastState();
      return sendJson(res, 201, { classic });
    }

    return sendJson(res, 404, { error: 'Rota não encontrada.' });
  } catch (err) {
    console.error(`[${method} ${pathname}]`, err);
    return sendJson(res, 500, { error: err.message || 'Erro interno do servidor.' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const info = getLanInfo();
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║                 KARAOKÊ C.MAKI — ONLINE!                 ║');
  console.log('╠══════════════════════════════════════════════════════════╣');
  console.log(`║  Tela da TV / PC:   ${info.tvUrl.padEnd(36)}║`);
  console.log(`║  Controle Celular:  ${info.mobileUrl.padEnd(36)}║`);
  console.log('╠══════════════════════════════════════════════════════════╣');
  console.log('║  Dica: Se o celular não abrir, libere a porta ' + String(PORT) + ' no    ║');
  console.log('║  Firewall do Windows (Rede Privada).                     ║');
  console.log('║  Pressione Ctrl+C para encerrar.                         ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');
  if (AUTO_START_TUNNEL) {
    console.log('[4G] Abrindo túnel Cloudflare para acesso via 4G/Internet...');
    startTunnel();
  }
});
