import "server-only";
import type { McpConnection, Prisma, ServiceConnection } from "@prisma/client";
import { prisma } from "@/lib/server/db";
import { readCredentials } from "@/lib/server/mcpCredentials";
import { probeConn } from "@/lib/server/upstream";
import type { ToolInfo } from "@/lib/server/mcpClient";
import { fetchNangoToken, parseNangoRef } from "@/lib/server/nango";
import { testServiceConnection } from "@/lib/server/serviceOAuth";
import { publicServiceConfig } from "@/lib/server/serviceConnections";
import { connectionState } from "@/lib/isomorphic/serviceConnectionTypes";

// Live health checks for MCP connections, service connections and NANGO credentials. Used by the
// hourly cron and the team home page (Connection Status).

const CHECK_TIMEOUT_MS = 30_000;
const CONCURRENCY = 8;

// "skipped": nothing to test (MCP connection not registered or not authorized yet).
export type HealthStatus = "ok" | "error" | "skipped";

export type McpHealth = {
  id: string;
  name: string;
  slug: string;
  url: string;
  status: HealthStatus;
  error?: string;
  toolCount?: number;
  durationMs: number;
};

export type NangoHealth = {
  id: string;
  name: string;
  vaultId: string;
  vaultName: string;
  connectionId: string | null;
  providerConfigKey: string | null;
  status: HealthStatus;
  error?: string;
  durationMs: number;
};

export type ServiceHealth = {
  id: string;
  name: string;
  slug: string;
  type: string;
  status: HealthStatus;
  summary?: string;
  error?: string;
  durationMs: number;
};

export type TeamHealth = {
  teamId: string;
  mcp: McpHealth[];
  services: ServiceHealth[];
  nango: NangoHealth[];
  checkedAt: string;
};

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Unexpected error";
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export type McpTestResult = { ok: true; tools: ToolInfo[]; instructions?: string } | { ok: false; error: string };

// Runs tools/list against the server and saves the result: status, lastError,
// lastTestedAt and a ConnectionTestLog row. Caller checks that credentials exist.
export async function testMcpConnection(conn: McpConnection): Promise<McpTestResult> {
  const startedAt = Date.now();
  const details: Record<string, unknown> = {
    connectionId: conn.id,
    name: conn.name,
    slug: conn.slug,
    url: conn.url,
    authType: conn.authType,
    startedAt: new Date(startedAt).toISOString(),
  };
  const log = (ok: boolean) =>
    prisma.connectionTestLog.create({
      data: { teamId: conn.teamId, connectionId: conn.id, ok, details: details as Prisma.InputJsonValue },
    });

  try {
    // Opens the right upstream (remote or local stdio) and, for OAuth,
    // refreshes and saves the token.
    const { tools, instructions } = await withTimeout(probeConn(conn), CHECK_TIMEOUT_MS);
    const now = new Date();
    details.durationMs = Date.now() - startedAt;
    details.toolCount = tools.length;
    details.toolNames = tools.map((t) => t.name);
    details.tools = tools;
    details.hasInstructions = !!instructions;
    details.instructionsLength = instructions?.length ?? 0;
    details.instructionsPreview = instructions?.slice(0, 2000);
    await prisma.mcpConnection.update({
      where: { id: conn.id },
      data: { status: "CONNECTED", lastConnectedAt: now, lastTestedAt: now, lastError: null },
    });
    await log(true);
    return { ok: true, tools, instructions };
  } catch (e) {
    const msg = errorMessage(e);
    details.durationMs = Date.now() - startedAt;
    details.error = msg;
    await prisma.mcpConnection.update({
      where: { id: conn.id },
      data: { status: "ERROR", lastError: msg, lastTestedAt: new Date() },
    });
    await log(false);
    return { ok: false, error: msg };
  }
}

async function checkMcp(conn: McpConnection): Promise<McpHealth> {
  const base = { id: conn.id, name: conn.name, slug: conn.slug, url: conn.url };
  const startedAt = Date.now();
  let creds: ReturnType<typeof readCredentials>;
  try {
    creds = readCredentials(conn.encryptedCredentials);
  } catch (e) {
    return { ...base, status: "error", error: errorMessage(e), durationMs: 0 };
  }
  if (!creds) return { ...base, status: "skipped", error: "Not registered", durationMs: 0 };
  // Not authorized yet: keep the status the OAuth flow set.
  if (creds.authType === "DCR" && !creds.accessToken) {
    return { ...base, status: "skipped", error: conn.lastError ?? "Not authorized", durationMs: 0 };
  }

  const r = await testMcpConnection(conn);
  const durationMs = Date.now() - startedAt;
  return r.ok
    ? { ...base, status: "ok", toolCount: r.tools.length, durationMs }
    : { ...base, status: "error", error: r.error, durationMs };
}

type NangoCred = { id: string; name: string; credentialRef: Prisma.JsonValue; vault: { id: string; name: string } };

// Fetches a token from Nango. Nango refreshes it, so success means the
// connection is authorized. No DB field for this; result is not saved.
async function checkNango(cred: NangoCred): Promise<NangoHealth> {
  const ref = parseNangoRef(cred.credentialRef);
  const base = {
    id: cred.id,
    name: cred.name,
    vaultId: cred.vault.id,
    vaultName: cred.vault.name,
    connectionId: ref?.connectionId ?? null,
    providerConfigKey: ref?.providerConfigKey ?? null,
  };
  if (!ref) return { ...base, status: "error", error: "Invalid Nango reference", durationMs: 0 };
  const startedAt = Date.now();
  try {
    await withTimeout(fetchNangoToken(ref), CHECK_TIMEOUT_MS);
    return { ...base, status: "ok", durationMs: Date.now() - startedAt };
  } catch (e) {
    return { ...base, status: "error", error: errorMessage(e), durationMs: Date.now() - startedAt };
  }
}

// Refreshes the token. The result is saved on the row. Not connected yet: skipped.
async function checkService(conn: ServiceConnection): Promise<ServiceHealth> {
  const base = { id: conn.id, name: conn.name, slug: conn.slug, type: conn.type };
  if (connectionState(conn.type, publicServiceConfig(conn)) === "NOT_CONNECTED") {
    return { ...base, status: "skipped", error: "Not connected", durationMs: 0 };
  }
  const startedAt = Date.now();
  const r = await testServiceConnection(conn);
  const durationMs = Date.now() - startedAt;
  return r.ok
    ? { ...base, status: "ok", summary: r.summary, durationMs }
    : { ...base, status: "error", error: r.error, durationMs };
}

const nangoCredSelect = { id: true, name: true, credentialRef: true, vault: { select: { id: true, name: true } } };

export async function checkTeamHealth(teamId: string): Promise<TeamHealth> {
  const [conns, serviceConns, creds] = await Promise.all([
    prisma.mcpConnection.findMany({ where: { teamId }, orderBy: { name: "asc" } }),
    prisma.serviceConnection.findMany({ where: { teamId }, orderBy: { name: "asc" } }),
    prisma.credential.findMany({
      where: { type: "NANGO", vault: { teamId } },
      select: nangoCredSelect,
      orderBy: { name: "asc" },
    }),
  ]);
  const [mcp, services, nango] = await Promise.all([
    mapLimit(conns, CONCURRENCY, checkMcp),
    mapLimit(serviceConns, CONCURRENCY, checkService),
    mapLimit(creds, CONCURRENCY, checkNango),
  ]);
  return { teamId, mcp, services, nango, checkedAt: new Date().toISOString() };
}

export type HealthKind = "mcp" | "service" | "nango";
export type ItemHealth = McpHealth | ServiceHealth | NangoHealth;

// Checks one item of the team. Null when it is not in the team.
export async function checkTeamItem(teamId: string, kind: HealthKind, id: string): Promise<ItemHealth | null> {
  if (kind === "mcp") {
    const conn = await prisma.mcpConnection.findFirst({ where: { id, teamId } });
    return conn && checkMcp(conn);
  }
  if (kind === "service") {
    const conn = await prisma.serviceConnection.findFirst({ where: { id, teamId } });
    return conn && checkService(conn);
  }
  const cred = await prisma.credential.findFirst({
    where: { id, type: "NANGO", vault: { teamId } },
    select: nangoCredSelect,
  });
  return cred && checkNango(cred);
}

// Checks every team. Teams run one after another; items inside a team run in parallel.
export async function checkAllHealth(): Promise<TeamHealth[]> {
  const teams = await prisma.team.findMany({ select: { id: true } });
  const out: TeamHealth[] = [];
  for (const t of teams) out.push(await checkTeamHealth(t.id));
  return out;
}
