/** Reading what the AI wrote: whole games, or small search-and-replace edits. */
import { commentLines } from "./comments";

export type Edit = { search: string; replace: string };

const BLOCK =
  /<{5,}[ \t]*SEARCH[ \t]*\n([\s\S]*?)\n={5,}[ \t]*\n([\s\S]*?)\n?>{5,}[ \t]*REPLACE/g;

export function parseEdits(text: string): Edit[] {
  return Array.from(text.replace(/\r\n/g, "\n").matchAll(BLOCK), (m) => ({
    search: m[1],
    replace: m[2],
  }));
}

/**
 * Finds the edit's lines while ignoring indentation, empty lines and comment
 * lines, because the AI is shown the code without its comments.
 */
function looseFind(code: string, search: string): [number, number] | undefined {
  const lines = code.split("\n");
  const skip = commentLines(lines);
  const real = lines.map((text, at) => ({ text: text.trim(), at })).filter((_, i) => !skip[i]);
  const searchLines = search.split("\n");
  const searchSkip = commentLines(searchLines);
  const wanted = searchLines.filter((_, i) => !searchSkip[i]).map((l) => l.trim());
  if (!wanted.length) return undefined;

  const hits: number[] = [];
  for (let i = 0; i + wanted.length <= real.length; i++) {
    if (wanted.every((w, j) => real[i + j].text === w)) hits.push(i);
  }
  if (hits.length !== 1) return undefined;
  const first = real[hits[0]].at;
  const last = real[hits[0] + wanted.length - 1].at;
  const start = lines.slice(0, first).reduce((n, l) => n + l.length + 1, 0);
  return [start, start + lines.slice(first, last + 1).join("\n").length];
}

/**
 * The AI never saw the comments, so put each one back above the line it
 * explained, if that line is still there.
 */
function keepComments(before: string, after: string): string {
  const lines = before.split("\n");
  const skip = commentLines(lines);
  const out = after.split("\n");
  let comments: string[] = [];
  let from = 0;
  lines.forEach((line, i) => {
    if (skip[i]) return void comments.push(line);
    const at = out.findIndex((other, j) => j >= from && other.trim() === line.trim());
    if (at >= 0) {
      const above = commentLines(out.slice(0, at)).at(-1);
      if (comments.length && !above) out.splice(at, 0, ...comments);
      from = at + (above ? 1 : comments.length + 1);
    }
    comments = [];
  });
  return out.join("\n");
}

/** Returns the new code, or null if any edit does not fit. */
export function applyEdits(code: string, edits: Edit[]): string | null {
  if (!edits.length) return null;
  let out = code.replace(/\r\n/g, "\n");
  for (const { search, replace } of edits) {
    if (!search.trim()) return null;
    const exact = out.indexOf(search);
    const range: [number, number] | undefined =
      exact >= 0 ? [exact, exact + search.length] : looseFind(out, search);
    if (!range) return null;
    const kept = keepComments(out.slice(range[0], range[1]), replace);
    out = out.slice(0, range[0]) + kept + out.slice(range[1]);
  }
  return out;
}

/** Pulls a complete HTML page out of the AI's answer. */
export function extractHtml(text: string): string | null {
  const fenced = /```(?:html)?\s*\n([\s\S]*?)```/i.exec(text)?.[1];
  const source = fenced ?? text;
  const start = source.search(/<!doctype html|<html[\s>]/i);
  if (start < 0) return null;
  const end = source.toLowerCase().lastIndexOf("</html>");
  return end > start ? source.slice(start, end + "</html>".length).trim() + "\n" : null;
}
