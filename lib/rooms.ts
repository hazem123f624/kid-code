/**
 * Online rooms: a room holds one game's code and its latest state, for a couple
 * of hours. No names and no chat. Production keeps rooms in Upstash Redis;
 * on your own computer they stay in memory.
 */
import { onlinePlayers } from "./sandbox";
import { hasBadWords } from "./safety";

export const ROOM_LIMITS = { code: 40_000, state: 20_000, title: 40 };
const LIFETIME = 2 * 60 * 60; // seconds
export const ROOM_ID = /^[A-HJKMNP-Z2-9]{6}$/;
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

type Room = {
  rev: number; // counts every change, so two writers cannot overwrite each other
  version: number; // counts changes to the game state
  state: string | null;
  title: string;
  code: string;
  seats: number;
  tokens: string[]; // one secret per seat that has been taken
};

export class RoomError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Store = {
  create(id: string, room: Room): Promise<boolean>;
  read(id: string): Promise<Room | null>;
  swap(id: string, oldRev: number, room: Room): Promise<boolean>;
};

const holder = globalThis as { kidRooms?: Map<string, { room: Room; until: number }> };

function memoryStore(): Store {
  const rooms = (holder.kidRooms ??= new Map());
  const live = (id: string) => {
    const found = rooms.get(id);
    return found && found.until > Date.now() ? found.room : null;
  };
  const keep = (id: string, room: Room) => rooms.set(id, { room, until: Date.now() + LIFETIME * 1000 });
  return {
    async create(id, room) {
      for (const [key, value] of rooms) if (value.until <= Date.now()) rooms.delete(key);
      if (live(id)) return false;
      keep(id, room);
      return true;
    },
    async read(id) {
      return structuredClone(live(id));
    },
    async swap(id, oldRev, room) {
      if (live(id)?.rev !== oldRev) return false;
      keep(id, room);
      return true;
    },
  };
}

// Replace the room only if nobody else changed it first.
const SWAP = `local v = redis.call('GET', KEYS[1])
if not v or cjson.decode(v).rev ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1`;

function redisStore(url: string, token: string): Store {
  const call = async (...command: (string | number)[]) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(command),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`room store ${response.status}`);
    return (await response.json()).result;
  };
  const key = (id: string) => `kidcode:room:${id}`;
  return {
    create: async (id, room) => (await call("SET", key(id), JSON.stringify(room), "NX", "EX", LIFETIME)) === "OK",
    read: async (id) => {
      const raw = await call("GET", key(id));
      return raw ? (JSON.parse(raw) as Room) : null;
    },
    swap: async (id, oldRev, room) =>
      (await call("EVAL", SWAP, 1, key(id), oldRev, JSON.stringify(room), LIFETIME)) === 1,
  };
}

function store(): Store {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) return redisStore(url, token);
  // Vercel runs many copies of the server, so memory cannot be shared there.
  if (process.env.VERCEL) throw new RoomError(503, "Online play is not set up yet.");
  return memoryStore();
}

async function find(rooms: Store, id: string): Promise<Room> {
  const room = ROOM_ID.test(id) ? await rooms.read(id) : null;
  if (!room) throw new RoomError(404, "No room has that code. Check it and try again.");
  return room;
}

/** Changes a room safely, trying again if someone else got there first. */
async function change<T>(id: string, edit: (room: Room) => T): Promise<T> {
  const rooms = store();
  for (let attempt = 0; attempt < 5; attempt++) {
    const room = await find(rooms, id);
    const oldRev = room.rev;
    const result = edit(room);
    if (room.rev === oldRev || (await rooms.swap(id, oldRev, room))) return result;
  }
  throw new RoomError(409, "The room is busy. Try again.");
}

const seatOf = (room: Room, token: string) => {
  const seat = room.tokens.indexOf(token);
  if (seat < 0) throw new RoomError(403, "You are not in this room.");
  return seat;
};

export async function createRoom(title: unknown, code: unknown) {
  if (typeof code !== "string" || !code || code.length > ROOM_LIMITS.code) throw new RoomError(400, "Bad game.");
  const name = typeof title === "string" ? title.slice(0, ROOM_LIMITS.title) : "Game";
  // The game is shown on a friend's screen, so it gets the word filter too.
  if (hasBadWords(code) || hasBadWords(name)) throw new RoomError(400, "This game cannot be shared.");
  const seats = onlinePlayers(code);
  if (!seats) throw new RoomError(400, "This game is not made for online play.");

  const rooms = store();
  const token = crypto.randomUUID();
  const room: Room = { rev: 1, version: 0, state: null, title: name, code, seats, tokens: [token] };
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => LETTERS[n % LETTERS.length]).join("");
    if (await rooms.create(id, room)) return { id, token, seat: 0, seats, players: 1 };
  }
  throw new RoomError(503, "Could not make a room. Try again.");
}

export function joinRoom(id: string) {
  return change(id, (room) => {
    if (room.tokens.length >= room.seats) throw new RoomError(409, "That room is full.");
    const token = crypto.randomUUID();
    room.tokens.push(token);
    room.rev++;
    const { seats, title, code } = room;
    return { id, token, seat: room.tokens.length - 1, seats, players: room.tokens.length, title, code };
  });
}

export async function readRoom(id: string, token: string, since: number) {
  const room = await find(store(), id);
  seatOf(room, token);
  return {
    version: room.version,
    players: room.tokens.length,
    state: room.version > since ? room.state : undefined,
  };
}

/** Every piece of text inside the game state, however deeply it is nested. */
function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => [k, ...texts(v)]);
  return [];
}

export function shareState(id: string, token: unknown, version: unknown, state: unknown) {
  if (typeof state !== "string" || state.length > ROOM_LIMITS.state) throw new RoomError(400, "Too much to share.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(state);
  } catch {
    throw new RoomError(400, "Bad state.");
  }
  if (texts(parsed).some(hasBadWords)) throw new RoomError(400, "That cannot be shared.");

  return change(id, (room) => {
    seatOf(room, String(token));
    // Someone else moved first: send back what they did.
    if (version !== room.version) return { accepted: false, version: room.version, state: room.state };
    room.state = state;
    room.version++;
    room.rev++;
    return { accepted: true, version: room.version, state: undefined };
  });
}

/** Turns a thrown error into a reply. */
export async function reply(work: () => Promise<unknown>): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await work(), { headers });
  } catch (error) {
    if (error instanceof RoomError) return Response.json({ message: error.message }, { status: error.status, headers });
    console.error("room failed:", error instanceof Error ? error.name : "unknown");
    return Response.json({ message: "Oops, something went wrong." }, { status: 500, headers });
  }
}
