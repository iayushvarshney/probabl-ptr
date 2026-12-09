"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/lib/auth-actions";
import { BarChartIcon, PowerIcon, QueueIcon, SettingsIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  // An entity detail page lives under the queue, so the queue stays highlighted there.
  { href: "/app", label: "Morning Queue", icon: QueueIcon, match: (p: string) => p === "/app" || p.startsWith("/app/entities") },
  { href: "/app/analytics", label: "Analytics", icon: BarChartIcon, match: (p: string) => p.startsWith("/app/analytics") },
  { href: "/app/settings", label: "Settings", icon: SettingsIcon, match: (p: string) => p.startsWith("/app/settings") },
];

/** showLogout is false in the public demo, where there is no login. */
export function NavBar({ showLogout = true }: { showLogout?: boolean }) {
  const pathname = usePathname();

  if (pathname === "/login") return null;

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-2.5 sm:px-6"
    >
      <Link href="/app" aria-label="Probabl Sigint: Morning Queue" className="flex shrink-0 items-center gap-2 rounded-full">
        <Image src="/logo-mark.png" alt="" width={28} height={28} className="h-7 w-7" priority />
        <span className="hidden text-sm font-semibold text-persian-blue sm:inline">Probabl Sigint</span>
      </Link>
      <div className="flex items-center gap-1">
        {NAV_ITEMS.map(({ href, label, icon: Icon, match }) => {
          const isActive = match(pathname);
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition-colors duration-150 sm:px-3.5",
                isActive
                  ? "bg-persian-blue/10 font-medium text-persian-blue"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              )}
            >
              <Icon className="h-4 w-4" />
              {/* Icon-only below sm, but the name stays available to screen readers. */}
              <span className="sr-only md:not-sr-only">{label}</span>
            </Link>
          );
        })}
        {showLogout && (
          <>
            <span aria-hidden="true" className="mx-1 h-5 w-px bg-zinc-200" />
            <form action={logout}>
              <button
                type="submit"
                title="Log out"
                aria-label="Log out"
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 transition-colors duration-150 hover:bg-red-50 hover:text-red-600"
              >
                <PowerIcon className="h-4 w-4" />
              </button>
            </form>
          </>
        )}
      </div>
    </nav>
  );
}
