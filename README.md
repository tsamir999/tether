# Tether

A one-button arcade game. You are a spark orbiting a node: let go, fly, latch on to the next one, and stay above the rising dark.

## Play

Pick a difficulty and press **Play**. Tap, click or press **Space** to let go. **P** or **Esc** pauses, **M** toggles sound.

- Fly into the next ring to latch on.
- Letting go within one turn builds a combo, up to ×5.
- Aim near the centre for a perfect shot (+2), and collect gems on the way (+3).
- Nodes get smaller, further apart and start to drift as you climb. Every mode keeps getting harder for as long as you last.
- Every 10 nodes is a new level.
- Dashed rings break and throw you off if you linger.
- Catch a shield to survive one miss.

| Mode | Rings | Spin | Rising dark | Aim guide |
| --- | --- | --- | --- | --- |
| Chill | wide | gentle | slow | long |
| Normal | medium | brisk | steady | shortens |
| Hard | small | fast | quick | fades out |

Each mode keeps its own best score. Add `?theme=blue` or `?theme=red` to the address to pick a colour.

## Built with

TypeScript, Canvas and the Web Audio API. No runtime dependencies, and no image or audio files for the game itself. About 8 KB gzipped.

- **Fixed 120 Hz physics** with interpolated rendering, so it plays the same on 60 Hz and 120 Hz screens.
- **Pre-rendered glows and background** instead of per-frame shadows and gradients.
- **Nothing redrawn while paused or on a finished run**, to spare the battery.
- **Fixed-size particle and trail buffers**, so drawing allocates almost nothing.
- **Rules kept apart from the screen** (`src/game.ts`), so they run in tests. A bot climbs 150 nodes on 200 different layouts in each mode to check that levels stay beatable.

## Run it

Needs Node 22.18 or newer.

```
npm install
npm run dev
npm test
npm run build
```
