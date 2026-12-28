import Link from "next/link";
import { ContactButton } from "@/components/ContactButton";
import { Studio } from "@/components/Studio";

export default function Home() {
  return (
    <main>
      <header className="top">
        <h1>
          <span aria-hidden="true">🤖</span> Kid Code
        </h1>
        <nav className="top-links">
          <Link className="pill" href="/grown-ups">
            👪 For grown-ups
          </Link>
          <ContactButton />
        </nav>
      </header>
      <p className="about">
        <strong>Dream it, then play it!</strong> Tell the robot helper about a game, like “a frog that jumps over logs”,
        and watch it write the code. Play it, ask for changes, and read the friendly comments to learn how it works.
        Start with a ready-made game such as chess, and play with friends.
      </p>
      <Studio />
    </main>
  );
}
