'use strict';
// node test/e2e.js  : sunucuyu gerçekten başlatıp 4 oyunculu bir oyunu baştan sona oynatır.
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = 34000 + Math.floor(Math.random() * 1000);
const BASE = 'http://127.0.0.1:' + PORT;
const STATE = path.join(os.tmpdir(), 'tombala-e2e-' + process.pid + '.json');
const PIN = '4321';

function startServer(extraEnv) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, env: Object.assign({}, process.env, { PORT: String(PORT), STATE_FILE: STATE, PIN }, extraEnv || {}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (String(d).includes('hazır')) resolve(child); });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('exit', (c) => reject(new Error('sunucu kapandı ' + c)));
    setTimeout(() => reject(new Error('sunucu açılmadı')), 5000);
  });
}

async function post(p, body, pin) {
  const r = await fetch(BASE + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, pin ? { 'x-pin': pin } : {}), body: JSON.stringify(body || {}) });
  return { status: r.status, data: await r.json() };
}
const host = (p, b) => post('/api/host/' + p, b, PIN);

function sse(query) {
  const ctl = new AbortController();
  const c = { latest: null, waiters: [], close: () => ctl.abort() };
  (async () => {
    const res = await fetch(BASE + '/events?' + query, { signal: ctl.signal });
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = block.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        c.latest = JSON.parse(line.slice(6));
        c.waiters = c.waiters.filter((w) => { if (w.pred(c.latest)) { w.res(c.latest); return false; } return true; });
      }
    }
  })().catch(() => {});
  c.until = (pred, ms = 4000) => new Promise((resolve, reject) => {
    if (c.latest && pred(c.latest)) return resolve(c.latest);
    const w = { pred, res: resolve };
    c.waiters.push(w);
    setTimeout(() => reject(new Error('zaman aşımı: ' + query + ' son durum: ' + JSON.stringify(c.latest && (c.latest.me ? { balance: c.latest.me.balance, hand: c.latest.me.hand.length } : c.latest.host ? 'host' : 'pub')))), ms);
  });
  return c;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rowsDone = (card, drawn) => card.rows.filter((row) => row.every((n) => n === null || drawn.has(n))).length;

async function mainGame() {
  let srv = await startServer();
  try {
    // --- yetki ve sayfalar
    assert.strictEqual((await fetch(BASE + '/')).status, 200);
    assert.strictEqual((await fetch(BASE + '/tv')).status, 200);
    assert.strictEqual((await fetch(BASE + '/host')).status, 200);
    // dizin dışına çıkma denemeleri engellenmeli
    for (const bad of ['/%2e%2e/server.js', '/..%2fserver.js', '/fonts/../../server.js']) {
      const body = await new Promise((resolve) => {
        require('http').get({ host: '127.0.0.1', port: PORT, path: bad }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve(b)); });
      });
      assert.ok(!body.includes('createServer'), 'sunucu kaynak kodu sızdı: ' + bad);
    }
    assert.strictEqual((await post('/api/host/start', {}, 'yanlis')).status, 403, 'PIN olmadan host işlemi olmamalı');
    assert.strictEqual((await fetch(BASE + '/api/local-pin')).status, 200, 'bu bilgisayarda PIN otomatik gelmeli');

    const tv = sse('role=tv');
    const hostC = sse('role=host&pin=' + PIN);
    await tv.until((d) => d.pub.phase === 'lobby');
    const bad = await fetch(BASE + '/events?role=host&pin=0000');
    assert.strictEqual(bad.status, 403);

    // --- oyuncular
    const names = ['Ayşe', 'Mert', 'Ece', 'Can'];
    const pids = names.map((_, i) => 'pid' + i + 'abcdefgh');
    const clients = pids.map((pid) => sse('role=player&pid=' + pid));
    const entry = [1000, 500, 2000, 50];
    for (let i = 0; i < 4; i++) assert.strictEqual((await post('/api/join', { pid: pids[i], name: names[i], balance: entry[i] })).status, 200);
    assert.strictEqual((await post('/api/join', { pid: 'baska12345678', name: 'ayşe' })).status, 409, 'aynı isim kabul edilmemeli');
    await clients[3].until((d) => d.me && d.me.offers.length === 6);
    for (let i = 0; i < 4; i++) {
      const b = (await clients[i].until((d) => d.me)).me.balance;
      assert.deepStrictEqual(b, { entry: entry[i], cost: 0, won: 0, now: entry[i] }, 'giriş bakiyesi oyuncuda görünmeli');
    }
    // giriş bakiyesi yazısı temizlenir: nokta/harf atılır, eksi ve çok büyük değerler sınırlanır
    const odd = [['j1abcdefgh', 'Bir', '1.250', 1250], ['j2abcdefgh', 'Iki', -40, 0], ['j3abcdefgh', 'Uc', 99999999999, 10000000], ['j4abcdefgh', 'Dort', 'abc', 0], ['j5abcdefgh', 'Bes', '', 0]];
    for (const [pid, nm, val, want] of odd) {
      assert.strictEqual((await post('/api/join', { pid, name: nm, balance: val })).status, 200);
      const c = sse('role=player&pid=' + pid);
      assert.strictEqual((await c.until((d) => d.me)).me.balance.entry, want, 'bakiye girişi: ' + JSON.stringify(val));
      c.close();
      assert.strictEqual((await host('kick', { pid })).status, 200);
    }

    // --- ayarlar ve havuz
    await host('settings', { price: 100, maxCards: 3, prizes: { cinko1: 'Çikolata', cinko2: '', tombala: 'Büyük hediye' } });
    await host('settings', { split: { cinko1: 20, cinko2: 30, tombala: 50 } });

    // Ayşe 2 kart, Mert 1, Ece 3, Can hiç seçmesin (1 kart otomatik verilir)
    const want = [2, 1, 3, 0];
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < want[i]; k++) {
        const me = (await clients[i].until((d) => d.me)).me;
        const r = await post('/api/pick', { pid: pids[i], cardId: me.offers[0].id });
        assert.strictEqual(r.status, 200);
        await clients[i].until((d) => d.me.hand.length === k + 1);
      }
    }
    const over = await post('/api/pick', { pid: pids[2], cardId: (await clients[2].until((d) => d.me)).me.offers[0] && 'yok' });
    assert.ok(over.status === 409 || over.status === 404);
    let pub = (await tv.until((d) => d.pub.money.totalCards === 6)).pub;
    assert.strictEqual(pub.money.pot, 600);
    // kart alınca bakiye düşer (Ayşe 2 kart: -200)
    const a1 = (await clients[0].until((d) => d.me && d.me.balance.cost === 200)).me.balance;
    assert.deepStrictEqual(a1, { entry: 1000, cost: 200, won: 0, now: 800 });
    // herkese açık durumda başkasının bakiyesi ya da kimliği olmamalı
    const leak = JSON.stringify(tv.latest);
    for (const pid of pids) assert.ok(!leak.includes(pid), 'oyuncu kimliği herkese açık durumda görünmemeli');
    assert.ok(!/balance|callerId/.test(leak), 'bakiye ve çekici kimliği TV durumunda olmamalı');

    // --- başlat: kartı olmayan Can'a 1 kart verilir => 7 kart, 700 TL
    assert.strictEqual((await host('start')).status, 200);
    pub = (await tv.until((d) => d.pub.phase === 'playing')).pub;
    assert.strictEqual(pub.money.totalCards, 7);
    assert.strictEqual(pub.money.pot, 700);
    assert.deepStrictEqual(pub.money.amounts, { cinko1: 140, cinko2: 210, tombala: 350 });
    assert.strictEqual(pub.money.amounts.cinko1 + pub.money.amounts.cinko2 + pub.money.amounts.tombala, 700);
    assert.strictEqual((await host('start')).status, 409, 'ikinci kez başlatılamaz');
    assert.strictEqual((await post('/api/pick', { pid: pids[0], cardId: 'x' })).status, 409, 'oyun başlayınca kart seçilemez');

    const hands = [];
    for (let i = 0; i < 4; i++) hands.push((await clients[i].until((d) => d.me && d.me.hand.length >= 1)).me.hand);
    assert.deepStrictEqual(hands.map((h) => h.length), [2, 1, 3, 1]);
    const allKeys = hands.flat().map((c) => JSON.stringify(c.rows));
    assert.strictEqual(new Set(allKeys).size, 7, 'kartlar benzersiz olmalı');

    // --- baştan sona oyna
    const seen = { surprise: 0, win: [] };
    let drawn = new Set();
    const expected = {}; // aşama -> ilk kazandığı çekiliş
    for (let k = 1; k <= 90; k++) {
      const r = await host('draw');
      assert.strictEqual(r.status, 200, 'çekiliş ' + k);
      const n = r.data.number;
      assert.ok(!drawn.has(n), 'aynı sayı iki kez çıkmamalı');
      drawn.add(n);
      pub = (await tv.until((d) => d.pub.drawn.length === k)).pub;
      assert.strictEqual(pub.last, n);

      // bağımsız kontrol
      for (const [stage, need] of [['cinko1', 1], ['cinko2', 2], ['tombala', 3]]) {
        if (expected[stage]) continue;
        const names = [];
        hands.forEach((hand, pi) => hand.forEach((card) => { if (rowsDone(card, drawn) >= need) names.push(['Ayşe', 'Mert', 'Ece', 'Can'][pi]); }));
        if (!names.length) break;
        expected[stage] = { at: k, names: [...new Set(names)].sort() };
        const w = pub.winners[stage];
        assert.ok(w, stage + ' kazananı ilan edilmeli (çekiliş ' + k + ')');
        assert.strictEqual(w.at, k);
        assert.deepStrictEqual([...new Set(w.winners.map((x) => x.name))].sort(), expected[stage].names);
        const total = pub.money.amounts[stage];
        assert.strictEqual(w.total, total);
        assert.strictEqual(w.winners[0].amount, Math.floor(total / w.winners.length));
        seen.win.push(stage);
        assert.ok(pub.celebration && pub.celebration.kind === 'win' && pub.celebration.stage === stage, 'kutlama olmalı');
      }
      if (pub.celebration && pub.celebration.kind === 'surprise') seen.surprise++;
      if (pub.phase === 'finished') break;
    }
    assert.deepStrictEqual(seen.win, ['cinko1', 'cinko2', 'tombala']);
    assert.ok(expected.cinko1.at < expected.cinko2.at && expected.cinko2.at < expected.tombala.at);
    assert.strictEqual(pub.phase, 'finished');
    assert.strictEqual(pub.celebration.final, true);
    assert.strictEqual((await host('draw')).status, 409, 'oyun bitince çekiliş olmamalı');
    console.log('  kazananlar:', JSON.stringify(expected), ' sürpriz görülen:', seen.surprise);

    // --- host durumu
    const h = (await hostC.until((d) => d.host && d.host.players.length === 4)).host;
    assert.strictEqual(h.players.length, 4);
    assert.ok(h.urls.join.includes(':' + PORT));
    assert.strictEqual((await host('paid', { pid: pids[0], paid: true })).status, 200);
    await clients[0].until((d) => d.me.paid === true);

    // --- bakiyeler: giriş - kart bedeli + kazançlar (kazançlar ilan edilen listeden bağımsız hesaplanır)
    const cardsOf = [2, 1, 3, 1];
    let sumNow = 0, payouts = 0;
    for (let i = 0; i < 4; i++) {
      let won = 0;
      for (const st of ['cinko1', 'cinko2', 'tombala']) for (const w of pub.winners[st].winners) if (w.name === names[i]) won += w.amount;
      payouts += won;
      const want = { entry: entry[i], cost: 100 * cardsOf[i], won, now: entry[i] - 100 * cardsOf[i] + won };
      assert.deepStrictEqual((await clients[i].until((d) => d.me && d.me.balance.won === won)).me.balance, want, names[i] + ' bakiyesi');
      const hp = (await hostC.until((d) => d.host.players.length === 4)).host.players.find((x) => x.name === names[i]);
      assert.deepStrictEqual(hp.balance, want, 'sunucu panelinde ' + names[i] + ' bakiyesi');
      sumNow += want.now;
    }
    assert.ok(payouts > 0, 'en az bir kazanç dağıtılmış olmalı');
    assert.strictEqual(sumNow, entry.reduce((a, b) => a + b, 0) - 700 + payouts, 'toplam bakiye: girişler - havuz + dağıtılan ödüller');
    const nowByName = {}; names.forEach((n, i) => { nowByName[n] = entry[i] - 100 * cardsOf[i]; });
    for (const st of ['cinko1', 'cinko2', 'tombala']) for (const w of pub.winners[st].winners) nowByName[w.name] += w.amount;

    // sunucu yanlış girilen bakiyeyi düzeltebilir
    assert.strictEqual((await host('balance', { pid: 'yokyokyokyok', balance: 5 })).status, 404);
    assert.strictEqual((await host('balance', { pid: pids[3], balance: 'abc' })).status, 400);
    assert.strictEqual((await post('/api/host/balance', { pid: pids[3], balance: 5 }, 'yanlis')).status, 403);
    assert.strictEqual((await host('balance', { pid: pids[3], balance: 70 })).status, 200);
    assert.strictEqual((await clients[3].until((d) => d.me.balance.entry === 70)).me.balance.now, 70 - 100 + (nowByName.Can - (50 - 100)));
    assert.strictEqual((await host('balance', { pid: pids[3], balance: 50 })).status, 200);
    await clients[3].until((d) => d.me.balance.entry === 50);

    // --- kalıcılık: sunucuyu kapat, aç
    await sleep(500);
    srv.removeAllListeners('exit'); srv.kill(); await sleep(300);
    srv = await startServer();
    const again = sse('role=player&pid=' + pids[2]);
    const st = await again.until((d) => d.me);
    assert.strictEqual(st.me.name, 'Ece');
    assert.strictEqual(st.me.hand.length, 3, 'kartlar sunucu yeniden açılınca kaybolmamalı');
    assert.strictEqual(st.pub.phase, 'finished');
    again.close();

    // --- yeni tur
    assert.strictEqual((await host('newround')).status, 200);
    const nr = await tv.until((d) => d.pub.phase === 'lobby' && d.pub.round === 2).catch(() => null);
    const t2 = sse('role=player&pid=' + pids[1]);
    const me2 = (await t2.until((d) => d.me && d.me.offers.length === 6)).me;
    assert.strictEqual(me2.hand.length, 0);
    // yeni turda herkesin güncel bakiyesi giriş bakiyesi olur, kart bedeli ve kazanç sıfırlanır
    assert.deepStrictEqual(me2.balance, { entry: nowByName.Mert, cost: 0, won: 0, now: nowByName.Mert }, 'bakiye yeni tura devredilmeli');
    for (let i = 0; i < 4; i++) {
      const c = sse('role=player&pid=' + pids[i]);   // sunucu yeniden açıldığı için eski bağlantılar kopmuştu
      const b = (await c.until((d) => d.me && d.pub.round === 2)).me.balance;
      assert.deepStrictEqual(b, { entry: nowByName[names[i]], cost: 0, won: 0, now: nowByName[names[i]] });
      c.close();
    }
    // oynanmamış turda (lobi) tekrar "yeni tur" demek bakiyeyi değiştirmemeli
    assert.strictEqual((await host('newround')).status, 200);
    assert.strictEqual((await t2.until((d) => d.pub.round === 3 && d.me)).me.balance.entry, nowByName.Mert, 'lobide yeni tur bakiyeyi azaltmamalı');
    t2.close();
    [tv, hostC, ...clients].forEach((c) => c.close());
    console.log('  yeni tur ve kalıcılık tamam');
  } finally {
    srv.removeAllListeners('exit'); srv.kill();
  }
}

async function midnight() {
  try { fs.unlinkSync(STATE); } catch (e) { /* yok */ }
  const srv = await startServer({ NEWYEAR_AT: new Date(Date.now() + 2500).toISOString() });
  try {
    const tv = sse('role=tv');
    const first = await tv.until(() => true);
    assert.ok(first.pub.newYearAt > Date.now());
    assert.strictEqual(first.pub.midnight, null);
    const d = await tv.until((x) => x.pub.midnight, 6000);
    assert.ok(d.pub.midnight.until > Date.now(), 'gece yarısı kutlaması başlamalı');
    tv.close();
    console.log('  gece yarısı kutlaması tamam');
  } finally { srv.removeAllListeners('exit'); srv.kill(); }
}

async function autoDraw() {
  try { fs.unlinkSync(STATE); } catch (e) { /* yok */ }
  const srv = await startServer();
  try {
    const tv = sse('role=tv');
    await post('/api/join', { pid: 'solo1234abcd', name: 'Tek' });
    await host('settings', { price: 0, intervalSec: 3, autoDraw: true, surprises: false });
    await host('start');
    const a = await tv.until((d) => d.pub.drawn.length >= 2, 9000);
    assert.ok(a.pub.drawn.length >= 2, 'otomatik çekiliş kendiliğinden sayı çekmeli');
    assert.strictEqual(a.pub.money.price, 0);
    tv.close();
    console.log('  otomatik çekiliş tamam');
  } finally { srv.removeAllListeners('exit'); srv.kill(); }
}

async function caller() {
  try { fs.unlinkSync(STATE); } catch (e) { /* yok */ }
  const srv = await startServer();
  try {
    const tv = sse('role=tv');
    const A = 'callerAAAAAA', B = 'otherBBBBBBB';
    await post('/api/join', { pid: A, name: 'Cekici' });
    await post('/api/join', { pid: B, name: 'Diger' });
    const ca = sse('role=player&pid=' + A), cb = sse('role=player&pid=' + B);
    await ca.until((d) => d.me); await cb.until((d) => d.me);

    // seçim yapılmadan kimse çekemez
    assert.strictEqual((await post('/api/draw', { pid: A })).status, 403);
    assert.strictEqual((await post('/api/host/drawmode', { mode: 'player', pid: A }, 'yanlis')).status, 403, 'PIN olmadan yöntem değişmez');
    assert.strictEqual((await host('drawmode', { mode: 'player', pid: 'yokyokyokyok' })).status, 404);
    assert.strictEqual((await host('drawmode', { mode: 'uydur' })).status, 400);
    assert.strictEqual((await host('drawmode', { mode: 'player', pid: A })).status, 200);
    const t = (await tv.until((d) => d.pub.caller === 'Cekici')).pub;
    assert.strictEqual(t.settings.autoDraw, false);
    assert.ok(!JSON.stringify(tv.latest).includes(A), 'çekicinin kimliği herkese açık olmamalı');
    assert.strictEqual((await ca.until((d) => d.me.isCaller === true)).me.isCaller, true);
    assert.strictEqual((await cb.until((d) => d.me)).me.isCaller, false);

    // oyun başlamadan çekilemez
    assert.strictEqual((await post('/api/draw', { pid: A })).status, 409);
    await host('settings', { price: 0, surprises: false });
    await host('start');
    await tv.until((d) => d.pub.phase === 'playing');

    assert.strictEqual((await post('/api/draw', { pid: B })).status, 403, 'çekici olmayan oyuncu çekemez');
    assert.strictEqual((await post('/api/draw', { pid: 'yokyokyokyok' })).status, 404);
    assert.strictEqual((await post('/api/draw', {})).status, 404);
    const r1 = await post('/api/draw', { pid: A });
    assert.strictEqual(r1.status, 200, JSON.stringify(r1.data));
    assert.strictEqual((await post('/api/draw', { pid: A })).status, 429, 'art arda basış engellenmeli');
    assert.strictEqual((await tv.until((d) => d.pub.drawn.length === 1)).pub.last, r1.data.number);
    await sleep(1150);
    assert.strictEqual((await post('/api/draw', { pid: A })).status, 200);
    assert.strictEqual((await tv.until((d) => d.pub.drawn.length === 2)).pub.drawn.length, 2);

    // sunucu yine de çekebilir
    assert.strictEqual((await host('draw')).status, 200);

    // otomatiğe geçince oyuncu düğmesi kapanır
    assert.strictEqual((await host('drawmode', { mode: 'auto' })).status, 200);
    const au = await tv.until((d) => d.pub.settings.autoDraw === true);
    assert.strictEqual(au.pub.caller, '');
    await sleep(1150);
    assert.strictEqual((await post('/api/draw', { pid: A })).status, 403);
    // sunucuya dönünce de kapalı
    assert.strictEqual((await host('drawmode', { mode: 'host' })).status, 200);
    assert.strictEqual((await tv.until((d) => d.pub.settings.autoDraw === false)).pub.caller, '');
    // çekici oyundan çıkarılırsa seçim silinir
    assert.strictEqual((await host('drawmode', { mode: 'player', pid: A })).status, 200);
    await tv.until((d) => d.pub.caller === 'Cekici');
    assert.strictEqual((await host('kick', { pid: A })).status, 200);
    assert.strictEqual((await tv.until((d) => d.pub.caller === '')).pub.caller, '');
    // aynı telefon geri gelse de eski çekici seçimi geri gelmemeli
    assert.strictEqual((await post('/api/join', { pid: A, name: 'Cekici' })).status, 200);
    const back = sse('role=player&pid=' + A);
    assert.strictEqual((await back.until((d) => d.me)).me.isCaller, false, 'çıkarılan çekici geri gelince çekici olmamalı');
    back.close();
    // eski anahtar (autoDraw) açılınca da çekici silinir
    assert.strictEqual((await host('drawmode', { mode: 'player', pid: B })).status, 200);
    await host('settings', { autoDraw: true });
    assert.strictEqual((await tv.until((d) => d.pub.settings.autoDraw === true)).pub.caller, '');
    [tv, ca, cb].forEach((c) => c.close());
    console.log('  sayıyı çeken oyuncu tamam');
  } finally { srv.removeAllListeners('exit'); srv.kill(); }
}

(async () => {
  try { fs.unlinkSync(STATE); } catch (e) { /* yok */ }
  await mainGame();
  await caller();
  await midnight();
  await autoDraw();
  try { fs.unlinkSync(STATE); } catch (e) { /* yok */ }
  console.log('e2e.js: tamam');
  process.exit(0);
})().catch((e) => { console.error('\nBAŞARISIZ:', e && e.stack || e); process.exit(1); });
