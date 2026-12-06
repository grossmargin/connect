import { prisma } from "@/lib/server/db";
import { requireTeam } from "@/lib/server/team";
import { StatusBoard, type StatusItem } from "./StatusBoard";

// Team home: every connection, listed at once. The client then tests each one.
export default async function TeamHomePage({ params }: { params: Promise<{ teamSlug: string }> }) {
  const { teamSlug } = await params;
  const team = await requireTeam(teamSlug);

  const [mcp, services, nango] = await Promise.all([
    prisma.mcpConnection.findMany({
      where: { teamId: team.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true, url: true, authType: true },
    }),
    prisma.serviceConnection.findMany({
      where: { teamId: team.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true, type: true },
    }),
    prisma.credential.findMany({
      where: { type: "NANGO", vault: { teamId: team.id } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const items: StatusItem[] = [
    ...mcp.map((c) => ({
      kind: "mcp" as const,
      id: c.id,
      name: c.name,
      detail: c.authType === "STDIO" ? "Local MCP" : hostOf(c.url),
      oauth: c.authType === "DCR",
    })),
    ...services.map((c) => ({
      kind: "service" as const,
      id: c.id,
      name: c.name,
      detail: `${c.type} · ${c.slug}`,
      oauth: true,
    })),
    ...nango.map((c) => ({ kind: "nango" as const, id: c.id, name: c.name, detail: "Nango credential", oauth: false })),
  ];

  return <StatusBoard items={items} />;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
