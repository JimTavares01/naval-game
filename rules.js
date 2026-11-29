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

  const TURN_LIMIT = 20;
  const SUBSTEPS = 12; // movement resolved in small steps so turns arc

  // Islands: polygons in map coordinates. Top and bottom strips always present.
  function makeIslands() {
    const top = [[0, 0], [1200, 0], [1200, 55], [1080, 70], [960, 52], [860, 88], [760, 60],
      [640, 72], [540, 50], [430, 92], [320, 58], [210, 75], [100, 52], [0, 66]];
    const bottom = [[0, 700], [0, 640], [120, 622], [230, 648], [350, 610], [470, 640],
      [590, 628], [700, 650], [820, 605], [930, 640], [1040, 620], [1200, 638], [1200, 700]];
    return [
      { id: 'north', points: top },
      { id: 'south', points: bottom },
    ];
  }

  function makeShip(id, side, cls, name, x, y, heading) {
    return {
      id, side, cls, name, x, y, heading,
      speed: 'half',
      aground: false,
      orders: { heading, speed: 'half' },
    };
  }

  function createGame() {
    return {
      turn: 1,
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
    };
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
    if (state.turn > state.turnLimit) { state.over = true; state.log.push('Time is up — the battle ends.'); }
    return { paths };
  }

  // ---- placeholder opponent: steer at the nearest enemy, mostly full speed ----
  function scriptedOrders(state, side) {
    const mine = state.ships.filter((s) => s.side === side && !s.aground);
    const afloat = state.ships.filter((s) => s.side !== side && !s.aground);
    const enemies = afloat.length ? afloat : state.ships.filter((s) => s.side !== side);
    for (const s of mine) {
      let best = null, bestD = Infinity;
      for (const e of enemies) { const d = Math.hypot(e.x - s.x, e.y - s.y); if (d < bestD) { bestD = d; best = e; } }
      if (!best) continue;
      let h = headingTo(s.x, s.y, best.x, best.y);
      // steer away from the island strips
      if (s.y < 150) h = angleDiff(h, 90) > 0 ? h + 20 : h - 20;
      if (s.y > 550) h = angleDiff(h, 270) > 0 ? h + 20 : h - 20;
      setOrders(state, s.id, { heading: h, speed: bestD < 200 ? 'half' : 'full' });
    }
  }

  global.Rules = {
    MAP, SPEEDS, SPEED_ORDER, SHIP_CLASSES,
    createGame, setOrders, planPath, resolveTurn, scriptedOrders,
    headingTo, normAngle, angleDiff, onLand,
  };
})(typeof window !== 'undefined' ? window : globalThis);
