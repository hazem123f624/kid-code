import type { ReactNode } from "react";

/** A friendly terminal-style window. */
export function Window({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="window" aria-label={title}>
      <header className="window-bar">
        <span className="dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <h2>{title}</h2>
        <div className="window-actions">{actions}</div>
      </header>
      <div className="window-body">{children}</div>
    </section>
  );
}
