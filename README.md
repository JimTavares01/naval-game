# Naval Game — Prototype 1: Map & Movement

Destroyer/cruiser surface battle, Americans vs Japanese.

- `rules.js` — all game rules (pure data, no drawing). Later: visibility, gunnery, torpedoes, AI.
- `main.js` — Phaser drawing and input only.
- `index.html` — opens in any browser; no server needed (plain scripts).

How to play: tap a US ship, tap the sea to set its heading, pick a speed, press End Turn. All ships move at once. 20-turn clock.

Design: see [DESIGN.md](DESIGN.md). AI assistants: see [AGENTS.md](AGENTS.md).
