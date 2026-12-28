/**
 * Every game gets explained. The AI is asked to write comments, but it does not
 * always do it, so any line it left bare gets a simple one added here. No AI and
 * no quota are used. Only whole comment lines are added: the code is untouched.
 */
import { parse, type Node } from "acorn";
import { commentLines } from "./comments";
import { LIMITS } from "./protocol";

/** A syntax tree node with whatever fields its kind has. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tree = Node & { [key: string]: any };

const nameOf = (node: Tree | null | undefined): string =>
  !node ? "it"
  : node.type === "Identifier" ? node.name
  : node.type === "ThisExpression" ? "this"
  : node.type === "MemberExpression" ? (node.computed ? nameOf(node.object) : nameOf(node.property))
  : node.type === "PrivateIdentifier" ? node.name
  : "it";

const isFunction = (node: Tree | null | undefined) =>
  node?.type === "FunctionExpression" || node?.type === "ArrowFunctionExpression";

const functionText = (name: string) =>
  `"${name}" is a function: a set of steps with a name, so we can run them whenever we like.`;

function declaration(node: Tree): string {
  const [first] = node.declarations as Tree[];
  const names = (node.declarations as Tree[]).map((d) => d.id.name).filter(Boolean);
  if (!names.length) return "Take some values out and give each one its own name.";
  const [name] = names;
  const init = first.init as Tree | null;
  if (isFunction(init)) return functionText(name);
  if (names.length > 1) {
    return `Make some variables (boxes that remember things): ${names.join(", ")}.`;
  }
  const made = init?.type === "CallExpression" ? nameOf(init.callee) : "";
  if (made === "getElementById" || made === "querySelector") return `Find a part of the page and call it "${name}".`;
  if (made === "createElement") return `Make a new piece for the page and call it "${name}".`;
  if (made === "getContext") return `"${name}" is our paintbrush for drawing on the canvas.`;
  if (init?.type === "ArrayExpression") return `"${name}" is a list: many things kept in order.`;
  if (init?.type === "ObjectExpression") return `"${name}" keeps a few facts together in one place.`;
  return node.kind === "const"
    ? `Remember something and call it "${name}".`
    : `"${name}" is a variable: a box that remembers a value, which can change.`;
}

const CALLS: Record<string, string> = {
  addEventListener: "Wait for something to happen (like a key or a tap), then run these steps.",
  setInterval: "Run these steps again and again, like a ticking clock.",
  setTimeout: "Wait a little while, then run these steps.",
  requestAnimationFrame: "Ask the computer to draw the next picture very soon.",
  clearInterval: "Stop the ticking clock.",
  clearTimeout: "Cancel the waiting steps.",
  fillRect: "Paint a rectangle.",
  clearRect: "Wipe the drawing board clean.",
  fillText: "Write words or an emoji on the canvas.",
  drawImage: "Draw a picture on the canvas.",
  beginPath: "Start drawing a new shape.",
  arc: "Draw a round shape.",
  moveTo: "Lift the pen and move it to a starting spot.",
  lineTo: "Draw a line to the next spot.",
  fill: "Color in the shape.",
  stroke: "Draw the outline of the shape.",
  appendChild: "Put the new piece onto the page.",
  append: "Put something new onto the end.",
  push: "Add one more thing to the end of the list.",
  forEach: "Do these steps once for every thing in the list.",
  preventDefault: "Stop the browser from doing its usual thing, like scrolling.",
};

function expression(node: Tree): string {
  if (node.type === "AssignmentExpression") {
    if (node.left.type === "ArrayPattern" || node.left.type === "ObjectPattern") {
      return "Give several names new values in one go (handy for swapping).";
    }
    const target = nameOf(node.left);
    if (isFunction(node.right)) {
      return target.startsWith("on")
        ? "When this happens (like a click), run these steps."
        : functionText(target);
    }
    if (target === "textContent" || target === "innerText") return "Change the words shown on the screen.";
    if (target === "innerHTML") return "Change what is inside this part of the page.";
    if (target === "fillStyle" || target === "strokeStyle") return "Pick the paint color.";
    if (target === "font") return "Pick how big the writing is.";
    if (node.left.object?.property?.name === "style") return "Change how something looks on the screen.";
    if (node.operator === "+=") return `Add to "${target}".`;
    if (node.operator === "-=") return `Take away from "${target}".`;
    return `Put a new value into "${target}".`;
  }
  if (node.type === "UpdateExpression") {
    return `${node.operator === "++" ? "Add 1 to" : "Take 1 away from"} "${nameOf(node.argument)}".`;
  }
  if (node.type === "CallExpression") {
    const name = nameOf(node.callee);
    if (Object.hasOwn(CALLS, name)) return CALLS[name];
    if (node.callee.type === "Identifier") return `Run the steps called "${name}".`;
    return `Ask "${nameOf(node.callee.object)}" to do "${name}".`;
  }
  return "Do the next step.";
}

function describe(node: Tree): string | null {
  switch (node.type) {
    case "FunctionDeclaration":
      return functionText(node.id.name);
    case "ClassDeclaration":
      return `"${node.id.name}" is a class: a recipe for making things of the same kind.`;
    case "MethodDefinition":
      return `"${nameOf(node.key)}" is a skill that things made from this recipe have.`;
    case "VariableDeclaration":
      return declaration(node);
    case "ExpressionStatement":
      return node.directive ? null : expression(node.expression);
    case "IfStatement":
      return "A yes-or-no question. If the answer is yes, do the steps that follow.";
    case "SwitchStatement":
      return "Pick which steps to do, depending on the value.";
    case "ForStatement":
      return "A loop: repeat the steps inside, counting as we go.";
    case "ForOfStatement":
    case "ForInStatement":
      return "A loop: do the steps once for each thing.";
    case "WhileStatement":
    case "DoWhileStatement":
      return "A loop: keep repeating for as long as the answer is yes.";
    case "ReturnStatement":
      return node.argument ? "Give back the answer and stop here." : "Stop here: there is nothing more to do.";
    case "BreakStatement":
      return "Jump out of the loop now.";
    case "ContinueStatement":
      return "Skip ahead to the next turn of the loop.";
    default:
      return null;
  }
}

/** Calls visit for every node in the tree. */
function walk(node: Tree, visit: (node: Tree) => void) {
  visit(node);
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child.type === "string") walk(child, visit);
    }
  }
}

/** Adds notes for the JavaScript lines, numbered from the top of the whole page. */
function explainScript(script: string, firstLine: number, module: boolean, notes: Map<number, string>) {
  const endsWithComment = new Set<number>();
  let tree: Tree;
  try {
    tree = parse(script, {
      ecmaVersion: "latest",
      sourceType: module ? "module" : "script",
      locations: true,
      onComment: (_block, _text, _start, _end, from) => void (from && endsWithComment.add(from.line)),
    }) as Tree;
  } catch {
    return; // A game with a mistake keeps its code as it is, for "Fix it".
  }
  const lines = script.split("\n");
  walk(tree, (node) => {
    const { line, column } = node.loc!.start;
    // Only lines that begin with this step, and are not explained already.
    if (line === 1 || lines[line - 1].slice(0, column).trim() || endsWithComment.has(line)) return;
    const text = describe(node);
    if (text) notes.set(firstLine + line - 1, `// ${text}`);
  });
}

function styleText(selector: string): string {
  if (selector.startsWith("@keyframes")) return `An animation: it says how something moves.`;
  if (selector.startsWith("@media")) return "Special looks for some screen sizes.";
  if (/^(from|to|\d+%)/.test(selector)) return "One moment of the animation.";
  if (selector === "body") return "How the whole page looks.";
  if (selector === "canvas") return "How the drawing board looks.";
  if (selector === "button") return "How the buttons look.";
  if (/^#[\w-]+$/.test(selector)) return `How the part called "${selector.slice(1)}" looks.`;
  if (/^\.[\w-]+$/.test(selector)) return `How everything marked "${selector.slice(1)}" looks.`;
  return `How these look: ${selector.replace(/\*\//g, "")}`;
}

const TAGS: Record<string, string> = {
  head: "Facts about the page that you do not see on screen.",
  title: "The name of the game.",
  style: "Below is CSS: it chooses colors, sizes and places.",
  body: "Everything inside the body is what you can see.",
  canvas: "A canvas is a drawing board that JavaScript can paint on.",
  button: "A button you can click or tap.",
  div: "A div is a box that holds a part of the page.",
  h1: "A big heading.",
  h2: "A heading.",
  p: "A line of writing.",
  input: "A box or control you can use to choose or type.",
  script: "Below is JavaScript: the brain of the game. It runs from top to bottom.",
};

export function explain(html: string): string {
  const lines = html.split("\n");
  const skip = commentLines(lines);
  const notes = new Map<number, string>(); // line number, counting from 0
  let inside: "html" | "style" | "script" = "html";
  const said = new Set<string>(); // page and style notes are only worth saying once
  const once = (i: number, note: string) => {
    if (!said.has(note)) notes.set(i, note);
    said.add(note);
  };

  lines.forEach((line, i) => {
    const text = line.trim();
    const tag = /^<([a-z0-9]+)\b/i.exec(text)?.[1].toLowerCase();
    if (inside === "html" && tag && Object.hasOwn(TAGS, tag)) once(i, `<!-- ${TAGS[tag]} -->`);
    if (inside === "style") {
      const selector = /^([^{}/]+)\{/.exec(text)?.[1].trim();
      if (selector) once(i, `/* ${styleText(selector)} */`);
    }
    // Which language does the next line belong to?
    for (const [, closing, name] of line.matchAll(/<(\/?)(script|style)\b/gi)) {
      inside = closing ? "html" : (name.toLowerCase() as "script" | "style");
    }
  });

  for (const found of html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)) {
    const [, open, script] = found;
    if (/\btype\s*=\s*["']?(?!module|text\/javascript)[\w/+-]+/i.test(open)) continue;
    const firstLine = html.slice(0, found.index + open.length).split("\n").length - 1;
    explainScript(script, firstLine, /\btype\s*=\s*["']?module/i.test(open), notes);
  }

  // The same JavaScript note a few lines apart is noise, so say it once there.
  const recent = new Map<string, number>();
  for (const [i, note] of [...notes].sort((a, b) => a[0] - b[0])) {
    if (i - (recent.get(note) ?? -9) < 8) notes.delete(i);
    else recent.set(note, i);
  }

  const out: string[] = [];
  let explained = false; // was the last line with writing on it a comment?
  lines.forEach((line, i) => {
    const note = notes.get(i);
    if (note && !skip[i] && !explained) out.push(line.slice(0, line.length - line.trimStart().length) + note);
    out.push(line);
    if (line.trim()) explained = skip[i];
  });
  const result = out.join("\n");
  // A game that is too long could not be changed or shared afterwards.
  return result.length < LIMITS.code - 2000 ? result : html;
}
