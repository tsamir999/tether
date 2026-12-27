/**
 * Canvas drawing. Glows and backdrop are pre-rendered and blitted, colours are
 * fixed strings faded with globalAlpha, and particles live in fixed arrays, so
 * a frame allocates almost nothing.
 */
import { WIDTH, ORBIT_RADIUS, MODES, difficulty, levelOf, NODES_PER_LEVEL, type Game } from "./game.ts";

export type Theme = "red" | "blue";
const PALETTES = {
  red: { accent: "255,90,69", solid: "#ff5a45", bg: "#08060a", haze: "rgba(180,35,26,0.16)" },
  blue: { accent: "96,165,250", solid: "#60a5fa", bg: "#05080f", haze: "rgba(37,99,235,0.16)" },
};

/** Least world height kept on screen. */
const MIN_HEIGHT = 720;
const TRAIL = 22;
/** Seconds between trail samples, so the tail is the same length at any refresh rate. */
const TRAIL_STEP = 1 / 60;
const PARTICLES = 96;
const STARS = 160;
const TAU = Math.PI * 2;
const DASHES = [7, 7];
const SOLID: number[] = [];

export function createRenderer(canvas: HTMLCanvasElement, reducedMotion: boolean) {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const backdrop = document.createElement("canvas");
  const glow = document.createElement("canvas");
  let palette = PALETTES.red;

  let cssW = 0, cssH = 0, ratio = 1, scale = 1, viewW = WIDTH, viewH = MIN_HEIGHT, left = 0;
  let camY = 0;
  // One floating label at a time is enough, and needs no allocation per frame.
  let label = "", labelLife = 0, labelX = 0, labelY = 0;

  const trailX = new Float32Array(TRAIL), trailY = new Float32Array(TRAIL);
  let trailHead = 0, trailSize = 0, trailClock = 0;
  // Stars as fractions of the screen: x, y, brightness, size.
  const star = Float32Array.from({ length: STARS * 4 }, () => Math.random());
  let starCount = 0;
  const bitX = new Float32Array(PARTICLES), bitY = new Float32Array(PARTICLES);
  const bitVX = new Float32Array(PARTICLES), bitVY = new Float32Array(PARTICLES);
  const bitLife = new Float32Array(PARTICLES);
  let nextBit = 0;
  let ripple = 0, rippleX = 0, rippleY = 0, shake = 0;

  function paintSprites() {
    glow.width = glow.height = 128;
    const g = glow.getContext("2d")!;
    const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fill.addColorStop(0, `rgba(${palette.accent},0.75)`);
    fill.addColorStop(0.25, `rgba(${palette.accent},0.25)`);
    fill.addColorStop(1, `rgba(${palette.accent},0)`);
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);

    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const b = backdrop.getContext("2d")!;
    b.fillStyle = palette.bg;
    b.fillRect(0, 0, backdrop.width, backdrop.height);
    const haze = b.createRadialGradient(
      backdrop.width / 2, backdrop.height * 0.3, 0,
      backdrop.width / 2, backdrop.height * 0.3, backdrop.height * 0.7,
    );
    haze.addColorStop(0, palette.haze);
    haze.addColorStop(1, "rgba(0,0,0,0)");
    b.fillStyle = haze;
    b.fillRect(0, 0, backdrop.width, backdrop.height);
  }

  function resize() {
    cssW = canvas.clientWidth || 1;
    cssH = canvas.clientHeight || 1;
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * ratio);
    canvas.height = Math.round(cssH * ratio);
    scale = Math.min(cssW / WIDTH, cssH / MIN_HEIGHT);
    viewW = cssW / scale;
    viewH = cssH / scale;
    left = (viewW - WIDTH) / 2;
    starCount = Math.min(STARS, Math.round((cssW * cssH) / 9000));
    paintSprites();
  }

  // On the menu the start node sits high, leaving room for the buttons.
  const cameraTarget = (game: Game, menu = false) => game.current.y - viewH * (menu ? 0.2 : 0.62);

  function reset(game: Game, menu = false) {
    camY = cameraTarget(game, menu);
    labelLife = 0;
    trailSize = trailClock = 0;
    ripple = shake = 0;
    bitLife.fill(0);
  }

  function burst(x: number, y: number, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.3 + Math.random() * 0.7);
      bitX[nextBit] = x;
      bitY[nextBit] = y;
      bitVX[nextBit] = Math.cos(a) * v;
      bitVY[nextBit] = Math.sin(a) * v;
      bitLife[nextBit] = 1;
      nextBit = (nextBit + 1) % PARTICLES;
    }
  }

  function onLatch(game: Game) {
    ripple = 1;
    rippleX = game.current.x;
    rippleY = game.current.y;
    burst(game.x, game.y, game.perfect ? 36 : 8 + game.combo * 3, game.perfect ? 240 : 160);
    const zone = game.current.index % NODES_PER_LEVEL === 0 ? `Level ${levelOf(game.current.index)}` : "";
    popup(zone || (game.perfect ? `Perfect +${game.gained}` : `+${game.gained}`), rippleX, rippleY - 62);
  }

  function popup(text: string, x: number, y: number) {
    label = text;
    labelLife = 1;
    labelX = Math.min(WIDTH - 60, Math.max(60, x));
    labelY = y;
  }

  function onGem(game: Game) {
    burst(game.x, game.y, 18, 200);
    popup("+3", game.x, game.y - 20);
  }

  function onShield(game: Game) {
    burst(game.x, game.y, 24, 220);
    popup("Shield", game.x, game.y - 20);
  }

  function onSaved(game: Game) {
    ripple = 1;
    rippleX = game.current.x;
    rippleY = game.current.y;
    trailSize = 0;
    burst(game.x, game.y, 40, 260);
    popup("Saved!", game.current.x, game.current.y - 62);
  }

  function onDeath(game: Game) {
    burst(game.x, game.y, 60, 320);
    if (!reducedMotion) shake = 1;
  }

  const sprite = (x: number, y: number, size: number) => ctx.drawImage(glow, x - size / 2, y - size / 2, size, size);

  function ring(x: number, y: number, r: number, alpha: number, width: number) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = palette.solid;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** `alpha` blends the last two physics steps; `dt` drives effects only. */
  function draw(game: Game, alpha: number, dt: number, menu = false) {
    camY += (cameraTarget(game, menu) - camY) * (1 - Math.exp(-6 * dt));
    const x = game.px + (game.x - game.px) * alpha;
    const y = game.py + (game.y - game.py) * alpha;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(backdrop, 0, 0);
    // A few small squares are far cheaper than blending two full-screen layers.
    const drift = -camY * scale * ratio * 0.25;
    ctx.fillStyle = "#fff";
    for (let i = 0; i < starCount * 4; i += 4) {
      const sy = (((star[i + 1] * canvas.height + drift) % canvas.height) + canvas.height) % canvas.height;
      const size = (star[i + 3] < 0.9 ? 1 : 2) * ratio;
      ctx.globalAlpha = 0.1 + star[i + 2] * 0.35;
      ctx.fillRect(star[i] * canvas.width, sy, size, size);
    }
    ctx.globalAlpha = 1;

    shake = Math.max(0, shake - dt * 3);
    const jitter = shake * shake * 9;
    const k = scale * ratio;
    ctx.setTransform(
      k, 0, 0, k,
      (left + (Math.random() - 0.5) * jitter) * k,
      (-camY + (Math.random() - 0.5) * jitter) * k,
    );

    // Column edges: flying much past them loses the spark.
    if (left > 30) {
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      ctx.fillRect(-30, camY, 1, viewH);
      ctx.fillRect(WIDTH + 29, camY, 1, viewH);
    }

    ctx.globalCompositeOperation = "lighter";
    for (const node of game.nodes) {
      if (node.y < camY - 60 || node.y > camY + viewH + 60) continue;
      const nx = node.px + (node.x - node.px) * alpha;
      const active = node === game.current && game.state === "orbit";
      const ahead = node.index > game.current.index;
      const strength = active ? 1 : ahead ? 0.7 : 0.25;
      ctx.globalAlpha = strength;
      sprite(nx, node.y, 90);
      ctx.globalAlpha = 1;
      // A dashed ring marks a node that will break.
      if (node.fragile) ctx.setLineDash(DASHES);
      ring(nx, node.y, node.reach, (node.fragile ? 0.7 : 0.22) * strength, node.fragile ? 2 : 1);
      ctx.setLineDash(SOLID);
      if (active && node.fragile) {
        // Time left before it breaks, as an arc that runs out.
        const left = Math.max(0, 1 - game.swept / (MODES[game.mode].breakTurns * TAU));
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(nx, node.y, 16, -TAU / 4, -TAU / 4 + TAU * left);
        ctx.stroke();
      }
      if (active) ring(nx, node.y, ORBIT_RADIUS, 0.55, 1.5);
      ctx.fillStyle = ahead || active ? "#fff" : "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.arc(nx, node.y, 6, 0, TAU);
      ctx.fill();
    }

    // Gems are diamonds, shields are rings; both bob gently.
    for (const node of game.nodes) {
      if (!node.pickup || node.index <= game.current.index) continue;
      const px = node.pickupX;
      const py = node.pickupY + Math.sin(game.time * 3 + node.index) * 3;
      sprite(px, py, 44);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      if (node.pickup === "gem") {
        ctx.moveTo(px, py - 8);
        ctx.lineTo(px + 6, py);
        ctx.lineTo(px, py + 8);
        ctx.lineTo(px - 6, py);
        ctx.fill();
      } else {
        ctx.arc(px, py, 3.5, 0, TAU);
        ctx.fill();
        ring(px, py, 10, 1, 2);
      }
    }

    if (game.state === "orbit" && !menu) {
      // The tether itself, plus a short hint of where a release would go.
      const nx = game.current.px + (game.current.x - game.current.px) * alpha;
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = palette.solid;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nx, game.current.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const ux = -Math.sin(game.angle) * game.dir, uy = Math.cos(game.angle) * game.dir;
      const [early, late] = MODES[game.mode].guide;
      const length = Math.round(early + (late - early) * Math.min(1, difficulty(game.current.index) * 5));
      ctx.fillStyle = "#fff";
      for (let i = 1; i <= length; i++) {
        ctx.globalAlpha = 0.4 * (1 - i / (length + 1));
        ctx.fillRect(x + ux * i * 16 - 1.5, y + uy * i * 16 - 1.5, 3, 3);
      }
      ctx.globalAlpha = 1;
    }

    trailClock += dt;
    while (trailClock >= TRAIL_STEP) {
      trailClock -= TRAIL_STEP;
      if (game.state !== "dead") {
        trailX[trailHead] = x;
        trailY[trailHead] = y;
        trailHead = (trailHead + 1) % TRAIL;
        trailSize = Math.min(TRAIL, trailSize + 1);
      } else {
        trailSize = Math.max(0, trailSize - 1);
      }
    }
    for (let i = 0; i < trailSize; i++) {
      const j = (trailHead - 1 - i + TRAIL) % TRAIL;
      const fade = 1 - i / TRAIL;
      ctx.globalAlpha = fade * 0.5;
      sprite(trailX[j], trailY[j], 8 + 26 * fade);
    }
    ctx.globalAlpha = 1;

    if (game.state !== "dead") {
      sprite(x, y, 54);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, TAU);
      ctx.fill();
      if (game.shield) ring(x, y, 13, 0.9, 2);
    }

    if (ripple > 0) {
      ring(rippleX, rippleY, ORBIT_RADIUS + (1 - ripple) * 70, ripple * 0.8, 2);
      ripple -= dt * 2.2;
    }

    ctx.fillStyle = palette.solid;
    for (let i = 0; i < PARTICLES; i++) {
      if (bitLife[i] <= 0) continue;
      bitLife[i] -= dt * 1.6;
      bitX[i] += bitVX[i] * dt;
      bitY[i] += bitVY[i] * dt;
      ctx.globalAlpha = Math.max(0, bitLife[i]);
      ctx.fillRect(bitX[i] - 2, bitY[i] - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    if (labelLife > 0) {
      labelLife -= dt * 1.1;
      ctx.globalAlpha = Math.max(0, Math.min(1, labelLife * 2));
      ctx.fillStyle = "#fff";
      ctx.font = "600 17px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, labelX, labelY - (1 - labelLife) * 30);
      ctx.globalAlpha = 1;
    }

    // The rising dark, with a bright lip so its height reads at a glance.
    ctx.globalCompositeOperation = "source-over";
    const top = game.voidY - camY;
    if (game.started && top < viewH) {
      ctx.fillStyle = "rgba(0,0,0,0.82)";
      ctx.fillRect(-left - 20, game.voidY, viewW + 40, viewH - top + 20);
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = palette.solid;
      ctx.fillRect(-left - 20, game.voidY, viewW + 40, 2);
      ctx.globalAlpha = 1;
    }
  }

  return {
    draw,
    reset,
    resize,
    onLatch,
    onGem,
    onShield,
    onSaved,
    onDeath,
    setTheme(theme: Theme) {
      palette = PALETTES[theme];
      paintSprites();
    },
  };
}
