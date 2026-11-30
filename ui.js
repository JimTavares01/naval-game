// ui.js — the HTML dashboard: the fleet picture controls and the weapons screen.
// No game rules here; it reads the game state from rules.js and sends orders
// back through Rules.setOrders.
(function () {
  'use strict';
  const R = window.Rules;
  const App = (window.App = window.App || {});
  App.PLAYER = 'US'; // chosen on the setup screen

  // ---------- fleet picture layers (main switches) and other display options ----------
  const LAYERS = [
    { key: 'vis', label: 'Visual', desc: 'White edge · what any ship can see', key2: 'V', sw: 'background:#2b5a78;border:2px solid #f2f7fb' },
    { key: 'radar', label: 'Radar', desc: 'Green edge · radar cover', key2: 'R', sw: 'background:#0f3a35;border:2px solid #45e09a' },
    { key: 'est', label: 'Estimated tracks', desc: 'Where lost contacts probably are', key2: 'E', sw: 'background:transparent;border:2px dashed #ff8f6b' },
    { key: 'course', label: 'Planned courses', desc: 'Where my ships steer this turn', key2: 'C', sw: 'background:transparent;border:2px solid #ffffff' },
  ];
  const MORE = [
    { key: 'names', label: 'Names and labels', on: true },
    { key: 'hp', label: 'Hit points', on: true },
    { key: 'wakes', label: 'Wakes', on: false },
    { key: 'grid', label: 'Map grid', on: false },
    { key: 'shells', label: 'Shell animation', on: true },
  ];
  const DEFAULTS = { vis: true, radar: true, est: true, course: true };
  for (const m of MORE) DEFAULTS[m.key] = m.on;
  const STORE = 'naval.settings.v3';

  function loadSettings() {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; }
    catch (e) { return { ...DEFAULTS }; }
  }
  function saveSettings() {
    try { localStorage.setItem(STORE, JSON.stringify(App.settings)); } catch (e) { /* storage unavailable */ }
  }

  App.settings = loadSettings();
  App.state = null;     // created when the setup screen's Start is pressed
  App.selectedId = null;
  App.setup = { mission: 'convoy', side: 'US', visibility: 7 };
  App.screen = 'fleet'; // 'fleet' | 'weapons'
  App.busy = false;     // true while a turn is animating
  App.history = [];     // [{turn, lines}] combat log

  App.selected = () => App.state.ships.find((s) => s.id === App.selectedId);

  // ---------- helpers ----------
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  function hpBar(s) {
    const f = s.hp / s.maxHp;
    return `<div class="hpbar ${f <= 0.3 ? 'low' : f <= 0.5 ? 'mid' : ''}"><i style="width:${Math.round(f * 100)}%"></i></div>`;
  }
  function idTag(c) {
    if (c.status === 'lost') return `<span class="tag lost">lost · T${c.turn}</span>`;
    if (c.status === 'radar') return '<span class="tag radar">radar</span>';
    return `<span class="tag visual">${c.ident >= 2 ? 'identified' : c.ident >= 1 ? 'type known' : 'unidentified'}</span>`;
  }

  // ---------- render ----------
  function render() {
    const dash = document.getElementById('dash');
    if (!App.state) { dash.innerHTML = ''; return; }
    const scroll = dash.scrollTop;
    dash.innerHTML = App.screen === 'weapons' ? renderWeapons() : renderFleet();
    dash.scrollTop = App._lastScreen === App.screen ? scroll : 0;
    App._lastScreen = App.screen;
    document.getElementById('app').classList.toggle('weapons', App.screen === 'weapons');
    const banner = document.getElementById('modeBanner');
    banner.hidden = App.screen !== 'weapons';
    const ship = App.selected();
    banner.textContent = ship ? `Weapons · ${ship.name} · click an enemy to target · Esc to return` : 'Weapons';
  }

  function renderFleet() {
    const st = App.state, ship = App.selected(), S = App.settings;
    const canAct = !App.busy && !st.over;
    let html = '';

    // Battle and mission
    const M = R.MISSIONS[st.mission], me = App.PLAYER, foe = me === 'US' ? 'IJN' : 'US';
    const sideName = (x) => (x === 'US' ? 'American' : 'Japanese');
    html += `<section class="card"><h2>${esc(M.name)} · playing ${sideName(me)}</h2>`;
    if (st.over) {
      const res = st.winner === 'draw' ? 'Draw' : st.winner === me ? 'Victory' : 'Defeat';
      html += `<div class="banner"><b class="big">${res}</b><br><span class="small">${sideName(me)} ${st.score[me]} · ${sideName(foe)} ${st.score[foe]}</span>
        <div class="row"><button class="grow" data-act="newBattle">New battle</button></div></div>`;
    }
    html += `<div class="row spread"><span class="big">Turn ${Math.min(st.turn, st.turnLimit)} <span class="muted small">of ${st.turnLimit}</span></span>
        <span class="small muted">${esc(R.VISIBILITY[st.visibility].name)}</span></div>
      <p class="small" style="margin:6px 0 0">${esc(M.brief[me])}</p>
      <div class="score"><div><span class="small muted">You</span><b>${st.score[me]}</b></div><div><span class="small muted">Enemy</span><b>${st.score[foe]}</b></div></div>`;
    const obj = R.objectiveShips(st);
    if (obj.length) {
      const through = obj.filter((s) => s.exited).length, sunk = obj.filter((s) => s.sunk).length, left = obj.length - through - sunk;
      const who = obj[0].side === me ? 'Your' : 'Enemy';
      const what = obj[0].cls === 'AP' ? 'transports' : 'ships';
      html += `<div class="row small"><span class="muted">${who} ${what}:</span> ${through} through · ${sunk} sunk · ${left} at sea</div>`;
    }
    html += `<div class="row" style="margin-top:10px"><button class="primary" data-act="endTurn" ${canAct ? '' : 'disabled'}>${App.busy ? 'Resolving…' : 'End Turn ▶'}</button></div>
      </section>`;

    // Layers
    const noRadar = !R.RADAR[App.PLAYER];
    html += `<section class="card"><h2>Fleet picture · switch any combination</h2>${LAYERS.map((l) => `
      <button class="layer ${S[l.key] && !(l.key === 'radar' && noRadar) ? 'on' : ''}" data-act="layer" data-v="${l.key}" aria-pressed="${S[l.key] ? 'true' : 'false'}" ${l.key === 'radar' && noRadar ? 'disabled title="Japanese ships have no radar"' : ''}>
        <span class="knob"></span><span class="layer-txt"><span class="layer-name"><span class="swatch" style="${l.sw}"></span>${esc(l.label)}</span>
        <span class="small">${esc(l.desc)}</span></span><kbd>${l.key2}</kbd></button>`).join('')}</section>`;

    // Selected ship: steering
    if (ship && R.inPlay(ship)) {
      const cls = R.SHIP_CLASSES[ship.cls], max = R.maxSpeed(ship);
      html += `<section class="card"><h2>Selected ship · click the map to steer</h2>
        <div class="row spread"><b>${esc(ship.name)}</b><span class="muted small">${esc(cls.name)}</span></div>
        <div class="row"><span class="small">${ship.hp}/${ship.maxHp} HP</span>${hpBar(ship)}</div>
        ${ship.aground ? '<div class="row small" style="color:#ff9a7a">Aground — cannot move</div>' : ''}
        <div class="row"><div class="seg">${R.SPEED_ORDER.map((sp) => {
          const allowed = R.SPEEDS[sp] <= R.SPEEDS[max] && !ship.aground;
          return `<button data-act="speed" data-v="${sp}" class="${ship.orders.speed === sp ? 'on' : ''}" ${allowed && canAct ? '' : 'disabled'}>${cap(sp)}</button>`;
        }).join('')}</div></div>
        <div class="row small muted">Max turn ${cls.maxTurn}° per turn · keys 1–4 set speed</div>
        ${ship.cls === 'AP' ? '' : `<div class="row"><button class="grow smoke ${ship.orders.smoke ? 'on' : ''}" data-act="smoke" aria-pressed="${ship.orders.smoke}" ${canAct && (ship.smokeLeft > 0 || ship.orders.smoke) ? '' : 'disabled'}>
          ${ship.orders.smoke ? 'Laying smoke this turn' : 'Lay smoke this turn'} · ${ship.smokeLeft} left <kbd>S</kbd></button></div>
          <div class="row small muted">Smoke hides you from eyes (not radar) for ${R.SMOKE_TURNS} turns.</div>`}
      </section>`;
    }

    // My ships
    html += `<section class="card"><h2>My ships</h2>${st.ships.filter((s) => s.side === App.PLAYER).map((s) => `
      <div class="shiprow ${s.id === App.selectedId ? 'sel' : ''} ${!R.inPlay(s) ? 'sunk' : ''}">
        <button class="ship" data-act="select" data-v="${s.id}" ${!R.inPlay(s) ? 'disabled' : ''}>
          <span>${esc(s.name)}</span><span class="small muted">${s.exited ? 'got through' : s.sunk ? 'sunk' : s.aground ? 'aground' : `${s.hp}/${s.maxHp} · ${cap(s.orders.speed)}`}</span>${hpBar(s)}
        </button>
        <button class="weap" data-act="weapons" data-v="${s.id}" ${!R.inPlay(s) || !canAct || !R.GUNS[s.cls].range ? 'disabled' : ''}>${R.GUNS[s.cls].range ? 'Weapons' : 'Unarmed'}</button>
      </div>`).join('')}
      <div class="row"><button class="grow weapbig" data-act="weapons" ${canAct ? '' : 'disabled'}>Open weapons screen <kbd>W</kbd></button></div>
    </section>`;

    // Enemy contacts
    const contacts = Object.entries(st.contacts[App.PLAYER]);
    html += `<section class="card"><h2>Enemy contacts</h2>`;
    html += contacts.length ? contacts.map(([id, c]) => {
      const e = R.estimate(st, App.PLAYER, id);
      const extra = e && e.course !== null ? ` <span class="muted small">est. ${String(e.course).padStart(3, '0')}° ${e.speed}</span>` : '';
      return `<div class="contact"><span>${esc(R.contactName(st, App.PLAYER, id))}${extra}</span>${idTag(c)}</div>`;
    }).join('') : `<p class="small muted" style="margin:0">No enemy ships detected.</p>`;
    html += `<p class="small muted" style="margin:6px 0 0">Ships are identified in stages as range closes: unidentified → type → name.</p></section>`;

    // Last turn
    const last = App.history[App.history.length - 1];
    html += `<section class="card"><h2>Last turn${last ? ` (turn ${last.turn})` : ''}</h2>`;
    html += last && last.lines.length ? reportList(last.lines) : `<p class="small muted" style="margin:0">No shots fired yet.</p>`;
    html += `</section>`;

    // More display options + view
    const z = App.scene ? App.scene.userZoom : 1;
    html += `<section class="card"><details ${App.moreOpen ? 'open' : ''} id="moreDetails"><summary>More display options</summary>
      <div class="toggles">${MORE.map((t) => `<label class="sw"><input type="checkbox" data-toggle="${t.key}" ${S[t.key] ? 'checked' : ''}>${esc(t.label)}</label>`).join('')}</div>
      <div class="row"><button class="grow" data-act="defaults">Reset display</button></div></details>
      <div class="row"><button data-act="zoomOut" aria-label="Zoom out">−</button><button class="grow" data-act="fit">Fit map · ${z.toFixed(1)}×</button><button data-act="zoomIn" aria-label="Zoom in">+</button></div>
    </section>`;

    // Combat log + help
    html += `<section class="card"><details ${App.logOpen ? 'open' : ''} id="logDetails"><summary>Combat log</summary><div class="log">${
      App.history.length ? App.history.slice().reverse().map((h) => `<h3>Turn ${h.turn}</h3>${reportList(h.lines)}`).join('') : '<p class="small muted">Empty.</p>'
    }</div></details></section>`;
    html += `<section class="card"><details><summary>Controls</summary><ul class="help">
      <li><b>Steer:</b> select a ship, click the sea where it should head. Set speed with the buttons or 1–4.</li>
      <li><b>Fight:</b> open the weapons screen (W) to choose targets.</li>
      <li><b>Layers:</b> V visual · R radar · E estimates · C courses.</li>
      <li><b>Keys:</b> Enter = end turn · Tab = next ship · F = fit · D = dashboard · +/− = zoom.</li></ul></details></section>`;
    return html;
  }

  function renderWeapons() {
    const st = App.state, ship = App.selected();
    const canAct = !App.busy && !st.over;
    const mine = st.ships.filter((s) => s.side === App.PLAYER && R.GUNS[s.cls].range);
    let html = `<div class="weap-head"><h2 class="weap-title">Weapons</h2><button data-act="fleet">Back <kbd>Esc</kbd></button></div>`;
    html += `<div class="tabs" role="tablist">${mine.map((s) => `<button role="tab" aria-selected="${s.id === App.selectedId}" class="${s.id === App.selectedId ? 'on' : ''}" data-act="select" data-v="${s.id}" ${!R.inPlay(s) ? 'disabled' : ''}>${esc(s.name.replace('USS ', ''))}</button>`).join('')}</div>`;
    if (!ship || !R.inPlay(ship)) return html + `<p class="muted">No ship selected.</p>`;
    const g = R.GUNS[ship.cls];

    // Guns
    const rows = Object.entries(st.contacts[App.PLAYER]).filter(([, c]) => c.status !== 'lost').map(([id, c]) => {
      const t = st.ships.find((x) => x.id === id);
      const sol = R.fireSolution(st, ship, id);
      const d = Math.round(Math.hypot(t.x - ship.x, t.y - ship.y));
      const isT = ship.orders.target === id;
      const btn = isT ? `<button class="targeted" aria-pressed="true" data-act="cease">Targeted</button>`
        : sol ? `<button data-act="target" data-v="${id}" ${canAct ? '' : 'disabled'}>Target</button>` : `<button disabled>No shot</button>`;
      return `<tr><td><span>${esc(R.contactName(st, App.PLAYER, id))}</span><br><span class="small muted">${c.status === 'radar' ? 'radar only' : esc(R.contactDetail(st, App.PLAYER, id))}</span></td>
        <td class="num">${d}</td><td class="num hit">${sol ? Math.round(R.hitChance(st, ship, sol) * 100) + '%' : d > g.range ? 'out of range' : 'blocked'}</td><td class="act">${btn}</td></tr>`;
    }).join('');
    const tgt = ship.orders.target && st.ships.find((x) => x.id === ship.orders.target);
    html += `<section class="card"><div class="row spread"><h2 class="sec">Guns</h2><span class="small muted">range ${g.range} · ${g.shots} shot${g.shots > 1 ? 's' : ''} per turn</span></div>
      ${rows ? `<table class="wtable"><thead><tr><th>Contact</th><th class="num">Range</th><th class="num">Hit</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="small muted">No enemy ships seen or on radar.</p>'}
      <div class="row spread" style="margin-top:8px"><span class="small muted">${tgt ? `Will fire at ${esc(R.contactName(st, App.PLAYER, tgt.id))} when the turn ends.` : 'Holding fire. At night, firing gives your position away.'}</span>
      <button data-act="cease" ${tgt && canAct ? '' : 'disabled'}>Hold fire</button></div>
      <p class="small muted" style="margin:6px 0 0">You can also click an enemy on the map to target it. ${App.PLAYER === 'US' ? 'You may fire at radar contacts, at a penalty.' : 'Japanese ships can only fire at what they can see.'}</p></section>`;

    // Torpedoes (rules not designed yet)
    html += `<section class="card"><div class="row spread"><h2 class="sec">Torpedoes</h2><span class="small muted">${ship.cls === 'DD' ? 'design pending' : 'none'}</span></div>
      ${ship.cls === 'DD' ? `<div class="row small"><span class="muted" style="width:60px">Spread</span><div class="seg3"><button disabled>Narrow</button><button disabled class="on">Medium</button><button disabled>Wide</button></div></div>
      <div class="row"><button class="grow" disabled>Launch torpedoes · comes with the torpedo rules</button></div>` : '<p class="small muted" style="margin:0">This ship carries no torpedo tubes.</p>'}</section>`;

    html += `<div class="row"><button class="primary" data-act="fleet">Done · back to the fleet picture</button></div>`;
    return html;
  }

  function reportList(lines) {
    return `<ul class="report">${lines.map((l) => {
      const cls = /SUNK/.test(l) ? 'sunk' : / [1-9]\/\d hits/.test(l) ? 'hit' : '';
      return `<li class="${cls}">${esc(l)}</li>`;
    }).join('')}</ul>`;
  }

  // ---------- actions ----------
  function changed() { render(); if (App.scene) App.scene.refresh(); }

  function act(name, v) {
    const ship = App.selected(), st = App.state;
    switch (name) {
      case 'endTurn': if (!App.busy && !st.over && App.scene) { App.screen = 'fleet'; App.scene.endTurn(); } break;
      case 'smoke': if (ship) { R.setOrders(st, ship.id, { smoke: !ship.orders.smoke }); changed(); } break;
      case 'newBattle': location.reload(); break;
      case 'speed': if (ship) { R.setOrders(st, ship.id, { speed: v }); changed(); } break;
      case 'layer': App.settings[v] = !App.settings[v]; saveSettings(); changed(); break;
      case 'weapons': if (v) App.selectedId = v; App.screen = 'weapons'; changed(); break;
      case 'fleet': App.screen = 'fleet'; changed(); break;
      case 'target': if (ship) { R.setOrders(st, ship.id, { target: v }); changed(); } break;
      case 'cease': if (ship) { R.setOrders(st, ship.id, { target: null }); changed(); } break;
      case 'select': App.selectedId = v; changed(); break;
      case 'zoomIn': App.scene && App.scene.zoomBy(1.5); break;
      case 'zoomOut': App.scene && App.scene.zoomBy(1 / 1.5); break;
      case 'fit': App.scene && App.scene.fitView(); break;
      case 'defaults': App.settings = { ...DEFAULTS }; saveSettings(); changed(); break;
    }
  }
  App.act = act;
  App.render = render;
  App.changed = changed;
  App.nextShip = function () {
    const mine = App.state.ships.filter((s) => s.side === App.PLAYER && R.inPlay(s));
    if (!mine.length) return;
    const i = mine.findIndex((s) => s.id === App.selectedId);
    App.selectedId = mine[(i + 1) % mine.length].id;
    changed();
  };

  // ---------- setup screen: mission, side and conditions, locked for the battle ----------
  function renderSetup() {
    const el = document.getElementById('setup'), S = App.setup;
    const missions = Object.entries(R.MISSIONS).map(([key, m]) => `
      <button class="mcard ${S.mission === key ? 'on' : ''}" data-setup="mission" data-v="${key}" ${m.available ? '' : 'disabled'} aria-pressed="${S.mission === key}">
        <b>${esc(m.name)}</b><span class="small">${esc(m.summary)}</span>${m.available ? '' : '<span class="soon">coming</span>'}</button>`).join('');
    const sides = [['US', 'Americans', 'Radar, radar-directed fire.'], ['IJN', 'Japanese', 'Better gunnery. No radar.']].map(([k, n, d]) => `
      <button class="mcard ${S.side === k ? 'on' : ''}" data-setup="side" data-v="${k}" aria-pressed="${S.side === k}"><b>${n}</b><span class="small">${d}</span></button>`).join('');
    const m = R.MISSIONS[S.mission];
    el.innerHTML = `<div class="setup-box" role="dialog" aria-modal="true" aria-labelledby="setupTitle">
      <h1 id="setupTitle">New battle</h1>
      <h2>Mission</h2><div class="mgrid">${missions}</div>
      <h2>Side</h2><div class="mgrid two">${sides}</div>
      <h2><label for="setVis">Conditions</label></h2>
      <select id="setVis">${R.VISIBILITY.slice(1).map((v, i) => `<option value="${i + 1}" ${S.visibility === i + 1 ? 'selected' : ''}>${i + 1}/10 · ${esc(v.name)}</option>`).join('')}</select>
      <p class="small muted">${esc(m.brief ? m.brief[S.side] : '')} ${m.turnLimit ? `The battle lasts up to ${m.turnLimit} turns.` : ''} These settings are locked once the battle starts.</p>
      <button class="primary" data-setup="start">Start battle</button></div>`;
  }
  function startBattle() {
    const S = App.setup;
    App.PLAYER = S.side;
    App.state = R.createGame({ mission: S.mission, visibility: S.visibility, seed: Date.now() });
    const mine = App.state.ships.filter((s) => s.side === App.PLAYER);
    App.selectedId = (mine.find((s) => s.cls !== 'AP') || mine[0]).id;
    document.getElementById('setup').hidden = true;
    render();
    App.startGame();
  }
  function wireSetup() {
    const el = document.getElementById('setup');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-setup]');
      if (!b || b.disabled) return;
      if (b.dataset.setup === 'start') { startBattle(); return; }
      App.setup[b.dataset.setup] = b.dataset.v;
      renderSetup();
    });
    el.addEventListener('change', (e) => { if (e.target.id === 'setVis') App.setup.visibility = +e.target.value; });
    renderSetup();
  }

  // ---------- wiring ----------
  function wire() {
    const dash = document.getElementById('dash');
    dash.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (b && !b.disabled) act(b.dataset.act, b.dataset.v);
    });
    dash.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.toggle) { App.settings[t.dataset.toggle] = t.checked; saveSettings(); changed(); }

    });
    dash.addEventListener('toggle', (e) => {
      if (e.target.id === 'logDetails') App.logOpen = e.target.open;
      if (e.target.id === 'moreDetails') App.moreOpen = e.target.open;
    }, true);

    const app = document.getElementById('app');
    const toggleDash = () => { app.classList.toggle('dash-hidden'); };
    document.getElementById('dashToggle').addEventListener('click', toggleDash);

    document.addEventListener('keydown', (e) => {
      if (!App.state) return;
      if (e.target.closest && e.target.closest('select, input')) return;
      const k = e.key;
      if (k === 'Enter') { if (e.target.closest && e.target.closest('button')) return; e.preventDefault(); act('endTurn'); }
      else if (k === 'Escape') act('fleet');
      else if (k === 's' || k === 'S') act('smoke');
      else if (k === 'w' || k === 'W') act(App.screen === 'weapons' ? 'fleet' : 'weapons');
      else if (k === 'v' || k === 'V') act('layer', 'vis');
      else if (k === 'r' || k === 'R') act('layer', 'radar');
      else if (k === 'e' || k === 'E') act('layer', 'est');
      else if (k === 'c' || k === 'C') act('layer', 'course');
      else if (k >= '1' && k <= '4') { const sp = R.SPEED_ORDER[+k - 1]; const s = App.selected(); if (s && R.SPEEDS[sp] <= R.SPEEDS[R.maxSpeed(s)]) act('speed', sp); }
      else if (k === 'Tab') { e.preventDefault(); App.nextShip(); }
      else if (k === 'f' || k === 'F') act('fit');
      else if (k === 'd' || k === 'D') toggleDash();
      else if (k === '+' || k === '=') act('zoomIn');
      else if (k === '-') act('zoomOut');
    });
  }

  const boot = () => { wire(); wireSetup(); render(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
