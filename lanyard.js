/*!
 * lanyard.js — sürüklenebilir, esneyen yaka kartı (bağımlılık yok)
 *
 * Kullanım:
 *   <div data-lanyard
 *        data-name="Hamza Arda Dağlı"
 *        data-role="Yazılım Mühendisliği Öğrencisi"
 *        data-photo="foto.jpg"
 *        data-site="hamzaardadagli.github.io"
 *        style="height:640px"></div>
 *   ...ve sayfanın sonuna lanyard.js dosyasını <script src="lanyard.js" defer> ile ekle.
 *
 * İsteğe bağlı ayarlar (data-*):
 *   data-initials       Kartta ve fotoğraf yoksa gösterilecek baş harfler
 *   data-strap-text     Kayış üzerindeki yazı (varsayılan: baş harfler + ".")
 *   data-strap-color    Kayış rengi (varsayılan #18181b)
 *   data-rope-length    Kayış uzunluğu, kutu yüksekliğine oranla (varsayılan 0.3)
 *   data-anchor-x       Kayışın asıldığı yatay konum, 0–1 arası (varsayılan 0.5)
 */
(function () {
  'use strict';

  var CSS = [
    '.lanyard{position:relative;width:100%;height:100%;min-height:420px;overflow:hidden;pointer-events:none;perspective:1100px;-webkit-user-select:none;user-select:none}',
    '.lanyard>canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}',
    '.lanyard-card{position:absolute;left:0;top:0;width:var(--lw);height:var(--lh);border-radius:18px;background:#f2f2f0;color:#111;',
    'box-shadow:0 40px 70px -25px rgba(0,0,0,.75),inset 0 0 0 1px rgba(0,0,0,.06);transform-origin:50% 0;will-change:transform;',
    'cursor:grab;touch-action:none;pointer-events:auto;overflow:hidden;transform-style:preserve-3d}',
    '.lanyard-card.is-dragging{cursor:grabbing}',
    '.lanyard-photo{position:absolute;left:0;right:0;bottom:62px;top:19%;display:flex;align-items:flex-end;justify-content:center}',
    '.lanyard-photo img{width:100%;height:100%;object-fit:cover;object-position:50% 0;filter:grayscale(1) contrast(1.05);pointer-events:none;-webkit-user-drag:none}',
    '.lanyard-initials{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-weight:800;',
    'font-size:calc(var(--lw) * .38);letter-spacing:-.05em;color:#d9d9d6;background:linear-gradient(#ebebe8,#e0e0dc)}',
    '.lanyard-hole{position:absolute;top:14px;left:50%;width:64px;height:13px;margin-left:-32px;border-radius:8px;background:#0c0c0f;box-shadow:inset 0 2px 3px rgba(0,0,0,.7)}',
    '.lanyard-brand{position:absolute;top:30px;left:16px;font-weight:800;font-size:calc(var(--lw) * .09);letter-spacing:-.04em;color:rgba(0,0,0,.09);line-height:1}',
    '.lanyard-site{position:absolute;top:38px;right:16px;font:500 calc(var(--lw) * .037)/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:rgba(0,0,0,.5)}',
    '.lanyard-info{position:absolute;left:0;right:0;bottom:0;height:62px;padding:12px 18px 0;background:#f2f2f0;border-top:1px solid rgba(0,0,0,.07)}',
    '.lanyard-name{font-weight:700;font-size:17px;letter-spacing:-.01em;line-height:1.2}',
    '.lanyard-role{font-size:12px;color:rgba(0,0,0,.55);margin-top:4px;line-height:1.3}',
    '.lanyard-shine{position:absolute;inset:0;pointer-events:none;background:linear-gradient(115deg,transparent 35%,rgba(255,255,255,.6) 50%,transparent 65%);',
    'background-size:300% 100%;background-position:var(--shine,50%) 0;mix-blend-mode:soft-light}'
  ].join('');

  function injectCSS() {
    if (document.getElementById('lanyard-css')) return;
    var s = document.createElement('style');
    s.id = 'lanyard-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---- Fizik ayarları ----
  var GRAVITY = 2400;      // px/s²
  var DAMPING = 0.988;     // hava sürtünmesi
  var ROPE_K = 0.55;       // kayış sertliği (düşük = daha esnek)
  var ITER = 10;           // kısıt çözüm turu
  var SEGMENTS = 16;       // kayıştaki nokta sayısı
  var STEP = 1 / 120;      // sabit fizik adımı
  var MAX_V = 45;          // adım başına en yüksek hız (px)
  var CLIP = 24;           // kayış ucu ile kart üst kenarı arası

  function Lanyard(root) {
    this.root = root;
    var d = root.dataset;
    var name = d.name || 'İsim Soyisim';
    var ini = d.initials || name.split(/\s+/).filter(Boolean).map(function (w) { return w[0]; })
      .slice(0, 2).join('').toLocaleUpperCase('tr');
    this.o = {
      name: name,
      role: d.role || '',
      photo: d.photo || '',
      initials: ini,
      site: d.site != null ? d.site : (location.hostname || ''),
      strapText: d.strapText || ini + '.',
      strapColor: d.strapColor || '#18181b',
      strapTextColor: d.strapTextColor || 'rgba(255,255,255,.78)',
      ropeRatio: parseFloat(d.ropeLength) || 0.3,
      anchorX: d.anchorX != null ? parseFloat(d.anchorX) : 0.5
    };
    this.drag = null;
    this.ry = 0; this.ryv = 0;
    this.acc = 0; this.last = 0;
    this.visible = true;
    this.reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.build();
    this.layout(true);
    this.bind();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  Lanyard.prototype.build = function () {
    var o = this.o, root = this.root;
    root.classList.add('lanyard');
    this.canvas = el('canvas');
    this.ctx = this.canvas.getContext('2d');
    var card = this.card = el('div', 'lanyard-card');
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', o.name + (o.role ? ', ' + o.role : '') + ' — yaka kartı');

    var photo = el('div', 'lanyard-photo');
    if (o.photo) {
      var img = el('img');
      img.src = o.photo; img.alt = ''; img.draggable = false;
      photo.appendChild(img);
    } else {
      photo.appendChild(el('div', 'lanyard-initials', o.initials));
    }
    card.appendChild(photo);
    card.appendChild(el('div', 'lanyard-hole'));
    card.appendChild(el('div', 'lanyard-brand', o.initials + '.'));
    if (o.site) card.appendChild(el('div', 'lanyard-site', o.site));
    if (o.name || o.role) {
      var info = el('div', 'lanyard-info');
      info.appendChild(el('div', 'lanyard-name', o.name));
      if (o.role) info.appendChild(el('div', 'lanyard-role', o.role));
      card.appendChild(info);
    }
    card.appendChild(el('div', 'lanyard-shine'));
    root.appendChild(this.canvas);
    root.appendChild(card);
  };

  Lanyard.prototype.layout = function (init) {
    var r = this.root.getBoundingClientRect();
    var W = this.W = r.width, H = this.H = r.height;
    var dpr = this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);

    this.cw = clamp(W * 0.6, 170, 260);
    this.ch = this.cw * 1.4;
    this.card.style.setProperty('--lw', this.cw + 'px');
    this.card.style.setProperty('--lh', this.ch + 'px');
    this.strapW = clamp(this.cw * 0.11, 20, 28);

    var ax = W * this.o.anchorX, ay = -12;
    var ropeLen = Math.max(70, H * this.o.ropeRatio);
    this.L = ropeLen / (SEGMENTS - 1);
    this.cardDist = CLIP + this.ch / 2;

    if (init) {
      var pts = [];
      for (var i = 0; i < SEGMENTS; i++) {
        var x, y;
        if (this.reduced) { x = ax; y = ay + i * this.L; }
        else { x = ax + i * this.L * 0.6; y = ay - i * this.L * 0.35; } // yukarıdan düşerek gelsin
        pts.push({ x: x, y: y, px: x, py: y, im: i === 0 ? 0 : 1 });
      }
      var A = pts[pts.length - 1];
      var bx = this.reduced ? A.x : A.x + this.cardDist * 0.8;
      var by = this.reduced ? A.y + this.cardDist : A.y - this.cardDist * 0.3;
      this.B = { x: bx, y: by, px: bx, py: by, im: 0.3 };
      this.pts = pts;
    } else {
      var dx = ax - this.pts[0].x;
      this.pts.concat([this.B]).forEach(function (p) { p.x += dx; p.px += dx; });
    }
    this.ax = ax; this.ay = ay;
  };

  Lanyard.prototype.bind = function () {
    var self = this, card = this.card;

    function local(e) {
      var r = self.root.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    card.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      try { card.setPointerCapture(e.pointerId); } catch (_) {}
      var m = local(e);
      var A = self.pts[self.pts.length - 1], B = self.B;
      var dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
      var ux = dx / d, uy = dy / d;            // kart ekseni
      var rx = m.x - A.x, ry = m.y - A.y;
      self.drag = {
        id: e.pointerId,
        u: rx * ux + ry * uy,
        v: rx * -uy + ry * ux,
        x: m.x, y: m.y
      };
      card.classList.add('is-dragging');
    });

    card.addEventListener('pointermove', function (e) {
      if (!self.drag || e.pointerId !== self.drag.id) return;
      var m = local(e);
      self.drag.x = m.x; self.drag.y = m.y;
    });

    function end(e) {
      if (!self.drag || e.pointerId !== self.drag.id) return;
      self.drag = null;
      card.classList.remove('is-dragging');
    }
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
    card.addEventListener('lostpointercapture', end);

    if ('ResizeObserver' in window) {
      new ResizeObserver(function () { self.layout(false); }).observe(this.root);
    } else {
      window.addEventListener('resize', function () { self.layout(false); });
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        self.visible = en[0].isIntersecting;
        if (self.visible) { self.last = 0; requestAnimationFrame(self.loop); }
      }).observe(this.root);
    }
  };

  function solve(a, b, rest, k) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-6) return;
    var w = a.im + b.im;
    if (!w) return;
    var f = ((d - rest) / d) * k / w;
    a.x += dx * f * a.im; a.y += dy * f * a.im;
    b.x -= dx * f * b.im; b.y -= dy * f * b.im;
  }

  Lanyard.prototype.applyDrag = function () {
    var dr = this.drag; if (!dr) return;
    var A = this.pts[this.pts.length - 1], B = this.B;
    var dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
    var ux = dx / d, uy = dy / d;
    var gx = A.x + ux * dr.u - uy * dr.v;
    var gy = A.y + uy * dr.u + ux * dr.v;
    var mg = Math.min(this.cw * 0.45, this.W / 2);
    var tx = clamp(dr.x, mg, this.W - mg), ty = clamp(dr.y, 0, this.H - 20);
    var mx = tx - gx, my = ty - gy;
    A.x += mx; A.y += my; B.x += mx; B.y += my;
  };

  Lanyard.prototype.step = function (dt) {
    var g = GRAVITY * dt * dt;
    var all = this.pts.concat([this.B]);
    var i, p;
    for (i = 0; i < all.length; i++) {
      p = all[i];
      if (!p.im) continue;
      var vx = (p.x - p.px) * DAMPING, vy = (p.y - p.py) * DAMPING;
      var sp = Math.hypot(vx, vy);
      if (sp > MAX_V) { vx *= MAX_V / sp; vy *= MAX_V / sp; }
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + g;
    }
    var n = this.pts.length, W = this.W, H = this.H;
    for (var it = 0; it < ITER; it++) {
      for (i = 0; i < n - 1; i++) solve(this.pts[i], this.pts[i + 1], this.L, ROPE_K);
      solve(this.pts[n - 1], this.B, this.cardDist, 1);
      this.pts[0].x = this.ax; this.pts[0].y = this.ay;
      this.applyDrag();
    }
    for (i = 0; i < all.length; i++) {
      p = all[i];
      if (p.y > H - 4) p.y = H - 4;
    }
    // kartın kendi ekseninde dönmesi (3B kıvrılma hissi)
    var bvx = this.B.x - this.B.px;
    var target = clamp(bvx * 3.2, -45, 45);
    this.ryv += (target - this.ry) * 0.06;
    this.ryv *= 0.86;
    this.ry += this.ryv;
  };

  Lanyard.prototype.readColors = function () {
    var cs = getComputedStyle(this.root);
    var c = cs.getPropertyValue('--lanyard-strap').trim();
    var t = cs.getPropertyValue('--lanyard-strap-text').trim();
    this.strapColor = c || this.o.strapColor;
    this.strapTextColor = t || this.o.strapTextColor;
  };

  Lanyard.prototype.render = function () {
    if (!this.frame || this.frame++ % 30 === 0) { this.frame = this.frame || 1; this.readColors(); }
    var ctx = this.ctx, dpr = this.dpr, pts = this.pts, n = pts.length;
    var A = pts[n - 1], B = this.B;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);

    var dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
    var ux = dx / d, uy = dy / d;
    var ang = Math.atan2(-ux, uy);

    // halka (kartın deliğinden geçer; kartın arkasında kalır)
    ctx.save();
    ctx.translate(A.x, A.y);
    ctx.rotate(ang);
    var holeY = CLIP + 20;
    ctx.beginPath();
    ctx.ellipse(0, (6 + holeY) / 2 + 2, 7, (holeY - 6) / 2 + 2, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#0e0e10'; ctx.stroke();
    ctx.restore();

    // kayış
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < n - 1; i++) {
      var mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    ctx.lineTo(A.x, A.y);
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    ctx.strokeStyle = this.strapColor; ctx.lineWidth = this.strapW; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = this.strapW - 6; ctx.stroke();

    // kayış üzerindeki yazılar
    var lens = [0], total = 0;
    for (i = 1; i < n; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      lens.push(total);
    }
    ctx.fillStyle = this.strapTextColor;
    ctx.font = '800 ' + Math.round(this.strapW * 0.48) + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var seg = 1;
    for (var s = 60; s < total - 30; s += 110) {
      while (seg < n - 1 && lens[seg] < s) seg++;
      var p0 = pts[seg - 1], p1 = pts[seg];
      var t = (s - lens[seg - 1]) / ((lens[seg] - lens[seg - 1]) || 1);
      ctx.save();
      ctx.translate(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t);
      ctx.rotate(Math.atan2(p1.y - p0.y, p1.x - p0.x));
      ctx.fillText(this.o.strapText, 0, 0);
      ctx.restore();
    }

    // metal klips
    ctx.save();
    ctx.translate(A.x, A.y);
    ctx.rotate(ang);
    var cw = this.strapW + 8;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-cw / 2, -10, cw, 18, 4); else ctx.rect(-cw / 2, -10, cw, 18);
    ctx.fillStyle = '#232327'; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.stroke();
    ctx.restore();

    // kart
    var tx = A.x + ux * CLIP, ty = A.y + uy * CLIP;
    this.card.style.transform =
      'translate3d(' + (tx - this.cw / 2).toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0) rotate(' +
      ang.toFixed(4) + 'rad) rotateY(' + this.ry.toFixed(2) + 'deg)';
    this.card.style.setProperty('--shine', (50 + this.ry * 1.4 + ang * 60).toFixed(1) + '%');
  };

  Lanyard.prototype.loop = function (now) {
    if (!this.visible) return;
    if (!this.last) this.last = now;
    var dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.acc += dt;
    while (this.acc >= STEP) { this.step(STEP); this.acc -= STEP; }
    this.render();
    requestAnimationFrame(this.loop);
  };

  function init() {
    injectCSS();
    var nodes = document.querySelectorAll('[data-lanyard]');
    for (var i = 0; i < nodes.length; i++) {
      if (!nodes[i].__lanyard) nodes[i].__lanyard = new Lanyard(nodes[i]);
    }
  }

  window.Lanyard = { init: init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
