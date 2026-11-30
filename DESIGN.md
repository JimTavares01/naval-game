# Naval Game — Design Document

**Owner:** Jim Tavares · **Contributors:** Claude, Grok
**Status:** Prototype 1 playable (map, movement, zoom). Last updated 2026-11-30.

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

**Balancing the torpedo edge:** mid-map islands players can hide behind. Torpedo superiority is a known balance risk; islands are the primary counter. Exact numbers are tuned in playtesting (see §9).

## 4. Map

- Playing area: 1200 × 700 map units.
- North and south island strips are fixed and impassable. A ship whose path enters land **runs aground** and can no longer move.
- Mid-map islands: planned, optional per scenario. They block movement and line of sight.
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

## 6. Turn sequence

1. Both sides give orders (heading, speed; later: fire, torpedoes, smoke).
2. **End Turn** — all ships move simultaneously.
3. *(Planned)* Spotting check → gunfire → torpedo movement and hits → damage.
4. Turn counter advances. Game ends at the turn limit (currently 20).

## 7. Planned systems (in build order)

1. ✅ **Map and movement** — done.
2. ✅ **Zoom and pan** — done (pinch / wheel / buttons, drag to pan, fit-to-view).
3. **Visibility** — the 10 visibility settings as detection ranges; American radar extends range; enemy ships hidden until spotted; islands block sight.
4. **Gunfire** — hit chance based on range and visibility; damage and sinking.
5. **Torpedoes** — slow objects that travel across the map over several turns; Japanese range/speed edge.
6. **Smoke, weather, seaplanes, flares.**
7. **Scoring and win condition** at the turn limit.
8. **AI opponent** via Claude/Grok API (needs a small backend to hold the API key).
9. Later: human vs human online.

## 8. Code architecture

- `rules.js` — **all game rules**, as plain data and pure functions. No drawing code. The game state is plain JSON so it can be saved, replayed, or sent to an AI opponent.
- `main.js` — Phaser drawing and input only. Reads state from `rules.js`; never contains game rules.
- `index.html` — loads Phaser, then the two files above. Runs by double-clicking; no server needed.
- **Rule:** tunable numbers (speeds, turn rates, ranges, nationality edges) live in one place in `rules.js` so they can be changed between playtests.
- The Japanese side is currently a **placeholder script** (steers at the nearest US ship) for testing only.

## 9. Open questions

- Exact size of each nationality edge (e.g. Japanese torpedoes run ~20% farther rather than double?).
- How islands should interact with radar (does radar see past island edges better than eyes?).
- Scoring: ships sunk, ships surviving, objectives held, or a mix?
- Turn limit length and how many turns a 30–60 minute game needs.
- Shore guns — in or out?
- PT boats and submarines — in or out?
- Leaving the map: disengage, or not allowed?
- Number of ships per side in a standard scenario.

## 10. Decision log

| Date | Decision |
|---|---|
| Nov 2026 | Settled on destroyers and cruisers (light and heavy); no battleships |
| Nov 2026 | Dropped historical accuracy in favour of the best game; semi-realistic |
| Nov 2026 | Free movement, three speeds; islands top and bottom; 10 visibility settings |
| Nov 2026 | Phaser + own rules module; boardgame.io dropped |
| 2026-11-29 | Prototype 1 built: map, islands, simultaneous movement |
| 2026-11-29 | Zoom and pan added |
| 2026-11-30 | Repo on GitHub (public) so Grok can review; this document created |

## 11. How we work (Jim, Claude, Grok)

- Jim owns all design decisions.
- Claude and Grok both read this file before suggesting or changing anything.
- Suggestions from either AI come back through Jim; accepted ones are written here.
- Every code change that alters the design updates this file in the same commit.
