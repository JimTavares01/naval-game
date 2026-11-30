// main.js — drawing and input only. All game logic is in rules.js.
(function () {
  'use strict';
  const R = window.Rules;
  const W = R.MAP.width, SEA_H = R.MAP.height, BAR_H = 90, H = SEA_H + BAR_H;
  const PLAYER = 'US';

  const COLORS = {
    sea: 0x1d3b53, seaLine: 0x24476a, land: 0x5b6b3a, landEdge: 0xc8b77a,
    US: 0xa9c4dd, IJN: 0x9a9a9a, ijnMark: 0xc23b22, select: 0xffd54a,
    plan: 0xffffff, wake: 0xd8e8f5, bar: 0x10202e, btn: 0x2c4a63, btnOn: 0xd99a2b,
  };

  class Battle extends Phaser.Scene {
    constructor() { super('battle'); }

    create() {
      this.state = R.createGame(6);
      this.selectedId = 'us1';
      this.animating = false;
      this.wakes = {}; // ship id -> array of past points

      this.makeShipTextures();
      this.drawSea();
      this.drawIslands();
      // night/haze overlay over sea and land, under the ships
      this.dark = this.add.rectangle(W / 2, SEA_H / 2, W, SEA_H, 0x02060c, 0);
      this.rangeGfx = this.add.graphics();

      this.wakeGfx = this.add.graphics();
      this.planGfx = this.add.graphics();
      this.selGfx = this.add.graphics();

      this.shipSprites = {};
      this.labels = {};
      for (const s of this.state.ships) {
        const spr = this.add.image(s.x, s.y, `${s.side}-${s.cls}`).setAngle(s.heading);
        if (s.side === PLAYER) {
          spr.setInteractive({ useHandCursor: true, pixelPerfect: false });
          spr.input.hitArea.setSize(spr.width + 30, spr.height + 30);
          spr.input.hitArea.setPosition(-15, -15);
          spr.on('pointerdown', (p, lx, ly, ev) => { ev.stopPropagation(); this.select(s.id); });
        }
        this.shipSprites[s.id] = spr;
        this.labels[s.id] = this.add.text(s.x, s.y + 22, s.name, {
          fontFamily: 'Georgia, serif', fontSize: '13px', color: s.side === 'US' ? '#d7e6f3' : '#e6c9c3',
        }).setOrigin(0.5, 0);
        this.wakes[s.id] = [{ x: s.x, y: s.y }];
      }

      // markers for enemy radar contacts ("?") and lost contacts (last known position)
      this.contactGfx = this.add.graphics();
      this.contactText = {};
      for (const s of this.state.ships) {
        if (s.side === PLAYER) continue;
        this.contactText[s.id] = this.add.text(0, 0, '', {
          fontFamily: 'Georgia, serif', fontSize: '13px', color: '#e6c9c3',
        }).setOrigin(0.5, 0).setVisible(false);
      }

      this.uiObjs = [];
      this.buildBar();
      this.buildZoomControls();
      this.buildVisibilityControl();
      this.setupCameras();
      this.setupInput();
      this.refresh();
    }

    // ---------- cameras: main = zoomable sea, ui = fixed overlay + bar ----------
    setupCameras() {
      const main = this.cameras.main;
      main.setViewport(0, 0, W, SEA_H).setBounds(0, 0, W, SEA_H).setZoom(1);
      this.uiCam = this.cameras.add(0, 0, W, H);
      const ui = new Set(this.uiObjs);
      for (const obj of this.children.list) {
        if (ui.has(obj)) main.ignore(obj); else this.uiCam.ignore(obj);
      }
      this.MIN_ZOOM = 1; this.MAX_ZOOM = 4;
    }

    zoomAt(newZoom, sx, sy) {
      const cam = this.cameras.main;
      newZoom = Phaser.Math.Clamp(newZoom, this.MIN_ZOOM, this.MAX_ZOOM);
      const before = cam.getWorldPoint(sx, sy);
      cam.setZoom(newZoom);
      cam.preRender(); // refresh matrix so the next lookup is accurate
      const after = cam.getWorldPoint(sx, sy);
      cam.scrollX += before.x - after.x;
      cam.scrollY += before.y - after.y;
      this.updateZoomLabel();
    }
    fitView() { const c = this.cameras.main; c.setZoom(1); c.centerOn(W / 2, SEA_H / 2); this.updateZoomLabel(); }
    updateZoomLabel() { if (this.zoomLabel) this.zoomLabel.setText(`${this.cameras.main.zoom.toFixed(1)}×`); }

    // Visibility picker (top-left). Fixed per battle: can only change before turn 1 ends.
    buildVisibilityControl() {
      const b = this.makeButton(150, 30, 270, 40, '', () => {
        if (this.state.turn !== 1 || this.animating) return;
        R.setVisibility(this.state, (this.state.visibility % 10) + 1);
        this.refresh();
      }, 0x10202e);
      b.r.setAlpha(0.85);
      b.t.setFontSize(16);
      this.visBtn = b;
    }

    buildZoomControls() {
      const x = W - 40;
      const mk = (y, label, fn) => {
        const b = this.makeButton(x, y, 56, 48, label, fn, 0x10202e);
        b.r.setAlpha(0.85);
        return b;
      };
      mk(130, '+', () => this.zoomAt(this.cameras.main.zoom * 1.5, W / 2, SEA_H / 2));
      mk(184, '−', () => this.zoomAt(this.cameras.main.zoom / 1.5, W / 2, SEA_H / 2));
      mk(238, '⤢', () => this.fitView());
      this.zoomLabel = this.add.text(x, 282, '1.0×', { fontFamily: 'Georgia, serif', fontSize: '15px', color: '#f1e6c8' }).setOrigin(0.5);
      this.uiObjs.push(this.zoomLabel);
    }

    // ---------- input: tap = steer, drag = pan, pinch / wheel = zoom ----------
    setupInput() {
      this.input.addPointer(1); // allow two-finger pinch
      this.gesture = null;

      this.input.on('wheel', (p, over, dx, dy) => {
        if (p.y > SEA_H) return;
        this.zoomAt(this.cameras.main.zoom * (dy > 0 ? 0.88 : 1.14), p.x, p.y);
      });

      this.input.on('pointerdown', (p, over) => {
        const p1 = this.input.pointer1, p2 = this.input.pointer2;
        if (p1.isDown && p2.isDown) {
          this.gesture = { type: 'pinch', dist: Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y) };
          return;
        }
        if (over.length > 0 || p.y > SEA_H) { this.gesture = null; return; }
        this.gesture = { type: 'maybeTap', x: p.x, y: p.y };
      });

      this.input.on('pointermove', (p) => {
        const g = this.gesture; if (!g) return;
        const cam = this.cameras.main;
        if (g.type === 'pinch') {
          const p1 = this.input.pointer1, p2 = this.input.pointer2;
          if (!(p1.isDown && p2.isDown)) return;
          const d = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
          if (g.dist > 0) this.zoomAt(cam.zoom * (d / g.dist), (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
          g.dist = d;
          return;
        }
        if (!p.isDown) return;
        if (g.type === 'maybeTap' && Phaser.Math.Distance.Between(p.x, p.y, g.x, g.y) > 10) g.type = 'pan';
        if (g.type === 'pan') {
          cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom;
          cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
        }
      });

      this.input.on('pointerup', (p) => {
        const g = this.gesture;
        if (g && g.type === 'pinch') { if (!this.input.pointer1.isDown && !this.input.pointer2.isDown) this.gesture = null; return; }
        this.gesture = null;
        if (!g || g.type !== 'maybeTap') return;
        if (this.animating || this.state.over) return;
        const ship = this.selected();
        if (!ship || ship.aground) return;
        const wp = this.cameras.main.getWorldPoint(p.x, p.y);
        R.setOrders(this.state, ship.id, { heading: R.headingTo(ship.x, ship.y, wp.x, wp.y) });
        if (ship.orders.speed === 'stop') R.setOrders(this.state, ship.id, { speed: 'slow' });
        this.refresh();
      });
    }


    // ---------- textures ----------
    makeShipTextures() {
      for (const side of ['US', 'IJN']) {
        for (const cls of Object.keys(R.SHIP_CLASSES)) {
          const L = R.SHIP_CLASSES[cls].length, B = cls === 'DD' ? 9 : 12;
          const g = this.make.graphics({ x: 0, y: 0, add: false });
          g.fillStyle(COLORS[side], 1);
          g.lineStyle(1.5, 0x0b1620, 1);
          // hull pointing right (heading 0 = east)
          const pts = [
            new Phaser.Geom.Point(2, B / 2 - B * 0.35), new Phaser.Geom.Point(L * 0.7, 1),
            new Phaser.Geom.Point(L - 1, B / 2), new Phaser.Geom.Point(L * 0.7, B - 1),
            new Phaser.Geom.Point(2, B / 2 + B * 0.35),
          ];
          g.fillPoints(pts, true); g.strokePoints(pts, true);
          // superstructure / turrets
          g.fillStyle(0x2a3a48, 1);
          g.fillRect(L * 0.38, B / 2 - 2.5, L * 0.18, 5);
          g.fillCircle(L * 0.72, B / 2, 2.2); g.fillCircle(L * 0.2, B / 2, 2.2);
          if (side === 'IJN') { g.fillStyle(COLORS.ijnMark, 1); g.fillCircle(L * 0.47, B / 2, 1.8); }
          g.generateTexture(`${side}-${cls}`, L + 1, B + 1);
          g.destroy();
        }
      }
    }

    drawSea() {
      const g = this.add.graphics();
      g.fillStyle(COLORS.sea, 1).fillRect(0, 0, W, SEA_H);
      g.lineStyle(1, COLORS.seaLine, 0.6);
      for (let x = 100; x < W; x += 100) g.lineBetween(x, 0, x, SEA_H);
      for (let y = 100; y < SEA_H; y += 100) g.lineBetween(0, y, W, y);
    }

    drawIslands() {
      const g = this.add.graphics();
      for (const isl of this.state.islands) {
        const pts = isl.points.map(([x, y]) => new Phaser.Geom.Point(x, y));
        g.fillStyle(COLORS.land, 1).fillPoints(pts, true);
        g.lineStyle(3, COLORS.landEdge, 1).strokePoints(pts, true);
      }
    }

    // ---------- bottom control bar ----------
    buildBar() {
      this.uiObjs.push(this.add.rectangle(W / 2, SEA_H + BAR_H / 2, W, BAR_H, COLORS.bar));
      this.info = this.add.text(20, SEA_H + 14, '', { fontFamily: 'Georgia, serif', fontSize: '20px', color: '#f1e6c8' });
      this.sub = this.add.text(20, SEA_H + 44, '', { fontFamily: 'Georgia, serif', fontSize: '15px', color: '#9fb6c8', wordWrap: { width: 470 } });

      this.speedBtns = {};
      const labels = { stop: 'Stop', slow: 'Slow', half: 'Half', full: 'Full' };
      R.SPEED_ORDER.forEach((sp, i) => {
        const b = this.makeButton(560 + i * 100, SEA_H + BAR_H / 2, 88, 50, labels[sp], () => {
          const ship = this.selected();
          if (!ship || this.animating) return;
          R.setOrders(this.state, ship.id, { speed: sp });
          this.refresh();
        });
        this.speedBtns[sp] = b;
      });
      this.endBtn = this.makeButton(1085, SEA_H + BAR_H / 2, 190, 56, 'End Turn ▶', () => this.endTurn(), 0x8a3b23);
      this.uiObjs.push(this.info, this.sub);
    }

    makeButton(x, y, w, h, text, onClick, color = COLORS.btn) {
      const r = this.add.rectangle(x, y, w, h, color).setStrokeStyle(2, 0x0b1620).setInteractive({ useHandCursor: true });
      const t = this.add.text(x, y, text, { fontFamily: 'Georgia, serif', fontSize: '20px', color: '#ffffff' }).setOrigin(0.5);
      r.on('pointerdown', (p, lx, ly, ev) => { ev.stopPropagation(); onClick(); });
      this.uiObjs.push(r, t);
      return { r, t, base: color };
    }

    // ---------- state helpers ----------
    selected() { return this.state.ships.find((s) => s.id === this.selectedId); }
    select(id) { if (!this.animating) { this.selectedId = id; this.refresh(); } }

    refresh() {
      const st = this.state, ship = this.selected();

      // planned paths for player ships
      this.planGfx.clear();
      for (const s of st.ships) {
        if (s.side !== PLAYER || st.over) continue;
        const plan = R.planPath(st, s);
        const sel = s.id === this.selectedId;
        this.planGfx.lineStyle(sel ? 3 : 2, plan.grounded ? 0xff5a4a : COLORS.plan, sel ? 0.9 : 0.4);
        this.planGfx.beginPath();
        plan.points.forEach((p, i) => (i ? this.planGfx.lineTo(p.x, p.y) : this.planGfx.moveTo(p.x, p.y)));
        this.planGfx.strokePath();
        const end = plan.points[plan.points.length - 1];
        this.planGfx.fillStyle(plan.grounded ? 0xff5a4a : COLORS.plan, sel ? 0.9 : 0.4).fillCircle(end.x, end.y, 4);
      }

      // darkness overlay
      this.dark.setFillStyle(0x02060c, ((st.visibility - 1) / 9) * 0.6);

      // selected ship's eyesight and radar range
      this.rangeGfx.clear();
      if (ship && !st.over) {
        const eye = R.sightRange(st.visibility);
        this.rangeGfx.lineStyle(1.5, 0xf1e6c8, 0.35).strokeCircle(ship.x, ship.y, eye);
        const radar = R.RADAR[ship.side];
        if (radar > eye) this.rangeGfx.lineStyle(1.5, 0x6fe0a8, 0.4).strokeCircle(ship.x, ship.y, radar);
      }

      // enemy ships: visible only when spotted
      this.contactGfx.clear();
      const contacts = st.contacts[PLAYER];
      for (const s of st.ships) {
        if (s.side === PLAYER) continue;
        const c = contacts[s.id], txt = this.contactText[s.id];
        const seen = c && c.status === 'visual';
        this.shipSprites[s.id].setVisible(seen);
        this.labels[s.id].setVisible(seen);
        txt.setVisible(false);
        if (!c || seen) continue;
        if (c.status === 'radar') {
          this.contactGfx.lineStyle(2, 0x6fe0a8, 0.9).strokeCircle(c.x, c.y, 11);
          this.contactGfx.fillStyle(0x6fe0a8, 0.9).fillCircle(c.x, c.y, 3);
          txt.setText('radar contact').setPosition(c.x, c.y + 14).setColor('#9ff0c6').setVisible(true);
        } else { // lost
          this.contactGfx.lineStyle(1.5, 0xe6c9c3, 0.35).strokeCircle(c.x, c.y, 10);
          txt.setText(`last seen T${c.turn}`).setPosition(c.x, c.y + 13).setColor('#b59a94').setVisible(true);
        }
      }

      // visibility label
      const v = R.VISIBILITY[st.visibility];
      this.visBtn.t.setText(`${st.visibility}/10 · ${v.name}${st.turn === 1 ? '  ▸' : ''}`);

      // selection ring
      this.selGfx.clear();
      if (ship && !st.over) this.selGfx.lineStyle(2, COLORS.select, 1).strokeCircle(ship.x, ship.y, 32);

      // wakes
      this.wakeGfx.clear();
      for (const s of st.ships) {
        if (s.side !== PLAYER && !(st.contacts[PLAYER][s.id] && st.contacts[PLAYER][s.id].status === 'visual')) continue;
        const pts = this.wakes[s.id];
        for (let i = 1; i < pts.length; i++) {
          this.wakeGfx.lineStyle(2, COLORS.wake, 0.08 + 0.3 * (i / pts.length));
          this.wakeGfx.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
        }
      }

      // bar
      for (const sp of R.SPEED_ORDER) {
        const b = this.speedBtns[sp], on = ship && ship.orders.speed === sp;
        b.r.setFillStyle(on ? COLORS.btnOn : b.base);
      }
      const last = st.log[st.log.length - 1];
      if (st.over) {
        this.info.setText(`Battle over — ${st.turnLimit} turns played`);
        this.sub.setText('Reload the page to play again.');
      } else if (ship) {
        const cls = R.SHIP_CLASSES[ship.cls];
        this.info.setText(`Turn ${st.turn}/${st.turnLimit}   ${ship.name} (${cls.name})`);
        this.sub.setText(ship.aground ? 'Aground — cannot move.'
          : last || `Tap sea to steer (max ${cls.maxTurn}°/turn). Drag pans, pinch zooms.${st.turn === 1 ? ' Tap top-left to change visibility.' : ''}`);
      }
    }

    // ---------- turn resolution with animation ----------
    endTurn() {
      if (this.animating || this.state.over) return;
      R.scriptedOrders(this.state, 'IJN'); // placeholder opponent
      const logBefore = this.state.log.length;
      const { paths } = R.resolveTurn(this.state);
      this.animating = true;
      this.planGfx.clear(); this.selGfx.clear(); this.rangeGfx.clear(); this.contactGfx.clear();
      for (const id in this.contactText) this.contactText[id].setVisible(false);
      for (const s of this.state.ships) {
        if (s.side === PLAYER) continue;
        const c = this.state.contacts[PLAYER][s.id], seen = !!c && c.status === 'visual';
        this.shipSprites[s.id].setVisible(seen); this.labels[s.id].setVisible(seen);
      }

      const DURATION = 1400;
      const counter = { t: 0 };
      this.tweens.add({
        targets: counter, t: 1, duration: DURATION, ease: 'Linear',
        onUpdate: () => {
          for (const s of this.state.ships) {
            const pts = paths[s.id].points;
            const f = counter.t * (pts.length - 1);
            const i = Math.min(Math.floor(f), pts.length - 2);
            const a = pts[Math.max(i, 0)], b = pts[Math.min(i + 1, pts.length - 1)], k = f - i;
            const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
            const dh = R.angleDiff(a.h, b.h);
            this.shipSprites[s.id].setPosition(x, y).setAngle(a.h + dh * k);
            this.labels[s.id].setPosition(x, y + 22);
          }
        },
        onComplete: () => {
          for (const s of this.state.ships) {
            this.shipSprites[s.id].setPosition(s.x, s.y).setAngle(s.heading);
            this.labels[s.id].setPosition(s.x, s.y + 22);
            if (s.aground) this.shipSprites[s.id].setTint(0xb07050);
            const c = this.state.contacts[PLAYER][s.id];
            if (s.side !== PLAYER && !(c && c.status === 'visual')) { this.wakes[s.id] = [{ x: s.x, y: s.y }]; continue; }
            for (const p of paths[s.id].points.slice(1)) this.wakes[s.id].push({ x: p.x, y: p.y });
            this.wakes[s.id] = this.wakes[s.id].slice(-40);
            if (s.aground) this.shipSprites[s.id].setTint(0xb07050);
          }
          if (this.state.log.length === logBefore) this.state.log.push(null);
          this.animating = false;
          this.refresh();
        },
      });
    }
  }

  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#0b1620',
    width: W, height: H,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [Battle],
  });
})();
