/* Ortak yardımcılar: DOM, bağlantı, para, Türkçe sayı okuma, sesli anons, QR, çizimler.
   Eski TV tarayıcıları için ES2015 düzeyinde yazıldı (?. ve ?? kullanılmaz). */
(function () {
  var TB = (window.TB = {});

  /* ---------- DOM ---------- */
  TB.el = function (tag, props) {
    var e = document.createElement(tag);
    if (props) {
      for (var k in props) {
        var v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = v; // yalnızca bu dosyadaki güvenli SVG/QR metinleri için
        else if (k === 'style' && typeof v === 'object') { for (var s in v) { if (s.slice(0, 2) === '--') e.style.setProperty(s, v[s]); else e.style[s] = v[s]; } }
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    function add(c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) { c.forEach(add); return; }
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    for (var i = 2; i < arguments.length; i++) add(arguments[i]);
    return e;
  };
  TB.$ = function (id) { return document.getElementById(id); };
  TB.clear = function (node) { while (node.firstChild) node.removeChild(node.firstChild); };

  /* ---------- Para ve sayılar ---------- */
  TB.fmt = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₺'; };
  TB.decade = function (n) { return Math.floor((n - 1) / 10); }; // 0..8, tahtadaki satır rengi

  var ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
  var TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
  var DIG = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
  TB.words = function (n) { return (TENS[Math.floor(n / 10)] + ' ' + ONES[n % 10]).trim(); };
  TB.spelled = function (n) { return String(n).split('').map(function (d) { return DIG[+d]; }).join(', '); };
  TB.numberPhrase = function (n) { return TB.words(n) + '.' + (n >= 10 ? ' ' + TB.spelled(n) + '.' : ''); };

  TB.joinNames = function (names) {
    var u = [];
    names.forEach(function (n) { if (u.indexOf(n) < 0) u.push(n); });
    if (u.length <= 1) return u[0] || '';
    return u.slice(0, -1).join(', ') + ' ve ' + u[u.length - 1];
  };

  TB.celebrationPhrase = function (c) {
    if (c.kind === 'surprise') return 'Sürpriz kutusu açıldı! ' + (c.who ? c.who + ', ' + c.text : c.text);
    var head = c.stage === 'cinko1' ? 'Birinci çinko!' : c.stage === 'cinko2' ? 'İkinci çinko!' : 'Tombala!';
    var s = head + ' Kazanan: ' + TB.joinNames(c.winners.map(function (w) { return w.name; })) + '.';
    if (c.winners.length && c.winners[0].amount > 0) s += ' ' + (c.winners.length > 1 ? 'Kişi başı ' : '') + c.winners[0].amount + ' lira.';
    if (c.prize) s += ' Hediye: ' + c.prize + '.';
    return s + ' Tebrikler!';
  };
  var MIDNIGHT = 'Mutlu yıllar! İki bin yirmi yedi, hepimize sağlık, huzur ve bereket getirsin!';

  /* ---------- Zaman ---------- */
  TB.skew = 0;
  TB.now = function () { return Date.now() + TB.skew; };
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  TB.countdown = function (ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    if (d > 0) return d + ' gün ' + h + ' sa';
    return pad(h) + ':' + pad(m) + ':' + pad(x);
  };

  /* ---------- Ağ ---------- */
  // Sunucuya canlı bağlantı (SSE). Bağlantı koparsa kendiliğinden yeniden bağlanır:
  // tarayıcı yalnızca ağ hatasında yeniden dener, proxy 502/503 dönerse (sunucu uyanırken ya da
  // yeniden başlarken) bağlantıyı kalıcı kapatır. O durumda burada elle yeniden deneriz.
  TB.connect = function (o) {
    var url = '/events?role=' + o.role + (o.pid ? '&pid=' + encodeURIComponent(o.pid) : '') + (o.pin ? '&pin=' + encodeURIComponent(o.pin) : '');
    var es = null, stopped = false, retry = 0, timer = null;

    function again() {
      if (stopped) return;
      retry++;
      timer = setTimeout(open, Math.min(1000 * retry, 8000));
    }
    // Bağlantı neden kapandı? Yanlış PIN (403) ya da çok deneme (429) ise vazgeç, diğer durumlarda tekrar dene.
    function probe() {
      if (!window.fetch) return again();
      var ac = window.AbortController ? new AbortController() : null;
      fetch(url, ac ? { signal: ac.signal } : {}).then(function (r) {
        if (ac) ac.abort();
        if (r.status === 403 || r.status === 429) { stopped = true; if (o.onClosed) o.onClosed(r.status); return; }
        again();
      }).catch(again);
    }
    function open() {
      if (stopped) return;
      es = new EventSource(url);
      es.addEventListener('state', function (e) {
        retry = 0;
        var d = JSON.parse(e.data);
        if (d.pub && d.pub.serverNow) TB.skew = d.pub.serverNow - Date.now();
        o.onState(d);
      });
      es.onopen = function () { if (o.onStatus) o.onStatus(true); };
      es.onerror = function () {
        if (o.onStatus) o.onStatus(false);
        if (stopped || es.readyState !== 2) return;   // tarayıcı kendisi yeniden deniyor
        es.close();
        probe();
      };
    }
    open();
    return { close: function () { stopped = true; clearTimeout(timer); if (es) es.close(); } };
  };

  TB.post = function (url, body, pin) {
    var headers = { 'Content-Type': 'application/json' };
    if (pin) headers['x-pin'] = pin;
    return fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .catch(function () { return { ok: false, status: 0, data: { error: 'Bağlantı yok. İnternet ya da Wi-Fi bağlantını kontrol et.' } }; });
  };

  TB.newId = function () {
    var a = new Uint8Array(8);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  };

  /* ---------- Sesli anons ---------- */
  var voice = null, enabled = false, queue = [], busy = false, guard = 0, ctx = null;
  function canSpeak() { return !!(window.speechSynthesis && window.SpeechSynthesisUtterance); }
  function pickVoice() {
    if (!canSpeak()) return;
    var vs = window.speechSynthesis.getVoices() || [];
    voice = null;
    for (var i = 0; i < vs.length; i++) { if (/^tr/i.test(vs[i].lang)) { voice = vs[i]; break; } }
  }
  function pump() {
    if (busy || !queue.length || !enabled) return;
    var u = new window.SpeechSynthesisUtterance(queue.shift());
    u.lang = 'tr-TR';
    if (voice) u.voice = voice;
    u.rate = 0.9;
    busy = true;
    var done = function () { clearTimeout(guard); busy = false; pump(); };
    u.onend = done; u.onerror = done;
    guard = setTimeout(done, 12000); // bazı tarayıcılar onend göndermez
    window.speechSynthesis.speak(u);
  }
  function say(text, urgent) {
    if (!enabled || !canSpeak()) return;
    if (urgent) { queue = []; window.speechSynthesis.cancel(); busy = false; }
    if (queue.length > 3) queue.shift();
    queue.push(text);
    pump();
  }
  function tone(freq, start, dur, type, vol) {
    if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'triangle'; o.frequency.value = freq;
    var t = ctx.currentTime + start;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.18, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function sfx(kind) {
    if (!enabled || !ctx) return;
    if (kind === 'ball') { tone(660, 0, 0.12, 'sine', 0.12); tone(990, 0.07, 0.1, 'sine', 0.08); }
    if (kind === 'win') { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.11, 0.35, 'triangle', 0.16); }); }
    if (kind === 'surprise') { [880, 1175, 1568].forEach(function (f, i) { tone(f, i * 0.1, 0.25, 'sine', 0.14); }); }
    if (kind === 'midnight') { [392, 523, 659, 784, 1047, 1319, 1568].forEach(function (f, i) { tone(f, i * 0.14, 0.5, 'triangle', 0.16); }); }
  }

  var seen = { init: false, drawn: 0, cel: 0, mid: 0, phase: null, round: 0 };
  TB.Sound = {
    supported: canSpeak,
    hasTurkishVoice: function () { pickVoice(); return !!voice; },
    isOn: function () { return enabled; },
    // Mutlaka bir tıklamanın içinden çağrılmalı (tarayıcılar sesi ancak böyle açar)
    enable: function () {
      enabled = true;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !ctx) { try { ctx = new AC(); } catch (e) { ctx = null; } }
      if (ctx && ctx.state === 'suspended') ctx.resume();
      if (canSpeak()) { pickVoice(); window.speechSynthesis.onvoiceschanged = pickVoice; }
      sfx('ball');
      say('Sesli anons açık.', true);
    },
    disable: function () { enabled = false; queue = []; busy = false; if (canSpeak()) window.speechSynthesis.cancel(); },
    say: say,
    // Her yeni durum geldiğinde çağır: yeni sayıyı, kazananı, sürprizi, gece yarısını seslendirir.
    handle: function (pub) {
      if (!seen.init || pub.round !== seen.round) {
        seen.init = true; seen.round = pub.round; seen.drawn = pub.drawn.length; seen.phase = pub.phase;
        seen.cel = pub.celebration ? pub.celebration.id : 0; seen.mid = pub.midnight ? pub.midnight.id : 0;
        return;
      }
      if (seen.phase === 'lobby' && pub.phase === 'playing') say('Oyun başlıyor. Bol şans!');
      seen.phase = pub.phase;
      if (pub.drawn.length > seen.drawn) { sfx('ball'); say(TB.numberPhrase(pub.last)); }
      seen.drawn = pub.drawn.length;
      if (pub.celebration && pub.celebration.id !== seen.cel) {
        seen.cel = pub.celebration.id;
        sfx(pub.celebration.kind === 'surprise' ? 'surprise' : 'win');
        say(TB.celebrationPhrase(pub.celebration));
      }
      if (pub.midnight && pub.midnight.id !== seen.mid) {
        seen.mid = pub.midnight.id;
        sfx('midnight');
        say(MIDNIGHT, true);
      }
    },
  };

  // Ses düğmesi: tıklayınca açıp kapatır, yazısını günceller.
  TB.bindSoundButton = function (btn, labels) {
    labels = labels || { on: '🔊 Ses açık', off: '🔈 Sesi aç' };
    function paint() { btn.textContent = TB.Sound.isOn() ? labels.on : labels.off; btn.setAttribute('aria-pressed', TB.Sound.isOn() ? 'true' : 'false'); }
    btn.addEventListener('click', function () {
      if (TB.Sound.isOn()) TB.Sound.disable(); else TB.Sound.enable();
      paint();
    });
    paint();
  };

  /* ---------- QR ---------- */
  TB.qrSvg = function (text) {
    var qr = window.qrcode(0, 'M');
    qr.addData(text); qr.make();
    var n = qr.getModuleCount(), d = '', r, c;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + c + ',' + r + 'h1v1h-1z';
    var t = n + 4;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ' + t + ' ' + t + '" shape-rendering="crispEdges" role="img" aria-label="Katılmak için QR kod">' +
      '<rect x="-2" y="-2" width="' + t + '" height="' + t + '" fill="#fff"/><path d="' + d + '" fill="#0f1550"/></svg>';
  };

  /* ---------- Çizimler (baskı tarzı, kalın çizgili) ---------- */
  var INK = '#0f1550';
  TB.art = {
    tree: function () {
      return '<svg viewBox="0 0 64 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<rect x="27" y="68" width="10" height="12" fill="#b0652d" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<polygon points="32,24 56,66 8,66" fill="#1fa37a" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<polygon points="32,10 52,44 12,44" fill="#2bc08f" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<polygon points="32,-2 46,24 18,24" fill="#38d39e" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<polygon points="32,-8 35,-1 42,-1 36,4 38,11 32,7 26,11 28,4 22,-1 29,-1" fill="#ffcf3f" stroke="' + INK + '" stroke-width="2" transform="translate(0,6)"/>' +
        '<circle cx="26" cy="54" r="3.4" fill="#f04a3c" stroke="' + INK + '" stroke-width="2"/><circle cx="40" cy="58" r="3.4" fill="#ffd23f" stroke="' + INK + '" stroke-width="2"/>' +
        '<circle cx="32" cy="38" r="3.2" fill="#ee5aa6" stroke="' + INK + '" stroke-width="2"/></svg>';
    },
    gift: function () {
      return '<svg viewBox="0 0 120 124" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<rect x="18" y="58" width="84" height="58" rx="6" fill="#ee5aa6" stroke="' + INK + '" stroke-width="4"/>' +
        '<rect x="53" y="58" width="14" height="58" fill="#ffd23f" stroke="' + INK + '" stroke-width="3"/>' +
        '<g class="lid"><rect x="11" y="36" width="98" height="24" rx="6" fill="#f04a3c" stroke="' + INK + '" stroke-width="4"/>' +
        '<rect x="53" y="36" width="14" height="24" fill="#ffd23f" stroke="' + INK + '" stroke-width="3"/>' +
        '<path d="M60 36 C38 4 14 22 60 36 Z" fill="#ffd23f" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M60 36 C82 4 106 22 60 36 Z" fill="#ffd23f" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/></g></svg>';
    },
  };
})();
