import "./style.css";
import {
  muted, playBreak, playClick, playDeath, playGem, playHeartbeat, playLatch, playLevel,
  playPerfect, playRelease, playShield, toggleMute, unlock,
} from "./audio.ts";
import {
  createGame, levelOf, release, step, type Mode,
  EVENT_BREAK, EVENT_DEATH, EVENT_GEM, EVENT_LATCH, EVENT_LEVEL, EVENT_RELEASE, EVENT_SAVED, EVENT_SHIELD,
} from "./game.ts";
import { createRenderer, type Theme } from "./render.ts";
import { load, save } from "./storage.ts";

const STEP = 1 / 120;
/** Ignore input just after a crash, so a late tap does not skip the result. */
const RETRY_DELAY = 500;
/** The crash effects are over by now, so the results screen can stop redrawing. */
const SETTLE_TIME = 2000;
/** The heartbeat starts when the dark is this close below the spark. */
const DANGER_DISTANCE = 110;
const MODE_NOTES: Record<Mode, string> = {
  chill: "Wide rings, gentle spin, slow dark.",
  normal: "The way it is meant to be played.",
  hard: "Small rings, fast spin, barely any aim guide.",
};

type Screen = "home" | "playing" | "paused" | "over";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("game");
const scoreText = el("score"), comboText = el("combo"), soundButton = el("sound"), themeButton = el("theme");

const renderer = createRenderer(canvas, matchMedia("(prefers-reduced-motion: reduce)").matches);
const savedMode = load("mode");
let mode: Mode = savedMode === "chill" || savedMode === "hard" ? savedMode : "normal";
let game = createGame(Math.random, mode);
let screen: Screen = "home";
let diedAt = 0;
let accumulator = 0;
let previous = 0;
let beatIn = 0;

const bestFor = (m: Mode) => Number(load(`best-${m}`)) || 0;

/** A ?theme=red|blue link wins, then the saved choice. */
const wanted = new URLSearchParams(location.search).get("theme") ?? load("theme");
let theme: Theme = wanted === "blue" ? "blue" : "red";

function show(next: Screen) {
  screen = next;
  document.body.dataset.screen = next;
  // A focused button would swallow the next Space press.
  (document.activeElement as HTMLElement | null)?.blur();
}

function showScore() {
  scoreText.textContent = String(game.score);
  comboText.textContent = game.combo > 1 ? `×${game.combo}` : "";
}

function newGame() {
  game = createGame(Math.random, mode);
  accumulator = 0;
  renderer.reset(game, screen === "home");
  showScore();
}

function start() {
  // From the menu the game is untouched, so the camera can glide straight into it.
  const fromMenu = screen === "home";
  show("playing");
  if (!fromMenu) newGame();
  document.body.toggleAttribute("data-ready", true);
}

function goHome() {
  show("home");
  newGame();
  showHome();
}

function showHome() {
  el("mode-note").textContent = MODE_NOTES[mode];
  const best = bestFor(mode);
  el("home-best").textContent = best ? `Best ${best}` : "";
}

function pause() {
  if (screen === "playing" && game.state !== "dead") show("paused");
}

function retry() {
  if (performance.now() - diedAt >= RETRY_DELAY) start();
}

function press() {
  if (release(game)) document.body.removeAttribute("data-ready");
}

function finish() {
  diedAt = performance.now();
  const best = bestFor(game.mode);
  const record = game.score > best;
  if (record) save(`best-${game.mode}`, String(game.score));
  el("over-mode").textContent = `${game.mode[0].toUpperCase()}${game.mode.slice(1)} run · level ${levelOf(game.current.index)}`;
  el("final").textContent = String(game.score);
  el("record").textContent = record ? "New best!" : `Best ${best}`;
  el("stat-nodes").textContent = String(game.current.index);
  el("stat-combo").textContent = game.bestCombo ? `×${game.bestCombo}` : "0";
  el("stat-gems").textContent = String(game.gems);
  show("over");
}

function handleEvents() {
  if (game.events & EVENT_RELEASE) playRelease();
  if (game.events & EVENT_GEM) {
    playGem();
    renderer.onGem(game);
    showScore();
  }
  if (game.events & EVENT_LATCH) {
    playLatch(game.combo, game.current.index, levelOf(game.current.index));
    if (game.perfect) playPerfect();
    renderer.onLatch(game);
    showScore();
  }
  if (game.events & EVENT_LEVEL) playLevel();
  if (game.events & EVENT_BREAK) playBreak();
  if (game.events & EVENT_SHIELD) {
    playShield();
    renderer.onShield(game);
  }
  if (game.events & EVENT_SAVED) {
    playShield();
    navigator.vibrate?.(30);
    renderer.onSaved(game);
  }
  if (game.events & EVENT_DEATH) {
    playDeath();
    navigator.vibrate?.(60);
    renderer.onDeath(game);
    finish();
  }
  game.events = 0;
}

function frame(now: number) {
  // Capped, so a stalled tab does not fast-forward the game.
  const dt = Math.min((now - previous) / 1000 || 0, 0.05);
  previous = now;
  // A still picture costs no battery: nothing is drawn while paused or settled.
  if (screen !== "paused" && !(screen === "over" && now - diedAt > SETTLE_TIME)) {
    accumulator += dt;
    while (accumulator >= STEP) {
      step(game, STEP);
      accumulator -= STEP;
    }
    handleEvents();
    beatIn -= dt;
    if (screen === "playing" && game.started && game.state !== "dead" && game.voidY - game.y < DANGER_DISTANCE && beatIn <= 0) {
      playHeartbeat();
      beatIn = 0.7;
    }
    renderer.draw(game, accumulator / STEP, dt, screen === "home");
  }
  requestAnimationFrame(frame);
}

/** Redraws a still frame, for when the loop is paused. */
const redraw = () => renderer.draw(game, 1, 0, screen === "home");

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  themeButton.textContent = theme === "red" ? "Blue" : "Red";
  themeButton.setAttribute("aria-label", `Switch to the ${themeButton.textContent.toLowerCase()} theme`);
  renderer.setTheme(theme);
}

function showSound() {
  soundButton.textContent = muted ? "Sound off" : "Sound on";
}

function onClick(element: Element, action: () => void) {
  element.addEventListener("click", () => {
    unlock();
    playClick();
    action();
    (document.activeElement as HTMLElement | null)?.blur();
  });
}

onClick(el("play"), start);
onClick(el("again"), retry);
onClick(el("restart"), start);
onClick(el("pause"), pause);
onClick(el("resume"), () => show("playing"));
for (const button of document.querySelectorAll(".to-home")) onClick(button, goHome);
onClick(soundButton, () => {
  toggleMute();
  unlock();
  showSound();
});
onClick(themeButton, () => {
  theme = theme === "red" ? "blue" : "red";
  save("theme", theme);
  applyTheme();
  redraw();
});

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) {
  input.checked = input.value === mode;
  input.addEventListener("change", () => {
    mode = input.value as Mode;
    save("mode", mode);
    unlock();
    playClick();
    newGame();
    showHome();
  });
}

addEventListener("pointerdown", (event) => {
  if (screen !== "playing" || event.button !== 0 || (event.target as Element).closest("button")) return;
  event.preventDefault();
  unlock();
  press();
});

addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === "KeyM") return soundButton.click();
  if (event.code === "Escape" || event.code === "KeyP") {
    if (screen === "paused") show("playing");
    else pause();
    return;
  }
  if (event.code !== "Space" && event.code !== "Enter") return;
  // Buttons and menus handle their own keys.
  if ((event.target as Element).closest("button, summary")) return;
  event.preventDefault();
  unlock();
  if (screen === "home") start();
  else if (screen === "playing") press();
  else if (screen === "paused") show("playing");
  else retry();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && game.started) pause();
});

addEventListener("resize", () => {
  renderer.resize();
  redraw();
});

renderer.resize();
applyTheme();
renderer.reset(game, true);
showSound();
showHome();
if (import.meta.env.DEV) Object.assign(window, { tether: () => game });
requestAnimationFrame(frame);
