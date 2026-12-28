import { fromOurPage } from "@/lib/origin";
import { createRoom, reply } from "@/lib/rooms";

/** Make a new room for the game on screen. */
export async function POST(request: Request) {
  if (!fromOurPage(request)) return new Response("Forbidden", { status: 403 });
  const body = await request.json().catch(() => null);
  return reply(() => createRoom(body?.title, body?.code));
}
