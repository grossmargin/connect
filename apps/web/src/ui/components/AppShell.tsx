"use client";

import { Avatar, Button, Drawer, Dropdown, Layout, Menu } from "antd";
import type { MenuProps } from "antd";
import {
  ApiOutlined,
  BarChartOutlined,
  CheckOutlined,
  CloudServerOutlined,
  DashboardOutlined,
  DownOutlined,
  KeyOutlined,
  LogoutOutlined,
  PlusOutlined,
  RobotOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShareAltOutlined,
  SwapOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { doSignOut } from "@/app/actions";
import { CreateTeamModal } from "@/ui/components/CreateTeam";
import { TeamProvider } from "@/ui/components/TeamContext";
import { MobileNavProvider } from "@/ui/components/MobileNav";

export type TeamOption = { id: string; name: string; slug: string };

const { Sider, Content } = Layout;

// Sections with detail pages; the nav item stays selected on them.
const SECTIONS = ["credentials", "mcp-connections", "service-connections", "published", "bots", "agents"];

function initials(text: string): string {
  const parts = text.trim().split(/[\s@.]+/).filter(Boolean);
  return (parts[0]?.[0] ?? "?").concat(parts[1]?.[0] ?? "").toUpperCase();
}

function navLabel(text: string, count?: number) {
  return (
    <span className="flex items-center justify-between">
      <span>{text}</span>
      {count != null && <span className="text-xs text-gray-400">{count}</span>}
    </span>
  );
}

export function AppShell({
  teamId,
  teamSlug,
  teamName,
  teams = [],
  userName,
  email,
  counts,
  isAdmin = false,
  children,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  teams?: TeamOption[];
  userName?: string | null;
  email?: string | null;
  counts: { connections: number; serviceConnections: number; scopes: number; bots: number; agents: number };
  isAdmin?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const base = `/${teamSlug}`;
  const [, start] = useTransition();
  const [newTeamOpen, setNewTeamOpen] = useState(false);

  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => setNavOpen(false), [pathname]);

  const selectedKey = pathname.startsWith(`${base}/vaults`)
    ? `${base}/credentials`
    : (SECTIONS.map((s) => `${base}/${s}`).find((k) => pathname.startsWith(k)) ?? pathname);

  const items: MenuProps["items"] = [
    { key: base, icon: <DashboardOutlined />, label: <Link href={base}>{navLabel("Connection Status")}</Link> },
    {
      key: `${base}/credentials`,
      icon: <KeyOutlined />,
      label: <Link href={`${base}/credentials`}>{navLabel("Credentials")}</Link>,
    },
    {
      key: `${base}/mcp-connections`,
      icon: <ApiOutlined />,
      label: <Link href={`${base}/mcp-connections`}>{navLabel("MCP Connections", counts.connections)}</Link>,
    },
    {
      key: `${base}/service-connections`,
      icon: <CloudServerOutlined />,
      label: (
        <Link href={`${base}/service-connections`}>
          {navLabel("Service Connections", counts.serviceConnections)}
        </Link>
      ),
    },
    {
      key: `${base}/published`,
      icon: <ShareAltOutlined />,
      label: <Link href={`${base}/published`}>{navLabel("Bundled MCPs", counts.scopes)}</Link>,
    },
    {
      key: `${base}/bots`,
      icon: <RobotOutlined />,
      label: <Link href={`${base}/bots`}>{navLabel("Bots", counts.bots)}</Link>,
    },
    {
      key: `${base}/agents`,
      icon: <TeamOutlined />,
      label: <Link href={`${base}/agents`}>{navLabel("Agents", counts.agents)}</Link>,
    },
    {
      key: `${base}/settings`,
      icon: <SettingOutlined />,
      label: <Link href={`${base}/settings`}>{navLabel("Team Settings")}</Link>,
    },
    ...(isAdmin
      ? [
          {
            key: `${base}/stats`,
            icon: <BarChartOutlined />,
            label: <Link href={`${base}/stats`}>{navLabel("Team Stats")}</Link>,
          },
        ]
      : []),
  ];

  const displayName = userName || email || "Account";

  const switcherItems: MenuProps["items"] = [
    { key: "teams-label", type: "group", label: "Switch team" },
    ...teams.map((t) => ({
      key: `team-${t.slug}`,
      icon: t.id === teamId ? <CheckOutlined /> : <span className="inline-block w-3.5" />,
      label: t.name,
      onClick: () => router.push(`/${t.slug}`),
    })),
    { type: "divider" as const },
    {
      key: "new-team",
      icon: <PlusOutlined />,
      label: "New team",
      onClick: () => setNewTeamOpen(true),
    },
    {
      key: "account",
      icon: <UserOutlined />,
      label: <Link href="/account">Account settings</Link>,
    },
  ];

  const sidebar = (
    <div className="flex h-full flex-col">
      <Dropdown trigger={["click"]} menu={{ items: switcherItems }}>
        <button
          type="button"
          className="flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-5 py-5 text-left hover:bg-gray-50"
        >
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-indigo-600 text-white">
            <SafetyCertificateOutlined />
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate font-semibold text-gray-900">{teamName}</span>
            <span className="text-[11px] font-medium uppercase tracking-widest text-gray-400">Connect</span>
          </span>
          <SwapOutlined rotate={90} className="flex-none text-gray-400" />
        </button>
      </Dropdown>

      <div className="px-6 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
        Workspace
      </div>
      <Menu
        mode="inline"
        theme="light"
        selectedKeys={[selectedKey]}
        items={items}
        className="flex-1 !border-r-0"
      />

      <div className="border-t border-gray-200 p-3">
        <Dropdown
          trigger={["click"]}
          menu={{
            items: [
              {
                key: "account",
                icon: <UserOutlined />,
                label: <Link href="/account">Account settings</Link>,
              },
              { type: "divider" as const },
              {
                key: "signout",
                icon: <LogoutOutlined />,
                label: "Sign out",
                onClick: () => start(() => doSignOut()),
              },
            ],
          }}
        >
          <Button
            type="text"
            block
            className="!flex !h-auto w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left"
          >
            <Avatar className="!bg-gray-900 !text-white" size={36}>
              {initials(displayName)}
            </Avatar>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-sm font-medium text-gray-900">{userName || "Account"}</span>
              {email && <span className="truncate text-xs text-gray-400">{email}</span>}
            </span>
            <DownOutlined className="text-gray-400" />
          </Button>
        </Dropdown>

        <div className="mt-2 px-2 text-[11px] text-gray-400">
          <a
            href="https://grossmargin.io/privacy"
            target="_blank"
            rel="noreferrer"
            className="text-gray-400 hover:text-gray-600"
          >
            Privacy
          </a>
          {" · "}
          <a
            href="https://grossmargin.io/terms"
            target="_blank"
            rel="noreferrer"
            className="text-gray-400 hover:text-gray-600"
          >
            Terms
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <TeamProvider team={{ teamId, teamSlug, teamName }}>
      <Layout style={{ minHeight: "100dvh" }}>
        <Sider theme="light" width={260} className="!border-r !border-gray-200 max-lg:!hidden">
          {sidebar}
        </Sider>

        <Layout>
          <Content className="min-w-0">
            <MobileNavProvider open={() => setNavOpen(true)}>{children}</MobileNavProvider>
          </Content>
        </Layout>
      </Layout>
      <Drawer
        placement="left"
        open={navOpen}
        onClose={() => setNavOpen(false)}
        width={280}
        closable={false}
        styles={{ body: { padding: 0 } }}
        className="lg:hidden"
      >
        {sidebar}
      </Drawer>
      <CreateTeamModal open={newTeamOpen} onClose={() => setNewTeamOpen(false)} />
    </TeamProvider>
  );
}
