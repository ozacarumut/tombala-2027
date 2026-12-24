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
  TB.words = function (n) { return (TENS[Math.floor(n / 10)] + ' ' + ONES[n % 10]).trim(); };
  // Sayı sadece bir kez, kelimeyle okunur ("seksen altı"). Rakamlar tek tek okunmaz.
  TB.numberPhrase = function (n) { return TB.words(n) + '.'; };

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
  var voice = null, enabled = false, queue = [], busy = false, guard = 0, ctx = null, rate = 0.9;
  function canSpeak() { return !!(window.speechSynthesis && window.SpeechSynthesisUtterance); }
  function keep(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  var savedRate = parseFloat(keep('tombala.rate'));
  if (savedRate >= 0.6 && savedRate <= 1.2) rate = savedRate;
  function turkishVoices() {
    if (!canSpeak()) return [];
    var vs = window.speechSynthesis.getVoices() || [], out = [];
    for (var i = 0; i < vs.length; i++) if (/^tr/i.test(vs[i].lang)) out.push(vs[i]);
    return out;
  }
  // Daha doğal sesler öne gelir (Natural / Neural / Premium / Enhanced / Google), "Compact" olanlar sona kalır.
  function score(v) {
    var n = v.name || '', sc = 0;
    if (/natural|neural/i.test(n)) sc += 50;
    if (/online/i.test(n)) sc += 30;
    if (/premium/i.test(n)) sc += 25;
    if (/enhanced|gelişmiş/i.test(n)) sc += 20;
    if (/google/i.test(n)) sc += 15;
    if (/compact/i.test(n)) sc -= 20;
    if (!v.localService) sc += 2;
    return sc;
  }
  function rankedVoices() {
    return turkishVoices().map(function (v, i) { return { v: v, s: score(v), i: i }; })
      .sort(function (x, y) { return y.s - x.s || x.i - y.i; }).map(function (x) { return x.v; });
  }
  function pickVoice() {
    if (!canSpeak()) return;
    var list = rankedVoices(), want = keep('tombala.voice');
    voice = null;
    if (want) for (var i = 0; i < list.length; i++) if (list[i].name === want) { voice = list[i]; break; }
    if (!voice && list.length) voice = list[0];
  }
  function pump() {
    if (busy || !queue.length || !enabled) return;
    var u = new window.SpeechSynthesisUtterance(queue.shift());
    u.lang = 'tr-TR';
    if (voice) u.voice = voice;
    u.rate = rate;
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
    // Türkçe sesler (en doğal olan en üstte) ve seçili olan
    voices: function () { return rankedVoices().map(function (v) { return v.name; }); },
    currentVoice: function () { pickVoice(); return voice ? voice.name : ''; },
    setVoice: function (name) { keep('tombala.voice', name); pickVoice(); },
    getRate: function () { return rate; },
    setRate: function (r) { r = Math.max(0.6, Math.min(1.2, +r || 0.9)); rate = r; keep('tombala.rate', String(r)); },
    // Seçili sesle örnek cümle okutur (ses açık olmasa da çalışır, tıklamadan çağrılmalı)
    test: function () {
      if (!canSpeak()) return;
      pickVoice();
      window.speechSynthesis.cancel(); busy = false; queue = [];
      var u = new window.SpeechSynthesisUtterance('Seksen altı. Mutlu yıllar!');
      u.lang = 'tr-TR'; if (voice) u.voice = voice; u.rate = rate;
      window.speechSynthesis.speak(u);
    },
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

  // "Ses ayarı": ses seçimi, hız ve deneme düğmesi. Konteyner içine kendini çizer.
  TB.voicePanel = function (box) {
    TB.clear(box);
    if (!canSpeak()) { box.appendChild(TB.el('div', { class: 'not', text: 'Bu tarayıcı konuşamıyor. Sesli anons için Chrome, Edge ya da Safari kullan.' })); return; }
    var sel = TB.el('select', { class: 'secim', 'aria-label': 'Ses seç' });
    var rt = TB.el('select', { class: 'secim', 'aria-label': 'Konuşma hızı' });
    [['0.7', 'Yavaş'], ['0.8', 'Biraz yavaş'], ['0.9', 'Normal'], ['1', 'Hızlı'], ['1.1', 'Çok hızlı']].forEach(function (o) { rt.appendChild(TB.el('option', { value: o[0], text: o[1] })); });
    var note = TB.el('div', { class: 'not', style: { marginTop: '6px' } });
    function fill() {
      var names = TB.Sound.voices(), cur = TB.Sound.currentVoice();
      TB.clear(sel);
      if (!names.length) { sel.appendChild(TB.el('option', { value: '', text: 'Türkçe ses bulunamadı' })); note.textContent = 'Bu cihazda Türkçe ses yok. Cihazın ses ayarlarından Türkçe bir ses indir (Mac: Sistem Ayarları > Erişilebilirlik > Sesli İçerik > Sistem Sesi > Sesleri Yönet).'; return; }
      names.forEach(function (n, i) { var o = TB.el('option', { value: n, text: n + (i === 0 ? ' (önerilen)' : '') }); if (n === cur) o.selected = true; sel.appendChild(o); });
      note.textContent = 'Sesi seçip "Dene"ye bas. "Natural", "Premium" ya da "Google" yazanlar genelde daha doğal okur. Bu seçim sadece bu cihazda geçerlidir.';
    }
    fill();
    if (canSpeak()) window.speechSynthesis.addEventListener('voiceschanged', fill);
    var cur = String(TB.Sound.getRate()); Array.prototype.forEach.call(rt.options, function (o) { if (Math.abs(+o.value - +cur) < 0.05) o.selected = true; });
    sel.addEventListener('change', function () { TB.Sound.setVoice(sel.value); });
    rt.addEventListener('change', function () { TB.Sound.setRate(rt.value); });
    var test = TB.el('button', { class: 'btn small', type: 'button', text: '▶ Dene', onclick: function () { TB.Sound.test(); } });
    box.appendChild(TB.el('div', { style: { display: 'flex', alignItems: 'center' } }, TB.el('div', { style: { flex: '1', minWidth: '0', marginRight: '8px' } }, sel), test));
    box.appendChild(TB.el('div', { style: { marginTop: '8px' } }, rt));
    box.appendChild(note);
  };

  /* ---------- QR ---------- */
  TB.qrSvg = function (text) {
    var qr = window.qrcode(0, 'M');
    qr.addData(text); qr.make();
    var n = qr.getModuleCount(), d = '', r, c;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + c + ',' + r + 'h1v1h-1z';
    var t = n + 4;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ' + t + ' ' + t + '" shape-rendering="crispEdges" role="img" aria-label="Katılmak için QR kod">' +
      '<rect x="-2" y="-2" width="' + t + '" height="' + t + '" fill="#fff"/><path d="' + d + '" fill="#0C1844"/></svg>';
  };

  /* ---------- Çizimler (baskı tarzı, kalın çizgili; sadece palet renkleri) ---------- */
  var INK = '#0C1844', RED = '#C80036', CORAL = '#FF6969', CREAM = '#FFF5E1', WHITE = '#fff';
  function star4(cx, cy, r, fill, cls) {
    var k = r * 0.28;
    return '<path class="parilti' + (cls ? ' ' + cls : '') + '" d="M' + cx + ' ' + (cy - r) + ' Q' + (cx + k) + ' ' + (cy - k) + ' ' + (cx + r) + ' ' + cy + ' Q' + (cx + k) + ' ' + (cy + k) + ' ' + cx + ' ' + (cy + r) +
      ' Q' + (cx - k) + ' ' + (cy + k) + ' ' + (cx - r) + ' ' + cy + ' Q' + (cx - k) + ' ' + (cy - k) + ' ' + cx + ' ' + (cy - r) + 'Z" fill="' + fill + '"/>';
  }
  // Havai fişek patlaması: merkezden dışa çizgiler ve uçlarda noktalar
  function burst(cx, cy, r, rays, c1, c2, w) {
    var out = '', i, a, x1, y1, x2, y2;
    for (i = 0; i < rays; i++) {
      a = (i / rays) * Math.PI * 2 + 0.2;
      x1 = cx + Math.cos(a) * r * 0.34; y1 = cy + Math.sin(a) * r * 0.34;
      x2 = cx + Math.cos(a) * r * (i % 2 ? 0.78 : 1); y2 = cy + Math.sin(a) * r * (i % 2 ? 0.78 : 1);
      out += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + (i % 2 ? c2 : c1) + '" stroke-width="' + w + '" stroke-linecap="round"/>';
      out += '<circle cx="' + (cx + Math.cos(a) * r * 1.12).toFixed(1) + '" cy="' + (cy + Math.sin(a) * r * 1.12).toFixed(1) + '" r="' + (w * 0.55) + '" fill="' + (i % 2 ? c1 : c2) + '"/>';
    }
    return out + '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.12) + '" fill="' + c2 + '"/>';
  }
  TB.art = {
    // Küçük marka işareti: 12 uçlu havai fişek yıldızı ve ortasında 27
    logo: function () {
      var pts = [], i, r, a;
      for (i = 0; i < 24; i++) { r = i % 2 ? 22 : 36; a = (i / 24) * Math.PI * 2 - Math.PI / 2; pts.push((32 + Math.cos(a) * r).toFixed(1) + ',' + (42 + Math.sin(a) * r).toFixed(1)); }
      return '<svg viewBox="0 0 64 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<polygon points="' + pts.join(' ') + '" fill="' + CORAL + '" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<circle cx="32" cy="42" r="17" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="3"/>' +
        '<text x="32" y="48.5" text-anchor="middle" font-family="Slab, Georgia, serif" font-size="17" fill="' + RED + '">27</text></svg>';
    },
    // Dolu tüm havai fişek sahnesi (arka plan süsü)
    fireworks: function () {
      return '<svg viewBox="0 0 300 220" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        burst(80, 80, 62, 14, CORAL, CREAM, 5) + burst(210, 62, 48, 12, CREAM, CORAL, 4.5) + burst(238, 158, 34, 10, CORAL, WHITE, 4) +
        star4(150, 150, 14, CREAM) + star4(40, 170, 10, CORAL, 'b') + star4(270, 100, 9, WHITE, 'c') + star4(150, 22, 9, CREAM, 'c') + '</svg>';
    },
    // Kadeh tokuşturma: iki şampanya kadehi, baloncuklar ve parıltı
    champagne: function () {
      function flute(rot, fill) {
        return '<g transform="rotate(' + rot + ' 80 138)">' +
          '<path d="M64 20 H96 L93 76 Q92 96 80 98 Q68 96 67 76 Z" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/>' +
          '<path d="M66.4 44 H93.6 L92.4 76 Q91.4 94 80 96 Q68.6 94 67.6 76 Z" fill="' + fill + '"/>' +
          '<circle cx="76" cy="70" r="2.6" fill="' + CREAM + '"/><circle cx="84" cy="58" r="2" fill="' + CREAM + '"/><circle cx="79" cy="84" r="2" fill="' + CREAM + '"/>' +
          '<rect x="77" y="98" width="6" height="30" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="3.5" stroke-linejoin="round"/>' +
          '<ellipse cx="80" cy="132" rx="18" ry="6" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="4"/></g>';
      }
      return '<svg viewBox="0 0 220 170" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<g transform="translate(-6 0)">' + flute(-20, CORAL) + '</g><g transform="translate(66 0)">' + flute(20, RED) + '</g>' +
        star4(110, 28, 17, CREAM) + star4(86, 8, 8, CORAL, 'b') + star4(138, 10, 9, WHITE, 'c') + '</svg>';
    },
    // 23:59'u gösteren saat
    clock: function () {
      var ticks = '', i, a;
      for (i = 0; i < 12; i++) {
        a = (i / 12) * Math.PI * 2;
        ticks += '<line x1="' + (50 + Math.sin(a) * 36).toFixed(1) + '" y1="' + (50 - Math.cos(a) * 36).toFixed(1) + '" x2="' + (50 + Math.sin(a) * (i % 3 ? 41 : 38)).toFixed(1) + '" y2="' + (50 - Math.cos(a) * (i % 3 ? 41 : 38)).toFixed(1) + '" stroke="' + INK + '" stroke-width="' + (i % 3 ? 2 : 3.5) + '" stroke-linecap="round"/>';
      }
      return '<svg viewBox="0 0 100 108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<circle cx="24" cy="12" r="11" fill="' + CORAL + '" stroke="' + INK + '" stroke-width="4"/><circle cx="76" cy="12" r="11" fill="' + CORAL + '" stroke="' + INK + '" stroke-width="4"/>' +
        '<circle cx="50" cy="56" r="46" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="5"/>' +
        '<g transform="translate(0 6)">' + ticks +
        '<line x1="50" y1="50" x2="49" y2="22" stroke="' + RED + '" stroke-width="5" stroke-linecap="round"/>' +
        '<line x1="50" y1="50" x2="46.6" y2="30" stroke="' + INK + '" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="50" cy="50" r="4.6" fill="' + INK + '"/></g></svg>';
    },
    // Süs ışıkları: sarkan ip ve renkli ampuller (genişliğe uyar)
    garland: function () {
      var cols = [CORAL, CREAM, RED, WHITE], out = '<svg viewBox="0 0 480 44" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">', i, x0, x1, mid;
      out += '<path d="M0 6';
      for (i = 0; i < 8; i++) { x0 = i * 60; out += ' Q' + (x0 + 30) + ' 24 ' + (x0 + 60) + ' 6'; }
      out += '" fill="none" stroke="' + CREAM + '" stroke-width="2.4" stroke-linecap="round"/>';
      for (i = 0; i < 8; i++) {
        x0 = i * 60; mid = x0 + 30;
        [[x0 + 14, 14.6], [mid, 15], [x0 + 46, 14.6]].forEach(function (b, j) {
          out += '<rect x="' + (b[0] - 2.6) + '" y="' + b[1] + '" width="5.2" height="5" rx="1.2" fill="' + INK + '" stroke="' + CREAM + '" stroke-width="1"/>' +
            '<ellipse cx="' + b[0] + '" cy="' + (b[1] + 11) + '" rx="5.6" ry="7.4" fill="' + cols[(i * 3 + j) % 4] + '" stroke="' + INK + '" stroke-width="1.8"/>';
        });
      }
      return out + '</svg>';
    },
    spark: function (cx, cy, r, fill) { return star4(cx, cy, r, fill || CREAM); },
    tree: null,
    gift: function () {
      return '<svg viewBox="0 0 120 124" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<rect x="18" y="58" width="84" height="58" rx="6" fill="' + CORAL + '" stroke="' + INK + '" stroke-width="4"/>' +
        '<rect x="53" y="58" width="14" height="58" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="3"/>' +
        '<g class="lid"><rect x="11" y="36" width="98" height="24" rx="6" fill="' + RED + '" stroke="' + INK + '" stroke-width="4"/>' +
        '<rect x="53" y="36" width="14" height="24" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="3"/>' +
        '<path d="M60 36 C38 4 14 22 60 36 Z" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M60 36 C82 4 106 22 60 36 Z" fill="' + CREAM + '" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/></g></svg>';
    },
  };
  TB.art.tree = TB.art.logo;   // eski ad (sayfalar hâlâ bunu çağırabilir)
})();
