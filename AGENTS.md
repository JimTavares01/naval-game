# Instructions for AI assistants (Claude, Grok, others)

1. Read `DESIGN.md` before suggesting or making any change. It is the source of truth for the game's design.
2. Keep all game rules in `rules.js` (plain data, pure functions). `main.js` is the map (drawing, map input); `ui.js` is the dashboard. Neither contains game rules.
3. If a change alters the design, update `DESIGN.md` in the same commit, including the decision log.
4. Jim owns design decisions. Propose; don't decide.
5. Never commit API keys or other secrets. This repo is public.
