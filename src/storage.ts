/** localStorage that never throws (private windows and blocked storage do). */
export function load(key: string): string | null {
  try {
    return localStorage.getItem(`tether:${key}`);
  } catch {
    return null;
  }
}

export function save(key: string, value: string) {
  try {
    localStorage.setItem(`tether:${key}`, value);
  } catch {
    // The game still works; the value just lasts until reload.
  }
}
