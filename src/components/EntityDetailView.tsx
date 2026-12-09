"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, INPUT_CLASSES, Section } from "@/components/ui";
import { ConfirmDialog, Modal } from "@/components/ui/dialog";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  PlusCircleIcon,
  RefreshIcon,
  SparkleIcon,
  TrashIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatRelativeTime, formatSignalLabel } from "@/lib/format";
import { CompanyAvatar } from "@/components/CompanyAvatar";
import type { EntityDetail, EntityDetailContact } from "@/lib/entity-detail";
import type { HubSpotOwner, HubSpotTaskPriority, HubSpotTaskType } from "@/lib/hubspot";
import {
  CUSTOMER_BADGE_CLASSES,
  RELATIONSHIP_STATE_BADGE_CLASSES,
  RELATIONSHIP_STATE_LABELS,
} from "@/lib/relationship-state";

function defaultTaskTitle(detail: EntityDetail, contact: EntityDetailContact): string {
  const company = detail.company.name ?? detail.company.domain ?? "this account";
  const name = contactLabel(contact);
  return detail.topReason
    ? `${name} at ${company}: ${detail.topReason}`
    : `Follow up with ${name} at ${company}`;
}

function addBusinessDays(start: Date, days: number): Date {
  const result = new Date(start);
  let remaining = days;
  while (remaining > 0) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) remaining--;
  }
  return result;
}

function defaultDueDateThreeBusinessDays(): string {
  return addBusinessDays(new Date(), 3).toISOString().slice(0, 10);
}

function contactLabel(contact: { fullName: string | null; email: string | null }): string {
  return contact.fullName ?? contact.email ?? "Unknown contact";
}

function ownerLabel(owner: HubSpotOwner): string {
  const name = [owner.firstName, owner.lastName].filter(Boolean).join(" ");
  return name || owner.email || owner.id;
}

function sortByOutreachRank(contacts: EntityDetailContact[]): EntityDetailContact[] {
  return [...contacts].sort((a, b) => {
    const rankA = a.outreachRank ?? Number.MAX_SAFE_INTEGER;
    const rankB = b.outreachRank ?? Number.MAX_SAFE_INTEGER;
    return rankA - rankB;
  });
}

/** AI-generation action (Regenerate, Suggest…): Persian Blue tint pill, spinner while busy. */
function AiActionButton({
  onClick,
  busy,
  busyLabel,
  label,
  icon = "refresh",
}: {
  onClick: () => void;
  busy: boolean;
  busyLabel: string;
  label: string;
  icon?: "refresh" | "sparkle";
}) {
  const Icon = icon === "sparkle" ? SparkleIcon : RefreshIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy}
      className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-persian-blue/10 px-3 text-xs font-medium text-persian-blue transition-colors duration-150 hover:bg-persian-blue/15 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Icon className={cn("h-3.5 w-3.5", busy && icon === "refresh" && "animate-spin")} />
      {busy ? busyLabel : label}
    </button>
  );
}

function ErrorText({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p role="alert" className={cn("text-sm text-red-600", className)}>
      {children}
    </p>
  );
}

// Only the 3 most recent signals render inline on load — the rest are one
// click away via "View all", rather than every signal's row (and, once
// opened, its raw payload) being part of the initial page render.
const SIGNALS_PREVIEW_COUNT = 3;

function SignalRow({
  signal,
  onClick,
}: {
  signal: EntityDetail["signals"][number];
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-sm transition-colors duration-150 hover:bg-zinc-50"
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium text-zinc-800">
          {formatSignalLabel(signal.signalType, signal.sourceType, signal.activityType)}
        </span>
        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
          {signal.originChannel}
        </span>
        <span className="text-xs uppercase text-zinc-500">{signal.source}</span>
        {signal.campaign && <span className="text-xs text-zinc-500">· {signal.campaign}</span>}
        {signal.signalSummary && (
          <SparkleIcon className="h-3.5 w-3.5 text-persian-blue/60" aria-label="Has AI summary" role="img" aria-hidden={false} />
        )}
      </span>
      <span className="flex shrink-0 items-center gap-1 text-xs text-zinc-500">
        {formatRelativeTime(signal.occurredAt)}
        <ChevronRightIcon className="h-3.5 w-3.5 text-zinc-400" />
      </span>
    </button>
  );
}

export function EntityDetailView({ detail: initialDetail }: { detail: EntityDetail }) {
  const router = useRouter();
  const [detail, setDetail] = useState(initialDetail);

  const [owners, setOwners] = useState<HubSpotOwner[]>([]);
  const [ownersLoading, setOwnersLoading] = useState(true);
  const [ownersError, setOwnersError] = useState<string | null>(null);

  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [activeSignalId, setActiveSignalId] = useState<string | null>(null);
  const [loadingSignalId, setLoadingSignalId] = useState<string | null>(null);
  const [signalSummaryError, setSignalSummaryError] = useState<string | null>(null);
  const [isViewingAllSignals, setIsViewingAllSignals] = useState(false);

  // Per-contact task modal state — reset each time a different contact is
  // opened (see openContactModal).
  const [activeContactId, setActiveContactId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskType, setTaskType] = useState<HubSpotTaskType>("TODO");
  const [priority, setPriority] = useState<HubSpotTaskPriority | "">("");
  const [ownerId, setOwnerId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [isDrafting, setIsDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [isPushing, setIsPushing] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushedTaskUrl, setPushedTaskUrl] = useState<string | null>(null);

  const [isRegeneratingSummary, setIsRegeneratingSummary] = useState(false);
  const [regenerateSummaryError, setRegenerateSummaryError] = useState<string | null>(null);

  const [isRegeneratingBlurb, setIsRegeneratingBlurb] = useState(false);
  const [regenerateBlurbError, setRegenerateBlurbError] = useState<string | null>(null);

  // "Who to reach out to" (buying-committee suggestions) is fully on-demand
  // — never generated just from opening the page, so this is the only
  // trigger for that Claude call (and anything it might call in the
  // future, e.g. Surfe).
  const [isLoadingRecommendations, setIsLoadingRecommendations] = useState(false);
  const [recommendationsError, setRecommendationsError] = useState<string | null>(null);

  async function handleRegenerateSummary() {
    setIsRegeneratingSummary(true);
    setRegenerateSummaryError(null);
    try {
      const res = await fetch(`/api/entities/${detail.id}/regenerate-summary`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to regenerate summary");
      setDetail((prev) => ({ ...prev, claudeSummary: json.summary }));
    } catch (err) {
      setRegenerateSummaryError(err instanceof Error ? err.message : "Failed to regenerate summary");
    } finally {
      setIsRegeneratingSummary(false);
    }
  }

  async function handleRegenerateBlurb() {
    setIsRegeneratingBlurb(true);
    setRegenerateBlurbError(null);
    try {
      const res = await fetch(`/api/entities/${detail.id}/regenerate-blurb`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to regenerate blurb");
      setDetail((prev) => ({ ...prev, company: { ...prev.company, aboutBlurb: json.blurb } }));
    } catch (err) {
      setRegenerateBlurbError(err instanceof Error ? err.message : "Failed to regenerate blurb");
    } finally {
      setIsRegeneratingBlurb(false);
    }
  }

  async function handleGenerateContactRecommendations() {
    setIsLoadingRecommendations(true);
    setRecommendationsError(null);
    try {
      const res = await fetch(`/api/entities/${detail.id}/contact-recommendations`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to generate recommendations");
      const recommendations = json.recommendations as Record<string, { reason: string; rank: number }>;
      // Only returned in USE_MOCK_CLAUDE demo mode (see lib/demo-contacts.ts).
      const newContacts = (json.newContacts ?? []) as EntityDetail["contacts"];
      setDetail((prev) => {
        const existingIds = new Set(prev.contacts.map((c) => c.id));
        return {
          ...prev,
          contacts: [
            ...prev.contacts.map((c) =>
              recommendations[c.id]
                ? { ...c, outreachReason: recommendations[c.id].reason, outreachRank: recommendations[c.id].rank }
                : c
            ),
            ...newContacts.filter((c) => !existingIds.has(c.id)),
          ],
        };
      });
    } catch (err) {
      setRecommendationsError(err instanceof Error ? err.message : "Failed to generate recommendations");
    } finally {
      setIsLoadingRecommendations(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setOwnersLoading(true);
    fetch("/api/hubspot/owners")
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json.owners) setOwners(json.owners);
        else setOwnersError(json.error ?? "Failed to load owners");
      })
      .catch((err) => {
        if (!cancelled) setOwnersError(err instanceof Error ? err.message : "Failed to load owners");
      })
      .finally(() => {
        if (!cancelled) setOwnersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Default "Assigned to" to the company's current HubSpot owner, once we
  // know both who that is and that they're in the fetched owners list.
  useEffect(() => {
    if (ownerId) return;
    if (detail.defaultOwnerId && owners.some((o) => o.id === detail.defaultOwnerId)) {
      setOwnerId(detail.defaultOwnerId);
    }
  }, [owners, detail.defaultOwnerId, ownerId]);

  const companyTitle = detail.company.name ?? detail.company.domain ?? "Unknown company";
  const activeContact = detail.contacts.find((c) => c.id === activeContactId) ?? null;
  const activePush = activeContact
    ? detail.pushes.find((p) => p.contactId === activeContact.id) ?? null
    : null;

  function openContactModal(contact: EntityDetailContact) {
    setActiveContactId(contact.id);
    setPushError(null);
    setPushedTaskUrl(null);
    setDraftError(null);
    setTaskTitle(defaultTaskTitle(detail, contact));
    setTaskType("TODO");
    setPriority("");
    setOwnerId(
      detail.defaultOwnerId && owners.some((o) => o.id === detail.defaultOwnerId)
        ? detail.defaultOwnerId
        : ""
    );
    setDueDate(defaultDueDateThreeBusinessDays());
    setNotes(contact.outreachReason ?? "");

    const existingPush = detail.pushes.find((p) => p.contactId === contact.id);
    if (existingPush) return; // already pushed — modal shows the push info, no draft needed

    setIsDrafting(true);
    fetch(`/api/entities/${detail.id}/draft-outreach`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactId: contact.id }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Failed to draft outreach");
        setTaskTitle(json.draft.subject);
        setNotes(json.draft.body);
      })
      .catch((err) => {
        setDraftError(err instanceof Error ? err.message : "Failed to draft outreach");
      })
      .finally(() => setIsDrafting(false));
  }

  async function handlePush() {
    if (!activeContact) return;
    setIsPushing(true);
    setPushError(null);
    try {
      const res = await fetch(`/api/entities/${detail.id}/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: activeContact.id,
          subject: taskTitle,
          body: notes,
          dueDate,
          taskType,
          priority: priority || undefined,
          ownerId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Push failed");
      setPushedTaskUrl(json.taskUrl ?? null);
      setDetail((prev) => ({
        ...prev,
        status: "pushed",
        pushes: [
          ...prev.pushes.filter((p) => p.contactId !== activeContact.id),
          {
            contactId: activeContact.id,
            hubspotTaskId: json.push.hubspot_task_id,
            taskSubject: json.push.task_subject,
            taskBody: json.push.task_body,
            assignee: json.push.assignee,
            dueDate: json.push.due_date,
            pushedAt: json.push.pushed_at,
          },
        ],
      }));
    } catch (err) {
      setPushError(err instanceof Error ? err.message : "Push failed");
    } finally {
      setIsPushing(false);
    }
  }

  function openSignalModal(signal: EntityDetail["signals"][number]) {
    setIsViewingAllSignals(false); // drill down from "view all", don't stack modals
    setActiveSignalId(signal.id);
    setSignalSummaryError(null);
    if (signal.signalSummary || loadingSignalId === signal.id) return;

    setLoadingSignalId(signal.id);
    fetch(`/api/signals/${signal.id}/summarize`, { method: "POST" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Failed to summarize signal");
        setDetail((prev) => ({
          ...prev,
          signals: prev.signals.map((s) =>
            s.id === signal.id ? { ...s, signalSummary: json.summary } : s
          ),
        }));
      })
      .catch((err) => {
        setSignalSummaryError(err instanceof Error ? err.message : "Failed to summarize signal");
      })
      .finally(() => setLoadingSignalId(null));
  }

  const activeSignal = detail.signals.find((s) => s.id === activeSignalId) ?? null;

  async function handleDeleteConfirmed() {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/entities/${detail.id}/delete`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Delete failed");
      router.push("/app");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Delete failed");
      setIsDeleting(false);
    }
  }

  // Why "Create Task" is disabled, shown under the button rather than leaving it silently inert.
  const pushBlockedReason = isDrafting
    ? "Waiting for the draft to finish."
    : !taskTitle.trim()
      ? "Add a task title to continue."
      : !ownerId
        ? ownersLoading
          ? "Loading HubSpot owners…"
          : "Choose who the task is assigned to."
        : null;

  const sortedContacts = sortByOutreachRank(detail.contacts);
  const hasAnyRecommendation = detail.contacts.some((c) => c.outreachReason != null);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/app"
          className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-sm font-medium text-persian-blue transition-colors duration-150 hover:bg-persian-blue/10"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Morning Queue
        </Link>
      </div>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <CompanyAvatar
            name={detail.company.name}
            domain={detail.company.domain}
            email={detail.contacts[0]?.email ?? null}
            avatarUri={detail.company.avatarUri}
            className="h-14 w-14"
          />
          <div>
            <h1 className="text-xl font-semibold text-zinc-900">{companyTitle}</h1>
            {detail.company.domain && detail.company.name && (
              <p className="text-sm text-zinc-500">{detail.company.domain}</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span
                className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${RELATIONSHIP_STATE_BADGE_CLASSES[detail.relationshipState]}`}
              >
                {RELATIONSHIP_STATE_LABELS[detail.relationshipState]}
              </span>
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600">
                {detail.status}
              </span>
              {detail.company.isCustomer && (
                <span
                  className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${CUSTOMER_BADGE_CLASSES}`}
                >
                  Customer
                </span>
              )}
              {detail.company.isTargetAccount && <Flag label="Target" />}
              {detail.company.hasOpenOpp && <Flag label="Open opp" />}
              {detail.company.matchesIcp && <Flag label="ICP" />}
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs font-medium text-zinc-500">Score</div>
          <div className="text-2xl font-semibold tabular-nums text-zinc-900">
            {detail.compositeScore.toFixed(1)}
          </div>
          <div className="text-xs text-zinc-500">
            last signal {formatRelativeTime(detail.lastSignalAt)}
          </div>
        </div>
      </header>

      {detail.topReason && (
        <p className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-zinc-600">
          {detail.topReason}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="HubSpot context">
          <div className="flex flex-col gap-3">
            {detail.company.aboutBlurb ? (
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-zinc-600">{detail.company.aboutBlurb}</p>
                <button
                  type="button"
                  onClick={handleRegenerateBlurb}
                  disabled={isRegeneratingBlurb}
                  aria-busy={isRegeneratingBlurb}
                  title="Regenerate company blurb"
                  aria-label="Regenerate company blurb"
                  className="-mt-1.5 -mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-persian-blue transition-colors duration-150 hover:bg-persian-blue/10 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshIcon className={cn("h-3.5 w-3.5", isRegeneratingBlurb && "animate-spin")} />
                </button>
              </div>
            ) : (
              <div className="self-start">
                <AiActionButton
                  onClick={handleRegenerateBlurb}
                  busy={isRegeneratingBlurb}
                  busyLabel="Generating…"
                  label="Generate company blurb"
                  icon="sparkle"
                />
              </div>
            )}
            {regenerateBlurbError && <ErrorText>{regenerateBlurbError}</ErrorText>}
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-zinc-500">Company</dt>
              <dd className="text-zinc-700">
                {detail.company.hubspotCompanyId ? (
                  <span>{detail.company.name ?? detail.company.domain}</span>
                ) : (
                  <span className="text-zinc-500">not in HubSpot</span>
                )}
              </dd>

              <dt className="text-zinc-500">Website</dt>
              <dd className="text-zinc-700">
                {detail.company.website ? (
                  <a
                    href={detail.company.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-persian-blue hover:underline"
                  >
                    {detail.company.domain ?? detail.company.website}
                  </a>
                ) : (
                  <span className="text-zinc-500">unknown</span>
                )}
              </dd>

              <dt className="text-zinc-500">Industry</dt>
              <dd className="text-zinc-700">
                {detail.company.industry ?? <span className="text-zinc-500">unknown</span>}
              </dd>

              <dt className="text-zinc-500">Lifecycle stage</dt>
              <dd className="text-zinc-700">
                {detail.company.lifecycleStage ?? (
                  <span className="text-zinc-500">not in HubSpot</span>
                )}
              </dd>

              {detail.company.dealStage && (
                <>
                  <dt className="text-zinc-500">Deal stage</dt>
                  <dd className="text-zinc-700">{detail.company.dealStage}</dd>
                </>
              )}

              <dt className="text-zinc-500">Last activity</dt>
              <dd className="text-zinc-700">
                {detail.company.lastActivityDate ? (
                  formatRelativeTime(detail.company.lastActivityDate)
                ) : (
                  <span className="text-zinc-500">unknown</span>
                )}
              </dd>

              <dt className="text-zinc-500">Contacts</dt>
              <dd className="text-zinc-700">
                {detail.contacts.length === 0 ? (
                  <span className="text-zinc-500">none yet</span>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {detail.contacts.map((c) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <span>{contactLabel(c)}</span>
                        {!c.hubspotContactId && (
                          <span className="text-xs text-zinc-500">not in HubSpot</span>
                        )}
                        {c.id === detail.primaryContactId && (
                          <span className="rounded bg-persian-blue/5 px-1.5 py-0.5 text-xs font-medium text-persian-blue">
                            primary
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </dl>
          </div>
        </Section>

        <Section
          title="Claude summary"
          actions={
            <AiActionButton
              onClick={handleRegenerateSummary}
              busy={isRegeneratingSummary}
              busyLabel="Regenerating…"
              label="Regenerate"
            />
          }
        >
          {detail.claudeSummary ? (
            <p className={cn("text-sm leading-relaxed text-zinc-700", isRegeneratingSummary && "opacity-50")} aria-busy={isRegeneratingSummary}>
              {detail.claudeSummary}
            </p>
          ) : (
            <p className="text-sm text-zinc-500">No summary yet. Use Regenerate to create one.</p>
          )}
          {regenerateSummaryError && <ErrorText className="mt-2">{regenerateSummaryError}</ErrorText>}
        </Section>
      </div>

      <Section title={`Signals (${detail.signals.length})`}>
        <div className="flex flex-col divide-y divide-zinc-100">
          {detail.signals.slice(0, SIGNALS_PREVIEW_COUNT).map((signal) => (
            <SignalRow key={signal.id} signal={signal} onClick={() => openSignalModal(signal)} />
          ))}
        </div>
        {detail.signals.length > SIGNALS_PREVIEW_COUNT && (
          <button
            type="button"
            onClick={() => setIsViewingAllSignals(true)}
            className="mt-2 h-10 w-full rounded-full border border-zinc-200 text-center text-sm font-medium text-persian-blue transition-colors duration-150 hover:bg-persian-blue/5"
          >
            View all {detail.signals.length} signals
          </button>
        )}
      </Section>

      {detail.status !== "dismissed" && (
        <Section
          title="Who to reach out to"
          actions={
            hasAnyRecommendation && (
              <AiActionButton
                onClick={handleGenerateContactRecommendations}
                busy={isLoadingRecommendations}
                busyLabel="Regenerating…"
                label="Regenerate"
              />
            )
          }
        >
          {sortedContacts.length === 0 ? (
            <p className="text-sm text-zinc-500">No known contacts yet.</p>
          ) : !hasAnyRecommendation ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-zinc-500">
                No suggestions yet. Generating calls Claude, so it only runs when you ask.
              </p>
              <AiActionButton
                onClick={handleGenerateContactRecommendations}
                busy={isLoadingRecommendations}
                busyLabel="Thinking…"
                label="Suggest who to contact"
                icon="sparkle"
              />
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-zinc-100">
              {sortedContacts.map((contact) => {
                const pushed = detail.pushes.some((p) => p.contactId === contact.id);
                return (
                  <button
                    key={contact.id}
                    type="button"
                    onClick={() => openContactModal(contact)}
                    aria-label={`${contactLabel(contact)}: ${pushed ? "view task" : "create HubSpot task"}`}
                    className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-3 text-left transition-colors duration-150 hover:bg-zinc-50"
                  >
                    <span className="flex min-w-0 flex-col items-start gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-zinc-800">
                        {contactLabel(contact)}
                      </span>
                      {contact.hubspotContactId ? (
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
                          in HubSpot
                        </span>
                      ) : (
                        <span className="rounded bg-persian-blue/5 px-1.5 py-0.5 text-xs font-medium text-persian-blue">
                          net-new
                        </span>
                      )}
                      {pushed && (
                        <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          <CheckIcon className="h-3 w-3" />
                          Task created
                        </span>
                      )}
                    </div>
                    {contact.outreachReason ? (
                      <p className="text-sm text-zinc-600">{contact.outreachReason}</p>
                    ) : (
                      <p className="text-xs text-zinc-500">No recommendation yet.</p>
                    )}
                    </span>
                    <ChevronRightIcon className="h-4 w-4 shrink-0 text-zinc-400" />
                  </button>
                );
              })}
            </div>
          )}
          {recommendationsError && hasAnyRecommendation && (
            <ErrorText className="mt-2">{recommendationsError}</ErrorText>
          )}
        </Section>
      )}

      {detail.pushes.length > 0 && (
        <Section title={`Pushed to HubSpot (${detail.pushes.length})`}>
          <ul className="flex flex-col gap-2 text-sm text-zinc-600">
            {detail.pushes.map((push) => {
              const contact = detail.contacts.find((c) => c.id === push.contactId);
              return (
                <li key={push.hubspotTaskId ?? push.pushedAt}>
                  <span className="font-medium text-zinc-800">
                    {contact ? contactLabel(contact) : "Unknown contact"}
                  </span>{" "}
                  — task{" "}
                  {pushedTaskUrl && activeContact?.id === push.contactId ? (
                    <a
                      href={pushedTaskUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-xs text-persian-blue hover:underline"
                    >
                      {push.hubspotTaskId}
                    </a>
                  ) : (
                    <span className="font-mono text-xs">{push.hubspotTaskId}</span>
                  )}{" "}
                  created {formatRelativeTime(push.pushedAt)} — &ldquo;{push.taskSubject}&rdquo;
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {detail.status === "dismissed" && (
        <Section title="Dismissed">
          <p className="text-sm text-zinc-500">This entity has been dismissed from the queue.</p>
        </Section>
      )}

      {detail.status !== "dismissed" && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setIsConfirmingDelete(true)}
            className="flex items-center gap-1.5 rounded-full border border-red-300 px-4 py-2 text-sm font-medium text-red-600 transition-colors duration-150 hover:bg-red-50"
          >
            <TrashIcon className="h-4 w-4" />
            Delete from Queue
          </button>
        </div>
      )}

      <ConfirmDialog
        open={isConfirmingDelete}
        onCancel={() => {
          setIsConfirmingDelete(false);
          setDeleteError(null);
        }}
        onConfirm={handleDeleteConfirmed}
        title="Delete from queue?"
        description={
          <>
            <span className="font-medium text-zinc-900">{companyTitle}</span> and its signals will be
            removed from the Morning Queue. Nothing is changed in HubSpot.
          </>
        }
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        pending={isDeleting}
        error={deleteError}
        confirmIcon={<TrashIcon className="h-4 w-4" />}
      />

      <Modal
        open={isViewingAllSignals}
        onClose={() => setIsViewingAllSignals(false)}
        title={`All signals (${detail.signals.length})`}
      >
        <div className="flex flex-col divide-y divide-zinc-100">
          {detail.signals.map((signal) => (
            <SignalRow key={signal.id} signal={signal} onClick={() => openSignalModal(signal)} />
          ))}
        </div>
      </Modal>

      <Modal
        open={activeSignal !== null}
        onClose={() => setActiveSignalId(null)}
        title={
          activeSignal
            ? formatSignalLabel(activeSignal.signalType, activeSignal.sourceType, activeSignal.activityType)
            : ""
        }
        description={
          activeSignal && (
            <>
              {activeSignal.originChannel} · {activeSignal.source.toUpperCase()}
              {activeSignal.campaign && ` · ${activeSignal.campaign}`} ·{" "}
              {formatRelativeTime(activeSignal.occurredAt)}
            </>
          )
        }
      >
        {activeSignal && (
          <>
            <div className="mb-4 flex items-start gap-2 rounded-xl bg-zinc-50 p-3" aria-live="polite">
              <SparkleIcon className="mt-0.5 h-4 w-4 shrink-0 text-persian-blue" />
              {loadingSignalId === activeSignal.id ? (
                <div className="flex w-full flex-col gap-2 py-0.5" aria-label="Summarizing signal">
                  <span className="h-3 w-full animate-pulse rounded bg-zinc-200" />
                  <span className="h-3 w-2/3 animate-pulse rounded bg-zinc-200" />
                </div>
              ) : activeSignal.signalSummary ? (
                <p className="text-sm text-zinc-700">{activeSignal.signalSummary}</p>
              ) : signalSummaryError ? (
                <p role="alert" className="text-sm text-red-600">{signalSummaryError}</p>
              ) : (
                <p className="text-sm text-zinc-500">No summary yet.</p>
              )}
            </div>

            <details className="group">
              <summary className="flex w-fit list-none items-center gap-1 rounded-full py-1 pr-2 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800 [&::-webkit-details-marker]:hidden">
                <ChevronRightIcon className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-90" />
                Raw payload
              </summary>
              <pre className="mt-2 max-h-64 overflow-auto rounded bg-zinc-50 p-3 text-xs text-zinc-700">
                {JSON.stringify(activeSignal.rawPayload, null, 2)}
              </pre>
            </details>
          </>
        )}
      </Modal>

      <Modal
        open={activeContact !== null}
        onClose={() => setActiveContactId(null)}
        title={activeContact ? contactLabel(activeContact) : ""}
        description={
          activeContact && (
            <>
              {activeContact.email ?? "no email"} ·{" "}
              {activeContact.hubspotContactId ? "in HubSpot" : "not yet in HubSpot"}
            </>
          )
        }
      >
        {activeContact && (
          <>
            {activeContact.outreachReason && (
              <div className="mb-4 flex items-start gap-2 rounded-xl bg-zinc-50 p-3">
                <SparkleIcon className="mt-0.5 h-4 w-4 shrink-0 text-persian-blue" />
                <p className="text-sm text-zinc-700">{activeContact.outreachReason}</p>
              </div>
            )}

            {activePush ? (
              <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <p className="text-sm text-zinc-700">
                  <span className="font-medium text-emerald-800">Task created in HubSpot</span>{" "}
                  {formatRelativeTime(activePush.pushedAt)}:{" "}
                  &ldquo;{activePush.taskSubject}&rdquo;{" "}
                  {pushedTaskUrl ? (
                    <a
                      href={pushedTaskUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-persian-blue underline-offset-2 hover:underline"
                    >
                      Open task {activePush.hubspotTaskId}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    <span className="font-mono text-xs text-zinc-500">#{activePush.hubspotTaskId}</span>
                  )}
                </p>
              </div>
            ) : (
              <form
                className="flex flex-col gap-3"
                aria-busy={isDrafting || isPushing}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!pushBlockedReason) handlePush();
                }}
              >
                {isDrafting && (
                  <p role="status" className="flex items-center gap-2 text-sm text-persian-blue">
                    <SparkleIcon className="h-4 w-4 animate-pulse" />
                    Claude is drafting the outreach…
                  </p>
                )}
                {draftError && (
                  <ErrorText>Couldn&rsquo;t draft outreach: {draftError}. You can still write the task yourself.</ErrorText>
                )}

                <Field label="Task title" required>
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    disabled={isDrafting}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    className={INPUT_CLASSES}
                  />
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Task type">
                    <select
                      value={taskType}
                      onChange={(e) => setTaskType(e.target.value as HubSpotTaskType)}
                      className={INPUT_CLASSES}
                    >
                      <option value="TODO">To-Do</option>
                      <option value="CALL">Call</option>
                      <option value="EMAIL">Email</option>
                    </select>
                  </Field>
                  <Field label="Priority">
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as HubSpotTaskPriority | "")}
                      className={INPUT_CLASSES}
                    >
                      <option value="">None</option>
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                    </select>
                  </Field>
                  <Field label="Assigned to" required>
                    <select
                      required
                      value={ownerId}
                      onChange={(e) => setOwnerId(e.target.value)}
                      disabled={ownersLoading}
                      aria-invalid={ownersError ? true : undefined}
                      className={INPUT_CLASSES}
                    >
                      <option value="">{ownersLoading ? "Loading…" : "Select an owner"}</option>
                      {owners.map((owner) => (
                        <option key={owner.id} value={owner.id}>
                          {ownerLabel(owner)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                {ownersError && <ErrorText>Couldn&rsquo;t load HubSpot owners: {ownersError}. Reload the page to retry.</ErrorText>}

                <Field label="Due date">
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className={cn(INPUT_CLASSES, "sm:w-48")}
                  />
                </Field>

                <Field label="Notes">
                  <textarea
                    value={notes}
                    placeholder={isDrafting ? "Drafting…" : undefined}
                    disabled={isDrafting}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={5}
                    className={cn(INPUT_CLASSES, "leading-relaxed")}
                  />
                </Field>

                {pushError && <ErrorText>Push failed: {pushError}. Check the fields and try again.</ErrorText>}

                <div className="mt-1 flex flex-col items-end gap-1.5">
                  <button
                    type="submit"
                    disabled={isPushing || pushBlockedReason !== null}
                    aria-busy={isPushing}
                    aria-describedby={pushBlockedReason ? "push-blocked-reason" : undefined}
                    className="flex h-10 items-center gap-1.5 rounded-full bg-sea-buckthorn px-4 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:bg-sea-buckthorn/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <PlusCircleIcon className={cn("h-4 w-4", isPushing && "animate-pulse")} />
                    {isPushing ? "Creating…" : "Create Task in HubSpot"}
                  </button>
                  {pushBlockedReason && !isPushing && (
                    <p id="push-blocked-reason" className="text-xs text-zinc-500">
                      {pushBlockedReason}
                    </p>
                  )}
                </div>
              </form>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}

function Flag({ label }: { label: string }) {
  return (
    <span className="rounded border border-persian-blue/30 bg-persian-blue/5 px-1.5 py-0.5 text-xs font-medium text-persian-blue">
      {label}
    </span>
  );
}
