# best-survival-game-20261130-2200

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/shangenb666/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/shangenb666/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

ASHENVALE is a complete 2D survival game: Rowan the ember-keeper gathers wood, stone and food across 4 biomes, crafts 18 recipes, builds a camp with shelter and walls, and holds off wolf packs through the night — day/night cycle, weather, 12 goals and 12 achievements, all in static files that play offline in a desktop browser.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser.

---

<sub>Entered on [make.fun](https://make.fun/?ref=xt6z1twn&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>

## What's inside

- **4 biomes** — Sunmeadow, Pinewood, Crags and Lakeshore around a central camp clearing, grown from one seed so every run plays the same valley.
- **10 gatherables** — wood, stone, flint, fibre, berries, mushrooms, fish, meat, hide, herbs.
- **18 recipes** — campfire, stone axe, spear, bow, arrows, fishing rod, torch, lantern, shelter, bedroll, wooden/stone walls, snare trap, cooking pot, berry stew, roast meat, bandage, waterskin.
- **5 survival stats** — health, hunger, thirst, stamina and warmth, drained by night, rain and storms, restored by fire, food and shelter.
- **Wolf packs with 5 AI states** — roam, stalk, chase, attack, flee — plus a Dire Wolf alpha from night 2. Rabbits to hunt, snares to check at dawn.
- **12 goals and 12 achievements**, each with a live counter, shown in the bag panel.
- **Day/night cycle** (180 s days), dusk howls, rain and storms, firelight that pushes the dark back.
- **Keyboard + mouse** — WASD to move, click to chop/gather/fight/fish, E to use, Space to dodge-roll, C to craft, I for the bag, P to pause.
- **Synthesised sound** — every effect is made with the Web Audio API; no audio files, no network requests.
- **Deterministic screenshots** — `?shot=day|night|build|bag&seed=1` stages one frozen frame of the real game; see `shots.json`.

## Layout

- `main.ts` — the entrypoint: copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with the vendored make.fun library.
- `game/index.html` — the page, HUD overlays and panels.
- `game/src/rng.js` — seeded random numbers and value noise.
- `game/src/world.js` — the valley: biomes, resource nodes, camp, clock and weather.
- `game/src/entities.js` — Rowan, wolves (state machine) and rabbits.
- `game/src/craft.js` — items, recipes, goals and achievements (data).
- `game/src/render.js` — canvas drawing: ground, creatures, firelight, night, HUD, minimap.
- `game/src/audio.js` — synthesised sound effects.
- `game/src/input.js` — keyboard and mouse state.
- `game/src/main.js` — game state, loop, actions, panels, self-test.
- `game/src/shots.js` — the four staged screenshot scenes.
- `vendor/makefun-game.ts` — the kit's dossier library, copied unchanged.
