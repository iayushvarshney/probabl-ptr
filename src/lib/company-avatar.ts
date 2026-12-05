// Monogram logo tiles for companies, using DiceBear's "initials" style
// (https://www.dicebear.com/styles/initials/). Rendered locally on the
// server — NOT via api.dicebear.com — so the app keeps making zero external
// calls in demo mode, the tile is in the server HTML (no load flicker), and
// it can't fail to load. Pure function of the company name: the same company
// always gets the same tile and colour. Server-only: call from data loaders
// and pass the resulting data URI to client components.

import { createAvatar } from "@dicebear/core";
import * as initials from "@dicebear/initials";

// Curated background palette (Tailwind 600/700 tones). Every colour gives
// white initials at least 4.5:1 contrast, and none is Persian Blue, so a
// tile never reads as the brand's priority badge.
const TILE_BACKGROUNDS = [
  "4f46e5", // indigo-600
  "0369a1", // sky-700
  "0e7490", // cyan-700
  "0f766e", // teal-700
  "047857", // emerald-700
  "4d7c0f", // lime-700
  "b45309", // amber-700
  "c2410c", // orange-700
  "be123c", // rose-700
  "a21caf", // fuchsia-700
  "6d28d9", // violet-700
  "3f3f46", // zinc-700
];

/** Readable words for the seed: the company name, else the domain's first
 * label split on hyphens ("helios-robotics.example" → "helios robotics"),
 * else the domain of a contact email. */
function avatarSeed(name: string | null, domain: string | null, email: string | null): string | null {
  if (name?.trim()) return name.trim();
  const host = domain ?? email?.split("@").pop() ?? null;
  const label = host?.split(".")[0]?.replace(/[-_]+/g, " ").trim();
  return label || null;
}

/** SVG data URI for a company's monogram tile, or null when there's
 * nothing to derive initials from (the UI then shows its CSS fallback). */
export function companyAvatarUri(
  name: string | null,
  domain: string | null,
  email: string | null = null
): string | null {
  const seed = avatarSeed(name, domain, email);
  if (!seed) return null;
  return createAvatar(initials, {
    // Lowercased so "Helios Robotics" (name) and "helios robotics" (domain
    // fallback) get the same colour if the name only arrives later.
    seed: seed.toLowerCase(),
    backgroundColor: TILE_BACKGROUNDS,
    textColor: ["ffffff"],
    fontFamily: ["Inter", "Helvetica", "Arial", "sans-serif"],
    fontWeight: 600,
    fontSize: 40,
  }).toDataUri();
}
