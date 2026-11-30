# Naval Game — Design Document

**Owner:** Jim Tavares · **Contributors:** Claude, Grok
**Status:** Prototype playable: map, movement, zoom, visibility, radar, gunfire, the CIC fleet picture and the weapons screen. Last updated 2026-11-30.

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
| Display model | A **Combat Information Center fleet picture**: land and water are always known; everything about the enemy comes only from what my ships can see or hold on radar, shared instantly across my fleet (§8). |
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
| Shared picture | All my ships pool what they detect instantly (perfect communications, for now). A ship is detected if **any** of my ships can see it or hold it on radar. |
| Identification | Contacts are identified in stages. **Radar:** always "unidentified". **By eye:** beyond 75% of eyesight range = "unidentified ship"; within 75% = **type** (cruiser or destroyer); within 50% = **name** (e.g. Chokai, heavy cruiser). The best level is kept while the contact is tracked without a break; a contact found again after being lost starts over. |
| Tracking | Each contact keeps its last 8 sightings (position and turn). |
| Lost contacts | When an enemy drops out of sight and off radar, a marker stays at its **last known position** ("last seen T*n*"). |
| Estimated position | For a lost contact, dead reckoning from its last two sightings: course and speed are projected forward one step per turn since it was lost (up to 8 turns), drawn as a dashed track ending in an **uncertainty circle** that grows each turn (20 units per turn plus 40% of its speed per turn). Shown as "Est. 030° · Half". The estimate can be wrong: the enemy may have turned. |
| Gun flashes | At night, a ship that fires is revealed to the enemy for that turn. |
| Conditions | Visibility is **fixed per battle**. Set before the first turn ends. Changing conditions (dawn, squalls) come later. |

Display: see §8. Coverage is drawn for a reference destroyer at half speed; a bigger or faster ship can be spotted slightly beyond the drawn edge.

The placeholder Japanese AI plays by the same rules: it only knows what its own ships can see.

## 7. Gunfire

Settled 2026-11-30.

| Rule | Detail |
|---|---|
| Targeting | On the **weapons screen** (§8): pick a ship, then Target a contact in the guns table or click it on the map. Hold fire clears it. The target stays set until changed or sunk. No target = hold fire (stay hidden at night). |
| What can be shot | Japanese: only ships they can **see**. Americans: ships they can see, **or radar contacts** at a penalty (radar fire). Needs line of sight (islands block shots). |
| Gun range | Destroyer **250**, light cruiser **300**, heavy cruiser **400**. |
| Salvo | Each ship fires once per turn: destroyer 1 shot, light cruiser 2, heavy cruiser 3. Each hit does 1 damage. |
| Hit chance per shot | 75% at point-blank, falling in a straight line to 25% at max range; then × (1 − 4% per visibility level above 1); × 0.8 if the target is at Full speed; × 0.85 if the firing ship is at Full speed; × 0.6 for radar fire; Japanese × 1.1 (gunnery edge, dulled). Limited to 2–95%. |
| Hit points | Destroyer **3**, light cruiser **5**, heavy cruiser **7**. |
| Damage effects | At half hit points or less, a ship can't make Full speed. At 0 it sinks. |
| Timing | Ships move → spotting → **everyone fires at once** → damage lands. A ship sunk this turn still fires. |
| On screen | Shells, white splashes for misses, orange bursts for hits. The dashboard's *Last turn* card and the combat log list each salvo's hits and odds. Gun ranges, target lines and hit chances appear only on the weapons screen. |
| End of battle | If one side loses every ship, the battle ends at once with a victory. Otherwise it ends at the turn limit. |

Dice are seeded and stored in the game state, so a battle can be replayed exactly.

## 8. Screen layout: fleet picture and weapons screen

Settled 2026-11-30, from the CIC mockups (design canvas "Naval Game — CIC display mockups", style A). Goal: the main screen shows **where everything is**; anything about **shooting** lives on its own screen.

**Fleet picture (main screen).** Map on the left, dashboard on the right (hide with ☰ or **D**; under the map on phones). Four layers, each switched on or off independently and overlaid in any combination:

| Layer | Key | What it draws |
|---|---|---|
| **Visual** | V | Everything outside what my fleet can see is shaded dark, including the **shadow behind each island**. The seen area has a **white edge**. |
| **Radar** | R | Everything outside radar cover is shaded, with its own island shadows. Radar cover has a light green tint and a **green edge**. With both on: inside white = seen; between white and green = radar only; dark = blind. |
| **Estimated tracks** | E | For lost contacts: sighting history, dashed projected course, growing uncertainty circle, "Est. course · speed". |
| **Planned courses** | C | Each of my ships' path for this turn, with its speed; red if it would run aground. |

Land is always shown. Enemy ships, radar blips and last-known markers are always shown whatever the switches say: the switches control shading and estimates, not what you know. Unidentified ships are drawn as a plain grey silhouette; type and name appear as they are identified.

Dashboard (fleet picture): Battle (turn, visibility, End Turn) · the four layer switches · Selected ship (speed buttons; click the map to steer) · My ships (each with a **Weapons** button) and **Open weapons screen** (W) · Enemy contacts with their identification tag (identified / type known / unidentified / radar / lost) and estimates · Last turn report · More display options (names and labels, hit points, wakes, map grid, shell animation) and zoom · Combat log · Controls.

**Weapons screen.** Opened with **W** or a Weapons button; **Esc** returns. The dashboard widens into the weapons panel and the map switches to weapons view (planned courses hidden):
- Ship tabs.
- **Guns:** every enemy that is seen or on radar, with range, hit chance per shot (or "out of range" / "blocked"), and Target / Targeted / No shot; Hold fire. Enemies can also be targeted by clicking them on the map.
- **Torpedoes:** placeholder for destroyers until the torpedo rules are designed; cruisers show "no torpedo tubes".
- On the map: the selected ship's **gun range** (red), dashed **target lines**, and each contact's **hit chance**. None of these appear on the fleet picture.

**Rendering.** Full screen pixel density; ship art drawn 8× oversize; lines and labels keep a constant on-screen size at any zoom; coverage layers drawn at 2 pixels per map unit.

**Keyboard.** Enter = end turn · W = weapons screen · Esc = back · V / R / E / C = layers · 1–4 = speed · Tab = next ship · F = fit map · D = dashboard · +/− = zoom.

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
- `main.js` — the battle map: Phaser drawing (including the coverage layers), animation and map input. Never contains game rules.
- `ui.js` — the HTML dashboard: fleet picture controls and the weapons screen. Never contains game rules.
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
- **Identification ranges** (75% for type, 50% for name) are first guesses; tune in playtesting.
- **Communications delay** between ships as a difficulty setting (today the shared picture is instant).
- **Estimates inside the seen area:** an estimate can project into water my ships can see; the enemy is plainly not there, which tells the player it turned. Keep, or clip estimates to blind water?
- **Look:** style A (dark CIC) is built. Style B (plotting table, paper and grease pencil) exists only as a mockup.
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
| 2026-11-30 | UI overhaul: right-hand dashboard, every overlay switchable (default off for rings and lines), targeting mode, full-resolution rendering |
| 2026-11-30 | Rethink: CIC fleet picture with visual / radar / estimate / course layers and island shadows; weapons moved to their own screen; identification in stages (unidentified → type → name); dead-reckoning estimates for lost contacts (§6, §8) |

## 14. How we work (Jim, Claude, Grok)

- Jim owns all design decisions.
- Claude and Grok both read this file before suggesting or changing anything.
- Suggestions from either AI come back through Jim; accepted ones are written here.
- Every code change that alters the design updates this file in the same commit.
