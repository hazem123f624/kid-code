"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { STARTERS, type Starter } from "@/lib/starters";
import { noGames, removeGame, savedGames, watchGames, type SavedGame } from "@/lib/store";

type Props = {
  busy: boolean;
  onStarter: (starter: Starter) => void;
  onOpen: (game: SavedGame) => void;
  onJoin: (room: string) => void;
};

export function StarterShelf({ busy, onStarter, onOpen, onJoin }: Props) {
  const [room, setRoom] = useState("");
  const mine = useSyncExternalStore(watchGames, savedGames, noGames);

  function join(event: FormEvent) {
    event.preventDefault();
    if (room.length === 6 && !busy) onJoin(room);
  }

  return (
    <nav className="shelf" aria-label="Games">
      <div className="shelf-row">
        {STARTERS.map((starter) => (
          <button key={starter.id} className="card" disabled={busy} onClick={() => onStarter(starter)}>
            <span aria-hidden="true">{starter.emoji}</span>
            {starter.name}
          </button>
        ))}
      </div>
      {mine.length > 0 && (
        <div className="shelf-row">
          <strong>My games:</strong>
          {mine.map((game) => (
            <span key={game.id} className="saved">
              <button disabled={busy} onClick={() => onOpen(game)}>
                {game.title}
              </button>
              <button aria-label={`Delete ${game.title}`} disabled={busy} onClick={() => removeGame(game.id)}>
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <form className="shelf-row join" onSubmit={join}>
        <label htmlFor="room">🌍 Join a friend:</label>
        <input
          id="room"
          value={room}
          onChange={(e) => setRoom(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          maxLength={6}
          placeholder="ROOM CODE"
          autoComplete="off"
        />
        <button className="small go" disabled={busy || room.length !== 6}>
          Join
        </button>
      </form>
    </nav>
  );
}
