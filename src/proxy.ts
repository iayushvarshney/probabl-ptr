import { NextResponse, type NextRequest } from "next/server";
import { isPublicDemo } from "@/lib/demo-mode";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Always public: the marketing landing page at "/" (served from
  // public/landing.html via a rewrite in next.config.ts), and the webhook
  // routes, which use their own shared-secret check (PostHog/Reo can't
  // complete a login flow).
  if (pathname === "/" || pathname === "/landing.html" || pathname.startsWith("/api/webhook/")) {
    return NextResponse.next();
  }

  // Public demo (DEMO_MODE=true): no password anywhere. HubSpot and Claude
  // are forced into mock mode in this mode, so nothing a visitor does can
  // reach the real CRM or spend API credits. /login has nothing to do here.
  if (isPublicDemo()) {
    if (pathname === "/login") return NextResponse.redirect(new URL("/app", request.url));
    return NextResponse.next();
  }

  if (pathname === "/login") {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isValid = await verifySessionToken(token);

  if (isValid) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
