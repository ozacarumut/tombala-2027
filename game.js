'use strict';
// Tombala oyun mantığı: kart üretimi, çinko / tombala kontrolü.
// Sunucudan ve testlerden kullanılır; dış bağımlılığı yok.

const crypto = require('crypto');

const STAGES = ['cinko1', 'cinko2', 'tombala'];
const STAGE_LABELS = { cinko1: '1. ÇİNKO', cinko2: '2. ÇİNKO', tombala: 'TOMBALA' };

const randInt = (n) => crypto.randomInt(n);

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sample(arr, k) {
  return shuffle(arr).slice(0, k);
}

// Sütun aralıkları: 1-9, 10-19, ... 70-79, 80-90
function colRange(c) {
  const lo = c === 0 ? 1 : c * 10;
  const hi = c === 8 ? 90 : c * 10 + 9;
  const out = [];
  for (let n = lo; n <= hi; n++) out.push(n);
  return out;
}

const COL_RANGES = Array.from({ length: 9 }, (_, c) => colRange(c));

// 3 satır x 9 sütun, her satırda 5 sayı, her sütunda en az 1 sayı. Toplam 15 sayı.
function genCard() {
  for (;;) {
    const rowCols = [0, 1, 2].map(() => sample([0, 1, 2, 3, 4, 5, 6, 7, 8], 5).sort((a, b) => a - b));
    const colRows = Array.from({ length: 9 }, () => []);
    rowCols.forEach((cols, r) => cols.forEach((c) => colRows[c].push(r)));
    if (!colRows.every((rs) => rs.length >= 1)) continue;

    const rows = [0, 1, 2].map(() => Array(9).fill(null));
    for (let c = 0; c < 9; c++) {
      const nums = sample(COL_RANGES[c], colRows[c].length).sort((a, b) => a - b);
      colRows[c].forEach((r, i) => { rows[r][c] = nums[i]; });
    }
    const all = rows.flat().filter((n) => n !== null);
    return { id: 'k' + crypto.randomBytes(5).toString('hex'), rows, nums: all };
  }
}

function cardKey(card) {
  return card.rows.map((r) => r.map((n) => (n === null ? '_' : n)).join(',')).join('|');
}

// Kart durumu: her satırda çekilmemiş kaç sayı kaldı
function evalCard(card, drawnSet) {
  const rowLeft = card.rows.map((row) => row.filter((n) => n !== null && !drawnSet.has(n)).length);
  return { rowLeft, rowsDone: rowLeft.filter((x) => x === 0).length, left: rowLeft.reduce((a, b) => a + b, 0) };
}

// Bir aşamanın (çinko1, çinko2, tombala) tamamlanması için kalan sayı adedi
function stageLeft(stage, ev) {
  const sorted = ev.rowLeft.slice().sort((a, b) => a - b);
  if (stage === 'cinko1') return sorted[0];
  if (stage === 'cinko2') return sorted[0] + sorted[1];
  return sorted[0] + sorted[1] + sorted[2];
}

// O aşamayı şu an tamamlamış oyuncular (aynı çekilişte birden çok kişi olabilir)
function findWinners(stage, players, drawnSet) {
  const out = [];
  for (const p of players) {
    if (!p.hand || p.hand.length === 0) continue;
    p.hand.forEach((card, i) => {
      if (stageLeft(stage, evalCard(card, drawnSet)) === 0) {
        out.push({ pid: p.id, name: p.name, card: i + 1, cards: p.hand.length });
      }
    });
  }
  return out;
}

// Bir sonraki aşamaya en yakın oyuncular ("çinkoya 1 kaldı")
function nearList(stage, players, drawnSet, maxLeft, limit) {
  const list = [];
  for (const p of players) {
    if (!p.hand || p.hand.length === 0) continue;
    let best = Infinity;
    for (const card of p.hand) best = Math.min(best, stageLeft(stage, evalCard(card, drawnSet)));
    if (best > 0 && best <= maxLeft) list.push({ name: p.name, left: best });
  }
  list.sort((a, b) => a.left - b.left || a.name.localeCompare(b.name, 'tr'));
  return list.slice(0, limit);
}

function nextStage(winners) {
  return STAGES.find((s) => !winners[s]) || null;
}

// Ödül havuzu: toplam kart sayısı x kart ücreti. Yüzdelere göre bölünür, kuruş farkı tombalaya gider.
function calcAmounts(pot, split) {
  const c1 = Math.floor((pot * split.cinko1) / 100);
  const c2 = Math.floor((pot * split.cinko2) / 100);
  return { cinko1: c1, cinko2: c2, tombala: pot - c1 - c2 };
}

// Aynı çekilişte birden çok kazanan varsa ödül eşit paylaşılır
function share(total, n) {
  return n > 0 ? Math.floor(total / n) : 0;
}

const SPLITS = {
  klasik: { cinko1: 20, cinko2: 30, tombala: 50 },
  buyuk: { cinko1: 10, cinko2: 20, tombala: 70 },
  esit: { cinko1: 33, cinko2: 33, tombala: 34 },
};

// Sürpriz kutusundan çıkan görevler (hepsi masa başında yapılabilir, şakacı)
const SURPRISE_SOLO = [
  'herkese 2027 için bir dilek söylesin.',
  'bir yılbaşı şarkısı mırıldansın, masa tahmin etsin.',
  '30 saniye dans etsin!',
  '2027 için en cesur tahminini yapsın.',
  'yanındaki kişiye içten bir iltifat etsin.',
  'geçen yılın en komik anısını anlatsın.',
  'yeni yıl kararını sesli söylesin.',
  'ayağa kalksın, herkes onu alkışlasın!',
];
const SURPRISE_GROUP = [
  'Herkes ayağa kalksın, yanındakine "Mutlu yıllar" desin!',
  '10 saniye boyunca herkes alkış tutsun!',
  'Herkes 2027 için tek kelimelik dileğini aynı anda söylesin!',
  'Herkes sağındakine sarılsın!',
];

// Dışarıdan gelen (yedekten geri yüklenen) bir kartın kurallara uyup uymadığını denetler.
// Geçerliyse temiz bir kopya ({ id, rows, nums }), değilse null döner.
function validCard(c) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^k[0-9a-f]{10}$/.test(c.id)) return null;
  if (!Array.isArray(c.rows) || c.rows.length !== 3) return null;
  const rows = [];
  const colCount = Array(9).fill(0);
  let prev = Array(9).fill(0);
  for (let r = 0; r < 3; r++) {
    const row = c.rows[r];
    if (!Array.isArray(row) || row.length !== 9) return null;
    let inRow = 0;
    const out = [];
    for (let col = 0; col < 9; col++) {
      const n = row[col];
      if (n === null) { out.push(null); continue; }
      if (!Number.isInteger(n) || !COL_RANGES[col].includes(n)) return null;
      if (n <= prev[col]) return null;           // sütun içinde yukarıdan aşağı artan olmalı
      prev[col] = n;
      colCount[col]++;
      inRow++;
      out.push(n);
    }
    if (inRow !== 5) return null;
    rows.push(out);
  }
  if (!colCount.every((x) => x >= 1)) return null;
  return { id: c.id, rows, nums: rows.flat().filter((n) => n !== null) };
}

module.exports = {
  validCard, STAGES, STAGE_LABELS, SPLITS, SURPRISE_SOLO, SURPRISE_GROUP,
  shuffle, genCard, cardKey, evalCard, stageLeft, findWinners, nearList, nextStage, calcAmounts, share,
};

