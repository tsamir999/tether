import assert from "node:assert/strict";
import { test } from "node:test";
import { createGame, mulberry32, release, step, type Game, type Mode } from "../src/game.ts";

const DT = 1 / 120;

/** Plays a release forward on a copy; true when it would latch onto a higher node. */
function lands(game: Game): boolean {
  const nodes = game.nodes.map((n) => ({ ...n }));
  const current = nodes.find((n) => n.index === game.current.index)!;
  const copy: Game = { ...game, nodes, current, random: mulberry32(0) };
  release(copy);
  while (copy.state === "flight") step(copy, DT);
  return copy.state === "orbit";
}

function autoplay(seed: number, goal: number, mode: Mode = "normal"): Game {
  const game = createGame(mulberry32(seed), mode);
  let open = 0;
  for (let i = 0; i < 120 * 600 && game.state !== "dead" && game.current.index < goal; i++) {
    // Act like a player with 50 ms of slack: only release after the shot has been good that long.
    open = game.state === "orbit" && lands(game) ? open + 1 : 0;
    if (open >= 4) {
      release(game);
      open = 0;
    }
    step(game, DT);
  }
  return game;
}

for (const mode of ["chill", "normal", "hard"] as const) {
  test(`a simple bot climbs 60 nodes on ${mode}, so layouts stay beatable`, () => {
    const failed: string[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const game = autoplay(seed, 60, mode);
      if (game.current.index < 60) failed.push(`seed ${seed} stopped at ${game.current.index}`);
    }
    assert.deepEqual(failed, []);
  });
}

test("flying through a gem collects it once", () => {
  const game = createGame(mulberry32(1));
  const next = game.nodes[1];
  release(game);
  Object.assign(next, { gem: true, gemX: game.x + game.vx * DT, gemY: game.y + game.vy * DT });
  step(game, DT);
  step(game, DT);
  assert.equal(game.gems, 1);
  assert.equal(game.score, 3);
});

test("the same seed and inputs give the same run", () => {
  const a = autoplay(7, 30);
  const b = autoplay(7, 30);
  assert.equal(a.score, b.score);
  assert.equal(a.x, b.x);
});

test("waiting forever before the first tap is safe", () => {
  const game = createGame(mulberry32(1));
  for (let i = 0; i < 120 * 60; i++) step(game, DT);
  assert.equal(game.state, "orbit");
});

test("the void ends a run that stalls after starting", () => {
  const game = createGame(mulberry32(1));
  game.started = true;
  for (let i = 0; i < 120 * 60; i++) step(game, DT);
  assert.equal(game.state, "dead");
});

test("release only works while orbiting", () => {
  const game = createGame(mulberry32(1));
  assert.equal(release(game), true);
  assert.equal(release(game), false);
});
