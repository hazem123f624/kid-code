import { isSafe, outputBudget, Resting, TooBig, writeCode, type ChatMessage } from "@/lib/ai";
import { applyEdits, extractHtml, parseEdits } from "@/lib/edits";
import { drip, FAKE_GAME, fakeEdit } from "@/lib/fake";
import { explain } from "@/lib/explain";
import { fromOurPage } from "@/lib/origin";
import {
  CHANGE_PROMPT,
  changeRequest,
  CHECK_PROMPT,
  checkMessage,
  fixRequest,
  NEW_GAME_PROMPT,
} from "@/lib/prompts";
import { LIMITS, MESSAGES, type BuildEvent, type BuildRequest, type ProblemKind } from "@/lib/protocol";
import { checkRequest, hasBadWords } from "@/lib/safety";

export const maxDuration = 60;

function readRequest(body: unknown): BuildRequest | null {
  const { action, prompt = "", code, error } = (body ?? {}) as Partial<BuildRequest>;
  if (action !== "new" && action !== "change" && action !== "fix" && action !== "check") return null;
  if (typeof prompt !== "string" || prompt.length > LIMITS.prompt) return null;
  if (action !== "fix" && !prompt.trim()) return null;
  if (action !== "new" && (typeof code !== "string" || !code || code.length > LIMITS.code)) return null;
  if (action === "fix" && (typeof error !== "string" || !error)) return null;
  if (error !== undefined && typeof error !== "string") return null;
  return { action, prompt: prompt.trim(), code, error: error?.slice(0, LIMITS.error) };
}

export async function POST(request: Request) {
  if (!fromOurPage(request)) return new Response("Forbidden", { status: 403 });
  const input = readRequest(await request.json().catch(() => null));
  if (!input) return new Response("Bad request", { status: 400 });

  const encoder = new TextEncoder();
  const stop = new AbortController();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: BuildEvent) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      const problem = (kind: ProblemKind, message = MESSAGES[kind]) =>
        send({ type: "problem", kind, message });
      try {
        await build(input, send, problem, stop.signal);
      } catch (error) {
        if (stop.signal.aborted) return;
        if (error instanceof Resting) problem("resting");
        else if (error instanceof TooBig) problem("too-big");
        else {
          // Log the kind of failure only, never what the child typed.
          console.error("build failed:", error instanceof Error ? error.name : "unknown");
          problem("oops");
        }
      }
      if (!stop.signal.aborted) controller.close();
    },
    cancel() {
      stop.abort();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function build(
  { action, prompt, code = "", error = "" }: BuildRequest,
  send: (event: BuildEvent) => void,
  problem: (kind: ProblemKind, message?: string) => void,
  signal: AbortSignal,
) {
  const typed = action === "fix" ? error : prompt;
  // Error messages often hold long numbers, so only words are checked there.
  const verdict = action === "fix" ? { ok: !hasBadWords(typed), kind: "blocked" as const } : checkRequest(typed);
  if (!verdict.ok) return problem(verdict.kind, "message" in verdict ? verdict.message : undefined);
  if (action === "check" && hasBadWords(error)) return problem("blocked");

  const fake = process.env.FAKE_AI === "1";
  if (!fake && !process.env.GROQ_API_KEY) return problem("setup");
  if (!fake && !(await isSafe(typed))) return problem("blocked");

  const mode = action === "new" ? "new" : "edit";
  const system = { new: NEW_GAME_PROMPT, change: CHANGE_PROMPT, fix: CHANGE_PROMPT, check: CHECK_PROMPT }[action];
  const content = {
    new: () => prompt,
    change: () => changeRequest(code, prompt),
    fix: () => fixRequest(code, error),
    check: () => checkMessage(code, prompt, error),
  }[action]();
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content },
  ];
  let answer = "";
  const ask = async (request: ChatMessage[]) => {
    const source = fake
      ? drip(mode === "new" ? FAKE_GAME : action === "check" ? "OK" : fakeEdit(code))
      : writeCode(request, outputBudget(request, mode), signal, mode === "new" || action === "check");
    answer = "";
    for await (const text of source) {
      answer += text;
      if (mode === "new") send({ type: "delta", text });
    }
    // A full page is accepted even when edits were asked for.
    return mode === "new" ? extractHtml(answer) : (applyEdits(code, parseEdits(answer)) ?? extractHtml(answer));
  };

  send({ type: "start", mode });
  let result = await ask(messages);
  // The tester says OK when there is nothing to repair.
  if (!result && action === "check" && /^\W*ok\b/i.test(answer)) return send({ type: "done", code });
  if (!result && mode === "edit" && action !== "check" && !fake) {
    // The edits did not fit the file. Give the AI one more try.
    const [system, user] = messages;
    const reminder = "\n\nCopy every SEARCH line exactly from the file, and pick lines that appear only once.";
    result = await ask([system, { role: "user", content: user.content + reminder }]);
  }
  if (!result) return problem("confused");
  if (hasBadWords(result) && !hasBadWords(code)) return problem("blocked");
  // Whatever the AI left unexplained gets a comment before the child sees it.
  send({ type: "done", code: explain(result) });
}
