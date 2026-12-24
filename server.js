'use strict';
// 2027 Yılbaşı Tombalası sunucusu. Dış paket gerektirmez: sadece Node.js.
//   node server.js
// Ekranlar:  /  (oyuncu, telefon)   /tv  (büyük ekran)   /host  (oyunu yöneten kişi)

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const G = require('./game');

const PORT = parseInt(process.env.PORT || (process.env.RENDER ? '10000' : '3000'), 10);   // Render'ın varsayılan portu 10000
const PUBLIC_DIR = path.join(__dirname, 'public');
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, 'tombala-durum.json');
// Yeni yıl anı: 1 Ocak 2027 00:00 (Türkiye saati, UTC+3). Denemek için NEWYEAR_AT ile değiştirilebilir.
const NEW_YEAR_AT = process.env.NEWYEAR_AT ? Date.parse(process.env.NEWYEAR_AT) : Date.UTC(2026, 11, 31, 21, 0, 0);
const CELEBRATE_MS = 12000;     // çinko kutlaması ekranda kalma süresi
const SURPRISE_MS = 15000;      // sürpriz kutusu ekranda kalma süresi
const MIDNIGHT_MS = 40000;      // gece yarısı kutlaması
const AFTER_CELEBRATE_MS = 3000;
const MAX_PLAYERS = 40;
const OFFER_COUNT = 6;          // oyuncuya aynı anda sunulan kart sayısı
const MAX_BALANCE = 10000000;   // giriş bakiyesi üst sınırı (TL)
const PLAYER_DRAW_GAP_MS = parseInt(process.env.DRAW_GAP_MS || '1000', 10);   // çeken oyuncunun art arda basmasını engeller

// İnternette (Render vb.) çalışıyor muyuz? Bu durumda PIN uzun olur ve "bu bilgisayar" PIN'i hiç verilmez.
const HOSTED = !!(process.env.HOSTED || process.env.RENDER);
const SELF_URL = process.env.KEEPALIVE_URL || process.env.RENDER_EXTERNAL_URL || '';
const BOOT_ID = crypto.randomBytes(4).toString('hex');   // sunucu her açıldığında değişir

// ---------------------------------------------------------------- durum

function newPin() {
  return HOSTED ? String(crypto.randomInt(100000, 1000000)) : String(crypto.randomInt(1000, 10000));
}

function freshState(pin) {
  return {
    pin: pin || newPin(),
    phase: 'lobby',                 // lobby | playing | finished
    round: 1,
    prizes: { cinko1: '', cinko2: '', tombala: '' },   // isteğe bağlı ek hediye yazıları
    settings: {
      maxCards: 3, autoDraw: false, intervalSec: 8,
      price: 100,                                       // kart başına TL (0 = ücretsiz)
      split: Object.assign({}, G.SPLITS.klasik),        // ödül dağılımı yüzdeleri
      surprises: true,
      callerId: '',                                     // sayıyı çekecek oyuncu (boşsa sunucu çeker)
    },
    final: null,                    // oyun başlayınca kilitlenen havuz bilgisi
    surpriseAt: [],                 // sürpriz kutusunun açılacağı çekiliş sayıları
    midnightFired: false,
    order: [],                      // karıştırılmış 1..90
    drawn: [],                      // çekilenler, çekiliş sırasıyla
    winners: { cinko1: null, cinko2: null, tombala: null },
    winPids: { cinko1: [], cinko2: [], tombala: [] },   // kazanan listesiyle aynı sırada oyuncu kimlikleri (bakiye için, herkese açık değil)
    players: {},                    // pid -> { id, name, hand, offers, spectator, paid, joinedAt, balance0 }
  };
}

function loadState() {
  try {
    const j = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (j && j.players && j.prizes && j.settings) {
      const base = freshState();
      const s = Object.assign(base, j);
      s.settings = Object.assign(base.settings, j.settings);
      s.settings.autoDraw = false;  // yeniden açılışta otomatik çekiliş kapalı başlar
      s.winPids = Object.assign({ cinko1: [], cinko2: [], tombala: [] }, j.winPids);
      if (typeof s.settings.callerId !== 'string' || !s.players[s.settings.callerId]) s.settings.callerId = '';
      return s;
    }
  } catch (e) { /* ilk açılış */ }
  return freshState();
}

let S = loadState();
if (process.env.PIN) S.pin = String(process.env.PIN);

const rt = { celebration: null, midnight: null, celebId: Date.now() % 1e9, nextDrawAt: 0, lastDrawAt: 0, clients: new Set(), lastActive: 0 };

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(S));
      fs.renameSync(STATE_FILE + '.tmp', STATE_FILE);
    } catch (e) { /* kaydedilemese de oyun sürer */ }
  }, 300);
}

// ---------------------------------------------------------------- yardımcılar

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 14);
const nameKey = (s) => s.toLocaleLowerCase('tr');
const cleanText = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const pick = (arr) => arr[crypto.randomInt(arr.length)];

function lanIps() {
  const found = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const a of ifs[name] || []) {
      if (a.family === 'IPv4' && !a.internal) found.push(a.address);
    }
  }
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return found.sort((a, b) => rank(a) - rank(b));
}

// Oyunculara gösterilecek adresin başı: PUBLIC_URL, Render adresi, proxy başlıkları ya da yerel ağ adresi
function originOf(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
  const h = (req && req.headers) || {};
  if (h['x-forwarded-for'] || h['x-forwarded-host'] || h['cf-connecting-ip']) {
    const proto = String(h['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const host = String(h['x-forwarded-host'] || h.host || '').split(',')[0].trim();
    if ((proto === 'http' || proto === 'https') && /^[a-z0-9.\-]+(:\d+)?$/i.test(host)) return proto + '://' + host;
  }
  return 'http://' + (lanIps()[0] || 'localhost') + ':' + PORT;
}

function info(req) {
  const ips = lanIps();
  const base = originOf(req);
  return { join: base + '/', tv: base + '/tv', host: base + '/host', ips, port: PORT, online: /^https:/.test(base) };
}

function localAddrs() {
  const set = new Set(['127.0.0.1', '::1']);
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) for (const a of ifs[name] || []) set.add(a.address);
  return set;
}

const PROXY_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'forwarded', 'via', 'cf-connecting-ip', 'cf-ray', 'true-client-ip'];

// "Bu bilgisayardan mı geliyor?" İnternetten (proxy / tünel üzerinden) gelen istek asla yerel sayılmaz.
function isLocal(req) {
  if (HOSTED) return false;
  for (const h of PROXY_HEADERS) if (req.headers[h]) return false;
  const ra = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (!localAddrs().has(ra)) return false;
  const host = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host.endsWith('.local') || localAddrs().has(host);
}

// ---------------------------------------------------------------- PIN koruması

function clientIp(req) {
  const h = req.headers;
  if (h['cf-connecting-ip']) return String(h['cf-connecting-ip']).trim();
  if (h['true-client-ip']) return String(h['true-client-ip']).trim();
  if (h['x-forwarded-for']) { const parts = String(h['x-forwarded-for']).split(','); return parts[parts.length - 1].trim(); }
  return String(req.socket.remoteAddress || '');
}

const pinFails = new Map();   // ip -> yanlış deneme zamanları
const PIN_WINDOW_MS = 5 * 60 * 1000;
const PIN_MAX_FAILS = 10;

// true: PIN doğru. Aksi halde { status, error } döner.
function checkPin(req, given) {
  const ip = clientIp(req);
  const now = Date.now();
  const fails = (pinFails.get(ip) || []).filter((t) => now - t < PIN_WINDOW_MS);
  if (fails.length >= PIN_MAX_FAILS) {
    pinFails.set(ip, fails);
    return { status: 429, error: 'Çok fazla yanlış deneme. Birkaç dakika bekle.' };
  }
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(String(S.pin));
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  fails.push(now);
  pinFails.set(ip, fails);
  if (pinFails.size > 500) for (const [k, v] of pinFails) if (!v.some((t) => now - t < PIN_WINDOW_MS)) pinFails.delete(k);
  return { status: 403, error: 'PIN yanlış.' };
}

function activePlayers() {
  return Object.values(S.players).filter((p) => !p.spectator);
}

function usedKeys() {
  const used = new Set();
  for (const p of Object.values(S.players)) {
    p.hand.forEach((c) => used.add(G.cardKey(c)));
    p.offers.forEach((c) => used.add(G.cardKey(c)));
  }
  return used;
}

function newCards(count) {
  const used = usedKeys();
  const out = [];
  while (out.length < count) {
    const c = G.genCard();
    const k = G.cardKey(c);
    if (used.has(k)) continue;
    used.add(k);
    out.push(c);
  }
  return out;
}

// Havuz: lobide canlı hesaplanır, oyun başlayınca kilitlenir
function computeFinal() {
  const price = S.settings.price;
  const cards = activePlayers().reduce((a, p) => a + p.hand.length, 0);
  const pot = price * cards;
  const amounts = price > 0 ? G.calcAmounts(pot, S.settings.split) : { cinko1: 0, cinko2: 0, tombala: 0 };
  return { price, totalCards: cards, pot, amounts, split: Object.assign({}, S.settings.split) };
}

function money() {
  return S.phase === 'lobby' || !S.final ? computeFinal() : S.final;
}

// Oyuncunun bakiyesi: giriş - kart bedeli + kazançlar (her seferinde hesaplanır, ayrıca saklanmaz)
function balanceOf(p) {
  const price = S.phase === 'lobby' || !S.final ? S.settings.price : S.final.price;
  const cost = p.spectator ? 0 : price * p.hand.length;
  let won = 0;
  for (const st of G.STAGES) {
    const w = S.winners[st], ids = S.winPids[st] || [];
    if (w) w.winners.forEach((x, i) => { if (ids[i] === p.id) won += x.amount; });
  }
  const entry = p.balance0 || 0;
  return { entry, cost, won, now: entry - cost + won };
}

// ---------------------------------------------------------------- durum yayını

function publicState() {
  const players = Object.values(S.players);
  const drawnSet = new Set(S.drawn);
  const stageNext = G.nextStage(S.winners);
  let near = [];
  if (S.phase === 'playing' && stageNext) near = G.nearList(stageNext, activePlayers(), drawnSet, 3, 6);
  return {
    phase: S.phase,
    round: S.round,
    prizes: S.prizes,
    settings: Object.assign({}, S.settings, { callerId: undefined }),   // çekenin kimliği (pid) herkese açık olmamalı
    caller: S.settings.callerId && S.players[S.settings.callerId] ? S.players[S.settings.callerId].name : '',
    money: money(),
    drawn: S.drawn,
    last: S.drawn.length ? S.drawn[S.drawn.length - 1] : null,
    winners: S.winners,
    nextStage: stageNext,
    near,
    celebration: rt.celebration,
    midnight: rt.midnight,
    newYearAt: NEW_YEAR_AT,
    serverNow: Date.now(),
    boot: BOOT_ID,
    players: players.map((p) => ({ name: p.name, cards: p.hand.length, spectator: !!p.spectator })),
    labels: G.STAGE_LABELS,
  };
}

function meState(pid) {
  const p = S.players[pid];
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    hand: p.hand,
    offers: S.phase === 'lobby' ? p.offers : [],
    spectator: !!p.spectator,
    paid: !!p.paid,
    isCaller: !!S.settings.callerId && S.settings.callerId === p.id,
    balance: balanceOf(p),
  };
}

// Sunucu yeniden başlarsa host paneli bu kaydı geri yükleyebilir (PIN dışında oyunun tamamı).
function backupData() {
  return {
    v: 1, phase: S.phase, round: S.round, prizes: S.prizes, settings: S.settings, final: S.final,
    surpriseAt: S.surpriseAt, midnightFired: S.midnightFired, order: S.order, drawn: S.drawn,
    winners: S.winners, winPids: S.winPids, players: S.players,
  };
}

function hostState(client) {
  return {
    players: Object.values(S.players).map((p) => ({
      id: p.id, name: p.name, cards: p.hand.length, spectator: !!p.spectator, paid: !!p.paid,
      balance: balanceOf(p), isCaller: S.settings.callerId === p.id,
    })),
    urls: info(client && client.req),
    backup: backupData(),
  };
}

function payloadFor(client, pub) {
  if (client.role === 'player') return { pub, me: meState(client.pid) };
  if (client.role === 'host') return { pub, host: hostState(client) };
  return { pub };
}

function send(client, pub) {
  client.res.write('event: state\ndata: ' + JSON.stringify(payloadFor(client, pub)) + '\n\n');
}

function broadcast() {
  const pub = publicState();
  for (const c of rt.clients) {
    try { send(c, pub); } catch (e) { rt.clients.delete(c); }
  }
}

function handleEvents(req, res, url) {
  const role = url.searchParams.get('role') || 'tv';
  const pid = url.searchParams.get('pid') || '';
  if (role === 'host') {
    const ok = checkPin(req, url.searchParams.get('pin'));
    if (ok !== true) {
      res.writeHead(ok.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ error: ok.error }));
    }
    rt.lastActive = Date.now();
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
  });
  res.write('retry: 2000\n\n');
  const client = { res, role, pid, req };
  rt.clients.add(client);
  send(client, publicState());
  req.on('close', () => rt.clients.delete(client));
}

setInterval(() => {
  for (const c of rt.clients) {
    try { c.res.write(': ping\n\n'); } catch (e) { rt.clients.delete(c); }
  }
}, 15000);

// ---------------------------------------------------------------- oyuncu işlemleri

// Bakiye girişini (sayı ya da yazı) 0..MAX_BALANCE arasında tam sayıya çevirir
function cleanBalance(v) {
  if (v == null || v === '') return 0;
  const n = typeof v === 'number' ? Math.round(v) : parseInt(String(v).replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) ? clamp(n, 0, MAX_BALANCE) : 0;
}

function join(pidIn, rawName, rawBalance) {
  const name = cleanName(rawName);
  if (!name) return { status: 400, error: 'Bir isim yaz.' };
  let pid = String(pidIn || '');
  if (!/^[a-z0-9]{8,40}$/i.test(pid)) pid = crypto.randomBytes(8).toString('hex');
  const key = nameKey(name);
  const clash = Object.values(S.players).find((p) => p.id !== pid && nameKey(p.name) === key);
  if (clash) return { status: 409, error: 'Bu isim alınmış, başka bir isim dene.' };

  let p = S.players[pid];
  if (!p) {
    if (Object.keys(S.players).length >= MAX_PLAYERS) return { status: 403, error: 'Oyun dolu.' };
    p = { id: pid, name, hand: [], offers: [], spectator: S.phase !== 'lobby', paid: false, joinedAt: Date.now(), balance0: cleanBalance(rawBalance) };
    S.players[pid] = p;
    if (S.phase === 'lobby') p.offers = newCards(OFFER_COUNT);
  } else {
    p.name = name;
  }
  save();
  broadcast();
  return { status: 200, pid, name };
}

function needPlayer(pid) {
  const p = S.players[pid];
  if (!p) return { err: { status: 404, error: 'Oyuncu bulunamadı, sayfayı yenile.' } };
  if (S.phase !== 'lobby') return { err: { status: 409, error: 'Kart seçimi kapandı.' } };
  return { p };
}

function refreshOffers(pid) {
  const { p, err } = needPlayer(pid);
  if (err) return err;
  p.offers = [];
  p.offers = newCards(OFFER_COUNT);
  save(); broadcast();
  return { status: 200 };
}

function pickCard(pid, cardId) {
  const { p, err } = needPlayer(pid);
  if (err) return err;
  if (p.hand.length >= S.settings.maxCards) return { status: 409, error: 'En fazla ' + S.settings.maxCards + ' kart alabilirsin.' };
  const i = p.offers.findIndex((c) => c.id === cardId);
  if (i < 0) return { status: 404, error: 'Kart bulunamadı.' };
  const [card] = p.offers.splice(i, 1);
  p.hand.push(card);
  p.offers.push(...newCards(1));
  save(); broadcast();
  return { status: 200 };
}

function dropCard(pid, cardId) {
  const { p, err } = needPlayer(pid);
  if (err) return err;
  const i = p.hand.findIndex((c) => c.id === cardId);
  if (i < 0) return { status: 404, error: 'Kart bulunamadı.' };
  p.hand.splice(i, 1);
  save(); broadcast();
  return { status: 200 };
}

// ---------------------------------------------------------------- oyun akışı (host)

function planSurprises() {
  if (!S.settings.surprises) return [];
  return [[8, 20], [28, 42], [50, 68]].map(([a, b]) => a + crypto.randomInt(b - a + 1));
}

function makeSurprise() {
  const active = activePlayers();
  const solo = active.length > 0 && crypto.randomInt(2) === 0;
  const who = solo ? pick(active).name : null;
  return {
    id: ++rt.celebId,
    kind: 'surprise',
    title: 'SÜRPRİZ KUTUSU',
    who,
    text: solo ? pick(G.SURPRISE_SOLO) : pick(G.SURPRISE_GROUP),
    final: false,
    until: Date.now() + SURPRISE_MS,
  };
}

function startGame() {
  if (S.phase !== 'lobby') return { status: 409, error: 'Oyun zaten başladı.' };
  const players = activePlayers();
  if (players.length === 0) return { status: 409, error: 'Henüz oyuncu yok.' };
  for (const p of players) {
    if (p.hand.length === 0) p.hand = p.offers.length ? [p.offers[0]] : newCards(1);
  }
  for (const p of Object.values(S.players)) p.offers = [];
  S.final = computeFinal();
  S.surpriseAt = planSurprises();
  S.order = G.shuffle(Array.from({ length: 90 }, (_, i) => i + 1));
  S.drawn = [];
  S.winners = { cinko1: null, cinko2: null, tombala: null };
  S.winPids = { cinko1: [], cinko2: [], tombala: [] };
  S.phase = 'playing';
  rt.celebration = null;
  rt.nextDrawAt = Date.now() + S.settings.intervalSec * 1000;
  save(); broadcast();
  return { status: 200 };
}

function drawNext() {
  if (S.phase !== 'playing') return { status: 409, error: 'Oyun şu an çekilişe açık değil.' };
  if (S.drawn.length >= 90) return { status: 409, error: 'Tüm sayılar çekildi.' };
  if (rt.celebration && !rt.celebration.final) rt.celebration = null;

  const n = S.order[S.drawn.length];
  S.drawn.push(n);
  rt.lastDrawAt = Date.now();
  rt.nextDrawAt = Date.now() + S.settings.intervalSec * 1000;

  const drawnSet = new Set(S.drawn);
  const active = activePlayers();
  let celeb = null;
  for (const stage of G.STAGES) {
    if (S.winners[stage]) continue;
    const w = G.findWinners(stage, active, drawnSet);
    if (w.length === 0) break;
    const total = S.final.amounts[stage];
    const each = G.share(total, w.length);
    const list = w.map((x) => ({ name: x.name, card: x.card, cards: x.cards, amount: each }));
    S.winPids[stage] = w.map((x) => x.pid);
    S.winners[stage] = { winners: list, prize: S.prizes[stage], total, at: S.drawn.length, number: n };
    celeb = {
      id: ++rt.celebId,
      kind: 'win',
      stage,
      label: G.STAGE_LABELS[stage],
      prize: S.prizes[stage],
      total,
      winners: list,
      final: stage === 'tombala',
      until: stage === 'tombala' ? null : Date.now() + CELEBRATE_MS,
    };
  }
  if (S.winners.tombala || S.drawn.length >= 90) {
    S.phase = 'finished';
    S.settings.autoDraw = false;
  } else if (!celeb && S.surpriseAt.length && S.drawn.length >= S.surpriseAt[0]) {
    S.surpriseAt.shift();
    celeb = makeSurprise();
  }
  if (celeb) rt.celebration = celeb;
  save(); broadcast();
  return { status: 200, number: n };
}

function openSurprise() {
  if (S.phase !== 'playing') return { status: 409, error: 'Sürpriz kutusu oyun sırasında açılır.' };
  rt.celebration = makeSurprise();
  broadcast();
  return { status: 200 };
}

function dismissCelebration() {
  rt.celebration = null;
  rt.nextDrawAt = Date.now() + AFTER_CELEBRATE_MS;
  broadcast();
  return { status: 200 };
}

function newRound() {
  // Oyun oynandıysa herkesin güncel bakiyesi (giriş - kartlar + kazanç) yeni turun giriş bakiyesi olur
  const carry = {};
  if (S.phase !== 'lobby') for (const p of Object.values(S.players)) carry[p.id] = balanceOf(p).now;
  S.phase = 'lobby';
  S.round += 1;
  S.order = [];
  S.drawn = [];
  S.final = null;
  S.surpriseAt = [];
  for (const p of Object.values(S.players)) if (carry[p.id] !== undefined) p.balance0 = carry[p.id];
  S.winners = { cinko1: null, cinko2: null, tombala: null };
  S.winPids = { cinko1: [], cinko2: [], tombala: [] };
  S.settings.autoDraw = false;
  rt.celebration = null;
  for (const p of Object.values(S.players)) { p.hand = []; p.offers = []; p.spectator = false; p.paid = false; }
  for (const p of Object.values(S.players)) p.offers = newCards(OFFER_COUNT);
  save(); broadcast();
  return { status: 200 };
}

function finishEarly() {
  if (S.phase !== 'playing') return { status: 409, error: 'Oyun zaten bitti.' };
  S.phase = 'finished';
  S.settings.autoDraw = false;
  rt.celebration = null;
  save(); broadcast();
  return { status: 200 };
}

// ---- yedekten geri yükleme (sunucu internette yeniden başladıysa)

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function sanitizeBackup(d) {
  const st = freshState(S.pin);
  if (!['lobby', 'playing', 'finished'].includes(d.phase)) return { error: 'Kayıttaki oyun aşaması geçersiz.' };
  st.phase = d.phase;
  st.round = isInt(d.round, 1, 999) ? d.round : 1;

  const pr = d.prizes && typeof d.prizes === 'object' ? d.prizes : {};
  for (const k of G.STAGES) st.prizes[k] = typeof pr[k] === 'string' ? cleanText(pr[k]) : '';

  const se = d.settings && typeof d.settings === 'object' ? d.settings : {};
  st.settings.maxCards = isInt(se.maxCards, 1, 6) ? se.maxCards : 3;
  st.settings.intervalSec = isInt(se.intervalSec, 3, 60) ? se.intervalSec : 8;
  st.settings.price = isInt(se.price, 0, 100000) ? se.price : 100;
  st.settings.surprises = se.surprises !== false;
  st.settings.autoDraw = false;
  const sp = se.split || {};
  if (isInt(sp.cinko1, 0, 100) && isInt(sp.cinko2, 0, 100) && sp.cinko1 + sp.cinko2 <= 100) {
    st.settings.split = { cinko1: sp.cinko1, cinko2: sp.cinko2, tombala: 100 - sp.cinko1 - sp.cinko2 };
  }

  // sayı sırası ve çekilenler
  const order = Array.isArray(d.order) ? d.order : [];
  if (order.length !== 0) {
    if (order.length !== 90 || new Set(order).size !== 90 || !order.every((n) => isInt(n, 1, 90))) return { error: 'Kayıttaki sayı sırası geçersiz.' };
  }
  const drawn = Array.isArray(d.drawn) ? d.drawn : [];
  if (drawn.length > order.length) return { error: 'Kayıttaki çekilen sayılar geçersiz.' };
  for (let i = 0; i < drawn.length; i++) if (drawn[i] !== order[i]) return { error: 'Kayıttaki çekilen sayılar geçersiz.' };
  if (st.phase !== 'lobby' && order.length === 0) return { error: 'Kayıtta sayı sırası yok.' };
  st.order = order.slice();
  st.drawn = drawn.slice();
  st.surpriseAt = Array.isArray(d.surpriseAt) ? d.surpriseAt.filter((n) => isInt(n, 1, 90)).slice(0, 3) : [];
  st.midnightFired = !!d.midnightFired;

  // oyuncular
  const players = d.players && typeof d.players === 'object' ? d.players : {};
  const ids = Object.keys(players);
  if (ids.length > MAX_PLAYERS) return { error: 'Kayıtta çok fazla oyuncu var.' };
  const names = new Set();
  const cardIds = new Set();
  for (const id of ids) {
    const p = players[id];
    if (!p || typeof p !== 'object' || !/^[a-z0-9]{8,40}$/i.test(id) || p.id !== id) return { error: 'Kayıttaki oyuncu bilgisi geçersiz.' };
    const name = cleanName(p.name);
    if (!name || names.has(nameKey(name))) return { error: 'Kayıttaki oyuncu adları geçersiz.' };
    names.add(nameKey(name));
    const take = (arr, max) => {
      if (!Array.isArray(arr) || arr.length > max) return null;
      const out = [];
      for (const c of arr) {
        const v = G.validCard(c);
        if (!v || cardIds.has(v.id)) return null;
        cardIds.add(v.id);
        out.push(v);
      }
      return out;
    };
    const hand = take(p.hand, 6);
    const offers = take(st.phase === 'lobby' ? p.offers : [], 12);
    if (!hand || !offers) return { error: 'Kayıttaki kartlar geçersiz.' };
    st.players[id] = {
      id, name, hand, offers, spectator: !!p.spectator, paid: !!p.paid, joinedAt: isInt(p.joinedAt, 0, 1e15) ? p.joinedAt : Date.now(),
      balance0: isInt(p.balance0, -1e9, 1e9) ? p.balance0 : 0,
    };
  }
  st.settings.callerId = typeof se.callerId === 'string' && st.players[se.callerId] ? se.callerId : '';

  // kazananlar ve kilitlenen havuz
  const w = d.winners && typeof d.winners === 'object' ? d.winners : {};
  for (const k of G.STAGES) {
    const x = w[k];
    if (!x || typeof x !== 'object' || !Array.isArray(x.winners) || x.winners.length > MAX_PLAYERS) continue;
    const wp = d.winPids && Array.isArray(d.winPids[k]) ? d.winPids[k] : [];
    const list = [], pids = [];
    x.winners.forEach((y, i) => {
      const name = cleanName(y && y.name);
      if (!name) return;
      // kazananın oyuncu kimliği: kayıttan, yoksa ya da geçersizse addan bulunur
      let pid = typeof wp[i] === 'string' && st.players[wp[i]] ? wp[i] : '';
      if (!pid) { const f = Object.values(st.players).find((q) => nameKey(q.name) === nameKey(name)); pid = f ? f.id : ''; }
      list.push({ name, card: isInt(y.card, 1, 6) ? y.card : 1, cards: isInt(y.cards, 1, 6) ? y.cards : 1, amount: isInt(y.amount, 0, 1e9) ? y.amount : 0 });
      pids.push(pid);
    });
    if (!list.length) continue;
    st.winPids[k] = pids;
    st.winners[k] = {
      winners: list, prize: typeof x.prize === 'string' ? cleanText(x.prize) : '', total: isInt(x.total, 0, 1e9) ? x.total : 0,
      at: isInt(x.at, 0, 90) ? x.at : 0, number: isInt(x.number, 0, 90) ? x.number : 0,
    };
  }
  const f = d.final;
  if (f && typeof f === 'object' && f.amounts && isInt(f.price, 0, 100000) && isInt(f.totalCards, 0, 1000) && isInt(f.pot, 0, 1e9)) {
    const am = {};
    for (const k of G.STAGES) am[k] = isInt(f.amounts[k], 0, 1e9) ? f.amounts[k] : 0;
    st.final = { price: f.price, totalCards: f.totalCards, pot: f.pot, amounts: am, split: Object.assign({}, st.settings.split) };
  }
  return { state: st };
}

function restoreBackup(b) {
  const d = b && b.backup;
  if (!d || typeof d !== 'object' || d.v !== 1) return { status: 400, error: 'Kayıt geçersiz.' };
  if (S.phase !== 'lobby' || S.drawn.length > 0) return { status: 409, error: 'Sunucuda zaten devam eden bir oyun var.' };
  const r = sanitizeBackup(d);
  if (r.error) return { status: 400, error: r.error };
  S = r.state;
  if (S.phase !== 'lobby' && !S.final) S.final = computeFinal();
  rt.celebration = null;
  rt.midnight = null;
  rt.nextDrawAt = Date.now() + AFTER_CELEBRATE_MS;
  save(); broadcast();
  return { status: 200 };
}

function resetAll() {
  const keepMidnight = S.midnightFired;
  S = freshState(S.pin);
  S.midnightFired = keepMidnight;
  rt.celebration = null;
  save(); broadcast();
  return { status: 200 };
}

function kick(pid) {
  if (!S.players[pid]) return { status: 404, error: 'Oyuncu bulunamadı.' };
  delete S.players[pid];
  if (S.settings.callerId === pid) S.settings.callerId = '';
  save(); broadcast();
  return { status: 200 };
}

function setPaid(pid, paid) {
  const p = S.players[pid];
  if (!p) return { status: 404, error: 'Oyuncu bulunamadı.' };
  p.paid = !!paid;
  save(); broadcast();
  return { status: 200 };
}

// Çekiliş yöntemi: 'host' (sunucu çeker), 'player' (seçilen oyuncu çeker), 'auto' (sayılar kendiliğinden çekilir)
function setDrawMode(mode, pid) {
  if (mode === 'player') {
    if (!S.players[pid]) return { status: 404, error: 'Oyuncu bulunamadı.' };
    S.settings.callerId = pid;
    S.settings.autoDraw = false;
  } else if (mode === 'auto') {
    S.settings.callerId = '';
    setAuto(true);
  } else if (mode === 'host') {
    S.settings.callerId = '';
    S.settings.autoDraw = false;
  } else {
    return { status: 400, error: 'Geçersiz çekiliş yöntemi.' };
  }
  save(); broadcast();
  return { status: 200 };
}

// Seçilen oyuncunun telefonundaki SAYI ÇEK düğmesi
function playerDraw(pid) {
  const p = S.players[String(pid || '')];
  if (!p) return { status: 404, error: 'Oyuncu bulunamadı.' };
  if (!S.settings.callerId || S.settings.callerId !== p.id) return { status: 403, error: 'Sayıyı çekme sırası sende değil.' };
  if (S.settings.autoDraw) return { status: 409, error: 'Otomatik çekiliş açık, sayılar kendiliğinden çekiliyor.' };
  if (S.phase !== 'playing') return { status: 409, error: S.phase === 'lobby' ? 'Oyun henüz başlamadı.' : 'Oyun bitti.' };
  if (Date.now() - rt.lastDrawAt < PLAYER_DRAW_GAP_MS) return { status: 429, error: 'Az önce sayı çekildi, bir saniye bekle.' };
  return drawNext();
}

// Sunucu, yanlış yazılan giriş bakiyesini düzeltebilir
function setBalance(pid, value) {
  const p = S.players[pid];
  if (!p) return { status: 404, error: 'Oyuncu bulunamadı.' };
  if (!Number.isFinite(+value)) return { status: 400, error: 'Geçerli bir tutar yaz.' };
  p.balance0 = clamp(Math.round(+value), -MAX_BALANCE, MAX_BALANCE);
  save(); broadcast();
  return { status: 200 };
}

function setAuto(on) {
  S.settings.autoDraw = !!on;
  if (on) { S.settings.callerId = ''; rt.nextDrawAt = Date.now() + 1500; }   // otomatikte çekiliş kimseye bağlı değildir
}

function applySettings(b) {
  const st = S.settings;
  if (b.prizes && typeof b.prizes === 'object') {
    for (const k of G.STAGES) if (typeof b.prizes[k] === 'string') S.prizes[k] = cleanText(b.prizes[k]);
  }
  if (S.phase === 'lobby') {
    if (b.maxCards != null) {
      st.maxCards = clamp(parseInt(b.maxCards, 10) || 1, 1, 6);
      for (const p of Object.values(S.players)) p.hand = p.hand.slice(0, st.maxCards);
    }
    if (b.price != null) st.price = clamp(parseInt(b.price, 10) || 0, 0, 100000);
    if (b.split && typeof b.split === 'object') {
      const c1 = clamp(parseInt(b.split.cinko1, 10) || 0, 0, 100);
      const c2 = clamp(parseInt(b.split.cinko2, 10) || 0, 0, 100 - c1);
      st.split = { cinko1: c1, cinko2: c2, tombala: 100 - c1 - c2 };
    }
    if (typeof b.surprises === 'boolean') st.surprises = b.surprises;
  }
  if (b.intervalSec != null) st.intervalSec = clamp(parseInt(b.intervalSec, 10) || 8, 3, 60);
  if (typeof b.autoDraw === 'boolean') setAuto(b.autoDraw);
  save(); broadcast();
  return { status: 200 };
}

// Her yarım saniyede: kutlama süresi doldu mu, gece yarısı geldi mi, otomatik çekiliş zamanı geldi mi
setInterval(() => {
  const now = Date.now();
  const c = rt.celebration;
  if (c && c.until && now >= c.until) {
    rt.celebration = null;
    rt.nextDrawAt = now + AFTER_CELEBRATE_MS;
    broadcast();
  }
  if (!S.midnightFired && now >= NEW_YEAR_AT && now < NEW_YEAR_AT + 60000) {
    S.midnightFired = true;
    rt.midnight = { id: ++rt.celebId, until: now + MIDNIGHT_MS };
    save(); broadcast();
  } else if (rt.midnight && now >= rt.midnight.until) {
    rt.midnight = null;
    rt.nextDrawAt = now + AFTER_CELEBRATE_MS;
    broadcast();
  }
  if (S.phase === 'playing' && S.settings.autoDraw && !rt.celebration && !rt.midnight && now >= rt.nextDrawAt) drawNext();
}, 500);

// ---------------------------------------------------------------- HTTP

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};
const PAGES = { '/': 'index.html', '/tv': 'tv.html', '/t': 'tv.html', '/host': 'host.html', '/h': 'host.html' };

const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };

function json(res, status, obj) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC));
  res.end(JSON.stringify(obj));
}

function serveStatic(res, pathname) {
  let rel;
  try { rel = PAGES[pathname] || decodeURIComponent(pathname).replace(/^\/+/, ''); } catch (e) { return json(res, 400, { error: 'Geçersiz adres.' }); }
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return json(res, 403, { error: 'Yasak.' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'Sayfa bulunamadı.' });
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, Object.assign({
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.woff2' ? 'public, max-age=86400' : 'no-store',
    }, SEC));
    res.end(data);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 400000) { reject(new Error('too big')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function reply(res, r) {
  json(res, r.status || 200, r.error ? { error: r.error } : Object.assign({ ok: true }, r, { status: undefined }));
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (req.method === 'GET') {
    if (p === '/events') return handleEvents(req, res, url);
    if (p === '/healthz') { res.writeHead(200, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, SEC)); return res.end('ok'); }
    if (p === '/robots.txt') { res.writeHead(200, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, SEC)); return res.end('User-agent: *\nDisallow: /\n'); }
    if (p === '/api/info') return json(res, 200, info(req));
    if (p === '/api/local-pin') {
      return isLocal(req) ? json(res, 200, { pin: S.pin }) : json(res, 403, { error: 'PIN sadece bu bilgisayarda otomatik gelir.' });
    }
    return serveStatic(res, p);
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Desteklenmiyor.' });

  rt.lastActive = Date.now();
  let b;
  try { b = await readBody(req); } catch (e) { return json(res, 400, { error: 'Geçersiz istek.' }); }

  if (p === '/api/join') return reply(res, join(b.pid, b.name, b.balance));
  if (p === '/api/draw') return reply(res, playerDraw(b.pid));
  if (p === '/api/refresh') return reply(res, refreshOffers(b.pid));
  if (p === '/api/pick') return reply(res, pickCard(b.pid, b.cardId));
  if (p === '/api/drop') return reply(res, dropCard(b.pid, b.cardId));

  if (p.startsWith('/api/host/')) {
    const ok = checkPin(req, req.headers['x-pin']);
    if (ok !== true) return json(res, ok.status, { error: ok.error });
    switch (p) {
      case '/api/host/settings': return reply(res, applySettings(b));
      case '/api/host/start': return reply(res, startGame());
      case '/api/host/draw': return reply(res, drawNext());
      case '/api/host/auto': setAuto(!!b.on); save(); broadcast(); return reply(res, { status: 200 });
      case '/api/host/dismiss': return reply(res, dismissCelebration());
      case '/api/host/surprise': return reply(res, openSurprise());
      case '/api/host/finish': return reply(res, finishEarly());
      case '/api/host/newround': return reply(res, newRound());
      case '/api/host/reset': return reply(res, resetAll());
      case '/api/host/kick': return reply(res, kick(b.pid));
      case '/api/host/paid': return reply(res, setPaid(b.pid, b.paid));
      case '/api/host/drawmode': return reply(res, setDrawMode(b.mode, b.pid));
      case '/api/host/balance': return reply(res, setBalance(b.pid, b.balance));
      case '/api/host/restore': return reply(res, restoreBackup(b));
      default: return json(res, 404, { error: 'Bilinmeyen işlem.' });
    }
  }
  return json(res, 404, { error: 'Bilinmeyen işlem.' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(() => { try { json(res, 500, { error: 'Sunucu hatası.' }); } catch (e) { /* yoksay */ } });
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error('\nPort ' + PORT + ' başka bir program tarafından kullanılıyor.');
    console.error('Tombala zaten açık olabilir. Değilse farklı bir port dene:  PORT=3001 node server.js\n');
  } else {
    console.error(e);
  }
  process.exit(1);
});

// Ücretsiz barındırmalar 15 dk gelen istek olmazsa sunucuyu uyutur. Oyun sürerken (ya da son 2 saatte biri
// bir işlem yaptıysa) sunucu kendi adresine düzenli istek atarak uyanık kalır.
if (SELF_URL) {
  setInterval(() => {
    if (S.phase !== 'playing' && Date.now() - rt.lastActive > 2 * 3600 * 1000) return;
    try {
      const u = new URL('/healthz', SELF_URL);
      const r = (u.protocol === 'https:' ? https : http).get(u, { headers: { 'user-agent': 'tombala-keepalive' } }, (resp) => resp.resume());
      r.on('error', () => {});
      r.setTimeout(10000, () => r.destroy());
    } catch (e) { /* yoksay */ }
  }, 8 * 60 * 1000);
}

server.listen(PORT, '0.0.0.0', () => {
  const i = info();
  const line = '-'.repeat(64);
  console.log('\n' + line);
  console.log('  2027 YILBAŞI TOMBALASI hazır');
  console.log(line);
  console.log('  Büyük ekran (TV tarayıcısı / yansıtılan sekme) :  ' + i.tv);
  console.log('  Oyuncular (QR kodu büyük ekranda çıkar)        :  ' + i.join);
  console.log('  Sunucu paneli (oyunu yöneten kişi)             :  ' + i.host);
  console.log('  Sunucu paneli PIN\'i                            :  ' + S.pin + (HOSTED ? '' : '   (bu bilgisayarda otomatik girilir)'));
  if (i.ips.length > 1) console.log('  Diğer ağ adresleri: ' + i.ips.slice(1).join(', '));
  if (!i.ips.length) console.log('  Uyarı: yerel ağ adresi bulunamadı. Bilgisayarın Wi-Fi\'ye bağlı olduğundan emin ol.');
  console.log(line + '\n  Kapatmak için Ctrl+C\n');
});
