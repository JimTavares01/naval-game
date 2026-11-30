// main.js — the battle map: drawing, animation and map input (Phaser).
// Game rules live in rules.js; the dashboard and weapons screen live in ui.js.
(function () {
  'use strict';
  const R = window.Rules;
  const App = window.App;
  let PLAYER = 'US'; // set from the setup screen when the battle starts
  const MAP_W = R.MAP.width, MAP_H = R.MAP.height;
  const TEX = 8;   // ship art is drawn 8x larger than shown, so it stays sharp when zoomed in
  const SHIP_SCALE = 1.5; // ships drawn a little larger than life so they read on the big map
  const COV = 1;   // coverage layers are drawn at 1 pixel per map unit

  const COLORS = {
    sea: 0x1d3b53, grid: 0x2b5175, land: 0x5b6b3a, landEdge: 0xc8b77a,
    US: 0xa9c4dd, IJN: 0x9a9a9a, ijnMark: 0xc23b22, unknown: 0x8d969e, select: 0xffd54a,
    plan: 0xffffff, wake: 0xd8e8f5, radar: 0x45e09a, guns: 0xff7a5c, target: 0xff5a4a, est: 0xff8f6b,
  };
  const FONT = 'Georgia, "Times New Roman", serif';

  class Battle extends Phaser.Scene {
    constructor() { super('battle'); }

    create() {
      App.scene = this;
      PLAYER = App.PLAYER;
      this.dpr = App.dpr;
      this.userZoom = 1;
      this.wakes = {};

      this.makeShipTextures();

      this.seaGfx = this.add.graphics();
      this.gridGfx = this.add.graphics();
      this.landGfx = this.add.graphics();
      this.coastGfx = this.add.graphics();
      this.makeCoverageLayers();
      this.exitGfx = this.add.graphics();
      this.wakeGfx = this.add.graphics();
      this.smokeGfx = this.add.graphics();
      this.estGfx = this.add.graphics();
      this.planGfx = this.add.graphics();
      this.weapGfx = this.add.graphics();
      this.selGfx = this.add.graphics();
      this.contactGfx = this.add.graphics();

      this.shipSprites = {};
      this.labels = {};
      for (const s of App.state.ships) {
        this.shipSprites[s.id] = this.add.image(s.x, s.y, `${s.side}-${s.cls}`).setAngle(s.heading).setScale(SHIP_SCALE / TEX);
        this.labels[s.id] = this.makeText(s.side === PLAYER ? '#d7e6f3' : '#f0c9c0');
        this.wakes[s.id] = [{ x: s.x, y: s.y }];
      }
      this.contactText = {};
      this.aimText = {};
      this.estText = {};
      this.planText = {};
      for (const s of App.state.ships) {
        if (s.side === PLAYER) { this.planText[s.id] = this.makeText('#ffffff', 11); continue; }
        this.contactText[s.id] = this.makeText('#e6c9c3');
        this.aimText[s.id] = this.makeText('#ffd0c4', 14, true);
        this.estText[s.id] = this.makeText('#ff9f80', 12);
      }
      this.shotGfx = this.add.graphics();
      this.exitText = this.makeText('#9ff0c6', 13, true);

      this.drawStatic();
      this.setupInput();
      this.scale.on('resize', () => this.fit());
      this.fit();
      this.updateCoverage();
      App.render();
      this.refresh();
    }

    // Text that stays the same size on screen at any zoom, rendered at full device resolution.
    makeText(color, size = 12, bold = false) {
      return this.add.text(0, 0, '', {
        fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal',
        stroke: '#0b1620', strokeThickness: 3,
      }).setOrigin(0.5, 0).setResolution(this.dpr).setVisible(false);
    }
    allTexts() {
      return [...Object.values(this.labels), ...Object.values(this.contactText), ...Object.values(this.aimText),
        ...Object.values(this.estText), ...Object.values(this.planText), this.exitText];
    }

    // n screen (CSS) pixels expressed in map units at the current zoom
    px(n) { return (n * this.dpr) / this.cameras.main.zoom; }

    // ---------- ship art ----------
    makeShipTextures() {
      const k = TEX;
      const P = (x, y) => new Phaser.Geom.Point(x * k, y * k);
      for (const side of ['US', 'IJN']) {
        for (const cls of Object.keys(R.SHIP_CLASSES)) {
          const L = R.SHIP_CLASSES[cls].length, B = cls === 'DD' ? 9 : 12;
          const g = this.make.graphics({ x: 0, y: 0, add: false });
          const hull = [P(2, B / 2 - B * 0.35), P(L * 0.62, 1), P(L * 0.86, 2.2), P(L - 1, B / 2), P(L * 0.86, B - 2.2), P(L * 0.62, B - 1), P(2, B / 2 + B * 0.35)];
          g.fillStyle(COLORS[side], 1).fillPoints(hull, true);
          g.lineStyle(1.3 * k, 0x0b1620, 1).strokePoints(hull, true);
          g.lineStyle(0.6 * k, 0x6c8297, 0.8).lineBetween(4 * k, (B / 2) * k, L * 0.9 * k, (B / 2) * k);
          g.fillStyle(0x2a3a48, 1).fillRect(L * 0.38 * k, (B / 2 - 2.6) * k, L * 0.2 * k, 5.2 * k);
          g.fillStyle(0x3a4a58, 1).fillCircle(L * 0.33 * k, (B / 2) * k, 1.5 * k).fillCircle(L * 0.6 * k, (B / 2) * k, 1.5 * k);
          const turrets = cls === 'DD' ? [0.75, 0.2] : cls === 'CL' ? [0.8, 0.7, 0.22, 0.12] : cls === 'CA' ? [0.82, 0.71, 0.18] : [];
          if (cls === 'AP') { // cargo hatches instead of guns
            g.fillStyle(0x4a5866, 1);
            for (const t of [0.16, 0.28, 0.66, 0.78]) g.fillRect(L * t * k, (B / 2 - 3) * k, L * 0.08 * k, 6 * k);
          }
          g.fillStyle(0x24323f, 1);
          for (const t of turrets) g.fillCircle(L * t * k, (B / 2) * k, 2.1 * k);
          if (side === 'IJN') g.fillStyle(COLORS.ijnMark, 1).fillCircle(L * 0.48 * k, (B / 2) * k, 1.6 * k);
          g.generateTexture(`${side}-${cls}`, (L + 1) * k, (B + 1) * k);
          g.destroy();
        }
      }
      // an unidentified ship: a plain grey silhouette with no detail
      const L = 40, B = 10, g = this.make.graphics({ x: 0, y: 0, add: false });
      const hull = [P(2, B / 2 - 3), P(L * 0.65, 1), P(L - 1, B / 2), P(L * 0.65, B - 1), P(2, B / 2 + 3)];
      g.fillStyle(COLORS.unknown, 1).fillPoints(hull, true).lineStyle(1.3 * k, 0x0b1620, 1).strokePoints(hull, true);
      g.generateTexture('UNKNOWN', (L + 1) * k, (B + 1) * k);
      g.destroy();
    }

    drawStatic() {
      this.seaGfx.fillStyle(COLORS.sea, 1).fillRect(0, 0, MAP_W, MAP_H);
      for (const isl of App.state.islands) {
        this.landGfx.fillStyle(COLORS.land, 1).fillPoints(isl.points.map(([x, y]) => new Phaser.Geom.Point(x, y)), true);
      }
    }

    // ---------- coverage layers: what the fleet can see (visual) and reach (radar) ----------
    makeCoverageLayers() {
      const w = MAP_W * COV, h = MAP_H * COV;
      const canvas = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
      this.covMask = canvas(); this.covTmp = canvas(); this.covEdge = canvas();
      this.visTex = this.textures.createCanvas('visLayer', w, h);
      this.radTex = this.textures.createCanvas('radLayer', w, h);
      this.visImg = this.add.image(0, 0, 'visLayer').setOrigin(0).setScale(1 / COV);
      this.radImg = this.add.image(0, 0, 'radLayer').setOrigin(0).setScale(1 / COV);
    }

    landPath(ctx) {
      ctx.beginPath();
      for (const isl of App.state.islands) {
        isl.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * COV, y * COV) : ctx.moveTo(x * COV, y * COV)));
        ctx.closePath();
      }
    }
    project(s, p, far) {
      const dx = p[0] - s.x, dy = p[1] - s.y, L = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / L) * far, p[1] + (dy / L) * far];
    }

    // Area any of my ships covers out to `range`, minus the shadow each island casts away from that ship.
    drawCoverageMask(range, eyes) {
      const st = App.state, mask = this.covMask.getContext('2d'), tmp = this.covTmp.getContext('2d');
      const w = this.covMask.width, h = this.covMask.height, FAR = 4000;
      mask.globalCompositeOperation = 'source-over';
      mask.clearRect(0, 0, w, h);
      for (const s of st.ships) {
        if (s.side !== PLAYER || !R.inPlay(s) || range <= 0) continue;
        tmp.globalCompositeOperation = 'source-over';
        tmp.clearRect(0, 0, w, h);
        tmp.fillStyle = '#fff';
        tmp.beginPath(); tmp.arc(s.x * COV, s.y * COV, range * COV, 0, Math.PI * 2); tmp.fill();
        tmp.globalCompositeOperation = 'destination-out';
        for (const isl of st.islands) {
          const p = isl.points;
          for (let i = 0; i < p.length; i++) {
            const a = p[i], b = p[(i + 1) % p.length];
            const pa = this.project(s, a, FAR), pb = this.project(s, b, FAR);
            tmp.beginPath();
            tmp.moveTo(a[0] * COV, a[1] * COV); tmp.lineTo(b[0] * COV, b[1] * COV);
            tmp.lineTo(pb[0] * COV, pb[1] * COV); tmp.lineTo(pa[0] * COV, pa[1] * COV); tmp.closePath();
            tmp.fill();
          }
        }
        if (eyes) for (const p of st.smoke) { // smoke hides what lies behind it from this ship
          const r = R.smokeRadius(p, st.turn), dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
          tmp.beginPath(); tmp.arc(p.x * COV, p.y * COV, r * COV, 0, Math.PI * 2); tmp.fill();
          if (d <= r) continue;
          const th = Math.atan2(dy, dx), a = Math.asin(r / d), t = Math.sqrt(d * d - r * r);
          const t1 = [s.x + Math.cos(th - a) * t, s.y + Math.sin(th - a) * t], t2 = [s.x + Math.cos(th + a) * t, s.y + Math.sin(th + a) * t];
          const f1 = this.project(s, t1, FAR), f2 = this.project(s, t2, FAR);
          tmp.beginPath(); tmp.moveTo(t1[0] * COV, t1[1] * COV); tmp.lineTo(t2[0] * COV, t2[1] * COV);
          tmp.lineTo(f2[0] * COV, f2[1] * COV); tmp.lineTo(f1[0] * COV, f1[1] * COV); tmp.closePath(); tmp.fill();
        }
        mask.drawImage(this.covTmp, 0, 0);
      }
      mask.globalCompositeOperation = 'destination-out';
      this.landPath(mask); mask.fill();
      mask.globalCompositeOperation = 'source-over';
    }

    // Paint one layer: dark veil outside coverage, a light tint inside, a coloured edge on the boundary.
    paintLayer(tex, veilAlpha, tint, tintAlpha, edgeColor) {
      const ctx = tex.getContext(), w = tex.width, h = tex.height;
      const edge = this.covEdge.getContext('2d');
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = `rgba(2, 6, 12, ${veilAlpha})`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.covMask, 0, 0);
      this.landPath(ctx); ctx.fill();                 // land is always shown
      ctx.globalCompositeOperation = 'source-over';
      // tint inside coverage
      edge.globalCompositeOperation = 'source-over';
      edge.clearRect(0, 0, w, h);
      edge.drawImage(this.covMask, 0, 0);
      edge.globalCompositeOperation = 'source-in';
      edge.fillStyle = tint; edge.fillRect(0, 0, w, h);
      ctx.globalAlpha = tintAlpha; ctx.drawImage(this.covEdge, 0, 0); ctx.globalAlpha = 1;
      // edge: grow the coverage a little, take away the original, drop the coastline
      const r = 2.6 * COV;
      edge.globalCompositeOperation = 'source-over';
      edge.clearRect(0, 0, w, h);
      for (let a = 0; a < 16; a++) edge.drawImage(this.covMask, Math.cos((a / 16) * Math.PI * 2) * r, Math.sin((a / 16) * Math.PI * 2) * r);
      edge.globalCompositeOperation = 'destination-out';
      edge.drawImage(this.covMask, 0, 0);
      this.landPath(edge); edge.lineWidth = 7 * COV; edge.stroke(); edge.fill();
      edge.globalCompositeOperation = 'source-in';
      edge.fillStyle = edgeColor; edge.fillRect(0, 0, w, h);
      edge.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.covEdge, 0, 0);
      tex.refresh();
    }

    updateCoverage() {
      const st = App.state;
      this.drawCoverageMask(R.sightRange(st.visibility), true);
      this.paintLayer(this.visTex, 0.6, '#cfe6ff', 0.07, 'rgba(242, 247, 251, 0.95)');
      if (R.RADAR[PLAYER] > 0) {
        this.drawCoverageMask(R.RADAR[PLAYER], false);
        this.paintLayer(this.radTex, 0.45, '#45e09a', 0.14, 'rgba(69, 224, 154, 0.95)');
      }
    }

    // ---------- camera: fit the map, then user zoom on top ----------
    fit() {
      const cam = this.cameras.main, w = this.scale.width, h = this.scale.height;
      cam.setViewport(0, 0, w, h);
      this.fitZoom = Math.min(w / MAP_W, h / MAP_H);
      this.applyZoom(this.userZoom);
    }
    applyZoom(z, sx, sy) {
      const cam = this.cameras.main;
      z = Phaser.Math.Clamp(z, 1, 6);
      const before = sx !== undefined ? cam.getWorldPoint(sx, sy) : null;
      this.userZoom = z;
      cam.setZoom(this.fitZoom * z);
      if (before) {
        cam.preRender();
        const after = cam.getWorldPoint(sx, sy);
        cam.scrollX += before.x - after.x; cam.scrollY += before.y - after.y;
      }
      this.clampCamera();
      this.onZoomChanged();
    }
    // Keep the map in view: centred when it is smaller than the screen, edge-clamped when larger.
    clampCamera() {
      const cam = this.cameras.main;
      const vw = cam.width / cam.zoom, vh = cam.height / cam.zoom;
      const cx = cam.scrollX + cam.width / 2, cy = cam.scrollY + cam.height / 2;
      const clampC = (c, v, M) => (v >= M ? M / 2 : Phaser.Math.Clamp(c, v / 2, M - v / 2));
      cam.scrollX = clampC(cx, vw, MAP_W) - cam.width / 2; cam.scrollY = clampC(cy, vh, MAP_H) - cam.height / 2;
    }
    zoomBy(f) { this.applyZoom(this.userZoom * f, this.scale.width / 2, this.scale.height / 2); }
    fitView() { this.applyZoom(1); this.cameras.main.centerOn(MAP_W / 2, MAP_H / 2); this.clampCamera(); }
    onZoomChanged() {
      const sc = this.dpr / this.cameras.main.zoom;
      for (const t of this.allTexts()) t.setScale(sc);
      this.refresh();
      if (App.render && !this._renderQueued) {
        this._renderQueued = true;
        requestAnimationFrame(() => { this._renderQueued = false; App.render(); });
      }
    }

    // ---------- input: click = steer / select / target, drag = pan, pinch / wheel = zoom ----------
    setupInput() {
      this.input.addPointer(1);
      this.gesture = null;
      this.input.on('wheel', (p, over, dx, dy) => this.applyZoom(this.userZoom * (dy > 0 ? 0.88 : 1.14), p.x, p.y));
      this.input.on('pointerdown', (p) => {
        const p1 = this.input.pointer1, p2 = this.input.pointer2;
        if (p1.isDown && p2.isDown) { this.gesture = { type: 'pinch', dist: Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y) }; return; }
        this.gesture = { type: 'maybeTap', x: p.x, y: p.y };
      });
      this.input.on('pointermove', (p) => {
        const g = this.gesture, cam = this.cameras.main;
        if (!g) return;
        if (g.type === 'pinch') {
          const p1 = this.input.pointer1, p2 = this.input.pointer2;
          if (!(p1.isDown && p2.isDown)) return;
          const d = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
          if (g.dist > 0) this.applyZoom(this.userZoom * (d / g.dist), (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
          g.dist = d; return;
        }
        if (!p.isDown) return;
        if (g.type === 'maybeTap' && Phaser.Math.Distance.Between(p.x, p.y, g.x, g.y) > 8 * this.dpr) g.type = 'pan';
        if (g.type === 'pan') {
          cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom;
          cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
          this.clampCamera();
        }
      });
      this.input.on('pointerup', (p) => {
        const g = this.gesture;
        if (g && g.type === 'pinch') { if (!this.input.pointer1.isDown && !this.input.pointer2.isDown) this.gesture = null; return; }
        this.gesture = null;
        if (g && g.type === 'maybeTap') this.onTap(this.cameras.main.getWorldPoint(p.x, p.y));
      });
    }

    onTap(wp) {
      const st = App.state;
      if (App.busy || st.over) return;
      const ship = App.selected();
      // 1. Click on one of my ships selects it (both screens)
      for (const s of st.ships) {
        if (s.side !== PLAYER || !R.inPlay(s)) continue;
        if (Math.hypot(s.x - wp.x, s.y - wp.y) < Math.max(this.px(22), R.SHIP_CLASSES[s.cls].length / 2 + 4)) {
          App.selectedId = s.id; App.changed(); return;
        }
      }
      // 2. Weapons screen: click an enemy (seen or on radar) to target it
      if (App.screen === 'weapons') {
        let hit = null, best = this.px(30);
        for (const [id, c] of Object.entries(st.contacts[PLAYER])) {
          if (c.status === 'lost') continue;
          const d = Math.hypot(c.x - wp.x, c.y - wp.y);
          if (d < best) { best = d; hit = id; }
        }
        if (hit && ship && R.fireSolution(st, ship, hit)) { R.setOrders(st, ship.id, { target: hit }); App.changed(); }
        return;
      }
      // 3. Fleet picture: click the sea to steer the selected ship
      if (!ship || !R.inPlay(ship) || ship.aground) return;
      R.setOrders(st, ship.id, { heading: R.headingTo(ship.x, ship.y, wp.x, wp.y) });
      if (ship.orders.speed === 'stop') R.setOrders(st, ship.id, { speed: 'slow' });
      App.changed();
    }

    // ---------- draw everything that depends on state and display settings ----------
    refresh() {
      if (!this.planGfx) return;
      const st = App.state, S = App.settings, px = (n) => this.px(n);
      if (App.selected() && !R.inPlay(App.selected())) {
        const next = st.ships.find((x) => x.side === PLAYER && R.inPlay(x));
        App.selectedId = next ? next.id : null;
      }
      const ship = App.selected();
      const weapons = App.screen === 'weapons';
      const active = !App.busy && !st.over;
      const contacts = st.contacts[PLAYER];
      const mine = st.ships.filter((s) => s.side === PLAYER && R.inPlay(s));

      // grid and coastlines (line widths stay constant on screen)
      this.gridGfx.clear();
      if (S.grid) {
        this.gridGfx.lineStyle(px(1), COLORS.grid, 0.55);
        for (let x = 100; x < MAP_W; x += 100) this.gridGfx.lineBetween(x, 0, x, MAP_H);
        for (let y = 100; y < MAP_H; y += 100) this.gridGfx.lineBetween(0, y, MAP_W, y);
      }
      this.coastGfx.clear().lineStyle(px(2), COLORS.landEdge, 1);
      for (const isl of st.islands) this.coastGfx.strokePoints(isl.points.map(([x, y]) => new Phaser.Geom.Point(x, y)), true);

      // sensor layers
      this.visImg.setVisible(!!S.vis);
      this.radImg.setVisible(!!S.radar && R.RADAR[PLAYER] > 0);

      // mission exit zone (destination / escape line)
      const ex = R.MISSIONS[st.mission].exit;
      this.exitGfx.clear();
      if (ex) {
        const x0 = ex.dir === 'east' ? ex.x : 0, w = ex.dir === 'east' ? MAP_W - ex.x : ex.x;
        this.exitGfx.fillStyle(0x45e09a, 0.08).fillRect(x0, 0, w, MAP_H);
        this.dashedLine(this.exitGfx, ex.x, 0, ex.x, MAP_H, 0x45e09a, 0.7);
        const mineGoal = ex.side === PLAYER;
        this.exitText.setText(`${ex.label}\n${mineGoal ? 'your goal' : 'enemy goal'}`).setAlign('center')
          .setPosition(ex.dir === 'east' ? ex.x + w / 2 : ex.x + px(70), MAP_H / 2).setVisible(true);
      }

      // smoke screens
      this.smokeGfx.clear();
      for (const p of st.smoke) {
        const age = st.turn - p.turn, r = R.smokeRadius(p, st.turn);
        this.smokeGfx.fillStyle(0xb9c0c6, 0.42 - 0.1 * age).fillCircle(p.x, p.y, r);
        this.smokeGfx.fillStyle(0xdfe3e6, 0.18 - 0.04 * age).fillCircle(p.x - r * 0.2, p.y - r * 0.2, r * 0.6);
      }

      // planned courses (fleet picture only)
      this.planGfx.clear();
      for (const id in this.planText) this.planText[id].setVisible(false);
      if (active && S.course && !weapons) for (const s of mine) {
        if (s.aground) continue;
        const plan = R.planPath(st, s), sel = ship && s.id === ship.id;
        const col = plan.grounded ? 0xff5a4a : COLORS.plan;
        this.planGfx.lineStyle(px(sel ? 2.8 : 2), col, sel ? 0.95 : 0.6).beginPath();
        plan.points.forEach((p, i) => (i ? this.planGfx.lineTo(p.x, p.y) : this.planGfx.moveTo(p.x, p.y)));
        this.planGfx.strokePath();
        const end = plan.points[plan.points.length - 1];
        this.planGfx.fillStyle(col, sel ? 1 : 0.6).fillCircle(end.x, end.y, px(4.5));
        const sp = s.orders.speed;
        if (sel || plan.grounded) this.planText[s.id].setText(plan.grounded ? 'aground!' : sp[0].toUpperCase() + sp.slice(1))
          .setPosition(end.x + px(16), end.y - px(18)).setVisible(true);
      }

      // weapons view: gun range of the selected ship, target lines
      this.weapGfx.clear();
      if (active && weapons) {
        if (ship) this.weapGfx.fillStyle(COLORS.guns, 0.05).fillCircle(ship.x, ship.y, R.GUNS[ship.cls].range)
          .lineStyle(px(2), COLORS.guns, 0.9).strokeCircle(ship.x, ship.y, R.GUNS[ship.cls].range);
        for (const s of mine) {
          if (!s.orders.target) continue;
          const c = contacts[s.orders.target];
          if (!c) continue;
          const ok = !!R.fireSolution(st, s, s.orders.target), sel = ship && s.id === ship.id;
          this.dashedLine(this.weapGfx, s.x, s.y, c.x, c.y, COLORS.target, ok ? (sel ? 0.95 : 0.55) : 0.25);
        }
      }

      // selection ring
      this.selGfx.clear();
      if (ship && active) this.selGfx.lineStyle(px(2), COLORS.select, 1).strokeCircle(ship.x, ship.y, Math.max(px(18), 30));

      // ships and labels
      for (const s of st.ships) {
        const spr = this.shipSprites[s.id], lab = this.labels[s.id];
        const c = contacts[s.id];
        const seen = R.inPlay(s) && (s.side === PLAYER || (c && c.status === 'visual'));
        spr.setVisible(seen);
        if (s.side !== PLAYER && c) {
          const key = c.ident >= 1 ? `${s.side}-${s.cls}` : 'UNKNOWN';
          if (spr.texture.key !== key) spr.setTexture(key);
        }
        if (s.hp <= s.maxHp / 2 && R.inPlay(s)) spr.setTint(s.aground ? 0xb07050 : 0xe0a080);
        const parts = [];
        const crowded = this.userZoom < 1.8 && s.side === PLAYER && !(ship && s.id === ship.id);
        if (S.names && !crowded) parts.push(s.side === PLAYER ? s.name : R.contactName(st, PLAYER, s.id));
        if (S.hp && !crowded && s.hp < s.maxHp && (s.side === PLAYER || (c && c.ident >= 2))) parts.push(`${s.hp}/${s.maxHp}`);
        lab.setText(parts.join('  ')).setVisible(seen && parts.length > 0);
        if (!this.animating) { spr.setPosition(s.x, s.y).setAngle(s.heading); lab.setPosition(s.x, s.y + px(14)); }
      }

      // wakes
      this.wakeGfx.clear();
      if (S.wakes) for (const s of st.ships) {
        if (!R.inPlay(s)) continue;
        if (s.side !== PLAYER && !(contacts[s.id] && contacts[s.id].status === 'visual')) continue;
        const pts = this.wakes[s.id];
        for (let i = 1; i < pts.length; i++) {
          this.wakeGfx.lineStyle(px(2), COLORS.wake, 0.08 + 0.35 * (i / pts.length));
          this.wakeGfx.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
        }
      }

      // radar blips, last-known marks, estimated tracks, hit chances
      this.contactGfx.clear(); this.estGfx.clear();
      for (const s of st.ships) {
        if (s.side === PLAYER) continue;
        const c = contacts[s.id], txt = this.contactText[s.id], aim = this.aimText[s.id], est = this.estText[s.id];
        txt.setVisible(false); aim.setVisible(false); est.setVisible(false);
        if (!c || this.animating) continue;
        if (c.status === 'radar') {
          this.contactGfx.lineStyle(px(2.2), COLORS.radar, 0.95).strokeCircle(c.x, c.y, px(11));
          this.contactGfx.fillStyle(COLORS.radar, 0.95).fillCircle(c.x, c.y, px(3.5));
          if (S.names) txt.setText('Radar contact').setColor('#9ff0c6').setPosition(c.x, c.y + px(14)).setVisible(true);
        } else if (c.status === 'lost') {
          this.contactGfx.lineStyle(px(1.6), COLORS.est, 0.6).strokeRect(c.x - px(5), c.y - px(5), px(10), px(10));
          txt.setText(`${R.contactName(st, PLAYER, s.id)} · last seen T${c.turn}`).setColor('#d9a99a').setPosition(c.x, c.y + px(10)).setVisible(true);
          if (S.est) this.drawEstimate(s.id, c, est);
        }
        if (weapons && ship && c.status !== 'lost') {
          const sol = R.fireSolution(st, ship, s.id);
          this.contactGfx.lineStyle(px(2), COLORS.target, sol ? 0.95 : 0.3).strokeCircle(c.x, c.y, px(20));
          aim.setText(sol ? `${Math.round(R.hitChance(st, ship, sol) * 100)}%` : 'no shot').setPosition(c.x, c.y - px(42)).setVisible(true);
        }
      }
    }

    // Dead reckoning: sighting history, projected course, and a growing circle of uncertainty.
    drawEstimate(id, c, text) {
      const e = R.estimate(App.state, PLAYER, id);
      if (!e) return;
      const g = this.estGfx, px = (n) => this.px(n);
      const tr = c.track;
      g.lineStyle(px(1.6), COLORS.est, 0.7);
      for (let i = 1; i < tr.length; i++) g.lineBetween(tr[i - 1].x, tr[i - 1].y, tr[i].x, tr[i].y);
      for (const t of tr) g.strokeRect(t.x - px(3.5), t.y - px(3.5), px(7), px(7));
      let prev = e.from;
      for (const p of e.points) { this.dashedLine(g, prev.x, prev.y, p.x, p.y, COLORS.est, 0.9); prev = p; }
      const last = e.points[e.points.length - 1];
      g.fillStyle(COLORS.est, 0.07).fillCircle(last.x, last.y, last.r);
      this.dashedCircle(g, last.x, last.y, last.r, COLORS.est, 0.85);
      g.fillStyle(COLORS.est, 1).fillCircle(last.x, last.y, px(3.5));
      const desc = e.course === null ? 'Estimated position' : `Est. ${String(e.course).padStart(3, '0')}° · ${e.speed[0].toUpperCase() + e.speed.slice(1)}`;
      text.setText(desc).setPosition(last.x, last.y + last.r + px(4)).setVisible(true);
    }

    dashedLine(g, x1, y1, x2, y2, color, alpha) {
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), seg = this.px(8);
      const n = Math.max(2, Math.floor(L / seg));
      g.lineStyle(this.px(2), color, alpha);
      for (let i = 0; i < n; i += 2) g.lineBetween(x1 + (dx * i) / n, y1 + (dy * i) / n, x1 + (dx * (i + 1)) / n, y1 + (dy * (i + 1)) / n);
    }
    dashedCircle(g, x, y, r, color, alpha) {
      const n = Math.max(24, Math.floor((2 * Math.PI * r) / this.px(10)));
      g.lineStyle(this.px(1.5), color, alpha);
      for (let i = 0; i < n; i += 2) {
        const a1 = (i / n) * Math.PI * 2, a2 = ((i + 1) / n) * Math.PI * 2;
        g.lineBetween(x + Math.cos(a1) * r, y + Math.sin(a1) * r, x + Math.cos(a2) * r, y + Math.sin(a2) * r);
      }
    }

    // ---------- turn resolution with animation ----------
    endTurn() {
      const st = App.state;
      if (App.busy || st.over) return;
      R.scriptedOrders(st, PLAYER === 'US' ? 'IJN' : 'US'); // computer opponent plays the other side
      const { paths, shots } = R.resolveTurn(st);
      App.history.push({ turn: st.turn - 1, lines: st.lastReport.slice() });
      App.busy = true;
      this.animating = true;
      App.render();
      this.refresh();

      const counter = { t: 0 };
      this.tweens.add({
        targets: counter, t: 1, duration: 1300, ease: 'Linear',
        onUpdate: () => {
          for (const s of st.ships) {
            const pts = paths[s.id].points;
            const f = counter.t * (pts.length - 1);
            const i = Math.min(Math.floor(f), pts.length - 2);
            const a = pts[Math.max(i, 0)], b = pts[Math.min(i + 1, pts.length - 1)], k = f - Math.max(i, 0);
            const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
            this.shipSprites[s.id].setPosition(x, y).setAngle(a.h + R.angleDiff(a.h, b.h) * k);
            this.labels[s.id].setPosition(x, y + this.px(14));
          }
        },
        onComplete: () => {
          for (const s of st.ships) {
            const c = st.contacts[PLAYER][s.id];
            if (s.side !== PLAYER && !(c && c.status === 'visual')) { this.wakes[s.id] = [{ x: s.x, y: s.y }]; continue; }
            for (const p of paths[s.id].points.slice(1)) this.wakes[s.id].push({ x: p.x, y: p.y });
            this.wakes[s.id] = this.wakes[s.id].slice(-40);
          }
          this.updateCoverage();
          const finish = () => { this.animating = false; App.busy = false; this.refresh(); App.render(); };
          if (App.settings.shells) this.playShots(shots, finish); else finish();
        },
      });
    }

    playShots(shots, done) {
      if (!shots.length) { done(); return; }
      const st = App.state;
      const seenShooter = (id) => {
        const s = st.ships.find((x) => x.id === id);
        if (s.side === PLAYER) return true;
        const c = st.contacts[PLAYER][id];
        return !!c && c.status === 'visual';
      };
      const jitter = shots.map((sh, i) => ({ dx: ((i * 37) % 23) - 11, dy: ((i * 53) % 19) - 9, delay: (i % 6) * 0.08 }));
      const counter = { t: 0 };
      this.tweens.add({
        targets: counter, t: 1, duration: 1300, ease: 'Linear',
        onUpdate: () => {
          const g = this.shotGfx, px = (n) => this.px(n);
          g.clear();
          shots.forEach((sh, i) => {
            const j = jitter[i], t = (counter.t - j.delay) / 0.6;
            if (t < 0) return;
            const tx = sh.x2 + (sh.hit ? j.dx * 0.2 : j.dx), ty = sh.y2 + (sh.hit ? j.dy * 0.2 : j.dy);
            if (t < 1) {
              if (seenShooter(sh.from)) g.fillStyle(0xffe08a, 1).fillCircle(sh.x1, sh.y1, px(6) * (1 - t));
              g.fillStyle(0xfff3c4, 0.95).fillCircle(sh.x1 + (tx - sh.x1) * t, sh.y1 + (ty - sh.y1) * t, px(2.2));
            } else {
              const k = Math.min(1, (t - 1) / 0.6);
              if (sh.hit) {
                g.fillStyle(0xff7a2a, 1 - k).fillCircle(tx, ty, px(6 + 10 * k));
                g.fillStyle(0xffe08a, 1 - k).fillCircle(tx, ty, px(3 + 4 * k));
              } else {
                g.lineStyle(px(2), 0xffffff, 0.8 * (1 - k)).strokeCircle(tx, ty, px(3 + 9 * k));
              }
            }
          });
        },
        onComplete: () => { this.shotGfx.clear(); done(); },
      });
    }
  }

  // ---------- start: called by the setup screen. Renders at the screen's full pixel density ----------
  App.startGame = function () {
    const host = document.getElementById('map');
    const dpr = (App.dpr = Math.min(window.devicePixelRatio || 1, 3));
    const size = () => ({ w: Math.max(200, host.clientWidth), h: Math.max(150, host.clientHeight) });
    const s0 = size();
    window.game = new Phaser.Game({ // exposed for debugging and automated tests
      type: Phaser.AUTO,
      parent: 'map',
      backgroundColor: '#0b1620',
      width: Math.round(s0.w * dpr),
      height: Math.round(s0.h * dpr),
      antialias: true,
      scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr },
      scene: [Battle],
    });
    new ResizeObserver(() => {
      if (!window.game.isBooted || !window.game.canvas) return;
      const { w, h } = size();
      if (Math.round(w * dpr) !== window.game.scale.width || Math.round(h * dpr) !== window.game.scale.height) {
        window.game.scale.resize(Math.round(w * dpr), Math.round(h * dpr));
      }
    }).observe(host);
  };
})();
