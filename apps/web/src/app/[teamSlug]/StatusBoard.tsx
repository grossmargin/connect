"use client";

import { App, Avatar, Button, Card, Empty, Typography } from "antd";
import { ApiOutlined, CloudServerOutlined, KeyOutlined, LinkOutlined, LoadingOutlined, ReloadOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { startAuthorize } from "./mcp-connections/actions";
import { Page, PageIntro } from "@/ui/components/Page";
import { StatusPill, type Tone } from "@/ui/components/StatusPill";
import { useCurrentTeam } from "@/ui/components/TeamContext";

export type StatusKind = "mcp" | "service" | "nango";

export type StatusItem = {
  kind: StatusKind;
  id: string;
  name: string;
  detail: string;
  // Can be (re)connected with an OAuth consent.
  oauth: boolean;
};

type Result =
  | { status: "testing" }
  | { status: "ok" | "error" | "skipped"; error?: string; summary?: string; toolCount?: number; durationMs?: number };

const PILL: Record<Result["status"], { tone: Tone; label: string }> = {
  testing: { tone: "processing", label: "Testing…" },
  ok: { tone: "success", label: "OK" },
  error: { tone: "error", label: "Error" },
  skipped: { tone: "default", label: "Not connected" },
};

const SECTIONS: { kind: StatusKind; title: string; icon: React.ReactNode }[] = [
  { kind: "mcp", title: "MCP connections", icon: <ApiOutlined /> },
  { kind: "service", title: "Service connections", icon: <CloudServerOutlined /> },
  { kind: "nango", title: "Nango credentials", icon: <KeyOutlined /> },
];

const key = (i: StatusItem) => `${i.kind}:${i.id}`;

export function StatusBoard({ items }: { items: StatusItem[] }) {
  const { teamId } = useCurrentTeam();
  const [results, setResults] = useState<Record<string, Result>>({});

  const testOne = useCallback(
    async (item: StatusItem) => {
      setResults((r) => ({ ...r, [key(item)]: { status: "testing" } }));
      let res: Result;
      try {
        const resp = await fetch(`/api/connection-health/${teamId}/${item.kind}/${item.id}`, { method: "POST" });
        res = resp.ok ? await resp.json() : { status: "error", error: `HTTP ${resp.status}` };
      } catch (e) {
        res = { status: "error", error: e instanceof Error ? e.message : "Request failed" };
      }
      setResults((r) => ({ ...r, [key(item)]: res }));
    },
    [teamId],
  );

  const testAll = useCallback(() => items.forEach((i) => void testOne(i)), [items, testOne]);

  useEffect(testAll, [testAll]);

  const all = Object.values(results);
  const testing = all.some((r) => r.status === "testing");
  const failed = all.filter((r) => r.status === "error").length;
  const intro = testing
    ? "Testing every connection…"
    : failed
      ? `${failed} of ${items.length} failing.`
      : "Every connection is tested live when this page opens.";

  return (
    <Page breadcrumb={[{ title: "Connection Status" }]}>
      <PageIntro
        title="Connection Status"
        description={intro}
        action={
          <Button icon={<ReloadOutlined />} loading={testing} onClick={testAll} disabled={!items.length}>
            Re-test
          </Button>
        }
      />
      {items.length === 0 ? (
        <Empty description="No connections yet" />
      ) : (
        <div className="flex flex-col gap-6">
          {SECTIONS.map((s) => {
            const rows = items.filter((i) => i.kind === s.kind);
            if (!rows.length) return null;
            return (
              <Card key={s.kind} size="small" title={s.title} styles={{ body: { padding: 0 } }}>
                <ul className="m-0 list-none divide-y divide-gray-100 p-0">
                  {rows.map((item) => (
                    <StatusRow
                      key={key(item)}
                      item={item}
                      icon={s.icon}
                      result={results[key(item)] ?? { status: "testing" }}
                      onTest={() => testOne(item)}
                    />
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </Page>
  );
}

function StatusRow({
  item,
  icon,
  result,
  onTest,
}: {
  item: StatusItem;
  icon: React.ReactNode;
  result: Result;
  onTest: () => void;
}) {
  const { teamId, teamSlug } = useCurrentTeam();
  const { message } = App.useApp();
  const [redirecting, setRedirecting] = useState(false);
  const pill = PILL[result.status];
  const href =
    item.kind === "mcp"
      ? `/${teamSlug}/mcp-connections/${item.id}`
      : item.kind === "service"
        ? `/${teamSlug}/service-connections`
        : `/${teamSlug}/credentials`;

  const reconnect = async () => {
    if (item.kind === "service") {
      window.location.href = `/api/service-connections/${item.id}/connect`;
      return;
    }
    setRedirecting(true);
    const r = await startAuthorize(teamId, item.id);
    if ("error" in r) {
      setRedirecting(false);
      message.error(r.error);
    } else window.location.href = r.url;
  };

  const info =
    result.status === "ok"
      ? [result.summary, result.toolCount != null && `${result.toolCount} tools`, result.durationMs != null && `${result.durationMs} ms`]
          .filter(Boolean)
          .join(" · ")
      : null;

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar shape="square" className="flex-none !bg-indigo-50 !text-indigo-600" icon={icon} />
        <div className="min-w-0 leading-tight">
          <Link href={href} className="block truncate font-medium text-gray-900">
            {item.name}
          </Link>
          <div className="truncate text-xs text-gray-400">{item.detail}</div>
        </div>
      </div>

      <div className="flex min-w-0 flex-col items-start gap-1 sm:w-64">
        <span className="inline-flex items-center gap-2">
          <StatusPill tone={pill.tone} label={pill.label} />
          {result.status === "testing" && <LoadingOutlined className="text-xs text-gray-400" />}
        </span>
        {info && <span className="text-xs text-gray-400">{info}</span>}
        {result.status !== "testing" && result.error && (
          <Typography.Paragraph
            className="!mb-0 max-w-full break-words text-xs !text-red-600"
            ellipsis={{ rows: 2, expandable: true }}
          >
            {result.error}
          </Typography.Paragraph>
        )}
      </div>

      <div className="flex flex-none items-center gap-1 sm:justify-end">
        {item.oauth && (
          <Button
            size="small"
            type={result.status === "error" || result.status === "skipped" ? "primary" : "default"}
            icon={<LinkOutlined />}
            loading={redirecting}
            onClick={reconnect}
          >
            {result.status === "skipped" ? "Connect" : "Reconnect"}
          </Button>
        )}
        <Button size="small" type="text" icon={<ReloadOutlined />} disabled={result.status === "testing"} onClick={onTest}>
          Test
        </Button>
      </div>
    </li>
  );
}
