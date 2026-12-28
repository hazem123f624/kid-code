import { fromOurPage } from "@/lib/origin";
import { readRoom, reply, shareState } from "@/lib/rooms";

type Context = { params: Promise<{ room: string }> };

/** "Has anything happened since version N?" */
export async function GET(request: Request, { params }: Context) {
  const { room } = await params;
  const since = Number(new URL(request.url).searchParams.get("since") ?? 0);
  return reply(() => readRoom(room, request.headers.get("x-room-token") ?? "", since));
}

/** "I made a move." */
export async function POST(request: Request, { params }: Context) {
  if (!fromOurPage(request)) return new Response("Forbidden", { status: 403 });
  const { room } = await params;
  const body = await request.json().catch(() => null);
  return reply(async () => shareState(room, body?.token, body?.version, body?.state));
}
