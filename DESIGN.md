# Naval Game — Design Document

**Owner:** Jim Tavares · **Contributors:** Claude, Grok
**Status:** Prototype playable: map, movement, zoom, visibility, radar, gunfire, and the dashboard UI. Last updated 2026-11-30.

> This file is the single source of truth for the game's design. Code follows this document, not the other way round. When a decision changes, update this file in the same commit as the code.

---

## 1. Vision

A web-based, turn-based WWII naval surface battle game — **destroyers and cruisers, Americans vs Japanese** — playable in **30–60 minutes** against the computer (later, another player).

- **Audience:** first-time wargamers, not historical grognards. Easy to learn, tense to play.
- **Tone:** fun first, **semi-realistic**. We don't chase historical accuracy; we build the best game, but it should still *feel* like the Pacific.
- **Not competing** with established historical wargame companies.

## 2. Core decisions (settled)

| Area | Decision |
|---|---|
| Sides | Always Americans vs Japanese |
| Ships | Destroyers, light cruisers, heavy cruisers. **No battleships.** |
| Map | Free movement (no hex grid) |
| Map layout | Sides enter from left and right. Island barriers **always** along top and bottom edges. Optional islands mid-map. |
| Speed | Three speed settings (plus Stop) |
| Turns | Simultaneous: both sides give orders, then all ships move at once |
| Game length | Ends on a **turn-limit play clock** |
| Visibility | **10 settings**, from cloudless day to darkest night |
| Battles | Day **and** night (weather, smoke, radar fire, seaplane spotting) |
| Aircraft | Limited to **seaplanes** for spotting and flares |
| View | Full view of the whole field, with zoom in on specific situations |
| AI opponent | Driven by API calls to Claude or Grok. Jim designs the AI behaviour. |
| Tech | Phaser 3 (v3.90.0, bundled as `phaser.min.js`) for visuals + our own rules module. (boardgame.io considered and dropped — no longer maintained.) |

## 3. Nationality edges

Each side keeps its historical edge, **dulled for balance** — the edge should be felt, not decisive.

| Side | Edge |
|---|---|
| Japanese | Better torpedoes; better gunnery (+10% hit chance, see §7) |
| Americans | Better radar (360-unit radar, radar fire; see §6–7) |

**Balancing the torpedo edge:** mid-map islands players can hide behind. Torpedo superiority is a known balance risk; islands are the primary counter. Exact numbers are tuned in playtesting (see §12).

## 4. Map

- Playing area: 1200 × 700 map units.
- North and south island strips are fixed and impassable. A ship whose path enters land **runs aground** and can no longer move.
- Mid-map islands: optional per scenario. They block movement, eyesight **and radar**. The default scenario has two.
- Map edges (left/right): currently ships stop at the edge. *Open: should leaving the map count as disengaging?*

## 5. Ships and movement

Current prototype values (all tunable):

| Class | Max turn per turn |
|---|---|
| Destroyer (DD) | 75° |
| Light cruiser (CL) | 55° |
| Heavy cruiser (CA) | 45° |

| Speed | Distance per turn |
|---|---|
| Stop | 0 |
| Slow | 40 |
| Half | 80 |
| Full | 120 |

- The player sets a **desired heading** and a **speed**. The ship turns toward that heading as it moves, limited by its max turn, so it travels in an arc.
- The planned path is shown before the turn ends; it turns **red** if it would run aground.

## 6. Visibility and spotting

Settled 2026-11-30.

| Rule | Detail |
|---|---|
| Sighting range | Straight 10-step scale: **600 units** at level 1 (cloudless day, about half the map) down to **60** at level 10 (darkest night). |
| Levels | 1 Cloudless day · 2 Clear day · 3 Hazy day · 4 Overcast day · 5 Dusk · 6 Moonlit night · 7 Half-moon night · 8 Cloudy night · 9 Dark night · 10 Darkest night. Levels 5–10 count as night. |
| Ship size | Cruisers are spotted a bit farther out: heavy cruiser ×1.15, light cruiser ×1.1, destroyer ×1.0. |
| Wake | Faster ships are easier to see: Stop ×0.85, Slow ×0.9, Half ×1.0, Full ×1.2. |
| American radar | Detects ships out to **360 units**, day or night, but only as an **unknown "radar contact"**. Eyes are needed to identify. Radar outranges eyes from Dusk (level 5) onward. Japanese have no radar. |
| Islands | Block eyes and radar completely (line of sight). |
| Lost contacts | When an enemy drops out of sight, a faded marker stays at its **last known position** ("last seen T*n*"). |
| Gun flashes | At night, a ship that fires is revealed to the enemy for that turn. |
| Conditions | Visibility is **fixed per battle**. Set before the first turn ends. Changing conditions (dawn, squalls) come later. |

Display: the selected ship shows its eyesight ring (pale) and radar ring (green). The sea darkens with the visibility level. Enemy ships, names and wakes are shown only when seen by eye.

The placeholder Japanese AI plays by the same rules: it only knows what its own ships can see.

## 7. Gunfire

Settled 2026-11-30.

| Rule | Detail |
|---|---|
| Targeting | Select one of your ships, tap an enemy to make it the target. Tap the same enemy again to cease fire. The target stays set until changed or sunk. No target = hold fire (stay hidden at night). |
| What can be shot | Japanese: only ships they can **see**. Americans: ships they can see, **or radar contacts** at a penalty (radar fire). Needs line of sight (islands block shots). |
| Gun range | Destroyer **250**, light cruiser **300**, heavy cruiser **400**. |
| Salvo | Each ship fires once per turn: destroyer 1 shot, light cruiser 2, heavy cruiser 3. Each hit does 1 damage. |
| Hit chance per shot | 75% at point-blank, falling in a straight line to 25% at max range; then × (1 − 4% per visibility level above 1); × 0.8 if the target is at Full speed; × 0.85 if the firing ship is at Full speed; × 0.6 for radar fire; Japanese × 1.1 (gunnery edge, dulled). Limited to 2–95%. |
| Hit points | Destroyer **3**, light cruiser **5**, heavy cruiser **7**. |
| Damage effects | At half hit points or less, a ship can't make Full speed. At 0 it sinks. |
| Timing | Ships move → spotting → **everyone fires at once** → damage lands. A ship sunk this turn still fires. |
| On screen | Shells, white splashes for misses, orange bursts for hits, a combat report (top left) with each salvo's hits and odds. The selected ship shows its gun-range ring (red) and a dashed line to its target with the hit chance in the bottom bar. |
| End of battle | If one side loses every ship, the battle ends at once with a victory. Otherwise it ends at the turn limit. |

Dice are seeded and stored in the game state, so a battle can be replayed exactly.

## 8. Screen layout and dashboard

Settled 2026-11-30. Goal: keep the map uncluttered. **Nothing is drawn on the map unless the player switches it on.**

- **Layout:** battle map on the left, **dashboard on the right** (HTML panel). The dashboard can be hidden (☰ Dashboard button or **D**) to give the map the full screen. On narrow screens (phones) the dashboard sits under the map.
- **Resolution:** the map renders at the screen's full pixel density (sharp on high-resolution and Retina displays). Ship art is drawn 8× oversize so it stays sharp when zoomed in. Lines and labels keep a constant on-screen size at any zoom.
- **Dashboard sections:**
  - *Battle:* turn counter, visibility (set before turn 1 ends), End Turn.
  - *Selected ship:* hit-point bar, speed buttons (Full greyed out when damaged), **🎯 Target guns** button, Cease fire, current target and hit chance.
  - *Last turn:* the combat report for the turn just played.
  - *My fleet:* every American ship with hit points; click to select.
  - *Enemy sightings:* every known enemy, tagged in sight / radar / last seen.
  - *Display:* on/off switches for every overlay (below), "All off", "Defaults", and whether rings and lines show for the selected ship only or all my ships.
  - *View:* zoom in, zoom out, fit map.
  - *Combat log:* every turn's report (collapsible). *Controls:* help.
- **Overlay switches (default):** Planned course (on), Target lines (off), Eyesight range (off), Radar range (off), Gun range (off), Radar contacts (on), Last known positions (on), Wakes (off), Ship names (on), Hit points (on), Map grid (off), Night darkness (on), Shell animation (on). Choices are remembered in the browser.
- **Targeting is its own mode.** Clicking the map normally steers. Press **🎯 Target guns** (or **T**): a banner appears, every enemy shows the selected ship's hit chance (or "no shot"), and the next click on an enemy or radar contact sets the target. **Esc** cancels.
- **Map clicks:** click one of my ships to select it; click open sea to steer the selected ship.
- **Keyboard:** Enter = end turn · T = target · Esc = cancel · 1–4 = speed · Tab = next ship · F = fit map · D = dashboard · +/− = zoom.

## 9. Turn sequence

1. Both sides give orders (heading, speed; later: fire, torpedoes, smoke).
2. **End Turn** — all ships move simultaneously.
3. Spotting check (both sides) → gunfire (simultaneous) → damage → spotting again (gun flashes). *(Planned)* Torpedo movement and hits.
4. Turn counter advances. Game ends at the turn limit (currently 20).

## 10. Planned systems (in build order)

1. ✅ **Map and movement** — done.
2. ✅ **Zoom and pan** — done (pinch / wheel / buttons, drag to pan, fit-to-view).
3. ✅ **Visibility** — done (see §6).
4. ✅ **Gunfire** — done (see §7).
5. **Torpedoes** — slow objects that travel across the map over several turns; Japanese range/speed edge.
6. **Smoke, weather, seaplanes, flares.**
7. **Scoring and win condition** at the turn limit.
8. **AI opponent** via Claude/Grok API (needs a small backend to hold the API key).
9. Later: human vs human online.

## 11. Code architecture

- `rules.js` — **all game rules**, as plain data and pure functions. No drawing code. The game state is plain JSON so it can be saved, replayed, or sent to an AI opponent.
- `main.js` — the battle map: Phaser drawing, animation and map input. Never contains game rules.
- `ui.js` — the HTML dashboard: controls, display switches, fleet and sighting lists, combat log. Never contains game rules.
- `style.css` — layout and dashboard styling.
- `index.html` — page layout; loads Phaser, then `rules.js`, `ui.js`, `main.js`. Runs by double-clicking; no server needed.
- **Rule:** tunable numbers (speeds, turn rates, ranges, nationality edges) live in one place in `rules.js` so they can be changed between playtests.
- `window.game` exposes the running Phaser game for debugging and automated tests.
- The Japanese side is currently a **placeholder script** (steers at the nearest US ship) for testing only.

## 12. Open questions

- Exact size of each nationality edge (e.g. Japanese torpedoes run ~20% farther rather than double?).
- Scoring: ships sunk, ships surviving, objectives held, or a mix?
- Turn limit length and how many turns a 30–60 minute game needs.
- Shore guns — in or out?
- PT boats and submarines — in or out?
- Leaving the map: disengage, or not allowed?
- Number of ships per side in a standard scenario.
- **Starting lineup balance:** the test scenario is US light cruiser + destroyer vs Japanese heavy cruiser + destroyer. With gunfire in, the heavy cruiser's range and hit points make the Japanese side much stronger. In computer-vs-computer test runs the Japanese won almost every decided battle. Needs an even lineup or a US advantage elsewhere.

## 13. Decision log

| Date | Decision |
|---|---|
| Nov 2026 | Settled on destroyers and cruisers (light and heavy); no battleships |
| Nov 2026 | Dropped historical accuracy in favour of the best game; semi-realistic |
| Nov 2026 | Free movement, three speeds; islands top and bottom; 10 visibility settings |
| Nov 2026 | Phaser + own rules module; boardgame.io dropped |
| 2026-11-29 | Prototype 1 built: map, islands, simultaneous movement |
| 2026-11-29 | Zoom and pan added |
| 2026-11-30 | Repo on GitHub (public) so Grok can review; this document created |
| 2026-11-30 | Visibility rules settled and built (§6); two mid-map islands added to the default scenario; US radar 360 units |
| 2026-11-30 | Gunfire rules settled and built (§7) |
| 2026-11-30 | UI overhaul: right-hand dashboard, every overlay switchable (default off for rings and lines), targeting mode, full-resolution rendering (§8) |

## 14. How we work (Jim, Claude, Grok)

- Jim owns all design decisions.
- Claude and Grok both read this file before suggesting or changing anything.
- Suggestions from either AI come back through Jim; accepted ones are written here.
- Every code change that alters the design updates this file in the same commit.
