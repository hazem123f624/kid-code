/** What the browser and /api/build say to each other. */

export const LIMITS = { prompt: 5_000, code: 40_000, error: 400 };

export type BuildRequest = {
  /** "check" asks the AI to review a game it has just written. */
  action: "new" | "change" | "fix" | "check";
  prompt: string;
  code?: string;
  error?: string;
};

export type ProblemKind =
  | "blocked" // not something we make
  | "help" // the child may need a grown-up
  | "resting" // out of free AI quota
  | "too-big"
  | "confused" // the AI's changes did not fit
  | "setup" // no API key
  | "oops";

/** One JSON object per line. */
export type BuildEvent =
  | { type: "start"; mode: "new" | "edit" }
  | { type: "delta"; text: string }
  | { type: "done"; code: string }
  | { type: "problem"; kind: ProblemKind; message: string };

export const MESSAGES: Record<ProblemKind, string> = {
  blocked: "Let's make something else! Try a game with animals, space or puzzles. 🚀",
  help:
    "It sounds like you might be having a hard time. You matter. Please tell a grown-up you trust right now. 💜",
  resting: "The robot is resting 😴 Play a starter game, or try again in a little while!",
  "too-big": "That game was too big for the robot! Try asking for something simpler.",
  confused: "The robot got mixed up. Try saying it in a different way!",
  setup: "The robot is not plugged in yet. A grown-up needs to add the AI key (see README).",
  oops: "Oops, something went wrong. Please try again!",
};
