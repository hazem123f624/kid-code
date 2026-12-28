/** Every game must come out explained, with its code untouched. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { stripComments } from "@/lib/comments";
import { explain } from "@/lib/explain";
import { FAKE_GAME } from "@/lib/fake";
import { hasBadWords } from "@/lib/safety";
import { STARTERS } from "@/lib/starters";

// A new game with no comments at all, using the awkward corners of the language.
const BARE = `<!doctype html>
<html>
<head>
<style>
  body { margin: 0; }
  #score { color: red; }
</style>
</head>
<body>
<div id="score"></div>
<canvas id="c"></canvas>
<script>
  const c = document.getElementById("c");
  const pen = c.getContext("2d");
  let score = 0, lives = 3;
  const words = \`first line
if (this is only writing) {
  still writing\`;
  class Cat {
    jump() {
      return 1;
    }
  }
  function draw() {
    for (const n of [1, 2]) {
      if (n > 1) continue;
      else if (n) score++;
    }
    pen.fillRect(0, 0, 5, 5);
    score +=
      2;
    requestAnimationFrame(draw);
  }
  document.onkeydown = () => {
    score -= 1;
  };
  draw();
</script>
</body>
</html>
`;

const run = (html: string) => /<script>([\s\S]*?)<\/script>/.exec(html)![1];
const share = (html: string) => {
  const all = html.split("\n").filter((line) => line.trim()).length;
  return 1 - stripComments(html).split("\n").filter((line) => line.trim()).length / all;
};

describe("explaining any game", () => {
  const out = explain(BARE);

  it("adds comments without touching the code", () => {
    expect(stripComments(out)).toBe(stripComments(BARE));
    expect(() => new Function(run(out))).not.toThrow();
    expect(share(out)).toBeGreaterThan(0.35);
    for (const part of ["paintbrush", '"draw" is a function', "A loop", "yes-or-no", "drawing board", "How the whole page looks"]) {
      expect(out, part).toContain(part);
    }
  });
  it("never writes inside the game's own text", () => {
    expect(out).toContain("const words = `first line\nif (this is only writing) {\n  still writing`;");
  });
  it("does not explain the same line twice", () => {
    expect(explain(out)).toBe(out);
  });
  it("leaves a broken script alone for Fix it", () => {
    const broken = "<!doctype html>\n<html><body>\n<script>\n  let = ;\n</script>\n</body></html>";
    expect(explain(broken)).toContain("\n  let = ;\n");
  });
  it("is safe on every game we have, and uses no rude words", () => {
    const games = [BARE, FAKE_GAME, ...STARTERS.map((s) => readFileSync(`public/starters/${s.id}.html`, "utf8"))];
    for (const game of games) {
      const done = explain(game);
      expect(stripComments(done)).toBe(stripComments(game));
      expect(hasBadWords(done)).toBe(false);
      expect(done.length).toBeLessThan(40_000);
    }
  });
});
