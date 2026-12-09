import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The marketing landing page lives at "/" as a self-contained static file
  // (public/landing.html, its own fonts/CSS/JS), so the app's Tailwind
  // globals and NavBar can't touch it. The tool itself lives under /app.
  async rewrites() {
    return {
      beforeFiles: [{ source: "/", destination: "/landing.html" }],
      afterFiles: [],
      fallback: [],
    };
  },
  // The tool moved from / to /app: keep old bookmarks and links working.
  async redirects() {
    return [
      { source: "/entities/:id", destination: "/app/entities/:id", permanent: false },
      { source: "/analytics", destination: "/app/analytics", permanent: false },
      { source: "/settings", destination: "/app/settings", permanent: false },
    ];
  },
};

export default nextConfig;
