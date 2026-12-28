"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { LIMITS } from "@/lib/protocol";

const IDEAS = ["a cat that jumps over cakes", "a space game where I feed aliens", "a piano with animal sounds"];
const CHANGES = ["make it more colorful", "make it faster", "add a score"];

type Props = {
  hasGame: boolean;
  busy: boolean;
  onAsk: (action: "new" | "change", prompt: string) => void;
  onCancel: () => void;
};

export function PromptBox({ hasGame, busy, onAsk, onCancel }: Props) {
  const [text, setText] = useState("");

  // The box grows with the text, up to 8 lines, then scrolls.
  const lines = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 45)), 0);

  function ask(action: "new" | "change") {
    const prompt = text.trim();
    if (!prompt || busy) return;
    onAsk(action, prompt);
    setText("");
  }

  // Enter sends, like before. Shift+Enter starts a new line.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    // With a game open, Enter changes it. Studio spots requests for a new game.
    ask(hasGame ? "change" : "new");
  }

  return (
    <form className="prompt" onSubmit={submit}>
      <label htmlFor="ask">{hasGame ? "What should we change?" : "What game do you want?"}</label>
      <div className="prompt-row">
        <textarea
          id="ask"
          rows={Math.min(8, lines)}
          onKeyDown={onKeyDown}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={LIMITS.prompt}
          placeholder={hasGame ? "Make the pieces pink…" : "Build me a chess game…"}
          autoComplete="off"
        />
        {busy ? (
          <button type="button" className="big stop" onClick={onCancel}>
            ✋ Stop
          </button>
        ) : hasGame ? (
          <>
            <button type="button" className="big go" onClick={() => ask("change")}>
              🔧 Change it
            </button>
            <button type="button" className="big" onClick={() => ask("new")}>
              ✨ New game
            </button>
          </>
        ) : (
          <button type="submit" className="big go">
            ✨ Make it!
          </button>
        )}
      </div>
      {text.length >= LIMITS.prompt && <p className="note">That is as long as it can be! Try making it shorter.</p>}
      <div className="ideas">
        {(hasGame ? CHANGES : IDEAS).map((idea) => (
          <button key={idea} type="button" className="chip" onClick={() => setText(idea)}>
            {idea}
          </button>
        ))}
      </div>
      <p className="note">🤖 A robot helper writes the games, not a person. Never type your name or where you live.</p>
    </form>
  );
}
