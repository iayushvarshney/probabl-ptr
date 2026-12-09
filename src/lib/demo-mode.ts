// Demo-mode switches. Server-only (reads non-public env vars) — pass the
// results down to client components as props.

/**
 * Public portfolio demo: DEMO_MODE=true. The single switch for running the
 * app openly on synthetic data — it turns the password gate off (see
 * src/proxy.ts) AND forces USE_MOCK_HUBSPOT / USE_MOCK_CLAUDE on (see
 * lib/hubspot.ts, lib/anthropic.ts), so a public visitor can never push to
 * the real CRM or spend Anthropic credits. Without it the password stays.
 */
export function isPublicDemo(): boolean {
  return process.env.DEMO_MODE === "true";
}

/** Offline look: monogram tiles only, no Google favicon requests. On in the
 * public demo, and implied by USE_MOCK_HUBSPOT=true. */
export function isDemoMode(): boolean {
  return isPublicDemo() || process.env.USE_MOCK_HUBSPOT === "true";
}
