/**
 * Runs the real AI code path for brand new games against a stand-in for Groq,
 * so no key or quota is needed. It checks the plumbing, not what the AI writes.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/build/route";
import { stripComments } from "@/lib/comments";

type Sent = { model: string; messages: { content: string }[]; max_completion_tokens: number; stream?: boolean };

const GAME = '<!doctype html>\n<html><body><script>\nlet car = "🏎️";\n</script></body></html>';

let server: Server;
let sent: Sent[] = [];
let plan: { safety: string; game: string; finish: string; busy: string[] };

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      const asked = JSON.parse(body) as Sent;
      sent.push(asked);
      if (plan.busy.includes(asked.model)) {
        response.writeHead(429, { "Content-Type": "application/json" });
        return response.end('{"error":{"message":"slow down"}}');
      }
      if (!asked.stream) {
        response.writeHead(200, { "Content-Type": "application/json" });
        return response.end(JSON.stringify({ choices: [{ message: { content: plan.safety } }] }));
      }
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      for (let i = 0; i < plan.game.length; i += 20) {
        const choice = { delta: { content: plan.game.slice(i, i + 20) }, finish_reason: null };
        response.write(`data: ${JSON.stringify({ choices: [choice] })}\n\n`);
      }
      response.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: plan.finish }] })}\n\n`);
      response.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  process.env.GROQ_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.GROQ_API_KEY = "stand-in";
  delete process.env.FAKE_AI;
});

afterAll(() => {
  server.close();
  delete process.env.GROQ_BASE_URL;
  delete process.env.GROQ_API_KEY;
});

beforeEach(() => {
  sent = [];
  plan = { safety: "SAFE", game: GAME, finish: "stop", busy: [] };
});

type Event = { type: string; kind?: string; code?: string; mode?: string };

async function ask(prompt: string): Promise<Event[]> {
  const response = await POST(
    new Request("http://kid.test/api/build", {
      method: "POST",
      headers: { origin: "http://kid.test", host: "kid.test" },
      body: JSON.stringify({ action: "new", prompt }),
    }),
  );
  return (await response.text()).trim().split("\n").map((line) => JSON.parse(line) as Event);
}

describe("building a brand new game", () => {
  it("checks the wish, then streams a whole new page", async () => {
    const events = await ask("a car racing game with flying cows");
    expect(events[0]).toMatchObject({ type: "start", mode: "new" });
    expect(events.filter((e) => e.type === "delta").length).toBeGreaterThan(2);
    expect(events.at(-1)?.type).toBe("done");
    // The AI wrote no comment, so the app added one.
    expect(events.at(-1)?.code).toContain('// "car" is a variable');
    expect(stripComments(events.at(-1)!.code!)).toBe(stripComments(GAME + "\n"));

    const [safety, builder] = sent;
    expect(safety.model).toBe("openai/gpt-oss-20b");
    expect(builder.model).toBe("openai/gpt-oss-120b");
    expect(builder.messages[0].content).toContain("ANY kind of game");
    expect(builder.messages[0].content).toContain("one comment line for every two lines");
    expect(builder.messages[1].content).toBe("a car racing game with flying cows");
    expect(builder.max_completion_tokens).toBeGreaterThanOrEqual(6000);
  });
  it("switches to the spare model when the first is busy", async () => {
    plan.busy = ["openai/gpt-oss-120b"];
    expect((await ask("a bakery game")).at(-1)?.type).toBe("done");
    expect(sent.at(-1)?.model).toBe("qwen/qwen3.8-27b");
  });
  it("says the robot is resting when both are busy", async () => {
    plan.busy = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"];
    expect((await ask("a bakery game")).at(-1)).toMatchObject({ type: "problem", kind: "resting" });
  });
  it("does not hand over half a game", async () => {
    plan.game = GAME.slice(0, 40);
    plan.finish = "length";
    expect((await ask("an enormous game")).at(-1)).toMatchObject({ type: "problem", kind: "too-big" });
  });
  it("builds nothing when the safety check says no", async () => {
    plan.safety = "UNSAFE";
    expect((await ask("something sneaky")).at(-1)).toMatchObject({ type: "problem", kind: "blocked" });
    expect(sent).toHaveLength(1);
  });
});

describe("testing a game that was just written", () => {
  const check = async (error = "") => {
    const response = await POST(
      new Request("http://kid.test/api/build", {
        method: "POST",
        headers: { origin: "http://kid.test", host: "kid.test" },
        body: JSON.stringify({ action: "check", prompt: "a car game", code: GAME, error }),
      }),
    );
    return (await response.text()).trim().split("\n").map((line) => JSON.parse(line) as Event);
  };

  it("keeps the game when the AI says it is fine", async () => {
    plan.game = "OK";
    expect((await check()).at(-1)).toMatchObject({ type: "done", code: GAME });
    expect(sent.at(-1)?.messages[0].content).toContain("TESTER");
  });
  it("applies the repair and passes on what the test run found", async () => {
    plan.game = '<<<<<<< SEARCH\nlet car = "🏎️";\n=======\nlet car = "🚗";\n>>>>>>> REPLACE';
    expect((await check("x is not defined")).at(-1)?.code).toContain("🚗");
    expect(sent.at(-1)?.messages[1].content).toContain("x is not defined");
  });
  it("does not call a game tested when the repair does not fit", async () => {
    plan.game = "<<<<<<< SEARCH\nnot in the file\n=======\nx\n>>>>>>> REPLACE";
    expect((await check()).at(-1)).toMatchObject({ type: "problem", kind: "confused" });
  });
});
