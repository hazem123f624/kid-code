import type { Metadata } from "next";
import Link from "next/link";
import { ContactButton } from "@/components/ContactButton";

export const metadata: Metadata = { title: "Kid Code: for grown-ups" };

export default function GrownUps() {
  return (
    <main>
      <nav className="top-links justify-end">
        <Link className="pill" href="/">
          🎮 Back to games
        </Link>
        <ContactButton />
      </nav>
      <article className="page">
        <h1>For parents and teachers</h1>
        <p>
          Kid Code lets children describe a game and play it. An <strong>AI model, not a person</strong>, writes the code.
          AI can make mistakes, so please stay nearby and look at what your child makes.
        </p>

        <h2>What happens to what a child types</h2>
        <ul>
          <li>
            The request, and the game code when testing or changing a game, is sent to{" "}
            <a href="https://groq.com/privacy-policy" rel="noreferrer" target="_blank">
              Groq
            </a>
            , the company that runs the AI models.
          </li>
          <li>This app has no accounts, and it does not save or log what children type into the robot box.</li>
          <li>The companies that host the site and run the AI may keep technical logs, such as IP addresses.</li>
          <li>Saved games and the daily turn counter stay in this browser. Clearing browser data removes them.</li>
          <li>The app sets no advertising or tracking cookies.</li>
        </ul>

        <h2>Playing online with friends</h2>
        <ul>
          <li>Only happens when a child presses the Online button or types a friend&apos;s room code.</li>
          <li>Anyone who has the six-character room code can join, so share it only with people you know.</li>
          <li>
            The game&apos;s code and moves are kept on our server for up to two hours after the last move. There are no
            names, accounts or chat.
          </li>
          <li>
            A friend sees your game as you made it, including anything typed into the code. A word filter checks it, but
            it cannot catch everything.
          </li>
        </ul>

        <h2>Safety steps</h2>
        <ul>
          <li>A word filter and a second AI model check each request before a game is made.</li>
          <li>Games run in a locked box that is set up to block network requests and links to other sites.</li>
          <li>Each browser gets a limited number of AI turns a day.</li>
        </ul>
        <p>No filter is perfect. If you see something that should not be there, stop using the app and tell its owner.</p>

        <h2>Good habits to teach</h2>
        <ul>
          <li>Never type a name, address, school, phone number or password.</li>
          <li>If something on the screen feels upsetting or odd, tell a grown-up.</li>
        </ul>

        <p className="mt-6">
          <Link href="/">← Back to making games</Link>
        </p>
      </article>
    </main>
  );
}
