"use client";

import { html } from "@codemirror/lang-html";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorState } from "@codemirror/state";
import { basicSetup, EditorView } from "codemirror";
import { useEffect, useRef } from "react";

type Props = {
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
};

export default function Editor({ value, readOnly, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const changed = useRef(onChange);

  useEffect(() => {
    changed.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      extensions: [
        basicSetup,
        html(),
        oneDark,
        EditorView.lineWrapping,
        EditorState.readOnly.of(readOnly),
        EditorView.contentAttributes.of({ "aria-label": "Game code" }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !readOnly) changed.current(update.state.doc.toString());
        }),
      ],
    });
    view.current = editor;
    return () => editor.destroy();
  }, [readOnly]);

  // Show new code when it changes from outside, following along while the AI types.
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const current = editor.state.doc.toString();
    if (current === value) return;
    const appending = value.startsWith(current);
    editor.dispatch({
      changes: appending
        ? { from: current.length, insert: value.slice(current.length) }
        : { from: 0, to: current.length, insert: value },
    });
    if (readOnly) {
      editor.dispatch({ effects: EditorView.scrollIntoView(editor.state.doc.length) });
    }
  }, [value, readOnly]);

  return <div ref={host} className="editor" />;
}
