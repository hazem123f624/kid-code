/** The ready-made games in public/starters. They use no AI quota to open. */
export type Starter = {
  id: string;
  name: string;
  emoji: string;
  words: string[];
};

export const STARTERS: Starter[] = [
  { id: "chess", name: "Chess", emoji: "♟️", words: ["chess"] },
  { id: "chess3", name: "3 Player Chess", emoji: "👑", words: ["3 player chess", "3 way chess"] },
  { id: "snake", name: "Snake", emoji: "🐍", words: ["snake", "snack snake"] },
  { id: "maze", name: "Maze", emoji: "🧀", words: ["maze", "cheese maze"] },
  { id: "stars", name: "Catch the Stars", emoji: "⭐", words: ["catch the stars", "catch stars"] },
  {
    id: "tictactoe",
    name: "Tic-Tac-Toe",
    emoji: "❌",
    words: ["tic tac toe", "tictactoe", "noughts and crosses", "x and o", "xo"],
  },
];

const byId = (id: string) => STARTERS.find((s) => s.id === id)!;

// Words that do not change which game is being asked for.
const FILLER = new Set(
  "hi hello please pls can could you i want wanna would like to build make create code give show play me us my a an some the game of".split(
    " ",
  ),
);
// More words that only describe a three player board.
const BOARD_WORDS = new Set(
  "with and for every thing everything side sides sided board bord pord players player way full all".split(" "),
);

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/\bthree\b/g, "3")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word && !FILLER.has(word));

const simplify = (text: string) => words(text).join(" ");

const wantsThreeChess = (text: string) =>
  /\bchess\b/i.test(text) && /\b(3|three)[ -]*(player|sided?|way)/i.test(text);

/**
 * Returns a starter only for a plain request such as "build me a chess game".
 * Anything extra ("chess with cats") is a wish, handled by findBase and the AI.
 */
export function matchStarter(prompt: string): Starter | undefined {
  if (wantsThreeChess(prompt) && words(prompt).every((w) => BOARD_WORDS.has(w) || w === "3" || w === "chess")) {
    return byId("chess3");
  }
  const wanted = simplify(prompt);
  return STARTERS.find((s) => s.words.some((w) => simplify(w) === wanted));
}

/**
 * True when the child asks for a whole new game, even with a game already
 * open. "Add a button to restart the game" must not throw their game away.
 */
export function wantsNewGame(prompt: string): boolean {
  return /^[\s#*]*(?:please |can you |could you )?(?:(?:make|build|create|i want|i would like)(?: me| us)? )?(?:a |an |another )(?:[\w-]+ ){0,4}?game\b(?! (?:over|button|screen|menu))/i.test(
    prompt,
  ) || /^[\s#*]*(?:make |build |start )?(?:a )?new game\b/i.test(prompt);
}

/**
 * For a wish built on a game we already have ("chess where pawns are queens"),
 * the AI changes our tested game instead of writing one from nothing.
 */
export function findBase(prompt: string): Starter | undefined {
  const text = prompt.toLowerCase();
  const changing = /^\s*(change|turn|replace|swap)\b/.test(text);
  if (wantsThreeChess(text)) return byId("chess3");
  // Chess has tricky rules, so chess wishes always start from our tested board.
  if (/\bchess\b/.test(text)) return byId("chess");
  // Everything else is built new, unless the child asks to change one of ours.
  if (!changing) return undefined;
  // "turn all the pons into queens" is about chess, even without saying so.
  if (/\b(pawns?|pons?)\b/.test(text)) return byId("chess");
  return ["snake", "maze"].map(byId).find((s) => new RegExp(`\\b${s.id}\\b`).test(text));
}
