// main.js — the battle map: drawing, animation and map input (Phaser).
// Game rules live in rules.js; the dashboard lives in ui.js.
(function () {
  'use strict';
  const R = window.Rules;
  const App = window.App;
  const PLAYER = App.PLAYER;
  const MAP_W = R.MAP.width, MAP_H = R.MAP.height;
  const TEX = 8; // ship art is drawn 8x larger than shown, so it stays sharp when zoomed in

  const COLORS = {
    sea: 0x1d3b53, grid: 0x2b5175, land: 0x5b6b3a, landEdge: 0xc8b77a,
    US: 0xa9c4dd, IJN: 0x9a9a9a, ijnMark: 0xc23b22, select: 0xffd54a,
    plan: 0xffffff, wake: 0xd8e8f5, eye: 0xf1e6c8, radar: 0x6fe0a8, guns: 0xff7a5c, target: 0xff5a4a,
  };
  const FONT = 'Georgia, "Times New Roman", serif';

  class Battle extends Phaser.Scene {
    constructor() { super('battle'); }

    create() {
      App.scene = this;
      this.dpr = App.dpr;
      this.userZoom = 1;
      this.wakes = {};

      this.makeShipTextures();

      this.seaGfx = this.add.graphics();
      this.gridGfx = this.add.graphics();
      this.landGfx = this.add.graphics();
      this.dark = this.add.rectangle(MAP_W / 2, MAP_H / 2, MAP_W, MAP_H, 0x02060c, 0);
      this.rangeGfx = this.add.graphics();
      this.wakeGfx = this.add.graphics();
      this.planGfx = this.add.graphics();
      this.targetGfx = this.add.graphics();
      this.selGfx = this.add.graphics();

      this.shipSprites = {};
      this.labels = {};
      for (const s of App.state.ships) {
        this.shipSprites[s.id] = this.add.image(s.x, s.y, `${s.side}-${s.cls}`).setAngle(s.heading).setScale(1 / TEX);
        this.labels[s.id] = this.makeText(s.side === PLAYER ? '#d7e6f3' : '#f0c9c0');
        this.wakes[s.id] = [{ x: s.x, y: s.y }];
      }
      this.contactGfx = this.add.graphics();
      this.contactText = {};
      this.aimText = {};
      for (const s of App.state.ships) {
        if (s.side === PLAYER) continue;
        this.contactText[s.id] = this.makeText('#e6c9c3');
        this.aimText[s.id] = this.makeText('#ffd0c4', 13, true);
      }
      this.shotGfx = this.add.graphics();

      this.drawStatic();
      this.setupInput();
      this.scale.on('resize', () => this.fit());
      this.fit();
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

    // n screen (CSS) pixels expressed in map units at the current zoom
    px(n) { return (n * this.dpr) / this.cameras.main.zoom; }

    // ---------- ship art ----------
    makeShipTextures() {
      for (const side of ['US', 'IJN']) {
        for (const cls of Object.keys(R.SHIP_CLASSES)) {
          const k = TEX;
          const L = R.SHIP_CLASSES[cls].length, B = cls === 'DD' ? 9 : 12;
          const g = this.make.graphics({ x: 0, y: 0, add: false });
          const P = (x, y) => new Phaser.Geom.Point(x * k, y * k);
          const hull = [P(2, B / 2 - B * 0.35), P(L * 0.62, 1), P(L * 0.86, 2.2), P(L - 1, B / 2), P(L * 0.86, B - 2.2), P(L * 0.62, B - 1), P(2, B / 2 + B * 0.35)];
          g.fillStyle(COLORS[side], 1).fillPoints(hull, true);
          g.lineStyle(1.3 * k, 0x0b1620, 1).strokePoints(hull, true);
          // deck line, superstructure, funnels and turrets
          g.lineStyle(0.6 * k, 0x6c8297, 0.8).lineBetween(4 * k, (B / 2) * k, L * 0.9 * k, (B / 2) * k);
          g.fillStyle(0x2a3a48, 1).fillRect(L * 0.38 * k, (B / 2 - 2.6) * k, L * 0.2 * k, 5.2 * k);
          g.fillStyle(0x3a4a58, 1).fillCircle(L * 0.33 * k, (B / 2) * k, 1.5 * k).fillCircle(L * 0.6 * k, (B / 2) * k, 1.5 * k);
          const turrets = cls === 'DD' ? [0.75, 0.2] : cls === 'CL' ? [0.8, 0.7, 0.22, 0.12] : [0.82, 0.71, 0.18];
          g.fillStyle(0x24323f, 1);
          for (const t of turrets) g.fillCircle(L * t * k, (B / 2) * k, 2.1 * k);
          if (side === 'IJN') g.fillStyle(COLORS.ijnMark, 1).fillCircle(L * 0.48 * k, (B / 2) * k, 1.6 * k);
          g.generateTexture(`${side}-${cls}`, (L + 1) * k, (B + 1) * k);
          g.destroy();
        }
      }
    }

    drawStatic() {
      this.seaGfx.fillStyle(COLORS.sea, 1).fillRect(0, 0, MAP_W, MAP_H);
      this.landGfx.clear();
      for (const isl of App.state.islands) {
        const pts = isl.points.map(([x, y]) => new Phaser.Geom.Point(x, y));
        this.landGfx.fillStyle(COLORS.land, 1).fillPoints(pts, true);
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
      // scrollX/Y are offset so that the view centre is at scroll + size/2 (Phaser zooms about the centre)
      const cx = cam.scrollX + cam.width / 2, cy = cam.scrollY + cam.height / 2;
      const clampC = (c, v, M) => (v >= M ? M / 2 : Phaser.Math.Clamp(c, v / 2, M - v / 2));
      const ncx = clampC(cx, vw, MAP_W), ncy = clampC(cy, vh, MAP_H);
      cam.scrollX = ncx - cam.width / 2; cam.scrollY = ncy - cam.height / 2;
    }
    zoomBy(f) { this.applyZoom(this.userZoom * f, this.scale.width / 2, this.scale.height / 2); }
    fitView() { this.applyZoom(1); this.cameras.main.centerOn(MAP_W / 2, MAP_H / 2); this.clampCamera(); }
    onZoomChanged() {
      const sc = this.dpr / this.cameras.main.zoom;
      for (const t of [...Object.values(this.labels), ...Object.values(this.contactText), ...Object.values(this.aimText)]) t.setScale(sc);
      this.refresh();
      if (App.render && !this._renderQueued) {
        this._renderQueued = true;
        requestAnimationFrame(() => { this._renderQueued = false; App.render(); });
      }
    }

    // ---------- input: click = steer / target / select, drag = pan, pinch / wheel = zoom ----------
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

      // 1. Targeting mode: click an enemy (visual or radar contact)
      if (App.mode === 'target') {
        let hit = null, best = this.px(30);
        for (const [id, c] of Object.entries(st.contacts[PLAYER])) {
          if (c.status === 'lost') continue;
          const d = Math.hypot(c.x - wp.x, c.y - wp.y);
          if (d < best) { best = d; hit = id; }
        }
        if (hit && ship) R.setOrders(st, ship.id, { target: hit });
        App.mode = 'steer';
        App.changed();
        return;
      }
      // 2. Click on one of my ships selects it
      for (const s of st.ships) {
        if (s.side !== PLAYER || s.sunk) continue;
        if (Math.hypot(s.x - wp.x, s.y - wp.y) < Math.max(this.px(22), R.SHIP_CLASSES[s.cls].length / 2 + 4)) {
          App.selectedId = s.id; App.changed(); return;
        }
      }
      // 3. Otherwise steer the selected ship toward the click
      if (!ship || ship.sunk || ship.aground) return;
      R.setOrders(st, ship.id, { heading: R.headingTo(ship.x, ship.y, wp.x, wp.y) });
      if (ship.orders.speed === 'stop') R.setOrders(st, ship.id, { speed: 'slow' });
      App.changed();
    }

    // ---------- draw everything that depends on state and display settings ----------
    refresh() {
      if (!this.planGfx) return;
      const st = App.state, S = App.settings, px = (n) => this.px(n);
      if (App.selected() && App.selected().sunk) {
        const next = st.ships.find((x) => x.side === PLAYER && !x.sunk);
        App.selectedId = next ? next.id : null;
      }
      const ship = App.selected();
      const mine = st.ships.filter((s) => s.side === PLAYER && !s.sunk);
      const scoped = S.scopeAll ? mine : mine.filter((s) => ship && s.id === ship.id);
      const contacts = st.contacts[PLAYER];
      const active = !App.busy && !st.over;

      // map grid and coastlines (line widths stay constant on screen)
      this.gridGfx.clear();
      if (S.grid) {
        this.gridGfx.lineStyle(px(1), COLORS.grid, 0.55);
        for (let x = 100; x < MAP_W; x += 100) this.gridGfx.lineBetween(x, 0, x, MAP_H);
        for (let y = 100; y < MAP_H; y += 100) this.gridGfx.lineBetween(0, y, MAP_W, y);
      }
      this.drawCoast();
      this.dark.setFillStyle(0x02060c, S.tint ? ((st.visibility - 1) / 9) * 0.6 : 0);

      // range rings
      this.rangeGfx.clear();
      if (active) for (const s of scoped) {
        const eye = R.sightRange(st.visibility);
        if (S.eye) this.dashedCircle(this.rangeGfx, s.x, s.y, eye, COLORS.eye, 0.5);
        if (S.radar && R.RADAR[s.side]) this.rangeGfx.lineStyle(px(1.5), COLORS.radar, 0.55).strokeCircle(s.x, s.y, R.RADAR[s.side]);
        if (S.guns) this.rangeGfx.lineStyle(px(1.5), COLORS.guns, 0.6).strokeCircle(s.x, s.y, R.GUNS[s.cls].range);
      }

      // planned course
      this.planGfx.clear();
      if (active && S.course) for (const s of scoped) {
        if (s.aground) continue;
        const plan = R.planPath(st, s), sel = ship && s.id === ship.id;
        const col = plan.grounded ? 0xff5a4a : COLORS.plan;
        this.planGfx.lineStyle(px(sel ? 2.5 : 1.5), col, sel ? 0.9 : 0.5).beginPath();
        plan.points.forEach((p, i) => (i ? this.planGfx.lineTo(p.x, p.y) : this.planGfx.moveTo(p.x, p.y)));
        this.planGfx.strokePath();
        const end = plan.points[plan.points.length - 1];
        this.planGfx.fillStyle(col, sel ? 0.95 : 0.5).fillCircle(end.x, end.y, px(4));
      }

      // target lines
      this.targetGfx.clear();
      if (active && S.targets) for (const s of scoped) {
        if (!s.orders.target) continue;
        const c = contacts[s.orders.target];
        if (!c) continue;
        const ok = !!R.fireSolution(st, s, s.orders.target);
        this.dashedLine(this.targetGfx, s.x, s.y, c.x, c.y, COLORS.target, ok ? 0.9 : 0.3);
        this.targetGfx.lineStyle(px(2), COLORS.target, ok ? 0.9 : 0.3).strokeCircle(c.x, c.y, px(14));
      }

      // selection ring
      this.selGfx.clear();
      if (ship && active) this.selGfx.lineStyle(px(2), COLORS.select, 1).strokeCircle(ship.x, ship.y, Math.max(px(18), 30));

      // ships, names, hit points
      for (const s of st.ships) {
        const spr = this.shipSprites[s.id], lab = this.labels[s.id];
        const c = contacts[s.id];
        const seen = !s.sunk && (s.side === PLAYER || (c && c.status === 'visual'));
        spr.setVisible(seen);
        if (s.hp <= s.maxHp / 2 && !s.sunk) spr.setTint(s.aground ? 0xb07050 : 0xe0a080);
        const parts = [];
        if (S.names) parts.push(s.name);
        if (S.hp && s.hp < s.maxHp) parts.push(`${s.hp}/${s.maxHp}`);
        lab.setText(parts.join('  ')).setVisible(seen && parts.length > 0);
        if (!this.animating) { spr.setPosition(s.x, s.y).setAngle(s.heading); lab.setPosition(s.x, s.y + px(14)); }
      }

      // wakes
      this.wakeGfx.clear();
      if (S.wakes) for (const s of st.ships) {
        if (s.sunk) continue;
        if (s.side !== PLAYER && !(contacts[s.id] && contacts[s.id].status === 'visual')) continue;
        const pts = this.wakes[s.id];
        for (let i = 1; i < pts.length; i++) {
          this.wakeGfx.lineStyle(px(2), COLORS.wake, 0.08 + 0.35 * (i / pts.length));
          this.wakeGfx.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
        }
      }

      // radar contacts, last-known markers, and hit chances while targeting
      this.contactGfx.clear();
      for (const s of st.ships) {
        if (s.side === PLAYER) continue;
        const c = contacts[s.id], txt = this.contactText[s.id], aim = this.aimText[s.id];
        txt.setVisible(false); aim.setVisible(false);
        if (!c || this.animating) continue;
        if (c.status === 'radar' && S.contacts) {
          this.contactGfx.lineStyle(px(2), COLORS.radar, 0.95).strokeCircle(c.x, c.y, px(10));
          this.contactGfx.fillStyle(COLORS.radar, 0.95).fillCircle(c.x, c.y, px(3));
          txt.setText('radar contact').setColor('#9ff0c6').setPosition(c.x, c.y + px(13)).setVisible(true);
        } else if (c.status === 'lost' && S.lastKnown) {
          this.contactGfx.lineStyle(px(1.5), 0xe6c9c3, 0.4).strokeCircle(c.x, c.y, px(9));
          txt.setText(`last seen T${c.turn}`).setColor('#b59a94').setPosition(c.x, c.y + px(12)).setVisible(true);
        }
        // targeting mode: show what the selected ship's guns can do against each contact
        if (App.mode === 'target' && ship && c.status !== 'lost') {
          const sol = R.fireSolution(st, ship, s.id);
          this.contactGfx.lineStyle(px(2), COLORS.target, sol ? 0.95 : 0.35).strokeCircle(c.x, c.y, px(18));
          aim.setText(sol ? `${Math.round(R.hitChance(st, ship, sol) * 100)}%` : 'no shot')
            .setPosition(c.x, c.y - px(36)).setVisible(true);
        }
      }
    }

    drawCoast() {
      // coastline redrawn so its width stays constant on screen
      if (!this.coastGfx) this.coastGfx = this.add.graphics().setDepth(this.landGfx.depth);
      this.coastGfx.clear().lineStyle(this.px(2), COLORS.landEdge, 1);
      for (const isl of App.state.islands) {
        const pts = isl.points.map(([x, y]) => new Phaser.Geom.Point(x, y));
        this.coastGfx.strokePoints(pts, true);
      }
      // keep coastline just above land in draw order
      this.children.moveAbove(this.coastGfx, this.landGfx);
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
      R.scriptedOrders(st, 'IJN'); // placeholder opponent
      const { paths, shots } = R.resolveTurn(st);
      App.history.push({ turn: st.turn - 1, lines: st.lastReport.slice() });
      App.busy = true; App.mode = 'steer';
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

  // ---------- start: render at the screen's full pixel density ----------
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
})();
