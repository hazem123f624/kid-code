"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { linkRoom, type Room } from "@/lib/room-client";
import { APP_SOURCE, MESSAGE_SOURCE, wrapGame } from "@/lib/sandbox";
import { Window } from "./Window";

type Props = {
  /** The code being played, or null when stopped. */
  code: string | null;
  /** Changes every time Run is pressed, to restart the game. */
  runId: number;
  status: string;
  /** Set while playing with friends online. */
  room: Room | null;
  canHost: boolean;
  onHost: () => void;
  onLeave: () => void;
  onFix: (error: string) => void;
  onStop: () => void;
  onRestart: () => void;
};

export function GameWindow({ code, runId, status, room, canHost, onHost, onLeave, onFix, onStop, onRestart }: Props) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <Window
      title="🎮 Game"
      actions={
        code ? (
          <>
            {canHost && (
              <button className="small go" onClick={onHost}>
                🌍 Online
              </button>
            )}
            <button className="small" onClick={onRestart}>
              🔄 Again
            </button>
            <button className="small" onClick={() => void box.current?.requestFullscreen?.()}>
              ⛶ Big
            </button>
            <button className="small stop" onClick={onStop}>
              ■ Stop
            </button>
          </>
        ) : null
      }
    >
      <div ref={box} className="screen">
        {code ? (
          <Game key={runId} code={code} room={room} onLeave={onLeave} onFix={onFix} />
        ) : (
          <p className="empty">Your game will appear here 🎈</p>
        )}
        {status && (
          <p className="status" role="status">
            {status}
          </p>
        )}
      </div>
    </Window>
  );
}

type GameProps = {
  code: string;
  room: Room | null;
  onLeave: () => void;
  onFix: (error: string) => void;
};

function Game({ code, room, onLeave, onFix }: GameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [error, setError] = useState("");
  const [players, setPlayers] = useState(room?.players ?? 0);
  const [trouble, setTrouble] = useState("");
  const seat = room?.seat ?? null;
  const page = useMemo(() => wrapGame(code, seat), [code, seat]);

  useEffect(() => {
    const link =
      room &&
      linkRoom(room, {
        state: (state) => frame.current?.contentWindow?.postMessage({ source: APP_SOURCE, state }, "*"),
        players: (count) => {
          setPlayers(count);
          setTrouble("");
        },
        problem: setTrouble,
      });
    const listen = (event: MessageEvent) => {
      // Only trust messages from our own game frame.
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.source !== MESSAGE_SOURCE) return;
      if (event.data.type === "ready") link?.ready();
      else if (event.data.type === "share") void link?.share(String(event.data.state));
      else if (event.data.type === "error") setError((first) => first || String(event.data.message));
    };
    addEventListener("message", listen);
    return () => {
      removeEventListener("message", listen);
      link?.stop();
    };
  }, [room]);

  return (
    <>
      {room && (
        <div className="room" role="status">
          <span>
            Room code <strong>{room.id}</strong> · {players} of {room.seats} players
            {trouble && <em> · {trouble}</em>}
          </span>
          <button className="small stop" onClick={onLeave}>
            Leave
          </button>
        </div>
      )}
      <iframe
        ref={frame}
        title="Your game"
        sandbox="allow-scripts"
        srcDoc={page}
        onLoad={() => frame.current?.focus()}
      />
      {error && (
        <div className="oops" role="alert">
          <p>
            <strong>Your game hit a bug! 🐞</strong>
            <br />
            <small>{error}</small>
          </p>
          <button className="small go" onClick={() => onFix(error)}>
            🔧 Fix it
          </button>
        </div>
      )}
    </>
  );
}
