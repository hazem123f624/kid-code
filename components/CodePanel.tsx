"use client";

import dynamic from "next/dynamic";
import { Window } from "./Window";

// The editor is large, so it is only downloaded when there is code to show.
const Editor = dynamic(() => import("./Editor"), {
  ssr: false,
  loading: () => <p className="empty">Opening the code…</p>,
});

type Props = {
  code: string;
  writing: boolean;
  unrun: boolean;
  onChange: (code: string) => void;
  onRun: () => void;
};

export function CodePanel({ code, writing, unrun, onChange, onRun }: Props) {
  return (
    <Window
      title="💻 Code"
      actions={
        code && !writing ? (
          <button className={unrun ? "small go pulse" : "small go"} onClick={onRun}>
            ▶ Run
          </button>
        ) : null
      }
    >
      {code ? (
        <Editor value={code} readOnly={writing} onChange={onChange} />
      ) : (
        <p className="empty">Your code will appear here ✨</p>
      )}
    </Window>
  );
}
