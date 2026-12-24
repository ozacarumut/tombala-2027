/* Görsel efektler: kar, konfeti, havai fişek. Sadece gerektiğinde çalışır. */
(function () {
  var FX = (window.FX = {});
  var COLORS = ['#f04a3c', '#f58a1f', '#ffd23f', '#9bd13d', '#1fa37a', '#22b6c8', '#4b86f5', '#8b55d9', '#ee5aa6', '#ffffff'];
  function fit(c) { c.width = c.clientWidth || window.innerWidth; c.height = c.clientHeight || window.innerHeight; }
  function reduced() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  FX.snow = function (canvas, count) {
    var ctx = canvas.getContext('2d'), flakes = [], raf = 0, on = !reduced();
    function init() {
      fit(canvas); flakes = [];
      for (var i = 0; i < count; i++) {
        flakes.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, r: 1 + Math.random() * 2.6, v: 0.3 + Math.random() * 0.9, s: Math.random() * 6.28 });
      }
    }
    function tick() {
      if (!on) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.v; f.s += 0.012; f.x += Math.sin(f.s) * 0.4;
        if (f.y > canvas.height + 5) { f.y = -5; f.x = Math.random() * canvas.width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    }
    init();
    if (on) tick();
    window.addEventListener('resize', init);
    return {
      pause: function () { on = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, canvas.width, canvas.height); },
      resume: function () { if (!on && !reduced()) { on = true; tick(); } },
    };
  };

  FX.confetti = function (canvas) {
    var ctx = canvas.getContext('2d'), parts = [], raf = 0, running = false;
    function make(top) {
      return {
        x: Math.random() * canvas.width, y: top ? -20 - Math.random() * canvas.height * 0.5 : Math.random() * canvas.height * -0.2,
        vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3,
        w: 8 + Math.random() * 10, h: 5 + Math.random() * 8, c: COLORS[(Math.random() * COLORS.length) | 0],
      };
    }
    function tick() {
      if (!running) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.vx += Math.sin(p.rot) * 0.05;
        if (p.y > canvas.height + 20) parts[i] = make(true);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    }
    return {
      start: function () {
        if (running) return;
        fit(canvas); parts = [];
        for (var i = 0; i < 170; i++) parts.push(make(false));
        running = true; tick();
      },
      stop: function () { running = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, canvas.width, canvas.height); },
    };
  };

  FX.fireworks = function (canvas) {
    var ctx = canvas.getContext('2d'), rockets = [], sparks = [], raf = 0, running = false, next = 0;
    function launch() {
      rockets.push({ x: canvas.width * (0.15 + Math.random() * 0.7), y: canvas.height + 10, vy: -(canvas.height * (0.011 + Math.random() * 0.004)), top: canvas.height * (0.15 + Math.random() * 0.35), c: COLORS[(Math.random() * 9) | 0] });
    }
    function boom(r) {
      var n = 70 + ((Math.random() * 40) | 0);
      for (var i = 0; i < n; i++) {
        var a = Math.random() * 6.283, s = 1.5 + Math.random() * (canvas.height * 0.006);
        sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c: Math.random() < 0.25 ? '#ffd23f' : r.c });
      }
    }
    function tick() {
      if (!running) return;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'lighter';
      var now = Date.now();
      if (now > next) { launch(); if (Math.random() < 0.5) launch(); next = now + 280 + Math.random() * 380; }
      for (var i = rockets.length - 1; i >= 0; i--) {
        var r = rockets[i]; r.y += r.vy; r.vy *= 0.985;
        ctx.fillStyle = r.c; ctx.fillRect(r.x - 2, r.y, 4, 10);
        if (r.y <= r.top || Math.abs(r.vy) < 1.2) { boom(r); rockets.splice(i, 1); }
      }
      for (var j = sparks.length - 1; j >= 0; j--) {
        var s = sparks[j]; s.x += s.vx; s.y += s.vy; s.vy += 0.04; s.vx *= 0.99; s.life -= 0.012;
        if (s.life <= 0) { sparks.splice(j, 1); continue; }
        ctx.globalAlpha = s.life; ctx.fillStyle = s.c; ctx.fillRect(s.x, s.y, 3.5, 3.5);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    }
    return {
      start: function () { if (running) return; fit(canvas); rockets = []; sparks = []; running = true; tick(); },
      stop: function () { running = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, canvas.width, canvas.height); },
    };
  };
})();
