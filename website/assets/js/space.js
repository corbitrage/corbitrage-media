/* Space motion: a drifting, twinkling star field with scroll parallax and an occasional shooting star,
   plus planets orbiting the hero card. Decorative only. Static when the visitor prefers reduced motion. */
(function () {
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Orbiting planets inside the hero card (CSS animates them; static under reduced motion)
  var hv = document.querySelector(".hero-visual");
  if (hv && !hv.querySelector(".space-orbit")) {
    var o = document.createElement("div");
    o.className = "space-orbit";
    o.setAttribute("aria-hidden", "true");
    o.innerHTML = '<span class="so-ring so-1"></span><span class="so-ring so-2"></span><span class="so-ring so-3"></span>';
    hv.insertBefore(o, hv.firstChild);
  }

  var c = document.createElement("canvas");
  c.className = "space-bg";
  c.setAttribute("aria-hidden", "true");
  document.body.insertBefore(c, document.body.firstChild);
  var ctx = c.getContext("2d");
  if (!ctx) return;

  var W = 0, H = 0, dpr = 1, stars = [], shoot = null, nextShoot = 0;
  var scrollY = window.pageYOffset || 0, last = 0, raf = 0;
  var COLORS = ["15,107,110", "200,135,26", "86,104,112"];

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function build() {
    var n = Math.round(Math.min(95, Math.max(30, (W * H) / 17000)));
    stars = [];
    for (var i = 0; i < n; i++) {
      var z = Math.random();                         // depth: 0 far, 1 near
      stars.push({
        x: rnd(0, W), y: rnd(0, H), z: z,
        r: 0.7 + z * 1.9,
        a: 0.3 + z * 0.34,
        vx: -(2 + z * 7),                            // gentle leftward drift
        vy: -(5 + z * 10),                          // stars rise upward
        tw: rnd(1.5, 3.2), ph: rnd(0, 6.28),
        c: COLORS[(Math.random() * 3) | 0]
      });
    }
  }

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
    draw(performance.now(), 0);
  }

  function draw(t, dt) {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      if (!reduce) {
        s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.x < -4) s.x = W + 4;
        if (s.y < -4) s.y = H + 4;
      }
      var py = s.y - scrollY * (0.03 + s.z * 0.14);  // parallax on scroll
      py = ((py % H) + H) % H;
      var tw = reduce ? 1 : 0.18 + 0.82 * (0.5 + 0.5 * Math.sin(t / 1000 * s.tw + s.ph));
      var al = s.a * tw;
      ctx.fillStyle = "rgba(" + s.c + "," + al.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(s.x, py, s.r, 0, 6.2832); ctx.fill();
      if (s.z > 0.82) {                               // faint halo on the nearest stars
        ctx.strokeStyle = "rgba(" + s.c + "," + (al * 0.45).toFixed(3) + ")";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(s.x, py, s.r + 3.2, 0, 6.2832); ctx.stroke();
      }
    }
    if (!reduce) {
      if (!shoot && t > nextShoot) {
        shoot = { x: rnd(W * 0.45, W * 0.95), y: rnd(0, H * 0.35), life: 0, len: rnd(90, 150) };
      }
      if (shoot) {
        shoot.life += dt;
        var p = shoot.life / 0.9;
        if (p >= 1) { shoot = null; nextShoot = t + rnd(8000, 14000); }
        else {
          var hx = shoot.x - 520 * shoot.life, hy = shoot.y - 300 * shoot.life;
          var tx = hx + shoot.len * 0.86, ty = hy + shoot.len * 0.5;
          var g = ctx.createLinearGradient(hx, hy, tx, ty);
          var fade = Math.sin(p * Math.PI);
          g.addColorStop(0, "rgba(200,135,26," + (0.7 * fade).toFixed(3) + ")");
          g.addColorStop(1, "rgba(200,135,26,0)");
          ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
        }
      }
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 22) return;                      // about 45 fps cap
    var dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    draw(now, dt);
  }

  function start() { if (!reduce && !raf) { last = performance.now(); nextShoot = last + 4000; raf = requestAnimationFrame(frame); } }
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }

  window.addEventListener("scroll", function () { scrollY = window.pageYOffset || 0; if (reduce) draw(performance.now(), 0); }, { passive: true });
  window.addEventListener("resize", size);
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  size();
  start();
})();
