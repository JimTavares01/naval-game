// rules.js — game rules only. No drawing code lives here.
// Everything is plain data so it can later be saved, replayed,
// or sent to an AI opponent as JSON.

(function (global) {
  'use strict';

  const MAP = { width: 1200, height: 700 };

  // Distance moved per turn at each speed setting (map units).
  const SPEEDS = { stop: 0, slow: 40, half: 80, full: 120 };
  const SPEED_ORDER = ['stop', 'slow', 'half', 'full'];

  // Max degrees a ship can turn in one turn, by class.
  const SHIP_CLASSES = {
    DD: { name: 'Destroyer', length: 34, maxTurn: 75 },
    CL: { name: 'Light Cruiser', length: 44, maxTurn: 55 },
    CA: { name: 'Heavy Cruiser', length: 50, maxTurn: 45 },
  };

  // ---- Visibility (DESIGN.md §7.3) ----
  // 10 levels, cloudless day (1) to darkest night (10).
  // Sighting range runs in a straight line from ~half the map down to 60 units.
  const VISIBILITY = [
    null,
    { name: 'Cloudless day', night: false },
    { name: 'Clear day', night: false },
    { name: 'Hazy day', night: false },
    { name: 'Overcast day', night: false },
    { name: 'Dusk', night: true },
    { name: 'Moonlit night', night: true },
    { name: 'Half-moon night', night: true },
    { name: 'Cloudy night', night: true },
    { name: 'Dark night', night: true },
    { name: 'Darkest night', night: true },
  ];
  const SIGHT_DAY = 600, SIGHT_NIGHT = 60;
  function sightRange(level) { return SIGHT_DAY - ((SIGHT_DAY - SIGHT_NIGHT) * (level - 1)) / 9; }

  // Bigger ships and faster ships (bigger wakes) are seen from farther away.
  const SIZE_SPOT = { DD: 1.0, CL: 1.1, CA: 1.15 };
  const WAKE_SPOT = { stop: 0.85, slow: 0.9, half: 1.0, full: 1.2 };

  // Radar: finds ships at a fixed range day or night, but can't identify them.
  // Islands block radar as well as eyes.
  const RADAR = { US: 360, IJN: 0 };

  // ---- Gunfire (DESIGN.md §7) ----
  // range: map units. shots: dice rolled per salvo, 1 damage per hit. hp: hit points.
  const GUNS = {
    DD: { range: 250, shots: 1, hp: 3 },
    CL: { range: 300, shots: 2, hp: 5 },
    CA: { range: 400, shots: 3, hp: 7 },
  };
  const HIT_CLOSE = 0.75;        // hit chance per shot at point-blank
  const HIT_MAX_RANGE = 0.25;    // hit chance per shot at maximum range
  const DARK_PENALTY = 0.04;     // -4% (multiplicative) per visibility level above 1
  const TARGET_FULL_SPEED = 0.8; // target at Full speed is harder to hit
  const FIRER_FULL_SPEED = 0.85; // firing at Full speed is less accurate
  const RADAR_FIRE = 0.6;        // US firing at an unidentified radar contact
  const GUNNERY = { US: 1.0, IJN: 1.1 }; // Japanese gunnery edge, dulled to +10%

  // ---- Identification and tracking (DESIGN.md §6) ----
  const ID_TYPE = 0.75;   // within 75% of eyesight range: ship type known (cruiser / destroyer)
  const ID_NAME = 0.5;    // within 50% of eyesight range: the actual ship is identified
  const TRACK_LEN = 8;    // sightings remembered per contact
  const EST_SPREAD = 20;  // uncertainty circle grows by this much (plus speed) each turn
  const EST_MAX_TURNS = 8;

  const TURN_LIMIT = 20;
  const SUBSTEPS = 12; // movement resolved in small steps so turns arc

  // Islands: polygons in map coordinates. Top and bottom strips always present.
  function makeIslands() {
    const top = [[0, 0], [1200, 0], [1200, 55], [1080, 70], [960, 52], [860, 88], [760, 60],
      [640, 72], [540, 50], [430, 92], [320, 58], [210, 75], [100, 52], [0, 66]];
    const bottom = [[0, 700], [0, 640], [120, 622], [230, 648], [350, 610], [470, 640],
      [590, 628], [700, 650], [820, 605], [930, 640], [1040, 620], [1200, 638], [1200, 700]];
    // Mid-map islands: cover to hide behind (blocks movement, sight and radar)
    const midA = [[470, 250], [520, 225], [575, 240], [590, 285], [555, 320], [495, 312], [462, 285]];
    const midB = [[640, 430], [700, 405], [760, 420], [775, 462], [730, 495], [665, 488], [632, 462]];
    return [
      { id: 'north', points: top },
      { id: 'south', points: bottom },
      { id: 'midA', points: midA },
      { id: 'midB', points: midB },
    ];
  }

  function makeShip(id, side, cls, name, x, y, heading) {
    return {
      id, side, cls, name, x, y, heading,
      speed: 'half',
      hp: GUNS[cls].hp, maxHp: GUNS[cls].hp,
      sunk: false,
      aground: false,
      firedThisTurn: false, // reveals ship at night
      orders: { heading, speed: 'half', target: null },
    };
  }

  // ---- seeded dice, so a battle can be replayed exactly from its state ----
  function rand(state) {
    let t = (state.seed = (state.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const afloat = (s) => !s.sunk;
  // Damaged to half hit points or less: Full speed is lost.
  function maxSpeed(ship) { return ship.hp <= ship.maxHp / 2 ? 'half' : 'full'; }

  function createGame(visibility = 6, seed = (Date.now() >>> 0)) {
    const state = {
      turn: 1,
      seed,
      lastReport: [], // what happened in the last turn's gunfire
      winner: null,
      visibility,
      turnLimit: TURN_LIMIT,
      islands: makeIslands(),
      ships: [
        makeShip('us1', 'US', 'CL', 'USS Helena', 120, 300, 0),
        makeShip('us2', 'US', 'DD', 'USS Fletcher', 140, 400, 0),
        makeShip('ij1', 'IJN', 'CA', 'Chokai', 1080, 330, 180),
        makeShip('ij2', 'IJN', 'DD', 'Yudachi', 1060, 420, 180),
      ],
      log: [],
      over: false,
      // What each side knows about enemy ships: { shipId: {status, x, y, turn} }
      // status: 'visual' (seen + identified), 'radar' (unknown contact), 'lost' (last known position)
      contacts: { US: {}, IJN: {} },
    };
    updateContacts(state);
    return state;
  }

  function setVisibility(state, level) {
    state.visibility = Math.max(1, Math.min(10, level | 0));
    updateContacts(state);
    return state;
  }

  // ---- geometry helpers ----
  const rad = (d) => (d * Math.PI) / 180;
  function normAngle(a) { a %= 360; return a < 0 ? a + 360 : a; }
  // Signed smallest difference from a to b, in -180..180
  function angleDiff(a, b) { let d = normAngle(b) - normAngle(a); if (d > 180) d -= 360; if (d < -180) d += 360; return d; }
  function headingTo(x1, y1, x2, y2) { return normAngle((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI); }

  function pointInPoly(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function onLand(state, x, y) { return state.islands.some((isl) => pointInPoly(x, y, isl.points)); }

  // ---- line of sight ----
  function segsCross(ax, ay, bx, by, cx, cy, dx, dy) {
    const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
    if (d === 0) return false;
    const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
    const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
    return t > 0 && t < 1 && u >= 0 && u <= 1;
  }
  function lineOfSight(state, x1, y1, x2, y2) {
    for (const isl of state.islands) {
      const p = isl.points;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if (segsCross(x1, y1, x2, y2, p[j][0], p[j][1], p[i][0], p[i][1])) return false;
      }
    }
    return true;
  }

  // How far `observer` can see `target` by eye at the current visibility.
  function spotRange(state, target) {
    return sightRange(state.visibility) * SIZE_SPOT[target.cls] * WAKE_SPOT[target.speed];
  }

  // Recompute what each side can see. Called at start and after every turn.
  function updateContacts(state) {
    const night = VISIBILITY[state.visibility].night;
    for (const side of ['US', 'IJN']) {
      const mine = state.ships.filter((s) => s.side === side && afloat(s));
      const enemies = state.ships.filter((s) => s.side !== side);
      const known = state.contacts[side];
      for (const e of enemies) {
        if (e.sunk) { delete known[e.id]; continue; }
        let status = null;
        if (night && e.firedThisTurn) status = 'visual'; // gun flashes give a ship away
        for (const o of mine) {
          if (status === 'visual') break;
          const d = Math.hypot(e.x - o.x, e.y - o.y);
          if (!lineOfSight(state, o.x, o.y, e.x, e.y)) continue;
          if (d <= spotRange(state, e)) status = 'visual';
          else if (d <= RADAR[side]) status = 'radar';
        }
        const prev = known[e.id];
        if (status) {
          // identification ladder: unidentified -> type -> name, by how close the nearest eyes are.
          // Kept while the contact is tracked without a break; a contact found again after being lost starts over.
          let level = 0;
          if (status === 'visual') {
            for (const o of mine) {
              if (!lineOfSight(state, o.x, o.y, e.x, e.y)) continue;
              const r = Math.hypot(e.x - o.x, e.y - o.y) / spotRange(state, e);
              if (r <= ID_NAME) level = Math.max(level, 2);
              else if (r <= ID_TYPE) level = Math.max(level, 1);
            }
          }
          const track = prev ? prev.track.filter((t) => t.turn !== state.turn) : [];
          track.push({ x: e.x, y: e.y, turn: state.turn });
          known[e.id] = { status, x: e.x, y: e.y, turn: state.turn, id: prev && prev.status !== 'lost' ? Math.max(level, prev.id) : level, track: track.slice(-TRACK_LEN) };
        } else if (prev && prev.status !== 'lost') known[e.id] = { ...prev, status: 'lost' };
      }
    }
  }

  // What a side calls a contact, given how well it has been identified.
  const TYPE_NAME = { DD: 'Destroyer', CL: 'Cruiser', CA: 'Cruiser' };
  function contactName(state, side, id) {
    const c = state.contacts[side][id], ship = state.ships.find((s) => s.id === id);
    if (!c || !ship) return 'Unknown';
    if (c.id >= 2) return ship.name;
    if (c.id >= 1) return TYPE_NAME[ship.cls];
    return 'Unidentified ship';
  }
  function contactDetail(state, side, id) {
    const c = state.contacts[side][id], ship = state.ships.find((s) => s.id === id);
    if (!c || !ship) return '';
    return c.id >= 2 ? SHIP_CLASSES[ship.cls].name : c.id >= 1 ? 'type known, name not yet' : 'unidentified';
  }

  // Dead reckoning for a lost contact: project its last known course and speed.
  // Returns null unless the contact is lost. Uncertainty grows every turn.
  function estimate(state, side, id) {
    const c = state.contacts[side][id];
    if (!c || c.status !== 'lost') return null;
    const tr = c.track, b = tr[tr.length - 1], a = tr.length > 1 ? tr[tr.length - 2] : null;
    const dt = a ? Math.max(1, b.turn - a.turn) : 1;
    const vx = a ? (b.x - a.x) / dt : 0, vy = a ? (b.y - a.y) / dt : 0;
    const v = Math.hypot(vx, vy);
    const n = Math.max(1, Math.min(EST_MAX_TURNS, state.turn - 1 - b.turn));
    const points = [];
    for (let k = 1; k <= n; k++) {
      points.push({
        x: Math.max(0, Math.min(MAP.width, b.x + vx * k)), y: Math.max(0, Math.min(MAP.height, b.y + vy * k)),
        r: EST_SPREAD * k + 0.4 * v * k, turn: b.turn + k,
      });
    }
    let speedName = 'stop', best = Infinity;
    for (const sp of SPEED_ORDER) { const d = Math.abs(SPEEDS[sp] - v); if (d < best) { best = d; speedName = sp; } }
    return { from: b, points, course: a ? Math.round(headingTo(a.x, a.y, b.x, b.y) + 90) % 360 : null, speed: a ? speedName : null, lastSeen: b.turn };
  }

  // Enemy ships a side currently knows about (visual or radar), for display and AI.
  function knownEnemies(state, side) {
    return Object.entries(state.contacts[side]).map(([id, c]) => ({ id, ...c }));
  }

  // ---- orders ----
  function setOrders(state, shipId, orders) {
    const ship = state.ships.find((s) => s.id === shipId);
    if (!ship || ship.sunk) return state;
    if (orders.target !== undefined) ship.orders.target = orders.target; // aground ships can still shoot
    if (ship.aground) return state;
    if (orders.heading !== undefined) ship.orders.heading = normAngle(orders.heading);
    if (orders.speed !== undefined && SPEEDS[orders.speed] !== undefined) {
      ship.orders.speed = SPEEDS[orders.speed] > SPEEDS[maxSpeed(ship)] ? maxSpeed(ship) : orders.speed;
    }
    return state;
  }

  // Where a ship will actually go this turn: list of points along its arc.
  // Turning is spread evenly across the move, capped by the class's max turn.
  function planPath(state, ship) {
    const cls = SHIP_CLASSES[ship.cls];
    const dist = ship.aground || ship.sunk ? 0 : SPEEDS[ship.orders.speed];
    let want = angleDiff(ship.heading, ship.orders.heading);
    const turn = Math.max(-cls.maxTurn, Math.min(cls.maxTurn, want));
    let x = ship.x, y = ship.y, h = ship.heading;
    const pts = [{ x, y, h }];
    let grounded = false;
    for (let i = 0; i < SUBSTEPS; i++) {
      h = normAngle(h + turn / SUBSTEPS);
      const nx = x + Math.cos(rad(h)) * (dist / SUBSTEPS);
      const ny = y + Math.sin(rad(h)) * (dist / SUBSTEPS);
      if (dist > 0 && onLand(state, nx, ny)) { grounded = true; break; }
      x = Math.max(10, Math.min(MAP.width - 10, nx));
      y = Math.max(10, Math.min(MAP.height - 10, ny));
      pts.push({ x, y, h });
    }
    return { points: pts, grounded, turnApplied: turn };
  }

  // ---- gunfire ----
  // Can `ship` shoot at enemy `targetId` right now? Returns the contact or null.
  function fireSolution(state, ship, targetId) {
    if (!targetId || ship.sunk) return null;
    const target = state.ships.find((t) => t.id === targetId);
    const c = state.contacts[ship.side][targetId];
    if (!target || target.sunk || !c) return null;
    if (c.status === 'lost') return null;
    if (c.status === 'radar' && ship.side !== 'US') return null;
    const d = Math.hypot(target.x - ship.x, target.y - ship.y);
    if (d > GUNS[ship.cls].range) return null;
    if (!lineOfSight(state, ship.x, ship.y, target.x, target.y)) return null;
    return { target, contact: c, dist: d };
  }

  function hitChance(state, ship, sol) {
    const g = GUNS[ship.cls];
    let p = HIT_CLOSE - (HIT_CLOSE - HIT_MAX_RANGE) * (sol.dist / g.range);
    p *= 1 - DARK_PENALTY * (state.visibility - 1);
    if (sol.target.speed === 'full') p *= TARGET_FULL_SPEED;
    if (ship.speed === 'full') p *= FIRER_FULL_SPEED;
    if (sol.contact.status === 'radar') p *= RADAR_FIRE;
    p *= GUNNERY[ship.side];
    return Math.max(0.02, Math.min(0.95, p));
  }

  // Everyone fires at once; damage lands after all shots are rolled.
  function resolveGunfire(state) {
    const shots = [], damage = {};
    for (const ship of state.ships) {
      const sol = fireSolution(state, ship, ship.orders.target);
      if (!sol) continue;
      ship.firedThisTurn = true;
      const p = hitChance(state, ship, sol);
      let hits = 0;
      for (let i = 0; i < GUNS[ship.cls].shots; i++) {
        const hit = rand(state) < p;
        if (hit) hits++;
        shots.push({ from: ship.id, to: sol.target.id, hit, x1: ship.x, y1: ship.y, x2: sol.target.x, y2: sol.target.y });
      }
      damage[sol.target.id] = (damage[sol.target.id] || 0) + hits;
      state.lastReport.push(`${ship.name} fired at ${ship.side === 'US' ? contactName(state, 'US', sol.target.id).replace(/^Unidentified ship$/, 'an unidentified ship') : sol.target.name}: ${hits}/${GUNS[ship.cls].shots} hits (${Math.round(p * 100)}%)`);
    }
    for (const [id, dmg] of Object.entries(damage)) {
      if (!dmg) continue;
      const t = state.ships.find((s) => s.id === id);
      t.hp = Math.max(0, t.hp - dmg);
      if (t.hp === 0) {
        t.sunk = true; t.speed = 'stop';
        state.log.push(`Turn ${state.turn}: ${t.name} has been sunk!`);
        state.lastReport.push(`${t.name} SUNK`);
      } else if (SPEEDS[t.orders.speed] > SPEEDS[maxSpeed(t)]) {
        t.orders.speed = maxSpeed(t);
      }
    }
    // clear targets that no longer exist
    for (const s of state.ships) {
      const t = s.orders.target && state.ships.find((x) => x.id === s.orders.target);
      if (t && t.sunk) s.orders.target = null;
    }
    return shots;
  }

  // Resolve a turn: ships move, spotting, everyone fires, damage lands.
  // Returns movement paths and shots so the display can animate them.
  function resolveTurn(state) {
    if (state.over) return { paths: {}, shots: [] };
    state.lastReport = [];
    for (const ship of state.ships) ship.firedThisTurn = false;
    const paths = {};
    for (const ship of state.ships) paths[ship.id] = planPath(state, ship);
    for (const ship of state.ships) {
      const p = paths[ship.id];
      const last = p.points[p.points.length - 1];
      ship.x = last.x; ship.y = last.y; ship.heading = last.h;
      if (!ship.sunk) ship.speed = ship.orders.speed;
      if (p.grounded && !ship.aground) {
        ship.aground = true;
        ship.speed = 'stop';
        state.log.push(`Turn ${state.turn}: ${ship.name} has run aground!`);
      }
    }
    updateContacts(state);            // who can see whom after moving
    const shots = resolveGunfire(state);
    updateContacts(state);            // gun flashes at night reveal the shooters
    state.turn += 1;
    for (const side of ['US', 'IJN']) {
      if (!state.ships.some((s) => s.side === side && afloat(s))) {
        state.over = true; state.winner = side === 'US' ? 'IJN' : 'US';
        state.log.push(`All ${side === 'US' ? 'American' : 'Japanese'} ships sunk — the battle ends.`);
      }
    }
    if (!state.over && state.turn > state.turnLimit) { state.over = true; state.log.push('Time is up — the battle ends.'); }
    return { paths, shots };
  }

  // ---- placeholder opponent ----
  // Steers at the nearest enemy it knows about (no peeking); otherwise sweeps
  // toward the enemy's side of the map. Tries other headings to avoid land.
  function scriptedOrders(state, side) {
    const mine = state.ships.filter((s) => s.side === side && !s.aground && afloat(s));
    const targets = knownEnemies(state, side);
    // pick a target: nearest enemy it can shoot at right now
    for (const s of state.ships.filter((x) => x.side === side && afloat(x))) {
      let best = null, bestD = Infinity;
      for (const t of targets) {
        const sol = fireSolution(state, s, t.id);
        if (sol && sol.dist < bestD) { bestD = sol.dist; best = t.id; }
      }
      setOrders(state, s.id, { target: best });
    }
    const homeX = side === 'IJN' ? 0 : MAP.width;
    for (const s of mine) {
      let goal = { x: homeX, y: s.y }, bestD = Infinity;
      for (const t of targets) {
        const d = Math.hypot(t.x - s.x, t.y - s.y);
        if (d < bestD) { bestD = d; goal = t; }
      }
      const want = headingTo(s.x, s.y, goal.x, goal.y);
      const speed = bestD < 200 ? 'half' : maxSpeed(s);
      let chosen = want;
      for (const off of [0, 25, -25, 50, -50, 80, -80, 120, -120, 180]) {
        const probe = { ...s, orders: { heading: normAngle(want + off), speed } };
        const plan = planPath(state, probe);
        const end = plan.points[plan.points.length - 1];
        const ahead = { x: end.x + Math.cos(rad(end.h)) * 60, y: end.y + Math.sin(rad(end.h)) * 60 };
        if (!plan.grounded && !onLand(state, ahead.x, ahead.y)) { chosen = want + off; break; }
      }
      setOrders(state, s.id, { heading: chosen, speed });
    }
  }

  global.Rules = {
    MAP, SPEEDS, SPEED_ORDER, SHIP_CLASSES, VISIBILITY, RADAR, GUNS,
    fireSolution, hitChance, maxSpeed,
    createGame, setVisibility, sightRange, spotRange, lineOfSight, updateContacts, knownEnemies,
    contactName, contactDetail, estimate, ID_TYPE, ID_NAME, setOrders, planPath, resolveTurn, scriptedOrders,
    headingTo, normAngle, angleDiff, onLand,
  };
})(typeof window !== 'undefined' ? window : globalThis);
