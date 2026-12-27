import "./style.css";
import { muted, playDeath, playLatch, playRelease, toggleMute, unlock } from "./audio.ts";
import { createGame, release, step, EVENT_DEATH, EVENT_LATCH, EVENT_RELEASE } from "./game.ts";
import { createRenderer, type Theme } from "./render.ts";
import { load, save } from "./storage.ts";

const STEP = 1 / 120;
/** Ignore taps just after a crash, so a late tap does not skip the result. */
const RETRY_DELAY = 500;

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("game");
const panel = el("panel"), title = el("title"), line = el("line"), detail = el("detail"), hint = el("hint");
const hud = el("hud"), scoreText = el("score"), comboText = el("combo");
const themeButton = el<HTMLButtonElement>("theme"), soundButton = el<HTMLButtonElement>("sound");

const renderer = createRenderer(canvas, matchMedia("(prefers-reduced-motion: reduce)").matches);
let game = createGame();
let best = Number(load("best")) || 0;
let paused = false;
let diedAt = 0;
let accumulator = 0;
let previous = 0;

/** A ?theme=red|blue link wins, then the saved choice. */
const wanted = new URLSearchParams(location.search).get("theme") ?? load("theme");
let theme: Theme = wanted === "blue" ? "blue" : "red";

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  themeButton.textContent = theme === "red" ? "Blue" : "Red";
  themeButton.setAttribute("aria-label", `Switch to the ${themeButton.textContent.toLowerCase()} theme`);
  renderer.setTheme(theme);
}

function showSound() {
  soundButton.textContent = muted ? "Sound off" : "Sound on";
}

function showPanel(heading: string, main: string, extra: string, action: string) {
  title.textContent = heading;
  line.textContent = main;
  detail.textContent = extra;
  hint.textContent = action;
  panel.hidden = false;
}

function showScore() {
  scoreText.textContent = String(game.score);
  comboText.textContent = game.combo > 1 ? `×${game.combo}` : "";
}

function press() {
  unlock();
  if (paused) {
    paused = false;
    panel.hidden = true;
    return;
  }
  if (game.state === "dead") {
    if (performance.now() - diedAt < RETRY_DELAY) return;
    game = createGame();
    renderer.reset(game);
    showScore();
    panel.hidden = true;
    hud.hidden = false;
    return;
  }
  if (release(game)) {
    panel.hidden = true;
    hud.hidden = false;
  }
}

function handleEvents() {
  if (game.events & EVENT_RELEASE) playRelease();
  if (game.events & EVENT_LATCH) {
    playLatch(game.combo);
    renderer.onLatch(game);
    showScore();
  }
  if (game.events & EVENT_DEATH) {
    playDeath();
    renderer.onDeath(game);
    diedAt = performance.now();
    hud.hidden = true;
    const record = game.score > best;
    if (record) {
      best = game.score;
      save("best", String(best));
    }
    showPanel(String(game.score), record ? "New best!" : `Best ${best}`, `You climbed ${game.current.index} ${game.current.index === 1 ? "node" : "nodes"}.`, "Tap to try again");
  }
  game.events = 0;
}

function frame(now: number) {
  // Capped, so a stalled tab does not fast-forward the game.
  const dt = Math.min((now - previous) / 1000 || 0, 0.05);
  previous = now;
  if (!paused) {
    accumulator += dt;
    while (accumulator >= STEP) {
      step(game, STEP);
      accumulator -= STEP;
    }
    handleEvents();
    renderer.draw(game, accumulator / STEP, dt);
  }
  requestAnimationFrame(frame);
}

addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || (event.target as Element).closest("button")) return;
  event.preventDefault();
  press();
});

addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === "KeyM") return soundButton.click();
  if (event.code !== "Space" && event.code !== "Enter") return;
  if (event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  press();
});

soundButton.addEventListener("click", () => {
  toggleMute();
  unlock();
  showSound();
  soundButton.blur();
});

themeButton.addEventListener("click", () => {
  theme = theme === "red" ? "blue" : "red";
  save("theme", theme);
  applyTheme();
  if (paused) renderer.draw(game, 1, 0);
  themeButton.blur();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden || !game.started || game.state === "dead") return;
  paused = true;
  showPanel("Paused", `Score ${game.score}`, "", "Tap to resume");
});

addEventListener("resize", () => {
  renderer.resize();
  renderer.draw(game, 1, 0);
});

renderer.resize();
applyTheme();
renderer.reset(game);
showSound();
if (best) line.textContent = `Best ${best}`;
if (import.meta.env.DEV) Object.assign(window, { tether: () => game });
requestAnimationFrame(frame);
