'use strict';
// node test/game.test.js
const assert = require('assert');
const G = require('../game');

// 1) Kart geçerliliği
for (let i = 0; i < 5000; i++) {
  const c = G.genCard();
  assert.strictEqual(c.rows.length, 3);
  const all = [];
  for (const row of c.rows) {
    assert.strictEqual(row.length, 9);
    assert.strictEqual(row.filter((n) => n !== null).length, 5, 'her satırda 5 sayı olmalı');
    row.forEach((n, col) => {
      if (n === null) return;
      const lo = col === 0 ? 1 : col * 10;
      const hi = col === 8 ? 90 : col * 10 + 9;
      assert.ok(n >= lo && n <= hi, `sütun ${col} için ${n} uygun değil`);
      all.push(n);
    });
  }
  assert.strictEqual(all.length, 15);
  assert.strictEqual(new Set(all).size, 15, 'sayılar tekrar etmemeli');
  for (let col = 0; col < 9; col++) {
    const colNums = c.rows.map((r) => r[col]).filter((n) => n !== null);
    assert.ok(colNums.length >= 1 && colNums.length <= 3, 'her sütunda 1-3 sayı olmalı');
    const sorted = colNums.slice().sort((a, b) => a - b);
    assert.deepStrictEqual(colNums, sorted, 'sütun yukarıdan aşağı artmalı');
  }
}

// 2) Çinko / tombala tespiti: kaba kuvvetle karşılaştır
function bruteRowsDone(card, drawn) {
  return card.rows.filter((row) => row.every((n) => n === null || drawn.has(n))).length;
}

for (let game = 0; game < 300; game++) {
  const players = Array.from({ length: 8 }, (_, i) => ({
    id: 'p' + i, name: 'Oyuncu' + i, hand: [G.genCard(), G.genCard(), G.genCard()],
  }));
  const order = G.shuffle(Array.from({ length: 90 }, (_, i) => i + 1));
  const drawn = new Set();
  const winners = { cinko1: null, cinko2: null, tombala: null };

  for (let k = 0; k < 90; k++) {
    drawn.add(order[k]);
    for (const stage of G.STAGES) {
      if (winners[stage]) continue;
      const need = { cinko1: 1, cinko2: 2, tombala: 3 }[stage];
      const expected = [];
      players.forEach((p) => p.hand.forEach((card, ci) => {
        if (bruteRowsDone(card, drawn) >= need) expected.push(p.id + ':' + (ci + 1));
      }));
      const got = G.findWinners(stage, players, drawn).map((w) => w.pid + ':' + w.card);
      assert.deepStrictEqual(got.sort(), expected.sort(), `${stage} kazananları ${k + 1}. çekilişte uyuşmuyor`);
      if (got.length) winners[stage] = k + 1;
      else break;
    }
    if (winners.tombala) break;
  }
  assert.ok(winners.cinko1 && winners.cinko2 && winners.tombala, 'oyun tombala ile bitmeli');
  assert.ok(winners.cinko1 < winners.cinko2 && winners.cinko2 < winners.tombala, 'sıra: çinko1 < çinko2 < tombala');
}

// 3) "Yaklaşanlar": bir eksik olan oyuncu listede çıkmalı
{
  const card = { id: 'x', rows: [[1, null, 12, null, 25, null, 47, null, 81], [null, 5, null, 21, null, 33, null, 62, 88], [3, null, 15, null, 28, null, 49, 70, null]], nums: [] };
  const p = { id: 'a', name: 'Ayşe', hand: [card] };
  const drawn = new Set([1, 12, 25, 47]);
  const near = G.nearList('cinko1', [p], drawn, 3, 6);
  assert.deepStrictEqual(near, [{ name: 'Ayşe', left: 1 }]);
  assert.strictEqual(G.stageLeft('cinko2', G.evalCard(card, drawn)), 1 + 5);
}

// 4) Yedekten gelen kart doğrulaması (validCard): geçerli kartlar aynen kabul, tek bir kural bozulunca ret
{
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // iki sayılı bir sütun bulur: [sütun, üst satır, alt satır]
  const twoInCol = (c) => {
    for (let col = 0; col < 9; col++) {
      const rs = [0, 1, 2].filter((r) => c.rows[r][col] !== null);
      if (rs.length >= 2) return [col, rs[0], rs[1]];
    }
    return null;
  };
  let checked = 0;
  for (let i = 0; i < 500; i++) {
    const c = G.genCard();
    assert.deepStrictEqual(G.validCard(clone(c)), c, 'geçerli kart aynen kabul edilmeli');
    const t = twoInCol(c);
    if (!t) continue;
    const [col, ra, rb] = t;
    checked++;
    let b = clone(c); [b.rows[ra][col], b.rows[rb][col]] = [b.rows[rb][col], b.rows[ra][col]];
    assert.strictEqual(G.validCard(b), null, 'sütunda azalan sayı reddedilmeli');
    b = clone(c); b.rows[rb][col] = b.rows[ra][col];
    assert.strictEqual(G.validCard(b), null, 'sütunda aynı sayı iki kez reddedilmeli');
    b = clone(c); b.rows[rb][col] = null;
    assert.strictEqual(G.validCard(b), null, 'satırda 4 sayı reddedilmeli');
    b = clone(c); const cell = b.rows[0].findIndex((n) => n !== null);
    b.rows[0][cell] = cell === 8 ? 5 : 95;   // sütun aralığı dışı
    assert.strictEqual(G.validCard(b), null, 'sütun aralığı dışındaki sayı reddedilmeli');
    b = clone(c); b.id = 'zzz';
    assert.strictEqual(G.validCard(b), null, 'bozuk kimlik reddedilmeli');
    b = clone(c); b.rows.pop();
    assert.strictEqual(G.validCard(b), null, '2 satırlı kart reddedilmeli');
  }
  assert.ok(checked > 400, 'yeterli örnek denenmeli');
  // sütunu boş kart: her satırda 5 sayı var, sıralama ve aralıklar doğru, tek hata boş sütunlar
  const noEmpty = [[1, 11, 21, 31, 41], [2, 12, 22, 32, 42], [3, 13, 23, 33, 43]].map((r) => r.concat(Array(4).fill(null)));
  assert.strictEqual(G.validCard({ id: 'kaaaaaaaaaa', rows: noEmpty }), null, 'boş sütunlu kart reddedilmeli');
  assert.strictEqual(G.validCard(null), null);
  assert.strictEqual(G.validCard('x'), null);
}

console.log('game.test.js: tamam');
