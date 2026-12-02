// Offline portfolio-demo mode: DEMO_MODE=true, or implied by
// USE_MOCK_HUBSPOT=true. Server-only (reads non-public env vars) — pass the
// result down to client components as a prop.
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true" || process.env.USE_MOCK_HUBSPOT === "true";
}
