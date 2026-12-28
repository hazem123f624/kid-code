"use client";

import { useRef, useState } from "react";
import { requestBuild } from "@/lib/build-client";
import { MESSAGES, type BuildRequest } from "@/lib/protocol";
import { testAndRepair } from "@/lib/playtest";
import { hostRoom, joinRoom, type Room } from "@/lib/room-client";
import { onlinePlayers } from "@/lib/sandbox";
import { findBase, matchStarter, wantsNewGame, type Starter } from "@/lib/starters";
import { saveGame, takeTurn, type SavedGame } from "@/lib/store";
import { CodePanel } from "./CodePanel";
import { GameWindow } from "./GameWindow";
import { PromptBox } from "./PromptBox";
import { StarterShelf } from "./StarterShelf";

/** A short name for "My games": the first line, without any "#" signs. */
const titleFrom = (prompt: string) => prompt.replace(/^[#*\s]+/, "").split("\n")[0].slice(0, 30);

export function Studio() {
  const [project, setProject] = useState<SavedGame | null>(null);
  const [draft, setDraft] = useState<string | null>(null); // code while the AI is typing
  const [running, setRunning] = useState<{ code: string; id: number } | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const studio = useRef<HTMLDivElement>(null);

  function run(code: string) {
    setRunning((last) => ({ code, id: (last?.id ?? 0) + 1 }));
    // On small screens the game is below the fold, so bring it into view.
    if (matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => studio.current?.scrollIntoView({ behavior: "smooth" }));
    }
  }

  // Opening any game leaves the online room: friends have the old one.
  function open(next: SavedGame, joined: Room | null = null) {
    setProject(next);
    setRoom(joined);
    setNotice("");
    run(next.code);
  }

  async function loadStarter(starter: Starter): Promise<SavedGame | null> {
    try {
      const response = await fetch(`/starters/${starter.id}.html`);
      if (!response.ok) throw new Error("missing");
      return { id: crypto.randomUUID(), title: starter.name, code: await response.text(), base: starter.id };
    } catch {
      setNotice(MESSAGES.oops);
      return null;
    }
  }

  async function openStarter(starter: Starter) {
    const game = await loadStarter(starter);
    if (game) open(game);
  }

  /** Saves and starts what the robot made. Without `current` it is a new game. */
  function keep(code: string, title: string, current: SavedGame | null) {
    const next = {
      id: current?.id ?? crypto.randomUUID(),
      title,
      code,
      base: current?.base,
    };
    saveGame(next);
    open(next);
  }

  async function build(body: BuildRequest, title: string, current: SavedGame | null) {
    if (!takeTurn()) {
      setNotice("You used all your robot turns for today! Play a game and come back tomorrow. 🌙");
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setNotice("");
    setStatus("🤖 Thinking…");

    let typed = "";
    let shown = 0;
    let made = ""; // a brand new game, waiting to be tested
    try {
      await requestBuild(
        body,
        (event) => {
          if (event.type === "start") {
            if (event.mode === "new") {
              setRunning(null);
              setRoom(null);
              setDraft(" ");
              setStatus("✍️ Writing your game…");
            } else {
              setStatus("🔧 Changing your game…");
            }
          } else if (event.type === "delta") {
            typed += event.text;
            if (Date.now() - shown > 80) {
              shown = Date.now();
              setDraft(typed);
            }
          } else if (event.type === "done") {
            if (body.action === "new") made = event.code;
            else keep(event.code, title, current);
          } else {
            setNotice(event.message);
          }
        },
        controller.signal,
      );
      if (made) {
        setDraft(made);
        const tested = await testAndRepair(body.prompt, made, controller.signal, setStatus);
        keep(tested.code, title, null);
        setNotice(
          tested.left
            ? "The test still found a problem 🐞 Tell the robot what looks wrong!"
            : tested.repaired
              ? "The robot tested your game and repaired something 🔧 Tell it if anything is still broken!"
              : tested.checked
                ? "The robot tested your game ✅ Tell it if anything is broken!"
                : "The robot could not double-check this one. Tell it if something is broken!",
        );
      }
    } catch {
      if (!controller.signal.aborted) setNotice(MESSAGES.oops);
    } finally {
      // If nothing new was made, the old game and code come back.
      setDraft(null);
      setStatus("");
      setBusy(false);
      setRunning((now) => now ?? (current ? { code: current.code, id: Date.now() } : null));
    }
  }

  async function ask(action: "new" | "change", prompt: string) {
    const starter = matchStarter(prompt);
    if (starter) return openStarter(starter);

    const base = findBase(prompt);
    const starting = action === "new" || !project || wantsNewGame(prompt);
    // A wish about a game we already have: change our tested game.
    const useBase = base && (starting || (base.id === "chess3" && project.base !== "chess3"));
    if (useBase) {
      const game = await loadStarter(base);
      if (!game) return;
      open(game);
      return build({ action: "change", prompt, code: game.code }, titleFrom(prompt), game);
    }
    if (starting) return build({ action: "new", prompt }, titleFrom(prompt), null);
    return build({ action: "change", prompt, code: project.code }, project.title, project);
  }

  async function host() {
    if (!project || !running) return;
    try {
      const made = await hostRoom(project.title, running.code);
      setNotice(`Tell your friends the room code: ${made.id} 🎉`);
      setRoom(made);
      run(running.code);
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  async function join(id: string) {
    try {
      const { title, code, ...joined } = await joinRoom(id);
      open({ id: crypto.randomUUID(), title, code }, joined);
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  function leave() {
    setRoom(null);
    if (running) run(running.code);
  }

  const code = draft ?? project?.code ?? "";

  return (
    <>
      <PromptBox hasGame={!!project} busy={busy} onAsk={(a, p) => void ask(a, p)} onCancel={() => abort.current?.abort()} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <StarterShelf busy={busy} onStarter={openStarter} onOpen={(game) => open(game)} onJoin={join} />
      <div className="studio" ref={studio}>
        <CodePanel
          code={code}
          writing={draft !== null}
          unrun={!!project && running?.code !== project.code}
          onChange={(next) => setProject((p) => (p ? { ...p, code: next } : p))}
          onRun={() => {
            if (!project) return;
            setRoom(null);
            run(project.code);
          }}
        />
        <GameWindow
          code={running?.code ?? null}
          runId={running?.id ?? 0}
          status={status}
          room={room}
          canHost={!room && !busy && !!running && onlinePlayers(running.code) > 0}
          onHost={() => void host()}
          onLeave={leave}
          onFix={(error) =>
            project && !busy && void build({ action: "fix", prompt: "", code: project.code, error }, project.title, project)
          }
          onStop={() => {
            setRoom(null);
            setRunning(null);
          }}
          onRestart={() => running && run(running.code)}
        />
      </div>
    </>
  );
}
