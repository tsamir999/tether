/** All sound is synthesised, so there are no audio files to download. */
import { load, save } from "./storage.ts";

let context: AudioContext | undefined;
export let muted = load("muted") === "1";

export function toggleMute() {
  muted = !muted;
  save("muted", muted ? "1" : "0");
}

/** Browsers only allow audio after a tap or key press, so call this from one. */
export function unlock() {
  if (muted || !window.AudioContext) return;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
}

function tone(from: number, to: number, length: number, volume: number, type: OscillatorType, delay = 0) {
  if (muted || !context) return;
  const now = context.currentTime + delay;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, now);
  osc.frequency.exponentialRampToValueAtTime(to, now + length);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  osc.connect(gain).connect(context.destination);
  osc.start(now);
  osc.stop(now + length);
}

/** A little random detune keeps a sound heard hundreds of times from grating. */
const vary = (pitch: number, amount = 0.025) => pitch * (1 + (Math.random() - 0.5) * 2 * amount);

export function playRelease() {
  const pitch = vary(300, 0.15);
  tone(pitch, pitch * 0.56, 0.09, 0.07, Math.random() < 0.5 ? "triangle" : "sine");
}

export const playDeath = () => tone(160, 38, 0.6, 0.2, "sawtooth");

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
/** Each level moves to a new key, so long runs keep changing. */
const KEYS = [440, 392, 493.88, 349.23, 523.25];

/** The combo sets the step, and the node count walks a short melody on top. */
export function playLatch(combo: number, index: number, level: number) {
  const degree = combo - 1 + [0, 2, 1, 3][index % 4];
  const pitch = vary(KEYS[(level - 1) % KEYS.length] * 2 ** (SCALE[degree] / 12), 0.004);
  tone(pitch, pitch, 0.22, 0.11, "sine");
  tone(pitch * 2, pitch * 2, 0.12, 0.035, index % 3 === 0 ? "triangle" : "sine");
}

/** A rising arpeggio for a new level. */
export function playLevel() {
  [523.25, 659.25, 783.99, 1046.5].forEach((pitch, i) => tone(pitch, pitch, 0.25, 0.08, "triangle", 0.08 + i * 0.07));
}

/** A double thump while the dark is close. */
export function playHeartbeat() {
  tone(90, 45, 0.12, 0.22, "sine");
  tone(75, 40, 0.14, 0.16, "sine", 0.16);
}

export function playShield() {
  tone(330, 990, 0.35, 0.09, "triangle");
  tone(495, 1485, 0.35, 0.05, "sine", 0.05);
}

export function playBreak() {
  tone(700, 90, 0.18, 0.09, "square");
}

export const playGem = () => tone(880, 1760, 0.18, 0.09, "square");
export const playPerfect = () => tone(1320, 1980, 0.3, 0.07, "sine");
export const playClick = () => tone(520, 660, 0.07, 0.06, "triangle");
