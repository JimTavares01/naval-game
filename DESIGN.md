# Naval Game — Design Document

**Owner:** Jim Tavares · **Contributors:** Claude, Grok
**Status:** Prototype playable: setup screen, two missions (convoy run, intercept) with scoring, either side, CIC fleet picture, weapons screen, gunfire, smoke. Last updated 2026-11-30.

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
| Sides | Always Americans vs Japanese. The player chooses which side to play; the computer plays the other. |
| Ships | Destroyers, light cruisers, heavy cruisers, plus unarmed **transports** in convoy missions. **No battleships.** |
| Map | Free movement (no hex grid) |
| Map layout | Sides enter from left and right. Island barriers **always** along top and bottom edges. Optional islands mid-map. |
| Speed | Three speed settings (plus Stop) |
| Turns | Simultaneous: both sides give orders, then all ships move at once |
| Game length | Ends on a **turn-limit play clock** (per mission: 30–36 turns), or earlier once the mission is decided |
| Goals | Every battle is a **mission** with different goals for each side and **victory points** (§9) |
| Setup | A **setup screen** before turn 1 picks mission, side and visibility; all three are locked for the battle |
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
| Americans | Better radar (800-unit radar, radar fire; see §6–7) |

**Balancing the torpedo edge:** mid-map islands players can hide behind. Torpedo superiority is a known balance risk; islands are the primary counter. Exact numbers are tuned in playtesting (see §13).

## 4. Map

- Playing area: **2400 × 1400** map units (doubled on 2026-11-30 so there is time to maneuver and fire at long range before ships close).
- North and south island strips are fixed and impassable. A ship whose path enters land **runs aground** and can no longer move.
- **Four mid-map islands** create several passages. They block movement, eyesight **and radar**.
- Map edges: ships stop at the edge, except where a mission's **exit line** lets a side leave and score (§9).

## 5. Ships and movement

Current prototype values (all tunable):

| Class | Max turn per turn |
|---|---|
| Destroyer (DD) | 75° |
| Light cruiser (CL) | 55° |
| Heavy cruiser (CA) | 45° |
| Transport (AP) | 35° · top speed Half |

| Speed | Distance per turn |
|---|---|
| Stop | 0 |
| Slow | 30 |
| Half | 60 |
| Full | 90 |

Speeds were cut by a quarter on 2026-11-30 (from 40/80/120) while sensor and gun ranges grew, so the gap between first contact and close-range fighting lasts several turns.

- The player sets a **desired heading** and a **speed**. The ship turns toward that heading as it moves, limited by its max turn, so it travels in an arc.
- The planned path is shown before the turn ends; it turns **red** if it would run aground.

## 6. Visibility and spotting

Settled 2026-11-30.

| Rule | Detail |
|---|---|
| Sighting range | Straight 10-step scale: **1000 units** at level 1 (cloudless day) down to **100** at level 10 (darkest night). |
| Levels | 1 Cloudless day · 2 Clear day · 3 Hazy day · 4 Overcast day · 5 Dusk · 6 Moonlit night · 7 Half-moon night · 8 Cloudy night · 9 Dark night · 10 Darkest night. Levels 5–10 count as night. |
| Ship size | Bigger ships are spotted farther out: heavy cruiser and transport ×1.15, light cruiser ×1.1, destroyer ×1.0. |
| Wake | Faster ships are easier to see: Stop ×0.85, Slow ×0.9, Half ×1.0, Full ×1.2. |
| American radar | Detects ships out to **800 units**, day or night, but only as an **unknown "radar contact"**. Eyes are needed to identify. Radar outranges eyes from Dusk (level 5) onward. Japanese have no radar. |
| Islands | Block eyes and radar completely (line of sight). |
| Smoke | Blocks **eyes only**, not radar (§9). |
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
| Gun range | Destroyer **300**, light cruiser **400**, heavy cruiser **500**. Transports are unarmed. |
| Salvo | Each ship fires once per turn: destroyer 1 shot, light cruiser 2, heavy cruiser 3. Each hit does 1 damage. |
| Hit chance per shot | **90%** at point-blank, falling in a straight line to **30%** at max range; then × (1 − 3% per visibility level above 1); × 0.85 if the target is at Full speed; × 0.9 if the firing ship is at Full speed; × 0.65 for radar fire; Japanese × 1.1 (gunnery edge, dulled). Limited to 2–95%. (Raised on 2026-11-30: close-range fire was too inaccurate.) |
| Hit points | Destroyer **3**, light cruiser **5**, heavy cruiser **7**, transport **4**. |
| Damage effects | At half hit points or less, a ship can't make Full speed. At 0 it sinks. |
| Timing | Ships move → spotting → **everyone fires at once** → damage lands. A ship sunk this turn still fires. |
| On screen | Shells, white splashes for misses, orange bursts for hits. The dashboard's *Last turn* card and the combat log list each salvo's hits and odds. Gun ranges, target lines and hit chances appear only on the weapons screen. |
| End of battle | See §9: by victory points when the mission is decided, one side has no ships left, or the clock runs out. |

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

**Setup screen.** Shown before every battle: **Mission** (convoy run and intercept playable; bombardment raid, breakout, hold the strait and rescue shown as "coming"), **Side** (Americans or Japanese), **Conditions** (visibility 1–10), and the mission briefing. **Start battle** locks all three. After the battle, **New battle** returns here.

**Mission card** (top of the dashboard): mission and side, turn and clock, conditions, your objective, **score (you vs enemy)**, and the objective ships' tally (through · sunk · at sea). At the end it shows Victory, Defeat or Draw.

**Smoke** is ordered from the Selected ship card ("Lay smoke this turn · N left", key **S**). Smoke clouds are drawn on the map in grey and cast their own blind shadows in the Visual layer.

**Japanese side.** The Radar layer is greyed out (no radar); the weapons screen only offers targets in sight.

**Crowding.** At low zoom only the selected ship of my own fleet carries a name and speed label; zoom in past 1.8× to label all of them. The mission's exit line and zone are drawn in green with "your goal" or "enemy goal".

**Rendering.** Full screen pixel density; ship art drawn 8× oversize and shown 1.5× life size so ships read on the bigger map; lines and labels keep a constant on-screen size at any zoom; coverage layers drawn at 1 pixel per map unit.

**Keyboard.** Enter = end turn · W = weapons screen · Esc = back · S = smoke · V / R / E / C = layers · 1–4 = speed · Tab = next ship · F = fit map · D = dashboard · +/− = zoom.

## 9. Missions, scoring and smoke

Settled 2026-11-30.

**Missions.** Chosen on the setup screen. Each gives the two sides different goals.

| Mission | Status | Americans | Japanese | Clock |
|---|---|---|---|---|
| **Convoy run** | Playable | Escort 3 transports (with Helena, Fletcher, O'Bannon) from the west to the **eastern anchorage** (east of x 2100). | Raid with Chokai, Yudachi, Murasame; sink the transports. Their start position varies (north, centre or south passage). | 36 turns |
| **Intercept** | Playable | Stop the force with San Francisco, Helena, Fletcher, O'Bannon. | Get Chokai, Sendai, Yudachi and Murasame across the **escape line** (west of x 100). Their start lane varies. | 30 turns |
| Bombardment raid | Coming | Shell a target on an island for several turns, then escape. | | |
| Breakout | Coming | A damaged force must escape past a stronger hunter. | | |
| Hold the strait | Coming | Control the water between two islands at the end. | | |
| Rescue | Coming | Reach a point, stop to pick up survivors, get out. | | |

**Victory points.** Sinking: transport 3, destroyer 1, light cruiser 2, heavy cruiser 3 (to the side that sinks it). Getting through the exit line: transport 3, destroyer 2, light cruiser 3, heavy cruiser 4 (to the side whose ship gets through; the ship leaves the map). The battle ends when every objective ship is through or sunk, when one side has no ships left, or when the clock runs out. **Higher score wins**; equal is a draw.

**Smoke.** Each warship can lay smoke **3 times per battle**. Order it before ending the turn; the ship leaves a trail of smoke along that turn's path. Smoke **blocks eyesight, not radar**, so radar contacts and American radar fire still work through it. Each cloud lasts **3 turns** and spreads as it thins. A ship inside or behind smoke cannot be seen by eye.

**Computer opponent** (placeholder until the Claude/Grok AI). Plays its mission role using only what its own side knows: escort (transports steam east, warships screen between the convoy and the nearest threat), raider (hunts transports, sweeps the convoy route), runner (runs for the escape line, swinging away from nearby hunters), hunter (closes on contacts or estimates, otherwise guards the passages). It targets transports first, then the best odds, and lays smoke when damaged with an enemy close.

**Balance check** (computer vs computer, 60 games each, 2026-11-30): convoy run is close to even by day and at night; intercept favours the Americans by day (radar plus long sight) and the Japanese at night. First shots come 2–5 turns after first contact.

## 10. Turn sequence

1. Both sides give orders (heading, speed, target, smoke; later: torpedoes).
2. **End Turn** — all ships move simultaneously; smoke is laid along the path.
3. Ships across their exit line leave the map and score.
4. Spotting check (both sides) → gunfire (simultaneous) → damage → spotting again (gun flashes). *(Planned)* Torpedo movement and hits.
5. Turn counter advances. The battle ends as in §9.

## 11. Planned systems (in build order)

1. ✅ **Map and movement** — done.
2. ✅ **Zoom and pan** — done (pinch / wheel / buttons, drag to pan, fit-to-view).
3. ✅ **Visibility** — done (see §6).
4. ✅ **Gunfire** — done (see §7).
5. **Torpedoes** — slow objects that travel across the map over several turns; Japanese range/speed edge.
6. ✅ **Smoke** — done (§9). **Weather, seaplanes, flares** — later.
7. ✅ **Missions and scoring** — convoy run and intercept done (§9); four more missions to come.
8. **AI opponent** via Claude/Grok API (needs a small backend to hold the API key).
9. Later: human vs human online.

## 12. Code architecture

- `rules.js` — **all game rules**, as plain data and pure functions. No drawing code. The game state is plain JSON so it can be saved, replayed, or sent to an AI opponent.
- `main.js` — the battle map: Phaser drawing (including the coverage layers), animation and map input. Never contains game rules.
- `ui.js` — the HTML dashboard: fleet picture controls and the weapons screen. Never contains game rules.
- `style.css` — layout and dashboard styling.
- `index.html` — page layout; loads Phaser, then `rules.js`, `ui.js`, `main.js`. Runs by double-clicking; no server needed.
- **Rule:** tunable numbers (speeds, turn rates, ranges, nationality edges) live in one place in `rules.js` so they can be changed between playtests.
- `window.game` exposes the running Phaser game for debugging and automated tests.
- The computer side is a **placeholder script** that plays its mission role (§9) until the Claude/Grok AI is built.

## 13. Open questions

- Exact size of each nationality edge (e.g. Japanese torpedoes run ~20% farther rather than double?).
- Do 30–36 turn clocks fit a 30–60 minute game? Check in playtesting.
- Shore guns — in or out?
- PT boats and submarines — in or out?
- Number of ships per side in a standard scenario.
- **Identification ranges** (75% for type, 50% for name) are first guesses; tune in playtesting.
- **Communications delay** between ships as a difficulty setting (today the shared picture is instant).
- **Estimates inside the seen area:** an estimate can project into water my ships can see; the enemy is plainly not there, which tells the player it turned. Keep, or clip estimates to blind water?
- **Look:** style A (dark CIC) is built. Style B (plotting table, paper and grease pencil) exists only as a mockup.
- **Mission balance:** intercept swings with day/night (see §9 balance check). Tune lineups or victory points per mission after playtesting.
- **Ship collisions:** ships can pass through each other.
- **Order and details of the four remaining missions.**

## 14. Decision log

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
| 2026-11-30 | Jim's playtest feedback: too fast, too inaccurate up close, not fun without a goal. Map doubled, speeds cut, ranges lengthened, hit chances raised; setup screen; missions with victory points (convoy run, intercept); play either side; smoke screens (§4–§9) |
| 2026-12-10 | New companion idea: military-history YouTube videos, each paired with a short interactive (§16). Jim makes and narrates the videos himself |

## 15. How we work (Jim, Claude, Grok)

- Jim owns all design decisions.
- Claude and Grok both read this file before suggesting or changing anything.
- Suggestions from either AI come back through Jim; accepted ones are written here.
- Every code change that alters the design updates this file in the same commit.

## 16. Companion idea: videos + interactives (brainstorm, 2026-12-10)

**Concept.** Military-history YouTube videos, each paired with a short participatory **interactive** shown during the video and playable by viewers afterwards. The interactives are **demonstrations, not full games**: a two-minute head-to-head that makes one difference in weapons or systems obvious by letting the viewer feel it.

- Jim makes the videos himself and prefers to **narrate them himself** (AI voices are the fallback).
- Fits Jim's core skill: demystifying things.
- Side benefit: a duel that teaches one lesson doesn't have to be "fun" the way the full naval game does.
- **Balance rule for the series:** show where the Japanese had the edge too (Long Lance torpedo, Type 89 "knee mortar"), so it feels fair, not flag-waving.

### Episode / interactive ideas (unordered, none decided)

| # | Topic | Interactive sketch | Notes |
|---|---|---|---|
| 1 | US vs Japanese destroyer | Ship-on-ship duel | Reuses naval-game rules |
| 2 | Zero vs Hellcat | Fighter duel | |
| 3 | Radar vs visual sighting | Same engagement, two sensor pictures | |
| 4 | Carrier **Combat Information Center** (1943–44) vs Japanese equivalent, Marianas | Player is fighter director: same raid, once with a radar plot, once with scout reports only | Turkey Shoot was won in the CIC |
| 5 | Submarines on the surface at night with radar vs merchant ships | Two runs of the same attack: 1942 Mark 14 torpedoes vs fixed 1944 torpedoes | Same tactics, very different results |
| 6 | Infantry firepower | Squad duel: M1 Garand squad vs Arisaka squad | Jim's list: flamethrower, BAR, Browning .30 and .50, Tommy gun, bazooka. Garand is the biggest gap. Japanese edge: knee mortar |
| 7 | **Proximity fuse** vs time-fused AA shells | Same incoming plane; show impact fuse, time fuse and proximity fuse side by side | Effectiveness figure needs sourcing before publishing: commonly cited ~3–5x vs time fuse; much larger vs impact fuse. Jim's view: 50–100x — check |
| 8 | Self-sealing fuel tanks vs none | Survival as the score | Pairs with #9 |
| 9 | Armored cockpits / armor plate vs unarmored | Survival as the score | The Zero story: range and agility bought by skipping armor; lost pilots were the scarce resource |
| 10 | PT boats: hype vs reality | "The PT boat Hollywood sold you" vs "the one that worked" (night barge-buster) | Jim believes the hype exceeded the effectiveness |
| 11 | Island hopping: air bases, plane ranges, how far ships get overnight before sunrise discovery | Map with air-cover circles and a sunrise clock | Guadalcanal / Tokyo Express down the Slot |
| 12 | MacArthur's New Guinea north coast | Same mechanic as #11: each jump limited by fighter range; Hollandia leap | Ties to Bismarck Sea |
| 13 | **Skip bombing** (Bismarck Sea) | Pick altitude, speed and release point; bomb skips into the hull or over the ship | Add B-25 strafer gunships |

### Open questions

- Format: video first, or interactive first?
- Tech: build interactives with the same Phaser + `rules.js` approach, one small page per episode?
- Where they live: YouTube links to a site with the interactives (Speed of Movement or a separate site)?
- Which episode first? Candidates with the clearest "aha": #7 proximity fuse, #5 submarine torpedoes, #13 skip bombing.
