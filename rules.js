// rules.js — game rules only. No drawing code lives here.
// Everything is plain data so it can later be saved, replayed,
// or sent to an AI opponent as JSON.

(function (global) {
  'use strict';

  const MAP = { width: 2400, height: 1400 };

  // Distance moved per turn at each speed setting (map units).
  const SPEEDS = { stop: 0, slow: 30, half: 60, full: 90 };
  const SPEED_ORDER = ['stop', 'slow', 'half', 'full'];

  // Max degrees a ship can turn in one turn, by class.
  const SHIP_CLASSES = {
    DD: { name: 'Destroyer', length: 34, maxTurn: 75 },
    CL: { name: 'Light Cruiser', length: 44, maxTurn: 55 },
    CA: { name: 'Heavy Cruiser', length: 50, maxTurn: 45 },
    AP: { name: 'Transport', length: 46, maxTurn: 35, maxSpeed: 'half' },
  };

  // ---- Visibility (DESIGN.md §6) ----
  // 10 levels, cloudless day (1) to darkest night (10).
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
  const SIGHT_DAY = 1000, SIGHT_NIGHT = 100;
  function sightRange(level) { return SIGHT_DAY - ((SIGHT_DAY - SIGHT_NIGHT) * (level - 1)) / 9; }

  // Bigger ships and faster ships (bigger wakes) are seen from farther away.
  const SIZE_SPOT = { DD: 1.0, CL: 1.1, CA: 1.15, AP: 1.15 };
  const WAKE_SPOT = { stop: 0.85, slow: 0.9, half: 1.0, full: 1.2 };

  // Radar: finds ships at a fixed range day or night, but can't identify them.
  // Islands block radar as well as eyes. Smoke blocks eyes only.
  const RADAR = { US: 800, IJN: 0 };

  // ---- Gunfire (DESIGN.md §7) ----
  // range: map units. shots: dice rolled per salvo, 1 damage per hit. hp: hit points.
  const GUNS = {
    DD: { range: 300, shots: 1, hp: 3 },
    CL: { range: 400, shots: 2, hp: 5 },
    CA: { range: 500, shots: 3, hp: 7 },
    AP: { range: 0, shots: 0, hp: 4 },
  };
  const HIT_CLOSE = 0.9;          // hit chance per shot at point-blank
  const HIT_MAX_RANGE = 0.3;      // hit chance per shot at maximum range
  const DARK_PENALTY = 0.03;      // -3% (multiplicative) per visibility level above 1
  const TARGET_FULL_SPEED = 0.85; // target at Full speed is harder to hit
  const FIRER_FULL_SPEED = 0.9;   // firing at Full speed is less accurate
  const RADAR_FIRE = 0.65;        // US firing at an unidentified radar contact
  const GUNNERY = { US: 1.0, IJN: 1.1 }; // Japanese gunnery edge, dulled to +10%

  // ---- Smoke (DESIGN.md §8) ----
  const SMOKE_USES = 3;    // smoke screens each ship can lay per battle
  const SMOKE_R = 34;      // radius of each puff when laid; grows as it spreads
  const SMOKE_TURNS = 3;   // turns a screen lasts
  function smokeRadius(p, turn) { return SMOKE_R + 8 * Math.max(0, turn - p.turn); }

  // ---- Identification and tracking (DESIGN.md §6) ----
  const ID_TYPE = 0.75;   // within 75% of eyesight range: ship type known (cruiser / destroyer)
  const ID_NAME = 0.5;    // within 50% of eyesight range: the actual ship is identified
  const TRACK_LEN = 8;    // sightings remembered per contact
  const EST_SPREAD = 15;  // uncertainty circle grows by this much (plus speed) each turn
  const EST_MAX_TURNS = 8;

  // ---- Victory points (DESIGN.md §9) ----
  const SINK_VP = { AP: 3, DD: 1, CL: 2, CA: 3 };   // to the side that sinks it
  const EXIT_VP = { AP: 3, DD: 2, CL: 3, CA: 4 };   // to the side that gets it through

  const SUBSTEPS = 12; // movement resolved in small steps so turns arc

  // Islands: polygons in map coordinates. Top and bottom strips always present.
  function makeIslands() {
    const top = [[0, 0], [2400, 0], [2400, 110], [2160, 140], [1920, 104], [1720, 176], [1520, 120],
      [1280, 144], [1080, 100], [860, 184], [640, 116], [420, 150], [200, 104], [0, 132]];
    const bottom = [[0, 1400], [0, 1280], [240, 1244], [460, 1296], [700, 1220], [940, 1280],
      [1180, 1256], [1400, 1300], [1640, 1210], [1860, 1280], [2080, 1240], [2400, 1276], [2400, 1400]];
    // Mid-map islands: cover to hide behind (block movement, sight and radar)
    const midA = [[940, 500], [1040, 450], [1150, 480], [1180, 570], [1110, 640], [990, 624], [924, 570]];
    const midB = [[1280, 860], [1400, 810], [1520, 840], [1550, 924], [1460, 990], [1330, 976], [1264, 924]];
    const midC = [[560, 900], [640, 860], [720, 880], [740, 950], [680, 1000], [600, 990], [550, 950]];
    const midD = [[1780, 380], [1870, 340], [1960, 370], [1990, 440], [1930, 500], [1830, 490], [1770, 440]];
    return [
      { id: 'north', points: top }, { id: 'south', points: bottom },
      { id: 'midA', points: midA }, { id: 'midB', points: midB }, { id: 'midC', points: midC }, { id: 'midD', points: midD },
    ];
  }

  // ---- Missions (DESIGN.md §9) ----
  // roles drive the computer opponent; exit is the line a side scores by crossing.
  const MISSIONS = {
    convoy: {
      name: 'Convoy run', available: true, turnLimit: 36,
      summary: 'American transports must reach the eastern anchorage. Japanese raiders try to stop them.',
      roles: { US: 'escort', IJN: 'raider' },
      brief: {
        US: 'Escort the three transports to the eastern anchorage (green zone). Each that arrives scores 3.',
        IJN: 'Sink the American transports before they reach the eastern anchorage. Each transport sunk scores 3.',
      },
      exit: { side: 'US', x: 2100, dir: 'east', classes: ['AP'], label: 'Eastern anchorage' },
    },
    intercept: {
      name: 'Intercept', available: true, turnLimit: 30,
      summary: 'A Japanese force must slip past to the west edge. The Americans try to stop it.',
      roles: { US: 'hunter', IJN: 'runner' },
      brief: {
        US: 'Stop the Japanese force crossing to the west edge. Every ship that gets through scores for them.',
        IJN: 'Get your ships across the escape line on the west edge. Each one through scores 2–4.',
      },
      exit: { side: 'IJN', x: 100, dir: 'west', classes: null, label: 'Escape line' },
    },
    bombard: { name: 'Bombardment raid', available: false, summary: 'Shell a target on an island for several turns, then escape.' },
    breakout: { name: 'Breakout', available: false, summary: 'A damaged force must escape off one edge past a stronger hunter.' },
    strait: { name: 'Hold the strait', available: false, summary: 'Control the water between two islands when the clock runs out.' },
    rescue: { name: 'Rescue', available: false, summary: 'Reach a point, stop to pick up survivors, and get out.' },
  };

  function makeShip(id, side, cls, name, x, y, heading) {
    return {
      id, side, cls, name, x, y, heading,
      speed: 'half',
      hp: GUNS[cls].hp, maxHp: GUNS[cls].hp,
      sunk: false, exited: false, aground: false,
      smokeLeft: cls === 'AP' ? 0 : SMOKE_USES,
      firedThisTurn: false, // reveals ship at night
      orders: { heading, speed: 'half', target: null, smoke: false },
    };
  }

  function makeShips(mission, state) {
    const pick = (arr) => arr[Math.floor(rand(state) * arr.length)];
    if (mission === 'intercept') {
      const y0 = pick([380, 700, 1020]);
      return [
        makeShip('ij1', 'IJN', 'CA', 'Chokai', 2200, y0, 180),
        makeShip('ij2', 'IJN', 'CL', 'Sendai', 2250, y0 + 70, 180),
        makeShip('ij3', 'IJN', 'DD', 'Yudachi', 2160, y0 - 80, 180),
        makeShip('ij4', 'IJN', 'DD', 'Murasame', 2290, y0 + 150, 180),
        makeShip('us1', 'US', 'CA', 'USS San Francisco', 820, 700, 0),
        makeShip('us2', 'US', 'CL', 'USS Helena', 860, 610, 0),
        makeShip('us3', 'US', 'DD', 'USS Fletcher', 780, 520, 0),
        makeShip('us4', 'US', 'DD', "USS O'Bannon", 780, 840, 0),
      ];
    }
    const y0 = pick([400, 720, 1060]);
    return [
      makeShip('us1', 'US', 'CL', 'USS Helena', 360, 720, 0),
      makeShip('us2', 'US', 'DD', 'USS Fletcher', 320, 600, 0),
      makeShip('us3', 'US', 'DD', "USS O'Bannon", 320, 840, 0),
      makeShip('us4', 'US', 'AP', 'USS President Jackson', 240, 670, 0),
      makeShip('us5', 'US', 'AP', 'USS President Adams', 180, 730, 0),
      makeShip('us6', 'US', 'AP', 'USS Crescent City', 240, 790, 0),
      makeShip('ij1', 'IJN', 'CA', 'Chokai', 1900, y0, 180),
      makeShip('ij2', 'IJN', 'DD', 'Yudachi', 1860, y0 - 90, 180),
      makeShip('ij3', 'IJN', 'DD', 'Murasame', 1860, y0 + 90, 180),
    ];
  }

  // ---- seeded dice, so a battle can be replayed exactly from its state ----
  function rand(state) {
    let t = (state.seed = (state.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const inPlay = (s) => !s.sunk && !s.exited;
  // Transports top out at Half; anything damaged to half hit points or less loses Full.
  function maxSpeed(ship) {
    if (SHIP_CLASSES[ship.cls].maxSpeed) return SHIP_CLASSES[ship.cls].maxSpeed;
    return ship.hp <= ship.maxHp / 2 ? 'half' : 'full';
  }

  // opts: { mission: 'convoy' | 'intercept', visibility: 1..10, seed }
  function createGame(opts = {}) {
    const mission = MISSIONS[opts.mission] && MISSIONS[opts.mission].available ? opts.mission : 'convoy';
    const state = {
      turn: 1,
      seed: (opts.seed === undefined ? Date.now() : opts.seed) >>> 0,
      mission,
      lastReport: [],
      winner: null,
      score: { US: 0, IJN: 0 },
      visibility: Math.max(1, Math.min(10, opts.visibility || 6)),
      turnLimit: MISSIONS[mission].turnLimit,
      islands: makeIslands(),
      smoke: [],     // smoke puffs: {x, y, turn}
      ships: [],
      log: [],
      over: false,
      // What each side knows about enemy ships: { shipId: {status, x, y, turn, ident, track} }
      // ident: 0 unidentified, 1 type known, 2 named
      contacts: { US: {}, IJN: {} },
    };
    state.ships = makeShips(mission, state);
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
  // Islands only: blocks eyes, radar and guns.
  function lineOfSight(state, x1, y1, x2, y2) {
    for (const isl of state.islands) {
      const p = isl.points;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if (segsCross(x1, y1, x2, y2, p[j][0], p[j][1], p[i][0], p[i][1])) return false;
      }
    }
    return true;
  }
  // Smoke: blocks eyes only.
  function smokeBlocks(state, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
    for (const p of state.smoke) {
      const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / L2));
      const cx = x1 + dx * t, cy = y1 + dy * t;
      if (Math.hypot(p.x - cx, p.y - cy) < smokeRadius(p, state.turn)) return true;
    }
    return false;
  }

  // How far a target can be seen by eye at the current visibility.
  function spotRange(state, target) {
    return sightRange(state.visibility) * SIZE_SPOT[target.cls] * WAKE_SPOT[target.speed];
  }

  // Recompute what each side can see. Called at start and after every move and every salvo.
  function updateContacts(state) {
    const night = VISIBILITY[state.visibility].night;
    for (const side of ['US', 'IJN']) {
      const mine = state.ships.filter((s) => s.side === side && inPlay(s));
      const enemies = state.ships.filter((s) => s.side !== side);
      const known = state.contacts[side];
      for (const e of enemies) {
        if (!inPlay(e)) { delete known[e.id]; continue; }
        let status = null, level = 0;
        if (night && e.firedThisTurn) status = 'visual'; // gun flashes give a ship away
        for (const o of mine) {
          const d = Math.hypot(e.x - o.x, e.y - o.y);
          if (!lineOfSight(state, o.x, o.y, e.x, e.y)) continue;
          const eyes = !smokeBlocks(state, o.x, o.y, e.x, e.y);
          const r = d / spotRange(state, e);
          if (eyes && r <= 1) {
            status = 'visual';
            // identification ladder: unidentified -> type -> name, by how close the nearest eyes are
            if (r <= ID_NAME) level = Math.max(level, 2);
            else if (r <= ID_TYPE) level = Math.max(level, 1);
          } else if (d <= RADAR[side] && status !== 'visual') status = 'radar';
        }
        const prev = known[e.id];
        if (status) {
          // Kept while the contact is tracked without a break; a contact found again after being lost starts over.
          const track = prev ? prev.track.filter((t) => t.turn !== state.turn) : [];
          track.push({ x: e.x, y: e.y, turn: state.turn });
          known[e.id] = { status, x: e.x, y: e.y, turn: state.turn, ident: prev && prev.status !== 'lost' ? Math.max(level, prev.ident) : level, track: track.slice(-TRACK_LEN) };
        } else if (prev && prev.status !== 'lost') known[e.id] = { ...prev, status: 'lost' };
      }
    }
  }

  // What a side calls a contact, given how well it has been identified.
  const TYPE_NAME = { DD: 'Destroyer', CL: 'Cruiser', CA: 'Cruiser', AP: 'Transport' };
  function contactName(state, side, id) {
    const c = state.contacts[side][id], ship = state.ships.find((s) => s.id === id);
    if (!c || !ship) return 'Unknown';
    if (c.ident >= 2) return ship.name;
    if (c.ident >= 1) return TYPE_NAME[ship.cls];
    return 'Unidentified ship';
  }
  function contactDetail(state, side, id) {
    const c = state.contacts[side][id], ship = state.ships.find((s) => s.id === id);
    if (!c || !ship) return '';
    return c.ident >= 2 ? SHIP_CLASSES[ship.cls].name : c.ident >= 1 ? 'type known, name not yet' : 'unidentified';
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

  // Enemy ships a side currently knows about (any status), for display and AI.
  function knownEnemies(state, side) {
    return Object.entries(state.contacts[side]).map(([id, c]) => ({ id, ...c }));
  }

  // ---- orders ----
  function setOrders(state, shipId, orders) {
    const ship = state.ships.find((s) => s.id === shipId);
    if (!ship || !inPlay(ship)) return state;
    if (orders.target !== undefined) ship.orders.target = orders.target; // aground ships can still shoot
    if (orders.smoke !== undefined) ship.orders.smoke = !!orders.smoke && ship.smokeLeft > 0;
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
    const dist = ship.aground || !inPlay(ship) ? 0 : SPEEDS[ship.orders.speed];
    const want = angleDiff(ship.heading, ship.orders.heading);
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
  // Can `ship` shoot at enemy `targetId` right now? Returns the solution or null.
  function fireSolution(state, ship, targetId) {
    if (!targetId || !inPlay(ship) || !GUNS[ship.cls].range) return null;
    const target = state.ships.find((t) => t.id === targetId);
    const c = state.contacts[ship.side][targetId];
    if (!target || !inPlay(target) || !c) return null;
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
      const tname = contactName(state, ship.side, sol.target.id).replace(/^Unidentified ship$/, 'an unidentified ship');
      state.lastReport.push(`${ship.name} fired at ${tname}: ${hits}/${GUNS[ship.cls].shots} hits (${Math.round(p * 100)}%)`);
    }
    for (const [id, dmg] of Object.entries(damage)) {
      if (!dmg) continue;
      const t = state.ships.find((s) => s.id === id);
      t.hp = Math.max(0, t.hp - dmg);
      if (t.hp === 0) {
        t.sunk = true; t.speed = 'stop';
        const by = t.side === 'US' ? 'IJN' : 'US';
        state.score[by] += SINK_VP[t.cls];
        state.log.push(`Turn ${state.turn}: ${t.name} has been sunk!`);
        state.lastReport.push(`${t.name} SUNK (+${SINK_VP[t.cls]} ${by === 'US' ? 'American' : 'Japanese'})`);
      } else if (SPEEDS[t.orders.speed] > SPEEDS[maxSpeed(t)]) {
        t.orders.speed = maxSpeed(t);
      }
    }
    for (const s of state.ships) {
      const t = s.orders.target && state.ships.find((x) => x.id === s.orders.target);
      if (t && !inPlay(t)) s.orders.target = null;
    }
    return shots;
  }

  // Ships that reach their mission's exit line leave the map and score.
  function resolveExits(state) {
    const ex = MISSIONS[state.mission].exit;
    if (!ex) return;
    for (const s of state.ships) {
      if (!inPlay(s) || s.side !== ex.side) continue;
      if (ex.classes && !ex.classes.includes(s.cls)) continue;
      const crossed = ex.dir === 'east' ? s.x >= ex.x : s.x <= ex.x;
      if (!crossed) continue;
      s.exited = true;
      state.score[s.side] += EXIT_VP[s.cls];
      state.log.push(`Turn ${state.turn}: ${s.name} reached the ${ex.label.toLowerCase()}.`);
      state.lastReport.push(`${s.name} got through (+${EXIT_VP[s.cls]} ${s.side === 'US' ? 'American' : 'Japanese'})`);
    }
  }

  // Ships whose fate decides the mission (transports, or the force trying to get through).
  function objectiveShips(state) {
    const ex = MISSIONS[state.mission].exit;
    if (!ex) return [];
    return state.ships.filter((s) => s.side === ex.side && (!ex.classes || ex.classes.includes(s.cls)));
  }

  // Resolve a turn: ships move (and lay smoke), exits, spotting, everyone fires, damage lands.
  // Returns movement paths and shots so the display can animate them.
  function resolveTurn(state) {
    if (state.over) return { paths: {}, shots: [] };
    state.lastReport = [];
    state.smoke = state.smoke.filter((p) => state.turn - p.turn < SMOKE_TURNS);
    for (const ship of state.ships) ship.firedThisTurn = false;
    const paths = {};
    for (const ship of state.ships) paths[ship.id] = planPath(state, ship);
    for (const ship of state.ships) {
      if (!inPlay(ship)) continue;
      const p = paths[ship.id];
      const last = p.points[p.points.length - 1];
      ship.x = last.x; ship.y = last.y; ship.heading = last.h;
      ship.speed = ship.orders.speed;
      if (p.grounded && !ship.aground) {
        ship.aground = true;
        ship.speed = 'stop';
        state.log.push(`Turn ${state.turn}: ${ship.name} has run aground!`);
      }
      if (ship.orders.smoke && ship.smokeLeft > 0) {
        for (let i = 0; i < p.points.length; i += 3) state.smoke.push({ x: p.points[i].x, y: p.points[i].y, turn: state.turn });
        state.smoke.push({ x: ship.x, y: ship.y, turn: state.turn });
        ship.smokeLeft -= 1;
        state.lastReport.push(`${ship.name} laid smoke`);
      }
      ship.orders.smoke = false;
    }
    resolveExits(state);
    updateContacts(state);            // who can see whom after moving
    const shots = resolveGunfire(state);
    updateContacts(state);            // gun flashes at night reveal the shooters
    state.turn += 1;

    // end of battle
    const sideOut = ['US', 'IJN'].find((side) => !state.ships.some((s) => s.side === side && inPlay(s)));
    const objDone = objectiveShips(state).every((s) => !inPlay(s));
    if (sideOut || objDone || state.turn > state.turnLimit) {
      state.over = true;
      state.winner = state.score.US > state.score.IJN ? 'US' : state.score.IJN > state.score.US ? 'IJN' : 'draw';
      state.log.push(objDone ? 'The mission is decided.' : sideOut ? 'One side has no ships left.' : 'Time is up — the battle ends.');
    }
    return { paths, shots };
  }

  // ---- computer opponent (placeholder until the Claude/Grok AI) ----
  // Plays its mission role using only what its own side knows.
  function steer(state, s, goal, speed) {
    const want = headingTo(s.x, s.y, goal.x, goal.y);
    let chosen = want;
    for (const off of [0, 20, -20, 40, -40, 65, -65, 90, -90, 130, -130, 180]) {
      const probe = { ...s, orders: { heading: normAngle(want + off), speed } };
      const plan = planPath(state, probe);
      const end = plan.points[plan.points.length - 1];
      const ahead = { x: end.x + Math.cos(rad(end.h)) * 90, y: end.y + Math.sin(rad(end.h)) * 90 };
      if (!plan.grounded && !onLand(state, ahead.x, ahead.y) && !lineCrossesLand(state, end.x, end.y, ahead.x, ahead.y)) { chosen = want + off; break; }
    }
    setOrders(state, s.id, { heading: chosen, speed });
  }
  function lineCrossesLand(state, x1, y1, x2, y2) { return !lineOfSight(state, x1, y1, x2, y2); }

  // Best guess of where a known enemy is now (estimate for lost contacts).
  function guessPos(state, side, c) {
    if (c.status !== 'lost') return { x: c.x, y: c.y };
    const e = estimate(state, side, c.id);
    return e ? e.points[e.points.length - 1] : { x: c.x, y: c.y };
  }

  function scriptedOrders(state, side) {
    const role = MISSIONS[state.mission].roles[side];
    const mine = state.ships.filter((s) => s.side === side && inPlay(s));
    const known = knownEnemies(state, side);
    const enemyShip = (id) => state.ships.find((x) => x.id === id);
    const near = (p, list) => list.reduce((b, c) => { const g = guessPos(state, side, c); const d = Math.hypot(g.x - p.x, g.y - p.y); return d < b.d ? { c, g, d } : b; }, { c: null, g: null, d: Infinity });

    // targets: transports first (once identified as such), then the best odds
    for (const s of mine) {
      let best = null, bestScore = -1;
      for (const t of known) {
        const sol = fireSolution(state, s, t.id);
        if (!sol) continue;
        const score = hitChance(state, s, sol) + (t.ident >= 1 && enemyShip(t.id).cls === 'AP' ? 1 : 0);
        if (score > bestScore) { bestScore = score; best = t.id; }
      }
      setOrders(state, s.id, { target: best });
      // smoke when hurt and the enemy is close
      const threat = near(s, known.filter((c) => c.status !== 'lost'));
      if (s.smokeLeft > 0 && threat.d < 450 && s.hp <= s.maxHp / 2) setOrders(state, s.id, { smoke: true });
    }

    const ex = MISSIONS[state.mission].exit;
    for (const s of mine) {
      if (s.aground) continue;
      let goal, speed = maxSpeed(s);
      if (role === 'escort') {
        const convoy = mine.filter((x) => x.cls === 'AP');
        const cx = convoy.length ? convoy.reduce((a, x) => a + x.x, 0) / convoy.length : s.x;
        const cy = convoy.length ? convoy.reduce((a, x) => a + x.y, 0) / convoy.length : s.y;
        if (s.cls === 'AP') { goal = { x: ex.x + 200, y: 720 }; speed = 'half'; }
        else {
          const threat = near({ x: cx, y: cy }, known);
          if (threat.c && threat.d < 750) goal = { x: cx + (threat.g.x - cx) * 0.5, y: cy + (threat.g.y - cy) * 0.5 };
          else {
            const slot = { us1: [160, 0], us2: [90, -130], us3: [90, 130] }[s.id] || [120, 0];
            goal = { x: cx + slot[0], y: cy + slot[1] };
            speed = Math.hypot(goal.x - s.x, goal.y - s.y) > 140 ? maxSpeed(s) : 'half';
          }
        }
      } else if (role === 'raider') {
        const prey = known.filter((c) => c.ident >= 1 && enemyShip(c.id).cls === 'AP');
        const t = near(s, prey.length ? prey : known);
        goal = t.c ? t.g : { x: 700, y: 720 };
      } else if (role === 'runner') {
        if (!s.lane) s.lane = s.y;
        const t = near(s, known.filter((c) => c.status !== 'lost'));
        // swing away from a nearby hunter, otherwise run for the line
        if (t.c && t.d < 450 && t.g.x < s.x) s.lane = Math.max(250, Math.min(1150, s.lane + (t.g.y < s.y ? 180 : -180)));
        goal = { x: 0, y: s.lane };
      } else { // hunter
        const t = near(s, known);
        if (t.c) goal = t.g;
        else { const lanes = { us1: 700, us2: 450, us3: 300, us4: 1000 }; goal = { x: 1100, y: lanes[s.id] || 700 }; speed = 'half'; }
      }
      steer(state, s, goal, speed);
    }
  }

  global.Rules = {
    MAP, SPEEDS, SPEED_ORDER, SHIP_CLASSES, VISIBILITY, RADAR, GUNS, MISSIONS, SINK_VP, EXIT_VP,
    SMOKE_USES, SMOKE_TURNS, smokeRadius, smokeBlocks, inPlay, objectiveShips,
    fireSolution, hitChance, maxSpeed,
    createGame, setVisibility, sightRange, spotRange, lineOfSight, updateContacts, knownEnemies,
    contactName, contactDetail, estimate, ID_TYPE, ID_NAME, setOrders, planPath, resolveTurn, scriptedOrders,
    headingTo, normAngle, angleDiff, onLand,
  };
})(typeof window !== 'undefined' ? window : globalThis);
