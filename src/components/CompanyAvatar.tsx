"use client";

import { useCallback, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/**
 * Up to two initials: first letter of the first two words of the company
 * name ("Meridian Analytics" → "MA", "Taïga Data" → "TD"); a single-word name
 * gives one letter. With no name, falls back to the domain's first label
 * split on hyphens ("helios-robotics.example" → "HR"), then the contact
 * email's domain. Only shown if the monogram tile is missing or fails.
 */
function initialsFor(name: string | null, domain: string | null, email: string | null): string {
  const domainLabel = (value: string | null) =>
    value ? value.split("@").pop()!.split(".")[0].replace(/[-_]+/g, " ") : null;
  const source = name ?? domainLabel(domain) ?? domainLabel(email) ?? "";
  const words = source.match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = words
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("")
    .toLocaleUpperCase();
  return initials || "?";
}

// Real company logos come from Google's favicon service. (Clearbit's free
// logo API has been shut down: logo.clearbit.com no longer resolves.) For a
// domain Google has no icon for, it returns HTTP 404 with a 16x16
// placeholder globe instead of an error, so anything smaller than
// MIN_LOGO_PX counts as "no logo" and the monogram tile stays visible.
const MIN_LOGO_PX = 32;

function logoUrlFor(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}

type LogoStatus = "loading" | "loaded" | "failed";

// Final outcome per domain for this page session. Both "loaded" and
// "failed" are terminal: once a domain settles, rows that remount (filter
// changes, router.refresh() after "Refresh queue") start from the settled
// result instead of re-fetching, so a logo never flickers or oscillates.
const logoStatusCache = new Map<string, Exclude<LogoStatus, "loading">>();

/**
 * Company avatar, three layers bottom to top:
 *  1. CSS initials — the fallback, visible only if the layers above are
 *     missing or fail.
 *  2. DiceBear monogram tile (`avatarUri`, an SVG data URI generated on the
 *     server — see lib/company-avatar.ts). In the server HTML, so it shows
 *     immediately with no network request.
 *  3. Real logo from Google's favicon service, only when `logoDomain` is
 *     given (never in demo mode). Invisible until it has actually loaded and
 *     removed if it fails, so a pending or broken logo never shows. State
 *     only moves loading → loaded or loading → failed, never backwards.
 */
export function CompanyAvatar({
  name,
  domain,
  email = null,
  avatarUri,
  logoDomain = null,
  className,
}: {
  name: string | null;
  domain: string | null;
  email?: string | null;
  avatarUri: string | null;
  /** Domain to fetch a real logo for; null = monogram tile only. */
  logoDomain?: string | null;
  className?: string;
}) {
  const [tileFailed, setTileFailed] = useState(false);
  const [status, setStatus] = useState<LogoStatus>(() =>
    logoDomain ? (logoStatusCache.get(logoDomain) ?? "loading") : "failed"
  );

  const settle = useCallback(
    (next: Exclude<LogoStatus, "loading">) => {
      if (!logoDomain) return;
      // First outcome wins; later events for this domain are ignored.
      const settled = logoStatusCache.get(logoDomain) ?? next;
      logoStatusCache.set(logoDomain, settled);
      setStatus(settled);
    },
    [logoDomain]
  );

  const checkImage = useCallback(
    (img: HTMLImageElement) => settle(img.naturalWidth >= MIN_LOGO_PX ? "loaded" : "failed"),
    [settle]
  );

  // Server-rendered, so the logo can finish loading before React hydrates
  // and attaches onLoad. If that happens the event is missed, so check on
  // mount whether it already finished.
  const logoRef = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth > 0) checkImage(img);
    },
    [checkImage]
  );

  return (
    <Avatar className={cn("h-11 w-11 shrink-0", className)}>
      <AvatarFallback className="bg-persian-blue/10 text-sm font-semibold tracking-tight text-persian-blue">
        {initialsFor(name, domain, email)}
      </AvatarFallback>
      {avatarUri && !tileFailed && (
        // Plain <img>: a local data URI, no optimizer or network involved.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUri}
          alt=""
          onError={() => setTileFailed(true)}
          className="absolute inset-0 h-full w-full rounded-full"
        />
      )}
      {logoDomain && status !== "failed" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={logoRef}
          src={logoUrlFor(logoDomain)}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={(e) => checkImage(e.currentTarget)}
          onError={() => settle("failed")}
          className={cn(
            "absolute inset-0 h-full w-full rounded-full bg-white object-contain p-1.5 transition-opacity duration-150",
            status === "loaded" ? "opacity-100" : "opacity-0"
          )}
        />
      )}
    </Avatar>
  );
}
