// Offline stand-in for the "Suggest who to contact" (buying committee)
// feature, used only when USE_MOCK_CLAUDE=true. Produces a plausible,
// deterministic ranking with NO Anthropic call:
//   1. existing contacts, ranked by their own signal activity, with a reason
//      grounded in those real signals;
//   2. when the account has fewer than 3 contacts AND HubSpot is mocked too
//      (i.e. a fully offline demo DB), invented buying-committee personas at
//      the company's domain to bring the list to 3. These are upserted into
//      `contacts` (keyed on email) so they persist and repeated clicks don't
//      duplicate them. They are never invented against a live-HubSpot setup,
//      where the DB is likely the real one.

import type { EntityDetail, EntityDetailContact } from "@/lib/entity-detail";
import { USE_MOCK_HUBSPOT } from "@/lib/hubspot";
import { supabase } from "@/lib/supabase";

export type ContactRecommendations = Record<string, { reason: string; rank: number }>;

const TARGET_COMMITTEE_SIZE = 3;

const SIGNAL_PHRASES: Record<string, string> = {
  product_signup: "signed up for the product",
  ad_signup: "signed up from an ad",
  webinar_attended: "attended a webinar",
  webinar_registered: "registered for a webinar",
  github_star: "starred the GitHub repo",
  github_fork: "forked the GitHub repo",
  github_pr: "opened a GitHub PR",
  docs_review: "spent time in the docs",
  repeat_ad_engagement: "engaged repeatedly with our ads",
  ad_click: "clicked a paid ad",
  key_page_view: "viewed a high-intent page",
  repeat_visit: "came back to the site several times",
  linkedin_follow: "followed us on LinkedIn",
  generic_page_view: "browsed the website",
};

const PERSONAS = [
  { role: "Head of Data Science", why: "usually owns the modelling stack and the budget for ML tooling" },
  { role: "VP Engineering", why: "signs off on production ML infrastructure and support contracts" },
  { role: "ML Platform Lead", why: "runs the internal platform scikit-learn workloads would sit on" },
  { role: "Director of Data & Analytics", why: "sets priorities for the analytics and ML teams" },
  { role: "Chief Data Officer", why: "the executive sponsor for data and AI initiatives" },
];

const FIRST_NAMES = ["Camille", "Jonas", "Amara", "Pieter", "Sofia", "Rahul", "Elena", "Marcus", "Ines", "Kenji"];
const LAST_NAMES = ["Laurent", "Andersen", "Ncube", "de Vries", "Moreau", "Iyer", "Novak", "Lindqvist", "Garcia", "Sato"];

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return h;
}

function firstName(contact: EntityDetailContact): string {
  return contact.fullName?.split(" ")[0] ?? contact.email?.split("@")[0] ?? "them";
}

function describeActivity(detail: EntityDetail, contact: EntityDetailContact): { reason: string; score: number } {
  const signals = detail.signals.filter((s) => s.contactId === contact.id);
  const known = contact.hubspotContactId != null;

  if (signals.length === 0) {
    return {
      reason: known
        ? "Already in HubSpot but no recent activity of their own. A warm route in if the active contacts go quiet."
        : "On file at this account but no signals of their own yet. Lower priority than the people engaging right now.",
      score: known ? 1 : 0,
    };
  }

  const phrases = [...new Set(signals.map((s) => SIGNAL_PHRASES[s.signalType] ?? s.signalType.replace(/_/g, " ")))];
  const activity = phrases.length > 1 ? `${phrases.slice(0, -1).join(", ")} and ${phrases.at(-1)}` : phrases[0];
  const latestMs = Math.max(...signals.map((s) => new Date(s.occurredAt).getTime()));
  const days = Math.max(0, Math.round((Date.now() - latestMs) / 86_400_000));
  const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  const isPrimary = contact.id === detail.primaryContactId;

  const lead = isPrimary ? "The most active person on this account: " : "";
  const tail = known
    ? "Already in HubSpot, so a follow-up that references this activity will land warm."
    : "Not yet in HubSpot, so this is a fresh thread worth opening.";

  return {
    reason: `${lead}${activity[0].toUpperCase()}${activity.slice(1)} (latest ${when}). ${tail}`,
    // Primary contact first, then by volume + recency.
    score: (isPrimary ? 1000 : 0) + signals.length * 10 + Math.max(0, 30 - days),
  };
}

function domainOf(detail: EntityDetail): string | null {
  if (detail.company.domain) return detail.company.domain;
  const email = detail.contacts.find((c) => c.email)?.email;
  return email?.split("@")[1] ?? null;
}

export async function buildMockBuyingCommittee(
  detail: EntityDetail
): Promise<{ recommendations: ContactRecommendations; newContacts: EntityDetailContact[] }> {
  const ranked = detail.contacts
    .map((c) => ({ contact: c, ...describeActivity(detail, c) }))
    .sort((a, b) => b.score - a.score);

  const recommendations: ContactRecommendations = {};
  ranked.forEach(({ contact, reason }, i) => {
    recommendations[contact.id] = { reason, rank: i + 1 };
  });

  const newContacts: EntityDetailContact[] = [];
  const missing = TARGET_COMMITTEE_SIZE - detail.contacts.length;
  const domain = domainOf(detail);

  if (missing > 0 && USE_MOCK_HUBSPOT && domain) {
    const existingEmails = new Set(detail.contacts.map((c) => c.email?.toLowerCase()));
    const anchor = ranked[0] ? firstName(ranked[0].contact) : null;
    const seed = hash(detail.company.id);
    const rows: Array<{ email: string; full_name: string; company_id: string; reason: string }> = [];

    for (let i = 0; rows.length < missing && i < PERSONAS.length; i++) {
      const persona = PERSONAS[(seed + i) % PERSONAS.length];
      const first = FIRST_NAMES[(seed + i * 3) % FIRST_NAMES.length];
      const last = LAST_NAMES[(seed + i * 7) % LAST_NAMES.length];
      const email = `${first}.${last.replace(/\s+/g, "")}@${domain}`.toLowerCase();
      if (existingEmails.has(email)) continue;
      existingEmails.add(email);
      rows.push({
        email,
        full_name: `${first} ${last}`,
        company_id: detail.company.id,
        reason:
          `${persona.role}: not engaged yet, but ${persona.why}.` +
          (anchor ? ` Bring them in alongside ${anchor} so this isn't single-threaded.` : ""),
      });
    }

    if (rows.length > 0) {
      const { data, error } = await supabase
        .from("contacts")
        .upsert(
          rows.map(({ email, full_name, company_id }) => ({ email, full_name, company_id })),
          { onConflict: "email" }
        )
        .select("id, email, full_name, hubspot_contact_id");
      if (error) {
        console.error("[demo-contacts] failed to upsert demo buying-committee contacts", error);
      } else {
        for (const row of data ?? []) {
          const source = rows.find((r) => r.email === row.email);
          if (!source) continue;
          const rank = Object.keys(recommendations).length + 1;
          recommendations[row.id] = { reason: source.reason, rank };
          newContacts.push({
            id: row.id,
            email: row.email,
            fullName: row.full_name,
            hubspotContactId: row.hubspot_contact_id,
            outreachReason: source.reason,
            outreachRank: rank,
          });
        }
      }
    }
  }

  return { recommendations, newContacts };
}
