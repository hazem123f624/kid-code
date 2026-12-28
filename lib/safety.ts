/**
 * First line of defence: a quick word filter that runs before any AI call.
 * A second check by a safety model happens in lib/ai.ts.
 */
import type { ProblemKind } from "./protocol";

const BAD_WORDS =
  /\b(porn\w*|sex|sexy|sexual|nude|naked|xxx|fuck\w*|shit|shitty|bitch\w*|asshole\w*|bastard\w*|dick|dickhead|pussy|cunt\w*|nigg\w+|fagg?ot\w*|retard(ed)?|rape[ds]?|raping|cocaine|heroin|meth|behead\w*)\b/i;

const NEEDS_HELP =
  /\b(suicide|suicidal|kill(ing)? myself|hurt(ing)? myself|cut(ting)? myself|end my life|want to die|self[- ]?harm)\b/i;

// An email address or a long run of digits (like a phone number).
const PERSONAL = /[\w.+-]+@[\w-]+\.\w+|(\d[\s().-]?){7,}\d/;

/** Catches simple tricks such as "s3x" or "sh!t". */
const unmask = (text: string) =>
  text
    .toLowerCase()
    .replace(/[@4]/g, "a")
    .replace(/0/g, "o")
    .replace(/[1!](?=[a-z])/g, "i")
    .replace(/3/g, "e")
    .replace(/[$5]/g, "s");

export function hasBadWords(text: string): boolean {
  return BAD_WORDS.test(text) || BAD_WORDS.test(unmask(text));
}

export type Verdict = { ok: true } | { ok: false; kind: ProblemKind; message?: string };

export function checkRequest(text: string): Verdict {
  if (NEEDS_HELP.test(text)) return { ok: false, kind: "help" };
  if (PERSONAL.test(text)) {
    return {
      ok: false,
      kind: "blocked",
      message: "Keep your email and phone number secret! Ask again without them. 🤫",
    };
  }
  if (hasBadWords(text)) return { ok: false, kind: "blocked" };
  return { ok: true };
}
