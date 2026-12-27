/** Pure game rules: no DOM, no canvas, no clock. Units are world pixels, y grows downward. */

export const WIDTH = 420;
export const ORBIT_RADIUS = 38;
export const FLIGHT_SPEED = 640;
/** Longest a free flight may last before the spark is lost. */
const MAX_FLIGHT = 0.9;
/** How far past the side of the column the spark may drift. */
const SIDE_MARGIN = 30;
const NODE_MARGIN = 62;

export const EVENT_RELEASE = 1;
export const EVENT_LATCH = 2;
export const EVENT_DEATH = 4;

export interface Node {
  index: number;
  x: number;
  y: number;
  /** x on the previous step, for render interpolation. */
  px: number;
  homeX: number;
  /** Horizontal drift; zero for still nodes. */
  swing: number;
  phase: number;
  /** Distance at which the spark latches on. */
  reach: number;
}

export interface Game {
  state: "orbit" | "flight" | "dead";
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  dir: 1 | -1;
  /** Node being orbited, or last left. */
  current: Node;
  nodes: Node[];
  score: number;
  combo: number;
  /** Radians travelled around the current node. */
  swept: number;
  airTime: number;
  time: number;
  voidY: number;
  started: boolean;
  /** EVENT_* bits raised since the caller last cleared them. */
  events: number;
  random: () => number;
}

/** Small seeded generator, so runs can be replayed in tests. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0 at the start, 1 once the game is as hard as it gets. */
export const difficulty = (index: number) => Math.min(1, index / 40);
export const spinSpeed = (index: number) => 2.7 + 0.9 * difficulty(index);

function makeNode(index: number, previous: Node | undefined, random: () => number): Node {
  const d = difficulty(index);
  let x = WIDTH / 2;
  let y = 0;
  let swing = 0;
  if (previous) {
    y = previous.y - (160 + 70 * d + random() * 20);
    if (index > 12 && random() < 0.25 + 0.4 * d) swing = 20 + 35 * d;
    const min = NODE_MARGIN + swing;
    const max = WIDTH - NODE_MARGIN - swing;
    x = min + random() * (max - min);
    // Avoid a near-vertical stack, which plays the same every time.
    if (Math.abs(x - previous.homeX) < 50) {
      x = previous.homeX < WIDTH / 2 ? Math.min(max, previous.homeX + 90) : Math.max(min, previous.homeX - 90);
    }
  }
  const phase = random() * Math.PI * 2;
  return { index, x, y, px: x, homeX: x, swing, phase, reach: 54 - 20 * d };
}

function fillNodes(game: Game) {
  const { nodes, current } = game;
  while (nodes[nodes.length - 1].index < current.index + 8) {
    const last = nodes[nodes.length - 1];
    nodes.push(makeNode(last.index + 1, last, game.random));
  }
  while (nodes[0].index < current.index - 2) nodes.shift();
}

export function createGame(random: () => number = Math.random): Game {
  const first = makeNode(0, undefined, random);
  const x = first.x + ORBIT_RADIUS;
  const game: Game = {
    state: "orbit",
    x, y: first.y, px: x, py: first.y, vx: 0, vy: 0,
    angle: 0, radius: ORBIT_RADIUS, dir: 1,
    current: first, nodes: [first],
    score: 0, combo: 0, swept: 0, airTime: 0, time: 0,
    voidY: 300, started: false, events: 0, random,
  };
  fillNodes(game);
  return game;
}

export function release(game: Game): boolean {
  if (game.state !== "orbit") return false;
  game.vx = -Math.sin(game.angle) * game.dir * FLIGHT_SPEED;
  game.vy = Math.cos(game.angle) * game.dir * FLIGHT_SPEED;
  game.state = "flight";
  game.airTime = 0;
  game.started = true;
  game.events |= EVENT_RELEASE;
  return true;
}

function latch(game: Game, node: Node) {
  const dx = game.x - node.x;
  const dy = game.y - node.y;
  // A release inside the first full turn keeps the combo going.
  game.combo = game.swept < Math.PI * 2 ? Math.min(game.combo + 1, 5) : 1;
  game.score += (node.index - game.current.index) * game.combo;
  game.current = node;
  game.dir = dx * game.vy - dy * game.vx < 0 ? -1 : 1;
  game.angle = Math.atan2(dy, dx);
  game.radius = Math.hypot(dx, dy);
  game.swept = 0;
  game.state = "orbit";
  game.events |= EVENT_LATCH;
  fillNodes(game);
}

function die(game: Game) {
  game.state = "dead";
  game.events |= EVENT_DEATH;
}

export function step(game: Game, dt: number) {
  if (game.state === "dead") return;
  game.time += dt;
  game.px = game.x;
  game.py = game.y;

  for (const node of game.nodes) {
    node.px = node.x;
    if (node.swing) node.x = node.homeX + Math.sin(game.time * 1.4 + node.phase) * node.swing;
  }

  if (game.started) {
    game.voidY -= Math.min(75, 16 + game.current.index * 1.2) * dt;
    // The void never trails far behind, so climbing fast buys limited safety.
    game.voidY = Math.min(game.voidY, game.current.y + 330);
  }

  if (game.state === "orbit") {
    const turn = spinSpeed(game.current.index) * dt;
    game.angle += turn * game.dir;
    game.swept += turn;
    game.radius += (ORBIT_RADIUS - game.radius) * Math.min(1, dt * 10);
    game.x = game.current.x + Math.cos(game.angle) * game.radius;
    game.y = game.current.y + Math.sin(game.angle) * game.radius;
  } else {
    game.airTime += dt;
    game.x += game.vx * dt;
    game.y += game.vy * dt;
    for (const node of game.nodes) {
      if (node.index <= game.current.index) continue;
      const dx = game.x - node.x;
      const dy = game.y - node.y;
      if (dx * dx + dy * dy <= node.reach * node.reach) {
        latch(game, node);
        return;
      }
    }
    if (game.airTime > MAX_FLIGHT || game.x < -SIDE_MARGIN || game.x > WIDTH + SIDE_MARGIN) die(game);
  }

  if (game.y > game.voidY) die(game);
}
