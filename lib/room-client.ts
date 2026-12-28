/** The browser side of an online room. */

export type Room = { id: string; token: string; seat: number; seats: number; players: number };

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const slow = response.status === 429 ? "Slow down a little, then try again. 🐢" : undefined;
    throw new Error(data.message ?? slow ?? "Oops, something went wrong.");
  }
  return data as T;
}

export const hostRoom = (title: string, code: string) =>
  send<Room>("/api/rooms", { method: "POST", body: JSON.stringify({ title, code }) });

export const joinRoom = (id: string) =>
  send<Room & { title: string; code: string }>(`/api/rooms/${encodeURIComponent(id)}/join`, { method: "POST" });

type Update = { version: number; state?: string | null; players: number };

/**
 * Keeps one running game in step with its room: asks often for news, and sends
 * this player's moves in order.
 */
export function linkRoom(
  room: Room,
  handlers: { state(json: string): void; players(count: number): void; problem(message: string): void },
) {
  let version = 0;
  let latest: string | null = null;
  let listening = false;
  let sending = 0;
  let queue = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const deliver = (state: string | null | undefined) => {
    if (!state) return;
    latest = state;
    if (listening && !stopped) handlers.state(state);
  };

  async function poll() {
    if (!sending) {
      try {
        const news = await send<Update>(`/api/rooms/${room.id}?since=${version}`, {
          headers: { "x-room-token": room.token },
        });
        if (stopped) return;
        handlers.players(news.players);
        if (news.version > version) {
          version = news.version;
          deliver(news.state);
        }
      } catch (error) {
        if (!stopped) handlers.problem((error as Error).message);
      }
    }
    // Ask less often when nobody is looking.
    if (!stopped) timer = setTimeout(poll, typeof document !== "undefined" && document.hidden ? 5000 : 1200);
  }
  void poll();

  return {
    /** The game is ready to hear what happened so far. */
    ready() {
      listening = true;
      deliver(latest);
    },
    share(state: string) {
      sending++;
      queue = queue.then(async () => {
        try {
          const result = await send<{ accepted: boolean; version: number; state?: string | null }>(
            `/api/rooms/${room.id}`,
            { method: "POST", body: JSON.stringify({ token: room.token, version, state }) },
          );
          version = result.version;
          if (result.accepted) latest = state;
          else deliver(result.state);
        } catch (error) {
          if (!stopped) handlers.problem((error as Error).message);
        } finally {
          sending--;
        }
      });
      return queue;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
