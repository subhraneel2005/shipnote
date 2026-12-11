"use client";

import {
  LayoutDashboard,
  MessagesSquare,
  Send,
  Settings
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { apiGet } from "@/lib/client-api";
import { cn } from "@/lib/utils";

interface Status {
  connected: boolean;
  stats?: { pending: number };
  connection?: { memberName?: string | null };
}

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/sessions", label: "Sessions", icon: MessagesSquare },
  { href: "/history", label: "History", icon: Send },
  { href: "/settings", label: "Settings", icon: Settings }
];

export function Sidebar() {
  const pathname = usePathname();
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    let alive = true;
    apiGet<Status>("/api/status")
      .then((data) => {
        if (alive) setStatus(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);

  const connectionLabel =
    status === null
      ? "Checking LinkedIn…"
      : status.connected
        ? status.connection?.memberName || "LinkedIn connected"
        : "LinkedIn not connected";

  const dotClass =
    status === null
      ? "bg-muted-foreground"
      : status.connected
        ? "bg-primary"
        : "bg-muted-foreground";

  return (
    <aside className="flex w-full items-center gap-4 overflow-x-auto border-b bg-sidebar px-4 py-3 text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:flex-col md:items-stretch md:gap-6 md:overflow-visible md:border-r md:border-b-0 md:px-4 md:py-6">
      <Link
        href="/"
        aria-label="Shipnote home"
        className="flex shrink-0 items-center gap-2 md:px-1"
      >
        <span className="size-6 rounded-md bg-sidebar-primary" aria-hidden />
        <span className="font-serif text-lg leading-none font-medium">
          Shipnote
        </span>
      </Link>

      <nav
        aria-label="Primary navigation"
        className="flex flex-1 flex-row gap-1 md:flex-col md:gap-1"
      >
        {NAV.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              aria-label={item.label}
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                active &&
                  "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
              )}
            >
              <Icon className="size-4" aria-hidden />
              <span className="hidden md:inline">{item.label}</span>
              {item.href === "/" && status?.stats?.pending ? (
                <Badge
                  variant="secondary"
                  className="ml-auto hidden md:inline-flex tabular-nums"
                >
                  {status.stats.pending}
                </Badge>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="hidden md:mt-auto md:flex md:flex-col md:gap-2">
        <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Link href="/settings" className="flex min-w-0 items-center gap-2">
            <span className={cn("size-2 rounded-full", dotClass)} aria-hidden />
            <span className="truncate">{connectionLabel}</span>
          </Link>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Local only. Sessions stay on this Mac; only approved posts go to
          LinkedIn.
        </p>
      </div>
    </aside>
  );
}
