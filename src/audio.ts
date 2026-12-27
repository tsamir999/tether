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

function tone(from: number, to: number, length: number, volume: number, type: OscillatorType) {
  if (muted || !context) return;
  const now = context.currentTime;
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

export const playRelease = () => tone(320, 180, 0.09, 0.08, "triangle");
export const playDeath = () => tone(160, 38, 0.6, 0.2, "sawtooth");

/** Each combo step rises along a pentatonic scale. */
export function playLatch(combo: number) {
  const pitch = 440 * 2 ** ([0, 2, 4, 7, 9][combo - 1] / 12);
  tone(pitch, pitch, 0.22, 0.12, "sine");
  tone(pitch * 2, pitch * 2, 0.12, 0.04, "sine");
}

export const playGem = () => tone(880, 1760, 0.18, 0.09, "square");
export const playPerfect = () => tone(1320, 1980, 0.3, 0.07, "sine");
export const playClick = () => tone(520, 660, 0.07, 0.06, "triangle");
