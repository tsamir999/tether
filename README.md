# Tether

A one-button arcade game. You are a spark orbiting a node: let go, fly, latch on to the next one, and stay above the rising dark.

## Play

Tap, click or press **Space** to let go. **M** toggles sound.

- Each node you reach scores points.
- Letting go within one turn builds a combo, up to ×5.
- Nodes get smaller, further apart and start to drift as you climb.

Add `?theme=blue` or `?theme=red` to the address to pick a colour.

## Built with

TypeScript, Canvas and the Web Audio API. No runtime dependencies, and no image or audio files for the game itself. About 7 KB gzipped.

- **Fixed 120 Hz physics** with interpolated rendering, so it plays the same on 60 Hz and 120 Hz screens.
- **Pre-rendered glows and background** instead of per-frame shadows and gradients.
- **Fixed-size particle and trail buffers**, so drawing allocates almost nothing.
- **Rules kept apart from the screen** (`src/game.ts`), so they run in tests. A bot climbs 60 nodes on 200 different layouts to check that levels stay beatable.

## Run it

Needs Node 22.18 or newer.

```
npm install
npm run dev
npm test
npm run build
```
