/**
 * Wraps a game's HTML before it goes into the sandboxed iframe.
 *
 * The iframe itself uses sandbox="allow-scripts" (and nothing else). This file
 * adds three more things: a no-network policy, a few stand-ins for browser
 * features that do not work in a sandbox, and a guard against endless loops.
 */
import { parse, type Node } from "acorn";

export const GAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

export const MESSAGE_SOURCE = "kid-code-game";

/** How a game is being played: which seat this player has in an online room. */
export type Seat = number | null;

export const APP_SOURCE = "kid-code-app";

// Runs inside the game, before any of the game's own code.
const runtime = (seat: Seat) => `
(function () {
  // The "kidcode" object lets a game play with friends online. The game never
  // touches the network itself: it asks the page around it to pass messages on.
  var listeners = [];
  window.kidcode = {
    online: ${seat !== null},
    me: ${seat === null ? "null" : Number(seat)},
    share: function (state) {
      if (this.online) parent.postMessage({ source: "${MESSAGE_SOURCE}", type: "share", state: JSON.stringify(state) }, "*");
    },
    onState: function (fn) {
      listeners.push(fn);
      if (this.online) parent.postMessage({ source: "${MESSAGE_SOURCE}", type: "ready" }, "*");
    }
  };
  addEventListener("message", function (e) {
    if (e.source !== parent || !e.data || e.data.source !== "${APP_SOURCE}") return;
    var state = JSON.parse(e.data.state);
    listeners.forEach(function (fn) { fn(state); });
  });

  var send = function (message) {
    parent.postMessage({ source: "${MESSAGE_SOURCE}", type: "error", message: String(message).slice(0, 200) }, "*");
  };
  addEventListener("error", function (e) { send(e.message); });
  addEventListener("unhandledrejection", function (e) { send(e.reason); });

  // Stops a loop that would freeze the page.
  var started = 0;
  window.__tick = function () {
    if (!started) {
      started = Date.now();
      setTimeout(function () { started = 0; }, 0);
    } else if (Date.now() - started > 3000) {
      throw new Error("The game got stuck in a loop that never ends");
    }
  };

  // Real storage is blocked in a sandbox, so keep things in memory instead.
  ["localStorage", "sessionStorage"].forEach(function (name) {
    var data = {};
    var store = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; },
      clear: function () { data = {}; }
    };
    try { Object.defineProperty(window, name, { value: store, configurable: true }); } catch (e) {}
  });

  // alert() is blocked in a sandbox, so show a friendly bubble instead.
  window.alert = function (text) {
    var box = document.createElement("div");
    box.textContent = String(text);
    box.style.cssText = "position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:99999;background:#fff;color:#222;border:3px solid #7c5cff;border-radius:16px;padding:12px 20px;font:bold 18px sans-serif;cursor:pointer";
    box.onclick = function () { box.remove(); };
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 4000);
  };
})();
`;

type AnyNode = Node & Record<string, unknown>;

const LOOPS = new Set([
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement",
]);

/** Adds a __tick() call at the start of every loop body. */
export function guardLoops(script: string, isModule = false): string {
  let tree: AnyNode;
  try {
    tree = parse(script, {
      ecmaVersion: "latest",
      sourceType: isModule ? "module" : "script",
    }) as unknown as AnyNode;
  } catch {
    return script; // Broken code: let the browser report the real error.
  }

  const inserts: { at: number; text: string }[] = [];
  const stack: AnyNode[] = [tree];
  while (stack.length) {
    const node = stack.pop()!;
    if (LOOPS.has(node.type)) {
      const body = node.body as AnyNode;
      if (body.type === "BlockStatement") {
        inserts.push({ at: body.start + 1, text: "__tick();" });
      } else {
        inserts.push({ at: body.start, text: "{__tick();" });
        inserts.push({ at: body.end, text: "}" });
      }
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof (child as AnyNode).type === "string") {
          stack.push(child as AnyNode);
        }
      }
    }
  }

  inserts.sort((a, b) => b.at - a.at);
  let out = script;
  for (const { at, text } of inserts) {
    out = out.slice(0, at) + text + out.slice(at);
  }
  return out;
}

const SCRIPT_TAG = /(<script\b([^>]*)>)([\s\S]*?)(<\/script\s*>)/gi;

/** How many friends can play this game online (0 means it cannot). */
export function onlinePlayers(html: string): number {
  const found = /<meta\s+name=["']kidcode-players["']\s+content=["'](\d)["']/i.exec(html);
  const players = Number(found?.[1] ?? 0);
  return players >= 2 && players <= 4 ? players : 0;
}

/** `tester` is an extra script for the unseen test run (see playtest.ts). */
export function wrapGame(html: string, seat: Seat = null, tester = ""): string {
  const guarded = html.replace(SCRIPT_TAG, (whole, open, attrs, body, close) => {
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    const isJs = !type || type === "module" || type.includes("javascript");
    return isJs ? open + guardLoops(body, type === "module") + close : whole;
  });

  return (
    "<!doctype html>" +
    `<meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta http-equiv="Content-Security-Policy" content="${GAME_CSP}">` +
    // Lets a canvas shrink to make room for the buttons under it.
    `<style>canvas{min-height:0;min-width:0}</style>` +
    `<script>${runtime(seat)}</script>` +
    (tester && `<script>${tester}</script>`) +
    guarded.replace(/^\s*<!doctype[^>]*>/i, "")
  );
}
