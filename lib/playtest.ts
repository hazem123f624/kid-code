/**
 * Tests a brand new game before the child gets it:
 *  1. plays it in a hidden sandbox (keys, taps, buttons) and notes any crash,
 *  2. asks the AI to review it and repair what is broken,
 *  3. plays the repaired game again and keeps it only if it is no worse.
 */
import { requestBuild } from "./build-client";
import { LIMITS } from "./protocol";
import { MESSAGE_SOURCE, wrapGame } from "./sandbox";

export const LOOKS = {
  fit: "Buttons or parts are cut off outside the window, make everything fit inside it",
  plain: "Looks plain: characters and items are only boxes and circles, use emoji and a scene",
  buttons: "Buttons look plain or are too small, make them big, rounded and colorful",
};

/** Runs inside the hidden game and presses everything a child might press. */
export const TESTER = `
(function () {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var tap = function (el, x, y) {
    if (!el) return;
    var at = { bubbles: true, cancelable: true, clientX: x, clientY: y };
    el.dispatchEvent(new PointerEvent("pointerdown", at));
    el.dispatchEvent(new MouseEvent("mousedown", at));
    el.dispatchEvent(new PointerEvent("pointerup", at));
    el.dispatchEvent(new MouseEvent("mouseup", at));
    el.dispatchEvent(new MouseEvent("click", at));
  };
  // Watch what the game paints, to tell real pictures from plain shapes.
  var painted = { shapes: false, pictures: false };
  var draw = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  var watch = function (name, note) {
    var original = draw && draw[name];
    if (original) draw[name] = function () { note(arguments); return original.apply(this, arguments); };
  };
  var picture = function () { painted.pictures = true; };
  var shape = function () { painted.shapes = true; };
  watch("drawImage", picture);
  watch("bezierCurveTo", picture);
  watch("quadraticCurveTo", picture);
  watch("arc", shape);
  watch("fillRect", shape);
  watch("fillText", function (args) {
    // A word with an emoji is a label. An emoji on its own is a character.
    var text = String(args[0]);
    if (/\\p{Extended_Pictographic}/u.test(text) && !/[A-Za-z0-9]/.test(text)) painted.pictures = true;
  });

  /** What a grown-up would notice about how the game looks. */
  var looks = function () {
    var found = [];
    var page = document.documentElement;
    var cut = Array.prototype.some.call(document.querySelectorAll("button"), function (button) {
      var box = button.getBoundingClientRect();
      return box.width > 0 && (box.bottom > innerHeight + 8 || box.right > innerWidth + 8 || box.top < -8 || box.left < -8);
    });
    if (cut || page.scrollHeight > innerHeight + 8 || page.scrollWidth > innerWidth + 8) found.push("${LOOKS.fit}");
    var plain = document.querySelector("canvas")
      ? painted.shapes && !painted.pictures
      : !document.querySelector("svg, img") && !/\\p{Extended_Pictographic}/u.test(document.body.innerText);
    if (plain) found.push("${LOOKS.plain}");
    var bare = Array.prototype.some.call(document.querySelectorAll("button"), function (button) {
      var box = button.getBoundingClientRect();
      if (!box.width) return false;
      return getComputedStyle(button).borderTopStyle === "outset" || box.width < 36 || box.height < 36;
    });
    if (bare) found.push("${LOOKS.buttons}");
    return found;
  };
  var empty = function () {
    if (document.body.innerText.trim()) return false;
    var seen = Array.prototype.filter.call(document.body.querySelectorAll("*:not(script):not(style)"), function (e) {
      var box = e.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    });
    return seen.every(function (e) {
      if (e.tagName !== "CANVAS") return false;
      var paint = e.width && e.height && e.getContext("2d");
      if (!paint) return false;
      var pixels = paint.getImageData(0, 0, e.width, e.height).data;
      for (var i = 3; i < pixels.length; i += 4) if (pixels[i]) return false;
      return true;
    });
  };
  addEventListener("load", async function () {
    await wait(400);
    var keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", " ", "Enter", "j", "k", "l", "e", "c", "1", "2"];
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var code = key === " " ? "Space" : key.length > 1 ? key : key >= "0" && key <= "9" ? "Digit" + key : "Key" + key.toUpperCase();
      var press = { key: key, code: code, bubbles: true, cancelable: true };
      document.body.dispatchEvent(new KeyboardEvent("keydown", press));
      await wait(40);
      document.body.dispatchEvent(new KeyboardEvent("keyup", press));
    }
    for (var row = 1; row <= 4; row++) {
      for (var col = 1; col <= 4; col++) {
        var x = innerWidth * col / 5, y = innerHeight * row / 5;
        tap(document.elementFromPoint(x, y), x, y);
        await wait(40);
      }
    }
    var buttons = Array.prototype.slice.call(document.querySelectorAll("button"), 0, 12);
    for (var b = 0; b < buttons.length; b++) {
      var place = buttons[b].getBoundingClientRect();
      tap(buttons[b], place.x + place.width / 2, place.y + place.height / 2);
      await wait(60);
    }
    await wait(800);
    parent.postMessage({ source: "${MESSAGE_SOURCE}", type: "tested", blank: empty(), looks: looks() }, "*");
  });
})();
`;

/** Plays the game unseen and returns up to three things that went wrong, crashes first. */
export function playTest(code: string, signal: AbortSignal): Promise<string[]> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.className = "playtest";
    const found = new Set<string>();
    const finish = () => {
      clearTimeout(timer);
      removeEventListener("message", listen);
      signal.removeEventListener("abort", finish);
      frame.remove();
      resolve([...found].slice(0, 3));
    };
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.data?.source !== MESSAGE_SOURCE) return;
      if (event.data.type === "error") found.add(String(event.data.message));
      if (event.data.type !== "tested") return;
      if (event.data.blank) found.add("The game screen stays empty");
      else (event.data.looks as string[] | undefined)?.forEach((note) => found.add(String(note)));
      finish();
    };
    const timer = setTimeout(finish, 12_000);
    addEventListener("message", listen);
    signal.addEventListener("abort", finish);
    frame.srcdoc = wrapGame(code, null, TESTER);
    document.body.appendChild(frame);
  });
}

/** `left` is true when the test run still saw a problem in the game handed over. */
export type Tested = { code: string; checked: boolean; repaired: boolean; left: boolean };

/** Never throws: if testing is not possible, the child still gets the game. */
export async function testAndRepair(
  prompt: string,
  code: string,
  signal: AbortSignal,
  onStatus: (text: string) => void,
): Promise<Tested> {
  onStatus("🎮 Playing your game to test it…");
  const found = await playTest(code, signal);
  const asMade = { code, checked: false, repaired: false, left: found.length > 0 };
  if (signal.aborted) return asMade;

  onStatus("🎨 Fixing bugs and making it look good…");
  let better = "";
  try {
    const body = { action: "check" as const, prompt, code, error: found.join("; ").slice(0, LIMITS.error) };
    await requestBuild(body, (event) => event.type === "done" && (better = event.code), signal);
  } catch {
    // Offline or stopped: keep the game as it is.
  }
  if (!better) return asMade;
  if (better === code) return { ...asMade, checked: true };

  // A repair must not break something that worked before.
  const after = await playTest(better, signal);
  const worse = after.some((problem) => !found.includes(problem));
  return worse ? asMade : { code: better, checked: true, repaired: true, left: after.length > 0 };
}
