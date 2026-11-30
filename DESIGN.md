# Naval Game — Design Document

**Owner:** Jim Tavares · **Contributors:** Claude, Grok
**Status:** Prototype playable: map, movement, zoom, visibility and radar. Last updated 2026-11-30.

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
| Japanese | Better torpedoes; probably better gunnery |
| Americans | Better radar |

**Balancing the torpedo edge:** mid-map islands players can hide behind. Torpedo superiority is a known balance risk; islands are the primary counter. Exact numbers are tuned in playtesting (see §10).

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
| Gun flashes | At night, a ship that fires is revealed for that turn. (Wired in; takes effect when gunfire is added.) |
| Conditions | Visibility is **fixed per battle**. Set before the first turn ends. Changing conditions (dawn, squalls) come later. |

Display: the selected ship shows its eyesight ring (pale) and radar ring (green). The sea darkens with the visibility level. Enemy ships, names and wakes are shown only when seen by eye.

The placeholder Japanese AI plays by the same rules: it only knows what its own ships can see.

## 7. Turn sequence

1. Both sides give orders (heading, speed; later: fire, torpedoes, smoke).
2. **End Turn** — all ships move simultaneously.
3. Spotting check (both sides). *(Planned)* Gunfire → torpedo movement and hits → damage.
4. Turn counter advances. Game ends at the turn limit (currently 20).

## 8. Planned systems (in build order)

1. ✅ **Map and movement** — done.
2. ✅ **Zoom and pan** — done (pinch / wheel / buttons, drag to pan, fit-to-view).
3. ✅ **Visibility** — done (see §6).
4. **Gunfire** — hit chance based on range and visibility; damage and sinking.
5. **Torpedoes** — slow objects that travel across the map over several turns; Japanese range/speed edge.
6. **Smoke, weather, seaplanes, flares.**
7. **Scoring and win condition** at the turn limit.
8. **AI opponent** via Claude/Grok API (needs a small backend to hold the API key).
9. Later: human vs human online.

## 9. Code architecture

- `rules.js` — **all game rules**, as plain data and pure functions. No drawing code. The game state is plain JSON so it can be saved, replayed, or sent to an AI opponent.
- `main.js` — Phaser drawing and input only. Reads state from `rules.js`; never contains game rules.
- `index.html` — loads Phaser, then the two files above. Runs by double-clicking; no server needed.
- **Rule:** tunable numbers (speeds, turn rates, ranges, nationality edges) live in one place in `rules.js` so they can be changed between playtests.
- The Japanese side is currently a **placeholder script** (steers at the nearest US ship) for testing only.

## 10. Open questions

- Exact size of each nationality edge (e.g. Japanese torpedoes run ~20% farther rather than double?).
- Scoring: ships sunk, ships surviving, objectives held, or a mix?
- Turn limit length and how many turns a 30–60 minute game needs.
- Shore guns — in or out?
- PT boats and submarines — in or out?
- Leaving the map: disengage, or not allowed?
- Number of ships per side in a standard scenario.

## 11. Decision log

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

## 12. How we work (Jim, Claude, Grok)

- Jim owns all design decisions.
- Claude and Grok both read this file before suggesting or changing anything.
- Suggestions from either AI come back through Jim; accepted ones are written here.
- Every code change that alters the design updates this file in the same commit.
