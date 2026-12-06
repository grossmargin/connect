import { auth } from "@/auth";
import { userInTeam } from "@/lib/server/access";
import { isUuid } from "@/lib/isomorphic/ids";
import { checkTeamItem, type HealthKind } from "@/lib/server/connectionHealth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const KINDS: HealthKind[] = ["mcp", "service", "nango"];

// Live test of one connection or Nango credential. A route, not a server action:
// server actions run one at a time, and the status page runs all tests in parallel.
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ teamId: string; kind: string; id: string }> },
) {
  const { teamId, kind, id } = await params;
  const userId = (await auth())?.user?.id;
  if (!userId) return new Response("unauthorized", { status: 401 });
  if (!isUuid(teamId) || !isUuid(id) || !KINDS.includes(kind as HealthKind)) {
    return new Response("not found", { status: 404 });
  }
  if (!(await userInTeam(userId, teamId))) return new Response("not found", { status: 404 });

  const r = await checkTeamItem(teamId, kind as HealthKind, id);
  if (!r) return new Response("not found", { status: 404 });
  return Response.json(r);
}
