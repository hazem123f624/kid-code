import type { BuildEvent, BuildRequest } from "./protocol";

/** Calls /api/build and hands each event to onEvent as it arrives. */
export async function requestBuild(body: BuildRequest, onEvent: (e: BuildEvent) => void, signal: AbortSignal) {
  const response = await fetch("/api/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 429) {
    onEvent({ type: "problem", kind: "resting", message: "Slow down a little, then try again. 🐢" });
    return;
  }
  if (!response.ok || !response.body) throw new Error(`build ${response.status}`);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      if (!line) continue;
      const event = JSON.parse(line) as BuildEvent;
      finished ||= event.type === "done" || event.type === "problem";
      onEvent(event);
    }
  }
  if (!finished) throw new Error("build stopped early");
}
