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

      this.targetGfx = this.add.graphics();
      this.shotGfx = this.add.graphics();

      this.uiObjs = [];
      // combat report panel (top left, under the visibility button)
      this.report = this.add.text(16, 58, '', {
        fontFamily: 'Georgia, serif', fontSize: '14px', color: '#f1e6c8',
        backgroundColor: 'rgba(10,22,32,0.82)', padding: { x: 10, y: 6 }, wordWrap: { width: 420 },
      }).setVisible(false);
      this.uiObjs.push(this.report);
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
        if (!ship || ship.sunk) return;
        const wp = this.cameras.main.getWorldPoint(p.x, p.y);
        // Tapped on (or near) a known enemy? Then it's a target order, not a steer.
        const grab = 26 / this.cameras.main.zoom;
        let hit = null, hitD = grab;
        for (const [id, c] of Object.entries(this.state.contacts[PLAYER])) {
          if (c.status === 'lost') continue;
          const d = Math.hypot(c.x - wp.x, c.y - wp.y);
          if (d < hitD) { hitD = d; hit = id; }
        }
        if (hit) {
          R.setOrders(this.state, ship.id, { target: ship.orders.target === hit ? null : hit });
          this.refresh();
          return;
        }
        if (ship.aground) return;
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
    select(id) {
      const s = this.state.ships.find((x) => x.id === id);
      if (!this.animating && s && !s.sunk) { this.selectedId = id; this.refresh(); }
    }

    refresh() {
      const st = this.state;
      if (this.selected() && this.selected().sunk) {
        const next = st.ships.find((x) => x.side === PLAYER && !x.sunk);
        this.selectedId = next ? next.id : null;
      }
      const ship = this.selected();

      // planned paths for player ships
      this.planGfx.clear();
      for (const s of st.ships) {
        if (s.side !== PLAYER || st.over || s.sunk) continue;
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
        this.rangeGfx.lineStyle(1.5, 0xff7a5c, 0.45).strokeCircle(ship.x, ship.y, R.GUNS[ship.cls].range);
      }

      // target lines (dashed red): solid-ish if the shot is possible, faint if not
      this.targetGfx.clear();
      if (!st.over) for (const s of st.ships) {
        if (s.side !== PLAYER || s.sunk || !s.orders.target) continue;
        const c = st.contacts[PLAYER][s.orders.target];
        if (!c) continue;
        const ok = !!R.fireSolution(st, s, s.orders.target);
        const sel = s.id === this.selectedId;
        this.targetGfx.lineStyle(sel ? 2.5 : 1.5, 0xff5a4a, ok ? (sel ? 0.95 : 0.6) : 0.25);
        const dx = c.x - s.x, dy = c.y - s.y, L = Math.hypot(dx, dy), n = Math.floor(L / 12);
        for (let i = 0; i < n; i += 2) {
          this.targetGfx.lineBetween(s.x + (dx * i) / n, s.y + (dy * i) / n, s.x + (dx * (i + 1)) / n, s.y + (dy * (i + 1)) / n);
        }
        this.targetGfx.strokeCircle(c.x, c.y, 16);
      }

      // own ships and hit points; sunk ships disappear
      for (const s of st.ships) {
        const hpTxt = s.hp < s.maxHp ? `  ${s.hp}/${s.maxHp}` : '';
        this.labels[s.id].setText(s.name + hpTxt);
        if (s.sunk) { this.shipSprites[s.id].setVisible(false); this.labels[s.id].setVisible(false); }
        else if (s.hp <= s.maxHp / 2) this.shipSprites[s.id].setTint(s.aground ? 0xb07050 : 0xe0a080);
      }

      // enemy ships: visible only when spotted
      this.contactGfx.clear();
      const contacts = st.contacts[PLAYER];
      for (const s of st.ships) {
        if (s.side === PLAYER) continue;
        const c = contacts[s.id], txt = this.contactText[s.id];
        const seen = c && c.status === 'visual' && !s.sunk;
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
        const allowed = !ship || R.SPEEDS[sp] <= R.SPEEDS[R.maxSpeed(ship)];
        b.r.setFillStyle(on ? COLORS.btnOn : b.base).setAlpha(allowed ? 1 : 0.35);
        b.t.setAlpha(allowed ? 1 : 0.4);
      }
      const last = st.log[st.log.length - 1];
      if (st.over) {
        const who = st.winner === 'US' ? 'American victory' : st.winner === 'IJN' ? 'Japanese victory' : 'Battle over';
        this.info.setText(`${who} — after ${st.turn - 1} turns`);
        this.sub.setText((last || '') + ' Reload the page to play again.');
      } else if (ship) {
        const cls = R.SHIP_CLASSES[ship.cls];
        const tgt = ship.orders.target && st.ships.find((x) => x.id === ship.orders.target);
        const c = tgt && st.contacts[PLAYER][tgt.id];
        const tname = !tgt ? 'none' : c && c.status === 'radar' ? 'radar contact' : tgt.name;
        const sol = tgt && R.fireSolution(st, ship, tgt.id);
        const odds = sol ? ` ${Math.round(R.hitChance(st, ship, sol) * 100)}%` : tgt ? ' (no shot)' : '';
        this.info.setText(`T${st.turn}/${st.turnLimit}  ${ship.name}  ${ship.hp}/${ship.maxHp} HP  ·  Target: ${tname}${odds}`);
        this.info.setFontSize(17);
        this.sub.setText(ship.aground ? 'Aground — cannot move.'
          : `Tap enemy to target (again to cease fire). Tap sea to steer (max ${cls.maxTurn}°/turn). Drag pans, pinch zooms.`);
      }
      // report panel
      if (st.lastReport && st.lastReport.length && !this.animating) {
        this.report.setText(st.lastReport.join('\n')).setVisible(true);
      } else if (!st.lastReport || !st.lastReport.length) {
        this.report.setVisible(false);
      }
    }

    // ---------- gunfire animation: tracers, splashes, hit bursts ----------
    playShots(shots, done) {
      if (!shots.length) { done(); return; }
      // ships sunk this turn stay visible until their shells land
      const seenShooter = (id) => {
        const s = this.state.ships.find((x) => x.id === id);
        if (s.side === PLAYER) return true;
        const c = this.state.contacts[PLAYER][id];
        return !!c && c.status === 'visual';
      };
      const jitter = shots.map((sh, i) => ({
        dx: ((i * 37) % 23) - 11, dy: ((i * 53) % 19) - 9, delay: (i % 6) * 0.08,
      }));
      const counter = { t: 0 };
      this.tweens.add({
        targets: counter, t: 1, duration: 1300, ease: 'Linear',
        onUpdate: () => {
          const g = this.shotGfx; g.clear();
          shots.forEach((sh, i) => {
            const j = jitter[i], t = (counter.t - j.delay) / 0.6;
            if (t < 0) return;
            const tx = sh.x2 + (sh.hit ? j.dx * 0.2 : j.dx), ty = sh.y2 + (sh.hit ? j.dy * 0.2 : j.dy);
            if (t < 1) { // shell in flight
              if (seenShooter(sh.from)) {
                g.fillStyle(0xffe08a, 1).fillCircle(sh.x1, sh.y1, 6 * (1 - t)); // muzzle flash
              }
              const x = sh.x1 + (tx - sh.x1) * t, y = sh.y1 + (ty - sh.y1) * t;
              g.fillStyle(0xfff3c4, 0.95).fillCircle(x, y, 2.2);
            } else { // impact
              const k = Math.min(1, (t - 1) / 0.6);
              if (sh.hit) {
                g.fillStyle(0xff7a2a, 1 - k).fillCircle(tx, ty, 6 + 10 * k);
                g.fillStyle(0xffe08a, 1 - k).fillCircle(tx, ty, 3 + 4 * k);
              } else {
                g.lineStyle(2, 0xffffff, 0.8 * (1 - k)).strokeCircle(tx, ty, 3 + 9 * k);
              }
            }
          });
        },
        onComplete: () => { this.shotGfx.clear(); done(); },
      });
    }

    // ---------- turn resolution with animation ----------
    endTurn() {
      if (this.animating || this.state.over) return;
      R.scriptedOrders(this.state, 'IJN'); // placeholder opponent
      const logBefore = this.state.log.length;
      const { paths, shots } = R.resolveTurn(this.state);
      this.animating = true;
      this.report.setVisible(false);
      this.planGfx.clear(); this.selGfx.clear(); this.rangeGfx.clear(); this.contactGfx.clear(); this.targetGfx.clear();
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
          this.playShots(shots, () => { this.animating = false; this.refresh(); });
        },
      });
    }
  }

  window.game = new Phaser.Game({ // exposed for debugging and automated tests
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#0b1620',
    width: W, height: H,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [Battle],
  });
})();
