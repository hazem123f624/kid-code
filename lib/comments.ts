/**
 * The code is full of comments for children. The AI does not need them, and
 * the free plan is tight, so whole-line comments are left out when we send it.
 */

/** For every line: is it only a comment (or empty)? */
export function commentLines(lines: string[]): boolean[] {
  let closer = ""; // set while inside a /* ... */ or <!-- ... --> block
  return lines.map((raw) => {
    const line = raw.trim();
    if (closer) {
      if (line.includes(closer)) closer = "";
      return true;
    }
    if (!line || line.startsWith("//")) return true;
    for (const [open, close] of [
      ["/*", "*/"],
      ["<!--", "-->"],
    ]) {
      if (!line.startsWith(open)) continue;
      const end = line.indexOf(close, open.length);
      if (end < 0) {
        closer = close;
        return true;
      }
      return end + close.length === line.length;
    }
    return false;
  });
}

export function stripComments(code: string): string {
  const lines = code.split("\n");
  const skip = commentLines(lines);
  return lines.filter((_, i) => !skip[i]).join("\n") + "\n";
}
