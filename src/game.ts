/** Pure game rules: no DOM, no canvas, no clock. Units are world pixels, y grows downward. */

export const WIDTH = 420;
export const ORBIT_RADIUS = 38;
export const FLIGHT_SPEED = 640;
/** Longest a free flight may last before the spark is lost. */
const MAX_FLIGHT = 0.9;
/** How far past the side of the column the spark may drift. */
const SIDE_MARGIN = 30;
const NODE_MARGIN = 62;
/** Widest sideways jump; longer shots leave too little time to aim. */
const MAX_SHIFT = 180;

export const EVENT_RELEASE = 1;
export const EVENT_LATCH = 2;
export const EVENT_DEATH = 4;
export const EVENT_GEM = 8;
export const EVENT_LEVEL = 16;
export const EVENT_SHIELD = 32;
export const EVENT_SAVED = 64;
export const EVENT_BREAK = 128;

export const NODES_PER_LEVEL = 10;
export const levelOf = (index: number) => Math.floor(index / NODES_PER_LEVEL) + 1;
/** Breaking nodes and shields only appear once the basics are familiar. */
const FRAGILE_FROM = 15;
const SHIELD_FROM = 8;

const PICKUP_REACH = 20;
export const GEM_POINTS = 3;
export const PERFECT_POINTS = 2;
/** A shot aimed this close to a node's centre counts as perfect. */
const PERFECT_AIM = 9;

/**
 * Each triple is [at the start, at node 40, the limit approached for ever after],
 * so a run keeps getting harder however long it lasts.
 */
export const MODES = {
  chill: { reach: [62, 46, 35], spin: [2.3, 3, 3.6], gap: [150, 205, 230], voidSpeed: [9, 45, 80], driftFrom: 30, guide: [8, 6], breakTurns: 3 },
  normal: { reach: [54, 34, 29], spin: [2.7, 3.6, 4.3], gap: [160, 230, 255], voidSpeed: [16, 75, 110], driftFrom: 12, guide: [8, 3], breakTurns: 2.5 },
  hard: { reach: [46, 30, 27], spin: [3.1, 4, 4.6], gap: [175, 240, 260], voidSpeed: [24, 95, 125], driftFrom: 5, guide: [5, 0], breakTurns: 2.25 },
} as const;
export type Mode = keyof typeof MODES;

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
  /** How fast a drifting node swings. */
  rate: number;
  /** Throws the spark off if it lingers. */
  fragile: boolean;
  /** Something to collect on the way to this node. */
  pickup: "gem" | "shield" | null;
  pickupX: number;
  pickupY: number;
}

export interface Game {
  mode: Mode;
  /** Whether the shot in flight was aimed at a node's centre. */
  perfect: boolean;
  gems: number;
  /** One spare life, held until a miss or the dark uses it. */
  shield: boolean;
  bestCombo: number;
  /** Points from the latest latch, for the on-screen popup. */
  gained: number;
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

/** 0 at the start, 1 at node 40. */
export const difficulty = (index: number) => Math.min(1, index / 40);
/** 0 until node 40, then creeps towards 1 without ever stopping. */
export const overtime = (index: number) => {
  const past = Math.max(0, index - 40);
  return past / (past + 60);
};
const ramp = ([from, to, limit]: readonly [number, number, number], index: number) =>
  from + (to - from) * difficulty(index) + (limit - to) * overtime(index);
export const spinSpeed = (mode: Mode, index: number) => ramp(MODES[mode].spin, index);
export const voidSpeed = (mode: Mode, index: number) => ramp(MODES[mode].voidSpeed, index);
export const reachOf = (mode: Mode, index: number) => ramp(MODES[mode].reach, index);

function makeNode(mode: Mode, index: number, previous: Node | undefined, random: () => number): Node {
  const rules = MODES[mode];
  const d = difficulty(index);
  const e = overtime(index);
  let x = WIDTH / 2;
  let y = 0;
  let swing = 0;
  if (previous) {
    y = previous.y - (ramp(rules.gap, index) + random() * 20);
    if (index > rules.driftFrom && random() < 0.25 + 0.4 * d + 0.25 * e) swing = 20 + 35 * d + 10 * e;
    const min = NODE_MARGIN + swing;
    const max = WIDTH - NODE_MARGIN - swing;
    x = min + random() * (max - min);
    // Avoid a near-vertical stack, which plays the same every time.
    if (Math.abs(x - previous.homeX) < 50) {
      x = previous.homeX < WIDTH / 2 ? Math.min(max, previous.homeX + 90) : Math.max(min, previous.homeX - 90);
    }
    x = Math.min(previous.homeX + MAX_SHIFT, Math.max(previous.homeX - MAX_SHIFT, x));
  }
  const node: Node = {
    index, x, y, px: x, homeX: x, swing,
    rate: 1.4 + 0.6 * e,
    phase: random() * Math.PI * 2,
    reach: reachOf(mode, index),
    fragile: index > FRAGILE_FROM && random() < 0.1 + 0.15 * d + 0.2 * e,
    pickup: null, pickupX: 0, pickupY: 0,
  };
  if (previous && index > 2) {
    const roll = random();
    if (index > SHIELD_FROM && roll < 0.06) node.pickup = "shield";
    else if (roll < 0.34) node.pickup = "gem";
    // Off the straight line between nodes, so collecting it takes a bolder shot.
    const side = random() < 0.5 ? -34 : 34;
    node.pickupX = Math.min(WIDTH - 30, Math.max(30, (previous.homeX + x) / 2 + side));
    node.pickupY = (previous.y + y) / 2;
  }
  return node;
}

function fillNodes(game: Game) {
  const { nodes, current } = game;
  while (nodes[nodes.length - 1].index < current.index + 8) {
    const last = nodes[nodes.length - 1];
    nodes.push(makeNode(game.mode, last.index + 1, last, game.random));
  }
  while (nodes[0].index < current.index - 2) nodes.shift();
}

export function createGame(random: () => number = Math.random, mode: Mode = "normal"): Game {
  const first = makeNode(mode, 0, undefined, random);
  const x = first.x + ORBIT_RADIUS;
  const game: Game = {
    mode, perfect: false, gems: 0, shield: false, bestCombo: 0, gained: 0,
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
  game.perfect = false;
  game.events |= EVENT_RELEASE;
  return true;
}

function latch(game: Game, node: Node) {
  const dx = game.x - node.x;
  const dy = game.y - node.y;
  // A release inside the first full turn keeps the combo going.
  game.combo = game.swept < Math.PI * 2 ? Math.min(game.combo + 1, 5) : 1;
  game.bestCombo = Math.max(game.bestCombo, game.combo);
  // Judged on the line of flight, so it rewards aim rather than the latch ring.
  game.perfect = Math.abs(dx * game.vy - dy * game.vx) / FLIGHT_SPEED < PERFECT_AIM;
  game.gained = (node.index - game.current.index) * game.combo + (game.perfect ? PERFECT_POINTS : 0);
  game.score += game.gained;
  if (levelOf(node.index) > levelOf(game.current.index)) game.events |= EVENT_LEVEL;
  game.current = node;
  game.dir = dx * game.vy - dy * game.vx < 0 ? -1 : 1;
  game.angle = Math.atan2(dy, dx);
  game.radius = Math.hypot(dx, dy);
  game.swept = 0;
  game.state = "orbit";
  game.events |= EVENT_LATCH;
  fillNodes(game);
}

/** Ends the run, unless a shield is there to take the hit. */
function fail(game: Game) {
  if (!game.shield) {
    game.state = "dead";
    game.events |= EVENT_DEATH;
    return;
  }
  game.shield = false;
  game.events |= EVENT_SAVED;
  game.voidY = game.current.y + 280;
  if (game.state === "flight") {
    // Back onto the node it left from.
    game.state = "orbit";
    game.radius = ORBIT_RADIUS;
    game.swept = 0;
    game.x = game.px = game.current.x + Math.cos(game.angle) * ORBIT_RADIUS;
    game.y = game.py = game.current.y + Math.sin(game.angle) * ORBIT_RADIUS;
  }
}

export function step(game: Game, dt: number) {
  if (game.state === "dead") return;
  game.time += dt;
  game.px = game.x;
  game.py = game.y;

  for (const node of game.nodes) {
    node.px = node.x;
    if (node.swing) node.x = node.homeX + Math.sin(game.time * node.rate + node.phase) * node.swing;
  }

  if (game.started) {
    game.voidY -= voidSpeed(game.mode, game.current.index) * dt;
    // The void never trails far behind, so climbing fast buys limited safety.
    game.voidY = Math.min(game.voidY, game.current.y + 330);
  }

  if (game.state === "orbit") {
    const turn = spinSpeed(game.mode, game.current.index) * dt;
    game.angle += turn * game.dir;
    game.swept += turn;
    game.radius += (ORBIT_RADIUS - game.radius) * Math.min(1, dt * 10);
    game.x = game.current.x + Math.cos(game.angle) * game.radius;
    game.y = game.current.y + Math.sin(game.angle) * game.radius;
    if (game.current.fragile && game.swept > MODES[game.mode].breakTurns * Math.PI * 2) {
      release(game);
      game.events |= EVENT_BREAK;
    }
  } else {
    game.airTime += dt;
    game.x += game.vx * dt;
    game.y += game.vy * dt;
    for (const node of game.nodes) {
      if (node.index <= game.current.index) continue;
      if (node.pickup && (game.x - node.pickupX) ** 2 + (game.y - node.pickupY) ** 2 <= PICKUP_REACH ** 2) {
        // A second shield is worth points instead, as only one can be held.
        if (node.pickup === "shield" && !game.shield) {
          game.shield = true;
          game.events |= EVENT_SHIELD;
        } else {
          game.gems++;
          game.score += GEM_POINTS;
          game.events |= EVENT_GEM;
        }
        node.pickup = null;
      }
      const dx = game.x - node.x;
      const dy = game.y - node.y;
      if (dx * dx + dy * dy <= node.reach * node.reach) {
        latch(game, node);
        return;
      }
    }
    if (game.airTime > MAX_FLIGHT || game.x < -SIDE_MARGIN || game.x > WIDTH + SIDE_MARGIN) fail(game);
  }

  if ((game.state as Game["state"]) !== "dead" && game.y > game.voidY) fail(game);
}
