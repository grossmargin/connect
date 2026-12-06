"use client";

import { App, Avatar, Button, Card, Empty, Modal, Tooltip } from "antd";
import {
  ApiOutlined,
  CloudServerOutlined,
  ExclamationCircleOutlined,
  KeyOutlined,
  LinkOutlined,
  LoadingOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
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
  const [errorOpen, setErrorOpen] = useState(false);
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

  const needsAction = result.status === "error" || result.status === "skipped";
  const connectLabel = result.status === "skipped" ? "Connect" : "Reconnect";

  // Second line of the status cell. Always one line high, so the row height
  // does not change when a test ends.
  let line: React.ReactNode = "\u00a0";
  if (result.status === "ok") {
    line = [result.summary, result.toolCount != null && `${result.toolCount} tools`, result.durationMs != null && `${result.durationMs} ms`]
      .filter(Boolean)
      .join(" · ");
  } else if (result.status === "error") {
    line = (
      <button
        type="button"
        onClick={() => setErrorOpen(true)}
        className="inline-flex max-w-full cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-red-600 underline decoration-dotted underline-offset-2 hover:text-red-700"
      >
        <ExclamationCircleOutlined className="flex-none" />
        <span className="truncate">View error</span>
      </button>
    );
  } else if (result.status === "skipped" && result.error) {
    line = result.error;
  }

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

      <div className="flex min-w-0 flex-col items-start gap-1 sm:w-64 sm:flex-none">
        <span className="inline-flex h-[22px] items-center gap-2">
          <StatusPill tone={pill.tone} label={pill.label} />
          {result.status === "testing" && <LoadingOutlined className="text-xs text-gray-400" />}
        </span>
        <span className="block h-4 max-w-full truncate text-xs leading-4 text-gray-400">{line}</span>
      </div>

      <div className="flex w-20 flex-none items-center gap-1 sm:justify-end">
        {item.oauth && (
          <Tooltip title={connectLabel}>
            <Button
              type={needsAction ? "primary" : "text"}
              icon={<LinkOutlined />}
              loading={redirecting}
              onClick={reconnect}
              aria-label={connectLabel}
            />
          </Tooltip>
        )}
        <Tooltip title="Test">
          <Button
            type="text"
            icon={<ReloadOutlined />}
            disabled={result.status === "testing"}
            onClick={onTest}
            aria-label="Test"
          />
        </Tooltip>
      </div>

      <Modal
        title={`${item.name}: test failed`}
        open={errorOpen}
        onCancel={() => setErrorOpen(false)}
        footer={[
          <Button key="close" onClick={() => setErrorOpen(false)}>
            Close
          </Button>,
          item.oauth && (
            <Button key="reconnect" type="primary" icon={<LinkOutlined />} loading={redirecting} onClick={reconnect}>
              Reconnect
            </Button>
          ),
        ]}
      >
        <pre className="m-0 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded bg-gray-50 p-3 text-xs text-red-700">
          {result.status === "error" ? result.error : ""}
        </pre>
      </Modal>
    </li>
  );
}
