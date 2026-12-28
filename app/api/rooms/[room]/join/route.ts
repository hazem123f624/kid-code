import { fromOurPage } from "@/lib/origin";
import { joinRoom, reply } from "@/lib/rooms";

export async function POST(request: Request, { params }: { params: Promise<{ room: string }> }) {
  if (!fromOurPage(request)) return new Response("Forbidden", { status: 403 });
  const { room } = await params;
  return reply(() => joinRoom(room.toUpperCase()));
}
