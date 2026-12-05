"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { ChevronDownIcon, ChevronRightIcon, SearchIcon } from "@/components/icons";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatRelativeTime } from "@/lib/format";
import type { QueueEntity } from "@/lib/queue";
import {
  CUSTOMER_BADGE_CLASSES,
  NO_COMPANY_BADGE_CLASSES,
  RELATIONSHIP_STATE_BADGE_CLASSES,
  RELATIONSHIP_STATE_LABELS,
  RELATIONSHIP_STATE_ORDER,
} from "@/lib/relationship-state";
import type { OriginChannel, RelationshipState } from "@/lib/types";
import { cn } from "@/lib/utils";

type StateFilter = "ALL" | RelationshipState | "NO_COMPANY" | "CUSTOMER";

function hasNoCompany(entity: QueueEntity): boolean {
  return !entity.companyName && !entity.companyDomain;
}

function isCustomer(entity: QueueEntity): boolean {
  return entity.isCustomer;
}

/**
 * Up to two initials for the company avatar: first letter of the first two
 * words of the company name ("Meridian Analytics" → "MA", "Taïga Data" →
 * "TD"); a single-word name gives one letter. With no name, falls back to
 * the domain's first label split on hyphens ("helios-robotics.example" →
 * "HR"), then the contact email's domain.
 */
function initialsFor(entity: QueueEntity): string {
  const domainLabel = (value: string | null) =>
    value ? value.split("@").pop()!.split(".")[0].replace(/[-_]+/g, " ") : null;
  const source =
    entity.companyName ?? domainLabel(entity.companyDomain) ?? domainLabel(entity.contactEmail) ?? "";
  const words = source.match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = words
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("")
    .toLocaleUpperCase();
  return initials || "?";
}

// Company logos come from Google's favicon service. (Clearbit's free logo
// API has been shut down: logo.clearbit.com no longer resolves.) For a
// domain Google has no icon for, it returns HTTP 404 with a 16x16
// placeholder globe instead of an error, so anything smaller than
// MIN_LOGO_PX counts as "no logo" and we show the letter instead.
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
 * Company logo with a stable initials fallback. The initials
 * AvatarFallback always renders underneath. The <img> sits on top, stays
 * invisible (opacity-0) until it has actually loaded, and is removed only if
 * it fails, so a pending or broken image never shows. State only ever moves
 * loading → loaded or loading → failed, never backwards: once a logo has
 * loaded, a later error event can't blank it. There's deliberately no
 * timeout. The previous 2s watchdog was what made loaded or still-lazy logos
 * disappear, and an image that's slow to load just shows the letter until
 * it arrives.
 */
function CompanyAvatar({ entity, showLogo }: { entity: QueueEntity; showLogo: boolean }) {
  // showLogo=false (demo mode): no <img> is ever rendered, so the browser
  // never requests a favicon — the letter avatar is the final state.
  const domain = showLogo ? entity.companyDomain : null;
  const [status, setStatus] = useState<LogoStatus>(() =>
    domain ? (logoStatusCache.get(domain) ?? "loading") : "failed"
  );

  const settle = useCallback(
    (next: Exclude<LogoStatus, "loading">) => {
      if (!domain) return;
      // First outcome wins; later events for this domain are ignored.
      const settled = logoStatusCache.get(domain) ?? next;
      logoStatusCache.set(domain, settled);
      setStatus(settled);
    },
    [domain]
  );

  const checkImage = useCallback(
    (img: HTMLImageElement) =>
      settle(img.naturalWidth >= MIN_LOGO_PX ? "loaded" : "failed"),
    [settle]
  );

  // The row is server-rendered, so the image can finish loading before
  // React hydrates and attaches onLoad. If that happens, the event is
  // missed. On mount, check whether it already finished.
  const imgRef = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth > 0) checkImage(img);
    },
    [checkImage]
  );

  return (
    <Avatar className="h-11 w-11 shrink-0">
      <AvatarFallback className="bg-persian-blue/10 text-sm font-semibold tracking-tight text-persian-blue">
        {initialsFor(entity)}
      </AvatarFallback>
      {domain && status !== "failed" && (
        // Plain <img>, not next/image: fetched directly from the browser,
        // without going through Next's image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={logoUrlFor(domain)}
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

const CHANNEL_LABELS: Record<OriginChannel, string> = {
  paid_ad: "Paid ad",
  linkedin: "LinkedIn",
  organic: "Organic",
  webinar: "Webinar",
  github: "GitHub",
  unknown: "Unknown channel",
};

/** Activity inside this window gets the green "fresh" dot and counts
 * toward the "Active in last 24h" tile. */
const FRESH_WINDOW_MS = 24 * 60 * 60 * 1000;

type SortMode = "priority" | "recent";

function formatScore(score: number): string {
  return score.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

export function MorningQueue({
  entities,
  showLogos = true,
}: {
  entities: QueueEntity[];
  /** False in demo mode — letter avatars only, no favicon requests. */
  showLogos?: boolean;
}) {
  const [stateFilter, setStateFilter] = useState<StateFilter>("ALL");
  // Empty set = no country filter applied (show every country).
  const [countryFilter, setCountryFilter] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("priority");
  // Captured once per page load so "fresh" doesn't shift between renders.
  const [loadedAt] = useState(() => Date.now());

  // Entities arrive sorted by composite score (see lib/queue.ts), so the
  // position in that list is the entity's priority rank — kept stable
  // under filtering and the "Most recent" sort.
  const rankById = useMemo(() => new Map(entities.map((e, i) => [e.id, i + 1])), [entities]);
  const maxScore = useMemo(
    () => entities.reduce((max, e) => Math.max(max, e.compositeScore), 0),
    [entities]
  );

  const isFresh = useCallback(
    (e: QueueEntity) =>
      e.lastSignalAt != null && loadedAt - new Date(e.lastSignalAt).getTime() < FRESH_WINDOW_MS,
    [loadedAt]
  );

  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const e of entities) {
      if (e.companyCountry) set.add(e.companyCountry);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [entities]);

  const counts = useMemo(() => {
    const byState: Record<RelationshipState, number> = {
      NEW_CONTACT_KNOWN_COMPANY: 0,
      KNOWN_CONTACT_KNOWN_COMPANY: 0,
      NET_NEW_CONTACT_NET_NEW_COMPANY: 0,
    };
    let noCompany = 0;
    let customer = 0;
    let target = 0;
    let fresh = 0;
    for (const e of entities) {
      // Customer and "No company" are each their own bucket — a company
      // tagged Customer shows only under "All" or "Customer", never also
      // under a relationship-state tab (New contact/Known contact/Net new),
      // same as "No company" is excluded from those. Otherwise a customer
      // would double-count across two tabs.
      if (isCustomer(e)) {
        customer += 1;
      } else if (hasNoCompany(e)) {
        noCompany += 1;
      } else {
        byState[e.relationshipState] += 1;
      }
      if (e.isTargetAccount) target += 1;
      if (isFresh(e)) fresh += 1;
    }
    return { byState, noCompany, customer, target, fresh };
  }, [entities, isFresh]);

  const hasActiveFilters = stateFilter !== "ALL" || countryFilter.size > 0 || search.trim() !== "";

  function clearFilters() {
    setStateFilter("ALL");
    setCountryFilter(new Set());
    setSearch("");
  }

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matches = entities.filter((e) => {
      if (stateFilter === "NO_COMPANY") {
        if (!hasNoCompany(e)) return false;
      } else if (stateFilter === "CUSTOMER") {
        if (!isCustomer(e)) return false;
      } else if (stateFilter !== "ALL") {
        if (hasNoCompany(e) || isCustomer(e) || e.relationshipState !== stateFilter) return false;
      }
      if (countryFilter.size > 0 && (!e.companyCountry || !countryFilter.has(e.companyCountry))) {
        return false;
      }
      if (query) {
        const haystack = `${e.companyName ?? ""} ${e.companyDomain ?? ""} ${e.contactEmail ?? ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
    if (sortMode === "recent") {
      const time = (e: QueueEntity) => (e.lastSignalAt ? new Date(e.lastSignalAt).getTime() : 0);
      return [...matches].sort((a, b) => time(b) - time(a));
    }
    return matches;
  }, [entities, stateFilter, countryFilter, search, sortMode]);

  return (
    <div className="flex flex-col gap-5">
      {entities.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="In the queue" value={entities.length} />
          <StatTile
            label="New contacts at known companies"
            value={counts.byState.NEW_CONTACT_KNOWN_COMPANY}
            emphasis
          />
          <StatTile label="Target accounts" value={counts.target} />
          <StatTile label="Active in the last 24h" value={counts.fresh} />
        </dl>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter by relationship state"
            className="flex flex-wrap items-center gap-1.5"
          >
            <FilterButton active={stateFilter === "ALL"} count={entities.length} onClick={() => setStateFilter("ALL")}>
              All
            </FilterButton>
            {RELATIONSHIP_STATE_ORDER.map((state) => (
              <FilterButton
                key={state}
                active={stateFilter === state}
                count={counts.byState[state]}
                onClick={() => setStateFilter(state)}
              >
                {RELATIONSHIP_STATE_LABELS[state]}
              </FilterButton>
            ))}
            {counts.customer > 0 && (
              <FilterButton
                active={stateFilter === "CUSTOMER"}
                count={counts.customer}
                onClick={() => setStateFilter("CUSTOMER")}
              >
                Customer
              </FilterButton>
            )}
            {counts.noCompany > 0 && (
              <FilterButton
                active={stateFilter === "NO_COMPANY"}
                count={counts.noCompany}
                onClick={() => setStateFilter("NO_COMPANY")}
              >
                No company
              </FilterButton>
            )}
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {countries.length > 0 && (
              <CountryFilter
                countries={countries}
                selected={countryFilter}
                onChange={setCountryFilter}
              />
            )}

            <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <Input
                type="search"
                aria-label="Search companies by name, domain or email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search companies…"
                className="h-9 rounded-full border-zinc-200 pl-9 focus-visible:border-persian-blue focus-visible:ring-persian-blue/20"
              />
            </div>
          </div>
        </div>

        {entities.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3">
            <div className="flex items-center gap-2 text-sm text-zinc-500">
              {/* Announces the result count as filters change. */}
              <p aria-live="polite">
                Showing <span className="font-medium tabular-nums text-zinc-900">{filtered.length}</span>
                {filtered.length !== entities.length && (
                  <>
                    {" "}of <span className="tabular-nums">{entities.length}</span>
                  </>
                )}{" "}
                {entities.length === 1 ? "company" : "companies"}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-full px-2 py-1 text-sm font-medium text-persian-blue transition-colors duration-150 hover:bg-persian-blue/10"
                >
                  Clear filters
                </button>
              )}
            </div>
            <SortToggle value={sortMode} onChange={setSortMode} />
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-zinc-300 p-12 text-center">
          <p className="text-sm font-medium text-zinc-700">
            {entities.length === 0 ? "No signals yet" : "No companies match these filters"}
          </p>
          <p className="text-sm text-zinc-500">
            {entities.length === 0
              ? "The queue fills up as PostHog and Reo signals come in."
              : "Try another relationship state, country or search term."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-full bg-zinc-100 px-3.5 py-2 text-sm font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-200"
            >
              Clear all filters
            </button>
          )}
        </div>
      ) : (
        <ol aria-label="Prioritized companies" className="flex flex-col gap-2.5">
          {filtered.map((entity) => (
            <li key={entity.id}>
              <QueueRow
                entity={entity}
                rank={rankById.get(entity.id) ?? 0}
                maxScore={maxScore}
                fresh={isFresh(entity)}
                showLogo={showLogos}
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function QueueRow({
  entity,
  rank,
  maxScore,
  fresh,
  showLogo,
}: {
  entity: QueueEntity;
  rank: number;
  maxScore: number;
  fresh: boolean;
  showLogo: boolean;
}) {
  const noCompany = hasNoCompany(entity);
  // The highest-value case (CLAUDE.md) gets a Persian Blue accent bar so it
  // stands out while scanning — the state badge carries the same meaning
  // in text, so it isn't conveyed by color alone.
  const isPriorityCase = !noCompany && entity.relationshipState === "NEW_CONTACT_KNOWN_COMPANY";
  const scorePct = maxScore > 0 ? Math.max(4, Math.round((entity.compositeScore / maxScore) * 100)) : 0;

  return (
    <Link
      href={`/entities/${entity.id}`}
      className="group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-persian-blue focus-visible:ring-offset-2"
    >
      <div className="relative flex items-start gap-3 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-4 transition-colors duration-150 group-hover:border-persian-blue/30 group-hover:bg-persian-blue/[0.02] sm:items-center sm:gap-4">
        {isPriorityCase && (
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-persian-blue" />
        )}

        <span className="w-6 shrink-0 pt-3 text-right text-sm font-semibold tabular-nums text-zinc-500 sm:pt-0">
          <span className="sr-only">Rank </span>
          {rank}
        </span>

        <CompanyAvatar entity={entity} showLogo={showLogo} />

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="truncate font-semibold text-zinc-900">
              {entity.companyName ?? entity.companyDomain ?? entity.contactEmail ?? "No company"}
            </span>
            {entity.companyDomain && entity.companyName && (
              <span className="hidden truncate text-xs text-zinc-500 sm:inline">{entity.companyDomain}</span>
            )}
          </div>

          {entity.topReason && (
            <p className="mt-0.5 line-clamp-2 text-sm text-zinc-700 sm:line-clamp-1" title={entity.topReason}>
              {entity.topReason}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {noCompany ? (
              <Badge className={cn("rounded-full font-medium", NO_COMPANY_BADGE_CLASSES)}>no company</Badge>
            ) : (
              <Badge
                className={cn("rounded-full font-medium", RELATIONSHIP_STATE_BADGE_CLASSES[entity.relationshipState])}
              >
                {RELATIONSHIP_STATE_LABELS[entity.relationshipState]}
              </Badge>
            )}
            {isCustomer(entity) && (
              <Badge className={cn("rounded-full font-medium", CUSTOMER_BADGE_CLASSES)}>Customer</Badge>
            )}
            {entity.isTargetAccount && <Flag label="Target" />}
            {entity.hasOpenOpp && <Flag label="Open opp" />}
            {entity.matchesIcp && <Flag label="ICP" />}
            {entity.originChannels.length > 0 && (
              <span className="ml-0.5 flex flex-wrap items-center gap-1">
                <span className="sr-only">Channels:</span>
                {entity.originChannels.map((channel) => (
                  <span key={channel} className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
                    {CHANNEL_LABELS[channel] ?? channel}
                  </span>
                ))}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            <div aria-hidden="true" className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-zinc-100 sm:block">
              <div className="h-full rounded-full bg-persian-blue" style={{ width: `${scorePct}%` }} />
            </div>
            <span className="text-base font-semibold tabular-nums text-zinc-900">
              <span className="sr-only">Score </span>
              {formatScore(entity.compositeScore)}
            </span>
          </div>
          {/* "3h ago" is computed against the clock at render, so server and
              browser can legitimately differ by one unit at a boundary. */}
          <span className="flex items-center gap-1.5 text-xs text-zinc-500" suppressHydrationWarning>
            {fresh && (
              <>
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-green-600" />
                <span className="sr-only">Active in the last 24 hours, </span>
              </>
            )}
            <span className="sr-only">last signal </span>
            {formatRelativeTime(entity.lastSignalAt)}
          </span>
        </div>

        <ChevronRightIcon className="hidden h-4 w-4 shrink-0 text-zinc-300 transition-colors duration-150 group-hover:text-persian-blue sm:block" />
      </div>
    </Link>
  );
}

function StatTile({ label, value, emphasis = false }: { label: string; value: number; emphasis?: boolean }) {
  return (
    <div className="flex flex-col-reverse gap-1 rounded-2xl border border-zinc-200 bg-white px-4 py-3">
      <dt className="text-xs font-medium text-zinc-500">{label}</dt>
      <dd
        className={cn(
          "text-2xl font-semibold tabular-nums",
          emphasis ? "text-persian-blue" : "text-zinc-900"
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function SortToggle({ value, onChange }: { value: SortMode; onChange: (next: SortMode) => void }) {
  const options: Array<{ value: SortMode; label: string }> = [
    { value: "priority", label: "Priority" },
    { value: "recent", label: "Most recent" },
  ];
  return (
    <div role="group" aria-label="Sort companies" className="flex items-center gap-2">
      <span className="text-xs font-medium text-zinc-500">Sort</span>
      <div className="flex rounded-full bg-zinc-100 p-0.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-150",
              value === option.value
                ? "bg-white text-zinc-900 ring-1 ring-zinc-200"
                : "text-zinc-600 hover:text-zinc-900"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function CountryFilter({
  countries,
  selected,
  onChange,
}: {
  countries: string[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  function toggle(country: string) {
    const next = new Set(selected);
    if (next.has(country)) {
      next.delete(country);
    } else {
      next.add(country);
    }
    onChange(next);
  }

  const label =
    selected.size === 0
      ? "All countries"
      : selected.size === 1
        ? [...selected][0]
        : `${selected.size} countries`;

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Country filter: ${label}`}
        className={cn(
          "flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-600 outline-none transition-colors duration-150 hover:bg-zinc-50 focus-visible:border-persian-blue focus-visible:ring-2 focus-visible:ring-persian-blue/20",
          selected.size > 0 && "border-persian-blue/30 bg-persian-blue/5 text-persian-blue"
        )}
      >
        {label}
        <ChevronDownIcon className="h-3.5 w-3.5" />
      </PopoverTrigger>
      <PopoverContent className="min-w-48">
        <div className="flex items-center justify-between px-1.5 py-1">
          <span className="text-xs font-medium text-zinc-500">Country</span>
          {selected.size > 0 && (
            <button
              type="button"
              onClick={() => onChange(new Set())}
              className="rounded-full px-2 py-1 text-xs font-medium text-persian-blue hover:bg-persian-blue/10"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {countries.map((country) => (
            <label
              key={country}
              className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50"
            >
              <Checkbox
                checked={selected.has(country)}
                onCheckedChange={() => toggle(country)}
              />
              {country}
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FilterButton({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-auto gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium",
        active
          ? "bg-persian-blue text-white hover:bg-persian-blue/90"
          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
      )}
    >
      {children}
      <span
        className={cn(
          "rounded-full px-1.5 py-px text-xs font-semibold tabular-nums leading-4",
          active ? "bg-white/20 text-white" : "bg-white text-zinc-600"
        )}
      >
        {count}
      </span>
    </Button>
  );
}

function Flag({ label }: { label: string }) {
  return (
    <Badge className="rounded border border-persian-blue/30 bg-persian-blue/5 font-medium text-persian-blue">
      {label}
    </Badge>
  );
}
