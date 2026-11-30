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
      aground: false,
      firedThisTurn: false, // set by gunfire (later); reveals ship at night
      orders: { heading, speed: 'half' },
    };
  }

  function createGame(visibility = 6) {
    const state = {
      turn: 1,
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
      const mine = state.ships.filter((s) => s.side === side);
      const enemies = state.ships.filter((s) => s.side !== side);
      const known = state.contacts[side];
      for (const e of enemies) {
        let status = null;
        if (night && e.firedThisTurn) status = 'visual'; // gun flashes give a ship away
        for (const o of mine) {
          if (status === 'visual') break;
          const d = Math.hypot(e.x - o.x, e.y - o.y);
          if (!lineOfSight(state, o.x, o.y, e.x, e.y)) continue;
          if (d <= spotRange(state, e)) status = 'visual';
          else if (d <= RADAR[side]) status = 'radar';
        }
        if (status) known[e.id] = { status, x: e.x, y: e.y, turn: state.turn };
        else if (known[e.id] && known[e.id].status !== 'lost') known[e.id] = { ...known[e.id], status: 'lost' };
      }
    }
  }

  // Enemy ships a side currently knows about (visual or radar), for display and AI.
  function knownEnemies(state, side) {
    return Object.entries(state.contacts[side]).map(([id, c]) => ({ id, ...c }));
  }

  // ---- orders ----
  function setOrders(state, shipId, orders) {
    const ship = state.ships.find((s) => s.id === shipId);
    if (!ship || ship.aground) return state;
    if (orders.heading !== undefined) ship.orders.heading = normAngle(orders.heading);
    if (orders.speed !== undefined && SPEEDS[orders.speed] !== undefined) ship.orders.speed = orders.speed;
    return state;
  }

  // Where a ship will actually go this turn: list of points along its arc.
  // Turning is spread evenly across the move, capped by the class's max turn.
  function planPath(state, ship) {
    const cls = SHIP_CLASSES[ship.cls];
    const dist = ship.aground ? 0 : SPEEDS[ship.orders.speed];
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

  // Resolve a turn: every ship moves at the same time.
  // Returns the paths so the display can animate them.
  function resolveTurn(state) {
    if (state.over) return { paths: {} };
    const paths = {};
    for (const ship of state.ships) paths[ship.id] = planPath(state, ship);
    for (const ship of state.ships) {
      const p = paths[ship.id];
      const last = p.points[p.points.length - 1];
      ship.x = last.x; ship.y = last.y; ship.heading = last.h;
      ship.speed = ship.orders.speed;
      if (p.grounded && !ship.aground) {
        ship.aground = true;
        ship.speed = 'stop';
        state.log.push(`Turn ${state.turn}: ${ship.name} has run aground!`);
      }
    }
    state.turn += 1;
    updateContacts(state);
    for (const ship of state.ships) ship.firedThisTurn = false;
    if (state.turn > state.turnLimit) { state.over = true; state.log.push('Time is up — the battle ends.'); }
    return { paths };
  }

  // ---- placeholder opponent ----
  // Steers at the nearest enemy it knows about (no peeking); otherwise sweeps
  // toward the enemy's side of the map. Tries other headings to avoid land.
  function scriptedOrders(state, side) {
    const mine = state.ships.filter((s) => s.side === side && !s.aground);
    const targets = knownEnemies(state, side);
    const homeX = side === 'IJN' ? 0 : MAP.width;
    for (const s of mine) {
      let goal = { x: homeX, y: s.y }, bestD = Infinity;
      for (const t of targets) {
        const d = Math.hypot(t.x - s.x, t.y - s.y);
        if (d < bestD) { bestD = d; goal = t; }
      }
      const want = headingTo(s.x, s.y, goal.x, goal.y);
      const speed = bestD < 200 ? 'half' : 'full';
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
    MAP, SPEEDS, SPEED_ORDER, SHIP_CLASSES, VISIBILITY, RADAR,
    createGame, setVisibility, sightRange, spotRange, lineOfSight, updateContacts, knownEnemies, setOrders, planPath, resolveTurn, scriptedOrders,
    headingTo, normAngle, angleDiff, onLand,
  };
})(typeof window !== 'undefined' ? window : globalThis);
