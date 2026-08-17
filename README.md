# Arc Foundry

Arc Foundry is an electro-industrial browser tower-defense game built around a scrap press, waypoint-based mazing, quality climbing, and combination towers. Every rock you place is both a roll and a wall: you keep exactly one new tower per build phase and the rest harden into inert blockers that reshape the route.

## Install

```bash
npm ci
```

## Development

```bash
npm run dev
```

Vite serves the game locally. The fixed stage is `1280x720` and scales to fit the browser window.

## Production Build

```bash
npm run build
```

The static site is written to `dist/` and is safe to serve from any base path because the build uses relative asset URLs.

## Asset Production

The committed files under `assets/` are the shipped sprites, animation frames, particle systems, and audio. They are generated once during authoring by:

```bash
node scripts/generate-assets.mjs
```

That script is not part of `npm run build`; it only exists to regenerate the committed source assets if needed.

## Controls

- `B`: arm the scrap press and place a rock
- `K`: keep the selected candidate and start the wave
- `C`: combine the selected structure
- `G`: downgrade the selected candidate one tier and start the wave
- `U`: upgrade the selected combo, or upgrade quality when no combo is selected
- `T`: cycle targeting on the selected firing tower
- `X`, `Delete`, `Backspace`: dismantle during the build phase
- `F`: cycle game speed (`1x`, `2x`, `4x`, `8x`)
- `Space`: in-place pause during live waves
- `M`: mute
- `V`: toggle the combo recipe overlay
- `L`: toggle the damage leaderboard
- `` ` ``: toggle the debug overlay
- `Esc`: cancel a held rock, clear selection, or open the pause menu

## Automation

The game exposes `window.__foundry` for deterministic automation, manual stepping, panel/menu/status control discovery, and scripted scenarios. The debug overlay mirrors the same live state on screen.
