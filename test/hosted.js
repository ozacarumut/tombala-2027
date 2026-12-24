'use strict';
// node test/hosted.js : internette (proxy arkasında) çalışma ile ilgili davranışlar:
// adres tespiti, PIN koruması, PIN'in dışarı sızmaması, yedekten geri yükleme.
const assert = require('assert');
const { spawn } = require('child_process');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let nextPort = 35000 + Math.floor(Math.random() * 1000);

function startServer(extraEnv, stateName) {
  const port = nextPort++;
  const state = path.join(os.tmpdir(), 'tombala-hosted-' + process.pid + '-' + stateName + '.json');
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { PORT: String(port), STATE_FILE: state, PIN: '654321' }, extraEnv || {}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (String(d).includes('hazır')) resolve({ child, port, base: 'http://127.0.0.1:' + port, state }); });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('exit', (c) => reject(new Error('sunucu kapandı ' + c)));
    setTimeout(() => reject(new Error('sunucu açılmadı')), 5000);
  });
}

// fetch, Host başlığını değiştirmeye izin vermez; ham http ile istek at
function raw(srv, method, p, headers, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: srv.port, path: p, method, headers: Object.assign({}, headers) }, (res) => {
      let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) { /* düz metin */ } resolve({ status: res.statusCode, text: b, json: j, headers: res.headers }); });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
const post = (srv, p, body, headers) => raw(srv, 'POST', p, Object.assign({ 'Content-Type': 'application/json' }, headers), body || {});
const hostPost = (srv, p, body) => post(srv, '/api/host/' + p, body, { 'x-pin': '654321' });
const kill = (srv) => new Promise((r) => { srv.child.removeAllListeners('exit'); srv.child.on('exit', r); srv.child.kill(); });

function readSse(srv, query, ms = 1500) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: srv.port, path: '/events?' + query }, (res) => {
      if (res.statusCode !== 200) { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, data: null })); return; }
      let buf = '';
      res.on('data', (c) => {
        buf += c;
        const i = buf.indexOf('\n\n', buf.indexOf('event: state'));
        if (buf.includes('event: state') && i >= 0) {
          const line = buf.split('\n').find((l) => l.startsWith('data: '));
          req.destroy();
          resolve({ status: 200, data: JSON.parse(line.slice(6)) });
        }
      });
    });
    req.on('error', () => {});
    setTimeout(() => { req.destroy(); reject(new Error('sse zaman aşımı')); }, ms + 2000);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function proxyAndPin() {
  // 1) Yerel çalışma: bu bilgisayardan PIN otomatik gelir, proxy/tünel başlığı varsa asla gelmez
  let srv = await startServer({});
  try {
    assert.strictEqual((await raw(srv, 'GET', '/api/local-pin', {})).status, 200, 'yerelde PIN gelmeli');
    assert.strictEqual((await raw(srv, 'GET', '/api/local-pin', { 'X-Forwarded-For': '203.0.113.5' })).status, 403, 'proxy başlığıyla PIN verilmemeli');
    assert.strictEqual((await raw(srv, 'GET', '/api/local-pin', { 'CF-Connecting-IP': '203.0.113.5' })).status, 403, 'Cloudflare tüneliyle PIN verilmemeli');
    assert.strictEqual((await raw(srv, 'GET', '/api/local-pin', { Host: 'abc-def.trycloudflare.com' })).status, 403, 'tünel adresiyle PIN verilmemeli');
    assert.strictEqual((await raw(srv, 'GET', '/api/local-pin', { Host: 'localhost:' + srv.port })).status, 200);
    assert.strictEqual((await raw(srv, 'GET', '/healthz', {})).text, 'ok');
    assert.ok((await raw(srv, 'GET', '/robots.txt', {})).text.includes('Disallow: /'));
    const h = (await raw(srv, 'GET', '/', {})).headers;
    assert.strictEqual(h['x-content-type-options'], 'nosniff');

    // adres tespiti: proxy arkasında https adresi ve çevrimiçi işareti
    const i = (await raw(srv, 'GET', '/api/info', { 'X-Forwarded-For': '203.0.113.5', 'X-Forwarded-Host': 'tombala-2027.onrender.com', 'X-Forwarded-Proto': 'https' })).json;
    assert.strictEqual(i.join, 'https://tombala-2027.onrender.com/');
    assert.strictEqual(i.tv, 'https://tombala-2027.onrender.com/tv');
    assert.strictEqual(i.online, true);
    // sahte/bozuk host başlığı adres olarak kabul edilmemeli
    const j = (await raw(srv, 'GET', '/api/info', { 'X-Forwarded-For': '203.0.113.5', 'X-Forwarded-Host': 'x.com/"><script>' })).json;
    assert.ok(/^http:\/\//.test(j.join), 'bozuk host başlığı yok sayılmalı: ' + j.join);
    const k = (await raw(srv, 'GET', '/api/info', {})).json;
    assert.strictEqual(k.online, false);
    // host paneli de aynı adresi görür
    const hs = await readSse(srv, 'role=host&pin=654321');
    assert.ok(/^http:\/\//.test(hs.data.host.urls.join));
  } finally { await kill(srv); }

  // 2) Barındırma modu: PIN hiçbir koşulda otomatik verilmez, adres RENDER_EXTERNAL_URL'den gelir
  srv = await startServer({ RENDER: 'true', RENDER_EXTERNAL_URL: 'https://tombala-2027.onrender.com' });
  try {
    assert.strictEqual((await raw(srv, 'GET', '/api/local-pin', {})).status, 403, 'barındırmada PIN verilmemeli');
    assert.strictEqual((await raw(srv, 'GET', '/api/info', {})).json.join, 'https://tombala-2027.onrender.com/');
  } finally { await kill(srv); }

  // 3) PIN deneme sınırı: 10 yanlış denemeden sonra doğru PIN bile bir süre reddedilir
  srv = await startServer({});
  try {
    const hdr = { 'CF-Connecting-IP': '198.51.100.7' };
    for (let n = 0; n < 10; n++) assert.strictEqual((await post(srv, '/api/host/start', {}, Object.assign({ 'x-pin': 'yanlis' + n }, hdr))).status, 403);
    assert.strictEqual((await post(srv, '/api/host/start', {}, Object.assign({ 'x-pin': 'yanlis' }, hdr))).status, 429, 'sınır aşılınca 429 gelmeli');
    assert.strictEqual((await post(srv, '/api/host/settings', {}, Object.assign({ 'x-pin': '654321' }, hdr))).status, 429, 'kilitliyken doğru PIN de reddedilmeli');
    assert.strictEqual((await readSse(srv, 'role=host&pin=654321', 500).catch(() => ({ status: 0 }))).status === 200, true, 'başka adres etkilenmemeli (başlıksız yerel istek)');
    assert.strictEqual((await post(srv, '/api/host/settings', {}, { 'x-pin': '654321', 'CF-Connecting-IP': '198.51.100.8' })).status, 200, 'başka IP etkilenmemeli');
  } finally { await kill(srv); }
  console.log('  proxy / PIN / adres denetimleri tamam');
}

async function backupRestore() {
  let srv = await startServer({}, 'a');
  let backup, boot1, hands, drawnCount, balances;
  try {
    const pids = ['pidAAAAAAAA1', 'pidBBBBBBBB2', 'pidCCCCCCCC3'];
    const names = ['Ayşe', 'Mert', 'Ece'];
    for (let i = 0; i < 3; i++) assert.strictEqual((await post(srv, '/api/join', { pid: pids[i], name: names[i], balance: 1000 * (i + 1) })).status, 200);
    for (let i = 0; i < 3; i++) {
      const me = (await readSse(srv, 'role=player&pid=' + pids[i])).data.me;
      for (let k = 0; k <= i; k++) {
        const cur = (await readSse(srv, 'role=player&pid=' + pids[i])).data.me;
        assert.strictEqual((await post(srv, '/api/pick', { pid: pids[i], cardId: cur.offers[0].id })).status, 200);
      }
      assert.ok(me);
    }
    await hostPost(srv, 'settings', { price: 200, prizes: { cinko1: 'Çikolata' } });
    assert.strictEqual((await hostPost(srv, 'start')).status, 200);
    assert.strictEqual((await hostPost(srv, 'drawmode', { mode: 'player', pid: pids[1] })).status, 200);
    // 1. çinko çıkana kadar çek (kazanç bakiyeye yazılmış olmalı)
    let pubNow;
    do {
      assert.strictEqual((await hostPost(srv, 'draw')).status, 200);
      pubNow = (await readSse(srv, 'role=tv')).data.pub;
    } while (!pubNow.winners.cinko1);
    drawnCount = pubNow.drawn.length;
    await hostPost(srv, 'dismiss');
    const hs = await readSse(srv, 'role=host&pin=654321');
    backup = hs.data.host.backup;
    boot1 = hs.data.pub.boot;
    balances = hs.data.host.players.map((p) => ({ name: p.name, balance: p.balance }));
    assert.ok(balances.some((b) => b.balance.won > 0), 'kazanan oyuncunun bakiyesine ödül eklenmeli');
    assert.strictEqual(backup.drawn.length, drawnCount);
    assert.strictEqual(Object.keys(backup.players).length, 3);
    assert.strictEqual(hs.data.pub.money.pot, (1 + 2 + 3) * 200);
    hands = {};
    for (const id of Object.keys(backup.players)) hands[id] = JSON.stringify(backup.players[id].hand);
  } finally { await kill(srv); }

  // yeni (boş) sunucu: durum kaybolmuş
  srv = await startServer({}, 'b-' + Date.now());
  try {
    const fresh = (await readSse(srv, 'role=host&pin=654321')).data;
    assert.notStrictEqual(fresh.pub.boot, boot1, 'her açılışta boot kimliği değişmeli');
    assert.strictEqual(fresh.pub.drawn.length, 0);
    assert.strictEqual(fresh.pub.players.length, 0);

    // bozuk kayıtlar reddedilmeli
    const clone = () => JSON.parse(JSON.stringify(backup));
    const tests = {
      'sürüm yok': Object.assign(clone(), { v: 2 }),
      'karışık sayı sırası': Object.assign(clone(), { order: backup.order.slice().reverse() }),
      'tekrarlı sayı': Object.assign(clone(), { order: backup.order.map((n, i) => (i === 5 ? backup.order[4] : n)) }),
      'geçersiz aşama': Object.assign(clone(), { phase: 'bitti' }),
    };
    const badCard = clone(); const first = Object.keys(badCard.players)[0];
    badCard.players[first].hand[0].rows[0] = badCard.players[first].hand[0].rows[1].slice();   // kopya satır: kural bozulur
    tests['bozuk kart'] = badCard;
    const bigHand = clone(); bigHand.players[first].hand = Array(7).fill(bigHand.players[first].hand[0]);
    tests['çok kart'] = bigHand;
    for (const [name, b] of Object.entries(tests)) {
      const r = await hostPost(srv, 'restore', { backup: b });
      assert.strictEqual(r.status, 400, 'reddedilmeli: ' + name + ' -> ' + r.status);
    }
    assert.strictEqual((await hostPost(srv, 'restore', {})).status, 400);

    // geçerli kayıt geri yüklenir
    const ok = await hostPost(srv, 'restore', { backup });
    assert.strictEqual(ok.status, 200, JSON.stringify(ok.json));
    const after = (await readSse(srv, 'role=host&pin=654321')).data;
    assert.strictEqual(after.pub.phase, 'playing');
    assert.deepStrictEqual(after.pub.drawn, backup.drawn);
    assert.strictEqual(after.pub.money.pot, 1200);
    assert.strictEqual(after.pub.prizes.cinko1, 'Çikolata');
    assert.strictEqual(after.pub.settings.autoDraw, false);
    assert.strictEqual(after.pub.caller, 'Mert', 'sayıyı çeken oyuncu yedekten geri gelmeli');
    assert.deepStrictEqual(after.host.players.map((p) => ({ name: p.name, balance: p.balance })), balances, 'bakiyeler (giriş, kart, kazanç) aynı kalmalı');
    for (const id of Object.keys(hands)) {
      const me = (await readSse(srv, 'role=player&pid=' + id)).data.me;
      assert.ok(me, 'oyuncu geri gelmeli');
      assert.strictEqual(JSON.stringify(me.hand), hands[id], 'kartlar aynı kalmalı');
    }
    // oyun kaldığı yerden devam eder: sıradaki sayı, kayıttaki sıranın 26. sayısı
    const next = await hostPost(srv, 'draw');
    assert.strictEqual(next.status, 200);
    assert.strictEqual(next.json.number, backup.order[drawnCount], 'çekiliş kaldığı yerden sürmeli');

    // devam eden oyunun üstüne tekrar yükleme yapılamaz
    assert.strictEqual((await hostPost(srv, 'restore', { backup })).status, 409);
  } finally { await kill(srv); }

  // kazananların kimlik kaydı (winPids) yoksa ya da bozuksa, bakiye kazananın adından yeniden bulunur;
  // bozuk bakiye ve çekici değerleri temizlenir
  srv = await startServer({}, 'c-' + Date.now());
  try {
    const b2 = JSON.parse(JSON.stringify(backup));
    delete b2.winPids;
    for (const id of Object.keys(b2.players)) b2.players[id].balance0 = id === 'pidAAAAAAAA1' ? 'çok' : b2.players[id].balance0;
    b2.settings.callerId = 'yokyokyokyokyok';
    assert.strictEqual((await hostPost(srv, 'restore', { backup: b2 })).status, 200);
    const h2 = (await readSse(srv, 'role=host&pin=654321')).data;
    assert.strictEqual(h2.pub.caller, '', 'olmayan çekici temizlenmeli');
    const ayse = h2.host.players.find((p) => p.name === 'Ayşe').balance;
    assert.strictEqual(ayse.entry, 0, 'bozuk giriş bakiyesi 0 olmalı');
    for (const want of balances.filter((b) => b.name !== 'Ayşe')) {
      assert.deepStrictEqual(h2.host.players.find((p) => p.name === want.name).balance, want.balance, 'kazanç ad üzerinden bulunmalı: ' + want.name);
    }
    assert.strictEqual(ayse.won, balances.find((b) => b.name === 'Ayşe').balance.won);
  } finally { await kill(srv); }
  console.log('  yedekten geri yükleme tamam');
}

(async () => {
  await proxyAndPin();
  await backupRestore();
  console.log('hosted.js: tamam');
})().catch((e) => { console.error(e); process.exit(1); });
