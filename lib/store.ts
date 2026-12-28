/** Things kept on the child's own device: saved games and today's AI count. */

/** base: which ready-made game this one started from, if any. */
export type SavedGame = { id: string; title: string; code: string; base?: string };

export const DAILY_LIMIT = 20;
const GAMES = "kidcode.games";
const USAGE = "kidcode.usage";
const MAX_GAMES = 8;

const listeners = new Set<() => void>();
const NONE: SavedGame[] = [];
let cache: { raw: string; games: SavedGame[] } = { raw: "[]", games: NONE };

// Storage can be switched off (private windows), so never let it crash the app.
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not saved. The game still works.
  }
};

export function savedGames(): SavedGame[] {
  const raw = read(GAMES) ?? "[]";
  if (raw !== cache.raw) {
    try {
      const games = JSON.parse(raw);
      cache = { raw, games: Array.isArray(games) ? games : NONE };
    } catch {
      cache = { raw, games: NONE };
    }
  }
  return cache.games;
}

export const noGames = () => NONE;

export function watchGames(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const publish = (games: SavedGame[]) => {
  write(GAMES, games.slice(0, MAX_GAMES));
  listeners.forEach((l) => l());
};

/** Adds a game, or updates it if it is already saved. */
export function saveGame(game: SavedGame) {
  publish([game, ...savedGames().filter((g) => g.id !== game.id)]);
}

export function removeGame(id: string) {
  publish(savedGames().filter((g) => g.id !== id));
}

/** Counts one AI request. Returns false when today's turns are used up. */
export function takeTurn(today = new Date().toDateString()): boolean {
  let used = 0;
  try {
    const saved = JSON.parse(read(USAGE) ?? "{}");
    if (saved.day === today) used = Number(saved.used) || 0;
  } catch {
    // Start counting again.
  }
  if (used >= DAILY_LIMIT) return false;
  write(USAGE, { day: today, used: used + 1 });
  return true;
}
