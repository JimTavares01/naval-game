// ui.js — the HTML dashboard (right-hand panel). No game rules here; it reads
// the game state from rules.js and sends orders back through Rules.setOrders.
(function () {
  'use strict';
  const R = window.Rules;
  const App = (window.App = window.App || {});
  const PLAYER = 'US';
  App.PLAYER = PLAYER;

  // ---------- display toggles (every overlay can be switched on/off) ----------
  const TOGGLES = [
    { key: 'course', label: 'Planned course', color: '#ffffff', on: true },
    { key: 'targets', label: 'Target lines', color: '#ff5a4a', on: false },
    { key: 'eye', label: 'Eyesight range', color: '#f1e6c8', on: false },
    { key: 'radar', label: 'Radar range', color: '#6fe0a8', on: false },
    { key: 'guns', label: 'Gun range', color: '#ff7a5c', on: false },
    { key: 'contacts', label: 'Radar contacts', color: '#6fe0a8', on: true },
    { key: 'lastKnown', label: 'Last known', color: '#b59a94', on: true },
    { key: 'wakes', label: 'Wakes', color: '#d8e8f5', on: false },
    { key: 'names', label: 'Ship names', color: '#d7e6f3', on: true },
    { key: 'hp', label: 'Hit points', color: '#e0b84a', on: true },
    { key: 'grid', label: 'Map grid', color: '#4b6f91', on: false },
    { key: 'tint', label: 'Night darkness', color: '#02060c', on: true },
    { key: 'shells', label: 'Shell animation', color: '#ffe08a', on: true },
  ];
  const DEFAULTS = Object.fromEntries(TOGGLES.map((t) => [t.key, t.on]));
  DEFAULTS.scopeAll = false; // rings/course/target lines: selected ship only, or all my ships

  function loadSettings() {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('naval.settings') || '{}') }; }
    catch (e) { return { ...DEFAULTS }; }
  }
  function saveSettings() {
    try { localStorage.setItem('naval.settings', JSON.stringify(App.settings)); } catch (e) { /* storage unavailable */ }
  }

  App.settings = loadSettings();
  App.state = R.createGame(6);
  App.selectedId = 'us1';
  App.mode = 'steer'; // 'steer' | 'target'
  App.busy = false;   // true while a turn is animating
  App.history = [];   // [{turn, lines}] combat log

  App.selected = () => App.state.ships.find((s) => s.id === App.selectedId);

  // ---------- helpers ----------
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function hpBar(s) {
    const f = s.hp / s.maxHp;
    return `<div class="hpbar ${f <= 0.3 ? 'low' : f <= 0.5 ? 'mid' : ''}"><i style="width:${Math.round(f * 100)}%"></i></div>`;
  }
  function targetInfo(ship) {
    const st = App.state;
    if (!ship || !ship.orders.target) return { name: 'None — holding fire', odds: '' };
    const tgt = st.ships.find((x) => x.id === ship.orders.target);
    const c = tgt && st.contacts[PLAYER][tgt.id];
    const name = !tgt ? 'None' : c && c.status === 'radar' ? 'Radar contact' : tgt.name;
    const sol = tgt && R.fireSolution(st, ship, tgt.id);
    return { name, odds: sol ? `${Math.round(R.hitChance(st, ship, sol) * 100)}% per shot` : 'No shot (out of range or sight)' };
  }

  // ---------- render ----------
  function render() {
    const st = App.state, ship = App.selected(), S = App.settings;
    const dash = document.getElementById('dash');
    const scroll = dash.scrollTop;
    const vis = R.VISIBILITY[st.visibility];
    const canAct = !App.busy && !st.over;

    let html = '';

    // Battle
    html += `<section class="card"><h2>Battle</h2>`;
    if (st.over) {
      const who = st.winner === 'US' ? 'American victory' : st.winner === 'IJN' ? 'Japanese victory' : 'Battle over — time ran out';
      html += `<div class="banner"><b>${who}</b><br><span class="small">Reload the page to play again.</span></div>`;
    }
    html += `<div class="row spread"><span class="big">Turn ${Math.min(st.turn, st.turnLimit)} <span class="muted small">of ${st.turnLimit}</span></span></div>`;
    html += `<div class="row"><label class="grow small muted" for="visSel">Visibility${st.turn === 1 ? ' (set before turn 1 ends)' : ''}</label></div>
      <div class="row"><select id="visSel" ${st.turn !== 1 || App.busy ? 'disabled' : ''}>${R.VISIBILITY.slice(1).map((v, i) =>
        `<option value="${i + 1}" ${st.visibility === i + 1 ? 'selected' : ''}>${i + 1}/10 · ${esc(v.name)}</option>`).join('')}</select></div>`;
    html += `<div class="row" style="margin-top:10px"><button class="primary" data-act="endTurn" ${canAct ? '' : 'disabled'}>${App.busy ? 'Resolving…' : 'End Turn ▶'}</button></div>`;
    html += `</section>`;

    // Selected ship
    if (ship && !ship.sunk) {
      const cls = R.SHIP_CLASSES[ship.cls], g = R.GUNS[ship.cls], max = R.maxSpeed(ship), t = targetInfo(ship);
      html += `<section class="card"><h2>Selected ship</h2>
        <div class="row spread"><b>${esc(ship.name)}</b><span class="muted small">${esc(cls.name)}</span></div>
        <div class="row"><span class="small">${ship.hp}/${ship.maxHp} HP</span>${hpBar(ship)}</div>
        ${ship.aground ? '<div class="row small" style="color:#ff9a7a">Aground — cannot move</div>' : ''}
        <div class="row small muted" style="margin-top:9px">Speed</div>
        <div class="row"><div class="seg">${R.SPEED_ORDER.map((sp) => {
          const allowed = R.SPEEDS[sp] <= R.SPEEDS[max] && !ship.aground;
          return `<button data-act="speed" data-v="${sp}" class="${ship.orders.speed === sp ? 'on' : ''}" ${allowed && canAct ? '' : 'disabled'}>${sp[0].toUpperCase() + sp.slice(1)}</button>`;
        }).join('')}</div></div>
        <div class="row small muted" style="margin-top:9px">Guns · range ${g.range} · ${g.shots} shot${g.shots > 1 ? 's' : ''} per turn</div>
        <div class="row"><button class="grow danger ${App.mode === 'target' ? 'on' : ''}" data-act="targetMode" ${canAct ? '' : 'disabled'} title="T">🎯 ${App.mode === 'target' ? 'Choosing target…' : 'Target guns'}</button>
          <button data-act="cease" ${canAct && ship.orders.target ? '' : 'disabled'}>Cease fire</button></div>
        <div class="row small"><span class="muted">Target:</span><span class="grow">${esc(t.name)}</span></div>
        ${t.odds ? `<div class="row small muted">${esc(t.odds)}</div>` : ''}
        <div class="row small muted" style="margin-top:6px">Click the map to steer · max turn ${cls.maxTurn}°</div>
      </section>`;
    }

    // Last turn
    const last = App.history[App.history.length - 1];
    html += `<section class="card"><h2>Last turn${last ? ` (turn ${last.turn})` : ''}</h2>`;
    html += last && last.lines.length ? reportList(last.lines) : `<p class="small muted" style="margin:0">No shots fired yet.</p>`;
    html += `</section>`;

    // Fleet
    html += `<section class="card"><h2>My fleet</h2>${st.ships.filter((s) => s.side === PLAYER).map((s) => `
      <button class="ship ${s.id === App.selectedId ? 'sel' : ''} ${s.sunk ? 'sunk' : ''}" data-act="select" data-v="${s.id}" ${s.sunk ? 'disabled' : ''}>
        <span>${esc(s.name)}</span><span class="small muted">${s.sunk ? 'sunk' : s.aground ? 'aground' : `${s.hp}/${s.maxHp}`}</span>${hpBar(s)}
      </button>`).join('')}
      <div class="row small muted" style="margin-top:6px">Tab selects the next ship</div></section>`;

    // Enemy sightings
    const contacts = Object.entries(st.contacts[PLAYER]);
    html += `<section class="card"><h2>Enemy sightings</h2>`;
    html += contacts.length ? contacts.map(([id, c]) => {
      const e = st.ships.find((x) => x.id === id);
      const name = c.status === 'visual' ? `${e.name} <span class="muted small">${R.SHIP_CLASSES[e.cls].name}</span>` : c.status === 'radar' ? 'Unknown ship' : 'Lost contact';
      const tag = c.status === 'visual' ? 'in sight' : c.status === 'radar' ? 'radar' : `last seen T${c.turn}`;
      return `<div class="contact"><span>${name}</span><span class="tag ${c.status}">${tag}</span></div>`;
    }).join('') : `<p class="small muted" style="margin:0">No enemy ships sighted.</p>`;
    html += `</section>`;

    // Display toggles
    html += `<section class="card"><h2>Display</h2><div class="toggles">${TOGGLES.map((t) => `
      <label class="sw"><input type="checkbox" data-toggle="${t.key}" ${S[t.key] ? 'checked' : ''}>
      <span class="sw-dot" style="background:${t.color}"></span>${esc(t.label)}</label>`).join('')}</div>
      <div class="row" style="margin-top:8px"><label class="small muted" for="scopeSel" style="white-space:nowrap">Rings &amp; lines for</label>
        <select id="scopeSel"><option value="sel" ${S.scopeAll ? '' : 'selected'}>Selected ship</option><option value="all" ${S.scopeAll ? 'selected' : ''}>All my ships</option></select></div>
      <div class="row"><button class="grow" data-act="allOff">All off</button><button class="grow" data-act="defaults">Defaults</button></div>
    </section>`;

    // View
    const z = App.scene ? App.scene.userZoom : 1;
    html += `<section class="card"><h2>View</h2><div class="row">
      <button data-act="zoomOut" title="−">−</button><button class="grow" data-act="fit" title="F">Fit map · ${z.toFixed(1)}×</button><button data-act="zoomIn" title="+">+</button>
      </div><div class="row small muted">Scroll or pinch to zoom · drag to pan</div></section>`;

    // Combat log
    html += `<section class="card"><details ${App.logOpen ? 'open' : ''} id="logDetails"><summary>Combat log</summary><div class="log">${
      App.history.length ? App.history.slice().reverse().map((h) => `<h3>Turn ${h.turn}</h3>${reportList(h.lines)}`).join('') : '<p class="small muted">Empty.</p>'
    }</div></details></section>`;

    // Help
    html += `<section class="card"><details><summary>Controls</summary><ul class="help">
      <li><b>Steer:</b> select a ship, click the sea where you want it to head.</li>
      <li><b>Target:</b> press 🎯 Target guns (or T), then click an enemy or radar contact.</li>
      <li><b>Keys:</b> Enter = end turn · T = target · Esc = cancel · 1–4 = speed · Tab = next ship · F = fit · D = dashboard.</li>
      <li>All circles and lines are off until you switch them on under <b>Display</b>.</li></ul></details></section>`;

    dash.innerHTML = html;
    dash.scrollTop = scroll;

    document.getElementById('modeBanner').hidden = App.mode !== 'target';
    document.getElementById('map').classList.toggle('targeting', App.mode === 'target');
  }

  function reportList(lines) {
    return `<ul class="report">${lines.map((l) => {
      const cls = /SUNK/.test(l) ? 'sunk' : / [1-9]\/\d hits/.test(l) ? 'hit' : '';
      return `<li class="${cls}">${esc(l)}</li>`;
    }).join('')}</ul>`;
  }

  // ---------- actions ----------
  function changed() { render(); if (App.scene) App.scene.refresh(); }

  function setMode(m) { App.mode = m; changed(); }

  function act(name, v) {
    const ship = App.selected(), st = App.state;
    switch (name) {
      case 'endTurn': if (!App.busy && !st.over && App.scene) { App.mode = 'steer'; App.scene.endTurn(); } break;
      case 'speed': if (ship) { R.setOrders(st, ship.id, { speed: v }); changed(); } break;
      case 'targetMode': setMode(App.mode === 'target' ? 'steer' : 'target'); break;
      case 'cease': if (ship) { R.setOrders(st, ship.id, { target: null }); changed(); } break;
      case 'select': App.selectedId = v; App.mode = 'steer'; changed(); break;
      case 'zoomIn': App.scene && App.scene.zoomBy(1.5); break;
      case 'zoomOut': App.scene && App.scene.zoomBy(1 / 1.5); break;
      case 'fit': App.scene && App.scene.fitView(); break;
      case 'allOff': for (const t of TOGGLES) App.settings[t.key] = false; saveSettings(); changed(); break;
      case 'defaults': App.settings = { ...DEFAULTS }; saveSettings(); changed(); break;
    }
  }
  App.act = act;
  App.render = render;
  App.changed = changed;
  App.setMode = setMode;
  App.nextShip = function () {
    const mine = App.state.ships.filter((s) => s.side === PLAYER && !s.sunk);
    if (!mine.length) return;
    const i = mine.findIndex((s) => s.id === App.selectedId);
    App.selectedId = mine[(i + 1) % mine.length].id;
    changed();
  };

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
      else if (t.id === 'visSel') { R.setVisibility(App.state, +t.value); changed(); }
      else if (t.id === 'scopeSel') { App.settings.scopeAll = t.value === 'all'; saveSettings(); changed(); }
    });
    dash.addEventListener('toggle', (e) => { if (e.target.id === 'logDetails') App.logOpen = e.target.open; }, true);

    const app = document.getElementById('app');
    const toggleDash = () => { app.classList.toggle('dash-hidden'); };
    document.getElementById('dashToggle').addEventListener('click', toggleDash);

    document.addEventListener('keydown', (e) => {
      if (e.target.closest && e.target.closest('select, input')) return;
      const k = e.key;
      if (k === 'Enter') { if (e.target.closest && e.target.closest('button')) return; e.preventDefault(); act('endTurn'); }
      else if (k === 't' || k === 'T') act('targetMode');
      else if (k === 'Escape') setMode('steer');
      else if (k >= '1' && k <= '4') { const sp = R.SPEED_ORDER[+k - 1]; const s = App.selected(); if (s && R.SPEEDS[sp] <= R.SPEEDS[R.maxSpeed(s)]) act('speed', sp); }
      else if (k === 'Tab') { e.preventDefault(); App.nextShip(); }
      else if (k === 'f' || k === 'F') act('fit');
      else if (k === 'd' || k === 'D') toggleDash();
      else if (k === '+' || k === '=') act('zoomIn');
      else if (k === '-') act('zoomOut');
    });
  }

  document.addEventListener('DOMContentLoaded', () => { wire(); render(); });
  if (document.readyState !== 'loading') { wire(); render(); }
})();
